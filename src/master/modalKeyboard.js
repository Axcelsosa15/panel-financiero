/** KeyboardEvent 229 is the legacy IME signal still used by some browsers.
 * Accept both a native key event and React's wrapper.
 * @param {{nativeEvent?: KeyboardEvent, isComposing?: boolean, keyCode?: number}} event
 */
export function isComposingKey(event) {
  const key = event.nativeEvent ?? event;
  return key.isComposing === true || key.keyCode === 229;
}

// Custom overlays do not have the browser's top layer. Remember opening
// order (a portal can appear after a newer inline overlay in DOM order).
const opened = [];
export function registerModal(node) {
  opened.push(node);
  return () => {
    const index = opened.lastIndexOf(node);
    if (index >= 0) opened.splice(index, 1);
  };
}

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
  return opened.slice().reverse().find(node => custom.includes(node)) || custom.at(-1) || null;
}
