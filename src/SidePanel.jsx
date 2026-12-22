import { useEffect, useRef } from "react";
import SideCollapseToggle from "./SideCollapseToggle";
import SideConexiones from "./SideConexiones";
import SideNav from "./SideNav";
import { newDesignHref } from "./simple/links.js";
import { isSideRail, sidePanelClassName } from "./sidePanelMode";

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
  const rail = isSideRail({ collapsed, mobileDrawer, editMode });

  // React 18: set inert via DOM so closed mobile drawer is removed from focus/AT.
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return undefined;
    if (drawerClosed) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
    return undefined;
  }, [drawerClosed]);

  return (
    <>
      {mobileDrawer ? (
        <button
          type="button"
          className={open ? "side-backdrop is-open" : "side-backdrop"}
          aria-label="Cerrar panel lateral"
          aria-hidden={open ? undefined : true}
          tabIndex={open ? undefined : -1}
          onClick={onClose}
        />
      ) : null}
      <aside
        ref={panelRef}
        id="main-side-panel"
        className={sidePanelClassName({ open, rail })}
        aria-label="Navegación y conexiones"
        aria-hidden={drawerClosed ? true : undefined}
      >
        {powerhouse?<div className="powerhouse-rail-header"><span className="ph-mark">P.</span><span className="ph-title"><b>P. Finance</b><small>POWERHOUSE</small></span></div>:null}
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

        {rail || powerhouse ? null : (
          <a className="side-new-design" href={newDesignHref(route)} onClick={onClose}>
            ← Volver al diseño nuevo
          </a>
        )}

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
