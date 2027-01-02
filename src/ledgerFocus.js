/**
 * Native focus uses the full viewport, not sticky navigation or system bars.
 * Correct only explicitly focused controls in classic Movimientos,
 * once after native focus; a reader's next action always wins.
 */
export function scheduleLedgerSearchReveal(node, direction = "bottom") {
  if (!node?.closest(".wrap:not(.patrimonial) .ledger-filter-panel")) return () => {};
  const inset = parseFloat(getComputedStyle(node).getPropertyValue("--ledger-search-safe-bottom"));
  const unsafe = Number.isFinite(inset) && inset > 0 ? inset : 0;
  if (direction === "bottom" && unsafe === 0) return () => {};

  let frame = 0;
  const scrollKeys = new Set(["PageUp", "PageDown", "Home", "End", "Tab"]);
  const cancelOnKey = event => { if (scrollKeys.has(event.key)) cancel(); };
  function cancel() {
    cancelAnimationFrame(frame);
    window.removeEventListener("pointerdown", cancel, true);
    window.removeEventListener("touchmove", cancel, true);
    window.removeEventListener("wheel", cancel, true);
    window.removeEventListener("keydown", cancelOnKey, true);
  }
  for (const type of ["pointerdown", "touchmove", "wheel"]) {
    window.addEventListener(type, cancel, { capture: true, passive: true });
  }
  window.addEventListener("keydown", cancelOnKey, true);

  frame = requestAnimationFrame(() => {
    cancel();
    if (!node.isConnected || document.activeElement !== node) return;
    const viewport = window.visualViewport;
    let top = viewport?.offsetTop ?? 0;
    const bottom = Math.min(window.innerHeight, top + (viewport?.height ?? window.innerHeight)) - unsafe;
    const rect = node.getBoundingClientRect();
    // Resolve the actual corridor for keyboard focus; neither edge may hide
    // the field after the minimum correction.
    const header = node.closest(".wrap")?.querySelector(".shell-top")?.getBoundingClientRect();
    if (header?.height && header.top <= top + 4) top = Math.max(top, header.bottom);
    for (const nav of node.closest(".wrap")?.querySelectorAll(".nav-toggle") || []) {
      const box = nav.getBoundingClientRect();
      if (box.height && box.top <= top + 4 && box.bottom > top) top = box.bottom;
    }
    if (direction !== "bottom" && rect.top < top + 0.5) {
      const delta = Math.floor(rect.top - top) - 2;
      if (rect.bottom - delta > bottom - 2) return;
      document.scrollingElement?.scrollBy({ top: delta, behavior: "instant" });
      return;
    }
    if (direction === "top" || unsafe === 0 || rect.bottom <= bottom + 0.5) return;
    const delta = Math.ceil(rect.bottom - bottom) + 1;
    if (rect.top - delta < top + 2) return;
    document.scrollingElement?.scrollBy({ top: delta, behavior: "instant" });
  });
  return cancel;
}
