/**
 * Unit checks for named color palettes + CSS token application.
 */
import "./verify-ajustes.js";
import "./verify-ayuda.js";
import {
  COLOR_PALETTES,
  contrastRatio,
  foregroundOn,
  paletteContrastIssues,
  CSS_TOKEN_MAP,
  DEFAULT_PALETTE_ID,
  DEFAULT_TOKENS,
  KEY_TOKEN_FIELDS,
  applyColorPalette,
  applyPaletteFromPrefs,
  clearInlinePalette,
  expandTokens,
  getPaletteById,
  isKnownPaletteId,
  pickKeyTokens,
  resolvePaletteTokens,
  rgbChannels,
} from "../src/colorPalettes.js";
import { themeColors, syncThemeColors, DEFAULT_THEME_COLORS } from "../src/themeColors.js";
import {
  loadUiPrefs,
  normalizeUiPrefs,
  resetPalette,
  saveUiPrefs,
  setPaletteId,
  setPaletteTokens,
  UI_PREFS_KEY,
} from "../src/uiPrefs.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

check("default palette id", DEFAULT_PALETTE_ID, "slate-teal");
check("preset count in range", COLOR_PALETTES.length >= 8 && COLOR_PALETTES.length <= 16, true);
check("default tokens primary: diseño nuevo", DEFAULT_TOKENS.primary, "#213B32");
check("known default id", isKnownPaletteId("slate-teal"), true);
check("rejects unknown id", isKnownPaletteId("neon-purple"), false);
check("getPaletteById fallback", getPaletteById("missing").id, "slate-teal");

const ids = new Set(COLOR_PALETTES.map((p) => p.id));
check("unique palette ids", ids.size, COLOR_PALETTES.length);

const names = COLOR_PALETTES.map((p) => p.name);
check("named presets", names.every((n) => typeof n === "string" && n.length > 0), true);

for (const field of KEY_TOKEN_FIELDS) {
  check(`default has ${field}`, typeof DEFAULT_TOKENS[field] === "string", true);
}

const ocean = getPaletteById("ocean");
check("ocean primary distinct", ocean.tokens.primary !== DEFAULT_TOKENS.primary, true);

const expanded = expandTokens({ primary: "#0369A1" }, ocean.tokens);
check("expand keeps primary", expanded.primary, "#0369A1");
check("expand derives hover", /^#[0-9A-F]{6}$/.test(expanded.primaryHover), true);
check("expand derives subtle", /^#[0-9A-F]{6}$/.test(expanded.primarySubtle), true);

const resolvedDefault = resolvePaletteTokens(null);
check("resolve default id", resolvedDefault.paletteId, "slate-teal");
check("resolve default not custom", resolvedDefault.isCustomized, false);
check("resolve default primary", resolvedDefault.tokens.primary, "#213B32");

const resolvedCustom = resolvePaletteTokens({
  paletteId: "forest",
  paletteTokens: { primary: "#AABBCC" },
});
check("resolve custom flag", resolvedCustom.isCustomized, true);
check("resolve custom primary", resolvedCustom.tokens.primary, "#AABBCC");
check("resolve keeps forest base ink when not overridden", resolvedCustom.tokens.textPrimary, getPaletteById("forest").tokens.textPrimary);

check("rgbChannels", rgbChannels("#0F766E"), "15, 118, 110");
check("pickKeyTokens only keys", Object.keys(pickKeyTokens(DEFAULT_TOKENS)).sort(), [...KEY_TOKEN_FIELDS].sort());

/* Fake :root for Node */
const props = new Map();
const fakeRoot = {
  style: {
    setProperty(name, value) {
      props.set(name, value);
    },
    removeProperty(name) {
      props.delete(name);
    },
  },
};

applyColorPalette(getPaletteById("ink-amber").tokens, fakeRoot);
check("applies --primary", props.get("--primary"), getPaletteById("ink-amber").tokens.primary);
check("applies --background", props.get("--background"), getPaletteById("ink-amber").tokens.background);
check("applies ink-rgb", props.get("--ink-rgb") != null, true);
check("applies primary-rgb", props.get("--primary-rgb") != null, true);
check("css map covers primary", Boolean(CSS_TOKEN_MAP.primary), true);
check("themeColors synced primary", themeColors.primary, getPaletteById("ink-amber").tokens.primary);
check("themeColors synced accent", themeColors.accent, getPaletteById("ink-amber").tokens.accent);

clearInlinePalette(fakeRoot);
check("clears inline primary", props.has("--primary"), false);
check("restores themeColors default", themeColors.primary, DEFAULT_THEME_COLORS.primary);

applyPaletteFromPrefs({ paletteId: "slate-teal", paletteTokens: null }, fakeRoot);
check("default prefs clears inline", props.has("--primary"), false);

applyPaletteFromPrefs({ paletteId: "ocean" }, fakeRoot);
check("ocean prefs sets primary", props.get("--primary"), getPaletteById("ocean").tokens.primary);

syncThemeColors(DEFAULT_TOKENS);
check("manual sync", themeColors.primary, DEFAULT_TOKENS.primary);

/* uiPrefs persistence */
const mem = {
  data: {},
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(this.data, key) ? this.data[key] : null;
  },
  setItem(key, value) {
    this.data[key] = String(value);
  },
};

check("normalize default palette", normalizeUiPrefs(null).paletteId, "slate-teal");
check("normalize default tokens null", normalizeUiPrefs(null).paletteTokens, null);
check("normalize rejects bad palette", normalizeUiPrefs({ paletteId: "neon" }).paletteId, "slate-teal");

const withPalette = setPaletteId({ density: "compact" }, "forest");
check("setPaletteId", withPalette.paletteId, "forest");
check("setPaletteId clears tokens", withPalette.paletteTokens, null);
check("setPaletteId keeps density", withPalette.density, "compact");

const tweaked = setPaletteTokens(withPalette, { primary: "#112233", junk: "x" });
check("setPaletteTokens primary", tweaked.paletteTokens.primary, "#112233");
check("setPaletteTokens strips junk", tweaked.paletteTokens.junk, undefined);

const reset = resetPalette(tweaked);
check("reset palette id", reset.paletteId, "slate-teal");
check("reset clears tokens", reset.paletteTokens, null);
check("reset keeps density", reset.density, "compact");

const saved = saveUiPrefs({ density: "comfortable", paletteId: "glacier", paletteTokens: { primary: "#0E7490" } }, mem);
check("save palette id", saved.paletteId, "glacier");
check("storage written", mem.getItem(UI_PREFS_KEY) != null, true);
check("load roundtrip palette", loadUiPrefs(mem).paletteId, "glacier");
check("load roundtrip token", loadUiPrefs(mem).paletteTokens.primary, "#0E7490");

/* Avoid purple / cream cliché defaults in named presets */
const banned = ["#F4F1EA", "#7C3AED", "#8B5CF6", "#A855F7"];
const allHex = COLOR_PALETTES.flatMap((p) => Object.values(p.tokens));
check(
  "no banned cliché hex in presets",
  allHex.every((hex) => !banned.includes(String(hex).toUpperCase()) && !banned.includes(String(hex))),
  true,
);

/* Phase 4: named themes and actual derived custom tokens. */
check("black vs white ratio", contrastRatio("#000000", "#FFFFFF"), 21);
check("button on light brand", foregroundOn("#EEEEEE"), "#000000");
check("button on dark brand", foregroundOn("#0F766E"), "#FFFFFF");
for (const palette of COLOR_PALETTES) {
  check(`${palette.id} tested text pairs meet 4.5:1`, paletteContrastIssues(palette.tokens), []);
}
const changed = resolvePaletteTokens({ paletteId: "ocean", paletteTokens: { primary: "#EEEEEE", warning: "#DDEEFF" } }).tokens;
check("custom primary updates hover", changed.primaryHover !== ocean.tokens.primaryHover, true);
check("custom primary updates subtle", changed.primarySubtle !== ocean.tokens.primarySubtle, true);
check("custom warning updates tint", changed.warningBg !== ocean.tokens.warningBg, true);
check("contrast reports low-contrast custom links", paletteContrastIssues(changed).some(issue => issue.label === "Enlaces / tarjeta"), true);
applyColorPalette(changed, fakeRoot);
check("applies readable button foreground", props.get("--on-primary"), "#000000");
clearInlinePalette(fakeRoot);
check("clears custom button foreground", props.has("--on-primary"), false);
if (failures.length) {
  console.error("\nColor palette checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll color palette checks passed.");

