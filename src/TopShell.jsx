import {IMMERSIVE_HOME} from "./master/immersiveRoutes.js";
import { useEffect, useRef, useState } from "react";
import { fecha } from "./format";
import { shellContext, shellStripStats } from "./shellContext";
import { newDesignHref } from "./simple/links.js";
import DayClock from "./DayClock.jsx";

export default function TopShell({
  powerhouse=false,
  route,
  state,
  busy,
  loadFailed = false,
  density,
  editMode,
  shellCollapsed,
  onOpenPalette,
  onToggleDensity,
  onToggleEdit,
  onToggleShell,
  quickAddOpen,
  onToggleQuickAdd,
  day = null,
}) {
  const ctx = shellContext(route, state);
  const stats = shellCollapsed ? [] : shellStripStats(route, state);
  // Densidad, colapsar y editar son ajustes de la interfaz, no trabajo sobre el
  // dinero. Arriba solo quedan «+ Nuevo» y «Buscar»; el resto vive aquí dentro.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointer = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  /** Cada opción del menú actúa y lo cierra: nadie quiere cerrarlo a mano. */
  const pick = (action) => () => {
    action();
    setMenuOpen(false);
  };

  return (
    <div className={shellCollapsed ? "shell-top is-collapsed" : "shell-top"}>
      <header className="topbar">
        {/* .topbar es UNA fila: marca + «Nuevo» a la izquierda, acciones a la
            derecha. La línea de contexto se sacó fuera porque dentro obligaba a
            apilar en móvil y dejaba dos filas de 44px medio vacías. */}
        <div className="brand-row">
          <a className="brand" href={powerhouse?"#"+IMMERSIVE_HOME:"#/"} aria-label={powerhouse?"P. Finance — Hoy":"Panel financiero — volver al modo simple"}>
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-mark-bar" />
              <span className="brand-mark-bar short" />
              <span className="brand-mark-bar mid" />
            </span>
            <span className="brand-text">{powerhouse?"P. Finance":"Panel financiero"}</span>
          </a>
          {powerhouse?<span className="powerhouse-mode">Panel completo</span>:null}
          {state && (
            <button type="button" className="workspace-button quick-add-header"
              aria-label="Agregar movimiento"
              aria-expanded={quickAddOpen}
              aria-controls={quickAddOpen ? "quick-add-sheet" : undefined}
              onClick={onToggleQuickAdd}>
              + Nuevo
            </button>
          )}
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="ghost cmd-trigger"
            aria-label="Salto rápido"
            title="Salto rápido (Ctrl/⌘K)"
            onClick={onOpenPalette}
          >
            Buscar
            <kbd className="cmd-kbd" aria-hidden="true">
              ⌘K
            </kbd>
          </button>
          {editMode ? (
            // En modo edición el botón vuelve a la barra: es un estado del que
            // hay que poder salir de un toque, sin abrir nada.
            <button type="button" className="edit-toggle is-on" aria-pressed="true" onClick={onToggleEdit}>
              Listo
            </button>
          ) : null}
          <div className="shell-menu" ref={menuRef}>
            <button
              type="button"
              className={menuOpen ? "edit-toggle is-on shell-menu-trigger" : "edit-toggle shell-menu-trigger"}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Ajustes de la vista"
              title="Ajustes de la vista"
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span aria-hidden="true">⋯</span>
            </button>
            {menuOpen ? (
              <div className="shell-menu-sheet" role="menu" aria-label="Ajustes de la vista">
                {ctx.household ? <p className="shell-menu-who">{ctx.household}</p> : null}
                <button type="button" role="menuitem" className="shell-menu-item" onClick={pick(onToggleDensity)}>
                  <span>Densidad</span>
                  <span className="shell-menu-value">{density === "compact" ? "Compacta" : "Cómoda"}</span>
                </button>
                <button type="button" role="menuitem" className="shell-menu-item" onClick={pick(onToggleShell)}>
                  <span>Panel superior</span>
                  <span className="shell-menu-value">{shellCollapsed ? "Oculto" : "Visible"}</span>
                </button>
                <button type="button" role="menuitem" className="shell-menu-item" onClick={pick(onToggleEdit)}>
                  <span>Personalizar</span>
                  <span className="shell-menu-value">{editMode ? "Activo" : "Apagado"}</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </header>

      {/* Línea de contexto, fuera de .topbar para que esa sea una sola fila.
          La página se queda porque la cabecera es sticky y el <h1> se va al
          hacer scroll; el grupo («Flujo», «Patrimonio») se fue, lo repiten el
          antetítulo de la página y la navegación. */}
      <p className="shell-context">
          <span className="shell-page">{ctx.page}</span>
          {ctx.month ? (
            <>
              <span className="shell-sep" aria-hidden="true">
                ·
              </span>
              <a className="shell-month" href="#/mes" title="Ir al mes en uso">
                {ctx.month}
              </a>
            </>
          ) : null}
          {state?.today ? (
            <>
              <span className="shell-sep shell-sep-today" aria-hidden="true">
                ·
              </span>
              <span className="shell-today">
                {/* En el teléfono el año se esconde para que la línea quepa. */}
                Hoy {fecha(state.today).slice(0, 5)}
                <span className="shell-today-year">{fecha(state.today).slice(5)}</span>
                {/* Reloj y cuenta regresiva a las 12:00 AM, en la misma línea
                    que «Hoy» para no darle otra fila a la cabecera. */}
                <span className="shell-sep" aria-hidden="true"> · </span>
                <DayClock today={state.today} switching={Boolean(day?.switching)} onMidnight={day?.check} variant="classic" />
              </span>
            </>
          ) : (
            <span className="shell-today">{loadFailed ? "Sin cargar" : "Cargando…"}</span>
          )}
          {busy ? <span className="busy"> · Guardando…</span> : null}
          {/* El panel clásico se queda igual; este enlace lleva a la misma
              página en el diseño nuevo (o al inicio si no tiene pestaña). */}
          {!powerhouse?<a className="shell-new-design" href={newDesignHref(route)}>Ir al diseño nuevo →</a>:null}
        </p>

      {!shellCollapsed && stats.length ? (
        <div id="shell-strip" className="shell-strip" aria-label="Resumen rápido">
          {stats.map((stat) => (
            <div className="shell-stat" key={stat.id}>
              <span className="shell-stat-label">{stat.label}</span>
              <span className="shell-stat-value">{stat.value}</span>
              {stat.hint ? <span className="shell-stat-hint">{stat.hint}</span> : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
