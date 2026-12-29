import { useId, useRef, useState } from "react";
import "./pressable-card.css";

const INTERACTIVE = "a[href],button,input,select,textarea,label,summary,dialog,[role=dialog],[contenteditable=true],[role=button],[role=link],[role=slider],[role=checkbox],[role=switch],[data-no-card-action]";

/** Explicit opt-in only: the card's secondary action is always also exposed by
 * a native link/button. Never treat the section as a button with nested controls.
 * Ignore selection, drag/scroll, long press (widget arrangement), and portals. */
export function PressableSurface({ as: Tag = "section", action, className = "", children, ...props }) {
  const gesture = useRef(null);
  function isBackground(event) {
    const root = event.currentTarget;
    return !root.closest("[data-layout-editing=true]") && root.contains(event.target) && event.target.closest?.(".pf-pressable-card") === root && (!event.target.closest?.(INTERACTIVE) || (!action && event.target.closest?.(INTERACTIVE)===root && root.matches("a[href],button")));
  }
  function clear(event) {
    delete event.currentTarget.dataset.cardPressed;
  }
  function onPointerDown(event) {
    if (!isBackground(event) || event.button !== 0 || !event.isPrimary) { gesture.current = null; return; }
    gesture.current = { x: event.clientX, y: event.clientY, time: event.timeStamp, moved: false };
    event.currentTarget.dataset.cardPressed = "";
  }
  function onPointerMove(event) {
    const root = event.currentTarget;
    const start = gesture.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
      start.moved = true; clear(event);
    }
    if (event.pointerType !== "mouse" || root.closest("[data-layout-editing=true]")) return;
    const rect = root.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const distances = [Math.abs(x), Math.abs(rect.width - x), Math.abs(y), Math.abs(rect.height - y)];
    const edge = distances.indexOf(Math.min(...distances));
    root.style.setProperty("--card-glow-x", `${edge === 0 ? 0 : edge === 1 ? rect.width : x}px`);
    root.style.setProperty("--card-glow-y", `${edge === 2 ? 0 : edge === 3 ? rect.height : y}px`);
    root.dataset.cardHover = "";
  }
  function onPointerLeave(event) {
    clear(event);
    delete event.currentTarget.dataset.cardHover;
  }
  function onPointerCancel(event) {
    if (gesture.current) gesture.current.moved = true;
    clear(event);
  }
  function onClick(event) {
    const start = gesture.current;
    gesture.current = null;
    clear(event);
    if (!action || !isBackground(event) || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (start && (start.moved || event.timeStamp - start.time > 500)) return;
    if (window.getSelection()?.toString()) return;
    action();
  }
  return <Tag {...props} className={`${className} pf-pressable-card`}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={clear}
    onPointerLeave={onPointerLeave} onPointerCancel={onPointerCancel} onClick={onClick}>{children}</Tag>;
}

/** The visible control is the single keyboard target. Background clicks use
 * the same React transition, never forward synthetic clicks through siblings. */
export function ExpandableCard({ summary, details, label, defaultOpen = false, ...props }) {
  const [open, setOpen] = useState(defaultOpen);
  const detailId = useId();
  const toggle = () => setOpen(value => !value);
  return <PressableSurface {...props} action={toggle}>
    {summary}
    <button type="button" className="pf-card-detail-toggle" onClick={toggle} aria-expanded={open} aria-controls={detailId}><span className="pf-card-toggle-text">{open ? "Ocultar detalle" : "Ver detalle"}</span><span className="pf-card-toggle-label"> de {label}</span><span aria-hidden="true">{open ? "⌃" : "⌄"}</span></button>
    <div id={detailId} className="pf-card-detail" hidden={!open} data-no-card-action="">{open ? details : null}</div>
  </PressableSurface>;
}
