/**
 * Side panel presentation mode — pure helpers.
 * Keeps rail / drawer / edit-mode rules out of App and SidePanel JSX.
 */

/**
 * Short rail glyph for collapsed desktop nav.
 * Prefer an explicit mark from navGroups; fall back to the first letter.
 */
export function railMark(label, explicit) {
  const mark = String(explicit || "").trim();
  if (mark) return mark;
  const text = String(label || "").trim();
  return text ? text.charAt(0).toUpperCase() : "·";
}

/**
 * Desktop narrow rail: collapsed prefs on, not mobile drawer, not edit mode.
 * Edit mode forces full panel so reorder/hide stay usable (prefs unchanged).
 */
export function isSideRail({ collapsed = false, mobileDrawer = false, editMode = false } = {}) {
  return Boolean(collapsed && !mobileDrawer && !editMode);
}

/** App wrap class that shrinks the desktop grid for the rail. */
export function sideCollapsedWrapClass({ sideCollapsed = false, editMode = false } = {}) {
  return sideCollapsed && !editMode ? "side-collapsed" : "";
}

/** aside class list for open drawer + rail. */
export function sidePanelClassName({ open = false, rail = false } = {}) {
  return ["side-panel", open ? "is-open" : "", rail ? "is-rail" : ""]
    .filter(Boolean)
    .join(" ");
}

/** Conexiones sticky-dock classes (expanded board + optional rail). */
export function sideConexionesDockClass({ open = true, rail = false } = {}) {
  return [
    "side-conexiones-dock",
    open ? "is-open" : "",
    rail ? "is-rail" : "",
  ]
    .filter(Boolean)
    .join(" ");
}
