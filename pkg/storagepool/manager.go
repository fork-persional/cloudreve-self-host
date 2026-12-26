package storagepool

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Config configures a storage pool Manager.
type Config struct {
	EnforceEnabled bool
	PoolsRoot      string
	RegistryPath   string
	ReserveBytes   int64
	DefaultQuota   int64
	Driver         ResizeDriver
}

type registryFile struct {
	Pools []Pool `json:"pools"`
}

type sizeCacheEntry struct {
	bytes     int64
	updatedAt time.Time
}

// Manager coordinates storage pool registry, bounds checks, and write guards.
type Manager struct {
	mu           sync.RWMutex
	cfg          Config
	pools        []Pool
	sizeMu       sync.RWMutex
	sizeCache    map[string]sizeCacheEntry
	diskInfoFunc func(ctx context.Context) (HostDiskInfo, error)
}

var (
	globalMu      sync.RWMutex
	globalManager *Manager
)

// DefaultConfigFromEnv builds Config using environment variables with safe defaults.
func DefaultConfigFromEnv(dataDir string) Config {
	poolsRoot := strings.TrimSpace(os.Getenv("CR_STORAGE_POOLS_ROOT"))
	if poolsRoot == "" {
		poolsRoot = filepath.Join(dataDir, "uploads")
	}
	poolsRoot, _ = filepath.Abs(poolsRoot)

	registryPath := strings.TrimSpace(os.Getenv("CR_STORAGE_POOLS_REGISTRY"))
	if registryPath == "" {
		registryPath = filepath.Join(dataDir, "storage_pools.json")
	}

	enforce := true
	if raw := strings.TrimSpace(os.Getenv("CR_STORAGE_POOLS_ENFORCE")); raw != "" {
		if parsed, err := strconv.ParseBool(raw); err == nil {
			enforce = parsed
		}
	}

	reserveBytes := HostReserveBytes
	if raw := strings.TrimSpace(os.Getenv("CR_STORAGE_POOLS_RESERVE_GB")); raw != "" {
		if gb, err := strconv.ParseInt(raw, 10, 64); err == nil && gb >= 0 {
			reserveBytes = gb * GiB
		}
	}

	defaultQuota := DefaultQuotaBytes
	if raw := strings.TrimSpace(os.Getenv("CR_STORAGE_POOLS_DEFAULT_GB")); raw != "" {
		if gb, err := strconv.ParseInt(raw, 10, 64); err == nil && gb >= 1 {
			defaultQuota = gb * GiB
		}
	}

	var driver ResizeDriver = &DirQuotaDriver{}
	if endpoint := strings.TrimSpace(os.Getenv("CR_STORAGE_HELPER_URL")); endpoint != "" {
		driver = NewHelperDriver(endpoint, strings.TrimSpace(os.Getenv("CR_STORAGE_HELPER_SECRET")))
	}

	return Config{
		EnforceEnabled: enforce,
		PoolsRoot:      poolsRoot,
		RegistryPath:   registryPath,
		ReserveBytes:   reserveBytes,
		DefaultQuota:   defaultQuota,
		Driver:         driver,
	}
}

// NewManager initializes a Manager and ensures the default pool exists.
func NewManager(cfg Config) (*Manager, error) {
	if cfg.PoolsRoot == "" {
		return nil, errors.New("pools root is required")
	}
	absRoot, err := filepath.Abs(filepath.Clean(cfg.PoolsRoot))
	if err != nil {
		return nil, err
	}
	cfg.PoolsRoot = absRoot

	if cfg.RegistryPath == "" {
		cfg.RegistryPath = filepath.Join(filepath.Dir(absRoot), "storage_pools.json")
	}
	if cfg.DefaultQuota <= 0 {
		cfg.DefaultQuota = DefaultQuotaBytes
	}
	if cfg.ReserveBytes < 0 {
		cfg.ReserveBytes = HostReserveBytes
	}
	if cfg.Driver == nil {
		cfg.Driver = &DirQuotaDriver{}
	}

	if err := os.MkdirAll(cfg.PoolsRoot, 0o750); err != nil {
		return nil, fmt.Errorf("failed to create pools root: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(cfg.RegistryPath), 0o750); err != nil {
		return nil, fmt.Errorf("failed to create registry directory: %w", err)
	}

	m := &Manager{
		cfg:       cfg,
		sizeCache: make(map[string]sizeCacheEntry),
	}
	if err := m.loadOrInit(); err != nil {
		return nil, err
	}

	return m, nil
}

// InitGlobal initializes and stores the process-wide storage pool Manager.
func InitGlobal(cfg Config) (*Manager, error) {
	m, err := NewManager(cfg)
	if err != nil {
		return nil, err
	}
	globalMu.Lock()
	globalManager = m
	globalMu.Unlock()
	return m, nil
}

// Global returns the process-wide Manager, or nil if not initialized.
func Global() *Manager {
	globalMu.RLock()
	defer globalMu.RUnlock()
	return globalManager
}

func (m *Manager) loadOrInit() error {
	m.mu.Lock()
	defer m.mu.Unlock()

	data, err := os.ReadFile(m.cfg.RegistryPath)
	if err == nil {
		var reg registryFile
		if err := json.Unmarshal(data, &reg); err != nil {
			return fmt.Errorf("failed to parse storage pools registry: %w", err)
		}
		if len(reg.Pools) > 0 {
			m.pools = reg.Pools
			return nil
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("failed to read storage pools registry: %w", err)
	}

	now := time.Now().UTC()
	m.pools = []Pool{
		{
			ID:         DefaultPoolID,
			Name:       DefaultPoolName,
			MountPath:  m.cfg.PoolsRoot,
			QuotaBytes: m.cfg.DefaultQuota,
			IsDefault:  true,
			CreatedAt:  now,
			UpdatedAt:  now,
		},
	}

	return m.saveLocked()
}

func (m *Manager) saveLocked() error {
	reg := registryFile{Pools: m.pools}
	payload, err := json.MarshalIndent(reg, "", "  ")
	if err != nil {
		return err
	}

	tmpPath := m.cfg.RegistryPath + ".tmp"
	if err := os.WriteFile(tmpPath, payload, 0o600); err != nil {
		return err
	}
	return os.Rename(tmpPath, m.cfg.RegistryPath)
}

func (m *Manager) hostDisk(ctx context.Context) (HostDiskInfo, error) {
	if m.diskInfoFunc != nil {
		return m.diskInfoFunc(ctx)
	}
	return m.cfg.Driver.HostDisk(ctx, m.cfg.PoolsRoot, m.cfg.ReserveBytes)
}

// Config returns a copy of the manager configuration.
func (m *Manager) Config() Config {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.cfg
}

// Overview returns full disk and pool usage stats for the Admin UI.
func (m *Manager) Overview(ctx context.Context) (*Overview, error) {
	m.mu.RLock()
	poolsCopy := make([]Pool, len(m.pools))
	copy(poolsCopy, m.pools)
	cfg := m.cfg
	m.mu.RUnlock()

	hostDisk, err := m.hostDisk(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to inspect host disk: %w", err)
	}

	stats := make([]PoolStats, 0, len(poolsCopy))
	for _, p := range poolsCopy {
		used, ready := dirSizeBytes(p.MountPath)
		free := p.QuotaBytes - used
		if free < 0 {
			free = 0
		}
		percent := 0
		if p.QuotaBytes > 0 {
			percent = int((used * 100) / p.QuotaBytes)
			if percent > 100 {
				percent = 100
			}
		}

		minBytes := ComputeMinQuotaBytes(used)
		maxBytes := ComputeMaxQuotaBytes(p.QuotaBytes, hostDisk.FreeBytes, hostDisk.ReserveBytes)
		if maxBytes < minBytes {
			maxBytes = minBytes
		}

		stats = append(stats, PoolStats{
			Pool:           p,
			UsedBytes:      used,
			FreeBytes:      free,
			MinQuotaBytes:  minBytes,
			MaxQuotaBytes:  maxBytes,
			UsagePercent:   percent,
			DirectoryReady: ready,
		})
	}

	return &Overview{
		EnforceEnabled: cfg.EnforceEnabled,
		DriverMode:     cfg.Driver.Mode(),
		PoolsRoot:      cfg.PoolsRoot,
		HostDisk:       hostDisk,
		Pools:          stats,
	}, nil
}

// CreatePool adds a new isolated storage pool after verifying host free capacity bounds.
func (m *Manager) CreatePool(ctx context.Context, name string, quotaBytes int64) (*PoolStats, error) {
	slug, err := SlugifyPoolName(name)
	if err != nil {
		return nil, err
	}

	m.mu.Lock()
	defer m.mu.Unlock()

	for _, existing := range m.pools {
		if existing.ID == slug {
			return nil, fmt.Errorf("%w: pool %q already exists", ErrInvalidPoolName, slug)
		}
	}

	hostDisk, err := m.hostDisk(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to inspect host disk: %w", err)
	}

	if err := ValidateQuotaBounds(quotaBytes, 0, 0, hostDisk.FreeBytes, hostDisk.ReserveBytes); err != nil {
		return nil, err
	}

	mountPath := filepath.Join(m.cfg.PoolsRoot, slug)
	if _, err := ValidatePathWithinRoot(mountPath, m.cfg.PoolsRoot); err != nil {
		return nil, err
	}

	now := time.Now().UTC()
	pool := Pool{
		ID:         slug,
		Name:       strings.TrimSpace(name),
		MountPath:  mountPath,
		QuotaBytes: quotaBytes,
		IsDefault:  false,
		CreatedAt:  now,
		UpdatedAt:  now,
	}

	if err := m.cfg.Driver.CreateVolume(ctx, pool); err != nil {
		return nil, fmt.Errorf("failed to provision storage pool volume: %w", err)
	}

	m.pools = append(m.pools, pool)
	if err := m.saveLocked(); err != nil {
		return nil, err
	}

	minBytes := ComputeMinQuotaBytes(0)
	maxBytes := ComputeMaxQuotaBytes(pool.QuotaBytes, hostDisk.FreeBytes, hostDisk.ReserveBytes)
	return &PoolStats{
		Pool:           pool,
		UsedBytes:      0,
		FreeBytes:      pool.QuotaBytes,
		MinQuotaBytes:  minBytes,
		MaxQuotaBytes:  maxBytes,
		UsagePercent:   0,
		DirectoryReady: true,
	}, nil
}

// ResizePool updates a pool's quota after validating min (used+margin) and max (host free-reserve).
func (m *Manager) ResizePool(ctx context.Context, id string, newQuotaBytes int64) (*PoolStats, error) {
	m.mu.Lock()
	defer m.mu.Unlock()

	idx := -1
	for i := range m.pools {
		if m.pools[i].ID == id {
			idx = i
			break
		}
	}
	if idx < 0 {
		return nil, ErrPoolNotFound
	}

	pool := m.pools[idx]
	used, ready := dirSizeBytes(pool.MountPath)
	hostDisk, err := m.hostDisk(ctx)
	if err != nil {
		return nil, fmt.Errorf("failed to inspect host disk: %w", err)
	}

	if err := ValidateQuotaBounds(newQuotaBytes, used, pool.QuotaBytes, hostDisk.FreeBytes, hostDisk.ReserveBytes); err != nil {
		return nil, err
	}

	if err := m.cfg.Driver.ResizeVolume(ctx, pool, newQuotaBytes); err != nil {
		return nil, fmt.Errorf("failed to resize storage pool volume: %w", err)
	}

	pool.QuotaBytes = newQuotaBytes
	pool.UpdatedAt = time.Now().UTC()
	m.pools[idx] = pool

	if err := m.saveLocked(); err != nil {
		return nil, err
	}

	free := pool.QuotaBytes - used
	if free < 0 {
		free = 0
	}
	percent := 0
	if pool.QuotaBytes > 0 {
		percent = int((used * 100) / pool.QuotaBytes)
		if percent > 100 {
			percent = 100
		}
	}

	return &PoolStats{
		Pool:           pool,
		UsedBytes:      used,
		FreeBytes:      free,
		MinQuotaBytes:  ComputeMinQuotaBytes(used),
		MaxQuotaBytes:  ComputeMaxQuotaBytes(pool.QuotaBytes, hostDisk.FreeBytes, hostDisk.ReserveBytes),
		UsagePercent:   percent,
		DirectoryReady: ready,
	}, nil
}

// DeletePool removes a non-default storage pool only if it contains no data.
func (m *Manager) DeletePool(ctx context.Context, id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()

	idx := -1
	for i := range m.pools {
		if m.pools[i].ID == id {
			idx = i
			break
		}
	}
	if idx < 0 {
		return ErrPoolNotFound
	}

	pool := m.pools[idx]
	if pool.IsDefault {
		return ErrCannotDeleteDefault
	}

	used, _ := dirSizeBytes(pool.MountPath)
	if used > 0 {
		return fmt.Errorf("%w: pool %q still uses %d bytes", ErrPoolNotEmpty, pool.ID, used)
	}

	if err := m.cfg.Driver.DeleteVolume(ctx, pool); err != nil {
		return fmt.Errorf("failed to remove storage pool volume: %w", err)
	}

	m.pools = append(m.pools[:idx], m.pools[idx+1:]...)
	return m.saveLocked()
}

// ValidateLocalPolicyPath checks that a local storage policy directory stays inside the allowed pools root.
func (m *Manager) ValidateLocalPolicyPath(pathOrRule string) error {
	if !m.cfg.EnforceEnabled {
		return nil
	}

	// Strip template placeholders such as {uid}/{path} to validate the base directory.
	base := pathOrRule
	if braceIdx := strings.IndexByte(base, '{'); braceIdx >= 0 {
		base = base[:braceIdx]
	}
	base = strings.TrimSpace(base)
	if base == "" {
		return ErrOutsideAllowedRoot
	}

	_, err := ValidatePathWithinRoot(base, m.cfg.PoolsRoot)
	return err
}

// CheckWriteAllowed ensures targetPath is inside an allocated storage pool
// and that adding incomingBytes does not exceed the pool quota.
func (m *Manager) CheckWriteAllowed(targetPath string, incomingBytes int64) error {
	m.mu.RLock()
	enforce := m.cfg.EnforceEnabled
	poolsRoot := m.cfg.PoolsRoot
	poolsCopy := make([]Pool, len(m.pools))
	copy(poolsCopy, m.pools)
	m.mu.RUnlock()

	if !enforce {
		return nil
	}

	resolved, err := ValidatePathWithinRoot(targetPath, poolsRoot)
	if err != nil {
		return err
	}

	pool, ok := matchMostSpecificPool(resolved, poolsCopy)
	if !ok {
		return ErrOutsideAllowedRoot
	}

	if incomingBytes < 0 {
		incomingBytes = 0
	}
	used := m.cachedDirSizeBytes(pool.MountPath)
	if used+incomingBytes > pool.QuotaBytes {
		return fmt.Errorf("%w: pool %q used %d + incoming %d > quota %d bytes", ErrQuotaExceeded, pool.ID, used, incomingBytes, pool.QuotaBytes)
	}

	return nil
}

func (m *Manager) cachedDirSizeBytes(mountPath string) int64 {
	m.sizeMu.RLock()
	entry, ok := m.sizeCache[mountPath]
	m.sizeMu.RUnlock()
	if ok && time.Since(entry.updatedAt) < 3*time.Second {
		return entry.bytes
	}
	used, _ := dirSizeBytes(mountPath)
	m.sizeMu.Lock()
	if m.sizeCache == nil {
		m.sizeCache = make(map[string]sizeCacheEntry)
	}
	m.sizeCache[mountPath] = sizeCacheEntry{bytes: used, updatedAt: time.Now()}
	m.sizeMu.Unlock()
	return used
}

func matchMostSpecificPool(absTarget string, pools []Pool) (Pool, bool) {
	var (
		best    Pool
		bestLen = -1
		found   bool
	)

	for _, p := range pools {
		absMount, err := filepath.Abs(filepath.Clean(p.MountPath))
		if err != nil {
			continue
		}
		if resolvedMount, err := filepath.EvalSymlinks(absMount); err == nil {
			absMount = resolvedMount
		}
		rel, err := filepath.Rel(absMount, absTarget)
		if err != nil {
			continue
		}
		if rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
			if len(absMount) > bestLen {
				best = p
				bestLen = len(absMount)
				found = true
			}
		}
	}

	return best, found
}

func dirSizeBytes(root string) (int64, bool) {
	info, err := os.Stat(root)
	if err != nil || !info.IsDir() {
		return 0, false
	}

	var total int64
	_ = filepath.WalkDir(root, func(_ string, d os.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return nil
		}
		if fi, err := d.Info(); err == nil && fi.Mode().IsRegular() {
			total += fi.Size()
		}
		return nil
	})
	return total, true
}
