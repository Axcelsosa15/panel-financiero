import { fecha } from "./format";
import { shellContext, shellStripStats } from "./shellContext";

export default function TopShell({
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
}) {
  const ctx = shellContext(route, state);
  const stats = shellCollapsed ? [] : shellStripStats(route, state);

  return (
    <div className={shellCollapsed ? "shell-top is-collapsed" : "shell-top"}>
      <header className="topbar">
        <div className="brand-block">
          <div className="brand-row">
          <a className="brand" href="#/" aria-label="Panel financiero — volver al modo simple">
            <span className="brand-mark" aria-hidden="true">
              <span className="brand-mark-bar" />
              <span className="brand-mark-bar short" />
              <span className="brand-mark-bar mid" />
            </span>
            <span className="brand-text">Panel financiero</span>
          </a>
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
          <p className="shell-context">
            <span className="shell-page">{ctx.page}</span>
            <span className="shell-sep" aria-hidden="true">
              ·
            </span>
            <span className="shell-group">{ctx.groupTitle}</span>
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
                <span className="shell-today">Hoy {fecha(state.today)}</span>
              </>
            ) : (
              <span className="shell-today">{loadFailed ? "Sin cargar" : "Cargando…"}</span>
            )}
            {busy ? <span className="busy"> · Guardando…</span> : null}
          </p>
        </div>
        <div className="topbar-actions">
          {ctx.household ? (
            <div className="who" title="Hogar">
              {ctx.household}
            </div>
          ) : null}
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
          <button
            type="button"
            className={density === "compact" ? "edit-toggle is-on" : "edit-toggle"}
            aria-pressed={density === "compact"}
            title="Densidad de la interfaz"
            onClick={onToggleDensity}
          >
            {density === "compact" ? "Compacta" : "Cómoda"}
          </button>
          <button
            type="button"
            className={shellCollapsed ? "edit-toggle is-on" : "edit-toggle"}
            aria-pressed={shellCollapsed}
            aria-controls={!shellCollapsed && stats.length ? "shell-strip" : undefined}
            title={shellCollapsed ? "Mostrar panel superior" : "Ocultar panel superior"}
            onClick={onToggleShell}
          >
            {shellCollapsed ? "Expandir" : "Colapsar"}
          </button>
          <button
            type="button"
            className={editMode ? "edit-toggle is-on" : "edit-toggle"}
            aria-pressed={editMode}
            onClick={onToggleEdit}
          >
            {editMode ? "Listo" : "Editar"}
          </button>
        </div>
      </header>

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
