import {
  Box,
  Button,
  Dialog,
  DialogContent,
  IconButton,
  Slide,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { TransitionProps } from "@mui/material/transitions";
import React, { useEffect, useMemo, useState } from "react";
import { useAppSelector } from "../../redux/hooks.ts";
import { getThemeGlassSx, islandPalette } from "../../theme/liquidIslandTheme.ts";
import { sizeToString } from "../../util";
import CrUri from "../../util/uri.ts";
import FileTypeIcon from "../FileManager/Explorer/FileTypeIcon.tsx";
import Add from "../Icons/Add.tsx";
import Dismiss from "../Icons/Dismiss.tsx";
import FolderOutlined from "../Icons/FolderOutlined.tsx";

export interface BatchUploadItem {
  id: string;
  file: File;
  name: string;
}

export interface BatchUploadSessionDialogProps {
  open: boolean;
  items: BatchUploadItem[];
  destination: string;
  onChangeDestination: () => void;
  onAddMore: () => void;
  onRemoveItem: (id: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}

const MobileSheetTransition = React.forwardRef(function MobileSheetTransition(
  props: TransitionProps & { children: React.ReactElement },
  ref: React.Ref<unknown>,
) {
  return <Slide direction="up" ref={ref} {...props} />;
});

const formatDestinationLabel = (dst: string): string => {
  if (!dst) {
    return "Thư mục gốc";
  }
  try {
    const uri = new CrUri(dst);
    const elements = uri.elements();
    if (!elements || elements.length === 0) {
      return "Thư mục gốc";
    }
    return elements.join(" / ");
  } catch {
    return dst;
  }
};

const isPreviewableImage = (file: File): boolean => {
  if (file.type && file.type.startsWith("image/")) {
    return true;
  }
  return /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name);
};

interface BatchItemRowProps {
  item: BatchUploadItem;
  onRemove: (id: string) => void;
}

const BatchItemRow = React.memo(({ item, onRemove }: BatchItemRowProps) => {
  const theme = useTheme();
  const mode = theme.palette.mode === "dark" ? "dark" : "light";
  const p = islandPalette[mode];
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isPreviewableImage(item.file)) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(item.file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [item.file]);

  const relativePath = (item.file as File & { webkitRelativePath?: string; fsPath?: string }).webkitRelativePath ||
    (item.file as File & { fsPath?: string }).fsPath ||
    "";

  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.5,
        px: 1.5,
        py: 1,
        borderRadius: 2.5,
        backgroundColor: mode === "light" ? "rgba(255, 255, 255, 0.56)" : "rgba(255, 255, 255, 0.05)",
        border: `1px solid ${p.glassBorder}`,
      }}
    >
      <Box
        sx={{
          width: 44,
          height: 44,
          borderRadius: 2,
          overflow: "hidden",
          flexShrink: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: mode === "light" ? "rgba(114, 93, 66, 0.08)" : "rgba(255, 255, 255, 0.08)",
        }}
      >
        {previewUrl ? (
          <Box
            component="img"
            src={previewUrl}
            alt={item.name}
            loading="lazy"
            decoding="async"
            sx={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              display: "block",
            }}
          />
        ) : (
          <FileTypeIcon name={item.name} fileType={0} />
        )}
      </Box>

      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          variant="body2"
          sx={{
            fontWeight: 700,
            color: p.ink,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {item.name}
        </Typography>
        <Typography
          variant="caption"
          sx={{
            color: p.inkSecondary,
            fontVariantNumeric: "tabular-nums",
            display: "block",
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {sizeToString(item.file.size)}
          {relativePath ? ` · ${relativePath}` : ""}
        </Typography>
      </Box>

      <IconButton
        aria-label={`Bỏ ${item.name}`}
        onClick={() => onRemove(item.id)}
        sx={{
          width: 40,
          height: 40,
          flexShrink: 0,
          color: p.inkSecondary,
          "&:hover": {
            color: p.coral,
            backgroundColor: mode === "light" ? "rgba(220, 109, 88, 0.12)" : "rgba(242, 145, 125, 0.16)",
          },
        }}
      >
        <Dismiss fontSize="small" />
      </IconButton>
    </Box>
  );
});

const BatchUploadSessionDialog = ({
  open,
  items,
  destination,
  onChangeDestination,
  onAddMore,
  onRemoveItem,
  onCancel,
  onConfirm,
}: BatchUploadSessionDialogProps) => {
  const theme = useTheme();
  const mode = theme.palette.mode === "dark" ? "dark" : "light";
  const p = islandPalette[mode];
  const isMobile = useMediaQuery(theme.breakpoints.down("sm"));
  const pathSelectOpen = useAppSelector((state) => !!state.globalState.pathSelectDialogOpen);

  const totalBytes = useMemo(() => items.reduce((sum, item) => sum + item.file.size, 0), [items]);
  const destinationLabel = useMemo(() => formatDestinationLabel(destination), [destination]);

  // Hide staging sheet temporarily while Cloudreve's PathSelection dialog is open so mobile has zero stacked backdrops.
  const visible = open && !pathSelectOpen;

  return (
    <Dialog
      open={visible}
      onClose={onCancel}
      fullWidth
      maxWidth="sm"
      TransitionComponent={isMobile ? MobileSheetTransition : undefined}
      sx={
        isMobile
          ? {
              "& .MuiDialog-container": {
                alignItems: "flex-end",
              },
            }
          : undefined
      }
      slotProps={{
        paper: {
          sx: {
            ...getThemeGlassSx(theme, true),
            ...(isMobile
              ? {
                  m: 0,
                  width: "100%",
                  maxWidth: "100%",
                  maxHeight: "88dvh",
                  borderRadius: "24px 24px 0 0",
                  borderBottom: "none",
                }
              : {
                  borderRadius: 4,
                  maxHeight: "82vh",
                }),
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          },
        },
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          px: 2.5,
          pt: 2,
          pb: 1.5,
          borderBottom: `1px solid ${p.divider}`,
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h6" sx={{ color: p.ink, lineHeight: 1.2 }}>
            Phiên tải lên
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: p.inkSecondary,
              fontVariantNumeric: "tabular-nums",
              fontWeight: 600,
            }}
          >
            {items.length} tệp · {sizeToString(totalBytes)}
          </Typography>
        </Box>
        <IconButton aria-label="Đóng phiên tải lên" onClick={onCancel} sx={{ width: 40, height: 40 }}>
          <Dismiss fontSize="small" />
        </IconButton>
      </Box>

      {/* Single destination folder selector for the whole session */}
      <Box sx={{ px: 2.5, pt: 1.75, pb: 1 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.25,
            px: 1.5,
            py: 1,
            borderRadius: 3,
            backgroundColor: p.accentSoft,
            border: `1px solid ${p.glassBorder}`,
          }}
        >
          <FolderOutlined sx={{ color: p.accent, flexShrink: 0 }} fontSize="small" />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="caption" sx={{ color: p.inkSecondary, display: "block", lineHeight: 1.1 }}>
              Nơi lưu chung cho cả phiên
            </Typography>
            <Typography
              variant="body2"
              sx={{
                fontWeight: 700,
                color: p.ink,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {destinationLabel}
            </Typography>
          </Box>
          <Button
            variant="outlined"
            size="small"
            onClick={onChangeDestination}
            sx={{
              flexShrink: 0,
              minHeight: 36,
              borderRadius: 999,
              whiteSpace: "nowrap",
            }}
          >
            Đổi thư mục
          </Button>
        </Box>
      </Box>

      {/* Scrollable staged files list */}
      <DialogContent
        sx={{
          px: 2.5,
          py: 1,
          flex: 1,
          overflowY: "auto",
        }}
      >
        {items.length === 0 ? (
          <Box sx={{ py: 5, textAlign: "center" }}>
            <Typography variant="body2" sx={{ color: p.inkSecondary, mb: 1.5 }}>
              Chưa có tệp nào trong phiên này.
            </Typography>
            <Button variant="outlined" startIcon={<Add />} onClick={onAddMore}>
              Thêm tệp
            </Button>
          </Box>
        ) : (
          <Stack spacing={1}>
            {items.map((item) => (
              <BatchItemRow key={item.id} item={item} onRemove={onRemoveItem} />
            ))}
          </Stack>
        )}
      </DialogContent>

      {/* Sticky action bar */}
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          px: 2.5,
          pt: 1.5,
          pb: isMobile ? "max(16px, env(safe-area-inset-bottom))" : 2,
          borderTop: `1px solid ${p.divider}`,
          flexWrap: "wrap",
        }}
      >
        <Button
          variant="outlined"
          startIcon={<Add />}
          onClick={onAddMore}
          sx={{ minHeight: 42, borderRadius: 999 }}
        >
          Thêm tệp
        </Button>
        <Stack direction="row" spacing={1}>
          <Button variant="text" onClick={onCancel} sx={{ minHeight: 42, borderRadius: 999, color: p.inkSecondary }}>
            Hủy
          </Button>
          <Button
            variant="contained"
            disabled={items.length === 0}
            onClick={onConfirm}
            sx={{ minHeight: 42, borderRadius: 999, px: 2.5 }}
          >
            Lưu tất cả ({items.length})
          </Button>
        </Stack>
      </Box>
    </Dialog>
  );
};

export default BatchUploadSessionDialog;
