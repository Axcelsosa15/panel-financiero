import { useEffect, useRef } from "react";
import { activeModal } from "./master/modalKeyboard.js";
import { useDialogFocusTrap } from "./master/useDialogFocusTrap.js";
import SideCollapseToggle from "./SideCollapseToggle";
import SideConexiones from "./SideConexiones";
import SideNav from "./SideNav";
import { newDesignHref } from "./simple/links.js";
import { isSideRail, sidePanelClassName } from "./sidePanelMode";
import "./simple/mode-navigation.css";

/**
 * Left side panel shell: composes collapse toggle + secciones + Conexiones.
 * Desktop: sticky; optional narrow rail when collapsed.
 * Mobile: drawer opened via Menú (collapse prefs ignored).
 */
export default function SidePanel({
  powerhouse=false,
  open,
  onClose,
  route,
  state,
  navGroups,
  editMode,
  onMoveLink,
  onToggleHidden,
  mobileDrawer,
  collapsed = false,
  onToggleCollapsed,
}) {
  const panelRef = useRef(null);
  const drawerClosed = Boolean(mobileDrawer && !open);
  const drawerOpen = Boolean(mobileDrawer && open);
  const rail = isSideRail({ collapsed, mobileDrawer, editMode });

  // React 18: set inert via DOM so closed mobile drawer is removed from focus/AT.
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return undefined;
    if (drawerClosed) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
    return undefined;
  }, [drawerClosed]);

  // The backdrop makes the mobile drawer a modal. Use the same focus/keyboard
  // contract as the editors; the desktop sidebar is ordinary navigation.
  const trigger = typeof document === "undefined" ? null : document.querySelector(".nav-toggle");
  useDialogFocusTrap(drawerOpen, panelRef, {
    onEscape: onClose,
    returnFocus: trigger && trigger instanceof HTMLElement ? trigger : null,
  });
  useEffect(() => {
    if (!drawerOpen) return;
    const panel = panelRef.current;
    const focus = () => {
      if (!panel || activeModal() !== panel) return false;
      if (!panel.contains(document.activeElement)) panel.querySelector(".side-panel-close")?.focus({ preventScroll: true });
      return panel.contains(document.activeElement);
    };
    if (focus()) return;
    // Visibility changes discretely during the normal-motion CSS transition.
    // Two frames may still be hidden on a loaded phone. Retry only while this
    // drawer is opening, bounded and cancellable; never steal from a newer
    // modal or override focus already placed inside by the user.
    let frame = 0;
    let attempts = 0;
    function retry() {
      if (!panel?.isConnected || panel.getAttribute("aria-modal") !== "true" || panel.hasAttribute("inert")) return;
      const active = activeModal();
      if (active && active !== panel) return;
      if (focus() || ++attempts >= 120) return;
      frame = requestAnimationFrame(retry);
    }
    const onTransition = () => {
      if (focus()) cancelAnimationFrame(frame);
    };
    panel?.addEventListener("transitionend", onTransition);
    frame = requestAnimationFrame(retry);
    return () => {
      cancelAnimationFrame(frame);
      panel?.removeEventListener("transitionend", onTransition);
    };
  }, [drawerOpen]);

  return (
    <>
      {mobileDrawer ? (
        <button
          type="button"
          className={open ? "side-backdrop is-open" : "side-backdrop"}
          aria-label="Cerrar panel lateral"
          aria-hidden="true"
          tabIndex={-1}
          onClick={onClose}
        />
      ) : null}
      <aside
        ref={panelRef}
        id="main-side-panel"
        className={sidePanelClassName({ open, rail })}
        aria-label="Navegación y conexiones"
        role={drawerOpen ? "dialog" : undefined}
        aria-modal={drawerOpen ? true : undefined}
        aria-hidden={drawerClosed ? true : undefined}
      >
        <a className={powerhouse ? "powerhouse-rail-header side-mode-switch" : "side-new-design side-mode-switch"} href={newDesignHref(route)} data-salir-del-marco="" aria-label="P. Finance: abrir Modo diario" title="Abrir Modo diario" onClick={onClose}>
          <span className={powerhouse ? "ph-mark" : "side-mode-mark"} aria-hidden="true">P.</span>
          <span className={powerhouse ? "ph-title" : "side-mode-title"}><b>P. Finance</b><small>Modo diario ↗</small></span>
        </a>
        <div className="side-panel-head">
          <p className="side-panel-title">Menú</p>
          <button
            type="button"
            className="ghost side-panel-close"
            onClick={onClose}
          >
            Cerrar
          </button>
        </div>

        <SideCollapseToggle rail={rail} onToggle={onToggleCollapsed} />

        <SideNav
          navGroups={navGroups}
          route={route}
          editMode={editMode}
          onNavigate={onClose}
          onMoveLink={onMoveLink}
          onToggleHidden={onToggleHidden}
        />

        <SideConexiones
          route={route}
          state={state}
          onNavigate={onClose}
          rail={rail}
        />
      </aside>
    </>
  );
}
