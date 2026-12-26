import { LinearProgress, linearProgressClasses, Skeleton, styled, Typography } from "@mui/material";
import { memo, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "../../../redux/hooks.ts";
import { updateUserCapacity } from "../../../redux/thunks/filemanager.ts";
import { islandPalette } from "../../../theme/liquidIslandTheme.ts";
import { sizeToString } from "../../../util";
import { RadiusFrame } from "../RadiusFrame.tsx";

const StyledBox = styled(RadiusFrame)(({ theme }) => ({
  padding: theme.spacing(1.5, 2),
  margin: theme.spacing(0, 1.5),
  borderRadius: 20,
}));

const StorageHeaderContainer = styled("div")(() => ({
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
}));

const BorderLinearProgress = styled(LinearProgress)<{ warning: boolean }>(({ theme, warning }) => {
  const mode = theme.palette.mode === "dark" ? "dark" : "light";
  const p = islandPalette[mode];
  return {
    height: 9,
    borderRadius: 999,
    [`&.${linearProgressClasses.colorPrimary}`]: {
      backgroundColor: mode === "light" ? "rgba(114, 93, 66, 0.12)" : "rgba(255, 255, 255, 0.10)",
    },
    [`& .${linearProgressClasses.bar}`]: {
      borderRadius: 999,
      backgroundColor: warning ? p.coral : p.accent,
    },
    marginTop: theme.spacing(1),
    marginBottom: theme.spacing(0.75),
  };
});

const StorageSummary = memo(() => {
  const { t } = useTranslation("application");
  const dispatch = useAppDispatch();
  const capacity = useAppSelector((state) => state.fileManager[0].capacity);
  useEffect(() => {
    if (!capacity) {
      dispatch(updateUserCapacity(0));
    }
  }, [capacity, dispatch]);

  const percent = capacity && capacity.total > 0 ? Math.min(100, Math.round((capacity.used / capacity.total) * 100)) : 0;

  return (
    <StyledBox withBorder>
      <StorageHeaderContainer>
        <Typography variant="subtitle2">{t("application:navbar.storage")}</Typography>
        {capacity && (
          <Typography variant="caption" color="text.secondary" sx={{ fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
            {percent}%
          </Typography>
        )}
      </StorageHeaderContainer>
      {capacity && (
        <BorderLinearProgress
          warning={capacity.used > capacity.total}
          variant="determinate"
          value={percent}
          aria-label="Storage usage"
        />
      )}
      {!capacity && <Skeleton sx={{ mt: 1, mb: 0.75, height: 9, borderRadius: 999 }} variant="rounded" />}
      <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
        {capacity ? (
          `${sizeToString(capacity.used)} / ${sizeToString(capacity.total)}`
        ) : (
          <Skeleton sx={{ width: "60%" }} variant="text" />
        )}
      </Typography>
    </StyledBox>
  );
});

export default StorageSummary;
