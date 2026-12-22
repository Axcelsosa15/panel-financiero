// Per-device, per-surface appearance; never part of the household model.
export const LAYOUT_PREFS_KEY = "panel-financiero-layout-prefs-v1";
export const LEGACY_DAILY_KEY = "panel-financiero-layout-version";
export const LEGACY_FULL_KEY = "panel-financiero-powerhouse-layout";
export function normalizeLayoutPrefs(raw) {
  return {
    daily: raw?.daily === "v3" ? "v3" : "actual",
    full: raw?.full === "patrimonial" ? "patrimonial" : "actual",
  };
}
export function saveLayoutPrefs(raw, storage) {
  const next = normalizeLayoutPrefs(raw);
  try { (storage ?? globalThis.localStorage)?.setItem?.(LAYOUT_PREFS_KEY, JSON.stringify(next)); } catch { /* Preference stays in session if browser storage is unavailable. */ }
  return next;
}
export function loadLayoutPrefs(storage) {
  try {
    storage = storage ?? globalThis.localStorage;
    const raw = storage?.getItem?.(LAYOUT_PREFS_KEY);
    if (raw != null) return normalizeLayoutPrefs(JSON.parse(raw));
    const daily = storage?.getItem?.(LEGACY_DAILY_KEY);
    const full = storage?.getItem?.(LEGACY_FULL_KEY);
    const prefs = normalizeLayoutPrefs({ daily, full: full === "pro" ? "patrimonial" : "actual" });
    // Keep old keys readable for rollback; the new version is authoritative.
    if (daily != null || full != null) return saveLayoutPrefs(prefs, storage);
    return prefs;
  } catch { return normalizeLayoutPrefs(null); }
}
