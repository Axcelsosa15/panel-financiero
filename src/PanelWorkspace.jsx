import {useMaster} from "./master/Master.jsx";
import {presentationStorage} from "./master/presentationStorage.js";
import {hasNavigationDrafts} from "./draftGuard.js";
import {useReacomodo} from "./movimientoCajas.js";
import { Children, useId, useRef, useState } from "react";
import {
  loadPanelLayout, savePanelLayout, normalizePanelLayout, patchPanelLayout,
  movePanelLayout, setPanelHidden, GRID_COLUMNS, MAX_MIN_HEIGHT,
} from "./panelLayout.js";

/** Declarative panel descriptor: stable identity and existing JSX, no financial side effects. */
export function WorkspacePanel({ children }) { return children; }

const steps = Array.from({ length: 31 }, (_, index) => index * 40);
const widthText = span => `${span}/12 · ${Math.round(span / GRID_COLUMNS * 100)}%`;

export default function PanelWorkspace(props) {
  const {powerhouse}=useMaster();
  const scope=powerhouse?"patrimonial":"actual";
  return <ScopedPanelWorkspace key={scope} {...props} scope={scope} />;
}
function ScopedPanelWorkspace({ page, title = "Distribución de paneles", legacyKey, toolbarExtra, defaultOrder, children, scope }) {
  const powerhouse=scope==="patrimonial";
  const store=presentationStorage(scope);
  const custom=(()=>{try{return !!store.getItem("panel-financiero-panel-layout-v2:"+page)||!!(legacyKey&&store.getItem(legacyKey))}catch{return true}})();
  const descriptors = Children.toArray(children).filter(child => child?.props?.id && child.type === WorkspacePanel);
  if(powerhouse&&Array.isArray(defaultOrder)){const rank=new Map(defaultOrder.map((id,i)=>[id,i]));descriptors.sort((a,b)=>(rank.get(a.props.id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.props.id)??Number.MAX_SAFE_INTEGER));}
  const specs = descriptors.map(({ props }) => ({ id: props.id, span: props.span, start: props.start, minSpan: props.minSpan ?? 4 }));
  const byId = new Map(descriptors.map(child => [child.props.id, child.props]));
  const [layout, setLayout] = useState(() => loadPanelLayout(page, specs, store, legacyKey));
  const [previousLayout,setPreviousLayout] = useState(null);
  const [editing, setEditing] = useState(false);
  const [target, setTarget] = useState(null);
  const [announcement, setAnnouncement] = useState("");
  const grid = useRef(null);
  const drag = useRef(null);
  const resize = useRef(null);
  const workspace = useRef(null);
  const {reacomodar,alTocar} = useReacomodo(workspace);
  const controlsId = useId();
  const current = normalizePanelLayout(specs, layout);
  const enabled = current.filter(item => byId.get(item.id)?.enabled !== false);
  // Quitar un panel solo lo esconde de esta pestaña: su contenido y sus datos siguen ahí.
  const visible = enabled.filter(item => !item.hidden);
  const quitados = enabled.filter(item => item.hidden);
  const visibleIndex = new Map(visible.map((item, i) => [item.id, i]));

  function update(transform, message) {
    // Al estirar con el dedo el panel sigue al dedo; lo demás se desliza a su lugar.
    const gesture = resize.current;
    if (!gesture) {
      reacomodar();
      setPreviousLayout(current);
    } else if (!gesture.changed) {
      // A drag generates many pointermove updates. The complete gesture is
      // one undoable action, not just the latest rendered intermediate size.
      gesture.changed = true;
      setPreviousLayout(gesture.before);
    }
    setLayout(previous => savePanelLayout(page, specs, transform(normalizePanelLayout(specs, previous)), store));
    if (message) setAnnouncement(message);
  }
  const patch = (id, changes, message) => update(previous => patchPanelLayout(specs, previous, id, changes), message);
  const move = (id, to) => update(previous => movePanelLayout(specs, previous, id, to), `${byId.get(id)?.label} reordenado.`);
  // Any presentation operation that hides a currently visible editor must
  // respect its drafts; undoing a recent Add is another such operation.
  const confirmHiding = () => !hasNavigationDrafts() ||
    window.confirm("Hay cambios sin guardar. Quitar un panel puede cerrar el editor. ¿Continuar?");
  const hide = (id, hidden) => {
    if (hidden && !confirmHiding()) return;
    update(previous => setPanelHidden(specs, previous, id, hidden), `${byId.get(id)?.label} ${hidden ? "quitado de la vista" : "agregado"}.`);
  };
  function undoLayout() {
    if (!previousLayout) return;
    if (previousLayout.some(row => row.hidden && visibleIndex.has(row.id)) && !confirmHiding()) return;
    update(() => previousLayout, "Último cambio revertido.");
    setPreviousLayout(null);
  }
  const stopDrag = () => { drag.current = null; setTarget(null); };

  function dragIntoGap(event) {
    if (!editing || !drag.current || !grid.current) return;
    event.preventDefault();
    const id = drag.current;
    const bounds = grid.current.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(grid.current).columnGap) || 0;
    const step = (bounds.width + gap) / GRID_COLUMNS;
    const column = Math.max(1, Math.min(GRID_COLUMNS, 1 + Math.floor((event.clientX - bounds.left) / step)));
    const items = [...grid.current.querySelectorAll(":scope > .pw-panel")].filter(node => node.dataset.panel !== id);
    const nearest = items.find(node => event.clientY < node.getBoundingClientRect().bottom)?.dataset.panel;
    update(previous => {
      const reordered = nearest ? movePanelLayout(specs, previous, id, nearest)
        : items.length ? movePanelLayout(specs, previous, id, items.at(-1).dataset.panel) : previous;
      return patchPanelLayout(specs, reordered, id, { start: column });
    }, `${byId.get(id)?.label} desplazado.`);
    stopDrag();
  }

  function beginResize(event, item) {
    if (event.button !== 0 || !grid.current) return;
    event.preventDefault();
    const panel = event.currentTarget.closest(".pw-panel");
    const gridBounds = grid.current.getBoundingClientRect();
    const gap = parseFloat(getComputedStyle(grid.current).columnGap) || 0;
    event.currentTarget.setPointerCapture(event.pointerId);
    resize.current = {
      id: item.id, x: event.clientX, y: event.clientY, span: item.span,
      height: panel.getBoundingClientRect().height, minHeight: item.minHeight,
      step: (gridBounds.width + gap) / GRID_COLUMNS,
      before: current, changed: false,
    };
  }

  function handleResize(event, item) {
    const active = resize.current;
    if (!active || active.id !== item.id) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    const span = active.span + Math.round(dx / active.step);
    const minHeight = Math.abs(dy) < 20 ? active.minHeight : Math.round((active.height + dy) / 40) * 40;
    const changes = { span, minHeight };
    const normalized = patchPanelLayout(specs, current, item.id, changes).find(row => row.id === item.id);
    if (!normalized || (normalized.span === item.span && normalized.start === item.start && normalized.minHeight === item.minHeight)) return;
    patch(item.id, changes);
  }

  return (
    <section ref={workspace} onClickCapture={alTocar} className="pw-workspace" data-page-layout={page} data-layout-editing={editing?"true":undefined} aria-label={title}>
      <div className="pw-toolbar">
        {toolbarExtra?<div className="ph-panorama-tools"><div className="pw-label">{title}</div>{toolbarExtra}</div>:<div className="pw-label">{title}</div>}
        <div className="pw-actions">
          {visible.length>1 && <select className="edit is-nav pw-jump" value="" aria-label="Ir a panel" onChange={event=>{
            const panel = Array.from(grid.current.children).find(node=>node.dataset.panel===event.target.value);
            panel?.focus({preventScroll:true});
            panel?.scrollIntoView({block:"start",behavior:"instant"});
          }}>
            <option value="">Ir a panel…</option>
            {visible.map(({id})=><option key={id} value={id}>{byId.get(id).label}</option>)}
          </select>}
          <button type="button" className="workspace-button pw-edit-toggle" aria-expanded={editing} aria-controls={controlsId} onClick={() => { setEditing(value => !value); stopDrag(); }}>
            <span aria-hidden="true" className="pw-edit-toggle-size">{quitados.length ? `Personalizar layout · ${quitados.length} quitado${quitados.length === 1 ? "" : "s"}` : "Personalizar layout"}</span>
            <span>{editing ? "Listo" : quitados.length ? `Personalizar layout · ${quitados.length} quitado${quitados.length === 1 ? "" : "s"}` : "Personalizar layout"}</span>
          </button>
        </div>
      </div>
      {editing && <div className="pw-toolbar pw-editor-toolbar">
        <div className="pw-actions" role="group" aria-label="Acciones de distribución">
          <button type="button" className="ghost" onClick={()=>update(rows=>rows.map(row=>({...row,start:0,span:12,minHeight:0})),"Una columna.")}>Una columna</button>
          <button type="button" className="ghost" onClick={()=>update(rows=>rows.map(row=>({...row,start:0,span:Math.max(6,byId.get(row.id).minSpan||4),minHeight:0})),"Dos columnas donde haya espacio.")}>Dos columnas</button>
          <button type="button" className="ghost" disabled={!previousLayout} onClick={undoLayout}>Deshacer diseño</button>
          <button type="button" className="ghost" onClick={() => update(() => normalizePanelLayout(specs, null), "Distribución restaurada.")}>Restaurar layout</button>
        </div>
      </div>}
      {editing && <p className="pw-instructions">Arrastra los paneles o usa las flechas. Ajusta ancho, columna de inicio y alto mínimo. El contenido nunca se recorta; en móvil se apila. Cambios en este navegador.</p>}
      {editing && quitados.length > 0 && <div className="pw-add" role="group" aria-label="Agregar panel">
        <span className="pw-label">Agregar panel</span>
        {quitados.map(item => <button key={item.id} type="button" className="ghost pw-add-btn" aria-label={`Agregar ${byId.get(item.id).label}`} onClick={() => hide(item.id, false)}>+ {byId.get(item.id).label}</button>)}
      </div>}
      {!editing && visible.length === 0 && quitados.length > 0 && <p className="pw-instructions">Quitaste todos los paneles de esta pestaña. Toca «Personalizar layout» para agregarlos otra vez.</p>}
      <div className="workspace-feedback" role="status" aria-live="polite">{announcement}</div>
      <div ref={grid} id={controlsId} className={`pw-grid${editing ? " is-editing-layout" : ""}${powerhouse&&page==="panorama"&&!custom&&!editing?" ph-default-panorama":""}`}
        onDragOver={event => { if (editing && drag.current) event.preventDefault(); }}
        onDrop={dragIntoGap}>
        {visible.map(item => {
          const descriptor = byId.get(item.id);
          const index = visibleIndex.get(item.id);
          const minSpan = descriptor.minSpan ?? 4;
          const heightOptions = steps.includes(item.minHeight) ? steps : [...steps, item.minHeight].sort((a,b)=>a-b);
          return (
            <section tabIndex={-1} className={`pw-panel${editing ? " is-configuring" : ""}${item.minHeight ? " has-min-height" : ""}${target === item.id ? " is-drop-target" : ""}`}
              aria-label={descriptor.label} key={item.id} data-panel={item.id} data-mueve={item.id} data-span={item.span} data-start={item.start} data-min-height={item.minHeight}
              style={{
                "--pw-span": item.span, "--pw-start": item.start || "auto",
                "--pw-medium-span": Math.max(6,item.span), "--pw-min-height": `${item.minHeight}px`,
              }}
              onDragOver={event => {
                if (!editing || !drag.current || drag.current === item.id) return;
                event.preventDefault(); event.stopPropagation(); setTarget(item.id);
              }}
              onDragLeave={event => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setTarget(previous => previous === item.id ? null : previous);
              }}
              onDrop={event => {
                if (!editing || !drag.current) return;
                event.preventDefault(); event.stopPropagation();
                if (drag.current !== item.id) move(drag.current, item.id);
                stopDrag();
              }}>
              {editing && <div className="pw-controls">
                <div className="pw-control-top">
                  <span className="pw-drag" draggable aria-hidden="true" title="Arrastrar panel"
                    onDragStart={event => { drag.current = item.id; event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain",item.id); }}
                    onDragEnd={stopDrag}>⠿</span>
                  <strong>{descriptor.label}</strong>
                  <button type="button" className="ghost" aria-label={`Mover ${descriptor.label} antes`} disabled={index <= 0} onClick={() => move(item.id,visible[index-1].id)}>↑</button>
                  <button type="button" className="ghost" aria-label={`Mover ${descriptor.label} después`} disabled={index >= visible.length-1} onClick={() => move(item.id,visible[index+1].id)}>↓</button>
                </div>
                <div className="pw-control-fields">
                  <label>Ancho<select aria-label={`Ancho de ${descriptor.label}`} value={item.span} onChange={event=>patch(item.id,{span:Number(event.target.value)})}>
                    {Array.from({length: GRID_COLUMNS-minSpan+1},(_,i)=>i+minSpan).map(span=><option key={span} value={span}>{widthText(span)}</option>)}
                  </select></label>
                  <label>Inicio<select aria-label={`Columna inicial de ${descriptor.label}`} value={item.start} onChange={event=>patch(item.id,{start:Number(event.target.value)})}>
                    <option value={0}>Auto</option>
                    {Array.from({length: GRID_COLUMNS-item.span+1},(_,i)=>i+1).map(col=><option key={col} value={col}>Columna {col}</option>)}
                  </select></label>
                  <label>Alto mín.<select aria-label={`Alto mínimo de ${descriptor.label}`} value={item.minHeight} onChange={event=>patch(item.id,{minHeight:Number(event.target.value)})}>
                    {heightOptions.map(value=><option key={value} value={value}>{value ? `${value} px` : "Auto"}</option>)}
                  </select></label>
                  <button type="button" className="ghost pw-hide" aria-label={`Quitar ${descriptor.label} de la vista`} title="Solo lo esconde de esta pestaña; lo vuelves a poner en «Agregar panel»." onClick={() => hide(item.id, true)}>Quitar</button>
                </div>
              </div>}
              <div className="pw-content">{descriptor.children}</div>
              {editing && <button className="pw-resize" type="button" aria-label={`Redimensionar ${descriptor.label}`} title="Arrastra para cambiar ancho y alto mínimo. Flechas para ajustar."
                onPointerDown={event=>beginResize(event,item)}
                onPointerMove={event=>handleResize(event,item)}
                onPointerUp={()=>{resize.current=null;}}
                onPointerCancel={()=>{resize.current=null;}}
                onLostPointerCapture={()=>{resize.current=null;}}
                onKeyDown={event=>{
                  if (!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.key)) return;
                  event.preventDefault();
                  if (event.key === "ArrowLeft" || event.key === "ArrowRight") patch(item.id,{span:item.span+(event.key==="ArrowRight"?1:-1)});
                  else patch(item.id,{minHeight:Math.max(0,Math.min(MAX_MIN_HEIGHT,item.minHeight+(event.key==="ArrowDown"?40:-40)))});
                }}>◢</button>}
            </section>
          );
        })}
      </div>
    </section>
  );
}
