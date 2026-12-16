import { useEffect, useRef } from "react";
import DataLinks from "./DataLinks";
import { buildDataLinks } from "./dataLinks";
import { linkIsActive } from "./navGroups";
import {
  moveNavLink,
  toggleNavHidden,
} from "./navPrefs";

/** One-letter rail label from Spanish nav text (keeps accents). */
function railMark(label) {
  const text = String(label || "").trim();
  return text ? text.charAt(0).toUpperCase() : "·";
}

/**
 * Left side panel: secciones (nav) + Conexiones contextuales.
 * Desktop: sticky; optional narrow rail when collapsed.
 * Mobile: drawer opened via Menú (collapse prefs ignored).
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
  collapsed = false,
  onToggleCollapsed,
}) {
  const panelRef = useRef(null);
  const connectionCount = state ? buildDataLinks(route, state).length : 0;
  const drawerClosed = Boolean(mobileDrawer && !open);
  // Rail only on desktop; edit mode forces full labels so reorder/hide stay usable.
  const rail = Boolean(collapsed && !mobileDrawer && !editMode);

  // React 18: set inert via DOM so closed mobile drawer is removed from focus/AT.
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return undefined;
    if (drawerClosed) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
    return undefined;
  }, [drawerClosed]);

  const panelClass = [
    "side-panel",
    open ? "is-open" : "",
    rail ? "is-rail" : "",
  ].filter(Boolean).join(" ");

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
        className={panelClass}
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

        {typeof onToggleCollapsed === "function" ? (
          <div className="side-panel-toolbar">
            <button
              type="button"
              className="ghost side-collapse-toggle"
              aria-pressed={rail}
              aria-controls="main-side-panel"
              title={rail ? "Expandir panel lateral" : "Colapsar panel lateral"}
              aria-label={rail ? "Expandir panel lateral" : "Colapsar panel lateral"}
              onClick={onToggleCollapsed}
            >
              <span className="side-collapse-icon" aria-hidden="true">
                {rail ? "▶" : "◀"}
              </span>
              <span className="side-collapse-label">
                {rail ? "Expandir" : "Colapsar"}
              </span>
            </button>
          </div>
        ) : null}

        <nav id="main-nav" className="nav side-nav" aria-label="Secciones">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.id}>
              <p className="nav-group-title">{group.title}</p>
              <div className="nav-group-links">
                {group.links.map((link) => {
                  const { href, label, hidden } = link;
                  const active = linkIsActive(href, route);
                  const mark = railMark(label);
                  if (!editMode) {
                    return (
                      <a
                        key={href}
                        className={active ? "active" : ""}
                        href={`#${href}`}
                        title={label}
                        aria-label={label}
                        aria-current={active ? "page" : undefined}
                        onClick={onClose}
                      >
                        <span className="nav-link-rail" aria-hidden="true">{mark}</span>
                        <span className="nav-link-full">{label}</span>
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
                        title={label}
                        aria-label={label}
                        aria-current={active ? "page" : undefined}
                        onClick={onClose}
                      >
                        <span className="nav-link-rail" aria-hidden="true">{mark}</span>
                        <span className="nav-link-full">{label}</span>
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
          <a
            className="side-conexiones-rail"
            href="#/ajustes"
            title={
              connectionCount
                ? `${connectionCount} conexiones · ver en Ajustes`
                : "Conexiones · ver catálogo en Ajustes"
            }
            aria-label={
              connectionCount
                ? `Conexiones (${connectionCount}). Abrir Ajustes`
                : "Conexiones. Abrir Ajustes"
            }
            onClick={onClose}
          >
            <span aria-hidden="true">C</span>
            {connectionCount ? (
              <span className="side-conexiones-count">{connectionCount}</span>
            ) : null}
          </a>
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
