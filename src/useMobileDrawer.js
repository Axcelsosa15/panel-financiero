import { useEffect, useState } from "react";

const MOBILE_MQ = "(max-width: 700px)";

/**
 * Mobile side-drawer open state + media query + Escape / body scroll lock.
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
    const sync = () => setMobileDrawer(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  function focusNavToggle() {
    window.requestAnimationFrame(() => {
      document.querySelector(".nav-toggle")?.focus?.({ preventScroll: true });
    });
  }

  function closeDrawer() {
    setOpen(false);
    if (mobileDrawer) focusNavToggle();
  }

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") closeDrawer();
    };
    window.addEventListener("keydown", onKey);
    document.documentElement.classList.add("side-panel-open");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.classList.remove("side-panel-open");
    };
  }, [open, mobileDrawer]);

  return {
    open,
    setOpen,
    mobileDrawer,
    openDrawer: () => setOpen(true),
    closeDrawer,
    toggleDrawer: () => setOpen((value) => {
      const next = !value;
      if (!next && mobileDrawer) focusNavToggle();
      return next;
    }),
  };
}
