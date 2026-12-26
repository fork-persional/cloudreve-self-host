import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import Grid from "@mui/material/Grid2";
import { useCallback, useEffect, useState } from "react";
import {
  createStoragePool,
  deleteStoragePool,
  getStoragePools,
  resizeStoragePool,
  StoragePoolOverview,
  StoragePoolStats,
} from "../../../api/storagePool";
import { useAppDispatch } from "../../../redux/hooks";
import { SecondaryButton } from "../../Common/StyledComponents";
import Add from "../../Icons/Add";
import ArrowSync from "../../Icons/ArrowSync";
import { BorderedCard } from "../Common/AdminCard";

const GIB = 1024 * 1024 * 1024;

function formatGB(bytes: number): string {
  return `${(bytes / GIB).toFixed(bytes < GIB ? 2 : 1)} GB`;
}

function bytesToWholeGBCeil(bytes: number): number {
  return Math.max(1, Math.ceil(bytes / GIB));
}

function bytesToWholeGBFloor(bytes: number): number {
  return Math.max(1, Math.floor(bytes / GIB));
}

interface StoragePoolsPanelProps {
  onPolicyCreated?: () => void;
}

const StoragePoolsPanel = ({ onPolicyCreated }: StoragePoolsPanelProps) => {
  const dispatch = useAppDispatch();
  const [overview, setOverview] = useState<StoragePoolOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newQuotaGB, setNewQuotaGB] = useState("10");
  const [autoPolicy, setAutoPolicy] = useState(true);

  const [resizeTarget, setResizeTarget] = useState<StoragePoolStats | null>(null);
  const [resizeQuotaGB, setResizeQuotaGB] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const fetchPools = useCallback(() => {
    setLoading(true);
    setError(null);
    dispatch(getStoragePools())
      .then((res) => setOverview(res))
      .catch((err) => setError(err?.message || "Failed to load storage pools"))
      .finally(() => setLoading(false));
  }, [dispatch]);

  useEffect(() => {
    fetchPools();
  }, [fetchPools]);

  const maxNewPoolGB = overview
    ? Math.max(0, bytesToWholeGBFloor(overview.host_disk.free_bytes - overview.host_disk.reserve_bytes))
    : 0;

  const handleCreate = async () => {
    const gb = Number(newQuotaGB);
    if (!newName.trim() || !Number.isFinite(gb) || gb < 1) {
      setError("Please enter a valid pool name and quota (>= 1 GB).");
      return;
    }
    if (gb > maxNewPoolGB) {
      setError(`Quota exceeds available host limit (${maxNewPoolGB} GB max after safety reserve).`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await dispatch(
        createStoragePool({
          name: newName.trim(),
          quota_bytes: Math.round(gb * GIB),
          auto_create_policy: autoPolicy,
        }),
      );
      setCreateOpen(false);
      setNewName("");
      setNewQuotaGB("10");
      fetchPools();
      if (autoPolicy && onPolicyCreated) {
        onPolicyCreated();
      }
    } catch (err: any) {
      setError(err?.message || "Failed to create storage pool");
    } finally {
      setSubmitting(false);
    }
  };

  const openResize = (pool: StoragePoolStats) => {
    setResizeTarget(pool);
    setResizeQuotaGB(String(Math.round(pool.quota_bytes / GIB)));
    setError(null);
  };

  const handleResize = async () => {
    if (!resizeTarget) return;
    const gb = Number(resizeQuotaGB);
    const minGB = bytesToWholeGBCeil(resizeTarget.min_quota_bytes);
    const maxGB = bytesToWholeGBFloor(resizeTarget.max_quota_bytes);

    if (!Number.isFinite(gb) || gb < minGB || gb > maxGB) {
      setError(`Allowed range for "${resizeTarget.name}": ${minGB} GB – ${maxGB} GB.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await dispatch(resizeStoragePool(resizeTarget.id, Math.round(gb * GIB)));
      setResizeTarget(null);
      fetchPools();
    } catch (err: any) {
      setError(err?.message || "Failed to resize storage pool");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (pool: StoragePoolStats) => {
    setSubmitting(true);
    setError(null);
    try {
      await dispatch(deleteStoragePool(pool.id));
      fetchPools();
    } catch (err: any) {
      setError(err?.message || "Failed to delete storage pool");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ mb: 4 }}>
      <Stack direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1} sx={{ mb: 1.5 }}>
        <Box>
          <Typography variant="h6" fontWeight={600}>
            Isolated Storage Pools
          </Typography>
          {overview && (
            <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
              Host: {formatGB(overview.host_disk.free_bytes)} free / {formatGB(overview.host_disk.total_bytes)} total
              {" · "}Safety reserve: {formatGB(overview.host_disk.reserve_bytes)}
              {" · "}Mode: {overview.driver_mode}
            </Typography>
          )}
        </Box>
        <Stack direction="row" spacing={1}>
          <SecondaryButton size="small" onClick={fetchPools} disabled={loading} startIcon={<ArrowSync />}>
            Refresh
          </SecondaryButton>
          <Button
            size="small"
            variant="contained"
            startIcon={<Add />}
            disabled={!overview || maxNewPoolGB < 1}
            onClick={() => {
              setError(null);
              setCreateOpen(true);
            }}
          >
            Add Pool
          </Button>
        </Stack>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 1.5 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {overview && (
        <Grid container spacing={2}>
          {overview.pools.map((pool) => {
            const minGB = bytesToWholeGBCeil(pool.min_quota_bytes);
            const maxGB = bytesToWholeGBFloor(pool.max_quota_bytes);
            return (
              <Grid key={pool.id} size={{ xs: 12, md: 6, lg: 4 }}>
                <BorderedCard sx={{ p: 2, height: "100%" }}>
                  <Stack spacing={1.25}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <Typography variant="subtitle1" fontWeight={600} noWrap>
                        {pool.name}
                      </Typography>
                      <Stack direction="row" spacing={0.5}>
                        {pool.is_default && <Chip size="small" label="Default" color="primary" variant="outlined" />}
                        <Chip
                          size="small"
                          label={overview.enforce_enabled ? "Isolated" : "Monitor"}
                          color={overview.enforce_enabled ? "success" : "default"}
                          variant="outlined"
                        />
                      </Stack>
                    </Stack>

                    <Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-all" }}>
                      {pool.mount_path}
                    </Typography>

                    <Box>
                      <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                        <Typography variant="body2">
                          {formatGB(pool.used_bytes)} / {formatGB(pool.quota_bytes)}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          {pool.usage_percent}%
                        </Typography>
                      </Stack>
                      <LinearProgress
                        variant="determinate"
                        value={pool.usage_percent}
                        color={pool.usage_percent >= 90 ? "error" : pool.usage_percent >= 75 ? "warning" : "primary"}
                        sx={{ height: 8, borderRadius: 4 }}
                      />
                    </Box>

                    <Typography variant="caption" color="text.secondary">
                      Safe resize range: {minGB} GB – {maxGB} GB
                    </Typography>

                    <Stack direction="row" spacing={1} justifyContent="flex-end">
                      {!pool.is_default && (
                        <Button
                          size="small"
                          color="error"
                          disabled={submitting || pool.used_bytes > 0}
                          onClick={() => handleDelete(pool)}
                        >
                          Delete
                        </Button>
                      )}
                      <Button size="small" variant="outlined" disabled={submitting} onClick={() => openResize(pool)}>
                        Resize Quota
                      </Button>
                    </Stack>
                  </Stack>
                </BorderedCard>
              </Grid>
            );
          })}
        </Grid>
      )}

      <Dialog open={createOpen} onClose={() => !submitting && setCreateOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Add Storage Pool</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              label="Pool Name"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Family Videos"
              fullWidth
            />
            <TextField
              label="Quota (GB)"
              type="number"
              value={newQuotaGB}
              onChange={(e) => setNewQuotaGB(e.target.value)}
              helperText={`Allowed range: 1 GB – ${maxNewPoolGB} GB`}
              slotProps={{ htmlInput: { min: 1, max: maxNewPoolGB, step: 1 } }}
              fullWidth
            />
            <FormControlLabel
              control={<Checkbox checked={autoPolicy} onChange={(e) => setAutoPolicy(e.target.checked)} />}
              label="Also create matching local storage policy (25 MB chunks)"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleCreate} disabled={submitting}>
            Create
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={Boolean(resizeTarget)} onClose={() => !submitting && setResizeTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Resize Quota: {resizeTarget?.name}</DialogTitle>
        <DialogContent>
          {resizeTarget && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Typography variant="body2" color="text.secondary">
                Current usage: {formatGB(resizeTarget.used_bytes)} · Current quota: {formatGB(resizeTarget.quota_bytes)}
              </Typography>
              <TextField
                label="New Quota (GB)"
                type="number"
                value={resizeQuotaGB}
                onChange={(e) => setResizeQuotaGB(e.target.value)}
                helperText={`Allowed range: ${bytesToWholeGBCeil(resizeTarget.min_quota_bytes)} GB – ${bytesToWholeGBFloor(resizeTarget.max_quota_bytes)} GB`}
                slotProps={{
                  htmlInput: {
                    min: bytesToWholeGBCeil(resizeTarget.min_quota_bytes),
                    max: bytesToWholeGBFloor(resizeTarget.max_quota_bytes),
                    step: 1,
                  },
                }}
                fullWidth
              />
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResizeTarget(null)} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={handleResize} disabled={submitting}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default StoragePoolsPanel;
