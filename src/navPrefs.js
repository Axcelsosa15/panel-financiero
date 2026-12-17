/**
 * Client-only nav bar prefs (order + visibility).
 * Separate from the finance model — localStorage per browser.
 */
import { FLAT_LINKS, NAV_GROUPS } from "./navGroups.js";

export const NAV_PREFS_KEY = "panel-financiero-nav-prefs-v1";

export function defaultHrefOrder() {
  return FLAT_LINKS.map(([href]) => href);
}

export function allHrefs() {
  return defaultHrefOrder();
}

function remapLegacyHref(href) {
  if (href === "/inversiones") return "/equity";
  // Panorama dejó la raíz al modo simple (Hoy): las preferencias viejas lo traen como "/".
  if (href === "/") return "/panorama";
  return href;
}

/** Normalize raw prefs against the current nav catalog. */
export function normalizePrefs(raw) {
  const catalog = allHrefs();
  const catalogSet = new Set(catalog);
  const seen = new Set();
  const order = [];

  const candidates = Array.isArray(raw?.order) ? raw.order.map(remapLegacyHref) : catalog;
  for (const href of candidates) {
    if (typeof href !== "string" || !catalogSet.has(href) || seen.has(href)) continue;
    order.push(href);
    seen.add(href);
  }
  // Hoy (el modo simple) es nuevo: en preferencias guardadas antes no viene,
  // así que entra primero en vez de quedar al final de la lista.
  if (Array.isArray(raw?.order) && !seen.has("/hoy") && catalogSet.has("/hoy")) {
    order.unshift("/hoy");
    seen.add("/hoy");
  }
  for (const href of catalog) {
    if (!seen.has(href)) order.push(href);
  }

  const hidden = [];
  const hiddenSeen = new Set();
  if (Array.isArray(raw?.hidden)) {
    for (const href of raw.hidden.map(remapLegacyHref)) {
      if (typeof href !== "string" || !catalogSet.has(href) || hiddenSeen.has(href)) continue;
      // Keep at least one page visible.
      if (hidden.length >= order.length - 1) break;
      hidden.push(href);
      hiddenSeen.add(href);
    }
  }

  return { order, hidden };
}

export function loadNavPrefs(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem?.(NAV_PREFS_KEY);
    if (!raw) return normalizePrefs(null);
    return normalizePrefs(JSON.parse(raw));
  } catch {
    return normalizePrefs(null);
  }
}

export function saveNavPrefs(prefs, storage = globalThis.localStorage) {
  const next = normalizePrefs(prefs);
  try {
    storage?.setItem?.(NAV_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Quota / private mode — keep in-memory only.
  }
  return next;
}

function hrefGroupId(href) {
  for (const group of NAV_GROUPS) {
    if (group.links.some(([linkHref]) => linkHref === href)) return group.id;
  }
  return null;
}

/**
 * Apply order + hidden to NAV_GROUPS.
 * @param {{ includeHidden?: boolean }} options — when editing, include hidden links (dimmed).
 */
export function applyNavPrefs(groups = NAV_GROUPS, prefs, options = {}) {
  const { includeHidden = false } = options;
  const normalized = normalizePrefs(prefs);
  const hidden = new Set(normalized.hidden);
  const rank = new Map(normalized.order.map((href, index) => [href, index]));

  return groups
    .map((group) => {
      const links = group.links
        .slice()
        .sort((a, b) => (rank.get(a[0]) ?? 0) - (rank.get(b[0]) ?? 0))
        .filter(([href]) => includeHidden || !hidden.has(href))
        .map(([href, label, mark]) => ({
          href,
          label,
          mark: mark || undefined,
          hidden: hidden.has(href),
        }));
      return { ...group, links };
    })
    .filter((group) => group.links.length > 0);
}

/** Move a link up/down within its group; returns new prefs. */
export function moveNavLink(prefs, href, delta) {
  const normalized = normalizePrefs(prefs);
  const groupId = hrefGroupId(href);
  if (!groupId || !delta) return normalized;

  const groupHrefs = normalized.order.filter((item) => hrefGroupId(item) === groupId);
  const index = groupHrefs.indexOf(href);
  const target = index + delta;
  if (index < 0 || target < 0 || target >= groupHrefs.length) return normalized;

  const swapped = groupHrefs.slice();
  const [item] = swapped.splice(index, 1);
  swapped.splice(target, 0, item);

  let cursor = 0;
  const order = normalized.order.map((itemHref) => {
    if (hrefGroupId(itemHref) !== groupId) return itemHref;
    return swapped[cursor++];
  });

  return normalizePrefs({ ...normalized, order });
}

/** Toggle hidden; refuses to hide the last visible page. */
export function toggleNavHidden(prefs, href) {
  const normalized = normalizePrefs(prefs);
  const catalog = new Set(allHrefs());
  if (!catalog.has(href)) return normalized;

  const hidden = new Set(normalized.hidden);
  if (hidden.has(href)) {
    hidden.delete(href);
  } else {
    const visibleCount = normalized.order.filter((item) => !hidden.has(item)).length;
    if (visibleCount <= 1) return normalized;
    hidden.add(href);
  }
  return normalizePrefs({ order: normalized.order, hidden: [...hidden] });
}
