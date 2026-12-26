import { Theme, ThemeOptions } from "@mui/material/styles";

/**
 * Liquid Glass x Animal Island UI design tokens.
 * Blends warm parchment / lagoon twilight frosted translucency
 * with rounded pill geometry, soft tactile press states, and mint-teal accent.
 */
export const islandPalette = {
  light: {
    backdrop: "#f6f1e3",
    backdropGlowA: "rgba(25, 200, 185, 0.14)",
    backdropGlowB: "rgba(136, 157, 240, 0.12)",
    backdropGlowC: "rgba(248, 166, 178, 0.11)",
    glass: "rgba(255, 253, 246, 0.76)",
    glassStrong: "rgba(255, 254, 249, 0.88)",
    glassBorder: "rgba(114, 93, 66, 0.14)",
    glassSpecular: "rgba(255, 255, 255, 0.82)",
    ink: "#4e3f2d",
    inkSecondary: "#76654f",
    accent: "#0fa89b",
    accentHover: "#0c8f84",
    accentSoft: "rgba(25, 200, 185, 0.16)",
    accentShadow: "rgba(12, 118, 109, 0.34)",
    coral: "#dc6d58",
    sage: "#4c9e64",
    sun: "#c98b18",
    sky: "#5c7ad6",
    divider: "rgba(114, 93, 66, 0.13)",
  },
  dark: {
    backdrop: "#0d161f",
    backdropGlowA: "rgba(45, 212, 197, 0.14)",
    backdropGlowB: "rgba(136, 157, 240, 0.12)",
    backdropGlowC: "rgba(130, 213, 187, 0.08)",
    glass: "rgba(19, 30, 41, 0.70)",
    glassStrong: "rgba(23, 35, 48, 0.88)",
    glassBorder: "rgba(255, 255, 255, 0.11)",
    glassSpecular: "rgba(255, 255, 255, 0.16)",
    ink: "#f4efe6",
    inkSecondary: "#b2c0c9",
    accent: "#2dd4c5",
    accentHover: "#4be0d3",
    accentSoft: "rgba(45, 212, 197, 0.18)",
    accentShadow: "rgba(0, 0, 0, 0.42)",
    coral: "#f2917d",
    sage: "#7bc993",
    sun: "#f2c14e",
    sky: "#8ca6f6",
    divider: "rgba(255, 255, 255, 0.10)",
  },
} as const;

export const getLiquidBackdrop = (mode: "light" | "dark") => {
  const p = islandPalette[mode];
  return [
    `radial-gradient(64rem 42rem at 8% -6%, ${p.backdropGlowA}, transparent 60%)`,
    `radial-gradient(56rem 40rem at 96% 8%, ${p.backdropGlowB}, transparent 58%)`,
    `radial-gradient(48rem 36rem at 52% 108%, ${p.backdropGlowC}, transparent 62%)`,
    p.backdrop,
  ].join(", ");
};

export const getGlassSurface = (mode: "light" | "dark", strong = false) => {
  const p = islandPalette[mode];
  return {
    backgroundColor: strong ? p.glassStrong : p.glass,
    backdropFilter: "blur(22px) saturate(165%)",
    WebkitBackdropFilter: "blur(22px) saturate(165%)",
    border: `1px solid ${p.glassBorder}`,
    boxShadow:
      mode === "light"
        ? `inset 0 1px 0 ${p.glassSpecular}, 0 8px 28px rgba(78, 63, 45, 0.08)`
        : `inset 0 1px 0 ${p.glassSpecular}, 0 10px 32px rgba(0, 0, 0, 0.34)`,
  };
};

export const applyLiquidIslandOverrides = (baseConfig: ThemeOptions): ThemeOptions => {
  const mode: "light" | "dark" = baseConfig.palette?.mode === "dark" ? "dark" : "light";
  const p = islandPalette[mode];

  return {
    ...baseConfig,
    palette: {
      ...baseConfig.palette,
      mode,
      primary: {
        main: p.accent,
        light: mode === "light" ? "#2ec9bc" : "#6ce8dd",
        dark: p.accentHover,
        contrastText: mode === "light" ? "#ffffff" : "#0b2220",
      },
      secondary: {
        main: p.sky,
      },
      success: {
        main: p.sage,
      },
      warning: {
        main: p.sun,
      },
      error: {
        main: p.coral,
      },
      background: {
        default: p.backdrop,
        paper: p.glassStrong,
      },
      text: {
        primary: p.ink,
        secondary: p.inkSecondary,
      },
      divider: p.divider,
    },
    typography: {
      ...baseConfig.typography,
      fontFamily: '"Nunito", "Roboto", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      h4: { fontWeight: 800, letterSpacing: "-0.02em" },
      h5: { fontWeight: 800, letterSpacing: "-0.015em" },
      h6: { fontWeight: 700, letterSpacing: "-0.01em" },
      subtitle1: { fontWeight: 700 },
      subtitle2: { fontWeight: 700 },
      button: { fontWeight: 700, textTransform: "none" },
    },
    shape: {
      ...baseConfig.shape,
      borderRadius: 20,
    },
    components: {
      ...baseConfig.components,
      MuiCssBaseline: {
        styleOverrides: {
          body: {
            overscrollBehavior: "none",
            background: getLiquidBackdrop(mode),
            backgroundAttachment: "fixed",
            color: p.ink,
            fontVariantNumeric: "tabular-nums",
          },
          "::selection": {
            backgroundColor: p.accentSoft,
            color: p.ink,
          },
          "input, textarea": {
            caretColor: p.accent,
          },
          "*:focus-visible": {
            outline: `2px solid ${p.accent}`,
            outlineOffset: "2px",
          },
          "@media (prefers-reduced-motion: reduce)": {
            "*, *::before, *::after": {
              animationDuration: "0.01ms !important",
              animationIterationCount: "1 !important",
              transitionDuration: "0.01ms !important",
            },
          },
        },
      },
      MuiButton: {
        defaultProps: {
          disableElevation: true,
        },
        styleOverrides: {
          root: {
            textTransform: "none",
            borderRadius: 999,
            fontWeight: 700,
            paddingInline: 18,
            transition: "transform 140ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease, box-shadow 180ms ease",
            "&:active": {
              transform: "translateY(1px) scale(0.985)",
            },
          },
          containedPrimary: {
            backgroundColor: p.accent,
            boxShadow: `inset 0 1px 0 rgba(255, 255, 255, 0.35), 0 3px 0 0 ${p.accentShadow}`,
            "&:hover": {
              backgroundColor: p.accentHover,
              boxShadow:
                mode === "light"
                  ? `inset 0 1px 0 rgba(255, 255, 255, 0.4), 0 4px 12px rgba(78, 63, 45, 0.16), 0 2px 0 0 ${p.accentShadow}`
                  : `inset 0 1px 0 rgba(255, 255, 255, 0.4), 0 4px 14px rgba(0, 0, 0, 0.36), 0 2px 0 0 ${p.accentShadow}`,
            },
            "&:active": {
              transform: "translateY(2px)",
              boxShadow: `0 1px 0 0 ${p.accentShadow}`,
            },
          },
          outlined: {
            borderColor: p.glassBorder,
            backgroundColor: mode === "light" ? "rgba(255,255,255,0.45)" : "rgba(255,255,255,0.04)",
            "&:hover": {
              borderColor: p.accent,
              backgroundColor: p.accentSoft,
            },
          },
        },
      },
      MuiIconButton: {
        styleOverrides: {
          root: {
            borderRadius: 999,
            transition: "transform 140ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms ease",
            "&:hover": {
              backgroundColor: p.accentSoft,
            },
            "&:active": {
              transform: "scale(0.94)",
            },
          },
        },
      },
      MuiPaper: {
        styleOverrides: {
          root: {
            backgroundImage: "none",
          },
          rounded: {
            borderRadius: 20,
          },
        },
      },
      MuiCard: {
        styleOverrides: {
          root: {
            borderRadius: 20,
            ...getGlassSurface(mode),
          },
        },
      },
      MuiDialog: {
        styleOverrides: {
          paper: {
            borderRadius: 24,
            ...getGlassSurface(mode, true),
          },
        },
      },
      MuiPopover: {
        styleOverrides: {
          paper: {
            borderRadius: 20,
            ...getGlassSurface(mode, true),
          },
        },
      },
      MuiMenu: {
        styleOverrides: {
          paper: {
            borderRadius: 18,
            ...getGlassSurface(mode, true),
          },
          list: {
            padding: "6px",
          },
        },
      },
      MuiMenuItem: {
        styleOverrides: {
          root: {
            borderRadius: 12,
            margin: "2px 0",
            padding: "8px 12px",
            minHeight: 40,
            "&:hover": {
              backgroundColor: p.accentSoft,
            },
          },
        },
      },
      MuiChip: {
        styleOverrides: {
          root: {
            borderRadius: 999,
            fontWeight: 700,
          },
        },
      },
      MuiListItemButton: {
        styleOverrides: {
          root: {
            borderRadius: 999,
          },
        },
      },
      MuiTab: {
        styleOverrides: {
          root: {
            textTransform: "none",
            fontWeight: 700,
            borderRadius: 999,
            minHeight: 40,
          },
        },
      },
      MuiLinearProgress: {
        styleOverrides: {
          root: {
            borderRadius: 999,
            height: 9,
            backgroundColor: mode === "light" ? "rgba(114, 93, 66, 0.12)" : "rgba(255, 255, 255, 0.10)",
          },
          bar: {
            borderRadius: 999,
          },
        },
      },
      MuiFilledInput: {
        styleOverrides: {
          root: {
            borderRadius: 16,
            backgroundColor: mode === "light" ? "rgba(255, 255, 255, 0.58)" : "rgba(255, 255, 255, 0.06)",
            border: `1px solid ${p.glassBorder}`,
            "&::before, &::after": {
              borderBottom: "none",
            },
            "&:hover:not(.Mui-disabled, .Mui-error):before": {
              borderBottom: "none",
            },
            "&.Mui-focused": {
              borderColor: p.accent,
              backgroundColor: mode === "light" ? "rgba(255, 255, 255, 0.85)" : "rgba(255, 255, 255, 0.10)",
            },
          },
        },
      },
      MuiOutlinedInput: {
        styleOverrides: {
          root: {
            borderRadius: 16,
            backgroundColor: mode === "light" ? "rgba(255, 255, 255, 0.55)" : "rgba(255, 255, 255, 0.05)",
            "& fieldset": {
              borderColor: p.glassBorder,
            },
            "&:hover fieldset": {
              borderColor: p.accent,
            },
          },
        },
      },
      MuiTooltip: {
        defaultProps: {
          enterDelay: 400,
        },
        styleOverrides: {
          tooltip: {
            borderRadius: 12,
            fontWeight: 600,
            ...getGlassSurface(mode, true),
            color: p.ink,
          },
        },
      },
      MuiToggleButton: {
        styleOverrides: {
          root: {
            textTransform: "none",
            borderRadius: 999,
            borderColor: p.glassBorder,
          },
        },
      },
      MuiAlert: {
        styleOverrides: {
          root: {
            borderRadius: 16,
          },
        },
      },
      MuiSkeleton: {
        defaultProps: {
          animation: "wave",
        },
      },
    },
  };
};

export const getThemeGlassSx = (theme: Theme, strong = false) =>
  getGlassSurface(theme.palette.mode === "dark" ? "dark" : "light", strong);
