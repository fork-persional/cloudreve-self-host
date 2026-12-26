//go:build windows

package storagepool

import (
	"syscall"
	"unsafe"
)

var (
	kernel32               = syscall.NewLazyDLL("kernel32.dll")
	procGetDiskFreeSpaceEx = kernel32.NewProc("GetDiskFreeSpaceExW")
)

func getHostDiskInfo(path string, reserveBytes int64) (HostDiskInfo, error) {
	ptr, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return HostDiskInfo{}, err
	}

	var freeBytesAvailable, totalBytes, totalFreeBytes uint64
	r1, _, callErr := procGetDiskFreeSpaceEx.Call(
		uintptr(unsafe.Pointer(ptr)),
		uintptr(unsafe.Pointer(&freeBytesAvailable)),
		uintptr(unsafe.Pointer(&totalBytes)),
		uintptr(unsafe.Pointer(&totalFreeBytes)),
	)
	if r1 == 0 {
		return HostDiskInfo{}, callErr
	}

	return HostDiskInfo{
		TotalBytes:   int64(totalBytes),
		FreeBytes:    int64(freeBytesAvailable),
		ReserveBytes: reserveBytes,
	}, nil
}
