/** The panel's global shortcuts must stay outside an active dialog.
 * Native dialog top layers take precedence over custom ARIA overlays.
 * Do not consider the fading-out custom sheet an active editor.
 */
export function activeModal() {
  if (typeof document === "undefined") return null;
  const visible = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility !== "hidden";
  const native = [...document.querySelectorAll("dialog[open]")].filter(visible);
  if (native.length) return native.find(node => node.contains(document.activeElement)) || native.at(-1);
  const custom = [...document.querySelectorAll('[role="dialog"][aria-modal="true"]')]
    .filter(node => !node.closest(".is-saliendo,[inert],[aria-hidden=true]") && visible(node));
  return custom.at(-1) || null;
}
