import { PressableSurface } from "./PressableCard.jsx";
import { useRef } from "react";
import useSyncStatus, { syncLabel, syncLastConfirmed, syncPendingText } from "../sync/useSyncStatus.js";
import { FLOWS, IN_MAS, TOOL_HINTS, hrefOf } from "./routes.js";
import { isClientStore } from "../api.js";
import SyncCard from "../sync/SyncCard.jsx";
import NotificacionesWidget from "./NotificacionesWidget.jsx";
import FallosRecientes from "./FallosRecientes.jsx";
import { ATAJOS } from "./atajos.js";
import "./mas.css";

/**
 * «Más»: los flujos que no caben en la barra de abajo del teléfono.
 *
 * Patrimonio y Herramientas son flujos como Plan o Metas: sus pestañas abren
 * DENTRO del marco nuevo. Antes las herramientas saltaban al panel completo y
 * había que volver por el menú de allá; ahora el panel completo es una salida
 * deliberada (el pie: «Panel completo →»), no un efecto secundario.
 *
 * Arriba, tres atajos a lo que vivía hondo (cambio F, 19 dic): Liquidez diaria,
 * fondo de emergencia y tus datos. Abren su pantalla de siempre.
 */
export default function Mas() {
  const sync = useSyncStatus();
  const syncRef = useRef(null);
  function openSync() {
    syncRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
    syncRef.current?.focus({ preventScroll: true });
  }
  return (
    <div className="s-stack s-mas">
      {isClientStore ? (
        <button type="button" className="s-mas-cloud-shortcut" onClick={openSync}>
          <span>Sincronización</span>
          <strong>{syncLabel(sync) || "Ver estado"} →</strong>
          {syncLastConfirmed(sync) && <span className="s-muted">{syncLastConfirmed(sync)}</span>}
          {syncPendingText(sync) && <span className="s-muted">{syncPendingText(sync)}</span>}
        </button>
      ) : null}
      <section className="s-card" aria-labelledby="s-mas-atajos">
        <header className="s-card-head">
          <h2 id="s-mas-atajos">Atajos</h2>
        </header>
        <ul className="s-mas-list">
          {ATAJOS.filter((atajo) => atajo.path).map((atajo) => (
            <li key={atajo.id}>
              <PressableSurface as="a" className="s-mas-item" href={hrefOf(atajo.path)}>
                <span>
                  <strong>{atajo.label}</strong>
                  <span className="s-muted s-mas-hint">{atajo.hint}</span>
                </span>
                <span aria-hidden="true">→</span>
              </PressableSurface>
            </li>
          ))}
        </ul>
      </section>
      {IN_MAS.map((id) => {
        const flow = FLOWS.find((item) => item.id === id);
        if (!flow) return null;
        const titleId = `s-mas-${flow.id}`;
        const toolsHome = flow.id === "herramientas" ? flow.tabs.find(tab => tab.id === "todas") : null;
        return (
          <section className="s-card" aria-labelledby={titleId} key={flow.id}>
            <header className="s-card-head">
              <h2 id={titleId}>{toolsHome ? (
                <a href={hrefOf(toolsHome.path)} className="s-mas-heading-link">
                  <span>{flow.label}</span><span aria-hidden="true">→</span>
                </a>
              ) : flow.label}</h2>
            </header>
            <p className="s-muted">{flow.hint}.</p>
            <ul className="s-mas-list">
              {flow.tabs.filter(tab => tab !== toolsHome).map((tab) => {
                const hint = flow.id === "herramientas" ? TOOL_HINTS[tab.id] : null;
                return (
                  <li key={tab.id}>
                    <PressableSurface as="a" className="s-mas-item" href={hrefOf(tab.path)}>
                      <span>
                        <strong>{tab.label}</strong>
                        {hint ? <span className="s-muted s-mas-hint">{hint}</span> : null}
                      </span>
                      <span aria-hidden="true">→</span>
                    </PressableSurface>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {isClientStore ? <section className="s-mas-conexion" tabIndex={-1} aria-label="Conexión del hogar" ref={syncRef}><SyncCard/></section> : null}
      {isClientStore ? <NotificacionesWidget/> : null}
      {isClientStore ? <FallosRecientes/> : null}
    </div>
  );
}
