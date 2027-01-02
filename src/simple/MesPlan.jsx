import {reviewedPatchExpectation, captureTxnDeletion, txnDraftIdentity} from "../singleTxnDeletion.js";
import {useLedgerSelection} from "../useLedgerSelection.js";
import { LedgerCardDetail } from "./CardDetails.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { focoMovimientoAlQuitar } from "../focoAlQuitar.js";
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import BatchAccount from "../BatchAccount";
import DueCalendar from "../DueCalendar";
import { api } from "../api";
import { existingMonthForCreation } from "../planMonths.js";
import { downloadCsv, monthTxnsToRows, rowsToCsv } from "../csv";
import { fechaCorta, cuenta, hora12 } from "../format";
import { confirmLedgerName } from "../ledgerConfirm.js";
import { clearSelection, deletableIds, filterTxns, recoverBatchSelection, toggleId } from "../ledgerFilter";
import { LEDGER_MARK_LABEL, SECTIONS, TRANSFER_SECTION, resolveMonth, sectionOptions } from "../ledgerSections";
import { DateEdit, Edit, TimeEdit } from "../ui";
import { asDate, assignToBudget, isTransfer, monthLabel, sumCents, weekOf } from "../../server/finance.js";
import { anchorRecordId } from "../hashRoute.js";
import { useBajarAMovimiento, useFilasPorPartes } from "../porPartes.js";
import { confirmarMarca, suavizarBaja, useEntradaLateral } from "./movimientoFilas.js";
import { mesLegible, money } from "./simpleModel.js";
import { num } from "../../server/financePrimitives.js";
import { exactTransferCents } from "../transferEvidence.js";
import { importesPendientesHoy, importesProvisionalesHoy } from "./hoyResumen.js";
import AssistedPlanner from "./AssistedPlanner.jsx";
import { useSubmitLock } from "../useSubmitLock.js";
import { pendingDraftsForMonth } from "../../server/recurring.js";

/**
 * Mes reconstruido para el modo simple: es donde se arregla y se planifica.
 * Hace todo lo que hace la página Mes del panel completo (que sigue en #/mes,
 * con sus paneles que se pueden mover): elegir y crear meses, totales,
 * vencimientos, avisos de doble conteo, semanas, filtros, selección en grupo,
 * asignar cuenta, editar cada movimiento, transferencias, resumen por semana,
 * exportar CSV y borrar el mes.
 */

const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
const FILTERS = [{ id: "all", title: "Todo" }, ...SECTIONS, TRANSFER_SECTION];
const SPEND = [
  { id: "fijo", label: "Fijos" },
  { id: "variable", label: "Variables" },
  { id: "ahorro", label: "Ahorro" },
  { id: "deuda", label: "Pasivos" },
];

const sum = rows => sumCents(rows, txn => txn.amount);

/** Chips de filtro por sección, compartidos con Semana/Día. */
export function SectionFilterChips({ filters, sectionId, setSectionId }) {
  return (
    <div className="s-mes-filters" role="group" aria-label="Filtrar por sección">
      {filters.map((item) => (
        <button
          key={item.id}
          type="button"
          className={`s-chip${sectionId === item.id ? " is-on" : ""}`}
          aria-pressed={sectionId === item.id}
          onClick={() => setSectionId(item.id)}
        >
          {item.id === "all" ? "Todo" : item.title}
        </button>
      ))}
    </div>
  );
}

/**
 * Límite del presupuesto contra lo anotado en ESTE mes, por categoría. Usa la
 * misma regla que Límites (assignToBudget): en el mes activo lee lo que ya
 * calculó el motor; en otro mes reparte los movimientos de ese mes entre TODAS
 * las líneas, para no contar aquí lo que cubre un ahorro o una deuda.
 * Las líneas de una sola semana no salen como mensuales: van en el aviso.
 */
function planVsReal(state, txns, esActivo) {
  const lines = Object.values(state.budget || {}).flatMap((group) => group?.lines || []);
  const { spentByLine } = esActivo ? {} : assignToBudget(lines, txns);
  const rows = [];
  const semanales = [];
  for (const line of lines) {
    if (line.group !== "fijo" && line.group !== "variable") continue;
    if (line.week != null && line.week !== "") {
      semanales.push(line);
      continue;
    }
    const uncertain = line.monthlyAmount != null && line.monthlyAmount !== "" && (exactTransferCents(line.monthlyAmount) == null || line.monthlyAmount < 0);
    const limit = uncertain ? 0 : num(line.monthlyAmount);
    const spent = esActivo ? num(line.spent) : num(spentByLine.get(line.id)) / 100;
    if (!uncertain && !limit && !spent) continue;
    rows.push({ uncertain, key: `${line.group}-${line.id}`, group: line.group, name: line.name, limit, spent });
  }
  // Que un gasto tenga línea no depende de los demás gastos: aquí solo fijos y variables, como siempre.
  const sinLinea = assignToBudget(lines, txns.filter((txn) => txn.section === "fijo" || txn.section === "variable")).budgetUnplanned.rows;
  for (const row of sinLinea) rows.push({ uncertain: false, key: `sin-${row.name}`, group: "variable", name: row.name || "Sin categoría", limit: 0, spent: row.amount });
  rows.sort((a, b) => Number(b.uncertain) - Number(a.uncertain) || (b.limit > 0) - (a.limit > 0) || b.spent / (b.limit || 1) - a.spent / (a.limit || 1));
  return { rows, semanales };
}

function CreateMonth({ save, today, months, compact }) {
  const parts = String(today || "").split("-").map(Number);
  const [year, setYear] = useState(parts[0] || new Date().getFullYear());
  const [month, setMonth] = useState(parts[1] || 1);
  const [history, setHistory] = useState(false);

  const label = history ? `Hist ${monthLabel(Number(year), Number(month))}` : monthLabel(Number(year), Number(month));
  const existing = existingMonthForCreation(months, Number(year), Number(month), history ? "history" : "plan", label);

  async function submit(event) {
    event.preventDefault();
    if (existing) {
      // Ese mes ya está: se abre en vez de mostrar un error.
      window.location.hash = `#/plan/mes/${existing.id}`;
      return;
    }
    let result;
    try {
      result = await save(() => api.createMonth({ year: Number(year), month: Number(month), kind: history ? "history" : "plan" }));
    } catch {
      return; // el aviso de error ya se muestra
    }
    if (result?.createdMonthId != null) window.location.hash = `#/plan/mes/${result.createdMonthId}`;
  }

  return (
    <form className={`s-mes-create${compact ? " is-compact" : ""}`} onSubmit={submit} aria-label="Agregar mes">
      <select aria-label="Mes nuevo" value={month} onChange={(event) => setMonth(event.target.value)}>
        {MONTHS.map((item, index) => <option key={item} value={index + 1}>{item}</option>)}
      </select>
      <input aria-label="Año" type="number" min="2000" max="2100" value={year} onChange={(event) => setYear(event.target.value)} />
      <label className="s-check"><input type="checkbox" checked={history} onChange={(event) => setHistory(event.target.checked)} /> Es historial</label>
      <button type="submit" className="s-primary">{existing ? "Abrir mes" : "Agregar mes"}</button>
    </form>
  );
}

export function TxnRow({ txn, section, listId, accounts, selected, onToggle, open, onOpen, save, guard, captureDelete }) {
  const getDraftIdentity=()=>txnDraftIdentity(txn);
  const patch=(body,proof=captureDelete(txn))=>save(async()=>api.patchTxn(txn.id,body,reviewedPatchExpectation(body,await proof())),{refreshOnRejected:true});
  const name = txn.name || section.title;
  const accountName = accounts.find((row) => row.id === txn.accountId)?.name;
  return (
    <li className={`s-mrow${txn.paid === 1 ? " is-paid" : ""}${open ? " is-open" : ""}`} id={`mov-${txn.id}`} data-section={section.id} data-long-note={Boolean(txn.notes?.length>45)}>
      <div className="s-mrow-main">
        <label className="s-mrow-check">
          <input type="checkbox" checked={selected} aria-label={`Seleccionar ${name}`} onChange={onToggle} />
        </label>
        <div className="s-mrow-name">
          <Edit getDraftIdentity={getDraftIdentity}
            label={section.name}
            list={listId}
            placeholder={section.name}
            value={txn.name}
            onSave={async (value) => {
              const next = String(value || "").trim();
              const proof=captureDelete(txn);
              if (!(await guard(next, section.id, txn.accountId))) return false;
              await patch({ name: value },proof);
            }}
          />
        </div>
        <DateEdit getDraftIdentity={getDraftIdentity} className="s-mrow-date" label="Fecha" value={txn.date} onSave={(value) => patch({ date: value })} />
        <div className="s-mrow-amount">
          <Edit getDraftIdentity={getDraftIdentity} kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => patch({ amount: value })} />
        </div>
        {section.id === "fijo" ? (
          <label className="s-mrow-paid">
            <input type="checkbox" checked={txn.paid === 1} onChange={({ target, target: { checked } }) => { if (checked) confirmarMarca(target); patch({ paid: checked }).catch(()=>{}); }} />
            <span>Pagado</span>
          </label>
        ) : <span className="s-mrow-paid" aria-hidden="true" />}
        <button
          type="button"
          className="s-mrow-more"
          aria-expanded={open}
          aria-label={`${open ? "Ocultar" : "Ver"} detalles de ${name}`}
          onClick={onOpen}
        >
          {open ? "Menos" : "Más"}
        </button>
      </div>
      <div className="s-mrow-meta">
        {accountName ? <span>{accountName}</span> : null}
        {txn.time ? <span>{hora12(txn.time)}</span> : null}
        {txn.method ? <span>{txn.method}</span> : null}
        {txn.notes ? <span className="s-mrow-note">{txn.notes}</span> : null}
        {txn.ledgerMark && LEDGER_MARK_LABEL[txn.ledgerMark] ? <span className="s-pill">{LEDGER_MARK_LABEL[txn.ledgerMark]}</span> : null}
        {txn.control ? <span className={`s-pill ${txn.control.startsWith("Semana") ? "is-good" : "is-warn"}`}>{txn.control}</span> : null}
      </div>
      {open ? (
        <div className="s-mrow-detail">
          <label>
            <span>Cuenta</span>
            <select
              aria-label="Cuenta"
              value={txn.accountId ?? ""}
              onChange={async (event) => {
                const accountId = event.target.value === "" ? null : Number(event.target.value);
                const proof=captureDelete(txn);
                if (txn.name && !(await guard(txn.name, section.id, accountId))) {
                  event.target.value = txn.accountId ?? "";
                  return;
                }
                patch({ accountId },proof).catch(()=>{});
              }}
            >
              <option value="">Sin cuenta</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>{account.name}{account.kind === "tarjeta" ? " · tarjeta" : ""}</option>
              ))}
            </select>
          </label>
          <label><span>Hora</span><TimeEdit getDraftIdentity={getDraftIdentity} className="" label="Hora" value={txn.time || ""} onSave={(value) => patch({ time: value || null })} /></label>
          <label>
            <span>Método</span>
            <Edit getDraftIdentity={getDraftIdentity} label="Método de pago" list="pay-methods" placeholder="Método" value={txn.method} onSave={(value) => patch({ method: value })} />
          </label>
          <label className="is-wide">
            <span>Notas</span>
            <Edit getDraftIdentity={getDraftIdentity} label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => patch({ notes: value })} />
          </label>
          <div className="s-mrow-actions">
            {txn.control?.startsWith("Va en Semana") ? (
              <button type="button" className="s-ghost" onClick={() => patch({ week: Number(txn.control.slice(-1)) }).catch(()=>{})}>
                Mover a {txn.control.replace("Va en ", "")}
              </button>
            ) : null}
            <button
              type="button"
              className="s-ghost is-danger"
              onClick={({ currentTarget }) => {
                const proof=captureDelete(txn);
                if (!window.confirm("¿Quitar este movimiento?")) return;
                const restore = focoMovimientoAlQuitar(currentTarget);
                suavizarBaja([currentTarget.closest("li")]);
                save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true}).then(restore, () => {});
              }}
            >
              Quitar
            </button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

export function TransferRow({ txn, accounts, selected, onToggle, save, captureDelete }) {
  const getDraftIdentity=()=>txnDraftIdentity(txn);
  const patch=(body,proof=captureDelete(txn))=>save(async()=>api.patchTxn(txn.id,body,reviewedPatchExpectation(body,await proof())),{refreshOnRejected:true});
  return (
    <li className="s-mrow is-transfer" id={`mov-${txn.id}`}>
      <div className="s-mrow-main">
        <label className="s-mrow-check">
          <input type="checkbox" checked={selected} aria-label={`Seleccionar ${txn.name || "transferencia"}`} onChange={onToggle} />
        </label>
        <div className="s-mrow-name"><strong>{txn.name || "Transferencia"}</strong></div>
        <DateEdit getDraftIdentity={getDraftIdentity} className="s-mrow-date" label="Fecha" value={txn.date} onSave={(value) => patch({ date: value })} />
        <div className="s-mrow-amount">
          <Edit getDraftIdentity={getDraftIdentity} kind="number" label="Monto" placeholder="Monto" value={txn.amount} onSave={(value) => patch({ amount: value })} />
        </div>
        <span className="s-mrow-paid" aria-hidden="true" />
        <button
          type="button"
          className="s-mrow-more is-danger"
          onClick={({ currentTarget }) => {
            const proof=captureDelete(txn);
            if (!window.confirm("¿Eliminar esta transferencia (ambos lados)?")) return;
            const restore = focoMovimientoAlQuitar(currentTarget);
            suavizarBaja([currentTarget.closest("li")]);
            save(async () => api.deleteTxn(txn.id,await proof()),{refreshOnRejected:true}).then(restore, () => {});
          }}
        >
          Quitar
        </button>
      </div>
      <div className="s-mrow-meta">
        <span>{accounts.find((row) => row.id === txn.accountId)?.name || "Cuenta"}</span>
        <span className="s-pill">Transferencia</span>
      </div>
      <div className="s-mrow-detail is-inline">
        <label className="is-wide">
          <span>Notas</span>
          <Edit getDraftIdentity={getDraftIdentity} label="Notas" placeholder="Notas" value={txn.notes} onSave={(value) => patch({ notes: value })} />
        </label>
      </div>
    </li>
  );
}

/**
 * Una fila que solo se repinta si cambió ella. `acciones` es un ref: la fila
 * siempre llama a la versión de ahora sin que cada función nueva la repinte.
 */
const Fila = memo(function Fila({ txn, acciones, ...resto }) {
  return (
    <TxnRow
      txn={txn}
      onToggle={() => acciones.current.toggle(txn.id)}
      onOpen={() => acciones.current.toggleOpen(txn.id)}
      save={(action,options) => acciones.current.save(action,options)}
      captureDelete={(row)=>acciones.current.captureDelete(row)}
      guard={(...datos) => acciones.current.guard(...datos)}
      {...resto}
    />
  );
});

const SIN_CUENTAS = [];

export default function MesPlan({ state, save, route }) {
  const { all, current, ledger } = resolveMonth(state, route);
  const [query, setQuery] = useState("");
  const [sectionId, setSectionId] = useState("all");
  const [selected, setSelected, expectedFor] = useLedgerSelection(state);
  const [openIds, setOpenIds] = useState(() => new Set());
  const todayWeek = current ? weekOf(asDate(state.today), current.year, current.month) : null;
  const [weekPick, setWeekPick] = useState(null);
  const plannerLeaveGuard=useRef(null);
  const chooseWeek=next=>{if(!plannerLeaveGuard.current||plannerLeaveGuard.current())setWeekPick(next);};

  const accounts = state.accounts?.rows || SIN_CUENTAS;
  const acciones = useRef({});
  const destino = useBajarAMovimiento();
  const [, setLlegada] = useState(0); // repinta aunque la búsqueda ya estuviera vacía
  const lateral = useEntradaLateral("mes", current ? current.year * 12 + current.month : null);
  const filasListas = useFilasPorPartes(current?.id ?? null);
  // Un doble toque en «Agregar…» no crea dos filas vacías (AUD-097).
  const addLock = useSubmitLock();
  // Escribir va primero; la lista filtrada lo sigue en cuanto puede.
  const busca = useDeferredValue(query);
  const allTxns = useMemo(() => ledger?.transactions || [], [ledger]);
  const visible = useMemo(() => filterTxns(allTxns, { query: busca }).filter(txn => sectionId === "all" || (isTransfer(txn) ? sectionId === "transferencia" : txn.section === sectionId)), [allTxns, busca, sectionId]);

  useEffect(() => {
    const openFromHash = () => {
      const id = anchorRecordId("mov");
      destino.current = null;
      if (id == null || !allTxns.some((txn) => txn.id === id)) return;
      setQuery("");
      setSectionId("all");
      setWeekPick("all");
      setOpenIds((current) => {
        if (current.has(id)) return current;
        const next = new Set(current);
        next.add(id);
        return next;
      });
      destino.current = id;
      setLlegada((n) => n + 1);
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, [allTxns, destino]);
  const pendingDrafts = pendingDraftsForMonth(state, current?.id);
  const recurringRules = state.recurring || [];
  const activeRulesKey = JSON.stringify(recurringRules.filter(rule => rule.kind === "recurring" && rule.active !== false));
  useEffect(() => {
    if (!current?.id || current.kind === "history" || activeRulesKey === "[]") return;
    save(() => api.proposeRecurringDrafts({ monthId: current.id })).catch(() => { /* save muestra el error */ });
  }, [current?.id, current?.kind, activeRulesKey, save]);
  const visibleIds = useMemo(() => new Set(visible.map((txn) => txn.id)), [visible]);
  const selectedVisible = useMemo(() => [...selected].filter((id) => visibleIds.has(id)), [selected, visibleIds]);
  const { rows: plan, semanales } = useMemo(() => (ledger ? planVsReal(state, allTxns, current?.id === state.activeMonth?.id) : { rows: [], semanales: [] }), [state, ledger, allTxns, current]);

  if (!current || !ledger) {
    return (
      <div className="s-stack s-mes">
        <section className="s-card">
          <h2>Todavía no hay meses</h2>
          <p className="s-muted">Crea el primero para empezar a planificar.</p>
          <CreateMonth save={save} today={state.today} months={state.months} />
        </section>
      </div>
    );
  }

  const week = weekPick ?? "all";
  const overCount = plan.filter((row) => row.limit > 0 && row.spent > row.limit).length;
  const filtering = Boolean(busca.trim()) || sectionId !== "all";
  const methods = state.categories.filter((category) => category.group === "metodo").map((category) => category.name);
  const cardRisks = state.debts?.cardPurchasePayoffRisks || [];
  const transferRisks = state.debts?.transferPayoffRisks || [];
  const canMarkPaid = selectedVisible.some((id) => allTxns.some(row => row.id === id && row.section === "fijo" && !isTransfer(row)));

  const order = [...state.months.plan, ...state.months.history].sort((a, b) => (a.year - b.year) || (a.month - b.month));
  const at = order.findIndex((item) => item.id === current.id);
  const prev = at > 0 ? order[at - 1] : null;
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null;

  const spent = sumCents(SPEND, item => ledger[item.id]);
  const pendientes = importesPendientesHoy(allTxns);
  const provisionales = importesProvisionalesHoy(allTxns);
  const scale = Math.max(num(ledger.ingreso), spent, 1);
  const fijos = allTxns.filter((txn) => txn.section === "fijo" && !isTransfer(txn));
  const fijosPaid = fijos.filter((txn) => txn.paid === 1);
  const fijosPaidAmount = sum(fijosPaid);
  const fijosAmount = sum(fijos);

  const guard = (nextName, section, accountId) => confirmLedgerName({
    next: nextName,
    section,
    accountId,
    txns: allTxns,
    accounts,
    manualPayments: state.manualPayments,
  });
  const toggle = (id) => setSelected((prevSet) => toggleId(prevSet, id));
  const toggleOpen = (id) => setOpenIds((prevSet) => toggleId(prevSet, id));

  acciones.current = { toggle, toggleOpen, save, guard, captureDelete:row=>captureTxnDeletion(state,row) };

  const onBatchRejected = (fresh) => setSelected(old => recoverBatchSelection(old, allTxns, fresh));

  async function bulkDelete(event) {
    if (!selectedVisible.length) return;
    if (!window.confirm(`¿Quitar ${cuenta(selectedVisible.length, "movimiento", "movimientos")}?`)) return;
    const restore = focoMovimientoAlQuitar(event?.currentTarget);
    try {
      const ids = deletableIds(selectedVisible, visible);
      suavizarBaja(ids.map((id) => document.getElementById(`mov-${id}`)));
      await save(async () => api.deleteTxns(ids, await expectedFor(ids)), { onBatchRejected });
    } catch {
      return; // save() ya enseña el error; se revisa la selección al recargar
    }
    setSelected(clearSelection());
    restore();
  }

  async function bulkMarkPaid() {
    const ids = selectedVisible.filter((id) => allTxns.some(row => row.id === id && row.section === "fijo" && !isTransfer(row)));
    if (!ids.length) return;
    try {
      await save(async () => api.patchTxns(ids, { paid: true }, await expectedFor(ids)), { onBatchRejected });
    } catch {
      return; // save() conserva el aviso y reconcilia la selección.
    }
    setSelected(clearSelection());
  }

  function exportCsv() {
    const headers = ["Semana", "Sección", "Fecha", "Nombre", "Monto", "Pagado", "Método", "Notas", "Hora", "Cuenta ID"];
    downloadCsv(`mes-${current.label}.csv`, rowsToCsv(headers, monthTxnsToRows(ledger)));
  }

  async function deleteMonth() {
    if (!window.confirm(`¿Eliminar ${mesLegible(current.label)} y sus movimientos?`)) return;
    const remaining = all.filter((item) => item.id !== current.id);
    await save(() => api.deleteMonth(current.id));
    window.location.hash = remaining[0] ? `#/plan/mes/${remaining[0].id}` : "#/plan/mes";
  }

  const add = (weekNum, section) => addLock.run(() => save(() => api.createTxn({ monthId: current.id, week: weekNum, section })));
  const weeks = ledger.weeks.filter((item) => week === "all" || item.week === week);
  let quedan = filasListas;
  const primeras = (rows) => {
    const ahora = rows.slice(0, quedan);
    quedan -= ahora.length;
    return ahora;
  };

  return (
    <div className="s-stack s-mes" ref={lateral}>
      <section className="s-mes-bar" aria-label="Elegir mes">
        <a className={`s-icon-btn${prev ? "" : " is-off"}`} href={prev ? `#/plan/mes/${prev.id}` : undefined} aria-label={prev ? `Mes anterior: ${mesLegible(prev.label)}` : "No hay mes anterior"} aria-disabled={!prev}>‹</a>
        <div className="s-mes-title">
          <h2>{mesLegible(current.label)}</h2>
          <span className={`s-pill ${current.kind === "history" ? "" : "is-good"}`}>{current.kind === "history" ? "Historial" : "Plan"}</span>
        </div>
        <a className={`s-icon-btn${next ? "" : " is-off"}`} href={next ? `#/plan/mes/${next.id}` : undefined} aria-label={next ? `Mes siguiente: ${mesLegible(next.label)}` : "No hay mes siguiente"} aria-disabled={!next}>›</a>
        <select aria-label="Elegir mes" value={current.id} onChange={(event) => { window.location.hash = `#/plan/mes/${event.target.value}`; }}>
          <optgroup label="Plan">{state.months.plan.map((item) => <option key={item.id} value={item.id}>{mesLegible(item.label)}</option>)}</optgroup>
          <optgroup label="Historial">{state.months.history.map((item) => <option key={item.id} value={item.id}>{mesLegible(item.label)}</option>)}</optgroup>
        </select>
        <div className="s-mes-bar-actions">
          {todayWeek ? <a className="s-ghost" href={`#/plan/mes/${current.id}/dia/${state.today}`}>Hoy</a> : null}
          <button type="button" className="s-ghost" onClick={exportCsv}>Exportar CSV</button>
          <a className="s-ghost" href={`#/plan/mes/${current.id}/reporte`}>Reporte del mes</a>
        </div>
      </section>

      {current.kind === "history" ? <p className="s-note">Este mes es historial: los pagos sí suman.</p> : null}
      {pendingDrafts.length ? (
        <section className="s-card s-recurring-drafts" aria-label="Recurrentes por confirmar">
          <div className="s-card-head">
            <h3>Por confirmar</h3>
            <span className="s-muted">{pendingDrafts.length} recurrente{pendingDrafts.length === 1 ? "" : "s"}</span>
          </div>
          <p className="s-hint">No entran a los totales hasta que los confirmes.</p>
          <ul className="s-recurring-list">
            {pendingDrafts.map((draft) => (
              <li key={draft.id} className="s-recurring-row">
                <div>
                  <strong>{draft.displayName}</strong>
                  <span className="s-muted"> · {fechaCorta(draft.date)} · {money(draft.amount)}{!draft.name && ["fijo","variable"].includes(draft.section) ? " · Sin categoría" : ""}</span>
                  {draft.possibleRecorded ? <p className="s-hint">Hay un movimiento parecido ya registrado. Revisa antes de confirmar.</p> : null}
                </div>
                <div className="s-recurring-actions">
                  <button type="button" className="s-ghost" onClick={() => save(() => api.skipRecurringDraft(draft.id))}>Saltar</button>
                  <button type="button" className="s-primary" onClick={() => { if (!draft.possibleRecorded || window.confirm("Hay un movimiento parecido ya registrado. ¿Confirmar este recurrente como un movimiento adicional?")) save(() => api.confirmRecurringDraft(draft.id)); }}>Confirmar</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {recurringRules.length ? (
        <details className="s-card s-recurring-drafts">
          <summary className="s-recurring-summary">Plantillas y recurrentes · {recurringRules.length}</summary>
          <p className="s-hint">Pausar evita nuevas propuestas. Eliminar una regla no borra movimientos anotados.</p>
          <ul className="s-recurring-list">
            {recurringRules.map(rule => <li key={rule.id} className="s-recurring-row">
              <div><strong>{rule.name}</strong><span className="s-muted"> · {money(rule.amount)} · {rule.kind === "template" ? "Plantilla" : ({monthly:"Mensual",biweekly:"Cada 2 semanas",weekly:"Semanal"}[rule.cadence] || "Recurrente")}{rule.active === false ? " · Pausada" : ""}</span></div>
              <div className="s-recurring-actions">
                <button type="button" className="s-ghost" onClick={() => save(() => api.patchRecurring(rule.id,{active:rule.active === false}))}>{rule.active === false ? "Reactivar" : "Pausar"}</button>
                <button type="button" className="s-ghost" onClick={() => { if(window.confirm("¿Eliminar esta regla y sus borradores? Los movimientos guardados se conservan.")) save(() => api.deleteRecurring(rule.id)); }}>Eliminar regla</button>
              </div>
            </li>)}
          </ul>
        </details>
      ) : null}
      {cardRisks.length > 0 ? (
        <p className="s-note is-warn" role="status">
          Compra en tarjeta y pago de la tarjeta: {cardRisks.map((row) => row.name).join(", ")}. La compra es el gasto; el pago no lo repite.
        </p>
      ) : null}
      {transferRisks.length > 0 ? (
        <p className="s-note is-warn" role="status">
          Transferencia a tarjeta y pago de deuda: {transferRisks.map((row) => row.name).join(", ")}. Revisa que no cuentes el pago dos veces.
        </p>
      ) : null}

      <ExpandableCard className={`s-hero s-mes-hero${ledger.flow < 0 ? " is-over" : ""}`} aria-label="Totales del mes" label="totales del mes" summary={<>
        <div className="s-mes-hero-top">
          <div>
            <p className="s-eyebrow">Sobrante del mes{pendientes || provisionales ? " · provisional" : ""}</p>
            <p className="s-hero-number">{money(ledger.flow)}</p>
            <p className="s-hero-foot">Entra {money(ledger.ingreso)} · sale {money(spent)}</p>
          </div>
          {fijos.length ? (
            <div className="s-mes-paid">
              <strong>{fijosPaid.length} de {fijos.length}</strong>
              <span>fijos pagados</span>
              <small>{money(fijosPaidAmount)} de {money(fijosAmount)}</small>
            </div>
          ) : null}
        </div>
        <div className="s-mes-split" role="img" aria-label={SPEND.map((item) => `${item.label} ${money(ledger[item.id])}`).join(", ")}>
          {SPEND.map((item) => (
            <span key={item.id} className={`is-${item.id}`} style={{ width: `${(Math.max(0, num(ledger[item.id])) / scale) * 100}%` }} />
          ))}
        </div>
        <ul className="s-mes-legend">
          <li className="is-ingreso"><span>Ingreso</span><strong>{money(ledger.ingreso)}</strong></li>
          {SPEND.map((item) => (
            <li key={item.id} className={`is-${item.id}`}><span>{item.label}</span><strong>{money(ledger[item.id])}</strong></li>
          ))}
        </ul>
        {pendientes || provisionales ? <p className="s-hint">{[
          pendientes ? (pendientes === 1 ? "1 importe no numérico o sin monto no incluido" : `${pendientes} importes no numéricos o sin monto no incluidos`) : "",
          provisionales ? (provisionales === 1 ? "1 importe legado requiere revisión" : `${provisionales} importes legados requieren revisión`) : "",
        ].filter(Boolean).join(" · ")}.</p> : null}
      </>} details={<LedgerCardDetail rows={allTxns}/>}/>

      <div className="s-grid-2">
        <section className="s-card">
          <div className="s-card-head">
            <h3>Plan por categoría</h3>
            {overCount ? <span className="s-pill is-warn">{cuenta(overCount, "pasada", "pasadas")}</span> : null}
            <a className="s-link" href="#/plan/presupuesto">Editar límites vigentes →</a>
          </div>
          <p className="s-hint">{current.kind === "history"
            ? "Comparación con los límites vigentes, no es el presupuesto histórico."
            : "Los límites vigentes se comparten entre meses."}</p>
          {plan.length === 0 ? (
            <p className="s-muted">Aún no hay gastos ni límites en este mes.</p>
          ) : (
            <ul className="s-mes-plan">
              {plan.slice(0, 8).map((row) => {
                const pct = row.limit > 0 ? Math.min(100, Math.round((row.spent / row.limit) * 100)) : 0;
                const over = row.limit > 0 && row.spent > row.limit;
                return (
                  <li key={row.key} className={over ? "is-over" : ""}>
                    <div className="s-mes-plan-row">
                      <span>{row.name}</span>
                      <strong>{money(row.spent)}{row.uncertain ? <small> · Monto por confirmar</small> : row.limit > 0 ? <small> / {money(row.limit)}</small> : <small> sin límite</small>}</strong>
                    </div>
                    {row.limit > 0 ? <div className="s-bar is-thin"><span style={{ "--llena": `${pct}%` }} /></div> : null}
                  </li>
                );
              })}
            </ul>
          )}
          {semanales.length ? (
            <p className="s-muted">
              {semanales.length === 1 ? "1 límite es" : `${semanales.length} límites son`} de una sola semana y no {semanales.length === 1 ? "sale" : "salen"} aquí. <a className="s-link" href="#/plan/presupuesto/completo">Verlos en Límites por semana →</a>
            </p>
          ) : null}
          {plan.length > 8 ? <p className="s-muted">Y {plan.length - 8} más. <a className="s-link" href="#/plan/presupuesto">Ver todas en Presupuesto →</a></p> : null}
        </section>
        <section className="s-card">
          <div className="s-card-head">
            <h3>Vencimientos</h3>
            <a className="s-link" href="#/metas/proximos">Ver próximos →</a>
          </div>
          <div className="s-legacy s-legacy-inline"><DueCalendar state={state} save={save} current={current} /></div>
        </section>
      </div>

      <section className="s-card s-mes-ledger" aria-label="Registro de movimientos">
        <div className="s-card-head">
          <h3>Movimientos</h3>
          <span className="s-muted" role="status">{filtering ? `${visible.length} de ${allTxns.length}` : `${allTxns.length} en el mes`}</span>
        </div>

        <nav className="s-seg s-mes-weeks" aria-label="Semanas del mes">
          <button type="button" className={week === "all" ? "is-on" : ""} aria-pressed={week === "all"} onClick={() => chooseWeek("all")}>Todo el mes</button>
          {ledger.weeks.map((item) => (
            <button
              key={item.week}
              type="button"
              className={week === item.week ? "is-on" : ""}
              aria-pressed={week === item.week}
              onClick={() => chooseWeek(item.week)}
            >
              Semana {item.week}{todayWeek === item.week ? " · hoy" : ""}
              <small>{fechaCorta(item.from)} · {money(item.flow)}</small>
            </button>
          ))}
        </nav>

        <AssistedPlanner state={state} save={save} month={current} week={week} setWeek={setWeekPick} leaveGuard={plannerLeaveGuard} />
        <div className="s-mes-tools">
          <input type="search" aria-label="Buscar movimientos" placeholder="Buscar nombre, nota, monto…" value={query} onChange={(event) => setQuery(event.target.value)} />
          <SectionFilterChips filters={FILTERS} sectionId={sectionId} setSectionId={setSectionId} />
        </div>

        <div className={`s-mes-select${filtering && !selectedVisible.length ? " is-filtro" : ""}`} role="toolbar" aria-label="Acciones en grupo">
          {selectedVisible.length ? (
            <>
              <strong>{cuenta(selectedVisible.length, "seleccionado", "seleccionados")}</strong>
              {canMarkPaid ? <button type="button" className="s-ghost" onClick={bulkMarkPaid}>Marcar pagado</button> : null}
              <button type="button" className="s-ghost is-danger" onClick={bulkDelete}>Quitar</button>
              <button type="button" className="s-link-btn" onClick={() => setSelected(clearSelection())}>Limpiar</button>
            </>
          ) : (
            <button type="button" className="s-link-btn" onClick={() => setSelected(new Set(visible.map((txn) => txn.id)))} disabled={!visible.length}>
              {/* Corto con filtro: junto a «Quitar filtros» tiene que caber en una línea a 320 px. */}
              {filtering ? `Seleccionar ${visible.length}` : `Seleccionar los ${visible.length} visibles`}
            </button>
          )}
          {/* En esta fila, que siempre está: un aviso aparte empujaba la lista al filtrar. */}
          {filtering ? <button type="button" className="s-link-btn" onClick={() => { setQuery(""); setSectionId("all"); }}>Quitar filtros</button> : null}
        </div>
        <BatchAccount embedded key={current.id} rows={visible.filter((txn) => selected.has(txn.id))} accounts={accounts} save={save} />

        {weeks.map((item) => {
          const weekVisible = visible.filter((txn) => txn.week === item.week);
          const weekFlow = weekVisible.filter((txn) => !isTransfer(txn));
          const weekTransfers = weekVisible.filter(isTransfer);
          if (filtering && weekVisible.length === 0) return null;
          const empty = weekVisible.length === 0;
          return (
            <section className="s-mes-week" key={item.week} aria-label={`Semana ${item.week}`}>
              <header className="s-mes-week-head">
                <div>
                  <h4>Semana {item.week}{todayWeek === item.week ? <span className="s-pill is-good">Hoy</span> : null}</h4>
                  <small>{fechaCorta(item.from)} – {fechaCorta(item.to)}</small>
                </div>
                <div className="s-mes-week-flow">
                  <span>Sobrante</span>
                  <strong className={item.flow < 0 ? "is-bad" : ""}>{money(item.flow)}</strong>
                </div>
                <a className="s-link" href={`#/plan/mes/${current.id}/semana/${item.week}`}>Abrir semana →</a>
              </header>

              {empty && !filtering ? (
                <div className="s-mes-empty">
                  <p>Semana vacía. Empieza por los ingresos.</p>
                  <button type="button" className="s-primary" onClick={() => add(item.week, "ingreso")} disabled={addLock.busy}>Agregar ingreso</button>
                </div>
              ) : (
                <>
                  {SECTIONS.map((section) => {
                    if (sectionId !== "all" && sectionId !== section.id) return null;
                    const rows = weekFlow.filter((txn) => txn.section === section.id);
                    if (!rows.length) return null;
                    const listId = `s-${section.id}-w${item.week}`;
                    const total = sum(rows);
                    return (
                      <div className={`s-mes-block is-${section.id}`} key={section.id}>
                        <div className="s-mes-block-head">
                          <h5>{section.title}</h5>
                          <span>{money(total)}</span>
                        </div>
                        <ul className="s-mrows">
                          {primeras(rows).map((txn) => (
                            <Fila
                              key={txn.id}
                              txn={txn}
                              section={section}
                              listId={listId}
                              accounts={accounts}
                              selected={selected.has(txn.id)}
                              open={openIds.has(txn.id)}
                              acciones={acciones}
                            />
                          ))}
                        </ul>
                        {!filtering ? (
                          <button type="button" className="s-link-btn s-mes-add" onClick={() => add(item.week, section.id)} disabled={addLock.busy}>+ Agregar a {section.title.toLowerCase()}</button>
                        ) : null}
                        <datalist id={listId}>{sectionOptions(state, section).map((option) => <option key={option} value={option} />)}</datalist>
                      </div>
                    );
                  })}
                  {(sectionId === "all" || sectionId === "transferencia") && weekTransfers.length ? (
                    <div className="s-mes-block is-transferencia">
                      <div className="s-mes-block-head">
                        <h5>Transferencias</h5>
                        <span className="s-muted">No suman al sobrante, solo mueven saldos</span>
                      </div>
                      <ul className="s-mrows">
                        {primeras(weekTransfers).map((txn) => (
                          <TransferRow key={txn.id} txn={txn} accounts={accounts} selected={selected.has(txn.id)} onToggle={() => toggle(txn.id)} save={save} captureDelete={row=>captureTxnDeletion(state,row)} />
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {!filtering ? (
                    <div className="s-mes-addrow">
                      <span className="s-muted">Agregar:</span>
                      {SECTIONS.filter((section) => !weekFlow.some((txn) => txn.section === section.id)).map((section) => (
                        <button key={section.id} type="button" className="s-chip" onClick={() => add(item.week, section.id)} disabled={addLock.busy}>{section.title}</button>
                      ))}
                      {accounts.length >= 2 ? <a className="s-chip" href="#/patrimonio#transferencia">Transferencia</a> : null}
                    </div>
                  ) : null}
                </>
              )}
            </section>
          );
        })}
        {filtering && visible.length === 0 ? <p className="s-muted">Sin coincidencias.</p> : null}
        <datalist id="pay-methods">{methods.map((method) => <option key={method} value={method} />)}</datalist>
      </section>

      <section className="s-card" aria-label="Resumen por semana">
        <h3>Por semana</h3>
        <div className="s-mes-table" role="table" aria-label="Resumen por semana">
          <div className="s-mes-tr s-th" role="row">
            <span role="columnheader">Semana</span>
            <span role="columnheader">Ingreso</span>
            {SPEND.map((item) => <span key={item.id} role="columnheader">{item.label}</span>)}
            <span role="columnheader">Sobrante</span>
          </div>
          {ledger.weeks.map((item) => (
            <div className="s-mes-tr" role="row" key={item.week}>
              <a role="cell" href={`#/plan/mes/${current.id}/semana/${item.week}`}>Semana {item.week}</a>
              <span role="cell" data-label="Ingreso">{money(item.ingreso)}</span>
              {SPEND.map((sp) => <span key={sp.id} role="cell" data-label={sp.label}>{money(item[sp.id])}</span>)}
              <strong role="cell" data-label="Sobrante" className={item.flow < 0 ? "is-bad" : ""}>{money(item.flow)}</strong>
            </div>
          ))}
          <div className="s-mes-tr is-total" role="row">
            <strong role="cell">Total</strong>
            <span role="cell" data-label="Ingreso">{money(ledger.ingreso)}</span>
            {SPEND.map((sp) => <span key={sp.id} role="cell" data-label={sp.label}>{money(ledger[sp.id])}</span>)}
            <strong role="cell" data-label="Sobrante" className={ledger.flow < 0 ? "is-bad" : ""}>{money(ledger.flow)}</strong>
          </div>
        </div>
      </section>

      <section className="s-card s-soft" aria-label="Gestionar meses">
        <h3>Otro mes</h3>
        <CreateMonth save={save} today={state.today} months={state.months} compact />
        <div className="s-mes-manage">
          <a className="s-link" href={`#/mes/${current.id}`} data-salir-del-marco="">Vista clásica con paneles movibles →</a>
          <button type="button" className="s-ghost is-danger" onClick={deleteMonth}>Eliminar {mesLegible(current.label)}</button>
        </div>
      </section>
    </div>
  );
}
