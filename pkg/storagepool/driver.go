package storagepool

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

// ResizeDriver abstracts host-level volume creation/resizing.
type ResizeDriver interface {
	Mode() string
	CreateVolume(ctx context.Context, pool Pool) error
	ResizeVolume(ctx context.Context, pool Pool, newQuotaBytes int64) error
	DeleteVolume(ctx context.Context, pool Pool) error
	HostDisk(ctx context.Context, poolsRoot string, reserveBytes int64) (HostDiskInfo, error)
}

// DirQuotaDriver manages isolated directories within poolsRoot with app-level quota enforcement.
type DirQuotaDriver struct{}

func (d *DirQuotaDriver) Mode() string {
	return DriverModeDirQuota
}

func (d *DirQuotaDriver) CreateVolume(_ context.Context, pool Pool) error {
	return os.MkdirAll(pool.MountPath, 0o750)
}

func (d *DirQuotaDriver) ResizeVolume(_ context.Context, _ Pool, _ int64) error {
	return nil
}

func (d *DirQuotaDriver) DeleteVolume(_ context.Context, pool Pool) error {
	return os.RemoveAll(pool.MountPath)
}

func (d *DirQuotaDriver) HostDisk(_ context.Context, poolsRoot string, reserveBytes int64) (HostDiskInfo, error) {
	if err := os.MkdirAll(poolsRoot, 0o750); err != nil {
		return HostDiskInfo{}, err
	}
	return getHostDiskInfo(poolsRoot, reserveBytes)
}

// HelperDriver calls a signed local host helper (cloudreve-storage-ctl HTTP endpoint)
// to create/resize real Linux ext4 loopback images.
type HelperDriver struct {
	Endpoint string
	Secret   string
	Client   *http.Client
}

func NewHelperDriver(endpoint, secret string) *HelperDriver {
	return &HelperDriver{
		Endpoint: strings.TrimRight(endpoint, "/"),
		Secret:   secret,
		Client:   &http.Client{Timeout: 60 * time.Second},
	}
}

func (d *HelperDriver) Mode() string {
	return DriverModeHelper
}

func (d *HelperDriver) CreateVolume(ctx context.Context, pool Pool) error {
	return d.post(ctx, "/v1/pools/create", map[string]any{
		"id":          pool.ID,
		"name":        pool.Name,
		"mount_path":  pool.MountPath,
		"quota_bytes": pool.QuotaBytes,
	}, nil)
}

func (d *HelperDriver) ResizeVolume(ctx context.Context, pool Pool, newQuotaBytes int64) error {
	return d.post(ctx, "/v1/pools/resize", map[string]any{
		"id":          pool.ID,
		"mount_path":  pool.MountPath,
		"quota_bytes": newQuotaBytes,
	}, nil)
}

func (d *HelperDriver) DeleteVolume(ctx context.Context, pool Pool) error {
	return d.post(ctx, "/v1/pools/delete", map[string]any{
		"id":         pool.ID,
		"mount_path": pool.MountPath,
	}, nil)
}

func (d *HelperDriver) HostDisk(ctx context.Context, poolsRoot string, reserveBytes int64) (HostDiskInfo, error) {
	var info HostDiskInfo
	err := d.post(ctx, "/v1/host/disk", map[string]any{
		"reserve_bytes": reserveBytes,
	}, &info)
	if err != nil {
		// Fall back to local statfs if helper is temporarily unreachable.
		return getHostDiskInfo(poolsRoot, reserveBytes)
	}
	info.ReserveBytes = reserveBytes
	return info, nil
}

func (d *HelperDriver) post(ctx context.Context, path string, payload any, out any) error {
	body, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.Endpoint+path, bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if d.Secret != "" {
		mac := hmac.New(sha256.New, []byte(d.Secret))
		mac.Write(body)
		req.Header.Set("X-Cloudreve-Signature", hex.EncodeToString(mac.Sum(nil)))
	}

	resp, err := d.Client.Do(req)
	if err != nil {
		return fmt.Errorf("storage helper request failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("storage helper error (%d): %s", resp.StatusCode, strings.TrimSpace(string(respBody)))
	}

	if out != nil && len(respBody) > 0 {
		if err := json.Unmarshal(respBody, out); err != nil {
			return fmt.Errorf("invalid storage helper response: %w", err)
		}
	}
	return nil
}
