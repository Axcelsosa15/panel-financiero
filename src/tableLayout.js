/** Presentation-only column settings. Column IDs are schema-owned; only known IDs survive hydration. */
export const TABLE_PREFS_PREFIX = "panel-financiero-table-v1:";
export const MIN_COLUMN_WIDTH = 88;
export const MAX_COLUMN_WIDTH = 440;
const clampWidth = (value, fallback) => typeof value === "number" && Number.isFinite(value)
  ? Math.max(MIN_COLUMN_WIDTH, Math.min(MAX_COLUMN_WIDTH, Math.round(value))) : fallback;

export function normalizeTableLayout(columns, raw) {
  const known = new Map(columns.map(column => [column.id, column]));
  const next = [];
  const seen = new Set();
  for (const item of Array.isArray(raw) ? raw : []) {
    const column = known.get(item?.id);
    if (!column || seen.has(column.id)) continue;
    seen.add(column.id);
    next.push({ id: column.id, width: clampWidth(item.width, column.width), visible: column.required || item.visible !== false });
  }
  for (const column of columns) {
    if (!seen.has(column.id)) next.push({ id: column.id, width: column.width, visible: true });
  }
  // Identity and actions stay anchored to keep rows recognizable and reachable.
  return [
    ...next.filter(item => known.get(item.id).pin === "start"),
    ...next.filter(item => !known.get(item.id).pin),
    ...next.filter(item => known.get(item.id).pin === "end"),
  ];
}

export function loadTableLayout(id, columns, storage) {
  try { return normalizeTableLayout(columns, JSON.parse((storage ?? globalThis.localStorage)?.getItem(TABLE_PREFS_PREFIX + id) || "null")); }
  catch { return normalizeTableLayout(columns, null); }
}
export function saveTableLayout(id, columns, layout, storage) {
  const next = normalizeTableLayout(columns, layout);
  try { (storage ?? globalThis.localStorage)?.setItem(TABLE_PREFS_PREFIX + id, JSON.stringify(next)); } catch { /* In-memory preferences still work. */ }
  return next;
}

export function moveTableColumn(columns, layout, source, target) {
  const next = normalizeTableLayout(columns, layout);
  if (columns.find(c => c.id === source)?.pin || columns.find(c => c.id === target)?.pin) return next;
  const from = next.findIndex(c => c.id === source);
  const to = next.findIndex(c => c.id === target);
  if (from < 0 || to < 0 || from === to) return next;
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
}

export function updateTableColumn(columns, layout, id, patch) {
  return normalizeTableLayout(columns, normalizeTableLayout(columns, layout).map(item => item.id === id
    ? { ...item, ...patch, id: item.id } : item));
}
