import { CardDetailRows,moneyRecorded } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import KpiRows from "../simple/KpiRows.jsx";
import { leerAprPorcentaje, aprPorcentaje } from "../../server/fieldParsers.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import "./pasivos.css";
import { PlanButton } from "../PaymentPlan";
import PagarButton from "../PagoDeuda";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { api } from "../api";
import { aprInput, fecha, money, pct, statusIsOk, statusText, cuenta } from "../format";
import EmptyState from "../EmptyState";
import TableWorkspace from "../TableWorkspace";
import { DateEdit, Edit, formatPayoff } from "../ui";
import { doubleCountConfirmMessage } from "../../server/validation.js";
import { isDuplicateDebt, debtProgress, owedNow, nextDueDebt, deadlineNote, paymentsTotal } from "../deudasStats.js";
import { anchorRecordId } from "../hashRoute.js";
import { actualMonth, actualTotal, actualPercent, recordedGap, payAmbiguous, overdueDisplay, overdueEvidenceReview, overdueEvidenceText, interestMonthDisplay, ambiguousPaymentText } from "../debtPaymentDisplay.js";
import { DeudaSaldoSugerido, TarjetaIntereses } from "../DeudaSaldoSugerido.jsx";
import { useSubmitLock } from "../useSubmitLock.js";
import { deleteDebtConfirmMessage, pendingPlansOfDebt } from "../../server/deletedDebtPayments.js";

const COL_CREDITORS = [
  { id: 'name', label: 'Acreedor', width: 188, required: true, pin: 'start' },
  { id: 'balance', label: 'Balance', width: 106 },
  { id: 'apr', label: 'APR %', width: 88 },
  { id: 'min', label: 'Mínimo', width: 88 },
  { id: 'day', label: 'Día', width: 88 },
  { id: 'month', label: 'Este mes', width: 88 },
  { id: 'paid', label: 'Pagado total', width: 96 },
  { id: 'status', label: 'Estado', width: 96 },
  { id: 'months', label: 'Meses atraso', width: 104 },
  { id: 'overdue', label: 'Atrasado', width: 112 },
  { id: 'actions', label: 'Acciones', width: 168, required: true, pin: 'end' },
];
const COL_MANUAL_PAYMENTS = [
  { id: 'name', label: 'Deuda', width: 200, required: true, pin: 'start' },
  { id: 'date', label: 'Fecha', width: 150 },
  { id: 'amount', label: 'Monto', width: 120 },
  { id: 'notes', label: 'Notas', width: 240 },
  { id: 'actions', label: 'Acciones', width: 98, required: true, pin: 'end' },
];

function namePaidInMes(state, name) {
  const target = String(name || "").trim();
  if (!target) return false;
  const debt = (state.debts?.rows || []).find((row) => row.name === target);
  if (debt && Number(debt.paidViaMes) > 0) return true;
  for (const month of state.ledger || []) {
    for (const week of month.weeks || []) {
      for (const txn of week.items || []) {
        if (txn.section === "transferencia") continue;
        if ((txn.name || "") === target && Number(txn.amount)) return true;
      }
    }
  }
  return false;
}

/** Cuántos meses lleva sin pagarse. Editable siempre: el ciclo solo ve un mes. */
function MesesAtrasoCell({ debt, save }) {
  const saldada = debt.currentBalance != null && debt.currentBalance <= 0;
  return (
    <span className="deudas-dinero-atrasado">
      <Edit
        kind="number"
        label={`Meses atrasados de ${debt.name}`}
        placeholder={saldada ? "—" : "0"}
        value={debt.overdueMonths}
        onSave={(value) => save(() => api.patchDebt(debt.id, { overdueMonths: value }))}
      />
      {debt.overdueMonths == null && debt.monthsOverdue ? (
        <span className="deudas-dinero-dias muted" title="Calculado con la fecha límite de este mes">calculado</span>
      ) : null}
    </span>
  );
}

/** Primary: monto atrasado editable (override). Days stay secondary. */
function DineroAtrasadoCell({ debt, save }) {
  if (!debt.overdue) {
    return <span className="muted">{debt.overdueProvisional ? "Por confirmar" : "—"}</span>;
  }
  return (
    <span className="deudas-dinero-atrasado">
      <Edit
        kind="number"
        label={`Dinero atrasado de ${debt.name}`}
        placeholder={debt.overdueAmount == null && debt.overdueOverride == null ? "Por confirmar" : ""}
        value={debt.overdueAmount}
        onSave={(value) => save(() => api.patchDebt(debt.id, { overdueOverride: value }))}
      />
      {debt.overdueProvisional ? <small className="caution-text">Por confirmar</small> : null}
      {debt.monthsOverdue > 1 ? (
        <span className="deudas-dinero-dias muted">{debt.monthsOverdue} meses</span>
      ) : debt.daysOverdue != null ? (
        <span className="deudas-dinero-dias muted">{debt.daysOverdue} d</span>
      ) : null}
    </span>
  );
}

function CreditorDetail({ debt, save, today, state }) {
  const offerNote = deadlineNote(debt.settlementDeadline, today);
  return (
    <div className="credit-detail" role="group" aria-label={`Detalle de ${debt.name}`}>
      <DeudaSaldoSugerido debt={debt} state={state} save={save} />
      <dl className="credit-facts">
        <div><dt>Próximo vencimiento</dt><dd>{fecha(debt.nextDue)}</dd></div>
        <div><dt>Interés al mes</dt><dd>{debt.monthlyInterest == null ? "Por confirmar" : money(debt.monthlyInterest)}</dd></div>
        <div><dt>Saldo tras pagos</dt><dd>{money(debt.balanceAfter)}{debt.balanceProvisional ? <small className="muted"> · Por confirmar</small> : null}</dd></div>
        <div><dt>Pagado efectivo</dt><dd>{money(actualTotal(debt))}{actualPercent(debt) != null ? ` · ${pct(actualPercent(debt), 1)}` : ""}</dd></div>
        <div><dt>{debt.payoffBasis === "mínimo" ? "Plazo pagando el mínimo" : debt.payoffBasis === "pago del mes" ? "Plazo con el pago del mes" : "Plazo por confirmar"}</dt><dd>{formatPayoff(debt.monthsToPayoff)}{typeof debt.monthsToPayoff === "number" ? " meses" : ""}</dd></div>
        <div><dt>Interés proyectado</dt><dd>{debt.projectedInterest == null ? "Por confirmar" : money(debt.projectedInterest)}</dd></div>
        <div><dt>Turno por interés (avalancha)</dt><dd>{debt.avalancheRank ?? "—"}</dd></div>
        <div><dt>Turno por saldo (bola de nieve)</dt><dd>{debt.snowballRank ?? "—"}</dd></div>
      </dl>
      {overdueEvidenceReview(debt) ? <p className="credit-alert" role="status">{overdueEvidenceText}</p> : null}
      {payAmbiguous(debt) ? <p className="credit-alert" role="status">Hay pagos de este nombre sin acreedor inequívoco. Los importes efectivos solo incluyen pagos asignados; revisa los movimientos antes de repetir un pago.</p> : null}
      {recordedGap(debt) > 0 ? <p className="hint">{money(recordedGap(debt))} registrado sin confirmar · no suma a lo pagado.</p> : null}
      {Number(debt.scheduledPaidInDueMonth) > 0 ? <p className="hint">Programado para el vencimiento: {money(debt.scheduledPaidInDueMonth)} · aún no pagado.</p> : null}
      {debt.overdue && (
        <p className="credit-alert">
          Venció el {fecha(debt.arrearsDue||debt.cycleDue)} · {debt.daysOverdue ?? "—"} días de atraso ·
          {debt.monthsOverdue > 1 ? ` ${debt.monthsOverdue} meses sin pagar ·` : ""}
          {" "}Abonado en el ciclo {money(debt.paidInCycle)}
          {debt.overdueOverride != null ? " · Atraso ajustado manualmente" : ""}
        </p>
      )}
      {debt.previousCycleUnconfirmed ? <p className="credit-alert" role="status">Ciclo anterior por confirmar. Revisa el estado de cuenta y anota los meses de atraso; no se inventa un importe.</p> : null}
      {offerNote && <p className="credit-alert" role="status">{offerNote} Oferta: {money(debt.settlementOffer)}.</p>}
      <h3>Datos y cobranza</h3>
      <div className="credit-fields">
          <label>Tipo
            <Edit label={`Tipo de ${debt.name}`} placeholder="Tipo" value={debt.debtType} onSave={(value) => save(() => api.patchDebt(debt.id, { debtType: value }))} />
          </label>
          <label>Balance original
            <Edit kind="number" label={`Balance original de ${debt.name}`} placeholder="Balance original" value={debt.originalBalance} onSave={(value) => save(() => api.patchDebt(debt.id, { originalBalance: value }))} />
          </label>
          <label>Estado
            <Edit label={`Estado de ${debt.name}`} placeholder="Estado" value={debt.status} onSave={(value) => save(() => api.patchDebt(debt.id, { status: value }))} />
          </label>
          <label>En cobranza
            <select className="edit" aria-label={`Colección de ${debt.name}`} value={debt.inCollection || ""} onChange={({ target: { value } }) => save(() => api.patchDebt(debt.id, { inCollection: value }))}>
              <option value="">¿En cobranza?</option>
              <option value="No">No</option>
              <option value="Sí">Sí</option>
            </select>
          </label>
          <label>Agencia
            <Edit label={`Agencia de ${debt.name}`} placeholder="Agencia" value={debt.collector} onSave={(value) => save(() => api.patchDebt(debt.id, { collector: value }))} />
          </label>
          <label>Oferta ($)
            <Edit label={`Oferta de ${debt.name}`} kind="number" placeholder="Oferta $" value={debt.settlementOffer} onSave={(value) => save(() => api.patchDebt(debt.id, { settlementOffer: value }))} />
          </label>
          <label>Fecha límite
            <DateEdit required={false} label={`Fecha límite de oferta de ${debt.name}`} value={debt.settlementDeadline || ""} onSave={(value) => save(() => api.patchDebt(debt.id, { settlementDeadline: value }))} />
          </label>
          <label>Decisión
            <Edit label={`Decisión de ${debt.name}`} placeholder="Decisión" value={debt.decision} onSave={(value) => save(() => api.patchDebt(debt.id, { decision: value }))} />
          </label>
          <label className="credit-notes">Notas
            <Edit label={`Notas de ${debt.name}`} placeholder="Añadir nota" value={debt.notes} onSave={(value) => save(() => api.patchDebt(debt.id, { notes: value }))} />
          </label>
      </div>
      <button className="danger" type="button" onClick={() => {
        if (window.confirm(deleteDebtConfirmMessage(debt.name, pendingPlansOfDebt(state?.plans?.rows, debt.name).length))) save(() => api.deleteDebt(debt.id));
      }}>Quitar acreedor</button>
    </div>
  );
}

export default function Deudas({ state, save }) {
  // Un doble toque en «Agregar pago suelto» no crea dos pagos vacíos (AUD-097).
  const addLock = useSubmitLock();
  const {powerhouse}=useMaster();
  const CreditGrid=powerhouse?"div":Fragment;
  const [narrow,setNarrow]=useState(()=>typeof window!=="undefined"&&window.matchMedia("(max-width:850px)").matches);
  useEffect(()=>{const q=window.matchMedia("(max-width:850px)");const change=()=>setNarrow(q.matches);q.addEventListener("change",change);return()=>q.removeEventListener("change",change)},[]);
  const [name, setName] = useState("");
  const debts = state.debts;
  const missingBalances = debts.rows.filter((debt) => debt.currentBalance == null).length;
  const progress = debtProgress(debts.rows);
  const nextDue = nextDueDebt(debts.rows, state.today, state.upcoming?.dueRows || state.upcoming?.rows);
  const loosePaid = paymentsTotal(state.manualPayments);
  const pendingName = useRef(null);
  const expandedRow = useRef(null);
  const [opened, setOpened] = useState(() => anchorRecordId("deuda"));
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (!pendingName.current) return;
    const created = debts.rows.find(row => row.name === pendingName.current);
    if (!created) return;
    if (opened !== created.id) {
      setOpened(created.id);
      return;
    }
    pendingName.current = null;
    const row = expandedRow.current;
    const target = row?.querySelector('[data-col="balance"] input') || row?.querySelector(".credit-toggle");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [debts.rows, opened]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  function resetFilters() {
    setQuery("");
    setStatusFilter("all");
  }
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState("original");
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(Boolean(adding && name.trim()) || busy);
  useEffect(() => {
    const openFromHash = () => {
      const id = anchorRecordId("deuda");
      if (id == null) return;
      setQuery("");
      setStatusFilter("all");
      setOpened(id);
      window.requestAnimationFrame(() => {
        document.getElementById(`deuda-${id}`)?.scrollIntoView({ block: "center" });
      });
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);
  const visibleDebts = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("es");
    const rows = (debts.rows || []).filter(debt => {
      if (q && !String(debt.name || "").toLocaleLowerCase("es").includes(q)) return false;
      if (statusFilter === "overdue") return debt.overdue;
      if (statusFilter === "incomplete") return debt.incomplete;
      if (statusFilter === "collection") return ["Sí", "Si"].includes(debt.inCollection);
      if (statusFilter === "paid") return debt.paymentStatus === "Pagado ✓";
      if (statusFilter === "pending") return !debt.overdue && debt.paymentStatus === "Pendiente";
      if (statusFilter === "partial") return debt.paymentStatus === "Pago parcial";
      if (statusFilter === "liquidated") return debt.paymentStatus === "Liquidada";
      return true;
    });
    const numericDesc = (a,b,key) => Number(b[key] ?? -Infinity) - Number(a[key] ?? -Infinity);
    if (sort === "balance") rows.sort((a,b) => numericDesc(a,b,"currentBalance"));
    if (sort === "apr") rows.sort((a,b) => numericDesc(a,b,"apr"));
    if (sort === "name") rows.sort((a,b) => String(a.name || "").localeCompare(String(b.name || ""),"es"));
    return rows;
  }, [debts.rows, query, statusFilter, sort]);
  const selectedDebt=visibleDebts.find(debt=>debt.id===opened);
  const selectedPending=powerhouse&&selectedDebt
    ? nextDueDebt([selectedDebt], state.today, (state.upcoming?.dueRows || state.upcoming?.rows)?.filter(row=>row.id===selectedDebt.id))
    : null;
  const inspectorRef=useRef(null);
  useEffect(()=>{if(powerhouse&&opened&&window.matchMedia("(max-width: 850px)").matches){requestAnimationFrame(()=>inspectorRef.current?.scrollIntoView({block:"start"}));}},[opened,powerhouse]);
  const traffic = useMemo(() => {
    const rows = debts.rows || [];
    let paid = 0;
    let pending = 0;
    let partial = 0;
    let liquidated = 0;
    for (const debt of rows) {
      const status = debt.paymentStatus || "";
      if (status === "Pagado ✓") paid += 1;
      else if (status === "Pago parcial") partial += 1;
      else if (status === "Liquidada") liquidated += 1;
      else if (!debt.overdue && status === "Pendiente") pending += 1;
    }
    return {
      paid,
      pending,
      partial,
      liquidated,
      incomplete: debts.incomplete || 0,
      collection: debts.collections?.count || 0,
      overdue: debts.overdueCount || 0,
    };
  }, [debts]);

  return (
    <main className="tower deudas-tower">
      <header className="tower-head">
        <h1>{powerhouse?"Acreedores y pagos":"Pasivos"}</h1>
        <a href="#/proximos">Ver vencimientos →</a>
      </header>
      <WorkflowBar />
      <PanelWorkspace page="pasivos" title="Vista de pasivos">
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
          <div role="group" className="liability-stats" aria-label="Indicadores de pasivos">
            <ExpandableCard as="div" label="saldo total" summary={<dl><dt>Saldo total{debts.rows.some(row=>row.balanceProvisional) ? " · provisional" : ""}{missingBalances ? ` · faltan ${cuenta(missingBalances, "saldo", "saldos")}` : ""}</dt><dd>{money(debts.totalBalance)}</dd></dl>} details={<CardDetailRows rows={debts.rows.map(row=>[row.name,`${moneyRecorded(row.owedAfterPayments ?? row.currentBalance)}${row.balanceProvisional?" · Por confirmar":""}`])} note="Lo que se debe tras los pagos ya anotados."/>}/>
            {/* Mismo mínimo que el encabezado (L2-23): solo deudas con saldo; las saldadas no piden pago. */}
            <ExpandableCard as="div" label="mínimos al mes" summary={<dl><dt>Mínimos al mes{debts.activeTotalMin != null && debts.activeTotalMin !== debts.totalMin ? " · solo deudas con saldo" : ""}</dt><dd>{money(debts.activeTotalMin ?? debts.totalMin)}</dd></dl>} details={<CardDetailRows rows={debts.rows.filter(row=>row.currentBalance>0).map(row=>[row.name,moneyRecorded(row.minPayment)])} note="Mínimos de deudas con saldo, como el encabezado."/>}/>
            <ExpandableCard as="div" label="pagado este mes" summary={<dl><dt>Pagado este mes</dt><dd>{money(actualMonth(debts))}</dd>{recordedGap(debts, "month") > 0 ? <small className="muted">{money(recordedGap(debts, "month"))} registrado sin confirmar</small> : null}</dl>} details={<CardDetailRows rows={debts.rows.map(row=>[row.name,`${moneyRecorded(actualMonth(row))}${recordedGap(row,"month")>0?" · pagos por confirmar":""}`])} note="Pagos confirmados del mes, separados de registros pendientes."/>}/>
            <ExpandableCard as="div" label="interés al mes" summary={<dl><dt>Interés al mes</dt><dd>{interestMonthDisplay(debts)}</dd></dl>} details={<CardDetailRows rows={debts.rows.map(row=>[row.name,moneyRecorded(row.monthlyInterest)])} note="Interés mensual registrado/estimado; datos incompletos no son cero."/>}/>
            {nextDue && <ExpandableCard as="div" label="próximo pago pendiente" summary={<dl><dt>Próximo pago pendiente · {nextDue.days === 0 ? "hoy" : nextDue.days === 1 ? "mañana" : `en ${nextDue.days} días`}</dt><dd>{nextDue.name}{nextDue.amount != null ? ` · ${money(nextDue.amount,{digits:2})}` : " · importe por confirmar"}{nextDue.sameDay > 1 ? ` y ${nextDue.sameDay - 1} más` : ""}</dd></dl>} details={<CardDetailRows rows={nextDue?[[nextDue.name,moneyRecorded(nextDue.amount)],["Fecha",fecha(nextDue.date)],["Vencimientos ese día",nextDue.sameDay]]:[]} href="#/proximos"/>}/>}
            {progress.share != null && <ExpandableCard as="div" label="avance pagado" summary={<dl><dt>Ya pagado de lo original · {cuenta(progress.counted, "deuda", "deudas")}</dt><dd>{pct(progress.share, 0)} · {money(progress.paid)}</dd></dl>} details={<CardDetailRows rows={debts.rows.filter(row=>row.originalBalance>0&&row.currentBalance!=null).map(row=>[row.name,`Original ${moneyRecorded(row.originalBalance)} · debes ${moneyRecorded(owedNow(row))}`])} note="Comparación con los saldos originales registrados."/>}/>}
            <ExpandableCard as="div" className={traffic.overdue?"caution-text":""} label="atrasado" summary={<dl><dt>Atrasado · {traffic.overdue}{debts.overdueMonthsMax > 1 ? ` · hasta ${debts.overdueMonthsMax} meses` : ""}</dt><dd>{overdueDisplay(debts).value}</dd></dl>} details={<CardDetailRows rows={debts.rows.filter(row=>row.overdue||row.overdueProvisional).map(row=>[row.name,row.overdueProvisional?"Por confirmar":moneyRecorded(row.overdueAmount)])} note="Atrasos registrados o ajustados, no pagos realizados." href="#/proximos"/>}/>
          </div>
          {traffic.incomplete > 0 && <p className="hint deudas-incomplete">{cuenta(traffic.incomplete, "acreedor tiene", "acreedores tienen")} datos por completar. <button type="button" className="ghost" onClick={() => { setStatusFilter("incomplete"); setFiltersOpen(true); }}>Ver incompletos</button></p>}
          <TarjetaIntereses state={state} />
        </WorkspacePanel>
        <WorkspacePanel id="creditors" label="Acreedores" minSpan={6}>
          {ambiguousPaymentText(debts) ? <p className="hint caution-text" role="status">{ambiguousPaymentText(debts)}</p> : null}
          <div className="credit-title">
            <h2>Acreedores <span aria-live="polite">{visibleDebts.length === debts.rows.length ? debts.rows.length : `${visibleDebts.length} de ${debts.rows.length}`}</span></h2>
            <button type="button" disabled={busy} aria-expanded={adding} onClick={() => setAdding(!adding)}>
              {adding ? "Cancelar" : "+ Acreedor"}
            </button>
          </div>
          {adding && (
            <form className="credit-create" onSubmit={async event => {
              event.preventDefault();
              const next = name.trim();
              if (!next || busy) return;
              setBusy(true);
              try {
                pendingName.current = next;
                await save(() => api.createDebt({ name: next }));
                setName("");
                resetFilters();
                setAdding(false);
              } catch {
                pendingName.current = null;
                // App displays the save error. Keep the form and entered name available.
              } finally {
                setBusy(false);
              }
            }}>
              <input className="edit" autoFocus aria-label="Nombre de la deuda nueva" placeholder="Nombre del acreedor" value={name} onChange={event => setName(event.target.value)} />
              <button disabled={!name.trim() || busy || isDuplicateDebt(debts.rows, name)} type="submit">Agregar deuda</button>
              {isDuplicateDebt(debts.rows, name) && <p className="hint guard-hint" role="status">Ya tienes un acreedor llamado así. Usa otro nombre o ábrelo en la lista.</p>}
            </form>
          )}
      {debts.rows.length === 0 ? (
        <EmptyState
          title="Sin deudas aún"
          body="Usa «+ Acreedor» para registrar tu primera deuda."
          actionHref="#/presupuesto"
          actionLabel="Ir a Presupuesto"
          secondaryHref="#/simulador"
          secondaryLabel="Ver Simulador"
        />
      ) : (
      <CreditGrid {...(powerhouse?{className:selectedDebt?"pat-credit-grid has-inspector":"pat-credit-grid"}:{})}>
      <TableWorkspace id="creditors" title="Listado de acreedores" columns={COL_CREDITORS} toolbar={<>
          <input className="edit" type="search" placeholder="Buscar acreedor…" aria-label="Buscar acreedor" value={query} onChange={event => setQuery(event.target.value)} />
          <button type="button" className="ghost credit-filters" aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(!filtersOpen)}>
            Filtros{statusFilter !== "all" || sort !== "original" ? " •" : ""}
          </button>
          <select className={filtersOpen ? "edit" : "edit credit-fold"} aria-label="Filtrar acreedores" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            <option value="all">Todos los estados</option>
            <option value="overdue">Atrasados ({traffic.overdue})</option>
            <option value="pending">Pendientes ({traffic.pending})</option>
            <option value="partial">Pago parcial ({traffic.partial})</option>
            <option value="paid">Pagados ({traffic.paid})</option>
            <option value="liquidated">Liquidados ({traffic.liquidated})</option>
            <option value="collection">En cobranza ({traffic.collection})</option>
            <option value="incomplete">Incompletos ({traffic.incomplete})</option>
          </select>
          <select className={filtersOpen ? "edit" : "edit credit-fold"} aria-label="Orden de acreedores" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="original">Orden original</option><option value="name">Nombre A–Z</option><option value="balance">Mayor balance</option><option value="apr">Mayor APR</option>
          </select>
        </>}>
            {visibleDebts.length === 0 ? <tr><td colSpan={COL_CREDITORS.length} className="tw-empty"><span>No hay acreedores con esos filtros.</span> <button className="ghost" type="button" onClick={resetFilters}>Limpiar filtros</button></td></tr> : null}
            {visibleDebts.flatMap(debt => {
              const expanded = opened === debt.id;
              return [
              <tr key={debt.id} id={`deuda-${debt.id}`} ref={expanded ? expandedRow : null} className={`credit-row${expanded ? " expanded" : ""}${debt.incomplete ? " missing" : ""}`}>
                <td data-col="name" className="name" data-label="Acreedor">
                  <div className="credit-name">
                    <button type="button" className="ghost credit-toggle" aria-expanded={expanded}
                      title={expanded ? "Cerrar detalle" : "Ver datos y cobranza"}
                      aria-label={`Detalle de ${debt.name}`}
                      onClick={() => setOpened(expanded ? null : debt.id)}>
                      <span className="credit-chevron" aria-hidden="true">›</span>
                      <span className="credit-mobile">
                        <strong>{debt.name}</strong>
                        <small className={debt.overdue ? "caution-text" : ""}>{debt.overdueProvisional ? "Atraso por confirmar" : debt.overdue ? "Atrasado" : payAmbiguous(debt) ? "Revisar pagos" : debt.incomplete ? "Incompleto" : statusText(debt.paymentStatus)} · {fecha(debt.overdue ? (debt.arrearsDue||debt.cycleDue) : debt.nextDue)}</small>
                      </span>
                      <strong className="credit-mobile">{money(owedNow(debt))}</strong>
                    </button>
                    <Edit label={`Nombre de ${debt.name}`} value={debt.name} onSave={(value) => save(() => api.patchDebt(debt.id, { name: value }))} />
                  </div>
                </td>
                <td data-col="balance" data-label="Balance"><Edit kind="number" label={`Balance de ${debt.name}`} value={debt.currentBalance} onSave={(value) => save(() => api.patchDebt(debt.id, { currentBalance: value }))} /></td>
                <td data-col="apr" data-label="APR %"><Edit label={`APR de ${debt.name}`} value={aprInput(debt.apr)} validate={value=>leerAprPorcentaje(value).error} onSave={(value) => save(() => api.patchDebt(debt.id, { apr: aprPorcentaje(value) }))} /></td>
                <td data-col="min" data-label="Mínimo"><Edit kind="number" label={`Mínimo de ${debt.name}`} value={debt.minPayment} onSave={(value) => save(() => api.patchDebt(debt.id, { minPayment: value }))} /></td>
                <td data-col="day" data-label="Día"><Edit kind="number" label={`Día de ${debt.name}`} value={debt.dueDay} onSave={(value) => save(() => api.patchDebt(debt.id, { dueDay: value }))} /></td>
                <td data-col="month" className="num calc" data-label="Este mes">{money(actualMonth(debt))}</td>
                <td data-col="paid" className="num calc" data-label="Pagado total">{money(actualTotal(debt))}</td>
                <td data-col="status"
                  className={
                    statusIsOk(debt.paymentStatus)
                      ? "ok-text"
                      : debt.inCollection === "Sí" || debt.inCollection === "Si"
                        ? "warn-text"
                        : debt.paymentStatus === "Pendiente" || debt.paymentStatus === "Pago parcial"
                          ? "caution-text"
                          : ""
                  }
                  data-label="Estado"
                >
                  {debt.overdueProvisional ? "Atraso por confirmar" : debt.overdue ? "Atrasado" : payAmbiguous(debt) ? "Revisar pagos" : statusText(debt.paymentStatus)}
                </td>
                <td data-col="months" className="num" data-label="Meses atraso">
                  <MesesAtrasoCell debt={debt} save={save} />
                </td>
                <td data-col="overdue"
                  className="num"
                  data-label="Dinero atrasado"
                  title={debt.overdue && debt.cycleDue ? `Ciclo vencido ${fecha(debt.cycleDue)}` : undefined}
                >
                  <DineroAtrasadoCell debt={debt} save={save} />
                </td>
                <td data-col="actions" data-label="">
                  {!(powerhouse&&narrow&&expanded)?<><PagarButton debt={debt} state={state} save={save} />
                  <PlanButton item={debt} source="deuda" today={state.today} save={save}>
                    {debt.plan ? "Editar cuotas" : "Dividir"}
                  </PlanButton></>:<span className="hint">Acciones en detalle</span>}
                </td>
              </tr>,
              expanded && !powerhouse && (
                <tr className="credit-extra" key={`detail-${debt.id}`}>
                  <td colSpan={COL_CREDITORS.length} data-label="">
                    <CreditorDetail debt={debt} save={save} today={state.today} state={state} />
                  </td>
                </tr>
              ),
              ];
            })}
            <tr className="table-total">
              <td data-col="name" data-label=""><strong>Total general</strong></td>
              <td data-col="balance" className="num" data-label="Balance">{money(debts.totalBalance)}</td>
              <td data-col="apr" className="num" data-label="APR">{pct(debts.weightedApr, 1)}</td>
              <td data-col="min" className="num" data-label="Mínimo">{money(debts.totalMin)}</td>
              <td data-col="day" data-label=""></td>
              <td data-col="month" className="num" data-label="Este mes">{money(actualMonth(debts))}</td>
              <td data-col="paid" className="num" data-label="Pagado total">{money(actualTotal(debts))}</td>
              <td data-col="status" data-label=""></td>
              <td data-col="months" className="num" data-label="Meses atraso">
                {debts.overdueMonthsMax ? (
                  <span className="caution-text">{debts.overdueMonthsMax} máx.</span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td data-col="overdue" className="num" data-label="Dinero atrasado">
                {debts.overdueCount ? (
                  <span className="deudas-dinero-atrasado">
                    <span className="deudas-dinero-monto caution-text">{overdueDisplay(debts).value}</span>
                    <span className="deudas-dinero-dias muted">{cuenta(debts.overdueCount, "deuda", "deudas")}</span>
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td data-col="actions" data-label=""></td>
            </tr>
          </TableWorkspace>
          {powerhouse&&selectedDebt?<aside ref={inspectorRef} className="pat-credit-inspector" aria-label={"Detalle seleccionado: "+selectedDebt.name}>
            <header className="pat-inspector-head"><div><span>DETALLE DEL ACREEDOR</span><h2>{selectedDebt.name}</h2></div><button className="ghost" type="button" onClick={()=>setOpened(null)} aria-label="Cerrar detalle">×</button></header>
            <div className="pat-inspector-balance">{money(selectedDebt.currentBalance)}</div><p className="hint">Saldo manual · {statusText(selectedDebt.paymentStatus)}</p>
            <div className="pat-inspector-summary"><div><span>APR</span><b>{pct(selectedDebt.apr)}</b></div><div><span>Mínimo</span><b>{money(selectedDebt.minPayment)}</b></div><div><span>Próximo pago pendiente</span><b>{fecha(selectedPending?.date)}</b></div></div>
            {narrow?<div className="pat-inspector-actions"><PagarButton debt={selectedDebt} state={state} save={save}/><PlanButton item={selectedDebt} source="deuda" today={state.today} save={save}>{selectedDebt.plan?"Editar cuotas":"Dividir"}</PlanButton></div>:<p className="hint">Pagar y dividir permanecen en las acciones de la fila; los campos de cobranza se editan aquí.</p>}
            <CreditorDetail debt={selectedDebt} save={save} today={state.today} state={state}/>
          </aside>:null}
        </CreditGrid>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="strategy" label="Estrategia" span={6} minSpan={4}>
      <h2>Estrategia de pago</h2>
      <p className="hint">APR ponderado {pct(debts.weightedApr, 1)} · Interés mensual {interestMonthDisplay(debts)}</p>
      <div className="ops-strip ops-strip-compact" aria-label="Estrategia de pago">
        <ExpandableCard as="article" className="ops-cell" label="Mayor APR" summary={<>
          <div className="ops-label">Mayor APR</div>
          <div className="ops-value ops-value-sm">{debts.highest?.name || "—"}</div>
          <div className="ops-meta">{debts.highest ? `${pct(debts.highest.apr, 1)} · conviene pagarla primero para ahorrar interés` : "Sin APR anotado"}</div>
         </>} details={<KpiRows rows={(debts.rows||[]).filter(r=>Number(r.currentBalance)>0).map(r=>[r.name,r.apr==null?"APR por confirmar":pct(r.apr,1)])} note="APR de cada acreedor con saldo positivo; la tasa no es lo mismo que el mínimo." href="#/simulador" link="Comparar estrategias"/>} />
        <ExpandableCard as="article" className="ops-cell" label="Menor saldo" summary={<>
          <div className="ops-label">Menor saldo</div>
          <div className="ops-value ops-value-sm">{debts.smallest?.name || "—"}</div>
          <div className="ops-meta">{debts.smallest ? `${money(debts.smallest.balance)} · la más rápida de cerrar` : "Sin saldo anotado"}</div>
         </>} details={<KpiRows rows={(debts.rows||[]).filter(r=>Number(r.currentBalance)>0).map(r=>[r.name,money(r.currentBalance)])} note="Saldos positivos registrados, sin incluir una deuda liquidada." href="#/simulador" link="Comparar estrategias"/>} />
        <ExpandableCard as="article" className="ops-cell" label="En cobranza" summary={<>
          <div className="ops-label">En cobranza</div>
          <div className="ops-value">{debts.collections.count}</div>
          <div className="ops-meta">{money(debts.collections.balance)}</div>
         </>} details={<KpiRows rows={(debts.rows||[]).filter(r=>r.inCollection==="Sí"||r.inCollection==="Si").map(r=>[r.name,r.currentBalance==null?null:money(r.currentBalance)])} note="Saldos registrados por acreedor en cobranza, no importes de liquidación."/>} />
        <ExpandableCard as="article" className="ops-cell" label="Ofertas" summary={<>
          <div className="ops-label">Ofertas</div>
          <div className="ops-value">{money(debts.collections.offers)}</div>
          <div className="ops-meta">Ofertas de liquidación anotadas</div>
         </>} details={<KpiRows rows={(debts.rows||[]).filter(r=>(r.inCollection==="Sí"||r.inCollection==="Si")&&r.settlementOffer!=null).map(r=>[r.name,money(r.settlementOffer)])} note="Ofertas registradas; no son pagos realizados."/>} />
      </div>
      <p className="hint"><a href="#/simulador">Comparar estrategias →</a></p>
        </WorkspacePanel>
        <WorkspacePanel id="payments" label="Pagos sueltos" span={6} minSpan={6}>
      <h2>Pagos sueltos</h2>
      <p className="hint">Registra aquí solo pagos que no figuren en Mes.{state.manualPayments.length > 0 ? ` ${cuenta(state.manualPayments.length, "pago", "pagos")} · ${money(loosePaid)} en total.` : ""}</p>
      {(debts.doubleCountRisks || []).length > 0 ? (
        <p className="hint guard-hint" role="status">
          Posible doble conteo: {(debts.doubleCountRisks || []).map((row) => row.name).join(", ")} aparece en Mes y como pago suelto. Quita uno de los dos. <a href="#/mes">Revisar Mes</a>
        </p>
      ) : null}
      {(debts.cardPurchasePayoffRisks || []).length > 0 ? (
        <p className="hint guard-hint" role="status">
          Compra con tarjeta y pago total de la misma tarjeta: {(debts.cardPurchasePayoffRisks || []).map((row) => row.name).join(", ")}. Revisa que no cuentes el gasto dos veces. <a href="#/mes">Revisar Mes</a>
        </p>
      ) : null}
      {(debts.transferPayoffRisks || []).length > 0 ? (
        <p className="hint guard-hint" role="status">
          Transferencia a la tarjeta y además pago de deuda: {(debts.transferPayoffRisks || []).map((row) => row.name).join(", ")}. Puede ser el mismo pago anotado dos veces. <a href="#/cuentas">Revisar Cuentas</a>
        </p>
      ) : null}
      {(debts.outsideSectionRisks || []).length > 0 ? (
        <p className="hint guard-hint" role="status">
          Gastos variables o de ahorro con el nombre de una deuda: {(debts.outsideSectionRisks || []).map((row) => row.name).join(", ")}. No cuentan como pago: si lo fueron, pásalos a «Deuda» o «Fijo». <a href="#/mes">Revisar Mes</a>
        </p>
      ) : null}
      <button type="button" disabled={addLock.busy} onClick={() => addLock.run(() => save(() => api.createPayment({})))}>Agregar pago suelto</button>
      {state.manualPayments.length > 0 && <TableWorkspace id="manual-payments" title="Historial de pagos sueltos" columns={COL_MANUAL_PAYMENTS}>
            {state.manualPayments.map((payment) => (
              <tr key={payment.id}>
                <td data-col="name" data-label="Deuda">
                  <Edit
                    label="Deuda del pago suelto"
                    list="debt-names"
                    value={payment.debtName}
                    onSave={async (value) => {
                      const next = String(value || "").trim();
                      if (next && namePaidInMes(state, next)) {
                        if (!window.confirm(doubleCountConfirmMessage(next))) return false;
                      }
                      await save(() => api.patchPayment(payment.id, { debtName: value }));
                    }}
                  />
                </td>
                <td data-col="date" data-label="Fecha"><DateEdit required={false} label="Fecha del pago suelto" value={payment.date || ""} onSave={(value) => save(() => api.patchPayment(payment.id, { date: value }))} /></td>
                <td data-col="amount" data-label="Monto"><Edit kind="number" label="Monto del pago suelto" value={payment.amount} onSave={(value) => save(() => api.patchPayment(payment.id, { amount: value }))} /></td>
                <td data-col="notes" data-label="Notas"><Edit label="Notas del pago suelto" value={payment.notes} onSave={(value) => save(() => api.patchPayment(payment.id, { notes: value }))} /></td>
                <td data-col="actions" data-label=""><button className="danger" type="button" aria-label={`Quitar pago suelto de ${payment.debtName || "deuda sin nombre"}`} onClick={() => { if (window.confirm(`¿Quitar el pago suelto de ${payment.debtName || "deuda sin nombre"}${payment.amount != null ? ` por ${money(payment.amount)}` : ""}${payment.date ? ` del ${fecha(payment.date)}` : ""}?`)) save(() => api.deletePayment(payment.id)); }}>Quitar</button></td>
              </tr>
            ))}
            {state.manualPayments.length > 1 && <tr className="table-total">
              <td data-col="name" data-label=""><strong>Total</strong></td>
              <td data-col="date" data-label=""></td>
              <td data-col="amount" className="num" data-label="Monto">{money(loosePaid)}</td>
              <td data-col="notes" data-label=""></td>
              <td data-col="actions" data-label=""></td>
            </tr>}
          </TableWorkspace>}
      <datalist id="debt-names">
        {debts.rows.map((debt) => <option key={debt.id} value={debt.name} />)}
      </datalist>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
