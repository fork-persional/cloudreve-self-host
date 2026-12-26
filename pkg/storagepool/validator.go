package storagepool

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var (
	// ErrInvalidPoolName is returned when a pool name contains unsupported characters.
	ErrInvalidPoolName = errors.New("invalid pool name")
	// ErrOutsideAllowedRoot is returned when a path resolves outside the allowed storage pools root.
	ErrOutsideAllowedRoot = errors.New("path is outside allowed storage pools root")
	// ErrQuotaExceeded is returned when a write would exceed the pool's allocated quota.
	ErrQuotaExceeded = errors.New("storage pool quota exceeded")
	// ErrPoolNotFound is returned when a requested pool ID does not exist.
	ErrPoolNotFound = errors.New("storage pool not found")
	// ErrPoolNotEmpty is returned when attempting to delete a non-empty pool.
	ErrPoolNotEmpty = errors.New("storage pool is not empty")
	// ErrCannotDeleteDefault is returned when attempting to delete the default pool.
	ErrCannotDeleteDefault = errors.New("cannot delete default storage pool")
	// ErrInvalidQuotaRange is returned when a requested quota is outside safe bounds.
	ErrInvalidQuotaRange = errors.New("requested quota is outside allowed bounds")

	poolSlugRe = regexp.MustCompile(`[^a-z0-9-]+`)
)

// QuotaBoundsError provides structured min/max bounds for API/UI error reporting.
type QuotaBoundsError struct {
	RequestedBytes int64
	MinBytes       int64
	MaxBytes       int64
	UsedBytes      int64
}

func (e *QuotaBoundsError) Error() string {
	return fmt.Sprintf(
		"%s: requested %d bytes, allowed range [%d, %d] bytes (used: %d bytes)",
		ErrInvalidQuotaRange.Error(),
		e.RequestedBytes,
		e.MinBytes,
		e.MaxBytes,
		e.UsedBytes,
	)
}

func (e *QuotaBoundsError) Unwrap() error {
	return ErrInvalidQuotaRange
}

// SlugifyPoolName converts a human-readable pool name into a safe directory/ID slug.
func SlugifyPoolName(name string) (string, error) {
	trimmed := strings.TrimSpace(strings.ToLower(name))
	if trimmed == "" {
		return "", fmt.Errorf("%w: name cannot be empty", ErrInvalidPoolName)
	}

	slug := strings.ReplaceAll(trimmed, "_", "-")
	slug = strings.ReplaceAll(slug, " ", "-")
	slug = poolSlugRe.ReplaceAllString(slug, "-")
	slug = strings.Trim(slug, "-")

	if len(slug) < 2 || len(slug) > 48 {
		return "", fmt.Errorf("%w: slug must be between 2 and 48 characters", ErrInvalidPoolName)
	}

	return slug, nil
}

// ValidatePathWithinRoot ensures targetPath stays strictly inside allowedRoot
// after cleaning and resolving any existing symlinks.
func ValidatePathWithinRoot(targetPath, allowedRoot string) (string, error) {
	if strings.TrimSpace(targetPath) == "" || strings.TrimSpace(allowedRoot) == "" {
		return "", fmt.Errorf("%w: empty path", ErrOutsideAllowedRoot)
	}

	absRoot, err := filepath.Abs(filepath.Clean(allowedRoot))
	if err != nil {
		return "", fmt.Errorf("%w: invalid root: %v", ErrOutsideAllowedRoot, err)
	}
	if resolvedRoot, err := filepath.EvalSymlinks(absRoot); err == nil {
		absRoot = resolvedRoot
	}

	var absTarget string
	if filepath.IsAbs(targetPath) {
		absTarget, err = filepath.Abs(filepath.Clean(targetPath))
	} else {
		absTarget, err = filepath.Abs(filepath.Join(absRoot, filepath.Clean(targetPath)))
	}
	if err != nil {
		return "", fmt.Errorf("%w: invalid target: %v", ErrOutsideAllowedRoot, err)
	}

	// Resolve symlinks for the deepest existing ancestor to defeat symlink escapes.
	resolvedTarget, err := resolveExistingPrefix(absTarget)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrOutsideAllowedRoot, err)
	}

	rel, err := filepath.Rel(absRoot, resolvedTarget)
	if err != nil {
		return "", fmt.Errorf("%w: %v", ErrOutsideAllowedRoot, err)
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", fmt.Errorf("%w: %q escapes %q", ErrOutsideAllowedRoot, targetPath, absRoot)
	}

	return resolvedTarget, nil
}

func resolveExistingPrefix(absPath string) (string, error) {
	clean := filepath.Clean(absPath)
	cur := clean
	var missing []string

	for {
		resolved, err := filepath.EvalSymlinks(cur)
		if err == nil {
			for i := len(missing) - 1; i >= 0; i-- {
				resolved = filepath.Join(resolved, missing[i])
			}
			return filepath.Clean(resolved), nil
		}
		if !errors.Is(err, os.ErrNotExist) {
			return "", err
		}

		parent := filepath.Dir(cur)
		if parent == cur {
			return clean, nil
		}
		missing = append(missing, filepath.Base(cur))
		cur = parent
	}
}

// ComputeMinQuotaBytes calculates the smallest safe quota allowed for a pool.
// It guarantees at least max(MinPoolQuotaBytes, usedBytes + max(MinSafetyMarginBytes, 5% of usedBytes)).
func ComputeMinQuotaBytes(usedBytes int64) int64 {
	if usedBytes < 0 {
		usedBytes = 0
	}
	margin := usedBytes / 20 // 5% safety margin
	if margin < MinSafetyMarginBytes {
		margin = MinSafetyMarginBytes
	}
	minBytes := usedBytes + margin
	if minBytes < MinPoolQuotaBytes {
		minBytes = MinPoolQuotaBytes
	}
	return minBytes
}

// ComputeMaxQuotaBytes calculates the maximum safe quota allowed for a pool
// given its current quota, remaining host free space, and the safety reserve.
func ComputeMaxQuotaBytes(currentQuotaBytes, hostFreeBytes, reserveBytes int64) int64 {
	if reserveBytes < 0 {
		reserveBytes = 0
	}
	expandable := hostFreeBytes - reserveBytes
	if expandable < 0 {
		expandable = 0
	}
	maxBytes := currentQuotaBytes + expandable
	if maxBytes < currentQuotaBytes {
		return currentQuotaBytes
	}
	return maxBytes
}

// ValidateQuotaBounds verifies newQuotaBytes is within [minAllowed, maxAllowed].
func ValidateQuotaBounds(newQuotaBytes, usedBytes, currentQuotaBytes, hostFreeBytes, reserveBytes int64) error {
	minBytes := ComputeMinQuotaBytes(usedBytes)
	maxBytes := ComputeMaxQuotaBytes(currentQuotaBytes, hostFreeBytes, reserveBytes)

	if maxBytes < minBytes {
		// Edge case when host is nearly full: do not allow shrinking below used+margin,
		// and do not allow growing beyond current quota.
		maxBytes = minBytes
	}

	if newQuotaBytes < minBytes || newQuotaBytes > maxBytes {
		return &QuotaBoundsError{
			RequestedBytes: newQuotaBytes,
			MinBytes:       minBytes,
			MaxBytes:       maxBytes,
			UsedBytes:      usedBytes,
		}
	}

	return nil
}
