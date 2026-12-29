import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { moveTab, normalizedTabOrder, readTabOrder, tabOrderKey, tabProfileScope, writeTabOrder } from "./tabOrderPrefs.js";
import "./tab-order.css";

/** Read the current profile/section synchronously on render; do not briefly
 * display the previous profile's order. Listen to committed writes only. */
export function useTabOrder({ draftScope, section, tabs }) {
  const key = tabOrderKey(tabProfileScope(draftScope), section);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!key) return;
    const onStorage = (event) => {
      if (event.key === key || event.key === null) refresh(n => n + 1);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [key]);
  const defaults = tabs.map(tab => tab.id);
  const saved = readTabOrder(key);
  const order = normalizedTabOrder(defaults, saved);
  const byId = new Map(tabs.map(tab => [tab.id, tab]));
  const orderedTabs = order.map(id => byId.get(id)).filter(Boolean);
  return { key, defaults, order, orderedTabs, revision, persist(next, initial) {
    if (!key) return "No se pudo identificar el perfil actual. El orden no se guardó.";
    // Another window changed the same section while the editor was open.
    // Don't overwrite it silently; cancel and reopen to review the latest.
    if (JSON.stringify(readTabOrder(key)) !== initial) return "El orden cambió en otra ventana. Cancela y abre el editor de nuevo.";
    if (!writeTabOrder(key, next)) return "No se pudo guardar el orden en este dispositivo. Inténtalo otra vez.";
    refresh(n => n + 1);
    return null;
  } };
}

/** Horizontally reveal the active tab without moving the reading area. */
export function useActiveTabVisibility(ref, activeId, signature) {
  useLayoutEffect(() => {
    const tabs = ref.current;
    const item = tabs?.querySelector('[aria-current="page"]');
    if (!tabs || !item) return;
    function ensure() {
      if (!tabs || !item || tabs.scrollWidth <= tabs.clientWidth) return;
      const bar = tabs.getBoundingClientRect(), r = item.getBoundingClientRect();
      const padding = 12;
      let delta = 0;
      if (r.left < bar.left + padding) delta = r.left - bar.left - padding;
      else if (r.right > bar.right - padding) delta = r.right - bar.right + padding;
      if (delta) tabs.scrollTo({ left: tabs.scrollLeft + delta, behavior: "instant" });
    }
    ensure();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(ensure) : null;
    observer?.observe(tabs); observer?.observe(item);
    window.addEventListener("resize", ensure);
    return () => { observer?.disconnect(); window.removeEventListener("resize", ensure); };
  }, [ref, activeId, signature]);
}

/** Edit mode does not replace semantic navigation links or alter selection.
 * The draft is discarded when profile, section or tab inventory changes. */
export function TabOrderEditor({ preference, activeId, label }) {
  const editorKey = JSON.stringify([preference.key, preference.defaults]);
  return <OrderEditor key={editorKey} preference={preference} activeId={activeId} label={label} />;
}

function OrderEditor({ preference, activeId, label }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dragging, setDragging] = useState(null);
  const initial = useRef(null);
  const editTrigger = useRef(null);
  const listRef = useRef(null);
  const drag = useRef(null);
  const labels = new Map(preference.orderedTabs.map(tab => [tab.id, tab.label]));
  const open = draft !== null;
  const currentOrder = draft?.order || preference.order;

  const begin = () => {
    initial.current = JSON.stringify(readTabOrder(preference.key));
    setDraft({ order: preference.order, reset: false });
    setError(""); setMessage("");
  };
  function close() {
    setDraft(null); setError(""); setMessage(""); setDragging(null); drag.current = null;
    editTrigger.current?.focus();
  }
  function applyMove(id, to) {
    const next = moveTab(currentOrder, id, to);
    if (next === currentOrder) return;
    setDraft({ order: next, reset: false });
    setMessage(`${labels.get(id)}: posición ${to + 1} de ${next.length}`);
    setError("");
  }
  function startDrag(event, id) {
    if (!open || event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id, pointer: event.pointerId };
    setDragging({ id, target: id });
  }
  function targetAt(y) {
    const rows = [...(listRef.current?.querySelectorAll("[data-order-tab]") || [])];
    if (!rows.length) return null;
    return rows.find(row => row.getBoundingClientRect().bottom > y)?.dataset.orderTab || rows.at(-1).dataset.orderTab;
  }
  function moveDrag(event) {
    if (!drag.current || event.pointerId !== drag.current.pointer) return;
    setDragging({ id: drag.current.id, target: targetAt(event.clientY) });
  }
  function endDrag(event, cancelled = false) {
    if (!drag.current || event.pointerId !== drag.current.pointer) return;
    const id = drag.current.id;
    if (!cancelled) {
      const to = currentOrder.indexOf(targetAt(event.clientY));
      applyMove(id, to);
    }
    drag.current = null;
    setDragging(null);
  }
  function save() {
    if (!draft) return;
    const failure = preference.persist(draft.reset ? null : draft.order, initial.current);
    if (failure) { setError(failure); return; }
    close();
  }
  return <div className="pf-tab-order">
    <button ref={editTrigger} type="button" className="pf-tab-order-trigger" aria-expanded={open} onClick={open ? close : begin} disabled={!preference.key}>
      {open ? "Cerrar editor" : "Editar orden"}
    </button>
    {open ? <section className="pf-tab-order-panel" aria-label={`Editar orden de ${label}`} onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}>
      <p className="pf-tab-order-hint">Arrastra por el asa o usa las flechas. Solo cambia el orden; la pestaña activa no cambia.</p>
      <ol ref={listRef} className="pf-tab-order-list">
        {currentOrder.map((id, index) => <li key={id} data-order-tab={id} data-drag-target={dragging?.target === id ? "" : undefined} data-dragging={dragging?.id === id ? "" : undefined}>
          <span className="pf-tab-order-handle" aria-hidden="true" onPointerDown={event => startDrag(event, id)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={event => endDrag(event, true)} onLostPointerCapture={event => endDrag(event, true)}>⠿</span>
          <span className="pf-tab-order-name">{labels.get(id)}{id === activeId ? <small>Actual</small> : null}</span>
          <button type="button" onClick={() => applyMove(id, index - 1)} disabled={index === 0} aria-label={`Subir ${labels.get(id)}`}>↑</button>
          <button type="button" onClick={() => applyMove(id, index + 1)} disabled={index === currentOrder.length - 1} aria-label={`Bajar ${labels.get(id)}`}>↓</button>
        </li>)}
      </ol>
      <p className="pf-tab-order-live" role="status">{message}</p>
      {error ? <p role="alert" className="pf-tab-order-error">{error}</p> : null}
      <div className="pf-tab-order-actions">
        <button type="button" onClick={() => { setDraft({ order: preference.defaults, reset: true }); setMessage("Orden original preparado"); setError(""); }}>Restablecer orden</button>
        <button type="button" onClick={close}>Cancelar</button>
        <button type="button" className="pf-tab-order-save" onClick={save}>Listo</button>
      </div>
    </section> : null}
  </div>;
}
