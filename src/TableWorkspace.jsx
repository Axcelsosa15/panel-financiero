import {useMaster} from "./master/Master.jsx";
import {presentationStorage} from "./master/presentationStorage.js";
import { Children, cloneElement, useId, useRef, useState } from "react";
import { loadTableLayout, saveTableLayout, normalizeTableLayout, moveTableColumn, updateTableColumn, MIN_COLUMN_WIDTH, MAX_COLUMN_WIDTH } from "./tableLayout.js";

/** Tables retain their existing cell components and save handlers. data-col binds cells to the visual column ID. */
export default function TableWorkspace(props) {
  const {powerhouse}=useMaster();
  const scope=powerhouse?"patrimonial":"actual";
  return <ScopedTableWorkspace key={scope} {...props} scope={scope}/>;
}
function ScopedTableWorkspace({ id, title, columns, children, toolbar, scope }) {
  const store=presentationStorage(scope);
  const [layout, setLayout] = useState(() => loadTableLayout(id, columns, store));
  const [editing, setEditing] = useState(false);
  const panelId = useId();
  const drag = useRef(null);
  const resize = useRef(null);
  const byId = new Map(columns.map(column => [column.id, column]));
  const visible = layout.filter(item => item.visible);
  const update = next => setLayout(saveTableLayout(id, columns, next, store));
  const patch = (columnId, changes) => setLayout(previous => saveTableLayout(id, columns, updateTableColumn(columns, previous, columnId, changes), store));
  const move = (source, target) => setLayout(previous => saveTableLayout(id, columns, moveTableColumn(columns, previous, source, target), store));
  const moveable = layout.filter(item => !byId.get(item.id).pin);
  const tableWidth = visible.reduce((sum, item) => sum + item.width, 0);

  return (
    <section className="tw-workspace" aria-label={title} data-table-id={id}>
      <div className="tw-toolbar">
        <div className="tw-toolbar-fields">{toolbar}</div>
        <button className="ghost tw-configure" type="button" aria-expanded={editing} aria-controls={panelId} onClick={() => setEditing(value => !value)}>
          <span aria-hidden="true">▥</span> {editing ? "Cerrar columnas" : "Columnas"} <span className="tw-count">{visible.length}/{columns.length}</span>
        </button>
      </div>
      {editing && (
        <div className="tw-config" id={panelId}>
          <div className="tw-config-head">
            <div><strong>Personalizar columnas</strong><p className="muted">Arrastra o usa las flechas. El ancho se aplica a la vista de tabla; en tarjetas se conserva el orden y la visibilidad.</p></div>
            <button type="button" className="ghost" onClick={() => update(normalizeTableLayout(columns, null))}>Restaurar columnas</button>
          </div>
          <div className="tw-config-list">
            {layout.map(item => {
              const column = byId.get(item.id);
              const index = moveable.findIndex(c => c.id === item.id);
              return (
                <div key={item.id} className="tw-config-row" data-config-col={item.id}
                  onDragOver={event => { if (!column.pin && drag.current) event.preventDefault(); }}
                  onDrop={event => { event.preventDefault(); if (drag.current) move(drag.current, item.id); drag.current = null; }}>
                  <span className={column.pin ? "tw-grip is-pinned" : "tw-grip"} aria-hidden="true" title={column.pin ? "Columna fija" : "Arrastrar"}
                    draggable={!column.pin} onDragStart={event => { drag.current = item.id; event.dataTransfer.setData("text/plain", item.id); event.dataTransfer.effectAllowed = "move"; }}
                    onDragEnd={() => { drag.current = null; }}>⠿</span>
                  <label className="tw-visibility">
                    <input type="checkbox" checked={item.visible} disabled={column.required} aria-label={`Mostrar ${column.label}`} onChange={event => patch(item.id, { visible: event.target.checked })} />
                    <span>{column.label}{column.pin ? <small> · fija</small> : null}</span>
                  </label>
                  <div className="tw-width-field">
                    <input type="range" min={MIN_COLUMN_WIDTH} max={MAX_COLUMN_WIDTH} step="1" aria-label={`Ancho de ${column.label}`} value={item.width} onChange={event => patch(item.id, { width: Number(event.target.value) })} />
                    <output>{item.width} px</output>
                  </div>
                  <div className="tw-order">
                    <button type="button" className="ghost" aria-label={`Mover ${column.label} antes`} disabled={index <= 0} onClick={() => move(item.id, moveable[index - 1]?.id)}>↑</button>
                    <button type="button" className="ghost" aria-label={`Mover ${column.label} después`} disabled={index < 0 || index >= moveable.length - 1} onClick={() => move(item.id, moveable[index + 1]?.id)}>↓</button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="tw-config-footer"><button type="button" onClick={() => setEditing(false)}>Listo</button></div>
        </div>
      )}
      <div className="table-wrap tw-scroll" tabIndex={0} role="region" aria-label={`Tabla desplazable: ${title}`}>
        <table className="tw-table" style={{ "--tw-width": `${tableWidth}px` }} role="table" aria-label={title}>
          <colgroup>{visible.map(item => <col key={item.id} style={{ width: item.width }} />)}</colgroup>
          <thead><tr role="row">
            {visible.map(item => {
              const column = byId.get(item.id);
              return (
                <th scope="col" key={item.id} data-col={item.id} role="columnheader">
                  <span className="tw-heading">{column.label}</span>
                  <span className="tw-resize" role="separator" tabIndex={0} aria-label={`Redimensionar ${column.label}`} aria-orientation="vertical" aria-valuemin={MIN_COLUMN_WIDTH} aria-valuemax={MAX_COLUMN_WIDTH} aria-valuenow={item.width}
                    onKeyDown={event => {
                      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                      event.preventDefault();
                      patch(item.id, { width: event.key === "Home" ? MIN_COLUMN_WIDTH : event.key === "End" ? MAX_COLUMN_WIDTH : item.width + (event.key === "ArrowLeft" ? -10 : 10) });
                    }}
                    onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); resize.current = { id: item.id, start: event.clientX, width: item.width }; }}
                    onPointerMove={event => { if (resize.current?.id === item.id) patch(item.id, { width: resize.current.width + event.clientX - resize.current.start }); }}
                    onPointerUp={() => { resize.current = null; }}
                    onPointerCancel={() => { resize.current = null; }}
                    onLostPointerCapture={() => { resize.current = null; }} />
                </th>
              );
            })}
          </tr></thead>
          <tbody>{Children.toArray(children).map(row => {
            const cells = Children.toArray(row.props.children);
            if (cells.length === 1 && cells[0].props.colSpan) {
              return cloneElement(row, { role: "row" }, cloneElement(cells[0], { colSpan: visible.length, role: "cell" }));
            }
            const cellMap = new Map(cells.map(cell => [cell.props["data-col"], cell]));
            return cloneElement(row, { role: "row" }, visible.map(item => {
              const cell = cellMap.get(item.id);
              const column = byId.get(item.id);
              const props = { key: item.id, role: "cell", "data-col": item.id, "data-pin": column.pin, "data-label": cell?.props["data-label"] ?? column.label };
              return cell ? cloneElement(cell, props) : <td {...props} />;
            }));
          })}</tbody>
        </table>
      </div>
    </section>
  );
}
