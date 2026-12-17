import { useRef, useState } from "react";
import {
  DASHBOARD_MODULES, loadDashboardLayout, saveDashboardLayout,
  moveDashboardModule, normalizeDashboardLayout, resizeDashboardModule,
} from "./dashboardLayout";

/**
 * Drag by handle or use explicit earlier/later controls (including touch and keyboard).
 * DOM order and visual order stay identical; preferences never mutate the financial store.
 */
export default function DashboardWorkspace({ modules }) {
  const [layout, setLayout] = useState(loadDashboardLayout);
  const [editing, setEditing] = useState(false);
  const [dragTarget, setDragTarget] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const dragId = useRef(null);
  const visible = layout.filter(item => modules[item.id] != null);
  const label = id => DASHBOARD_MODULES.find(item => item.id === id)?.label || id;

  function update(next, message) {
    setLayout(saveDashboardLayout(next));
    setAnnouncement(message);
  }

  function move(id, targetId) {
    update(moveDashboardModule(layout, id, targetId), label(id) + " reordenado.");
  }

  function stopDrag() {
    dragId.current = null;
    setDragTarget(null);
  }

  return (
    <>
      <div className="workspace-tools">
        <span className="workspace-label">Resumen financiero</span>
        <div className="workspace-actions">
          {editing && <button type="button" className="ghost" onClick={() => update(normalizeDashboardLayout(null), "Distribución restaurada.")}>Restaurar</button>}
          <button type="button" className={editing ? "workspace-button is-active" : "workspace-button"} aria-pressed={editing} onClick={() => { setEditing(!editing); stopDrag(); }}>
            {editing ? "Listo" : "Personalizar layout"}
          </button>
        </div>
      </div>
      {editing && <p className="workspace-instructions">Arrastra por el control de movimiento o usa las flechas. Selecciona el ancho de cada módulo. Cambios solo en este navegador.</p>}
      <div className="workspace-feedback" role="status" aria-live="polite">{announcement}</div>
      <div className={editing ? "workspace-grid is-customizing" : "workspace-grid"}>
        {visible.map((item, index) => (
          <section
            key={item.id}
            data-module={item.id}
            className={`workspace-module width-${item.width}${dragTarget === item.id ? " is-drop-target" : ""}`}
            aria-label={label(item.id)}
            onDragOver={event => {
              if (!editing || !dragId.current || dragId.current === item.id) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDragTarget(item.id);
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragTarget(current => current === item.id ? null : current);
            }}
            onDrop={event => {
              if (!editing || !dragId.current) return;
              event.preventDefault();
              const source = dragId.current;
              if (source !== item.id) move(source, item.id);
              stopDrag();
            }}
          >
            {editing && (
              <div className="module-controls">
                <span
                  className="module-drag"
                  draggable
                  aria-hidden="true"
                  title="Arrastrar módulo"
                  onDragStart={event => {
                    dragId.current = item.id;
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", item.id);
                  }}
                  onDragEnd={stopDrag}
                >⠿</span>
                <strong>{label(item.id)}</strong>
                <button type="button" aria-label={`Mover ${label(item.id)} antes`} disabled={index === 0} onClick={() => move(item.id, visible[index - 1].id)}>↑</button>
                <button type="button" aria-label={`Mover ${label(item.id)} después`} disabled={index === visible.length - 1} onClick={() => move(item.id, visible[index + 1].id)}>↓</button>
                <select aria-label={`Ancho de ${label(item.id)}`} value={item.width} onChange={event => update(resizeDashboardModule(layout, item.id, event.target.value), label(item.id) + " redimensionado.")}>
                  <option value="third">1/3</option>
                  <option value="half">1/2</option>
                  <option value="full">Completo</option>
                </select>
              </div>
            )}
            <div className="module-content">{modules[item.id]}</div>
          </section>
        ))}
      </div>
    </>
  );
}
