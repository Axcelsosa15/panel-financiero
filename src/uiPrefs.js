/**
 * Client-only UI prefs (density + shell/side collapse). Separate from the finance model — localStorage per browser.
 */

export const UI_PREFS_KEY = "panel-financiero-ui-prefs-v1";

export const DENSITIES = ["comfortable", "compact"];

export function normalizeUiPrefs(raw) {
  const density = DENSITIES.includes(raw?.density) ? raw.density : "comfortable";
  const shellCollapsed = Boolean(raw?.shellCollapsed);
  const sideCollapsed = Boolean(raw?.sideCollapsed);
  return { density, shellCollapsed, sideCollapsed };
}

export function loadUiPrefs(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(UI_PREFS_KEY);
    if (!raw) return normalizeUiPrefs(null);
    return normalizeUiPrefs(JSON.parse(raw));
  } catch {
    return normalizeUiPrefs(null);
  }
}

export function saveUiPrefs(prefs, storage = globalThis.localStorage) {
  const next = normalizeUiPrefs(prefs);
  try {
    storage?.setItem?.(UI_PREFS_KEY, JSON.stringify(next));
  } catch {
    /* private mode / quota — still return normalized prefs for the session */
  }
  return next;
}

export function toggleDensity(prefs) {
  const current = normalizeUiPrefs(prefs);
  return normalizeUiPrefs({
    ...current,
    density: current.density === "compact" ? "comfortable" : "compact",
  });
}

export function toggleShellCollapsed(prefs) {
  const current = normalizeUiPrefs(prefs);
  return normalizeUiPrefs({
    ...current,
    shellCollapsed: !current.shellCollapsed,
  });
}

export function toggleSideCollapsed(prefs) {
  const current = normalizeUiPrefs(prefs);
  return normalizeUiPrefs({
    ...current,
    sideCollapsed: !current.sideCollapsed,
  });
}
