import { useEffect, useState } from "react";

const MOBILE_MQ = "(max-width: 700px)";

/**
 * Mobile side-drawer state, media query and body scroll lock. Keyboard/focus
 * are handled by the shared dialog contract in SidePanel.
 * Desktop keeps the panel in the grid; this only drives the ≤700px drawer.
 */
export function useMobileDrawer({ route, anchor } = {}) {
  const [open, setOpen] = useState(false);
  const [mobileDrawer, setMobileDrawer] = useState(() => (
    typeof window !== "undefined" ? window.matchMedia(MOBILE_MQ).matches : false
  ));

  // Close drawer on route *or* same-page anchor changes (e.g. #/cuentas#transferencia).
  useEffect(() => {
    setOpen(false);
  }, [route, anchor]);

  useEffect(() => {
    const mq = window.matchMedia(MOBILE_MQ);
    const sync = () => {
      setMobileDrawer(mq.matches);
      // Leaving the mobile breakpoint ends the modal, not just its visual
      // presentation. Rotating back must start with the drawer closed.
      if (!mq.matches) setOpen(false);
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  function closeDrawer() { setOpen(false); }

  useEffect(() => {
    if (!open || !mobileDrawer) return undefined;
    document.documentElement.classList.add("side-panel-open");
    return () => document.documentElement.classList.remove("side-panel-open");
  }, [open, mobileDrawer]);

  return {
    open,
    setOpen,
    mobileDrawer,
    openDrawer: () => { if (mobileDrawer) setOpen(true); },
    closeDrawer,
    toggleDrawer: () => { if (mobileDrawer) setOpen(value => !value); },
  };
}
