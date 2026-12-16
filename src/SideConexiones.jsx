import DataLinks from "./DataLinks";
import { buildDataLinks } from "./dataLinks";

/**
 * Contextual Conexiones foot for the side panel.
 * Owns dataLinks rendering + rail badge; no nav prefs / collapse logic.
 */
export default function SideConexiones({ route, state, onNavigate }) {
  const connectionCount = state ? buildDataLinks(route, state).length : 0;

  return (
    <section className="side-conexiones" aria-label="Conexiones">
      <div className="side-conexiones-head">
        <div className="side-conexiones-titles">
          <h2 className="side-conexiones-title">Conexiones</h2>
          <p className="side-conexiones-hint">Saltos de esta página</p>
        </div>
        <a
          className="side-conexiones-all"
          href="#/ajustes"
          title="Catálogo completo en Ajustes"
          onClick={onNavigate}
        >
          Ajustes
        </a>
      </div>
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
        onClick={onNavigate}
      >
        <span aria-hidden="true">C</span>
        {connectionCount ? (
          <span className="side-conexiones-count">{connectionCount}</span>
        ) : null}
      </a>
      {!state ? (
        <p className="hint side-conexiones-empty">Cargando saltos…</p>
      ) : connectionCount ? (
        <DataLinks route={route} state={state} label="" onNavigate={onNavigate} />
      ) : (
        <p className="hint side-conexiones-empty">
          Sin saltos aquí. Ver catálogo en{" "}
          <a href="#/ajustes" onClick={onNavigate}>Ajustes</a>.
        </p>
      )}
    </section>
  );
}
