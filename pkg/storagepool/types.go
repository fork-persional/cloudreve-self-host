package storagepool

import "time"

const (
	KiB int64 = 1024
	MiB int64 = 1024 * KiB
	GiB int64 = 1024 * MiB

	// DefaultPoolID is the built-in primary storage pool ID.
	DefaultPoolID = "default"
	// DefaultPoolName is the default display name for the primary storage pool.
	DefaultPoolName = "Primary Media Pool"
	// DefaultQuotaBytes is the initial allocated quota (30 GiB).
	DefaultQuotaBytes int64 = 30 * GiB
	// MinPoolQuotaBytes is the minimum quota allowed when creating a new pool (1 GiB).
	MinPoolQuotaBytes int64 = 1 * GiB
	// HostReserveBytes is always reserved on the host filesystem for OS/Docker/DB safety (15 GiB).
	HostReserveBytes int64 = 15 * GiB
	// MinSafetyMarginBytes is the minimum headroom above actual used bytes when shrinking (256 MiB).
	MinSafetyMarginBytes int64 = 256 * MiB

	DriverModeDirQuota = "dir-quota"
	DriverModeHelper   = "loopback-helper"
)

// Pool represents an isolated storage region managed by Cloudreve.
type Pool struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	MountPath  string    `json:"mount_path"`
	QuotaBytes int64     `json:"quota_bytes"`
	IsDefault  bool      `json:"is_default"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

// PoolStats includes runtime usage and safe resize boundaries for a pool.
type PoolStats struct {
	Pool
	UsedBytes      int64 `json:"used_bytes"`
	FreeBytes      int64 `json:"free_bytes"`
	MinQuotaBytes  int64 `json:"min_quota_bytes"`
	MaxQuotaBytes  int64 `json:"max_quota_bytes"`
	UsagePercent   int   `json:"usage_percent"`
	DirectoryReady bool  `json:"directory_ready"`
}

// HostDiskInfo captures total and free disk capacity on the underlying host filesystem.
type HostDiskInfo struct {
	TotalBytes   int64 `json:"total_bytes"`
	FreeBytes    int64 `json:"free_bytes"`
	ReserveBytes int64 `json:"reserve_bytes"`
}

// Overview is returned by the admin API to render the Storage Pools dashboard.
type Overview struct {
	EnforceEnabled bool         `json:"enforce_enabled"`
	DriverMode     string       `json:"driver_mode"`
	PoolsRoot      string       `json:"pools_root"`
	HostDisk       HostDiskInfo `json:"host_disk"`
	Pools          []PoolStats  `json:"pools"`
}
