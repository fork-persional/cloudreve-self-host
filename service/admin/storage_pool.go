package admin

import (
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"

	"github.com/cloudreve/Cloudreve/v4/application/dependency"
	"github.com/cloudreve/Cloudreve/v4/ent"
	"github.com/cloudreve/Cloudreve/v4/inventory/types"
	"github.com/cloudreve/Cloudreve/v4/pkg/serializer"
	"github.com/cloudreve/Cloudreve/v4/pkg/storagepool"
	"github.com/gin-gonic/gin"
)

type (
	// StoragePoolIDService binds the :id path parameter for storage pool endpoints.
	StoragePoolIDService struct {
		ID string `uri:"id" binding:"required"`
	}
	StoragePoolIDParamCtx struct{}

	// CreateStoragePoolService creates a new isolated storage pool.
	CreateStoragePoolService struct {
		Name             string `json:"name" binding:"required,min=2,max=48"`
		QuotaBytes       int64  `json:"quota_bytes" binding:"required,gt=0"`
		AutoCreatePolicy bool   `json:"auto_create_policy"`
	}
	CreateStoragePoolParamCtx struct{}

	// ResizeStoragePoolService resizes an existing storage pool within safe bounds.
	ResizeStoragePoolService struct {
		QuotaBytes int64 `json:"quota_bytes" binding:"required,gt=0"`
	}
	ResizeStoragePoolParamCtx struct{}

	// CreateStoragePoolResponse returns the created pool and optional auto-created policy.
	CreateStoragePoolResponse struct {
		Pool   *storagepool.PoolStats `json:"pool"`
		Policy *ent.StoragePolicy     `json:"policy,omitempty"`
	}
)

// ListStoragePools returns host disk status and all storage pool stats.
func ListStoragePools(c *gin.Context) (*storagepool.Overview, error) {
	mgr := storagepool.Global()
	if mgr == nil {
		return nil, serializer.NewError(serializer.CodeInternalSetting, "Storage pool manager is not initialized", nil)
	}

	overview, err := mgr.Overview(c)
	if err != nil {
		return nil, serializer.NewError(serializer.CodeIOFailed, "Failed to inspect storage pools", err)
	}
	return overview, nil
}

// Create provisions a new storage pool and optionally creates a matching local storage policy.
func (service *CreateStoragePoolService) Create(c *gin.Context) (*CreateStoragePoolResponse, error) {
	mgr := storagepool.Global()
	if mgr == nil {
		return nil, serializer.NewError(serializer.CodeInternalSetting, "Storage pool manager is not initialized", nil)
	}

	pool, err := mgr.CreatePool(c, service.Name, service.QuotaBytes)
	if err != nil {
		return nil, mapStoragePoolError(err)
	}

	res := &CreateStoragePoolResponse{Pool: pool}
	if service.AutoCreatePolicy {
		dep := dependency.FromContext(c)
		dirRule := filepath.ToSlash(filepath.Join(pool.MountPath, "{uid}", "{path}"))
		policy, err := dep.StoragePolicyClient().Upsert(c, &ent.StoragePolicy{
			Name:        fmt.Sprintf("Pool: %s", strings.TrimSpace(service.Name)),
			Type:        types.PolicyTypeLocal,
			DirNameRule: dirRule,
			FileNameRule: "{randomkey8}_{originname}",
			Settings: &types.PolicySetting{
				ChunkSize: 25 * 1024 * 1024, // 25 MiB (safe under Cloudflare 100 MB request cap)
			},
		})
		if err != nil {
			return res, serializer.NewError(serializer.CodeDBError, "Storage pool created, but failed to auto-create storage policy", err)
		}
		res.Policy = policy
	}

	return res, nil
}

// Resize adjusts a pool's allocated quota within safe min/max bounds.
func (service *ResizeStoragePoolService) Resize(c *gin.Context, poolID string) (*storagepool.PoolStats, error) {
	mgr := storagepool.Global()
	if mgr == nil {
		return nil, serializer.NewError(serializer.CodeInternalSetting, "Storage pool manager is not initialized", nil)
	}

	pool, err := mgr.ResizePool(c, poolID, service.QuotaBytes)
	if err != nil {
		return nil, mapStoragePoolError(err)
	}
	return pool, nil
}

// Delete removes an empty non-default storage pool.
func (service *StoragePoolIDService) Delete(c *gin.Context) error {
	mgr := storagepool.Global()
	if mgr == nil {
		return serializer.NewError(serializer.CodeInternalSetting, "Storage pool manager is not initialized", nil)
	}

	if err := mgr.DeletePool(c, service.ID); err != nil {
		return mapStoragePoolError(err)
	}
	return nil
}

func mapStoragePoolError(err error) serializer.AppError {
	var boundsErr *storagepool.QuotaBoundsError
	switch {
	case errors.As(err, &boundsErr):
		return serializer.NewError(http.StatusBadRequest, boundsErr.Error(), err)
	case errors.Is(err, storagepool.ErrInvalidPoolName),
		errors.Is(err, storagepool.ErrOutsideAllowedRoot),
		errors.Is(err, storagepool.ErrCannotDeleteDefault),
		errors.Is(err, storagepool.ErrPoolNotEmpty):
		return serializer.NewError(serializer.CodeParamErr, err.Error(), err)
	case errors.Is(err, storagepool.ErrPoolNotFound):
		return serializer.NewError(serializer.CodeNotFound, err.Error(), err)
	default:
		return serializer.NewError(serializer.CodeIOFailed, err.Error(), err)
	}
}
