package controllers

import (
	"github.com/cloudreve/Cloudreve/v4/pkg/serializer"
	"github.com/cloudreve/Cloudreve/v4/service/admin"
	"github.com/gin-gonic/gin"
)

// AdminListStoragePools returns overview stats for all isolated storage pools.
func AdminListStoragePools(c *gin.Context) {
	res, err := admin.ListStoragePools(c)
	if err != nil {
		c.JSON(200, serializer.Err(c, err))
		return
	}
	c.JSON(200, serializer.Response{Data: res})
}

// AdminCreateStoragePool creates a new isolated storage pool.
func AdminCreateStoragePool(c *gin.Context) {
	service := ParametersFromContext[*admin.CreateStoragePoolService](c, admin.CreateStoragePoolParamCtx{})
	res, err := service.Create(c)
	if err != nil {
		c.JSON(200, serializer.Err(c, err))
		return
	}
	c.JSON(200, serializer.Response{Data: res})
}

// AdminResizeStoragePool updates an existing storage pool quota within safe bounds.
func AdminResizeStoragePool(c *gin.Context) {
	idSvc := ParametersFromContext[*admin.StoragePoolIDService](c, admin.StoragePoolIDParamCtx{})
	bodySvc := ParametersFromContext[*admin.ResizeStoragePoolService](c, admin.ResizeStoragePoolParamCtx{})
	res, err := bodySvc.Resize(c, idSvc.ID)
	if err != nil {
		c.JSON(200, serializer.Err(c, err))
		return
	}
	c.JSON(200, serializer.Response{Data: res})
}

// AdminDeleteStoragePool deletes an empty non-default storage pool.
func AdminDeleteStoragePool(c *gin.Context) {
	idSvc := ParametersFromContext[*admin.StoragePoolIDService](c, admin.StoragePoolIDParamCtx{})
	if err := idSvc.Delete(c); err != nil {
		c.JSON(200, serializer.Err(c, err))
		return
	}
	c.JSON(200, serializer.Response{})
}
