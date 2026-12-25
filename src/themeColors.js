/** Chart / SVG palette aligned with CSS semantic tokens in styles.css. */

export const DEFAULT_THEME_COLORS = {
  primary: "#213B32",
  primaryHover: "#18302A",
  positive: "#2F6B3F",
  savings: "#2F5446",
  negative: "#B3261E",
  warning: "#9A5A0B",
  accent: "#1F6F6B",
  textSecondary: "#5A635E",
  border: "#E3E6DE",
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

