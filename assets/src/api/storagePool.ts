import { send, ThunkResponse } from "./request";
import { AdminStoragePolicy } from "./dashboard";

export interface StoragePool {
  id: string;
  name: string;
  mount_path: string;
  quota_bytes: number;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface StoragePoolStats extends StoragePool {
  used_bytes: number;
  free_bytes: number;
  min_quota_bytes: number;
  max_quota_bytes: number;
  usage_percent: number;
  directory_ready: boolean;
}

export interface HostDiskInfo {
  total_bytes: number;
  free_bytes: number;
  reserve_bytes: number;
}

export interface StoragePoolOverview {
  enforce_enabled: boolean;
  driver_mode: string;
  pools_root: string;
  host_disk: HostDiskInfo;
  pools: StoragePoolStats[];
}

export interface CreateStoragePoolArgs {
  name: string;
  quota_bytes: number;
  auto_create_policy?: boolean;
}

export interface CreateStoragePoolResponse {
  pool: StoragePoolStats;
  policy?: AdminStoragePolicy;
}

const defaultOpts = {
  throwError: true,
};

export function getStoragePools(): ThunkResponse<StoragePoolOverview> {
  return async (dispatch) => {
    return await dispatch(
      send(
        `/admin/storage-pools`,
        { method: "GET" },
        {
          ...defaultOpts,
        },
      ),
    );
  };
}

export function createStoragePool(args: CreateStoragePoolArgs): ThunkResponse<CreateStoragePoolResponse> {
  return async (dispatch) => {
    return await dispatch(
      send(
        `/admin/storage-pools`,
        { method: "POST", data: args },
        {
          ...defaultOpts,
        },
      ),
    );
  };
}

export function resizeStoragePool(id: string, quotaBytes: number): ThunkResponse<StoragePoolStats> {
  return async (dispatch) => {
    return await dispatch(
      send(
        `/admin/storage-pools/${encodeURIComponent(id)}`,
        { method: "PATCH", data: { quota_bytes: quotaBytes } },
        {
          ...defaultOpts,
        },
      ),
    );
  };
}

export function deleteStoragePool(id: string): ThunkResponse<void> {
  return async (dispatch) => {
    return await dispatch(
      send(
        `/admin/storage-pools/${encodeURIComponent(id)}`,
        { method: "DELETE" },
        {
          ...defaultOpts,
        },
      ),
    );
  };
}
