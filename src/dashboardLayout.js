/** Presentation-only preferences. No financial model fields are stored here. */
export const DASHBOARD_LAYOUT_KEY = "panel-financiero-dashboard-layout-v1";
export const DASHBOARD_MODULES = [
  { id: "kpis", label: "Indicadores", width: "full" },
  { id: "rooms", label: "Estado general", width: "half" },
  { id: "actions", label: "Próximas acciones", width: "half" },
  { id: "signals", label: "Señales", width: "full" },
];
export const MODULE_WIDTHS = ["third", "half", "full"];

export function normalizeDashboardLayout(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const known = new Map(DASHBOARD_MODULES.map(module => [module.id, module]));
  const result = [];
  const seen = new Set();
  for (const item of list) {
    const module = known.get(item?.id);
    if (!module || seen.has(module.id)) continue;
    seen.add(module.id);
    result.push({ id: module.id, width: MODULE_WIDTHS.includes(item.width) ? item.width : module.width });
  }
  for (const module of DASHBOARD_MODULES) {
    if (!seen.has(module.id)) result.push({ id: module.id, width: module.width });
  }
  return result;
}

export function loadDashboardLayout(storage = globalThis.localStorage) {
  try { return normalizeDashboardLayout(JSON.parse(storage?.getItem(DASHBOARD_LAYOUT_KEY) || "null")); }
  catch { return normalizeDashboardLayout(null); }
}

export function saveDashboardLayout(layout, storage = globalThis.localStorage) {
  const next = normalizeDashboardLayout(layout);
  try { storage?.setItem(DASHBOARD_LAYOUT_KEY, JSON.stringify(next)); } catch { /* Session still works. */ }
  return next;
}

/** Move source to the target's old index, preserving the order of other modules. */
export function moveDashboardModule(layout, id, targetId) {
  const next = normalizeDashboardLayout(layout);
  const from = next.findIndex(item => item.id === id);
  const to = next.findIndex(item => item.id === targetId);
  if (from < 0 || to < 0 || from === to) return next;
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export function resizeDashboardModule(layout, id, width) {
  const next = normalizeDashboardLayout(layout);
  if (!MODULE_WIDTHS.includes(width)) return next;
  return next.map(item => item.id === id ? { ...item, width } : item);
}
