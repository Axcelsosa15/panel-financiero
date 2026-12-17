import { FLOWS, TOOLS, hrefOf } from "./routes.js";
import { isClientStore } from "../api.js";
import SyncCard from "../sync/SyncCard.jsx";

/**
 * «Más»: lo que no cabe en la barra de abajo del teléfono.
 * Patrimonio abre en el diseño nuevo; las herramientas abren en el panel
 * completo, igual que siempre (la pestaña Hoy de su menú trae de vuelta).
 */
export default function Mas() {
  const patrimonio = FLOWS.find((flow) => flow.id === "patrimonio");
  return (
    <div className="s-stack">
      {isClientStore ? <SyncCard/> : null}
      <section className="s-card" aria-labelledby="s-mas-patrimonio">
        <header className="s-card-head">
          <h2 id="s-mas-patrimonio">Patrimonio</h2>
        </header>
        <p className="s-muted">{patrimonio.hint}.</p>
        <ul className="s-mas-list">
          {patrimonio.tabs.map((tab) => (
            <li key={tab.id}>
              <a className="s-mas-item" href={hrefOf(tab.path)}>
                <strong>{tab.label}</strong>
                <span aria-hidden="true">→</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section className="s-card" aria-labelledby="s-mas-tools">
        <header className="s-card-head">
          <h2 id="s-mas-tools">Herramientas</h2>
        </header>
        <p className="s-muted">Abren en el panel completo. Para volver, toca Hoy en su menú.</p>
        <ul className="s-mas-list">
          {TOOLS.map((tool) => (
            <li key={tool.href}>
              <a className="s-mas-item" href={hrefOf(tool.href)}>
                <span>
                  <strong>{tool.label}</strong>
                  <span className="s-muted s-mas-hint">{tool.hint}</span>
                </span>
                <span aria-hidden="true">→</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
