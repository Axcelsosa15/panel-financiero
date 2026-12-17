/**
 * Client-only UI prefs (density + shell/side collapse + color palette).
 * Separate from the finance model — localStorage per browser.
 */

import {
  DEFAULT_PALETTE_ID,
  isKnownPaletteId,
  pickKeyTokens,
} from "./colorPalettes.js";

export const UI_PREFS_KEY = "panel-financiero-ui-prefs-v1";

export const DENSITIES = ["comfortable", "compact"];

function normalizePaletteTokens(raw) {
  if (!raw || typeof raw !== "object") return null;
  const picked = pickKeyTokens(raw);
  return Object.keys(picked).length ? picked : null;
}

export function normalizeUiPrefs(raw) {
  const density = DENSITIES.includes(raw?.density) ? raw.density : "comfortable";
  const shellCollapsed = Boolean(raw?.shellCollapsed);
  const sideCollapsed = Boolean(raw?.sideCollapsed);
  const paletteId = isKnownPaletteId(raw?.paletteId) ? raw.paletteId : DEFAULT_PALETTE_ID;
  const paletteTokens = normalizePaletteTokens(raw?.paletteTokens);
  const workspaceWidth = raw?.workspaceWidth === "focused" ? "focused" : "fluid";
  const navWidth = Number.isFinite(raw?.navWidth) ? Math.max(200, Math.min(320, Math.round(raw.navWidth))) : 232;
  return { density, shellCollapsed, sideCollapsed, paletteId, paletteTokens, workspaceWidth, navWidth };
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

/** Select a named palette; clears custom token overrides. */
export function setPaletteId(prefs, paletteId) {
  const current = normalizeUiPrefs(prefs);
  const id = isKnownPaletteId(paletteId) ? paletteId : DEFAULT_PALETTE_ID;
  return normalizeUiPrefs({
    ...current,
    paletteId: id,
    paletteTokens: null,
  });
}

/** Merge key-token tweaks onto the active palette. */
export function setPaletteTokens(prefs, tokens) {
  const current = normalizeUiPrefs(prefs);
  return normalizeUiPrefs({
    ...current,
    paletteTokens: tokens,
  });
}

/** Restore slate+teal default (no overrides). */
export function resetPalette(prefs) {
  const current = normalizeUiPrefs(prefs);
  return normalizeUiPrefs({
    ...current,
    paletteId: DEFAULT_PALETTE_ID,
    paletteTokens: null,
  });
}
