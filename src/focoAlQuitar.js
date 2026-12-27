/** Capture the keyboard position before a confirmed removal. Only restore when
 * that very control disappears and no other control has taken focus. Scope and
 * row identities keep navigation limited to the current list, even on slow saves. */
export function focoAlQuitar(trigger, { row, root, peerSelector, fieldSelector, fallbackSelector }) {
  if (!trigger || !root || document.activeElement !== trigger) return () => {};
  const peers = row ? Array.from(row.parentElement.children).filter(node => node.matches(peerSelector) && node.id) : [];
  const index = peers.indexOf(row);
  const neighbors = index < 0 ? [] : [...peers.slice(index + 1), ...peers.slice(0, index).reverse()].map(node => node.id);
  return () => {
    // React may commit the new list just after the save promise settles.
    let observer, timer;
    const stop = () => { observer?.disconnect(); clearTimeout(timer); };
    const restore = () => {
      if (!root.isConnected) return stop();
      if (trigger.isConnected) return;
      stop();
      if (document.activeElement !== document.body && document.activeElement !== document.documentElement) return;
      const usable = node => node?.isConnected && !node.disabled && !node.closest('[inert]') && node.getClientRects().length > 0;
      for (const id of neighbors) {
        const candidate = document.getElementById(id);
        if (candidate && root.contains(candidate)) {
          const control = candidate.querySelector(fieldSelector);
          if (usable(control)) { control.focus({ preventScroll: true }); return; }
        }
      }
      const fallback = root.querySelector(fallbackSelector);
      if (usable(fallback)) fallback.focus({ preventScroll: true });
    };
    observer = new MutationObserver(restore);
    observer.observe(root, { childList: true, subtree: true });
    timer = setTimeout(stop, 1500);
    restore();
  };
}

export function focoMovimientoAlQuitar(trigger) {
  return focoAlQuitar(trigger, {
    row: trigger?.closest('[id^="mov-"]'),
    root: trigger?.closest('.mes-tower, .s-stack.s-mes'),
    peerSelector: '[id^="mov-"]', fieldSelector: 'input[type="checkbox"]',
    fallbackSelector: 'input[aria-label="Buscar movimientos"]',
  });
}

export function focoPresupuestoAlQuitar(trigger) {
  return focoAlQuitar(trigger, {
    row: trigger?.closest('tr[id^="budget-line-"]'),
    root: trigger?.closest('.pw-panel, .s-budget-group'),
    peerSelector: 'tr[id^="budget-line-"]', fieldSelector: 'input[aria-label="Categoría"]',
    fallbackSelector: 'form input[aria-label^="Nueva línea de "]',
  });
}
