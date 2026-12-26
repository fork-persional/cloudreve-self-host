import { Box, ButtonBase, Paper, Typography, useTheme } from "@mui/material";
import { useMemo } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { GroupPermission } from "../../../api/user";
import SessionManager from "../../../session";
import { GroupBS } from "../../../session/utils";
import { getThemeGlassSx, islandPalette } from "../../../theme/liquidIslandTheme";
import CubeSync from "../../Icons/CubeSync";
import HomeOutlined from "../../Icons/HomeOutlined";
import SettingsOutlined from "../../Icons/SettingsOutlined";
import ShareAndroid from "../../Icons/ShareAndroid";
import WrenchSettings from "../../Icons/WrenchSettings";

const MobileBottomNav = () => {
  const theme = useTheme();
  const mode = theme.palette.mode === "dark" ? "dark" : "light";
  const p = islandPalette[mode];
  const navigate = useNavigate();
  const location = useLocation();
  const user = SessionManager.currentLoginOrNull();

  const isAdmin = useMemo(() => {
    return GroupBS(user?.user).enabled(GroupPermission.is_admin);
  }, [user?.user?.group?.permission]);

  const items = useMemo(() => {
    const base = [
      { label: "Files", path: "/home", icon: <HomeOutlined fontSize="small" /> },
      { label: "Shares", path: "/shares", icon: <ShareAndroid fontSize="small" /> },
      { label: "Tasks", path: "/tasks", icon: <CubeSync fontSize="small" /> },
    ];
    if (isAdmin) {
      base.push({ label: "Pools", path: "/admin/policy", icon: <WrenchSettings fontSize="small" /> });
    } else {
      base.push({ label: "Settings", path: "/settings", icon: <SettingsOutlined fontSize="small" /> });
    }
    return base;
  }, [isAdmin]);

  return (
    <Box
      component="nav"
      aria-label="Primary mobile navigation"
      sx={{
        position: "fixed",
        left: 12,
        right: 12,
        bottom: "max(12px, env(safe-area-inset-bottom))",
        zIndex: theme.zIndex.appBar + 2,
        pointerEvents: "none",
      }}
    >
      <Paper
        elevation={0}
        sx={{
          pointerEvents: "auto",
          display: "grid",
          gridTemplateColumns: `repeat(${items.length}, 1fr)`,
          gap: 0.5,
          p: 0.75,
          borderRadius: 999,
          ...getThemeGlassSx(theme, true),
        }}
      >
        {items.map((item) => {
          const active = location.pathname === item.path || location.pathname.startsWith(item.path + "/");
          return (
            <ButtonBase
              key={item.path}
              onClick={() => navigate(item.path)}
              aria-current={active ? "page" : undefined}
              sx={{
                minHeight: 48,
                borderRadius: 999,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 0.25,
                color: active ? p.accent : p.inkSecondary,
                backgroundColor: active ? p.accentSoft : "transparent",
                transition: "transform 140ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease, color 180ms ease",
                "&:active": {
                  transform: "scale(0.95)",
                },
              }}
            >
              {item.icon}
              <Typography variant="caption" sx={{ fontWeight: active ? 800 : 600, fontSize: "0.7rem", lineHeight: 1 }}>
                {item.label}
              </Typography>
            </ButtonBase>
          );
        })}
      </Paper>
    </Box>
  );
};

export default MobileBottomNav;
