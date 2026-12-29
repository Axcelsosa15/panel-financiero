import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { useDraftGuard } from "../draftGuard.js";
import { markInlineError } from "../inlineError.js";
import BotonAccion from "../BotonAccion.jsx";
import { normalizeBankDirectory, bankDirectorySignature, saveBankDirectory as validateDirectoryWrite } from "../../server/bankDirectory.js";
import { buildBankFlow } from "../bankFlow.js";
import { createBankFlowTrace, movementHref } from "../bankFlowTrace.js";
import { reviewBankStatements } from "../bankStatementReview.js";
import BankStatementCheck from "./BankStatementCheck.jsx";
import { validDate } from "../financialMap.js";
import { transferEvidenceLookups } from "../transferEvidence.js";
import { money, shortDate } from "./simpleModel.js";
import { hrefOf } from "./routes.js";
import "./mapa-bancario.css";

const EMPTY = { version: 1, institutions: [], assignments: [], cards: [] };
const normalizeText = value => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const fmt = value => Number.isFinite(value) ? money(value / 100, { cents: true }) : "Sin confirmar";
const cardBalance = value => Number.isFinite(value) && value < 0 ? -value : value;
const count = (n, singular, plural = singular + "s") => `${n} ${n === 1 ? singular : plural}`;
const makeId = prefix => `${prefix}-${globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2)}`;
const KIND = { banco: "Banco", checking: "Cuenta corriente", ahorro: "Ahorro", efectivo: "Efectivo", inversion: "Inversión", tarjeta: "Tarjeta / deuda", otro: "Otra cuenta" };

const DIRECTIONS = [["all","Todos"],["in","Entradas externas"],["out","Salidas externas"],["transfer-in","Transferencias recibidas"],["transfer-out","Transferencias enviadas"]];
function Figure({ label, cents, tone, detail, inspect, period = "actual" }) {
  const content = <><span>{label}</span><strong className={tone ? `mb-${tone}` : ""}>{fmt(cents)}</strong>{detail ? <small>{detail}</small> : null}{inspect ? <small className="mb-trace-link">Ver registros <span aria-hidden="true">›</span></small> : null}</>;
  return inspect ? <button type="button" className="mb-figure mb-figure-inspect ghost" aria-label={`Ver movimientos de ${label.toLowerCase()} ${period==="future"?"futuros":"realizados"}: ${fmt(cents)}`} onClick={inspect}>{content}</button> : <div className="mb-figure">{content}</div>;
}

function PeriodFlow({ data, heading, inspect, period="actual" }) {
  const props = direction => inspect ? {inspect:()=>inspect(direction,period),period} : {};
  return <div className="mb-flow" aria-label={heading || "Flujo del periodo"}>
    <Figure label="Entradas externas" cents={data.inCents} tone="positive" {...props("in")} />
    <Figure label="Salidas externas" cents={data.outCents} {...props("out")} />
    <Figure label="Recibió entre cuentas" cents={data.transferInCents} {...props("transfer-in")} />
    <Figure label="Envió entre cuentas" cents={data.transferOutCents} {...props("transfer-out")} />
    <Figure label="Flujo neto" cents={data.netCents} tone={data.netCents < 0 ? "negative" : ""} {...props("all")} />
  </div>;
}

/** Same verified rows as the amount above. No new balance calculation. */
function ScopeFlow({data, heading, trace, accountIds=null, unattributed=false}) {
  const [selection,setSelection]=useState(null);
  const traceHeading=useRef(null),opener=useRef(null);
  const inspect=(direction,period)=>{
    opener.current=document.activeElement;
    setSelection({direction,period});
    requestAnimationFrame(()=>traceHeading.current?.focus());
  };
  const rows=selection?trace.scope({accountIds,unattributed,...selection}):[];
  const close=()=>{setSelection(null);requestAnimationFrame(()=>opener.current?.isConnected&&opener.current.focus());};
  return <>
    <PeriodFlow data={data} heading={heading} inspect={inspect}/>
    <FutureFlow future={data.future} inspect={inspect}/>
    {selection?<section className="mb-trace" aria-label="Registros del flujo">
      <div className="mb-trace-head"><h4 tabIndex={-1} ref={traceHeading}>Registros del flujo</h4><button type="button" className="s-ghost ghost" onClick={close}>Cerrar</button></div>
      <div className="mb-trace-filters"><label>Momento<select aria-label="Momento" value={selection.period} onChange={e=>setSelection(s=>({...s,period:e.target.value}))}><option value="actual">Realizados</option><option value="future">Futuros anotados</option></select></label>
        <label>Tipo de movimiento<select aria-label="Tipo de movimiento" value={selection.direction} onChange={e=>setSelection(s=>({...s,direction:e.target.value}))}>{DIRECTIONS.filter(([d])=>!unattributed||!d.startsWith("transfer")).map(([d,label])=><option key={d} value={d}>{label}</option>)}</select></label></div>
      <p role="status" className="s-muted">{count(rows.length,"registro")} · {selection.period==="future"?"No suman al realizado":"Movimientos fechados del libro"}. {selection.direction==="all"?"Las transferencias internas aparecen una vez; su efecto neto es cero.":""}</p>
      <MovementList key={`${selection.period}-${selection.direction}`} rows={rows} showAccount={accountIds?.length!==1}/>
    </section>:null}
  </>;
}

/** The recorded net remains visible; the five exact figures are one tap away. */
function FlowDisclosure({ data, heading, trace, accountIds }) {
  const [open,setOpen]=useState(false);const id=useId();
  return <div className="mb-flow-disclosure">
    <button type="button" className="mb-disclosure-button ghost" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}>
      <span className="mb-disclosure-label"><Chevron/><span>Desglose del periodo<small>Flujo neto registrado{data.future?.count ? ` · ${count(data.future.count,"registro futuro")}` : ""}</small></span></span>
      <strong className={data.netCents<0?"mb-negative":""}>{fmt(data.netCents)}</strong>
    </button>
    <div id={id} hidden={!open} className="mb-disclosure-body">{open?<ScopeFlow data={data} heading={heading} trace={trace} accountIds={accountIds}/>:null}</div>
  </div>;
}

function Chevron() {
  return <svg className="mb-disclosure-chevron" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 3 5 5-5 5"/></svg>;
}

function FutureFlow({ future, inspect }) {
  if (!future || !future.count) return null;
  return <div className="mb-future"><strong>{count(future.count, "registro futuro")}</strong>
    <p className="s-muted">Anotados con fecha posterior a hoy; no se suman al flujo realizado.</p>
    <PeriodFlow data={future} heading="Flujo futuro anotado" inspect={inspect} period="future" />
  </div>;
}

const ISSUE = {
  "missing-account": "Sin cuenta", "unknown-account": "Cuenta no disponible", "invalid-account": "Cuenta no disponible",
  "unassigned-account": "Sin cuenta", "orphan-account": "Cuenta no disponible",
  "missing-date": "Sin fecha", "invalid-date": "Fecha por confirmar", "undated": "Sin fecha",
  "missing-amount": "Sin importe", "invalid-amount": "Importe por confirmar",
  "incomplete-transfer": "Transferencia incompleta", "invalid-transfer": "Transferencia por revisar",
  "transfer-mismatch": "Transferencia no cuadra", "duplicate": "Posible duplicado",
  "unknown-opening-balance": "Saldo inicial por confirmar", "invalid-opening-balance": "Saldo inicial no válido",
  "unassigned-institution": "Sin institución asignada", "orphan-assignment": "Asociación sin cuenta o institución", "duplicate-assignment": "Asociación duplicada", "orphan-card": "Alias sin cuenta", "duplicate-account-id": "Cuenta duplicada", "duplicate-account-label": "Nombre de cuenta repetido",
  "possible-duplicate": "Posible duplicado", "reviewed-duplicate": "Coincidencia revisada", "excluded-duplicate": "Excluido del libro", "stale-exclusion": "Exclusión por revisar", "balance-mismatch": "Saldo registrado no cuadra", "overflow": "Importe fuera del rango válido",
  "duplicate-transaction-id": "Identificador de movimiento duplicado", "invalid-transaction-id":"Identificador de movimiento no válido", "invalid-account-id":"Identificador de cuenta no válido", "unknown-section": "Tipo de movimiento no válido", "invalid-institution": "Institución no válida",
};
const issueLabel = item => item.label || item.message || ISSUE[item.type] || "Registro por revisar";

function RecordLinks({records=[]}) {
  return <div className="mb-record-links">{records.map((record,index)=>{
    const href=movementHref(record);
    return href?<a className="s-link" key={record.id??index} href={href}>Abrir registro {record.id} →</a>:<small key={record.id??index}>Registro sin enlace disponible</small>;
  })}</div>;
}
function MovementList({rows=[], showAccount=false, balance=false}) {
  const [limit,setLimit]=useState(12);
  if(!rows.length)return <p className="s-empty">Sin movimientos en este alcance.</p>;
  return <>
    <ul className="mb-movements">{rows.slice(0,limit).map((row,index)=>{
      const internal=row.direction==="internal-transfer",verified=row.direction==="verified-transfer",transfer=Boolean(row.from&&row.to);
      const amount=balance?row.deltaCents:row.amountCents,sign=balance?(amount>0?"+":amount<0?"−":""):(internal||verified?"":row.direction==="in"||row.direction==="transfer-in"?"+":"−");
      const label=balance?(row.transfer&&!row.verifiedTransfer?"Pata registrada · transferencia por revisar":"Efecto registrado en saldo"):internal?"Transferencia interna · sin efecto neto":verified?"Transferencia verificada":row.direction==="transfer-in"?"Transferencia recibida":row.direction==="transfer-out"?"Transferencia enviada":row.direction==="in"?"Entrada":"Salida";
      return <li key={`${row.id??index}-${row.direction??"saldo"}`}>
        <span className="mb-date">{validDate(row.date)?shortDate(row.date):"Sin fecha válida"}</span>
        <div className="mb-row-name"><strong>{row.name||row.notes||"Sin concepto"}</strong>
          <small>{[row.notes&&row.notes!==row.name?row.notes:null,label,showAccount&&!transfer?row.accountName:null].filter(Boolean).join(" · ")}</small>
          {transfer?<div className="mb-counterpart"><span><strong>{row.from.name}</strong><small>{row.from.institution}</small></span><span aria-hidden="true">→</span><span><strong>{row.to.name}</strong><small>{row.to.institution}</small></span></div>:null}
          <RecordLinks records={row.records||[row]}/>
        </div>
        <strong className="mb-amount">{sign}{fmt(Number.isFinite(amount)?Math.abs(amount):amount)}</strong>
      </li>;
    })}</ul>
    {rows.length>limit?<button type="button" className="s-ghost ghost" onClick={()=>setLimit(n=>n+30)}>Ver {Math.min(30,rows.length-limit)} más</button>:null}
  </>;
}

function BalanceTrace({account,open,setOpen,buttonRef}) {
  const [showRows,setShowRows]=useState(false),[period,setPeriod]=useState("actual"),id=useId();
  const r=account.reconciliation;
  return <div className="mb-balance-trace">
    <button ref={buttonRef} type="button" className="s-ghost ghost mb-balance-button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}><Chevron/>Ver origen del saldo</button>
    <div id={id} hidden={!open} className="mb-balance-body">{open?<><p className="s-muted">{account.kind==="tarjeta"?"En tarjetas, un efecto positivo aumenta la deuda. ":""}Saldo de hoy: todo el libro, no solo las fechas elegidas.</p>
      <dl className="mb-balance-equation"><div><dt>Saldo inicial</dt><dd>{fmt(account.openingBalanceCents)}</dd></div><div><dt>Efecto registrado hasta hoy</dt><dd>{fmt(r.todayDeltaCents)}</dd></div><div><dt>Saldo calculado desde el libro</dt><dd>{fmt(r.calculatedTodayCents)}</dd></div><div><dt>Saldo registrado hoy</dt><dd>{fmt(account.balanceTodayCents)}</dd></div></dl>
      <p className={account.balanceKnown?"s-muted":"mb-notice"}>{account.balanceKnown?"Los importes coinciden en el libro; verifica el extracto.":"Provisional: faltan datos, hay pendientes o el saldo no coincide."}</p>
      {r.undatedDeltaCents!==0?<p className="s-muted">Efecto sin fecha válida: {fmt(r.undatedDeltaCents)}. No se suma otra vez.</p>:null}
      {r.periodUnclassifiedDeltaCents!==0?<p className="mb-notice">Efecto de transferencias por revisar en el periodo: {fmt(r.periodUnclassifiedDeltaCents)}. No es flujo verificado.</p>:null}
      <p className="s-muted">Efecto futuro anotado: {fmt(r.recordedFutureDeltaCents)} (fuera del saldo de hoy).</p>
      <button type="button" className="s-ghost ghost" aria-expanded={showRows} onClick={()=>setShowRows(v=>!v)}> {showRows?"Ocultar":"Ver"} registros que afectan el saldo</button>
      {showRows?<><label>Alcance del saldo<select aria-label="Alcance del saldo" value={period} onChange={e=>setPeriod(e.target.value)}><option value="actual">Hasta hoy</option><option value="future">Futuros anotados</option></select></label><MovementList key={period} balance rows={period==="actual"?account.balanceTransactions:account.futureBalanceTransactions}/></>:null}
    </>:null}</div>
  </div>;
}

function EdgeTrace({edge,mode,period,trace}) {
  const [open,setOpen]=useState(false),id=useId();
  return <div className="mb-edge-evidence"><button type="button" className="s-ghost ghost" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(v=>!v)}>{open?"Ocultar":"Ver"} transferencias de esta ruta</button>
    <div id={id} hidden={!open} className="mb-edge-trace">{open?<MovementList rows={trace.edge(edge,mode,period)}/>:null}</div></div>;
}

function Account({ account, cards, busy, identityAllowed, edit, remove, rows, trace, today, draft, review, onDraft, onCompare, onReset }) {
  const [balanceOpen,setBalanceOpen]=useState(false),balanceButton=useRef(null);
  const showBalance=()=>{setBalanceOpen(true);requestAnimationFrame(()=>balanceButton.current?.focus());};
  return <li className="mb-account">
    <header className="mb-account-head">
      <div className="mb-account-identity"><span className="mb-account-mark" aria-hidden="true">{account.kind === "tarjeta" ? <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h3"/></svg> : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M14 10h7v5h-7a2.5 2.5 0 010-5Z"/></svg>}</span>
        <div><h3>{account.name}</h3><p>{KIND[account.kind] || account.kind || "Cuenta"} · {count(account.count || 0, "registro incluido en flujo", "registros incluidos en flujo")}</p>{!identityAllowed?<small className="mb-warning">Identidad de cuenta por confirmar · asociaciones bloqueadas</small>:null}</div>
      </div>
      <div className="mb-account-balance"><span>{account.kind === "tarjeta" ? (account.balanceTodayCents < 0 ? "Saldo a favor hoy" : "Deuda registrada hoy") : "Saldo registrado hoy"}</span>
        <strong>{fmt(account.kind === "tarjeta" ? cardBalance(account.balanceTodayCents) : account.balanceTodayCents)}</strong>
        {!account.balanceKnown ? <small className="mb-warning">Provisional · por confirmar</small> : null}
      </div>
    </header>
    <BankStatementCheck account={account} today={today} draft={draft} result={review} onDraft={onDraft} onCompare={onCompare} onReset={onReset} onTrace={showBalance}/><BalanceTrace account={account} open={balanceOpen} setOpen={setBalanceOpen} buttonRef={balanceButton}/><FlowDisclosure data={account} heading={`Flujo de ${account.name}`} trace={trace} accountIds={[account.id]} />
    <div className="mb-aliases">
      <header><h4>Tarjetas vinculadas <span>{cards.length}</span></h4>
        <button type="button" className="s-ghost ghost" disabled={busy||!identityAllowed} onClick={event => edit("card", {accountId: account.id}, event.currentTarget)} aria-label={`Agregar tarjeta a ${account.name}`}>+ Tarjeta</button></header>
      {cards.length ? <ul>{cards.map(card => <li key={card.id}><span className="mb-alias-icon" aria-hidden="true">▰</span><strong>{card.name}</strong><button type="button" className="s-ghost ghost" disabled={busy||!identityAllowed} onClick={event => edit("card", card, event.currentTarget)} aria-label={`Editar tarjeta ${card.name}`}>Editar</button><button type="button" className="s-ghost ghost mb-delete" disabled={busy} onClick={event => remove("card", card, event.currentTarget)} aria-label={`Quitar tarjeta ${card.name}`}>Quitar</button></li>)}</ul> : <p className="s-muted">Sin alias de tarjeta. Vincular un nombre no crea una cuenta ni un saldo.</p>}
    </div>
    <div className="mb-account-actions">
      <button type="button" className="s-ghost ghost" disabled={busy||!identityAllowed} onClick={event => edit("assignment", account, event.currentTarget)} aria-label={`Cambiar institución de ${account.name}`}>{account.institutionId ? "Cambiar institución" : "Asignar institución"}</button>
      <a className="s-link" href={hrefOf("/patrimonio")}>Ver cuentas →</a>
    </div>
    <details className="mb-movement-details"><summary><span className="mb-movement-title">Movimientos del periodo</span><span>{rows?.length || 0}</span></summary><MovementList rows={trace.scope({accountIds:[account.id]})} /></details>
    {account.futureTransactions?.length ? <details className="mb-movement-details"><summary><span className="mb-movement-title">Movimientos futuros anotados</span><span>{account.futureTransactions.length}</span></summary><MovementList rows={trace.scope({accountIds:[account.id],period:"future"})}/></details> : null}
  </li>;
}

export default function MapaBancario({state, save}) {
  const today = state.today;
  const initialRange = () => ({from: today.slice(0, 7) + "-01", to: today});
  const [range, setRange] = useState(initialRange);
  const [lastValidRange, setLastValidRange] = useState(initialRange);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("__all");
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const [expanded, setExpanded] = useState(new Set());
  const [searchClosed, setSearchClosed] = useState(new Set());
  const [exceptionLimit, setExceptionLimit] = useState(12);
  const [edgeMode, setEdgeMode] = useState("institution");
  const [observations,setObservations]=useState({});
  const [observationDrafts,setObservationDrafts]=useState({});
  const lock = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const heading = useRef(null);
  const opener = useRef(null);
  const searchInput = useRef(null);
  const directoryResult = useMemo(() => {
    try { return {value: normalizeBankDirectory(state.settings?.bankDirectory)}; }
    catch (error) { return {value: EMPTY, error: error.message || "Directorio inválido"}; }
  }, [state.settings?.bankDirectory]);
  const directory = directoryResult.value;
  const accountEvidence=useMemo(()=>transferEvidenceLookups(state.accounts?.rows||[],[]),[state.accounts?.rows]);
  const identityAllowed=id=>Boolean(accountEvidence.accountFor({accountId:id}));
  const validRange = validDate(range.from) && validDate(range.to) && range.from <= range.to;
  const appliedRange = validRange ? range : lastValidRange;
  const changeRange = next => {
    setRange(next);
    if (validDate(next.from) && validDate(next.to) && next.from <= next.to) setLastValidRange(next);
  };
  const data = useMemo(() => buildBankFlow(state, directory, appliedRange), [state, directory, appliedRange]);
  const trace = useMemo(()=>createBankFlowTrace(data),[data]);
  // These values belong to this page session only, never to household state.
  const review=useMemo(()=>Object.keys(observations).length?reviewBankStatements(state,observations):null,[state,observations]);
  const reviewRows=new Map((review?.accounts||[]).map(row=>[row.accountId,row]));
  const observedRows=(review?.accounts||[]).filter(row=>row.status!=="unobserved");
  const changeDraft=(id,value)=>setObservationDrafts(previous=>({...previous,[id]:value}));
  const compare=(id,value)=>setObservations(previous=>({...previous,[id]:value}));
  const resetComparison=id=>{
    setObservations(previous=>{const next={...previous};delete next[id];return next;});
    setObservationDrafts(previous=>{const next={...previous};delete next[id];return next;});
  };
  const currentSig = bankDirectorySignature(directory);
  const dirty = Boolean(editor && (editor.name !== editor.initialName || editor.accountId !== editor.initialAccountId || editor.institutionId !== editor.initialInstitutionId));
  useDraftGuard(dirty || busy);

  const close = (restore = true) => {
    setEditor(null);setProblem("");
    if (restore) requestAnimationFrame(() => {
      // Renaming a searched alias or moving an account can remove the opener.
      // Return to the actual search control instead of leaving focus on body.
      const target = opener.current?.isConnected ? opener.current : searchInput.current;
      target?.focus();
    });
  };
  const edit = (type, row, button) => {
    if (lock.current || directoryResult.error) return;
    const target=type==="assignment"?row?.id:type==="card"?row?.accountId:null;
    if(target!=null&&!identityAllowed(target)){setProblem("Confirma la identidad de la cuenta antes de cambiar su institución o alias de tarjeta.");return;}
    if (dirty && !window.confirm("¿Descartar los cambios sin guardar?")) return;
    opener.current = button;setProblem("");setStatus("");
    const name = row?.name || "";
    const accountId = type === "assignment" ? row.id : row?.accountId ?? "";
    const institutionId = row?.institutionId ?? "";
    setEditor({type, id: type === "assignment" ? null : row?.id ?? null, accountId, institutionId, name: type === "assignment" ? "" : name,
      initialName: type === "assignment" ? "" : name, initialAccountId: accountId, initialInstitutionId: institutionId,
      expected: currentSig, directory});
    requestAnimationFrame(() => heading.current?.focus());
  };
  const write = async (next, expected, message, after) => {
    if (lock.current) return;
    lock.current = true;setBusy(true);setProblem("");setStatus("");
    try {
      // Local validation should not trigger a second global save error.
      const directory = validateDirectoryWrite(directoryResult.value,{expected,directory:next},state.accounts?.rows||[]);
      await save(() => api.saveBankDirectory({expected, directory}));
      if (mounted.current) { setStatus(message);after?.(); }
    } catch(error) {
      if (mounted.current) { markInlineError(error);setProblem(error.message || "No se guardó ningún cambio."); }
    }
    finally {lock.current = false;if (mounted.current) setBusy(false);}
  };
  const submit = event => {
    event.preventDefault();
    if (!editor || lock.current) return;
    const next = structuredClone(editor.directory);
    if (editor.type === "institution") {
      const row = {id: editor.id || makeId("inst"), name: editor.name.trim()};
      next.institutions = editor.id ? next.institutions.map(i => i.id === row.id ? row : i) : [...next.institutions, row];
    } else if (editor.type === "card") {
      const row = {id: editor.id || makeId("card"), name: editor.name.trim(), accountId: Number(editor.accountId)};
      next.cards = editor.id ? next.cards.map(c => c.id === row.id ? row : c) : [...next.cards, row];
    } else {
      next.assignments = next.assignments.filter(a => a.accountId !== Number(editor.accountId));
      if (editor.institutionId) next.assignments.push({accountId: Number(editor.accountId), institutionId: editor.institutionId});
    }
    write(next, editor.expected, "Directorio actualizado. No se modificaron saldos ni movimientos.", () => close());
  };
  const remove = (type, row, button) => {
    if (lock.current || directoryResult.error || (dirty && !window.confirm("¿Descartar los cambios sin guardar?"))) return;
    const n = directory.assignments.filter(a => a.institutionId === row.id).length;
    if (!window.confirm(type === "institution" ? `¿Quitar ${row.name}? ${n ? count(n, "cuenta") + " quedarán sin institución. " : ""}Las cuentas, tarjetas vinculadas y movimientos se conservan.` : `¿Quitar el alias ${row.name}? La cuenta y sus movimientos se conservan.`)) return;
    opener.current = button;
    const next = structuredClone(directory);
    if (type === "institution") {
      next.institutions = next.institutions.filter(i => i.id !== row.id);
      next.assignments = next.assignments.filter(a => a.institutionId !== row.id);
    } else next.cards = next.cards.filter(c => c.id !== row.id);
    write(next, currentSig, "Se quitó la asociación del directorio. No se modificaron saldos ni movimientos.", () => {close(); if(type === "institution" && filter === row.id) setFilter("__all");});
  };
  const set = patch => setEditor(draft => ({...draft, ...patch}));
  const filterQuery = normalizeText(query.trim());
  const accountMatches = a => !filterQuery || normalizeText([a.name, KIND[a.kind], ...directory.cards.filter(c => c.accountId === a.id).map(c => c.name)].join(" ")).includes(filterQuery);
  const accounts = data?.accounts || [];
  const groups = data ? [...data.institutions, {...data.unassignedInstitution, id: "__unassigned", name: "Sin institución", accountIds: accounts.filter(a => !a.institutionId).map(a => a.id)}] : [];
  const visibleGroups = groups.filter(g => filter === "__all" || filter === g.id).map(group => {
    const children = accounts.filter(a => group.accountIds?.some(id => String(id) === String(a.id)));
    const matching = !filterQuery || normalizeText(group.name).includes(filterQuery) ? children : children.filter(accountMatches);
    return {...group, children: matching, allCount: children.length};
  }).filter(group => !filterQuery || group.children.length || normalizeText(group.name).includes(filterQuery));
  const searching = Boolean(filterQuery || filter !== "__all");
  const matchCount = visibleGroups.reduce((n,g)=>n+g.children.length,0);
  const isOpen = id => searching ? !searchClosed.has(id) : expanded.has(id);
  const toggleGroup = id => {
    const update = searching ? setSearchClosed : setExpanded;
    update(previous => {const next = new Set(previous);if(next.has(id))next.delete(id);else next.add(id);return next;});
  };
  const openAll = open => {
    if (searching) setSearchClosed(open ? new Set() : new Set(visibleGroups.map(g=>g.id)));
    else setExpanded(previous => {const next = new Set(previous);for(const group of visibleGroups)open ? next.add(group.id) : next.delete(group.id);return next;});
  };
  const rowFor = account => account.transactions || (data?.transactions || []).filter(r => String(r.accountId) === String(account.id));
  const exceptions = data?.exceptions || [];
  const accountsById = new Map(accounts.map(a => [String(a.id), a]));
  const institutionsById = new Map(directory.institutions.map(i => [String(i.id), i]));
  const institutionMode = edgeMode === "institution";
  const edges = institutionMode ? data?.institutionEdges || [] : data?.edges || [];
  const futureEdges = institutionMode ? data?.futureInstitutionEdges || [] : data?.futureEdges || [];
  const edgeName = (edge, side) => institutionMode ? institutionsById.get(String(edge[side+"InstitutionId"]))?.name || "Institución no disponible" : accountsById.get(String(edge[side+"AccountId"]))?.name || "Cuenta no disponible";
  const unmappedCount = (data?.edges || []).filter(e=>e.fromInstitutionId == null || e.toInstitutionId == null).reduce((n,e)=>n+e.count,0);
  const edgeList = (list,period="actual") => list.length ? <ul className="mb-edges">{list.map((edge,index)=><li key={edge.id || index}><div><strong>{edgeName(edge,"from")}</strong><span aria-hidden="true">↓</span><strong>{edgeName(edge,"to")}</strong><small>{count(edge.count,"transferencia")} · {validDate(edge.latest) ? shortDate(edge.latest) : "Sin fecha"}</small></div><strong className="mb-amount">{fmt(edge.cents)}</strong><EdgeTrace edge={edge} mode={edgeMode} period={period} trace={trace}/></li>)}</ul> : <p className="s-empty">No hay transferencias completas en este alcance.</p>;

  return <main className="s-stack s-mapa-bancario">
    <section className="s-card mb-overview" aria-labelledby="mb-title">
      <div className="mb-overview-top"><div><span className="s-eyebrow">Directorio · Flujo de dinero</span><h2 id="mb-title">Mapa bancario</h2><p>Instituciones, cuentas y alias. Sin duplicar saldos.</p></div>
        <button type="button" className="s-primary" disabled={busy || Boolean(directoryResult.error)} onClick={event => edit("institution", null, event.currentTarget)}>+ Institución</button>
      </div>
      <div className="mb-counts"><span><strong>{directory.institutions.length}</strong> instituciones</span><span><strong>{accounts.length || state.accounts?.rows?.length || 0}</strong> cuentas</span><span><strong>{directory.cards.length}</strong> alias de tarjetas</span></div>
      {observedRows.length?<p className="mb-review-summary" role="status">Comparaciones temporales: {observedRows.length} de {review.totalCount} cuentas · {observedRows.filter(row=>row.status==="matched").length} coinciden · {observedRows.filter(row=>row.status==="difference").length} con diferencia · {observedRows.filter(row=>row.status==="incomplete"||row.status==="invalid").length} no comparables.</p>:null}
      {directoryResult.error ? <p role="alert" className="s-problem">No se pudo leer el directorio. No se guardarán cambios: {directoryResult.error}</p> : null}
      <p className="mb-security"><span aria-hidden="true">◎</span> Solo alias. Sin numeración, últimos cuatro, PIN, CVV ni credenciales.</p>
    </section>

    {editor ? <form className="s-card mb-editor" onSubmit={submit} aria-labelledby="mb-editor-title">
      <h2 tabIndex={-1} ref={heading} id="mb-editor-title">{editor.type === "assignment" ? "Asignar institución" : `${editor.id ? "Editar" : "Agregar"} ${editor.type === "institution" ? "institución" : "tarjeta vinculada"}`}</h2>
      {editor.expected !== currentSig ? <p role="alert" className="s-problem">El directorio cambió mientras editabas. Cancela y vuelve a abrir para no sobrescribir cambios.</p> : null}
      {editor.type !== "assignment" ? <label>{editor.type === "institution" ? "Nombre de la institución" : "Nombre de la tarjeta (alias)"}<input value={editor.name} onChange={e => set({name:e.target.value})} maxLength={80} required disabled={busy} placeholder={editor.type === "institution" ? "Ej. Cooperativa local" : "Ej. Débito personal"} autoComplete="off" /></label> : null}
      {editor.type === "card" ? <label>Cuenta vinculada<select value={editor.accountId} required onChange={e=>set({accountId:Number(e.target.value)})} disabled={busy}>
        <option value="">Escoge una cuenta existente</option>{(state.accounts?.rows || []).map((a,index)=><option key={`${a.id}-${index}`} value={a.id} disabled={!identityAllowed(a.id)}>{a.name}{!identityAllowed(a.id)?" · identidad por confirmar":""}</option>)}
      </select></label> : null}
      {editor.type === "assignment" ? <><p className="s-muted">Cuenta: <strong>{(state.accounts?.rows || []).find(a=>a.id===editor.accountId)?.name || "No disponible"}</strong></p><label>Institución<select value={editor.institutionId} onChange={e=>set({institutionId:e.target.value})} disabled={busy}>
        <option value="">Sin institución</option>{directory.institutions.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
      </select></label></> : null}
      <p className="s-muted">{editor.type === "card" ? "Solo nombre y cuenta. No guardes números ni últimos cuatro, CVV, PIN o credenciales." : "Estos cambios solo organizan nombres y asociaciones."}</p>
      {problem ? <p className="s-problem" role="alert">{problem}</p> : null}
      <div className="mb-buttons"><BotonAccion type="submit" className="s-primary" ocupado={busy} disabled={!dirty || editor.expected !== currentSig || (editor.type !== "assignment" && !editor.name.trim())}>Guardar</BotonAccion><button type="button" className="s-ghost ghost" disabled={busy} onClick={() => {if (!dirty || window.confirm("¿Descartar los cambios sin guardar?")) close();}}>Cancelar</button></div>
    </form> : null}
    {problem && !editor ? <p className="s-problem" role="alert">{problem}</p> : null}{status ? <p className="s-done" role="status">{status}</p> : null}

    <section className="s-card mb-period" aria-labelledby="mb-period-title">
      <header className="mb-section-head"><div><h2 id="mb-period-title">Flujo del periodo</h2><p>Movimientos fechados en el libro, no estimaciones.</p></div><button type="button" className="s-ghost ghost" onClick={() => changeRange(initialRange())}>Este mes</button></header>
      <div className="mb-dates"><label>Desde<input type="date" value={range.from} onChange={e=>changeRange({...range,from:e.target.value})} aria-invalid={!validRange || undefined} aria-describedby={!validRange?"mb-range-error":undefined}/></label><label>Hasta<input type="date" value={range.to} onChange={e=>changeRange({...range,to:e.target.value})} aria-invalid={!validRange || undefined} aria-describedby={!validRange?"mb-range-error":undefined}/></label></div>
      {validRange ? null : <p className="s-problem" role="alert" id="mb-range-error">Elige un rango válido. La fecha final debe ser igual o posterior a la inicial. Mostrando el último periodo válido ({shortDate(appliedRange.from)} – {shortDate(appliedRange.to)}).</p>}
      {data ? <>
        {data.incomplete ? <p className="mb-notice">Flujo conocido · Hay registros por confirmar. Los totales no son una conciliación bancaria definitiva.</p> : null}
        <ScopeFlow data={data.totals} trace={trace} />
        <p className="s-muted">Entradas y salidas externas de cuentas conocidas; transferencias separadas. Los saldos registrados hoy no dependen del periodo. Comprueba el extracto del banco antes de ajustarlos.</p>
        <a className="s-link mb-import-link" href={hrefOf("/plan")}>Importar CSV →</a>
        {data.unattributed?.count||data.unattributed?.future?.count ? <div className="mb-future"><strong>{count(data.unattributed.count, "registro")} sin cuenta válida</strong><ScopeFlow data={data.unattributed} trace={trace} unattributed/><details className="mb-movement-details"><summary>Registros sin cuenta <span>{data.unattributed.transactions?.length || 0}</span></summary><MovementList rows={trace.scope({unattributed:true})} showAccount/></details></div> : null}
      </> : null}
    </section>

    {data ? <>
      <section className="s-card mb-directory" aria-labelledby="mb-directory-title">
        <header className="mb-section-head"><div><h2 id="mb-directory-title">Instituciones y cuentas</h2><p>Una cuenta pertenece a una institución; puede tener varios alias.</p><small className="mb-directory-period">{validRange ? "Periodo" : "Último periodo válido"}: {shortDate(appliedRange.from)} – {shortDate(appliedRange.to)}</small></div><a className="s-link" href={hrefOf("/patrimonio")}>Administrar cuentas →</a></header>
        <div className="mb-filters"><label>Buscar<input ref={searchInput} type="search" placeholder="Institución, cuenta o tarjeta" value={query} onChange={e=>{setQuery(e.target.value);setSearchClosed(new Set());}}/></label><label>Institución<select value={filter} onChange={e=>{setFilter(e.target.value);setSearchClosed(new Set());}}><option value="__all">Todas</option>{directory.institutions.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}<option value="__unassigned">Sin institución</option></select></label></div>
        <div className="mb-group-controls"><span className="s-muted" role="status">{count(visibleGroups.length, "grupo")} · {count(matchCount,"cuenta")} · {visibleGroups.filter(g=>isOpen(g.id)).length} abiertos</span><div>
          {searching ? <button type="button" className="s-ghost ghost" onClick={()=>{setQuery("");setFilter("__all");setSearchClosed(new Set());searchInput.current?.focus();}}>Limpiar filtros</button> : null}<button type="button" className="s-ghost ghost" onClick={()=>openAll(true)} disabled={visibleGroups.every(g=>isOpen(g.id))}>Expandir todos</button><button type="button" className="s-ghost ghost" onClick={()=>openAll(false)} disabled={visibleGroups.every(g=>!isOpen(g.id))}>Colapsar todos</button></div></div>
        <div className="mb-groups">{visibleGroups.map(group => {
          const unassigned = group.id === "__unassigned";
          const open = isOpen(group.id);
          const bodyId = `mb-group-body-${group.id}`;
          return <section className="mb-group" key={group.id} aria-label={group.name}>
            <button type="button" className="mb-group-toggle ghost" aria-expanded={open} aria-controls={bodyId} onClick={()=>toggleGroup(group.id)}>
              <span className="mb-institution-icon" aria-hidden="true">{unassigned ? "?" : <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="1.5" fill="none"><path d="m3 8 9-5 9 5v2H3zm1 12h16M6 12v6m6-6v6m6-6v6"/></svg>}</span>
              <span className="mb-group-name"><strong>{group.name}</strong><small>{count(group.allCount, "cuenta")}{group.children.length !== group.allCount ? ` · ${group.children.length} coinciden` : ""}</small></span>
              <span className="mb-chevron" aria-hidden="true"><Chevron /></span>
              {group.allCount > 0 && !open ? <span className="mb-collapsed-balances"><span><small>Saldo sin tarjetas</small><strong>{fmt(group.balanceLiquidTodayCents)}</strong></span><span><small>{group.liabilityTodayCents < 0 ? "Saldo a favor en tarjetas" : "Deuda en tarjetas"}</small><strong>{fmt(cardBalance(group.liabilityTodayCents))}</strong></span>{group.unknownBalanceCount ? <small className="mb-warning">{count(group.unknownBalanceCount,"saldo por confirmar","saldos por confirmar")}</small> : null}</span> : null}
            </button>
            <div className="mb-group-body" id={bodyId} hidden={!open}>{open ? <>
              {group.allCount > 0 ? <div className="mb-group-balances">
                <Figure label="Saldo sin tarjetas · hoy" cents={group.balanceLiquidTodayCents} detail={group.unknownBalanceCount ? `Provisional · ${count(group.unknownBalanceCount, "saldo por confirmar", "saldos por confirmar")}` : ""}/><Figure label={group.liabilityTodayCents < 0 ? "Saldo a favor en tarjetas · hoy" : "Deuda en tarjetas · hoy"} cents={cardBalance(group.liabilityTodayCents)}/>
              </div> : null}
              {group.allCount > 0 ? <FlowDisclosure data={group} heading={`Flujo de ${group.name}`} trace={trace} accountIds={group.accountIds}/> : null}
              {!unassigned ? <div className="mb-group-actions"><button type="button" className="s-ghost ghost" disabled={busy} onClick={event=>edit("institution",group,event.currentTarget)} aria-label={`Editar institución ${group.name}`}>Editar institución</button><button type="button" disabled={busy} className="s-ghost ghost mb-delete" onClick={event=>remove("institution",group,event.currentTarget)} aria-label={`Quitar institución ${group.name}`}>Quitar</button></div> : <p className="s-muted">Asigna estas cuentas a una institución sin cambiar su saldo ni sus movimientos.</p>}
              {group.children.length ? <ul className="mb-accounts">{group.children.map(a=><Account key={a.id} account={a} identityAllowed={identityAllowed(a.id)} cards={directory.cards.filter(c=>c.accountId===a.id)} edit={edit} remove={remove} busy={busy} rows={rowFor(a)} trace={trace} today={today} draft={observationDrafts[a.id]} review={reviewRows.get(a.id)} onDraft={value=>changeDraft(a.id,value)} onCompare={value=>compare(a.id,value)} onReset={()=>resetComparison(a.id)}/>)}</ul> : <p className="s-empty">{filterQuery ? "No hay cuentas que coincidan." : "Todavía no hay cuentas aquí."}</p>}
            </> : null}</div>
          </section>;
        })}</div>
        {!visibleGroups.length ? <p className="s-empty">No se encontraron coincidencias. Cambia la búsqueda o el filtro.</p> : null}
      </section>

      <section className="s-card mb-transfers" aria-labelledby="mb-transfers-title">
        <header className="mb-section-head"><div><h2 id="mb-transfers-title">Entre cuentas e instituciones</h2><p>Transferencias completas del periodo; cada grupo se cuenta una sola vez.</p></div><strong>{count(edges.length, "ruta")}</strong></header>
        <div className="mb-edge-controls" role="group" aria-label="Agrupar transferencias"><button type="button" className="s-ghost ghost" aria-pressed={institutionMode} onClick={()=>setEdgeMode("institution")}>Por institución</button><button type="button" className="s-ghost ghost" aria-pressed={!institutionMode} onClick={()=>setEdgeMode("account")}>Por cuenta</button></div>
        {institutionMode && unmappedCount ? <p className="mb-notice">{count(unmappedCount,"transferencia")} con una cuenta sin institución. Aparecen únicamente en «Por cuenta».</p> : null}
        {edgeList(edges)}
        {futureEdges.length ? <details className="mb-movement-details"><summary>Transferencias futuras anotadas <span>{futureEdges.length}</span></summary>{edgeList(futureEdges,"future")}</details> : null}
      </section>

      <section className="s-card mb-exceptions" aria-labelledby="mb-exceptions-title">
        <header className="mb-section-head"><div><h2 id="mb-exceptions-title">Por revisar <span>{exceptions.length}</span></h2><p>Registros sin datos suficientes o coincidencias. No se corrigen automáticamente.</p></div><a className="s-link" href={hrefOf("/plan/pendientes")}>Revisar pendientes →</a></header>
        {exceptions.length ? <ul className="mb-issues">{exceptions.slice(0,exceptionLimit).map((item,index)=><li key={`${item.type}-${item.txnId ?? item.groupId ?? item.accountId}-${index}`}><div><strong>{issueLabel(item)}</strong><small>{[item.name, accountsById.get(String(item.accountId))?.name, validDate(item.date) ? shortDate(item.date) : item.date ? "Fecha por confirmar" : null, item.scope === "future" ? "Futuro" : item.scope === "balance" ? "Saldo" : item.scope === "undated" ? "Sin fecha" : item.scope === "directory" ? "Directorio" : "Periodo", item.blocking === false ? "Informativo" : null, item.txnId != null ? `Movimiento #${item.txnId}` : null].filter(Boolean).join(" · ")}</small></div><strong className="mb-amount">{item.amountCents == null ? "—" : fmt(item.amountCents)}</strong></li>)}</ul> : <p className="s-empty">No hay incidencias detectadas para este alcance. Esto no certifica el saldo del banco.</p>}
        {exceptions.length > exceptionLimit ? <button className="s-ghost ghost" type="button" onClick={()=>setExceptionLimit(n=>n+30)}>Ver {Math.min(30,exceptions.length-exceptionLimit)} más</button> : null}
      </section>
    </> : null}
  </main>;
}
