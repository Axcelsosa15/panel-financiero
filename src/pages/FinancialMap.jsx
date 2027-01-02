import {immersiveHref} from "../master/immersiveRoutes.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import {useDraftGuard} from "../draftGuard.js";
import {calendarDueContext,calendarMoveRequest} from "../calendarMove.js";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { api } from "../api";
import { leerMonto } from "../../server/fieldParsers.js";
import { money, fechaCorta, cuenta, hora12 } from "../format";
import { SECTIONS, sectionOptions } from "../ledgerSections";
import { buildCalendarEvents, buildAccountEdges, calendarRange, filterCalendarEvents, findPotentialOverlaps, groupByDate, periodSummary, projectAccounts, shiftDay, shiftMonth, validDate } from "../financialMap";
import "./financialMap.css";
import LiquidityTimeline from "./LiquidityTimeline";
import { recurringViewRows } from "../recurringViews.js";

const KINDS = { banco: "Banco", efectivo: "Efectivo", tarjeta: "Tarjeta de crédito", otro: "Otra cuenta" };
const EVENTS = { actual: "Realizado", booked: "Registrado futuro", planned: "Previsto", due: "Vencimiento", recurring: "Por confirmar", transfer: "Transferencia" };
const shortMonth = new Intl.DateTimeFormat("es-US", { month: "long", year: "numeric", timeZone: "UTC" });
const longDay = new Intl.DateTimeFormat("es-US", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const dateObj = (iso) => new Date(iso + "T00:00:00Z");
const signedMoney = (amount) => (amount > 0 ? "+" : amount < 0 ? "−" : "") + money(Math.abs(amount));
const balanceLabel = (amount) => amount == null ? "Saldo sin confirmar" : money(amount);
const amountLabel = (event) => event.amount == null ? "Monto pendiente" : event.kind === "transfer" ? money(event.amount) : signedMoney(event.section === "ingreso" ? event.amount : -event.amount);
const nameOf = (accounts, id) => accounts.find(a => String(a.id) === String(id))?.name || "Sin cuenta";
const cx = (value) => value < 0 ? "fm-negative" : value > 0 ? "fm-positive" : "";

const eventStyle=kind=>kind==="recurring"?"planned":kind;
function EventPill({ kind }) {
  return <span className={"fm-event-pill fm-kind-" + eventStyle(kind)}>{EVENTS[kind]}</span>;
}

function Calendar({ days, date, today, range, byDate, onDay, showFriday, dragging, dropTarget, onDropDay, onTarget, canDropDay, asList }) {
  const showRecurring=days.some(day=>(byDate.get(day)||[]).some(row=>row.kind==="recurring"));
  return <section aria-label="Días del calendario" className={asList ? "fm-cal-list" : "fm-cal-grid"}>
    <div className="fm-weekdays">{["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].map(day => <span key={day}>{day}</span>)}</div>
    <div className="fm-calendar">
      {days.map(iso => {
        const rows = byDate.get(iso) || [];
        const summary = periodSummary(rows, iso, iso);
        const outside = iso < range.from || iso > range.to;
        const friday = showFriday && dateObj(iso).getUTCDay() === 5;
        const kinds = [...new Set(rows.map(e => e.kind))];
        const recurringCount=rows.filter(e=>e.kind==="recurring").length;
        const aria = longDay.format(dateObj(iso)) + ", " + cuenta(rows.length, "evento", "eventos") + (recurringCount?", "+recurringCount+" por confirmar":"")+(friday ? ", viernes de referencia" : "");
        return <button className={`fm-day ${outside ? "fm-outside" : ""} ${iso === date ? "fm-selected" : ""} ${iso === today ? "fm-today" : ""} ${dragging&&dropTarget===iso?"fm-drop-target":""}`}
          type="button" role="button" key={iso} aria-label={aria} aria-pressed={iso === date} data-date={iso} onClick={() => onDay(iso)}
          onDragOver={event=>{if(canDropDay(iso)){event.preventDefault();event.dataTransfer.dropEffect="move";onTarget(iso);}}}
          onDrop={event=>{if(canDropDay(iso)){event.preventDefault();onDropDay(iso);}}}>
          <span className="fm-day-head"><strong>{Number(iso.slice(-2))}</strong>{rows.length > 0 && <span className="fm-day-count">{rows.length}</span>}</span>
          <span className="fm-day-dots" aria-hidden="true">{kinds.map(kind => <i key={kind} className={"fm-dot fm-kind-" + eventStyle(kind)} style={kind==="recurring"?{background:"transparent",border:"1px solid currentColor"}:undefined} />)}</span>
          <span className="fm-day-data">
            {summary.actualIncome !== 0 && <span className={cx(summary.actualIncome)}>{signedMoney(summary.actualIncome)}</span>}
            {summary.actualOut !== 0 && <span className={cx(-summary.actualOut)}>{signedMoney(-summary.actualOut)}</span>}
            {(summary.plannedIncome !== 0 || summary.plannedOut !== 0) && <span className="fm-kind-planned fm-day-line">P {money(summary.plannedIncome - summary.plannedOut)}</span>}
            {summary.due !== 0 && <span className="fm-kind-due fm-day-line">V {money(summary.due)}</span>}
            {summary.bookedIncome !== 0 || summary.bookedOut !== 0 ? <span className="fm-kind-booked fm-day-line">R {money(summary.bookedIncome - summary.bookedOut)}</span> : null}
          </span>
          {friday && <span className="fm-friday" title="Viernes de referencia; no crea un ingreso">Vie</span>}
        </button>;
      })}
    </div>
    <div className="fm-legend">{Object.entries(EVENTS).filter(([kind])=>kind!=="recurring"||showRecurring).map(([kind,label]) => <span key={kind}><i className={"fm-dot fm-kind-" + eventStyle(kind)} style={kind==="recurring"?{background:"transparent",border:"1px solid currentColor"}:undefined}/>{label}</span>)}{showFriday && <span><i className="fm-friday">Vie</i> Referencia de cobro</span>}<span className="fm-legend-letters">En cada día: P previsto · V vencimiento · R registrado futuro</span></div>
  </section>;
}

function PlanCreate({ date, account, state, save, onDone }) {
  const [form, setForm] = useState({ name: "", amount: "", date, time: "", section: "variable", category: "", account: account === "all" || account === "none" ? "" : account });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const savingRef=useRef(false);
  useDraftGuard(Boolean(form.name.trim()||form.amount.trim()||form.category||saving));
  const patch = field => event => setForm(prev => ({ ...prev, [field]: event.target.value, ...(field === "section" ? { category: "" } : {}) }));
  const section = SECTIONS.find(s => s.id === form.section) || SECTIONS.find(s => s.id === "variable");
  const categories = sectionOptions(state, section);
  async function submit(event) {
    event.preventDefault(); if (savingRef.current) return;
    setError("");
    const { value: amount, error: montoMalo } = leerMonto(form.amount.replace(/[$\s]/g, ""));
    if (montoMalo) { setError(montoMalo); return; }
    const name = form.name.trim() || form.category;
    if (!name || !form.date || !(amount > 0)) { setError("Indica concepto, fecha y monto positivo."); return; }
    if (form.section === "deuda" && !form.category) { setError("Selecciona el acreedor para que el pago futuro tenga la relación correcta."); return; }
    savingRef.current=true;setSaving(true);
    try {
      await save(() => api.createPlan({ name, amount, dueDate: form.date, dueTime: form.time || null, section: form.section, category: form.category || null, accountId: form.account === "" ? null : Number(form.account) }));
      onDone(form.date);
    } catch { setError("No se pudo guardar el previsto."); }
    finally { savingRef.current=false;setSaving(false); }
  }
  return <form className="fm-plan-form" onSubmit={submit} aria-label="Nuevo movimiento previsto">
    <div className="fm-heading"><h3>Nuevo previsto</h3><button type="button" className="ghost" onClick={() => onDone(null)}>Cancelar</button></div>
    <div className="fm-form-grid">
      <label>Concepto<input className="edit" value={form.name} onChange={patch("name")} placeholder="Ej. nómina, factura…" /></label>
      <label>Monto (USD)<input className="edit" required inputMode="decimal" value={form.amount} onChange={patch("amount")} placeholder="0.00" /></label>
      <label>Fecha prevista<input className="edit" type="date" required value={form.date} onChange={patch("date")} /></label>
      <label>Hora prevista<input className="edit" type="time" value={form.time} onChange={patch("time")} /></label>
      <label>Tipo<select aria-label="Tipo" className="edit" value={form.section} onChange={patch("section")}>{SECTIONS.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
      <label>{form.section === "deuda" ? "Acreedor" : "Categoría"}<select aria-label={form.section === "deuda" ? "Acreedor" : "Categoría"} className="edit" required={form.section === "deuda"} value={form.category} onChange={patch("category")}><option value="">Sin categoría</option>{categories.map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <label>Cuenta prevista<select aria-label="Cuenta prevista" className="edit" value={form.account} onChange={patch("account")}><option value="">Por asignar</option>{(state.accounts?.rows || []).map(a => <option key={a.id} value={a.id}>{a.name} · {KINDS[a.kind] || a.kind}</option>)}</select></label>
    </div>
    {form.section === "deuda" && categories.length === 0 && <p className="hint">Todavía no tienes deudas para elegir como acreedor. <a href="#/deudas">Agregar deuda en Pasivos</a></p>}
    {error && <p role="alert" className="fm-negative">{error}</p>}
    <div className="fm-heading fm-form-footer"><span className="hint">El previsto no cambia el libro hasta confirmarlo.</span><button type="submit" disabled={saving}>{saving ? "Guardando…" : "Guardar previsto"}</button></div>
  </form>;
}

function AgendaEvent({ event, accounts, save, onMove, onDragStart, onDragEnd, state, allowDueMove }) {
  const [moving, setMoving] = useState(false);
  const [newDate, setNewDate] = useState(event.date || "");
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  const dueContext=allowDueMove?calendarDueContext(state,event):null;
  const movable=event.kind!=="recurring"&&(event.kind==="planned"||Boolean(dueContext));
  const expectedRef=useRef({event,expected:dueContext?.expected});
  useDraftGuard(Boolean(busy||(moving&&newDate!==(expectedRef.current.event.date||""))));
  const [moveError,setMoveError]=useState("");
  async function move() {
    if (!validDate(newDate) || busyRef.current) return;
    setMoveError("");
    busyRef.current=true;setBusy(true);
    try { const request=calendarMoveRequest(state,expectedRef.current.event,newDate,expectedRef.current.expected);await save(()=>request.kind==="due"?api.editInstallment(request.body):api.patchPlan(request.id,request.body));setMoving(false);onMove(newDate); }
    catch(e){setMoveError(e.message);} finally { busyRef.current=false;setBusy(false); }
  }
  return <li className="fm-agenda-event" data-recurring-readonly={event.kind==="recurring"?"true":undefined}>
    <div className="fm-event-main">
      <div className="fm-event-label">{movable&&onDragStart?<span className="fm-drag-handle" draggable title="Arrastra al día; confirma antes de guardar" aria-hidden="true" onDragStart={e=>onDragStart(e,event,dueContext)} onDragEnd={onDragEnd}>⠿</span>:null}<EventPill kind={event.kind}/>{event.time && <span className="fm-event-time">{hora12(event.time)}</span>}{event.kind === "transfer" && event.future && <span className="muted">Futura</span>}</div>
      <strong className="fm-event-name">{event.name}</strong>
      <span className="fm-event-meta">{event.kind === "transfer" ? event.complete ? "Transferencia entre cuentas" : "Conexión incompleta" : event.accountIds.length ? event.accountIds.map(id => nameOf(accounts, id)).join(" · ") : event.kind === "due" ? "Cuenta de pago no asignada" : "Sin cuenta"}{event.note && event.note !== event.name ? " · " + event.note : ""}</span>
    </div>
    <div className="fm-event-action">
      <strong className={event.kind === "transfer" ? "" : cx(event.section === "ingreso" ? event.amount : -event.amount)}>{amountLabel(event)}</strong>
      {event.kind!=="recurring"?<div className="fm-inline"><a href={onDragStart?immersiveHref(event.href):event.href}>{event.kind === "planned" ? "Gestionar" : "Abrir"}</a>{movable && <button type="button" className="ghost fm-small" aria-expanded={moving} onClick={() => {if(!moving){expectedRef.current={event,expected:dueContext?.expected};setNewDate(event.date||"");setMoveError("");}setMoving(v => !v);}}>{dueContext?"Mover saldo":"Mover"}</button>}</div>:null}
    </div>
    {moving && <div className="fm-move"><input className="edit" aria-label={"Nueva fecha de " + event.name} type="date" value={newDate} onChange={e => {setNewDate(e.target.value);setMoveError("");}} /><button type="button" disabled={busy || !newDate} onClick={move}>Guardar fecha</button>{dueContext?<span className="hint">Solo el saldo pendiente del ciclo; no cambia el vencimiento.</span>:null}{moveError?<span role="alert" className="fm-negative">{moveError}</span>:null}</div>}
  </li>;
}

function AccountNode({ account, selected, edges, onSelect, horizon }) {
  const links = edges.filter(e => e.from === account.id || e.to === account.id);
  return <button type="button" aria-pressed={selected} className={"fm-account-node" + (selected ? " fm-node-selected" : "") + (account.kind === "tarjeta" ? " fm-card-node" : "")} onClick={() => onSelect(account.id)}>
    <span className="fm-node-top"><span className="fm-node-icon" aria-hidden="true">{account.kind === "tarjeta" ? "▤" : account.kind === "efectivo" ? "$" : "▦"}</span><span>{KINDS[account.kind] || account.kind}</span><span className="fm-node-link-count">{links.length} vínc.</span></span>
    <strong className="fm-node-name">{account.name}</strong>
    <strong className="fm-node-balance">{balanceLabel(account.current)}</strong>
    <span className="fm-node-caption">{account.kind === "tarjeta" ? "Deuda registrada" : "Saldo a hoy"}{account.provisional ? " · Provisional" : ""}</span>
    <span className="fm-node-bottom"><span>Al {fechaCorta(horizon)}</span><strong className={account.kind !== "tarjeta" ? cx(account.projected) : ""}>{balanceLabel(account.projected)}</strong></span>
  </button>;
}

function Connections({ accounts, edges, selected, onSelect, scope, setScope }) {
  const [view, setView] = useState("flows");
  const [expanded, setExpanded] = useState(false);
  const visible = selected === "all" ? edges : selected === "none" ? [] : edges.filter(e => e.from === selected || e.to === selected);
  const focus = accounts.find(a => a.id === selected);
  const incoming = focus ? visible.filter(e => e.to === focus.id).reduce((sum,e) => sum + e.amount, 0) : null;
  const outgoing = focus ? visible.filter(e => e.from === focus.id).reduce((sum,e) => sum + e.amount, 0) : null;
  const edgeIndex = new Map(edges.map(e => [e.id,e]));
  return <>
    <div className="fm-heading fm-wrap"><div><h3>Conexiones reales</h3><p className="hint">Origen → destino · transferencias completas realizadas.</p></div>
      <div className="fm-inline">
        <select className="edit" aria-label="Período de conexiones" value={scope} onChange={e => setScope(e.target.value)}><option value="all">Todo el historial</option><option value="period">Período visible</option></select>
        <div className="fm-segment" role="group" aria-label="Vista de conexiones"><button type="button" aria-pressed={view==="flows"} onClick={() => setView("flows")}>Flujos</button><button type="button" aria-pressed={view==="matrix"} onClick={() => setView("matrix")}>Matriz</button></div>
      </div>
    </div>
    {focus && <div className="fm-focus-flow">
      <div><span>Recibió</span><strong className="fm-positive">{money(incoming)}</strong></div>
      <span className="fm-focus-arrow" aria-hidden="true">→</span><div className="fm-focus-center"><strong>{focus.name}</strong><span>{cuenta(visible.length, "relación", "relaciones")}</span></div><span className="fm-focus-arrow" aria-hidden="true">→</span>
      <div><span>Envió</span><strong>{money(outgoing)}</strong></div>
    </div>}
    {!visible.length && <p className="fm-empty">No hay transferencias vinculadas en esta selección. <a href="#/cuentas#transferencia">Registrar transferencia</a></p>}
    {view === "flows" && visible.length > 0 && <div className="fm-flow-list" aria-label="Mapa de transferencias">{(expanded ? visible : visible.slice(0, 12)).map(e => <div className="fm-flow-row" key={e.id}>
      <button type="button" className="fm-flow-end" onClick={() => onSelect(e.from)}>{nameOf(accounts,e.from)}</button>
      <div className="fm-flow-track"><strong>{money(e.amount)}</strong><span className="fm-flow-arrow" aria-hidden="true"/><small>{e.count} transf. · {fechaCorta(e.latest)}</small></div>
      <button type="button" className="fm-flow-end" onClick={() => onSelect(e.to)}>{nameOf(accounts,e.to)}</button>
    </div>)}{visible.length > 12 && <button type="button" className="ghost" onClick={() => setExpanded(x => !x)}>{expanded ? "Mostrar menos" : "Mostrar todas (" + visible.length + ")"}</button>}</div>}
    {view === "matrix" && accounts.length > 0 && <div className="fm-matrix-scroll" tabIndex="0" aria-label="Matriz horizontal de transferencias"><table className="fm-matrix"><thead><tr><th>Origen ↓ / Destino →</th>{accounts.map(a => <th key={a.id}>{a.name}</th>)}</tr></thead><tbody>{accounts.map(a => <tr key={a.id}><th scope="row"><button type="button" className="ghost fm-small" onClick={() => onSelect(a.id)}>{a.name}</button></th>{accounts.map(b => { const edge = edgeIndex.get(a.id + ">" + b.id); return <td key={b.id} className={edge ? "fm-matrix-linked" : ""}>{edge ? <span title={edge.count+" transferencias"}>{money(edge.amount)}</span> : "—"}</td>; })}</tr>)}</tbody></table></div>}
  </>;
}

export default function FinancialMap({ state, save }) {
  const {powerhouse}=useMaster();
  const dragRef=useRef(null),moveBusy=useRef(false),reviewRef=useRef(null);
  const [dragging,setDragging]=useState(false);
  const [dropTarget,setDropTarget]=useState(null);
  const [proposal,setProposal]=useState(null);
  const [moveSaving,setMoveSaving]=useState(false);
  const [moveError,setMoveError]=useState("");
  useDraftGuard(Boolean(proposal||moveSaving));
  useEffect(()=>{if(proposal){reviewRef.current?.scrollIntoView({block:"nearest"});reviewRef.current?.focus({preventScroll:true});}},[proposal]);
  const [date, setDate] = useState(state.today);
  const [mode, setMode] = useState("month");
  const [view, setView] = useState(() => (typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 340px)").matches) ? "list" : "grid");
  const [account, setAccount] = useState("all");
  const [kind, setKind] = useState("all");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState("all");
  const [showFriday, setShowFriday] = useState(true);
  const [adding, setAdding] = useState(false);
  const [showUndated, setShowUndated] = useState(false);
  const events = useMemo(() => buildCalendarEvents(state,recurringViewRows(state,366)), [state]);
  const range = calendarRange(date, mode);
  const filtered = useMemo(() => filterCalendarEvents(events, { account, kind, query }), [events, account, kind, query]);
  const byDate = useMemo(() => groupByDate(filtered), [filtered]);
  const sum = periodSummary(filtered, range.from, range.to);
  const horizon = range.to > state.today ? range.to : state.today;
  const projection = useMemo(() => projectAccounts(state, horizon), [state, horizon]);
  const accounts = projection.accounts;
  const edges = useMemo(() => buildAccountEdges(events, scope === "period" ? range.from : null, scope === "period" ? range.to : null, state.today), [events, scope, range.from, range.to, state.today]);
  const overlaps = findPotentialOverlaps(events).filter(({plan}) => plan.date >= range.from && plan.date <= range.to);
  const dayEvents = byDate.get(date) || [];
  const undated = filtered.filter(e => !e.date);
  const focus = accounts.find(a => a.id === account);
  const unknownBalances = accounts.filter(a => a.kind !== "tarjeta" && a.current == null);
  const missingDates = projection.undatedLedger - projection.invalidDatedLedger;
  const investmentAccounts = state.investments?.accounts?.rows || [];
  const savings = state.savings?.rows || [];
  const propFirms = state.propFirms?.rows || [];
  const negativeForecasts = accounts.filter(a => a.kind !== "tarjeta" && a.projected < 0);
  function changeDay(value) { setDate(value); setAdding(false); }
  function startDrag(e,event,dueContext){
    if(!powerhouse||(event.kind!=="planned"&&!dueContext)||moveBusy.current)return;
    dragRef.current={event,expected:dueContext?.expected,cycle:dueContext?.row.cycle||null};
    setMoveError("");setDragging(true);setDropTarget(null);
    e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain",event.id);
  }
  function endDrag(){dragRef.current=null;setDragging(false);setDropTarget(null);}
  function dropDay(day){
    const candidate=dragRef.current;endDrag();
    if(!candidate||!validDate(day)||day===candidate.event.date)return;
    try{calendarMoveRequest(state,candidate.event,day,candidate.expected);setProposal({...candidate,day});}
    catch(e){setMoveError(e.message);}
  }
  async function confirmMove(){
    if(!proposal||moveBusy.current)return;
    const {event,day,expected}=proposal;
    moveBusy.current=true;setMoveSaving(true);setMoveError("");
    try{const request=calendarMoveRequest(state,event,day,expected);await save(()=>request.kind==="due"?api.editInstallment(request.body):api.patchPlan(request.id,request.body));setProposal(null);changeDay(day);}
    catch(e){setMoveError(e.message);}
    finally{moveBusy.current=false;setMoveSaving(false);}
  }
  function selectAccount(value) { setAccount(old => old === value ? "all" : value); }
  function navigate(delta) { changeDay(mode === "month" ? shiftMonth(date, delta) : shiftDay(date, delta * 7)); }
  return <main className="tower fm-page">
    <header className="tower-head"><div><h1>Mapa financiero</h1><p className="sub">Calendario de dinero y conexiones entre tus cuentas.</p></div><a className="button ghost" href="#/cuentas">Gestionar cuentas</a></header>
      <WorkflowBar />
    <div className="fm-toolbar">
      <div className="fm-period-nav"><button type="button" className="ghost" aria-label="Período anterior" onClick={() => navigate(-1)}>‹</button><strong>{mode === "month" ? shortMonth.format(dateObj(date)) : fechaCorta(range.from) + " – " + fechaCorta(range.to)}</strong><button type="button" className="ghost" aria-label="Período siguiente" onClick={() => navigate(1)}>›</button><button type="button" className="ghost" onClick={() => changeDay(state.today)}>Hoy</button></div>
      <div className="fm-segment" role="group" aria-label="Vista de calendario"><button type="button" aria-pressed={view==="grid"&&mode==="month"} onClick={() => { setMode("month"); setView("grid"); }}>Mes</button><button type="button" aria-pressed={view==="grid"&&mode==="week"} onClick={() => { setMode("week"); setView("grid"); }}>Semana</button><button type="button" aria-pressed={view==="list"} onClick={() => setView("list")}>Lista</button></div>
      <label className="fm-control fm-account-control">Cuenta<select className="edit" aria-label="Filtrar por cuenta" value={account} onChange={e => setAccount(e.target.value)}><option value="all">Todas las cuentas</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}<option value="none">Sin cuenta / sin asignar</option></select></label>
      <label className="fm-control">Movimiento<select className="edit" aria-label="Filtrar por movimiento" value={kind} onChange={e => setKind(e.target.value)}><option value="all">Todos</option>{Object.entries(EVENTS).filter(([key])=>key!=="recurring"||kind==="recurring"||events.some(e=>e.kind==="recurring")).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <label className="fm-control fm-search">Buscar<input className="edit" type="search" aria-label="Buscar evento" placeholder="Concepto…" value={query} onChange={e=>setQuery(e.target.value)} /></label>
      {(account !== "all" || kind !== "all" || query) && <button type="button" className="ghost" onClick={() => { setAccount("all"); setKind("all"); setQuery(""); }}>Limpiar filtros</button>}
    </div>
    <PanelWorkspace page="mapa-financiero" title="Distribución de paneles">
      <WorkspacePanel id="summary" label="Resumen del período" minSpan={6}>
        <div className="fm-summary">
          <article><span>Flujo realizado</span><strong className={cx(sum.actualIncome - sum.actualOut)}>{money(sum.actualIncome - sum.actualOut)}</strong><small>Entró {money(sum.actualIncome)} · salió {money(sum.actualOut)}</small></article>
          <article><span>Previsto neto</span><strong>{money(sum.plannedIncome - sum.plannedOut)}</strong><small>Entraría {money(sum.plannedIncome)} · saldría {money(sum.plannedOut)}</small></article>
          <article><span>Vencimientos pendientes</span><strong className={sum.due > 0 ? "fm-negative" : ""}>{money(sum.due)}</strong><small>Vencen en este período, según Próximos</small></article>
          <article><span>{focus ? "Saldo de " + focus.name : "Dinero disponible hoy"}</span><strong>{balanceLabel(focus ? focus.current : projection.currentLiquid)}</strong><small>{focus ? KINDS[focus.kind] : "Banco y efectivo, sin tarjetas"}</small></article>
          <article><span>Saldo estimado al {fechaCorta(horizon)}</span><strong className={(!focus || focus.kind !== "tarjeta") ? cx(focus ? focus.projected : projection.projectedLiquid) : ""}>{balanceLabel(focus ? focus.projected : projection.projectedLiquid)}</strong><small>Solo movimientos con cuenta asignada</small></article>
        </div>
        <p className="fm-projection-note">La proyección parte del saldo registrado a hoy; incluye movimientos futuros vinculados y excluye vencimientos sin cuenta, vencidos no confirmados y previsiones sin importe o fecha. No es un saldo bancario en vivo.{filtered.some(e=>e.kind==="recurring"&&e.date>=range.from&&e.date<=range.to)?" Recurrentes fuera del saldo del calendario.":""}{sum.bookedIncome || sum.bookedOut ? " Registrado futuro: " + money(sum.bookedIncome - sum.bookedOut) + "." : ""}</p>
        {(projection.provisional || projection.unassignedPlans > 0 || projection.undatedLedger > 0 || negativeForecasts.length > 0 || overlaps.length > 0 || sum.unknown > 0) && <div className="fm-warnings" role="status">
          {negativeForecasts.length > 0 && <span>{negativeForecasts.length === 1 ? "1 cuenta con saldo proyectado negativo" : `${negativeForecasts.length} cuentas con saldo proyectado negativo`}: {negativeForecasts.map(a => a.name).join(", ")}</span>}
          {projection.unassignedPlans > 0 && <span>{cuenta(projection.unassignedPlans, "previsto", "previstos")} sin cuenta o monto en la proyección</span>}
          {projection.provisional && <span>Proyección provisional. Revisa los saldos y movimientos en <a href="#/cuentas">Cuentas</a>.</span>}
          {unknownBalances.length > 0 && <span>{cuenta(unknownBalances.length, "cuenta", "cuentas")} sin saldo confirmado: {unknownBalances.map(a=>a.name).join(", ")}</span>}
          {missingDates > 0 && <span>{cuenta(missingDates, "movimiento", "movimientos")} sin fecha; revisa el saldo base</span>}
          {projection.invalidDatedLedger > 0 && <span>{cuenta(projection.invalidDatedLedger, "movimiento", "movimientos")} con fecha inválida; no se incluye en la proyección por fecha. <a href="#/detalle">Revisar movimientos</a></span>}
          {overlaps.length > 0 && <span title={overlaps.map(o=>o.plan.name).join(", ")}>{overlaps.length === 1 ? "1 posible coincidencia" : `${overlaps.length} posibles coincidencias`} entre previstos y vencimientos; no se suman automáticamente</span>}
          {sum.unknown > 0 && <span>{cuenta(sum.unknown, "evento", "eventos")} del período sin importe</span>}
        </div>}
      </WorkspacePanel>
      <WorkspacePanel id="liquidity" label="Liquidez diaria" minSpan={6}>
        <LiquidityTimeline state={state} projection={projection} onOpenDay={(day,scope)=>{changeDay(day);setAccount(scope);setKind("all");setQuery(""); requestAnimationFrame(()=>document.querySelector('[data-panel="agenda"]')?.scrollIntoView({block:"start",behavior:"auto"}));}} />
      </WorkspacePanel>
      <WorkspacePanel id="calendar" label="Calendario financiero" span={8} minSpan={6}>
        <div className="fm-heading fm-wrap"><h2>Calendario</h2><label className="fm-checkbox"><input type="checkbox" checked={showFriday} onChange={e=>setShowFriday(e.target.checked)} /> Marcar viernes</label></div>
        <Calendar days={range.days} date={date} today={state.today} range={range} byDate={byDate} onDay={changeDay} showFriday={showFriday} dragging={dragging} dragCycle={dragRef.current?.cycle} canDropDay={iso=>Boolean(dragRef.current&&(!dragRef.current.cycle||iso.startsWith(dragRef.current.cycle)))} dropTarget={dropTarget} onTarget={setDropTarget} onDropDay={dropDay} asList={view==="list"}/>
        {powerhouse?<p className="hint fm-drag-hint">Arrastra un previsto o el saldo de una cuota desde Agenda a otro día, o usa Mover. Las cuotas solo se ajustan dentro de su ciclo; no se modifican movimientos confirmados ni fechas contractuales.</p>:null}
        {proposal?<section className="fm-move-review" aria-label="Confirmar cambio de fecha" ref={reviewRef} tabIndex={-1}><h3>{proposal.event.kind==="due"?"Mover saldo pendiente":"Mover previsto"}</h3><strong>{proposal.event.name} · {money(proposal.event.amount)}</strong><div><span>Fecha anterior: {proposal.event.date?fechaCorta(proposal.event.date):"Sin fecha"}</span><span>Nueva fecha: {fechaCorta(proposal.day)}</span></div><p className="hint">{proposal.event.kind==="due"?"Solo se reprograma el saldo pendiente dentro del mismo ciclo; el vencimiento contractual y los abonos no cambian.":"Solo cambia la fecha prevista. No crea pagos ni modifica el libro."}</p><div className="fm-inline"><button type="button" className="ghost" disabled={moveSaving} onClick={()=>{setProposal(null);setMoveError("");}}>Cancelar</button><button type="button" disabled={moveSaving} onClick={confirmMove}>{moveSaving?"Guardando…":"Confirmar nueva fecha"}</button></div></section>:null}
        {moveError?<p role="alert" className="fm-negative">{moveError}</p>:null}
      </WorkspacePanel>
      <WorkspacePanel id="agenda" label="Agenda del día" span={4} minSpan={4}>
        <div className="fm-heading fm-wrap"><div><h2>{longDay.format(dateObj(date))}</h2><span className="muted">{cuenta(dayEvents.length, "evento", "eventos")} · {focus ? focus.name : account === "none" ? "Sin asignar" : "Todas las cuentas"}</span></div><button type="button" onClick={()=>setAdding(x=>!x)} aria-expanded={adding}>+ Previsto</button></div>
        {adding && <PlanCreate key={date+"|"+account} date={date} account={account} state={state} save={save} onDone={d=>{setAdding(false); if(d) {setKind("all");setQuery("");setAccount("all");setDate(d);}}}/>}
        {dayEvents.length ? <ul className="fm-agenda">{dayEvents.map(e => <AgendaEvent key={e.id} event={e} accounts={accounts} save={save} onMove={changeDay} onDragStart={powerhouse?startDrag:undefined} onDragEnd={endDrag} state={state} allowDueMove={powerhouse}/>)}</ul> : <p className="fm-empty">No hay eventos para este día y filtro. <a href={powerhouse?immersiveHref("#/hoy/anotar"):"#/hoy/anotar"}>Registrar movimiento realizado</a></p>}
        {undated.length > 0 && <div className="fm-undated"><button type="button" className="ghost" aria-expanded={showUndated} onClick={() => setShowUndated(x=>!x)}>Sin fecha · {undated.length}</button>{showUndated && <ul className="fm-agenda">{undated.slice(0,50).map(e=><AgendaEvent key={e.id} event={e} accounts={accounts} save={save} onMove={changeDay} onDragStart={powerhouse?startDrag:undefined} onDragEnd={endDrag} state={state} allowDueMove={powerhouse}/>)}</ul>}</div>}
      </WorkspacePanel>
      <WorkspacePanel id="accounts" label="Mapa de cuentas" minSpan={6}>
        <div className="fm-heading fm-wrap"><div><h2>Mapa de cuentas</h2><p className="hint">Selecciona una cuenta para conectar el calendario y sus transferencias.</p></div><button type="button" className="ghost" onClick={() => setAccount("all")}>Todas</button></div>
        {accounts.length > 0 ? <div className="fm-node-grid">{accounts.map(a => <AccountNode key={a.id} account={a} selected={account===a.id} onSelect={selectAccount} edges={edges} horizon={horizon}/>)}</div> : <p className="fm-empty">Todavía no tienes cuentas en el libro. <a href="#/cuentas">Agregar cuenta</a></p>}
        <button type="button" className={"fm-unassigned"+(account==="none"?" fm-node-selected":"")} aria-pressed={account==="none"} onClick={()=>selectAccount("none")}><span>Sin cuenta asignada</span><strong>{cuenta(state.accounts?.withoutAccount ?? 0, "movimiento", "movimientos")} del libro</strong></button>
        <Connections accounts={accounts} edges={edges} selected={account} onSelect={selectAccount} scope={scope} setScope={setScope}/>
        {(investmentAccounts.length > 0 || savings.length > 0 || propFirms.length > 0) && <div className="fm-capital"><div className="fm-heading"><h3>Capital, ahorros y fondeo</h3><a href="#/equity">Ver Capital</a></div><p className="hint">Estos registros pertenecen a bases independientes del libro. No se les atribuyen transferencias ni flujos sin una relación registrada.</p><div className="fm-node-grid">
          {investmentAccounts.map(a=><a className="fm-capital-node" href="#/equity" key={"invest:"+a.id}><span>Cuenta de inversión · {a.count} posiciones</span><strong>{a.name}</strong><b>{money(a.totalValue)}</b></a>)}
          {propFirms.map(a=><a className="fm-capital-node" href="#/prop-firms" key={"prop:"+a.id}><span>Fondeo · {a.status}</span><strong>{a.firmName}{a.label ? " · "+a.label : ""}</strong><b>Coste {money(a.cost)}</b></a>)}
          {savings.map(a=><a className="fm-capital-node" href="#/equity" key={"saving:"+a.id}><span>Ahorro registrado</span><strong>{a.name}</strong><b>{money(a.balance)}</b></a>)}
        </div></div>}
      </WorkspacePanel>
    </PanelWorkspace>
  </main>;
}
