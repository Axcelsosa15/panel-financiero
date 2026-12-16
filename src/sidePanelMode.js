/**
 * Side panel presentation mode — pure helpers.
 * Keeps rail / drawer / edit-mode rules out of App and SidePanel JSX.
 */

/** One-letter rail label from Spanish nav text (keeps accents). */
export function railMark(label) {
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
