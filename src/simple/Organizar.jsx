import {captureTxnDeletion} from "../singleTxnDeletion.js";
import { expenseLimitPercentText } from "../../server/budgetThreshold.js";
import { movimientosPeriodo } from "./hoyResumen.js";
import { isTransfer } from "../../server/ledgerRules.js";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { api, isClientStore } from "../api";
import { accountKindLabels } from "../txnCapture.js";
import BotonAccion from "../BotonAccion.jsx";
import { useDraftGuard } from "../draftGuard.js";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { ensurePlanMonths, quickTxnBody } from "./GastoRapido";
import { suavizarBaja } from "./movimientoFilas.js";
import { hrefOf } from "./routes.js";
import { DetailChevron, ExpandableCard } from "./PressableCard.jsx";
import { PagedRows } from "./CardDetails.jsx";
import { trazaPresupuesto } from "../trazaCuentas.js";
import RevisionSemanal from "./RevisionSemanal.jsx";
import Senales from "./Senales";
import { senalesPresupuesto } from "./senales.js";
import { colorCategoria } from "./hoyResumen.js";
import { nivelBarra, presupuestoPorCuenta, rangoTope, textoQueda, textoRangoTope, topesConCambios, topesGuardados } from "./topes.js";
import { reglaParaPendiente } from "../../server/reglasSettings.js";
import { normalizeTopes, assertTopesAccounts } from "../../server/topesSettings.js";
import { transferEvidenceLookups } from "../transferEvidence.js";
import { leerMonto, optionalUserAmount } from "../../server/fieldParsers.js";
import TxnEditList from "./TxnEdit";
import BatchMethod from "./BatchMethod";
import CategoriaDetalle from "./CategoriaDetalle";
import ImportarBanco from "./ImportarBanco";
import { anchorRecordId } from "../hashRoute.js";
import { useRecordArrival } from "../useRecordArrival.js";
import "./presupuesto.css";
import {
  activeLedger,
  categoryBars,
  expenseCategories,
  money,
  pendingTxns,
  todayTxns,
  shortDate,
  simpleSummary,
} from "./simpleModel.js";
import "./pendientes.css";

export default function Organizar({ tab, state, save }) {
  if (tab === "presupuesto") return <Presupuesto state={state} save={save} />;
  if (tab === "pendientes") return <Pendientes state={state} save={save} />;
  return <Varios state={state} save={save} />;
}

/** Use the same exact monthly trace; no new budget equations. */
function BudgetStatsDetail({state,kind}) {
  let trace=null;
  try { trace=trazaPresupuesto(state); } catch { /* A damaged ledger should not block the regular budget controls. */ }
  if(!trace)return <p className="s-muted">No hay un mes activo con datos para desglosar. <a className="s-link" href={hrefOf("/plan/mes")}>Revisar Mes →</a></p>;
  const rows=trace.filas || [];
  if(kind==="limites"){
    const limits=rows.find(row=>row.clave==="limites")?.hijos || [];
    return <div className="pf-inline-trace">
      {limits.length?<PagedRows rows={limits.map(row=>[row.label,row.monto==null?"Sin confirmar":money(row.monto),row.href])} linked/>:<p className="s-muted">Aún no hay límites registrados en este mes.</p>}
      {trace.provisional?.length?<p className="s-muted">Presupuesto por confirmar: {trace.provisional.join(" ")}</p>:null}
      <a className="s-link" href={hrefOf("/plan/presupuesto/completo")}>Ver límites completos →</a>
    </div>;
  }
  const filtered=kind==="gasto"?rows.filter(row=>row.clave.includes("|")):rows;
  return <div className="pf-inline-trace">
    {kind==="gasto"?<p className="s-muted">Salidas registradas (restan el margen del plan).</p>:null}
    {filtered.length?<PagedRows rows={filtered.map(row=>[row.label,row.monto==null?"Sin confirmar":money(row.monto),row.href])} linked/>:<p className="s-muted">No hay movimientos registrados de gasto en este mes.</p>}
    {trace.provisional?.length?<p className="s-muted">Importes registrados por confirmar: {trace.provisional.join(" ")}</p>:null}
    <a className="s-link" href={hrefOf(kind==="gasto"?"/plan/movimientos":"/plan/presupuesto/completo")}>{kind==="gasto"?"Ver movimientos →":"Ver presupuesto completo →"}</a>
  </div>;
}
function Stats({ state }) {
  const summary = simpleSummary(state);
  const tieneLimites = summary.budget > 0 && summary.hasMonth;
  // Margen de los límites, no dinero disponible en las cuentas.
  return (
    <div className="s-stats s-stats-main">
      <ExpandableCard as="div" historyKey="organizar-margen" label="margen del plan" className={!tieneLimites ? "s-stat is-main" : summary.over ? "s-stat is-over is-main" : "s-stat is-good is-main"} summary={<>
        <span>Margen del plan</span>
        <strong>{tieneLimites ? money(summary.left) : summary.hasMonth ? "Sin límites" : "Sin mes"}</strong>
        <small>No es saldo bancario. <a className="s-link s-budget-cheque-link" href={hrefOf("/plan/cheque")}>Ver dinero disponible hasta el cobro</a></small>
      </>} details={<BudgetStatsDetail state={state} kind="margen"/>}/>
      <ExpandableCard as="div" historyKey="organizar-presupuesto" label="presupuesto del mes" className="s-stat" summary={<>
        <span>Presupuesto de {summary.monthLabel || "este mes"}</span>
        <strong>{money(summary.budget)}</strong>
      </>} details={<BudgetStatsDetail state={state} kind="limites"/>}/>
      <ExpandableCard as="div" historyKey="organizar-gasto" label="gasto registrado" className="s-stat" summary={<>
        <span>Ya gastaste</span>
        <strong>{tieneLimites ? `${summary.usedPct}%` : money(summary.spent)}</strong>
        <small>{tieneLimites ? money(summary.spent) : "Sin porcentaje de uso"}</small>
      </>} details={<BudgetStatsDetail state={state} kind="gasto"/>}/>
    </div>
  );
}

const blankRow = (today) => ({ key: Math.random().toString(36).slice(2), notes: "", amount: "", category: "", accountId: "", date: today, initialDate: today });

/** Varios gastos: a mano o, si vienen del banco, desde su CSV. */
function Varios({ state, save }) {
  const [banco, setBanco] = useState(false);
  if (banco) return <ImportarBanco state={state} save={save} onClose={() => setBanco(false)} />;
  return <VariosAMano state={state} save={save} onBanco={isClientStore ? () => setBanco(true) : null} />;
}

function VariosAMano({ state, save, onBanco }) {
  const categories = expenseCategories(state);
  const accounts = state.accounts?.rows || [];
  const [rows, setRows] = useState(() => [blankRow(state.today), blankRow(state.today), blankRow(state.today)]);
  const [problem, setProblem] = useState("");
  const [invalidAmountKey,setInvalidAmountKey]=useState(null);
  const problemId=useId();
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef=useRef(false);
  const filled = rows.filter((row) => String(row.amount).trim() !== "");
  // A category or date by itself is also work the person entered. Compare
  // against the row's creation date, not today's date after midnight.
  const rowEdited = row => row.notes.trim() !== "" || row.category !== "" || row.accountId !== "" || row.date !== row.initialDate;
  const dirty = rows.some(row => String(row.amount).trim() !== "" || rowEdited(row));
  useDraftGuard(dirty || busy);

  const abrirBanco = () => {
    if (busyRef.current || busy) return;
    if (dirty && !window.confirm("¿Descartar los gastos sin guardar e importar del banco?")) return;
    onBanco?.();
  };

  const update = (key, patch) => {
    setDone("");
    setProblem("");
    setInvalidAmountKey(null);
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busyRef.current || !filled.length) return;
    setInvalidAmountKey(null);
    const flagAmount=(row,index)=>{
      setInvalidAmountKey(row.key);
      event.currentTarget.querySelector(`[aria-label="Monto, fila ${index+1}"]`)?.focus();
    };
    // Una fila con concepto pero sin monto ya no se tira sin avisar.
    const sinMonto = rows.findIndex((row) => String(row.amount).trim() === "" && rowEdited(row));
    if (sinMonto >= 0) {
      setProblem(`Fila ${sinMonto + 1}: falta el monto. Escríbelo o quita la fila.`);
      flagAmount(rows[sinMonto],sinMonto);
      return;
    }
    const entries = [];
    for (const [index, row] of filled.entries()) {
      const category = categories.find((option) => `${option.group}:${option.name}` === row.category) || null;
      const entry = { key: row.key, amount: row.amount, category, notes: row.notes, date: row.date || state.today, account: { accountId: row.accountId, newAccount: null } };
      const where = `Fila ${rows.indexOf(row) + 1 || index + 1}`;
      if (row.accountId && !accounts.some(a => String(a.id) === row.accountId)) {
        setProblem(`${where}: la cuenta ya no está disponible. Elige otra o deja Sin cuenta.`);
        return;
      }
      // Misma regla que Anotar: aquí van gastos ya hechos; lo futuro va como Previsto.
      if (entry.date > state.today) {
        setProblem(`${where}: la fecha es futura. Para eso usa Previsto en Anotar.`);
        return;
      }
      const { error, missingMonth } = quickTxnBody(state, entry);
      if (error && !missingMonth) {
        setProblem(`${where}: ${error}`);
        flagAmount(row,rows.indexOf(row));
        return;
      }
      entries.push(entry);
    }
    const bodies=[],savedKeys=[];
    let partialError=null;
    busyRef.current=true;setBusy(true);
    try{
      // Confirm semantic duplicates once. No second submit can enter the async loop.
      const txns=(state.ledger||[]).flatMap(m=>m.transactions||[]);
      const asked=new Set();
      for(const entry of entries){
        const name=entry.category?.name;
        if(!name||asked.has(`${entry.category.group}:${name}:${entry.account.accountId}`))continue;
        asked.add(`${entry.category.group}:${name}:${entry.account.accountId}`);
        if(!(await confirmLedgerName({next:name,section:entry.category.group,accountId:entry.account.accountId,accounts,txns,manualPayments:state.manualPayments||[]})))return;
      }
      await save(async()=>{
        const fresh=await ensurePlanMonths(state,entries.map(entry=>entry.date));
        let result=null;
        for(const entry of entries){
          try{
            const {body,error}=quickTxnBody(fresh,entry);
            if(error)throw new Error(error);
            result=await api.createTxn(body);bodies.push(body);savedKeys.push(entry.key);
          }catch(e){
            // The first confirmed write is real even if the next fails. Returning
            // its state refreshes all totals; remaining rows stay editable.
            if(!result)throw e;
            partialError=e;return result;
          }
        }
        return result;
      });
      if(partialError){
        setRows(current=>{const left=current.filter(row=>!savedKeys.includes(row.key));return left.length?left:[blankRow(state.today)];});
        setDone(`Se guardaron ${savedKeys.length} de ${entries.length}. Revisa las filas que quedan y vuelve a guardar.`);
        setProblem(partialError.message||"La siguiente fila no se guardó.");
        return;
      }
      setDone(`Guardaste ${bodies.length} ${bodies.length === 1 ? "gasto" : "gastos"} por ${money(bodies.reduce((sum, body) => sum + body.amount, 0))}.`);
      setRows([blankRow(state.today), blankRow(state.today), blankRow(state.today)]);
    } catch {
      // save() enseña el error. Las filas que sí se guardaron salen del
      // formulario: si no, al tocar Guardar otra vez se duplicaban.
      if (savedKeys.length) {
        setRows((current) => {
          const left = current.filter((row) => !savedKeys.includes(row.key));
          return left.length ? left : [blankRow(state.today)];
        });
        setDone(`Se guardaron ${savedKeys.length} de ${entries.length}. Revisa las filas que quedan y vuelve a guardar.`);
      }
    } finally {
      busyRef.current=false;setBusy(false);
    }
  };

  return (
    <div className="s-stack s-varios">
      <RevisionSemanal state={state} />
      <Stats state={state} />

      {onBanco ? (
        <section className="s-card s-soft" aria-labelledby="s-banco-entrada">
          <header className="s-card-head">
            <h2 id="s-banco-entrada">¿Los tienes en el banco?</h2>
            <button type="button" className="s-ghost" disabled={busy} onClick={abrirBanco}>Importar del banco</button>
          </header>
          <p className="s-muted">Con el CSV de tu cuenta, sin teclearlos uno por uno.</p>
        </section>
      ) : null}

      <form className="s-card" onSubmit={submit} aria-labelledby="s-batch-title">
        <header className="s-card-head">
          <h2 id="s-batch-title">Registrar varios gastos</h2>
          <span className="s-muted">Recibos, tickets o lo del fin de semana</span>
        </header>
        <div className="s-table" role="table" aria-label="Gastos por registrar">
          <div className="s-tr s-th" role="row">
            <span role="columnheader">Concepto</span>
            <span role="columnheader">Monto</span>
            <span role="columnheader">Categoría</span>
            <span role="columnheader">Fecha</span>
            <span role="columnheader">Cuenta</span>
            <span role="columnheader"><span className="sr-only">Quitar</span></span>
          </div>
          {rows.map((row, index) => (
            <div className="s-tr" role="row" key={row.key}>
              <div role="cell"><input disabled={busy} aria-label={`Concepto, fila ${index + 1}`} value={row.notes} placeholder="Súper" onChange={(event) => update(row.key, { notes: event.target.value })} /></div>
              <div role="cell"><input disabled={busy} aria-label={`Monto, fila ${index + 1}`} inputMode="decimal" value={row.amount} placeholder="0.00" aria-invalid={invalidAmountKey===row.key} aria-describedby={invalidAmountKey===row.key?problemId:undefined} onChange={(event) => update(row.key, { amount: event.target.value })} /></div>
              <div role="cell"><select disabled={busy} aria-label={`Categoría, fila ${index + 1}`} value={row.category} onChange={(event) => update(row.key, { category: event.target.value })}>
                <option value="">Sin categoría</option>
                {categories.map((option) => (
                  <option key={`${option.group}:${option.name}`} value={`${option.group}:${option.name}`}>
                    {option.name}{option.group === "fijo" ? " (fijo)" : ""}
                  </option>
                ))}
              </select></div>
              <div role="cell"><input disabled={busy} aria-label={`Fecha, fila ${index + 1}`} type="date" max={state.today} value={row.date} onChange={(event) => update(row.key, { date: event.target.value })} /></div>
              <div role="cell"><select disabled={busy} aria-label={`Cuenta, fila ${index + 1}`} value={row.accountId} onChange={event => update(row.key, { accountId: event.target.value })}>
                <option value="">Sin cuenta · pendiente</option>
                {row.accountId && !accounts.some(a => String(a.id) === row.accountId) ? <option value={row.accountId}>Cuenta no disponible</option> : null}
                {accounts.map(a => <option key={a.id} value={a.id}>{a.name} · {accountKindLabels[a.kind] || a.kind}</option>)}
              </select></div>
              <div role="cell"><button
                type="button"
                className="s-icon"
                aria-label={`Quitar fila ${index + 1}`}
                disabled={busy||rows.length === 1}
                onClick={() => {setProblem("");setInvalidAmountKey(null);setDone("");setRows((current) => current.filter((item) => item.key !== row.key));}}
              >
                ×
              </button></div>
            </div>
          ))}
        </div>
        <div className="s-actions">
          <button type="button" className="s-ghost" disabled={busy} onClick={() => setRows((current) => [...current, blankRow(state.today)])}>+ Añadir fila</button>
          <BotonAccion type="submit" className="s-primary" ocupado={busy} disabled={!filled.length}>
            {`Guardar ${filled.length || ""} ${filled.length === 1 ? "gasto" : "gastos"}`.replace("  ", " ")}
          </BotonAccion>
        </div>
        {problem ? <p id={problemId} className="s-problem" role="alert">{problem}</p> : null}
        {done ? <p className="s-done" role="status">{done}</p> : null}
      </form>

      <Movimientos state={state} save={save} />
    </div>
  );
}

const RANGES = [
  { id: "hoy", label: "Hoy" },
  { id: "semana", label: "Últimos 7 días", compact: "7 días" },
  { id: "mes", label: "Todo el mes" },
];

/** Lo anotado en el mes, con Hoy / Semana como filtros (antes eran páginas aparte). */
function Movimientos({ state, save }) {
  const focusId = anchorRecordId("mov");
  const batchControl = useRef(null);
  const editControl = useRef(null);
  const pageHeading = useRef(null);
  const [page, setPage] = useState(0);
  const [range, setRange] = useState(() => (focusId != null || location.hash.endsWith("#metodos-grupo") ? "mes" : "semana"));
  const ledger = activeLedger(state);
  useRecordArrival("mov", id => {
    const inMonth = (ledger?.transactions || []).some(txn => txn.id === id);
    if (!inMonth) return false;
    setRange("mes");
    setPage(0);
    return true;
  });
  const rows = useMemo(() => {
    // Recent civil-day windows span every plan book, just like Hoy. The
    // selected monthly report remains a different, explicitly chosen scope.
    const scoped = range === "hoy" ? todayTxns(state)
      : range === "semana" ? movimientosPeriodo(state,"semana")
      : (ledger?.transactions || []);
    return scoped
      .filter(txn=>!isTransfer(txn) && txn.transferLeg==null && txn.transfer_leg==null && txn.amount!=null)
      .sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))||String(b.time||"").localeCompare(String(a.time||""))||b.id-a.id);
  }, [state, ledger, range]);
  const pageSize = 40; // Batch API allows at most 41 (one anchored row + page).
  const pageCount = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  useEffect(() => { if (page !== currentPage) setPage(currentPage); }, [page, currentPage]);
  const shown = (() => {
    const sliced = rows.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
    const id = anchorRecordId("mov");
    if (currentPage !== 0 || id == null || sliced.some((txn) => txn.id === id)) return sliced;
    const extra = rows.find((txn) => txn.id === id);
    return extra ? [extra, ...sliced] : sliced;
  })();
  const prepareScopeChange = (scope = "periodo") => {
    if (!(editControl.current?.allowScopeChange() ?? true)) return false;
    if (!(batchControl.current?.preparePeriodChange(scope) ?? true)) return false;
    editControl.current?.clearScopeChange();
    return true;
  };
  const movePage = next => {
    if (next === currentPage || next < 0 || next >= pageCount || !prepareScopeChange("página")) return;
    setPage(next);
    requestAnimationFrame(() => {
      pageHeading.current?.focus({ preventScroll: true });
      pageHeading.current?.scrollIntoView({ block: "center", behavior: "instant" });
    });
  };
  const pageControls = position => pageCount > 1 ? (
    <div role="group" aria-label={`Paginación de movimientos ${position}`} className="s-moves-paging">
      <button type="button" className="s-ghost" disabled={!currentPage} onClick={() => movePage(currentPage - 1)}>Anterior</button>
      <span>Página {currentPage + 1} de {pageCount}</span>
      <button type="button" className="s-ghost" disabled={currentPage + 1 >= pageCount} onClick={() => movePage(currentPage + 1)}>Siguiente</button>
    </div>
  ) : null;

  return (
    <section className="s-card" aria-labelledby="s-moves-title">
      <header className="s-card-head">
        <h2 id="s-moves-title">Movimientos</h2>
        <div className="s-seg" role="group" aria-label="Periodo">
          {RANGES.map((option) => (
            <button
              type="button"
              key={option.id}
              className={range === option.id ? "is-on" : ""}
              aria-label={option.label}
              aria-pressed={range === option.id}
              onClick={() => {
                if (range !== option.id && prepareScopeChange()) { setRange(option.id); setPage(0); }
              }}
            >
              {option.compact || option.label}
            </button>
          ))}
        </div>
      </header>
      {rows.length ? <div ref={pageHeading} className="s-moves-scope" tabIndex={-1} role="status">
        {currentPage * pageSize + 1}–{Math.min((currentPage + 1) * pageSize, rows.length)} de {rows.length} movimientos · {RANGES.find(option => option.id === range)?.label}
        {shown.length > Math.min(pageSize, rows.length - currentPage * pageSize) ? " · incluye el movimiento enlazado" : ""}
        {pageCount > 1 ? " · edición en grupo: solo esta página" : ""}
      </div> : null}
      {pageControls("superior")}
      <BatchMethod key={ledger?.month?.id} controlRef={batchControl} rows={shown} state={state} save={save} />
      {shown.length ? (
        <TxnEditList controlRef={editControl} state={state} save={save} rows={shown} month={ledger?.month} showDate label="Movimientos del periodo" />
      ) : (
        <p className="s-empty">Nada anotado en este periodo. <a href={hrefOf("/hoy/anotar")}>Anotar un gasto →</a></p>
      )}
      {pageControls("inferior")}
      <a className="s-link" href={hrefOf("/plan/mes")}>Ver todo el mes →</a>
    </section>
  );
}

function Presupuesto({ state, save }) {
  const bars = useMemo(() => categoryBars(state), [state]);
  // Las líneas de una sola semana no son barras del mes (L2-22): se avisan aparte.
  const semanales = useMemo(() => categoryBars(state, "weekly"), [state]);
  const [editing, setEditing] = useState(false);
  const [limits, setLimits] = useState({});
  const [caps, setCaps] = useState({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [amountProblem,setAmountProblem]=useState(null);
  const errorId=useId();
  const fieldId=(id,field)=>`${errorId}-${id}-${field}`;
  const invalid=(id,field)=>amountProblem?.id===id&&amountProblem?.field===field;
  const clearAmountProblem=(id,field)=>setAmountProblem(current=>current?.id===id&&current?.field===field?null:current);
  const flagAmount=(id,field,message)=>{
    setAmountProblem({id,field,message});
    document.getElementById(fieldId(id,field))?.focus();
  };
  const saved = useMemo(() => topesGuardados(state), [state]);
  const capKey = (bar) => `${bar.group}:${bar.name.trim().toLocaleLowerCase("es")}`;
  const savedCap = (bar) => bar.nameProvisional ? null : saved.find((row) => `${row.seccion}:${row.categoria.toLocaleLowerCase("es")}` === capKey(bar)) || null;
  const capValue = (bar, field) => caps[bar.id]?.[field] ?? (savedCap(bar)?.[field] ?? "");
  const setCap = (bar, field, value) => {
    clearAmountProblem(bar.id,field);
    setCaps((current) => ({ ...current, [bar.id]: { ...current[bar.id], [field]: value } }));
  };
  const accounts = state.accounts?.rows || [];
  const cuentaValue = (bar) => caps[bar.id]?.cuentaId ?? (savedCap(bar)?.cuentaId ?? "");
  const setCuenta = (bar, value) => setCaps((current) => ({ ...current, [bar.id]: { ...current[bar.id], cuentaId: value } }));
  const accountLookup = useMemo(() => transferEvidenceLookups(state.accounts?.rows || [], []), [state.accounts?.rows]);
  const cuentaNombre = (bar) => {
    const id = savedCap(bar)?.cuentaId;
    return id == null ? null : accountLookup.accountFor({accountId:id})?.name || "cuenta por confirmar";
  };
  const porCuenta = useMemo(() => presupuestoPorCuenta(state), [state]);
  const [newLine, setNewLine] = useState({ category: "", amount: "" });
  const [detalleId, setDetalleId] = useState(null);
  const lineNames = new Set(bars.filter(bar=>!bar.nameProvisional).map((bar) => `${bar.group}:${bar.name}`));
  const free = expenseCategories(state).filter((option) => !lineNames.has(`${option.group}:${option.name}`));

  // Lo que de verdad cambió: volver a dejar el valor de antes no cuenta. Un
  // monto que no se entiende sí cuenta, para que Guardar lo revise y lo diga.
  const cambioMonto = (escrito, guardado) => {
    const { value, error } = leerMonto(escrito);
    return Boolean(error) || (value ?? 0) !== (Number(guardado) || 0);
  };
  const blocked = bar => bar.identityProvisional || bar.nameProvisional;
  const blockedDraft = bars.some(bar=>blocked(bar) && (Object.hasOwn(limits,bar.id) || Object.hasOwn(caps,bar.id)));
  const changed = bars.filter((bar) => !blocked(bar) && Object.hasOwn(limits,bar.id) && (bar.limitProvisional || cambioMonto(limits[bar.id], bar.limit)));
  const cappedBars = bars.filter((bar) => {
    if (blocked(bar)) return false;
    const edit = caps[bar.id];
    if (!edit) return false;
    const cap = savedCap(bar);
    return ["dia", "semana"].some((field) => field in edit && (cambioMonto(edit[field], cap?.[field]) || (String(edit[field]).trim() === "") !== (cap?.[field] == null)))
      || ("cuentaId" in edit && String(edit.cuentaId) !== String(cap?.cuentaId ?? ""));
  });
  const cuantos = new Set([...changed, ...cappedBars].map((bar) => bar.id)).size;
  useDraftGuard(editing && (cuantos > 0 || blockedDraft || busy));

  const cancelar = () => {
    if ((cuantos || blockedDraft) && !window.confirm(blockedDraft ? "¿Descartar los cambios sin guardar?" : `¿Descartar los cambios de ${cuantos} ${cuantos === 1 ? "límite" : "límites"} sin guardar?`)) return;
    setEditing(false);
    setLimits({});
    setCaps({});
    setAmountProblem(null);
  };

  const saveLimits = async () => {
    if (blockedDraft) return;
    // Validate literal drafts before any write and focus the precise error.
    for(const bar of changed){
      const {error}=leerMonto(limits[bar.id]);
      if(error){flagAmount(bar.id,"mes",`${bar.name} · mes: ${error}`);return;}
    }
    for(const bar of cappedBars)for(const field of ["dia","semana"]){
      if(!Object.hasOwn(caps[bar.id],field))continue;
      const {error}=leerMonto(caps[bar.id][field]);
      if(error){flagAmount(bar.id,field,`${bar.name} · ${field==="dia"?"día":"semana"}: ${error}`);return;}
    }
    setAmountProblem(null);
    const capChanges = cappedBars.map((bar) => ({ categoria: bar.name, seccion: bar.group, ...caps[bar.id] }));
    setBusy(true);
    try {
      if (changed.length || capChanges.length) {
        await save(async () => {
          // Validate the whole edit before the first write. A malformed new
          // cap must not leave other valid budget limits partially committed.
          const fail = message=>{throw Error(message);};
          const next = capChanges.length ? normalizeTopes(topesConCambios(saved,capChanges),fail,{strict:true}) : null;
          if (capChanges.length) {
            assertTopesAccounts(next,accounts,fail);
            for (const bar of cappedBars) {
              const change = caps[bar.id];
              if ("cuentaId" in change && change.cuentaId !== "" && change.cuentaId != null &&
                  String(savedCap(bar)?.cuentaId ?? "") !== String(change.cuentaId) &&
                  !accountLookup.accountFor({accountId:Number(change.cuentaId)}))
                fail("Identidad de la cuenta vinculada por confirmar");
            }
          }
          for (const bar of changed) optionalUserAmount(limits[bar.id],fail);
          let result = null;
          for (const bar of changed) result = await api.patchBudget(bar.id, { monthlyAmount: limits[bar.id] });
          if (capChanges.length) result = await api.patchSettings({ topes: next });
          return result;
        });
      }
      setEditing(false);
      setLimits({});
      setCaps({});
      setDone(cuantos ? `Guardaste ${cuantos} ${cuantos === 1 ? "límite" : "límites"}.` : "No había cambios que guardar.");
    } catch {
      // save() enseña el error.
    } finally {
      setBusy(false);
    }
  };

  const addLine = async (event) => {
    event.preventDefault();
    const [group, ...rest] = newLine.category.split(":");
    if (!group || !newLine.amount) return;
    const {error}=leerMonto(newLine.amount);
    if(error){flagAmount("new","mes",error);return;}
    setAmountProblem(null);
    setBusy(true);
    try {
      await save(() => api.createBudget({ group, name: rest.join(":"), monthlyAmount: newLine.amount }));
      setNewLine({ category: "", amount: "" });
    } catch {
      // save() enseña el error.
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="s-stack s-budget-simple">
      <Stats state={state} />
      <Senales state={state} title="Fondeo este mes" signals={senalesPresupuesto(state)} here="#/plan/presupuesto" />
      <section className="s-card" aria-labelledby="s-budget-title" id="limites-categoria">
        <header className="s-card-head">
          <h2 id="s-budget-title">Presupuesto por categoría</h2>
          {editing ? (
            <div className="s-actions-inline">
              <button type="button" className="s-ghost" disabled={busy} onClick={cancelar}>Cancelar</button>
              <BotonAccion className="s-primary" ocupado={busy} disabled={blockedDraft} onClick={saveLimits}>Guardar límites</BotonAccion>
            </div>
          ) : (
            <button type="button" className="s-ghost" onClick={() => { setDone(""); setEditing(true); }}>Editar límites</button>
          )}
        </header>
        <p className="s-hint s-topes-periodo" data-budget-period>{textoRangoTope(rangoTope("mes",state.today,state.activeMonth))}</p>
        {done ? <p className="s-done" role="status">{done}</p> : null}
        {blockedDraft ? <p className="s-hint" role="alert">Una identidad cambió durante la edición. Cancela y revisa antes de guardar.</p> : null}
        {bars.length ? (
          <ul className="s-bars">
            {bars.map((bar,index) => {
              const nivel = nivelBarra(bar);
              const cap = savedCap(bar);
              const detalle = [
                `Gastaste ${money(bar.spent)}`,
                cap?.dia != null ? `Día ${money(cap.dia)}` : null,
                cap?.semana != null ? `Semana ${money(cap.semana)}` : null,
                cuentaNombre(bar) ? `Sale de ${cuentaNombre(bar)}` : null,
              ].filter(Boolean).join(" · ");
              const canOpen = !editing && !blocked(bar);
              const isOpen = detalleId === bar.id;
              const Header = canOpen ? "button" : "div";
              const toggle = () => setDetalleId((current) => (current === bar.id ? null : bar.id));
              return (
              <li key={blocked(bar) ? `incierto:${index}:${bar.id}` : bar.id} className={bar.over ? "is-over" : ""} data-budget-category-identity={bar.identityProvisional ? "" : undefined} data-budget-category-name={bar.nameProvisional ? "" : undefined}>
                <Header className={canOpen ? "s-bars-head s-cat-toggle" : "s-bars-head"}
                  {...(canOpen ? {
                    type: "button", "aria-expanded": isOpen,
                    "aria-controls": isOpen ? `s-cat-detalle-${bar.id}` : undefined,
                    "aria-label": `${isOpen ? "Ocultar" : "Ver"} detalle de ${bar.name}`,
                    "aria-description": bar.limit > 0 ? `${textoQueda(bar.left, money)} de ${money(bar.limit)}. ${detalle}` : `${detalle}. Sin límite confirmado.`,
                    onClick: toggle,
                  } : {})}>
                  <strong>
                    <span className="s-cat-dot" style={{ background: colorCategoria(bar.name) }} aria-hidden="true" />
                    {bar.name}{bar.group === "fijo" ? <small> · fijo</small> : null}
                  </strong>
                  {blocked(bar) ? <span>Registrado {money(bar.limit)}</span> : editing ? (
                    <span className="s-actions-inline">
                      <label className="s-inline-input">
                        <span className="sr-only">Límite de {bar.name}</span>
                        $<input
                          inputMode="decimal"
                          id={fieldId(bar.id,"mes")}
                          aria-invalid={invalid(bar.id,"mes")}
                          aria-describedby={invalid(bar.id,"mes")?errorId:undefined}
                          value={limits[bar.id] ?? (bar.limit || "")}
                          onChange={(event) => { const value=event.target.value;clearAmountProblem(bar.id,"mes");setLimits((current) => ({ ...current, [bar.id]: value })); }}
                        />
                      </label>
                      <button
                        type="button"
                        className="s-icon"
                        aria-label={`Quitar ${bar.name} del presupuesto`}
                        disabled={busy}
                        onClick={() => { if (window.confirm(`¿Quitar «${bar.name}» del presupuesto? Los movimientos que ya anotaste no se borran.`)) save(() => api.deleteBudget(bar.id)).catch(() => {}); }}
                      >
                        ×
                      </button>
                    </span>
                  ) : bar.limit > 0 ? (
                    <span>
                      {bar.over ? <span className="s-problem-text">{textoQueda(bar.left, money)}</span> : textoQueda(bar.left, money)}
                      {" "}<span className="s-muted">de {money(bar.limit)}</span>
                    </span>
                  ) : (
                    <span>{money(bar.spent)} <span className="s-muted">{bar.limitProvisional ? "límite por confirmar" : "sin límite"}</span></span>
                  )}
                  {canOpen ? <DetailChevron /> : null}
                </Header>
                {!blocked(bar) && invalid(bar.id,"mes") ? <p className="s-problem" id={errorId} role="alert">{amountProblem.message}</p> : null}
                {!blocked(bar) && !bar.spendProvisional ? <div
                  className={`s-bar is-thin${nivel ? ` is-${nivel}` : ""}`}
                  role="img"
                  aria-label={bar.limitProvisional ? `${bar.name}: límite por confirmar` : bar.limit > 0 ? `${bar.name}: usaste ${expenseLimitPercentText(bar.limit,bar.spent)??(bar.pct+"%")} del límite` : `${bar.name}: sin límite`}
                >
                  <span style={{ "--llena": `${bar.pct}%` }} />
                </div> : null}
                {bar.identityProvisional ? <small className="s-muted">Identidad del límite por confirmar. No se puede editar ni quitar esta fila sin identificarla.</small> : bar.nameProvisional ? <small className="s-muted">Falta una categoría válida. <a className="s-link" href={hrefOf("/plan/presupuesto/completo")+`#budget-line-${bar.id}`}>Identificar línea →</a></small> : bar.limitProvisional ? <small className="s-muted">Monto del límite por confirmar. Edítalo para verificarlo.</small> : null}
                {editing && bar.over ? <small className="s-problem-text">Te pasaste por {money(-bar.left)}</small> : null}
                {editing && !blocked(bar) ? (
                  <span className="s-actions-inline s-topes-inputs">
                    <label className="s-inline-input">
                      <span>Día</span>
                      $<input inputMode="decimal" placeholder="—" aria-label={`Tope de día de ${bar.name}`} id={fieldId(bar.id,"dia")} aria-invalid={invalid(bar.id,"dia")} aria-describedby={invalid(bar.id,"dia")?errorId:undefined} value={capValue(bar, "dia")} onChange={(event) => setCap(bar, "dia", event.target.value)} />
                    </label>
                    <label className="s-inline-input">
                      <span>Semana</span>
                      $<input inputMode="decimal" placeholder="—" aria-label={`Tope de semana de ${bar.name}`} id={fieldId(bar.id,"semana")} aria-invalid={invalid(bar.id,"semana")} aria-describedby={invalid(bar.id,"semana")?errorId:undefined} value={capValue(bar, "semana")} onChange={(event) => setCap(bar, "semana", event.target.value)} />
                    </label>
                    <label className="s-inline-input">
                      <span>Sale de</span>
                      <select aria-label={`Cuenta de donde sale ${bar.name}`} value={cuentaValue(bar)} onChange={(event) => setCuenta(bar, event.target.value)}>
                        <option value="">Sin cuenta</option>
                        {accounts.map((a,i) => <option key={`${a.id}:${i}`} value={a.id} disabled={accountLookup.accountFor({accountId:a.id})!==a}>{a.name}{accountLookup.accountFor({accountId:a.id})!==a ? " · identidad por confirmar" : ""}</option>)}
                      </select>
                    </label>
                  </span>
                ) : (
                  <small className="s-muted">
                    {nivel === "apretado" ? <><span className="s-cerca">Cerca del límite</span>{" · "}</> : null}
                    {bar.group === "fijo" && bar.limit > 0 && bar.left === 0 ? "Completo · " : null}
                    {detalle}
                  </small>
                )}
                {!blocked(bar) && (invalid(bar.id,"dia")||invalid(bar.id,"semana")) ? <p className="s-problem" id={errorId} role="alert">{amountProblem.message}</p> : null}
                {!editing && !blocked(bar) && detalleId === bar.id ? (
                  <CategoriaDetalle id={`s-cat-detalle-${bar.id}`} categoria={bar} state={state} save={save} />
                ) : null}
              </li>
              );
            })}
          </ul>
        ) : (
          <p className="s-empty">Aún no tienes límites. Añade la primera categoría abajo.</p>
        )}
        {free.length ? (
          <form className="s-add-line" onSubmit={addLine}>
            <select aria-label="Categoría para el presupuesto" value={newLine.category} onChange={(event) => setNewLine((current) => ({ ...current, category: event.target.value }))}>
              <option value="">Añadir categoría…</option>
              {free.map((option) => (
                <option key={`${option.group}:${option.name}`} value={`${option.group}:${option.name}`}>{option.name}{option.group === "fijo" ? " (fijo)" : ""}</option>
              ))}
            </select>
            <input aria-label="Límite al mes" inputMode="decimal" placeholder="Límite al mes" id={fieldId("new","mes")} aria-invalid={invalid("new","mes")} aria-describedby={invalid("new","mes")?errorId:undefined} value={newLine.amount} onChange={(event) => {const value=event.target.value;clearAmountProblem("new","mes");setNewLine((current) => ({ ...current, amount:value }));}} />
            <button type="submit" className="s-ghost" disabled={busy || !newLine.category || !newLine.amount}>Añadir</button>
            {invalid("new","mes") ? <p className="s-problem" id={errorId} role="alert" style={{flexBasis:"100%"}}>{amountProblem.message}</p> : null}
          </form>
        ) : null}
        {semanales.length ? (
          <p className="s-hint" role="note">
            {semanales.length === 1 ? "1 límite es" : `${semanales.length} límites son`} de una sola semana y no {semanales.length === 1 ? "sale" : "salen"} aquí: {semanales.slice(0, 3).map((bar) => `${bar.name} · semana ${bar.week}`).join(", ")}{semanales.length > 3 ? ` y ${semanales.length - 3} más` : ""}. <a className="s-link" href={hrefOf("/plan/presupuesto/completo")}>Verlos en Límites por semana →</a>
          </p>
        ) : null}
        <p className="s-hint">El límite vale para todos los meses. Las líneas de ahorro y deudas están en <a className="s-link" href={hrefOf("/plan/presupuesto/completo")}>Límites por semana</a>.</p>
      </section>
      {porCuenta.some((row) => row.cuentaId != null) ? (
        <section className="s-card" aria-labelledby="s-por-cuenta-title">
          <header className="s-card-head">
            <h2 id="s-por-cuenta-title">Presupuesto por cuenta</h2>
            <span className="s-muted">De dónde sale cada parte</span>
          </header>
          <ul className="s-list">
            {porCuenta.map((row) => (
              <li key={row.cuentaId ?? "sin-cuenta"}>
                <span className="s-list-main">
                  <strong>{row.nombre}</strong>
                  <small>{row.categorias.join(", ")}</small>
                </span>
                <span className="s-list-side">
                  <strong>
                    {row.limitProvisional ? `Margen conocido ${money(row.queda)}` : row.queda < 0 ? <span className="s-problem-text">{textoQueda(row.queda, money)}</span> : textoQueda(row.queda, money)}
                    {" "}<span className="s-muted">de {money(row.limite)}</span>
                  </strong>
                  {row.saldo != null ? (
                    <small className={row.alcanza === false ? "s-problem-text" : "s-muted"}>
                      {row.saldoProvisional ? "Saldo registrado provisional" : "Saldo"} {money(row.saldo)}{row.comprometido > 0 ? ` · ${money(row.comprometido)} ya anotado a futuro` : ""}{row.alcanza == null ? " · cobertura por confirmar" : row.alcanza ? "" : " · no alcanza"}
                    </small>
                  ) : row.saldoProvisional ? <small className="s-muted">Saldo y cobertura por confirmar</small> : null}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="s-hint">En «Editar límites» puedes conectar cada categoría a la cuenta de donde saldrá el dinero.</p>
      )}
    </div>
  );
}

function Pendientes({ state, save }) {
  const rows = pendingTxns(state);
  const categories = expenseCategories(state);
  const [choice, setChoice] = useState({});
  const [omitidas, setOmitidas] = useState(() => new Set());
  // Cada fila lleva su propio «guardando»: puedes seguir con la próxima.
  const [ocupadas, setOcupadas] = useState(() => new Set());
  const ocupadasRef = useRef(new Set());
  const [done, setDone] = useState(null);
  // Con flechas, el selector cambia en cada opción que pasas: ahí se guarda al
  // salir del campo o con Enter, no a medio camino.
  const conFlechas = useRef(false);
  const ocupar = (id, si) => {
    if (si) ocupadasRef.current.add(id);
    else ocupadasRef.current.delete(id);
    setOcupadas(new Set(ocupadasRef.current));
  };

  const assign = async (txn, boton) => {
    const sugerida = boton.dataset.categoriaSugerida;
    const name = sugerida || boton.closest("li")?.querySelector("select")?.value;
    if (!name || ocupadasRef.current.has(txn.id) ||
        !categories.some(option => option.group === txn.section && option.name === name)) return;
    if (sugerida && reglaParaPendiente(txn, state.settings?.reglas, categories)?.name !== sugerida) return;
    conFlechas.current = false;
    ocupar(txn.id, true);
    setDone(null);
    try {
      // Naming an existing movement may make it count toward a debt that
      // already has a manual payment. Use the same guard as all ledger edits.
      if (!(await confirmLedgerName({
        next: name, section: txn.section, accountId: txn.accountId,
        accounts: state.accounts?.rows || [],
        txns: (state.ledger || []).flatMap(m => m.transactions || []),
        manualPayments: state.manualPayments,
      }))) return;
      suavizarBaja([boton.closest("li")]);
      await save(() => api.patchTxn(txn.id, { name }));
      setDone({ id: txn.id, texto: `Asignado a ${name}` });
    } catch {
      // save() enseña el error; la fila se queda con lo elegido y «Asignar».
    } finally {
      ocupar(txn.id, false);
    }
  };

  const remove = async (txn, boton) => {
    if (ocupadasRef.current.has(txn.id)) return;
    const proof=captureTxnDeletion(state,txn);
    if (!window.confirm(`¿Quitar «${txn.notes || "Gasto sin nota"}» de ${money(txn.amount)}?`)) return;
    suavizarBaja([boton.closest("li")]);
    ocupar(txn.id, true);
    setDone(null);
    try {
      await save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true});
    } catch {
      // save() enseña el error.
    } finally {
      ocupar(txn.id, false);
    }
  };

  return (
    <div className="s-stack s-narrow s-pendientes">
      <section className="s-card" aria-labelledby="s-pending-title">
        <header className="s-card-head">
          <h2 id="s-pending-title">Pendientes · {rows.length}</h2>
          <span className="s-muted">Gastos que anotaste sin categoría</span>
        </header>
        {/* Con Deshacer la fila vuelve: el aviso ya no sería cierto. */}
        {done && !rows.some((txn) => txn.id === done.id) ? <p className="s-done" role="status">{done.texto} · {rows.length ? `${rows.length === 1 ? "queda" : "quedan"} ${rows.length}` : "no queda ninguno"}</p> : null}
        {rows.length ? (
          <ul className="s-list s-pending">
            {rows.map((txn) => {
              const options = categories.filter((option) => option.group === txn.section);
              const ocupada = ocupadas.has(txn.id);
              const propuesta = !choice[txn.id] ? reglaParaPendiente(txn, state.settings?.reglas, categories) : null;
              const sugerida = propuesta && !omitidas.has(propuesta.clave) ? propuesta : null;
              return (
                <li key={txn.id} aria-busy={ocupada || undefined}>
                  <span className="s-date-chip">{shortDate(txn.date)}</span>
                  <span className="s-list-main">
                    <strong>{txn.notes || "Gasto sin nota"}</strong>
                    <small>{money(txn.amount, { cents: !Number.isInteger(Number(txn.amount)) })}</small>
                    {sugerida ? (
                      <span className="s-pending-suggestion">
                        <small>Por tu regla guardada</small>
                        <button type="button" className="s-ghost s-small" disabled={ocupada} data-categoria-sugerida={sugerida.name}
                          onClick={({ currentTarget }) => {
                            setChoice(current => ({ ...current, [txn.id]: sugerida.name }));
                            assign(txn, currentTarget);
                          }}>Usar {sugerida.name}</button>
                        <button type="button" className="s-ghost s-small" disabled={ocupada}
                          aria-label={`No sugerir categoría para ${txn.notes || "este gasto"} durante esta revisión`}
                          onClick={() => setOmitidas(current => new Set([...current, sugerida.clave]))}>Ahora no</button>
                      </span>
                    ) : null}
                  </span>
                  <span className="s-pending-actions">
                    {options.length ? (
                      <>
                        <select
                          aria-label={`Categoría para ${txn.notes || "el gasto"} de ${money(txn.amount)}`}
                          value={choice[txn.id] || ""}
                          disabled={ocupada}
                          onPointerDown={() => { conFlechas.current = false; }}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" && choice[txn.id]) { event.preventDefault(); assign(txn, event.currentTarget); }
                            else if (event.key !== "Tab") conFlechas.current = true;
                          }}
                          onBlur={({ currentTarget }) => { if (conFlechas.current) { conFlechas.current = false; assign(txn, currentTarget); } }}
                          onChange={(event) => {
                            const { value } = event.target;
                            setChoice((current) => ({ ...current, [txn.id]: value }));
                            if (value && !conFlechas.current) assign(txn, event.currentTarget);
                          }}
                        >
                          <option value="">Elegir…</option>
                          {options.map((option) => <option key={option.name} value={option.name}>{option.name}</option>)}
                        </select>
                        {/* Elegir ya guarda. El botón solo sale si quedó algo elegido sin guardar (falló o dijiste que no). */}
                        {choice[txn.id] && !ocupada ? <button type="button" className="s-primary s-small" onClick={({ currentTarget }) => assign(txn, currentTarget)}>Asignar</button> : null}
                      </>
                    ) : (
                      /* Sin categorías de esta sección el selector salía vacío y sin salida (B3).
                         Mismo enlace que Gasto rápido. */
                      <span className="s-pending-nocat">
                        <span className="s-muted">No tienes categorías de gastos {txn.section === "fijo" ? "fijos" : "variables"}.</span>
                        <a className="s-link" href={hrefOf("/herramientas/categorias")}>Crear categoría →</a>
                      </span>
                    )}
                    <button type="button" className="s-icon" aria-label={`Quitar ${txn.notes || "gasto"}`} disabled={ocupada} onClick={({ currentTarget }) => remove(txn, currentTarget)}>×</button>
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="s-empty">Todo tiene categoría. Nada pendiente.</p>
        )}
        <a className="s-link" href={hrefOf("/hoy/anotar")}>Anotar otro gasto →</a>
        <a className="s-link" href={`${hrefOf("/herramientas/guia")}#salud-datos`}>Salud de los datos →</a>
      </section>
    </div>
  );
}
