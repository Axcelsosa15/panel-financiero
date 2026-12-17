import { FLOWS, IN_MAS, TOOL_HINTS, hrefOf } from "./routes.js";
import { isClientStore } from "../api.js";
import SyncCard from "../sync/SyncCard.jsx";

/**
 * «Más»: los flujos que no caben en la barra de abajo del teléfono.
 *
 * Patrimonio y Herramientas son flujos como Plan o Metas: sus pestañas abren
 * DENTRO del marco nuevo. Antes las herramientas saltaban al panel completo y
 * había que volver por el menú de allá; ahora el panel completo es una salida
 * deliberada (el pie: «Panel completo →»), no un efecto secundario.
 */
export default function Mas() {
  return (
    <div className="s-stack">
      {isClientStore ? <SyncCard/> : null}
      {IN_MAS.map((id) => {
        const flow = FLOWS.find((item) => item.id === id);
        if (!flow) return null;
        const titleId = `s-mas-${flow.id}`;
        return (
          <section className="s-card" aria-labelledby={titleId} key={flow.id}>
            <header className="s-card-head">
              <h2 id={titleId}>{flow.label}</h2>
            </header>
            <p className="s-muted">{flow.hint}.</p>
            <ul className="s-mas-list">
              {flow.tabs.map((tab) => {
                const hint = flow.id === "herramientas" ? TOOL_HINTS[tab.id] : null;
                return (
                  <li key={tab.id}>
                    <a className="s-mas-item" href={hrefOf(tab.path)}>
                      <span>
                        <strong>{tab.label}</strong>
                        {hint ? <span className="s-muted s-mas-hint">{hint}</span> : null}
                      </span>
                      <span aria-hidden="true">→</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
