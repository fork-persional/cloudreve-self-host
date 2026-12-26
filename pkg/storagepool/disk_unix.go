//go:build !windows

package storagepool

import "syscall"

func getHostDiskInfo(path string, reserveBytes int64) (HostDiskInfo, error) {
	var stat syscall.Statfs_t
	if err := syscall.Statfs(path, &stat); err != nil {
		return HostDiskInfo{}, err
	}

	total := int64(stat.Blocks) * int64(stat.Bsize)
	free := int64(stat.Bavail) * int64(stat.Bsize)
	return HostDiskInfo{
		TotalBytes:   total,
		FreeBytes:    free,
		ReserveBytes: reserveBytes,
	}, nil
}
