package storagepool

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func newTestManager(t *testing.T, hostFreeBytes, reserveBytes, defaultQuota int64) (*Manager, string) {
	t.Helper()
	tmp := t.TempDir()
	poolsRoot := filepath.Join(tmp, "uploads")
	registryPath := filepath.Join(tmp, "storage_pools.json")

	m, err := NewManager(Config{
		EnforceEnabled: true,
		PoolsRoot:      poolsRoot,
		RegistryPath:   registryPath,
		ReserveBytes:   reserveBytes,
		DefaultQuota:   defaultQuota,
		Driver:         &DirQuotaDriver{},
	})
	if err != nil {
		t.Fatalf("NewManager failed: %v", err)
	}

	m.diskInfoFunc = func(_ context.Context) (HostDiskInfo, error) {
		return HostDiskInfo{
			TotalBytes:   200 * GiB,
			FreeBytes:    hostFreeBytes,
			ReserveBytes: reserveBytes,
		}, nil
	}

	return m, poolsRoot
}

func TestValidatePathWithinRoot(t *testing.T) {
	root := t.TempDir()
	inside := filepath.Join(root, "user1", "photo.jpg")
	if _, err := ValidatePathWithinRoot(inside, root); err != nil {
		t.Fatalf("expected valid path inside root, got error: %v", err)
	}

	outside := filepath.Join(root, "..", "etc", "passwd")
	if _, err := ValidatePathWithinRoot(outside, root); !errors.Is(err, ErrOutsideAllowedRoot) {
		t.Fatalf("expected ErrOutsideAllowedRoot for traversal, got: %v", err)
	}
}

func TestValidateQuotaBounds(t *testing.T) {
	used := 10 * GiB
	current := 30 * GiB
	hostFree := 100 * GiB
	reserve := 15 * GiB

	// Below used + 5% safety margin (10.5 GiB) -> rejected.
	err := ValidateQuotaBounds(10*GiB, used, current, hostFree, reserve)
	if !errors.Is(err, ErrInvalidQuotaRange) {
		t.Fatalf("expected ErrInvalidQuotaRange below min, got: %v", err)
	}

	// Above current + (hostFree - reserve) = 115 GiB -> rejected.
	err = ValidateQuotaBounds(116*GiB, used, current, hostFree, reserve)
	if !errors.Is(err, ErrInvalidQuotaRange) {
		t.Fatalf("expected ErrInvalidQuotaRange above max, got: %v", err)
	}

	// Valid resize to 50 GiB -> allowed.
	if err := ValidateQuotaBounds(50*GiB, used, current, hostFree, reserve); err != nil {
		t.Fatalf("expected valid quota 50 GiB, got: %v", err)
	}
}

func TestManagerLifecycleAndWriteGuard(t *testing.T) {
	ctx := context.Background()
	m, root := newTestManager(t, 100*GiB, 15*GiB, 30*GiB)

	// Overview includes default 30 GiB pool.
	ov, err := m.Overview(ctx)
	if err != nil {
		t.Fatalf("Overview failed: %v", err)
	}
	if len(ov.Pools) != 1 || ov.Pools[0].ID != DefaultPoolID || ov.Pools[0].QuotaBytes != 30*GiB {
		t.Fatalf("unexpected default pool: %+v", ov.Pools)
	}

	// Create a new pool.
	created, err := m.CreatePool(ctx, "Family Videos", 10*GiB)
	if err != nil {
		t.Fatalf("CreatePool failed: %v", err)
	}
	if created.ID != "family-videos" {
		t.Fatalf("expected slug family-videos, got %s", created.ID)
	}

	// Cannot delete default pool.
	if err := m.DeletePool(ctx, DefaultPoolID); !errors.Is(err, ErrCannotDeleteDefault) {
		t.Fatalf("expected ErrCannotDeleteDefault, got: %v", err)
	}

	// Resize new pool within bounds.
	resized, err := m.ResizePool(ctx, created.ID, 20*GiB)
	if err != nil {
		t.Fatalf("ResizePool failed: %v", err)
	}
	if resized.QuotaBytes != 20*GiB {
		t.Fatalf("expected 20 GiB, got %d", resized.QuotaBytes)
	}

	// Block write outside root.
	if err := m.CheckWriteAllowed(filepath.Join(root, "..", "escape.bin"), 1024); !errors.Is(err, ErrOutsideAllowedRoot) {
		t.Fatalf("expected ErrOutsideAllowedRoot, got: %v", err)
	}

	// Block write exceeding pool quota.
	if err := m.CheckWriteAllowed(filepath.Join(created.MountPath, "big.mp4"), 21*GiB); !errors.Is(err, ErrQuotaExceeded) {
		t.Fatalf("expected ErrQuotaExceeded, got: %v", err)
	}

	// Block deleting non-empty pool.
	dummyFile := filepath.Join(created.MountPath, "clip.mp4")
	if err := os.WriteFile(dummyFile, []byte("hello"), 0o600); err != nil {
		t.Fatalf("write dummy file failed: %v", err)
	}
	if err := m.DeletePool(ctx, created.ID); !errors.Is(err, ErrPoolNotEmpty) {
		t.Fatalf("expected ErrPoolNotEmpty, got: %v", err)
	}

	// Delete after clearing file succeeds.
	if err := os.Remove(dummyFile); err != nil {
		t.Fatalf("remove dummy file failed: %v", err)
	}
	if err := m.DeletePool(ctx, created.ID); err != nil {
		t.Fatalf("DeletePool failed: %v", err)
	}
}
