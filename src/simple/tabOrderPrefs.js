/** Presentation only; never writes the financial model or sync journal. */
const PREFIX = "panel-financiero-tab-order-v1:";

/** Existing draft scope is already fenced to the current authenticated or local
 * household. For preferences, retain the durable replacement marker, not the
 * draft's in-memory epoch (which resets on reload). Never reuse an unknown
 * authenticated identity as the local profile. */
export function tabProfileScope(draftScope) {
  try {
    const scope = JSON.parse(draftScope);
    if (!Array.isArray(scope)) return null;
    if (scope[0] === "cloud" && typeof scope[1] === "string" && typeof scope[2] === "string" && scope[1] && scope[2]) {
      return JSON.stringify(scope.slice(0, 3));
    }
    if (scope[0] !== "local" || scope[1] == null || typeof scope[2] !== "string") return null;
    const epoch = typeof scope[3] === "string" ? JSON.parse(scope[3]) : null;
    return JSON.stringify(["local", scope[1], scope[2], Array.isArray(epoch) ? epoch[1] ?? null : null]);
  } catch { return null; }
}

export function tabOrderKey(profile, section) {
  return profile && typeof section === "string" && section ? PREFIX + JSON.stringify([profile, section]) : null;
}

/** Keep valid unique saved identifiers; omit retired tabs and append new ones
 * in their existing default order. Do not make the first position special. */
export function normalizedTabOrder(defaultIds, saved) {
  const ids = [...new Set(defaultIds.filter(id => typeof id === "string" && id))];
  const set = new Set(ids);
  const result = Array.isArray(saved) ? [...new Set(saved.filter(id => set.has(id)))] : [];
  return [...result, ...ids.filter(id => !result.includes(id))];
}

export function readTabOrder(key, storage = undefined) {
  if (!key) return null;
  try {
    const target = storage ?? globalThis.localStorage;
    const parsed = JSON.parse(target?.getItem(key) ?? "null");
    return Array.isArray(parsed) ? parsed : null;
  } catch { return null; }
}

export function writeTabOrder(key, order, storage = undefined) {
  if (!key) return false;
  try {
    const target = storage ?? globalThis.localStorage;
    if (!target) return false;
    if (order === null) target.removeItem(key);
    else target.setItem(key, JSON.stringify(order));
    const stored = readTabOrder(key, target);
    return order === null ? stored === null : JSON.stringify(stored) === JSON.stringify(order);
  } catch { return false; }
}

export function moveTab(order, id, to) {
  const from = order.indexOf(id);
  if (from === -1 || !Number.isInteger(to) || to < 0 || to >= order.length || from === to) return order;
  const result = order.slice();
  result.splice(from, 1);
  result.splice(to, 0, id);
  return result;
}
