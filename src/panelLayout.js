/** Presentation-only workspace schema. No model, accounts, or financial values are read or stored. */
export const PANEL_LAYOUT_PREFIX = "panel-financiero-panel-layout-v2:";
export const GRID_COLUMNS = 12;
export const MAX_MIN_HEIGHT = 1200;

function integer(value, fallback, min, max) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
}

export function normalizePanelLayout(specs, raw) {
  const known = new Map(specs.map(spec => [spec.id, spec]));
  const next = [];
  const seen = new Set();
  function add(spec, item = {}) {
    if (seen.has(spec.id)) return;
    seen.add(spec.id);
    const minSpan = integer(spec.minSpan, 4, 1, GRID_COLUMNS);
    const defaultSpan = integer(spec.span, GRID_COLUMNS, minSpan, GRID_COLUMNS);
    const span = integer(item.span, defaultSpan, minSpan, GRID_COLUMNS);
    const defaultStart = integer(spec.start, 0, 0, GRID_COLUMNS + 1 - span);
    const start = integer(item.start, defaultStart, 0, GRID_COLUMNS + 1 - span);
    const minHeight = integer(item.minHeight, 0, 0, MAX_MIN_HEIGHT);
    // `hidden` solo se guarda cuando quitaste el panel: el resto de la forma
    // no cambia y un panel nuevo siempre sale visible.
    next.push(item.hidden === true ? { id: spec.id, span, start, minHeight, hidden: true } : { id: spec.id, span, start, minHeight });
  }
  for (const item of Array.isArray(raw) ? raw : []) {
    const spec = known.get(item?.id);
    if (spec) add(spec, item);
  }
  for (const spec of specs) add(spec);
  return next;
}

export function migrateLegacyPanorama(raw) {
  return Array.isArray(raw) ? raw.map(item => ({
    id: item?.id,
    span: ({ third: 4, half: 6, full: 12 })[item?.width],
    start: 0,
    minHeight: 0,
  })) : null;
}

export function loadPanelLayout(page, specs, storage, legacyKey) {
  try {
    const store = storage ?? globalThis.localStorage;
    const saved = store?.getItem(PANEL_LAYOUT_PREFIX + page);
    if (saved != null) return normalizePanelLayout(specs, JSON.parse(saved));
    if (legacyKey) return normalizePanelLayout(specs, migrateLegacyPanorama(JSON.parse(store?.getItem(legacyKey) || "null")));
  } catch { /* Defaults on corrupt or inaccessible preferences. */ }
  return normalizePanelLayout(specs, null);
}

export function savePanelLayout(page, specs, layout, storage) {
  const next = normalizePanelLayout(specs, layout);
  try { (storage ?? globalThis.localStorage)?.setItem(PANEL_LAYOUT_PREFIX + page, JSON.stringify(next)); }
  catch { /* The current session still works if storage is restricted. */ }
  return next;
}

export function patchPanelLayout(specs, layout, id, patch) {
  return normalizePanelLayout(specs, normalizePanelLayout(specs, layout).map(item =>
    item.id === id ? { ...item, ...patch, id } : item
  ));
}

export function movePanelLayout(specs, layout, source, target) {
  const next = normalizePanelLayout(specs, layout);
  const from = next.findIndex(item => item.id === source);
  const to = next.findIndex(item => item.id === target);
  if (from < 0 || to < 0 || from === to) return next;
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

/** Quita o vuelve a poner un panel. Quitar solo lo esconde de la vista: no borra nada. */
export function setPanelHidden(specs, layout, id, hidden) {
  return normalizePanelLayout(specs, normalizePanelLayout(specs, layout).map(item => {
    if (item.id !== id) return item;
    const { hidden: _old, ...rest } = item;
    return hidden ? { ...rest, hidden: true } : rest;
  }));
}

export const hiddenPanels = layout => (Array.isArray(layout) ? layout : []).filter(item => item?.hidden === true).map(item => item.id);
