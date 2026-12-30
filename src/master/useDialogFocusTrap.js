import { useEffect, useRef } from "react";
import { activeModal, registerModal, isComposingKey } from "./modalKeyboard.js";

// An action can close one modal and open the next in the same React commit.
// Carry its return point for that handoff (not across later navigation).
let handoff = null;
function rememberReturn(previous) {
  if (!previous) return;
  const token = { previous };
  handoff = token;
  requestAnimationFrame(() => { if (handoff === token) handoff = null; });
}

function usable(node) {
  return node instanceof HTMLElement && node.isConnected && node !== document.body &&
    node !== document.documentElement && !node.closest("[inert],[aria-hidden=true]");
}

/** First/last visible, enabled focus targets. Native dialogs manage their own Tab.
 * @param {boolean} open
 * @param {{current: HTMLElement|null}} ref
 * @param {{onEscape?: (event: KeyboardEvent)=>void, returnFocus?: HTMLElement|null|{current: HTMLElement|null}}} [options]
 */
export function useDialogFocusTrap(open, ref, options = {}) {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    if (!open) return;
    const node = ref.current;
    if (!node) return;
    const target = latest.current.returnFocus;
    const preferred = target && "current" in target ? target.current : target;
    const previous = [preferred, document.activeElement, handoff?.previous]
      .find(element => usable(element) && !node.contains(element));
    const unregister = registerModal(node);
    const tabbable = () => [...node.querySelectorAll('button,a[href],input,select,textarea,summary,[contenteditable=true],[tabindex]')]
      .filter(el => el instanceof HTMLElement && el.getClientRects().length && getComputedStyle(el).visibility !== "hidden" &&
        el.tabIndex >= 0 && !el.matches(":disabled") && !el.closest("[inert],[aria-hidden=true]"));

    const onTab = (event) => {
      if (event.key !== "Tab" || event.defaultPrevented || isComposingKey(event) || activeModal() !== node) return;
      const elements = tabbable();
      if (!elements.length) { event.preventDefault(); return; }
      const first = elements[0], last = elements.at(-1), active = document.activeElement;
      if (!node.contains(active) || (!event.shiftKey && active === last) || (event.shiftKey && active === first)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    };
    const onEscape = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented || isComposingKey(event) || activeModal() !== node || !latest.current.onEscape) return;
      // Respect Escape consumed by an editor (e.g. its own cancel operation).
      // Stop before global window shortcuts can act on the page underneath.
      event.preventDefault();
      event.stopPropagation();
      latest.current.onEscape(event);
    };
    document.addEventListener("keydown", onTab, true);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("keydown", onTab, true);
      document.removeEventListener("keydown", onEscape);
      unregister();
      if (!usable(previous)) return;
      rememberReturn(previous);
      const next = activeModal();
      if (next && !next.contains(previous)) return;
      // Restore now only if focus still belongs to the closing surface, or the
      // browser reset it to body. Never queue a frame that could steal focus
      // from the next modal, an anchor, or a field the user already touched.
      const focus = document.activeElement;
      if (!usable(focus) || node.contains(focus) || focus === previous || (next && !next.contains(focus))) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [open, ref]);
}
