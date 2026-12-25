/**
 * Named color palettes + CSS token application for the whole SPA.
 * Key tokens can be tweaked; derived tokens fill the rest of the semantic set.
 */

import { syncThemeColors } from "./themeColors.js";

export const DEFAULT_PALETTE_ID = "slate-teal";

/** User-editable token keys (Ajustes color pickers). */
export const KEY_TOKEN_FIELDS = [
  "primary",
  "background",
  "surface",
  "textPrimary",
  "positive",
  "warning",
  "negative",
  "editable",
];

export const KEY_TOKEN_LABELS = {
  primary: "Primario",
  background: "Lienzo",
  surface: "Superficie",
  textPrimary: "Tinta",
  positive: "Positivo",
  warning: "Aviso",
  negative: "Negativo",
  editable: "Editable",
};

/** CSS custom property names written to :root (semantic layer). */
export const CSS_TOKEN_MAP = {
  background: "--background",
  surface: "--surface",
  surfaceSecondary: "--surface-secondary",
  border: "--border",
  textPrimary: "--text-primary",
  textSecondary: "--text-secondary",
  primary: "--primary",
  primaryHover: "--primary-hover",
  primarySubtle: "--primary-subtle",
  positive: "--positive",
  positiveBg: "--positive-bg",
  negative: "--negative",
  negativeBg: "--negative-bg",
  warning: "--warning",
  warningBg: "--warning-bg",
  editable: "--editable",
  editableText: "--editable-text",
  editableBorder: "--editable-border",
  accent: "--accent",
  savings: "--savings",
};

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function parseHex(hex) {
  if (typeof hex !== "string") return null;
  const raw = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) return null;
  return {
    r: Number.parseInt(raw.slice(0, 2), 16),
    g: Number.parseInt(raw.slice(2, 4), 16),
    b: Number.parseInt(raw.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }) {
  const h = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${h(r)}${h(g)}${h(b)}`.toUpperCase();
}

function mix(a, b, t) {
  return {
    r: a.r + (b.r - a.r) * t,
    g: a.g + (b.g - a.g) * t,
    b: a.b + (b.b - a.b) * t,
  };
}

function darken(hex, amount) {
  const c = parseHex(hex);
  if (!c) return hex;
  return toHex(mix(c, { r: 0, g: 0, b: 0 }, amount));
}

function lighten(hex, amount) {
  const c = parseHex(hex);
  if (!c) return hex;
  return toHex(mix(c, { r: 255, g: 255, b: 255 }, amount));
}

function normalizeHex(hex, fallback) {
  const c = parseHex(hex);
  if (!c) return fallback;
  return toHex(c);
}

function mixHex(aHex, bHex, t) {
  const a = parseHex(aHex);
  const b = parseHex(bHex);
  if (!a || !b) return aHex;
  return toHex(mix(a, b, t));
}

/** Seed defaults (matches styles.css :root) — used before DEFAULT_TOKENS exists. */
const SEED_DEFAULTS = {
  // Los mismos colores del diseño nuevo (simple.css): el panel completo y el modo
  // diario se ven como una sola app. Los de antes siguen como «Pizarra + teal (clásico)».
  primary: "#213B32",
  primaryHover: "#18302A",
  primarySubtle: "#EEF3E2",
  background: "#F3F4EF",
  surface: "#FFFFFF",
  surfaceSecondary: "#FAFBF7",
  border: "#E3E6DE",
  textPrimary: "#17211D",
  textSecondary: "#5A635E",
  positive: "#2F6B3F",
  positiveBg: "#E4F1E6",
  warning: "#9A5A0B",
  warningBg: "#FDF1DF",
  negative: "#B3261E",
  negativeBg: "#FBE5E3",
  editable: "#FFF7E0",
  editableText: "#422006",
  editableBorder: "#B45309",
  accent: "#1F6F6B",
  savings: "#2F5446",
};

/** Colores del panel completo hasta el 25 dic 2026 (pizarra + teal). */
const CLASSIC_SLATE_TEAL = {
  primary: "#0F766E",
  primaryHover: "#0D5F59",
  primarySubtle: "#E9F5F1",
  background: "#F5F7FA",
  surface: "#FFFFFF",
  surfaceSecondary: "#EDF1F5",
  border: "#D7DEE6",
  textPrimary: "#172436",
  textSecondary: "#526174",
  positive: "#047857",
  positiveBg: "#ECFDF5",
  warning: "#A16207",
  warningBg: "#FFFBEB",
  negative: "#B42318",
  negativeBg: "#FEF3F2",
  editable: "#FFF7E0",
  editableText: "#422006",
  editableBorder: "#B45309",
  accent: "#155E75",
  savings: "#0891B2",
};

/** Expand key (or partial) tokens into the full semantic palette. */
export function expandTokens(partial, base = null) {
  const seed = { ...SEED_DEFAULTS, ...(base || null), ...partial };
  const primary = normalizeHex(seed.primary, SEED_DEFAULTS.primary);
  const background = normalizeHex(seed.background, SEED_DEFAULTS.background);
  const surface = normalizeHex(seed.surface, SEED_DEFAULTS.surface);
  const textPrimary = normalizeHex(seed.textPrimary, SEED_DEFAULTS.textPrimary);
  const positive = normalizeHex(seed.positive, SEED_DEFAULTS.positive);
  const warning = normalizeHex(seed.warning, SEED_DEFAULTS.warning);
  const negative = normalizeHex(seed.negative, SEED_DEFAULTS.negative);
  const editable = normalizeHex(seed.editable, SEED_DEFAULTS.editable);

  const textSecondary = normalizeHex(seed.textSecondary, lighten(textPrimary, 0.42));
  const border = normalizeHex(seed.border, darken(background, 0.12));
  const surfaceSecondary = normalizeHex(seed.surfaceSecondary, mixHex(background, border, 0.55));
  const primaryHover = normalizeHex(seed.primaryHover, darken(primary, 0.14));
  const primarySubtle = normalizeHex(seed.primarySubtle, lighten(primary, 0.88));
  const positiveBg = normalizeHex(seed.positiveBg, lighten(positive, 0.9));
  const warningBg = normalizeHex(seed.warningBg, lighten(warning, 0.88));
  const negativeBg = normalizeHex(seed.negativeBg, lighten(negative, 0.9));
  const editableText = normalizeHex(seed.editableText, darken(editable, 0.72));
  const editableBorder = normalizeHex(seed.editableBorder, darken(editable, 0.35));
  const accent = normalizeHex(seed.accent, darken(primary, 0.08));
  const savings = normalizeHex(seed.savings, lighten(primary, 0.12));

  return {
    primary,
    primaryHover,
    primarySubtle,
    background,
    surface,
    surfaceSecondary,
    border,
    textPrimary,
    textSecondary,
    positive,
    positiveBg,
    warning,
    warningBg,
    negative,
    negativeBg,
    editable,
    editableText,
    editableBorder,
    accent,
    savings,
  };
}

/** Predeterminado: los colores del diseño nuevo (igual que styles.css :root). */
export const DEFAULT_TOKENS = expandTokens(SEED_DEFAULTS);
/** Only offered within the optional complete-panel layout. */
export const PATRIMONIAL_PALETTE_ID = "patrimonial";
export const PATRIMONIAL_PALETTE = {
  id:PATRIMONIAL_PALETTE_ID,name:"Patrimonial",blurb:"Verde patrimonial · predeterminado de este diseño",
  tokens:expandTokens({background:"#FFFFFF",surface:"#FFFFFF",surfaceSecondary:"#F4F7F3",border:"#E1E7DF",
    textPrimary:"#222B24",textSecondary:"#647368",primary:"#2C6046",primaryHover:"#23503A",primarySubtle:"#E5EEE2",
    positive:"#27694B",positiveBg:"#EAF4EB",negative:"#AA493E",negativeBg:"#FFF0EB",warning:"#956124",warningBg:"#F9F0E1",
    editable:"#FCFBF4",editableText:"#374538",editableBorder:"#D0DBCB",accent:"#507D80",savings:"#689B79"})
};

/**
 * Named presets — distinct light themes, no purple/cream clichés.
 * Each entry stores full semantic tokens (key + derived).
 */
export const COLOR_PALETTES = [
  {
    // El id se conserva para no romper preferencias guardadas; ahora es el diseño nuevo.
    id: "slate-teal",
    name: "Diseño nuevo",
    blurb: "Los colores del modo diario · predeterminado",
    tokens: DEFAULT_TOKENS,
  },
  {
    id: "slate-teal-clasico",
    name: "Pizarra + teal (clásico)",
    blurb: "Los colores de antes del panel completo",
    tokens: expandTokens(CLASSIC_SLATE_TEAL),
  },
  {
    id: "ink-amber",
    name: "Tinta + ámbar",
    blurb: "Señal ámbar sobre ink",
    tokens: expandTokens({
      primary: "#B45309",
      primaryHover: "#92400E",
      primarySubtle: "#FEF3C7",
      background: "#F3F4F6",
      surface: "#FFFFFF",
      surfaceSecondary: "#E5E7EB",
      border: "#D1D5DB",
      textPrimary: "#111827",
      textSecondary: "#4B5563",
      positive: "#047857",
      warning: "#A16207",
      negative: "#B91C1C",
      editable: "#FEF3C7",
      accent: "#9A3412",
      savings: "#D97706",
    }),
  },
  {
    id: "forest",
    name: "Bosque",
    blurb: "Verdes profundos",
    tokens: expandTokens({
      primary: "#166534",
      primaryHover: "#14532D",
      primarySubtle: "#DCFCE7",
      background: "#F1F5F2",
      surface: "#FFFFFF",
      surfaceSecondary: "#E2EDE6",
      border: "#C5D5CB",
      textPrimary: "#14261A",
      textSecondary: "#3F5A48",
      positive: "#15803D",
      warning: "#A16207",
      negative: "#B42318",
      editable: "#FEF3C7",
      accent: "#3F6212",
      savings: "#4D7C0F",
    }),
  },
  {
    id: "ocean",
    name: "Océano",
    blurb: "Azul profundo + cian",
    tokens: expandTokens({
      primary: "#0369A1",
      primaryHover: "#075985",
      primarySubtle: "#E0F2FE",
      background: "#F0F7FA",
      surface: "#FFFFFF",
      surfaceSecondary: "#E0EEF4",
      border: "#C2D6E0",
      textPrimary: "#0C1B26",
      textSecondary: "#3D5566",
      positive: "#0F766E",
      warning: "#A16207",
      negative: "#B42318",
      editable: "#FEF3C7",
      accent: "#0E7490",
      savings: "#0891B2",
    }),
  },
  {
    id: "charcoal-light",
    name: "Carbón claro",
    blurb: "Ink fuerte, lienzo frío",
    tokens: expandTokens({
      primary: "#334155",
      primaryHover: "#1E293B",
      primarySubtle: "#E2E8F0",
      background: "#F1F5F9",
      surface: "#FFFFFF",
      surfaceSecondary: "#E2E8F0",
      border: "#CBD5E1",
      textPrimary: "#0F172A",
      textSecondary: "#475569",
      positive: "#047857",
      warning: "#A16207",
      negative: "#B91C1C",
      editable: "#FEF3C7",
      accent: "#475569",
      savings: "#0F766E",
    }),
  },
  {
    id: "copper-stone",
    name: "Cobre + piedra",
    blurb: "Cobre sobre piedra fría",
    tokens: expandTokens({
      primary: "#9A3412",
      primaryHover: "#7C2D12",
      primarySubtle: "#FFEDD5",
      background: "#F2F3F5",
      surface: "#FFFFFF",
      surfaceSecondary: "#E8E9EC",
      border: "#D0D3D8",
      textPrimary: "#1C1917",
      textSecondary: "#57534E",
      positive: "#047857",
      warning: "#B45309",
      negative: "#B91C1C",
      editable: "#FFEDD5",
      accent: "#78716C",
      savings: "#C2410C",
    }),
  },
  {
    id: "glacier",
    name: "Glaciar",
    blurb: "Gris hielo + cian",
    tokens: expandTokens({
      primary: "#0E7490",
      primaryHover: "#155E75",
      primarySubtle: "#CFFAFE",
      background: "#F0F5F7",
      surface: "#FFFFFF",
      surfaceSecondary: "#E4EEF1",
      border: "#C5D5DB",
      textPrimary: "#134E4A",
      textSecondary: "#3F6668",
      positive: "#0F766E",
      warning: "#A16207",
      negative: "#B42318",
      editable: "#FEF3C7",
      accent: "#164E63",
      savings: "#06B6D4",
    }),
  },
  {
    id: "olive-field",
    name: "Olivo",
    blurb: "Oliva de campo",
    tokens: expandTokens({
      primary: "#4D7C0F",
      primaryHover: "#3F6212",
      primarySubtle: "#ECFCCB",
      background: "#F4F5F0",
      surface: "#FFFFFF",
      surfaceSecondary: "#E8EBE0",
      border: "#D0D5C4",
      textPrimary: "#1A2E05",
      textSecondary: "#4B5563",
      positive: "#15803D",
      warning: "#A16207",
      negative: "#B42318",
      editable: "#FEF3C7",
      accent: "#365314",
      savings: "#65A30D",
    }),
  },
  {
    id: "steel-signal",
    name: "Acero",
    blurb: "Acero + señal teal",
    tokens: expandTokens({
      primary: "#1D4ED8",
      primaryHover: "#1E40AF",
      primarySubtle: "#DBEAFE",
      background: "#F1F5F9",
      surface: "#FFFFFF",
      surfaceSecondary: "#E2E8F0",
      border: "#CBD5E1",
      textPrimary: "#0F172A",
      textSecondary: "#475569",
      positive: "#047857",
      warning: "#A16207",
      negative: "#B42318",
      editable: "#FEF3C7",
      accent: "#0369A1",
      savings: "#0F766E",
    }),
  },
  {
    id: "ember-slate",
    name: "Brasas",
    blurb: "Óxido sobre pizarra",
    tokens: expandTokens({
      primary: "#C2410C",
      primaryHover: "#9A3412",
      primarySubtle: "#FFEDD5",
      background: "#F3F4F6",
      surface: "#FFFFFF",
      surfaceSecondary: "#E5E7EB",
      border: "#D1D5DB",
      textPrimary: "#1F2937",
      textSecondary: "#4B5563",
      positive: "#047857",
      warning: "#B45309",
      negative: "#B91C1C",
      editable: "#FFEDD5",
      accent: "#9A3412",
      savings: "#EA580C",
    }),
  },
  {
    id: "sand-navy",
    name: "Arena + navy",
    blurb: "Navy sobre gris arena frío",
    tokens: expandTokens({
      primary: "#1E3A5F",
      primaryHover: "#172554",
      primarySubtle: "#E2E8F0",
      background: "#F5F6F8",
      surface: "#FFFFFF",
      surfaceSecondary: "#EBEDF0",
      border: "#D4D8DE",
      textPrimary: "#0F172A",
      textSecondary: "#475569",
      positive: "#047857",
      warning: "#A16207",
      negative: "#B42318",
      editable: "#FEF3C7",
      accent: "#334155",
      savings: "#0369A1",
    }),
  },
  {
    id: "moss-stone",
    name: "Musgo",
    blurb: "Musgo sobre piedra",
    tokens: expandTokens({
      primary: "#3F6212",
      primaryHover: "#365314",
      primarySubtle: "#ECFCCB",
      background: "#F3F5F2",
      surface: "#FFFFFF",
      surfaceSecondary: "#E6EBE3",
      border: "#CDD5C8",
      textPrimary: "#1A2E05",
      textSecondary: "#4B5563",
      positive: "#15803D",
      warning: "#A16207",
      negative: "#B42318",
      editable: "#FEF3C7",
      accent: "#4D7C0F",
      savings: "#65A30D",
    }),
  },
];

export function getPaletteById(id) {
  return id===PATRIMONIAL_PALETTE_ID?PATRIMONIAL_PALETTE:COLOR_PALETTES.find((p) => p.id === id) || COLOR_PALETTES[0];
}

export function isKnownPaletteId(id) {
  return id===PATRIMONIAL_PALETTE_ID||COLOR_PALETTES.some((p) => p.id === id);
}

/** WCAG relative luminance for palette diagnostics and visible button labels. */
export function contrastRatio(foreground, background) {
  function luminance(hex) {
    const c = parseHex(hex);
    if (!c) return NaN;
    const f = channel => {
      const v = channel / 255;
      return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
    };
    return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b);
  }
  const a = luminance(foreground), b = luminance(background);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
export function foregroundOn(color) {
  return contrastRatio("#FFFFFF", color) >= contrastRatio("#000000", color) ? "#FFFFFF" : "#000000";
}

/** Only report tested text/background pairs; do not advertise full accessibility compliance. */
export function paletteContrastIssues(tokens) {
  const pairs = [
    ["Texto / fondo", tokens.textPrimary, tokens.background],
    ["Texto / tarjeta", tokens.textPrimary, tokens.surface],
    ["Texto secundario / fondo", tokens.textSecondary, tokens.background],
    ["Texto secundario / tarjeta", tokens.textSecondary, tokens.surface],
    ["Enlaces / tarjeta", tokens.primary, tokens.surface],
    ["Enlaces / fondo", tokens.primary, tokens.background],
    ["Positivo / tarjeta", tokens.positive, tokens.surface],
    ["Negativo / tarjeta", tokens.negative, tokens.surface],
    ["Aviso / tarjeta", tokens.warning, tokens.surface],
    ["Texto editable", tokens.editableText, tokens.editable],
    ["Botón primario", foregroundOn(tokens.primary), tokens.primary],
  ];
  return pairs.map(([label, fg, bg]) => ({ label, ratio: contrastRatio(fg, bg) }))
    .filter(item => !Number.isFinite(item.ratio) || item.ratio < 4.5);
}

function deriveCustomized(base, overrides) {
  const next = { ...base, ...overrides };
  const changed = key => Object.hasOwn(overrides, key) && overrides[key] !== base[key];
  if (changed("textPrimary") || changed("surface")) {
    next.textSecondary = mixHex(next.textPrimary, next.surface, .30);
  }
  if (changed("surface") || changed("background")) {
    next.surfaceSecondary = mixHex(next.surface, next.background, .76);
    next.border = mixHex(next.surface, next.textPrimary, .16);
  }
  // Tints follow the user's actual surface, including darker custom surfaces.
  if (changed("primary") || changed("surface")) {
    next.primaryHover = mixHex(next.primary, next.textPrimary, .14);
    next.primarySubtle = mixHex(next.surface, next.primary, .12);
    next.accent = mixHex(next.primary, next.textPrimary, .28);
    next.savings = mixHex(next.primary, next.positive, .35);
  }
  if (changed("positive") || changed("surface")) {
    next.positiveBg = mixHex(next.surface, next.positive, .10);
  }
  if (changed("warning") || changed("surface")) {
    next.warningBg = mixHex(next.surface, next.warning, .10);
  }
  if (changed("negative") || changed("surface")) {
    next.negativeBg = mixHex(next.surface, next.negative, .10);
  }
  if (changed("editable")) {
    next.editableText = foregroundOn(next.editable);
    next.editableBorder = mixHex(next.editable, next.editableText, .44);
  }
  return expandTokens(next);
}

/** Pick only key token fields from a token object. */
export function pickKeyTokens(tokens) {
  const out = {};
  for (const key of KEY_TOKEN_FIELDS) {
    if (tokens?.[key]) out[key] = normalizeHex(tokens[key], DEFAULT_TOKENS[key]);
  }
  return out;
}

/**
 * Resolve prefs → full semantic tokens.
 * @param {{ paletteId?: string, paletteTokens?: object|null }} prefs
 */
export function resolvePaletteTokens(prefs) {
  const id = isKnownPaletteId(prefs?.paletteId) ? prefs.paletteId : DEFAULT_PALETTE_ID;
  const base = getPaletteById(id).tokens;
  const overrides = prefs?.paletteTokens && typeof prefs.paletteTokens === "object"
    ? pickKeyTokens(prefs.paletteTokens)
    : null;
  if (!overrides || !Object.keys(overrides).length) {
    return { paletteId: id, tokens: base, isCustomized: false };
  }
  return {
    paletteId: id,
    tokens: deriveCustomized(base, overrides),
    isCustomized: true,
  };
}

export function rgbChannels(hex) {
  const c = parseHex(hex);
  if (!c) return "0, 0, 0";
  return `${c.r}, ${c.g}, ${c.b}`;
}

/**
 * Write semantic CSS variables on :root (or given element) and sync chart colors.
 * @returns {object} applied tokens
 */
export function applyColorPalette(tokens, root = typeof document !== "undefined" ? document.documentElement : null) {
  const full = expandTokens(tokens);
  if (root?.style) {
    for (const [key, cssVar] of Object.entries(CSS_TOKEN_MAP)) {
      root.style.setProperty(cssVar, full[key]);
    }
    root.style.setProperty("--ink-rgb", rgbChannels(full.textPrimary));
    root.style.setProperty("--primary-rgb", rgbChannels(full.primary));
    root.style.setProperty("--on-primary", foregroundOn(full.primary));
    root.style.setProperty("--on-primary-hover", foregroundOn(full.primaryHover));
  }
  syncThemeColors(full);
  return full;
}

/** Clear inline overrides so stylesheet :root defaults apply again, then re-sync charts. */
export function clearInlinePalette(root = typeof document !== "undefined" ? document.documentElement : null) {
  if (root?.style) {
    for (const cssVar of Object.values(CSS_TOKEN_MAP)) {
      root.style.removeProperty(cssVar);
    }
    root.style.removeProperty("--ink-rgb");
    root.style.removeProperty("--primary-rgb");
    root.style.removeProperty("--on-primary");
    root.style.removeProperty("--on-primary-hover");
  }
  syncThemeColors(DEFAULT_TOKENS);
  return DEFAULT_TOKENS;
}

export function applyPaletteFromPrefs(prefs, root) {
  const { paletteId, tokens, isCustomized } = resolvePaletteTokens(prefs);
  if (paletteId === DEFAULT_PALETTE_ID && !isCustomized) {
    clearInlinePalette(root);
    return { paletteId, tokens: DEFAULT_TOKENS, isCustomized: false };
  }
  applyColorPalette(tokens, root);
  return { paletteId, tokens, isCustomized };
}

