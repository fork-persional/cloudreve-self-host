import { Box, ButtonBase, styled } from "@mui/material";
import * as React from "react";
import { islandPalette } from "../../../theme/liquidIslandTheme.ts";
import { NoWrapTypography } from "../../Common/StyledComponents.tsx";

const StyledButtonBase = styled(ButtonBase)<{
  active?: boolean;
}>(({ theme, active }) => {
  const mode = theme.palette.mode === "dark" ? "dark" : "light";
  const p = islandPalette[mode];
  return {
    borderRadius: 999,
    display: "flex",
    justifyContent: "left",
    alignItems: "center",
    width: "100%",
    color: active ? p.accent : p.ink,
    fontWeight: active ? 700 : 600,
    backgroundColor: active ? `${p.accentSoft}!important` : "transparent",
    boxShadow: active ? `inset 0 0 0 1px ${p.glassBorder}` : "none",
    transition: "transform 140ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease, color 180ms ease",
    "&:active": {
      transform: "scale(0.98)",
    },
  };
});

export interface SideNavItemBaseProps {
  active?: boolean;
  [key: string]: any;
}
export const SideNavItemBase = React.forwardRef(
  ({ active, ...rest }: SideNavItemBaseProps, ref: React.Ref<HTMLElement>) => {
    return <StyledButtonBase active={active} {...rest} ref={ref} />;
  },
);

const StyledSideNavItem = styled(SideNavItemBase)<{ level?: number }>(({ theme, level }) => ({
  "&:hover": {
    backgroundColor:
      theme.palette.mode === "dark" ? islandPalette.dark.accentSoft : islandPalette.light.accentSoft,
  },
  padding: "6px 10px",
  paddingLeft: `${24 + (level ?? 0) * 16}px`,
  minHeight: "38px",
  display: "flex",
  alignItems: "center",
}));

export interface SideNavItemProps extends SideNavItemBaseProps {
  icon?: React.ReactNode;
  label?: string | React.ReactNode;
  level?: number;
  [key: string]: any;
}

const SideNavItem = React.forwardRef(
  ({ icon, label, level, sx, ...rest }: SideNavItemProps, ref: React.Ref<HTMLElement>) => {
    return (
      <StyledSideNavItem
        level={level}
        sx={{
          ...sx,
        }}
        {...rest}
        ref={ref}
      >
        <Box
          sx={{
            width: 20,
            mr: "14px",
          }}
        >
          {icon}
        </Box>
        <NoWrapTypography variant={"body2"}>{label}</NoWrapTypography>
      </StyledSideNavItem>
    );
  },
);

export default SideNavItem;
