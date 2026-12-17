/** Chart / SVG palette aligned with CSS semantic tokens in styles.css. */

export const DEFAULT_THEME_COLORS = {
  primary: "#0F766E",
  primaryHover: "#0D5F59",
  positive: "#047857",
  savings: "#0891B2",
  negative: "#B42318",
  warning: "#A16207",
  accent: "#155E75",
  textSecondary: "#526174",
  border: "#D7DEE6",
};

/** Mutable chart colors — updated when a palette is applied. */
export const themeColors = { ...DEFAULT_THEME_COLORS };

/** Sync chart hex from a full semantic token object. */
export function syncThemeColors(tokens) {
  if (!tokens) {
    Object.assign(themeColors, DEFAULT_THEME_COLORS);
    return themeColors;
  }
  themeColors.primary = tokens.primary || DEFAULT_THEME_COLORS.primary;
  themeColors.primaryHover = tokens.primaryHover || DEFAULT_THEME_COLORS.primaryHover;
  themeColors.positive = tokens.positive || DEFAULT_THEME_COLORS.positive;
  themeColors.savings = tokens.savings || DEFAULT_THEME_COLORS.savings;
  themeColors.negative = tokens.negative || DEFAULT_THEME_COLORS.negative;
  themeColors.warning = tokens.warning || DEFAULT_THEME_COLORS.warning;
  themeColors.accent = tokens.accent || DEFAULT_THEME_COLORS.accent;
  themeColors.textSecondary = tokens.textSecondary || DEFAULT_THEME_COLORS.textSecondary;
  themeColors.border = tokens.border || DEFAULT_THEME_COLORS.border;
  return themeColors;
}

