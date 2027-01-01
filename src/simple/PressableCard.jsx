import { useId, useLayoutEffect, useRef, useState } from "react";
import "./pressable-card.css";
import { DetailHistoryContext, detailHistory, detailHouseholdScope, markDetailReturnFocus } from "./detailHistory.js";
import { toSimpleHref } from "./links.js";
import { CLASSIC_ATTR } from "./frameLinks.js";

/** The simple frame rewrites the same canonical source link after render.
 * Retain its exact classic anchor only when the visible mapping agrees. */
function sourceIdentity(link){
  const href=link?.getAttribute("href");
  const original=link?.getAttribute(CLASSIC_ATTR);
  return original&&toSimpleHref(original)===href?original:href;
}

/** A native scrollIntoView only knows the viewport, not sticky navigation.
 * Restore keyboard disclosure focus inside the actual reading window. */
function revealDisclosureFocus(node) {
  if (!node) return;
  const rect = node.getBoundingClientRect();
  let top = Math.max(0, ...Array.from(document.querySelectorAll(".s-top,.shell-top"), el => el.getBoundingClientRect().bottom));
  for (const nav of document.querySelectorAll(".nav-toggle")) {
    const box = nav.getBoundingClientRect();
    if (box.height && box.top <= top + 4 && box.bottom > top) top = box.bottom;
  }
  let bottom = window.innerHeight;
  for (const dock of document.querySelectorAll(".s-flows-bottom,.im-mobile-dock")) {
    const box = dock.getBoundingClientRect();
    if (box.height && box.top > top) bottom = Math.min(bottom, box.top);
  }
  const inset = 6;
  if (rect.top >= top + inset && rect.bottom <= bottom - inset) return;
  const target = top + Math.max(inset, (bottom - top - rect.height) / 2);
  window.scrollBy({ top: rect.top - target, behavior: "instant" });
}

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

/** A restrained, inherited-color affordance; its state belongs to the native
 * button, so the icon itself is never a separate keyboard or screen-reader target. */
export function DetailChevron() {
  return <svg className="pf-detail-chevron" viewBox="0 0 24 24" width="20" height="20" fill="none" aria-hidden="true" focusable="false">
    <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

/** The visible control is the single keyboard target. Background clicks use
 * the same React transition, never forward synthetic clicks through siblings. */
export function ExpandableCard(props) {
  // A whole-household replacement can preserve this route and even reuse
  // numeric IDs. A new generation gets a new, initially collapsed body.
  const scope=props.historyKey?detailHouseholdScope():null;
  return <ExpandableCardBody key={scope??"initial"} {...props} historyScope={scope}/>;
}
function ExpandableCardBody({ summary, details, label, defaultOpen = false, historyKey = null, historyScope, ...props }) {
  const [memory] = useState(()=>historyKey&&historyScope?detailHistory(historyKey,historyScope):null);
  const [open, setOpen] = useState(()=>memory?.initial.open ?? defaultOpen);
  // A restored reading position is already present: do not replay its motion.
  // Closing content becomes inert immediately, before its visual departure.
  const [present, setPresent] = useState(open);
  const detailId = useId();
  const reveal = useRef(null), body = useRef(null), control = useRef(null);
  const animation = useRef(null), desired = useRef(open);
  const previous = useRef(open);
  const restoreFocus = useRef(memory?.initial.focusHref ?? null);
  const closingFocus = useRef(null);
  const focusedSource = useRef(null);
  const toggle = () => {
    const next = !desired.current;
    if (next) closingFocus.current = null;
    desired.current = next;
    memory?.opened(next);
    if (!next && reveal.current?.contains(document.activeElement)) control.current?.focus({ preventScroll: true });
    if (next) setPresent(true);
    if (!next && (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !reveal.current?.animate)) setPresent(false);
    setOpen(next);
  };
  useLayoutEffect(() => {
    const el = reveal.current, inner = body.current;
    if (!el) return undefined;
    el.inert = !open;
    if (!present) {
      animation.current?.cancel();
      animation.current = null;
      el.style.overflow = "";
      previous.current = false;
      if (closingFocus.current !== null && document.activeElement === control.current && Math.abs(window.scrollY - closingFocus.current) <= 2) revealDisclosureFocus(control.current);
      closingFocus.current = null;
      return undefined;
    }
    const quiet = window.matchMedia("(prefers-reduced-motion: reduce)");
    const wasOpen = previous.current;
    previous.current = open;
    const active = animation.current;
    const from = active ? el.getBoundingClientRect().height : open && !wasOpen ? 0 : el.getBoundingClientRect().height;
    active?.cancel();
    animation.current = null;
    el.style.overflow = "";
    // Do not animate pre-open cards, hidden layout-editing surfaces, or
    // reduced motion; finish from the currently visible height on reversal.
    if (quiet.matches || !el.animate || !inner || (!active && open && wasOpen) || !el.getClientRects().length) {
      if (!open) setPresent(false);
      return undefined;
    }
    const to = open ? inner.getBoundingClientRect().height : 0;
    if (Math.abs(to-from)<1) {
      if (!open) setPresent(false);
      return undefined;
    }
    el.style.overflow = "clip";
    const motion = el.animate([{height:`${from}px`},{height:`${to}px`}], {duration:170,easing:"cubic-bezier(.2,.8,.2,1)",fill:"both"});
    animation.current = motion;
    function finish() {
      if (animation.current !== motion || desired.current !== open) return;
      if (desired.current) {
        motion.cancel();
        animation.current = null;
        el.style.overflow = "";
      } else {
        // Keep height at zero until React removes the visual subtree.
        setPresent(false);
      }
    }
    const onPreference = event => { if (event.matches) finish(); };
    motion.onfinish = finish;
    quiet.addEventListener?.("change", onPreference);
    // Do not cancel an in-flight animation here: the next transition measures
    // its visible height before taking ownership. Unmount cancels it below.
    return () => { quiet.removeEventListener?.("change", onPreference); motion.onfinish = null; };
  }, [open,present]);
  useLayoutEffect(() => () => { animation.current?.cancel(); animation.current = null; }, []);
  // Another tab can delete a source while this disclosure remains mounted.
  // A stable source key prevents silently reusing its link for a different
  // record. If the focused link disappears, restore only the card's control,
  // and only if focus has not already moved to another real control.
  useLayoutEffect(()=>{
    const source=focusedSource.current;
    if(!memory||!open||!source||source.isConnected)return;
    focusedSource.current=null;
    if(document.activeElement===document.body&&control.current){
      control.current.focus({preventScroll:true});
      revealDisclosureFocus(control.current);
    }
  });
  function rememberSourceFocus(event){
    focusedSource.current=event.target.closest?.("a[href]")||null;
  }
  function forgetSourceFocus(event){
    const next=event.relatedTarget;
    if(next&&next!==document.body&&!reveal.current?.contains(next))focusedSource.current=null;
  }
  useLayoutEffect(() => {
    const href=restoreFocus.current;
    if(!href||!open)return;
    restoreFocus.current=null;
    const links=[...(reveal.current?.querySelectorAll("a[href]")||[])].filter(link=>sourceIdentity(link)===href);
    // The record might have gone away. Fall back to the disclosure, not a
    // different source. History already owns the reading scroll position.
    const exact=links.length===1&&!links[0].hasAttribute("data-detail-source-ambiguous");
    const target=exact?links[0]:control.current;
    markDetailReturnFocus(target,exact?null:revealDisclosureFocus);
    target?.focus({preventScroll:true});
    memory?.clearFocus();
  }, [memory,open]);
  function followDetailSource(event){
    if(!memory||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const link=event.target.closest("a[href]");
    const href=link?.getAttribute("href");
    if(href?.startsWith("#/")&&href!==window.location.hash)memory.follow(sourceIdentity(link),link.closest("details.pf-detail-sources")?.open===true);
  }
  function closeFromDetail(event) {
    const ownsFocus = (memory && control.current?.contains(event.target)) || reveal.current?.contains(event.target);
    if (event.key !== "Escape" || !desired.current || !ownsFocus || event.target.closest?.("dialog,[role=dialog]")) return;
    event.preventDefault(); event.stopPropagation();
    toggle();
    control.current?.focus({ preventScroll:true });
    revealDisclosureFocus(control.current);
    closingFocus.current = window.scrollY;
  }
  return <PressableSurface {...props} action={toggle}>
    {summary}
    <button ref={control} type="button" className="pf-card-detail-toggle" onClick={toggle} onKeyDown={closeFromDetail} aria-expanded={open} aria-controls={detailId} aria-label={`${open ? "Ocultar detalle" : "Ver detalle"} de ${label}`}>
      <span className="pf-card-toggle-label" hidden aria-hidden="true"> de {label}</span><DetailChevron />
    </button>
    <div id={detailId} ref={reveal} className="pf-card-detail" hidden={!present} aria-hidden={!open?true:undefined} data-no-card-action="" onKeyDown={closeFromDetail} onClickCapture={memory?followDetailSource:undefined} onFocusCapture={memory?rememberSourceFocus:undefined} onBlurCapture={memory?forgetSourceFocus:undefined}>
      {present?<div ref={body} className="pf-card-detail-inner"><DetailHistoryContext.Provider value={memory}>{details}</DetailHistoryContext.Provider></div>:null}
    </div>
  </PressableSurface>;
}
