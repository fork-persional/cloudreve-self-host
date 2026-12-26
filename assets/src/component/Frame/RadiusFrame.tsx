import { Box, styled } from "@mui/material";
import { getThemeGlassSx } from "../../theme/liquidIslandTheme.ts";

export const RadiusFrame = styled(Box)<{
  withBorder?: boolean;
  square?: boolean;
}>(({ theme, withBorder, square }) => ({
  borderRadius: square ? 0 : 20,
  ...getThemeGlassSx(theme, false),
  border: withBorder ? getThemeGlassSx(theme, false).border : "none",
}));
