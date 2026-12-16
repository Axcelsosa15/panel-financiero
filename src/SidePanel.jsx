import { useEffect, useRef } from "react";
import DataLinks from "./DataLinks";
import { buildDataLinks } from "./dataLinks";
import { linkIsActive } from "./navGroups";
import {
  moveNavLink,
  toggleNavHidden,
} from "./navPrefs";

/**
 * Left side panel: secciones (nav) + Conexiones contextuales.
 * Desktop: always visible. Mobile: drawer opened via Menú.
 */
export default function SidePanel({
  open,
  onClose,
  route,
  state,
  navGroups,
  editMode,
  navPrefs,
  onUpdateNavPrefs,
  mobileDrawer,
}) {
  const panelRef = useRef(null);
  const connectionCount = state ? buildDataLinks(route, state).length : 0;
  const drawerClosed = Boolean(mobileDrawer && !open);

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
      {open ? (
        <button
          type="button"
          className="side-backdrop"
          aria-label="Cerrar panel lateral"
          onClick={onClose}
        />
      ) : null}
      <aside
        ref={panelRef}
        id="main-side-panel"
        className={open ? "side-panel is-open" : "side-panel"}
        aria-label="Navegación y conexiones"
        aria-hidden={drawerClosed ? true : undefined}
      >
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

        <nav id="main-nav" className="nav side-nav" aria-label="Secciones">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.id}>
              <p className="nav-group-title">{group.title}</p>
              <div className="nav-group-links">
                {group.links.map((link) => {
                  const { href, label, hidden } = link;
                  const active = linkIsActive(href, route);
                  if (!editMode) {
                    return (
                      <a
                        key={href}
                        className={active ? "active" : ""}
                        href={`#${href}`}
                        aria-current={active ? "page" : undefined}
                        onClick={onClose}
                      >
                        {label}
                      </a>
                    );
                  }
                  return (
                    <div
                      key={href}
                      className={hidden ? "nav-edit-item is-hidden" : "nav-edit-item"}
                    >
                      <a
                        className={active ? "active" : ""}
                        href={`#${href}`}
                        aria-current={active ? "page" : undefined}
                        onClick={onClose}
                      >
                        {label}
                      </a>
                      <div className="nav-edit-controls">
                        <button
                          type="button"
                          className="ghost nav-edit-btn"
                          aria-label={`Subir ${label}`}
                          onClick={() => onUpdateNavPrefs(moveNavLink(navPrefs, href, -1))}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="ghost nav-edit-btn"
                          aria-label={`Bajar ${label}`}
                          onClick={() => onUpdateNavPrefs(moveNavLink(navPrefs, href, 1))}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="ghost nav-edit-btn"
                          aria-label={hidden ? `Mostrar ${label}` : `Ocultar ${label}`}
                          onClick={() => onUpdateNavPrefs(toggleNavHidden(navPrefs, href))}
                        >
                          {hidden ? "Mostrar" : "Ocultar"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <section className="side-conexiones" aria-label="Conexiones">
          <div className="side-conexiones-head">
            <h2 className="side-conexiones-title">Conexiones</h2>
            <a
              className="side-conexiones-all"
              href="#/ajustes"
              title="Catálogo completo en Ajustes"
              onClick={onClose}
            >
              Ajustes
            </a>
          </div>
          <p className="side-conexiones-hint">Saltos relacionados con esta página</p>
          {!state ? (
            <p className="hint side-conexiones-empty">Cargando saltos…</p>
          ) : connectionCount ? (
            <DataLinks route={route} state={state} label="" onNavigate={onClose} />
          ) : (
            <p className="hint side-conexiones-empty">
              Sin saltos aquí. Ver catálogo en{" "}
              <a href="#/ajustes" onClick={onClose}>Ajustes</a>.
            </p>
          )}
        </section>
      </aside>
    </>
  );
}
