import { CardDetailRows, moneyRecorded } from "./CardDetails.jsx";
import { ExpandableCard } from "./PressableCard.jsx";
import { leerAprPorcentaje, aprPorcentaje } from "../../server/fieldParsers.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { api } from "../api";
import { aprInput, cuenta, pct, statusText, money as debtMoney } from "../format";
import { DateEdit, Edit, formatPayoff } from "../ui";
import PagarButton from "../PagoDeuda";
import { PlanButton } from "../PaymentPlan";
import { doubleCountConfirmMessage } from "../../server/validation.js";
import { orderDebts } from "../../server/finance.js";
import { isDuplicateDebt, debtProgress, owedNow, nextDueDebt, deadlineNote, paymentsTotal } from "../deudasStats.js";
import { anchorRecordId } from "../hashRoute.js";
import { hrefDe } from "../trazabilidad.js";
import DeudasEncabezado from "./DeudasEncabezado";
import { estrategiaElegida } from "./deudasEncabezado.js";
import { hrefOf } from "./routes.js";
import { money, shortDate } from "./simpleModel.js";
import { actualMonth, actualTotal, actualPercent, recordedGap, payAmbiguous, overdueDisplay, overdueEvidenceReview, overdueEvidenceText, interestMonthDisplay, ambiguousPaymentText } from "../debtPaymentDisplay.js";
import { DeudaSaldoSugerido } from "../DeudaSaldoSugerido.jsx";
import "./deudas.css";
import { useSubmitLock } from "../useSubmitLock.js";
import { deleteDebtConfirmMessage, pendingPlansOfDebt } from "../../server/deletedDebtPayments.js";

/**
 * Deudas › Pasivos, nativo del diseño nuevo (25 dic). Antes envolvía la página
 * vieja de Pasivos (tabla de 11 columnas dentro de tres marcos). Aquí van los
 * mismos datos y las mismas acciones, en este orden:
 *
 *  1. El héroe de siempre (total, mínimo, fecha libre y tu estrategia).
 *  2. Qué pagar primero: el orden de tu estrategia, el MISMO `orderDebts` que
 *     usa el Simulador (solo deudas con saldo mayor que 0).
 *  3. Cómo vas: lo pagado este mes, el interés, el atraso y el avance.
 *  4. Acreedores: una fila por deuda; al tocarla se abren todos sus datos
 *     editables, Pagar, Dividir, cobranza y Quitar.
 *  5. Pagos sueltos.
 *
 * Solo pinta y llama a la misma API que la página vieja: no calcula nada nuevo.
 * La página vieja sigue entera en «Vista clásica con paneles movibles».
 */

const FILTROS = [
  ["all", "Todos"],
  ["overdue", "Atrasados"],
  ["pending", "Pendientes"],
  ["partial", "Pago parcial"],
  ["paid", "Pagados"],
  ["liquidated", "Liquidados"],
  ["collection", "En cobranza"],
  ["incomplete", "Incompletos"],
];
const ORDENES = [["urgencia", "Más urgente primero"], ["original", "Orden original"], ["name", "Nombre A–Z"], ["balance", "Mayor saldo"], ["apr", "Mayor APR"]];

/** Para buscar sin que importen tildes ni mayúsculas: «credito» encuentra «Crédito». */
const plano = (text) => String(text || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");

const enCobranza = (debt) => debt.inCollection === "Sí" || debt.inCollection === "Si";

const vacio = (value) => value == null || value === "";

/** Qué le falta a un acreedor incompleto, en palabras: «saldo, APR y día de pago». */
function faltantes(debt) {
  const falta = [["saldo", debt.currentBalance], ["APR", debt.apr], ["mínimo", debt.minPayment], ["día de pago", debt.dueDay]]
    .filter(([, value]) => vacio(value)).map(([label]) => label);
  return falta.length > 1 ? `${falta.slice(0, -1).join(", ")} y ${falta.at(-1)}` : falta[0] || "";
}

/**
 * Más urgente primero: atrasadas (la más vieja antes), luego las que deben por
 * fecha de pago, luego las que deben sin día, y al final saldadas y sin saldo.
 */
function urgencia(debt) {
  const debe = !vacio(debt.currentBalance) && Number(debt.currentBalance) > 0;
  if (debt.overdue) return [0, String(debt.cycleDue || "")];
  if (debe && debt.nextDue) return [1, String(debt.nextDue)];
  if (debe) return [2, ""];
  if (vacio(debt.currentBalance)) return [3, ""];
  return [4, ""];
}
const porUrgencia = (a, b) => {
  const [ga, fa] = urgencia(a);
  const [gb, fb] = urgencia(b);
  return ga - gb || fa.localeCompare(fb) || Number(b.minPayment || 0) - Number(a.minPayment || 0);
};

/** Estado de la fila: texto y tono de la píldora. */
function estado(debt) {
  if (debt.overdueProvisional) return { text: "Atraso por confirmar", tone: "is-warn" };
  if (debt.overdue && debt.overdueAmount == null) return { text: "Atrasado · revisar", tone: "is-bad" };
  if (payAmbiguous(debt)) return { text: "Revisar pagos", tone: "is-warn" };
  if (debt.overdue) return { text: Number(debt.overdueAmount) > 0 ? `Atrasado ${money(debt.overdueAmount)}` : "Atrasado", tone: "is-bad" };
  if (enCobranza(debt)) return { text: "En cobranza", tone: "is-bad" };
  if (debt.incomplete) return { text: "Incompleto", tone: "is-warn" };
  const s = debt.paymentStatus || "";
  if (s === "Pagado ✓" || s === "Liquidada") return { text: statusText(s), tone: "is-good" };
  if (s === "Pago parcial") return { text: s, tone: "is-warn" };
  return { text: statusText(s), tone: "" };
}

function pasaFiltro(debt, filtro) {
  if (filtro === "overdue") return debt.overdue;
  if (filtro === "incomplete") return debt.incomplete;
  if (filtro === "collection") return enCobranza(debt);
  if (filtro === "paid") return debt.paymentStatus === "Pagado ✓";
  if (filtro === "pending") return !debt.overdue && debt.paymentStatus === "Pendiente";
  if (filtro === "partial") return debt.paymentStatus === "Pago parcial";
  if (filtro === "liquidated") return debt.paymentStatus === "Liquidada";
  return true;
}

/** Por qué va en ese turno, con el dato que decide en cada estrategia. */
function razon(debt, estrategia, index) {
  const apr = debt.apr == null || debt.apr === "" ? null : Number(debt.apr);
  if (estrategia === "Bola de nieve" || (estrategia === "Híbrida" && index === 0)) return `Saldo ${money(debt.currentBalance)}${apr != null ? ` · APR ${pct(apr, 1)}` : ""}`;
  return apr == null ? `Sin APR anotado · saldo ${money(debt.currentBalance)}` : `APR ${pct(apr, 1)} · saldo ${money(debt.currentBalance)}`;
}

// Only drafts inside the part about to unmount matter; other open forms
// must not block this creditor's filters or disclosure controls.
function allowDetailChange(scope) {
  if (scope?.querySelector('[data-inline-draft="saving"]')) return false;
  const draft = scope?.querySelector('[data-inline-draft="dirty"]');
  return !draft || window.confirm("¿Descartar las ediciones sin guardar de este acreedor?");
}

function Campo({ label, children, wide = false }) {
  return (
    <label className={`s-field${wide ? " s-pas-wide" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Todo lo de un acreedor, editable, debajo de su fila. */
function Detalle({ debt, state, save }) {
  const [cobranza, setCobranza] = useState(false);
  const patch = (body) => save(() => api.patchDebt(debt.id, body));
  const offerNote = deadlineNote(debt.settlementDeadline, state.today);
  const plazo = formatPayoff(debt.monthsToPayoff);
  return (
    <div className="s-pas-detalle" role="group" aria-label={`Detalle de ${debt.name}`}>
      <DeudaSaldoSugerido debt={debt} state={state} save={save} simple />
      <dl className="s-pas-datos">
        <div><dt>Próximo vencimiento</dt><dd>{debt.nextDue ? shortDate(debt.nextDue) : "—"}</dd></div>
        <div><dt>Pagado este mes</dt><dd>{debtMoney(actualMonth(debt))}</dd></div>
        <div><dt>Pagado en total</dt><dd>{debtMoney(actualTotal(debt))}{actualPercent(debt) != null ? ` · ${pct(actualPercent(debt), 1)}` : ""}</dd></div>
        <div><dt>Interés al mes</dt><dd>{debt.monthlyInterest == null ? "Por confirmar" : money(debt.monthlyInterest, { cents: true })}</dd></div>
        <div><dt>Saldo tras pagos</dt><dd>{debt.balanceAfter == null ? "—" : money(debt.balanceAfter)}{debt.balanceProvisional ? <small className="s-muted"> · Por confirmar</small> : null}</dd></div>
        <div><dt>{debt.payoffBasis === "mínimo" ? "Plazo pagando el mínimo" : debt.payoffBasis === "pago del mes" ? "Plazo con el pago del mes" : "Plazo por confirmar"}</dt><dd>{plazo}{typeof debt.monthsToPayoff === "number" ? " meses" : ""}</dd></div>
        <div><dt>Interés proyectado</dt><dd>{debt.projectedInterest == null ? "Por confirmar" : money(debt.projectedInterest)}</dd></div>
        <div><dt>Lugar en Avalancha · Bola de nieve</dt><dd>{debt.avalancheRank ?? "—"} · {debt.snowballRank ?? "—"}</dd></div>
      </dl>

      {overdueEvidenceReview(debt) ? <p className="s-problem" role="status">{overdueEvidenceText}</p> : null}
      {payAmbiguous(debt) ? <p className="s-problem" role="status">Hay pagos de este nombre sin acreedor inequívoco. Los importes efectivos solo incluyen pagos asignados; verifica los movimientos antes de repetir un pago.</p> : null}
      {recordedGap(debt) > 0 ? <p className="s-muted">Registrado sin confirmar: {debtMoney(recordedGap(debt))}. No suma a lo pagado.</p> : null}
      {Number(debt.scheduledPaidInDueMonth) > 0 ? <p className="s-muted">Programado para el vencimiento: {debtMoney(debt.scheduledPaidInDueMonth)} · aún no pagado.</p> : null}
      {(debt.earlyPaymentEvidence || []).map(item => (
        <p key={item.txnId} className="s-hint">
          Pago del {shortDate(item.date)}: {debtMoney(item.amount)} aplicado al vencimiento del {shortDate(item.due)}.{" "}
          <a className="s-link" href={hrefDe({ tipo: "movimiento", id: item.txnId, monthId: item.monthId })}>Ver movimiento →</a>
        </p>
      ))}
      {debt.overdue ? (
        <p className="s-problem" role="status">
          Venció el {shortDate(debt.arrearsDue||debt.cycleDue)} · {debt.daysOverdue ?? "—"} días de atraso
          {debt.monthsOverdue > 1 ? ` · ${debt.monthsOverdue} meses sin pagar` : ""}
          {" "}· abonado en el ciclo {money(debt.paidInCycle)}
          {debt.overdueOverride != null ? " · atraso ajustado a mano" : ""}
        </p>
      ) : null}
      {debt.previousCycleUnconfirmed ? <p className="s-problem" role="status">Ciclo anterior por confirmar. Revisa el estado de cuenta y anota los meses de atraso; no se inventa un importe.</p> : null}
      {offerNote ? <p className="s-problem" role="status">{offerNote} Oferta: {money(debt.settlementOffer)}.</p> : null}

      <div className="s-actions-inline">
        <PagarButton debt={debt} state={state} save={save} />
        <PlanButton item={debt} source="deuda" today={state.today} save={save}>{debt.plan ? "Editar cuotas" : "Dividir"}</PlanButton>
      </div>

      <div className="s-pas-campos">
        <Campo label="Nombre" wide><Edit label={`Nombre de ${debt.name}`} value={debt.name} onSave={(value) => patch({ name: value })} /></Campo>
        <Campo label="Saldo"><Edit kind="number" label={`Balance de ${debt.name}`} value={debt.currentBalance} onSave={(value) => patch({ currentBalance: value })} /></Campo>
        <Campo label="APR %"><Edit label={`APR de ${debt.name}`} value={aprInput(debt.apr)} validate={value=>leerAprPorcentaje(value).error} onSave={(value) => patch({ apr: aprPorcentaje(value) })} /></Campo>
        <Campo label="Mínimo"><Edit kind="number" label={`Mínimo de ${debt.name}`} value={debt.minPayment} onSave={(value) => patch({ minPayment: value })} /></Campo>
        <Campo label="Día de pago"><Edit kind="number" label={`Día de ${debt.name}`} value={debt.dueDay} onSave={(value) => patch({ dueDay: value })} /></Campo>
        <Campo label={debt.overdueMonths == null && debt.monthsOverdue ? "Meses atrasados (calculado)" : "Meses atrasados"}>
          <Edit kind="number" label={`Meses atrasados de ${debt.name}`} placeholder={debt.currentBalance != null && debt.currentBalance <= 0 ? "—" : String(debt.overdueMonths == null && debt.monthsOverdue ? debt.monthsOverdue : 0)} value={debt.overdueMonths} onSave={(value) => patch({ overdueMonths: value })} />
        </Campo>
        {debt.overdue ? (
          <Campo label="Dinero atrasado">
            <Edit kind="number" label={`Dinero atrasado de ${debt.name}`} placeholder={debt.overdueAmount == null && debt.overdueOverride == null ? "Por confirmar" : ""} value={debt.overdueAmount} onSave={(value) => patch({ overdueOverride: value })} />
          </Campo>
        ) : null}
      </div>

      <button type="button" className="s-details-toggle" aria-expanded={cobranza} onClick={event => { if (!cobranza || allowDetailChange(event.currentTarget.nextElementSibling)) setCobranza(!cobranza); }}>
        <span>Datos y cobranza</span><span aria-hidden="true">{cobranza ? "−" : "+"}</span>
      </button>
      {cobranza ? (
        <div className="s-pas-campos">
          <Campo label="Tipo"><Edit label={`Tipo de ${debt.name}`} placeholder="Tipo" value={debt.debtType} onSave={(value) => patch({ debtType: value })} /></Campo>
          <Campo label="Saldo original"><Edit kind="number" label={`Balance original de ${debt.name}`} placeholder="Saldo original" value={debt.originalBalance} onSave={(value) => patch({ originalBalance: value })} /></Campo>
          <Campo label="Estado anotado"><Edit label={`Estado de ${debt.name}`} placeholder="Estado" value={debt.status} onSave={(value) => patch({ status: value })} /></Campo>
          <Campo label="En cobranza">
            <select aria-label={`Colección de ${debt.name}`} value={debt.inCollection || ""} onChange={({ target: { value } }) => patch({ inCollection: value })}>
              <option value="">¿En cobranza?</option>
              <option value="No">No</option>
              <option value="Sí">Sí</option>
            </select>
          </Campo>
          <Campo label="Agencia"><Edit label={`Agencia de ${debt.name}`} placeholder="Agencia" value={debt.collector} onSave={(value) => patch({ collector: value })} /></Campo>
          <Campo label="Oferta ($)"><Edit label={`Oferta de ${debt.name}`} kind="number" placeholder="Oferta $" value={debt.settlementOffer} onSave={(value) => patch({ settlementOffer: value })} /></Campo>
          <Campo label="Fecha límite"><DateEdit className="" required={false} label={`Fecha límite de oferta de ${debt.name}`} value={debt.settlementDeadline || ""} onSave={(value) => patch({ settlementDeadline: value })} /></Campo>
          <Campo label="Decisión"><Edit label={`Decisión de ${debt.name}`} placeholder="Decisión" value={debt.decision} onSave={(value) => patch({ decision: value })} /></Campo>
          <Campo label="Notas" wide><Edit label={`Notas de ${debt.name}`} placeholder="Añadir nota" value={debt.notes} onSave={(value) => patch({ notes: value })} /></Campo>
        </div>
      ) : null}

      <button type="button" className="s-link-btn s-pas-quitar" onClick={() => {
        if (window.confirm(deleteDebtConfirmMessage(debt.name, pendingPlansOfDebt(state?.plans?.rows, debt.name).length))) save(() => api.deleteDebt(debt.id));
      }}>Quitar acreedor</button>
    </div>
  );
}

/** Los pagos que no están en Mes, con los mismos avisos de doble conteo. */
function PagosSueltos({ state, save }) {
  const addLock = useSubmitLock();
  const debts = state.debts;
  const pagos = state.manualPayments || [];
  const total = paymentsTotal(pagos);
  const namePaidInMes = (name) => {
    const target = String(name || "").trim();
    if (!target) return false;
    const debt = (debts.rows || []).find((row) => row.name === target);
    if (debt && Number(debt.paidViaMes) > 0) return true;
    return (state.ledger || []).some((month) => (month.weeks || []).some((week) => (week.items || []).some((txn) =>
      txn.section !== "transferencia" && (txn.name || "") === target && Number(txn.amount))));
  };
  const riesgos = [
    [debts.doubleCountRisks, "aparece en Mes y como pago suelto. Quita uno de los dos.", "Posible doble conteo:", "/plan/mes", "Revisar Mes"],
    [debts.cardPurchasePayoffRisks, "Revisa que no cuentes el gasto dos veces.", "Compra con tarjeta y pago total de la misma tarjeta:", "/plan/mes", "Revisar Mes"],
    [debts.transferPayoffRisks, "Puede ser el mismo pago anotado dos veces.", "Transferencia a la tarjeta y además pago de deuda:", "/patrimonio/cuentas", "Revisar Cuentas"],
    [debts.outsideSectionRisks, "No cuentan como pago: si lo fueron, pásalos a «Deuda» o «Fijo».", "Gastos variables o de ahorro con el nombre de una deuda:", "/plan/mes", "Revisar Mes"],
  ].filter(([rows]) => (rows || []).length);
  return (
    <section className="s-card" aria-labelledby="s-pas-sueltos">
      <header className="s-card-head">
        <h2 id="s-pas-sueltos">Pagos sueltos</h2>
        <button type="button" className="s-ghost" disabled={addLock.busy} onClick={() => addLock.run(() => save(() => api.createPayment({})))}>Agregar pago suelto</button>
      </header>
      <p className="s-muted">Registra aquí solo pagos que no figuren en Mes.{pagos.length ? ` ${cuenta(pagos.length, "pago", "pagos")} · ${money(total)} en total.` : ""}</p>
      {riesgos.map(([rows, tail, head, href, label]) => (
        <p key={head} className="s-problem" role="status">
          {head} {rows.map((row) => row.name).join(", ")}. {tail} <a className="s-link" href={hrefOf(href)}>{label} →</a>
        </p>
      ))}
      {pagos.length ? (
        <ul className="s-list s-pas-pagos">
          {pagos.map((payment) => (
            <li key={payment.id}>
              <div className="s-pas-campos">
                <Campo label="Deuda" wide>
                  <Edit label="Deuda del pago suelto" list="s-pas-deudas" value={payment.debtName} onSave={async (value) => {
                    const next = String(value || "").trim();
                    if (next && namePaidInMes(next) && !window.confirm(doubleCountConfirmMessage(next))) return false;
                    await save(() => api.patchPayment(payment.id, { debtName: value }));
                  }} />
                </Campo>
                <Campo label="Fecha"><DateEdit className="" required={false} label="Fecha del pago suelto" value={payment.date || ""} onSave={(value) => save(() => api.patchPayment(payment.id, { date: value }))} /></Campo>
                <Campo label="Monto"><Edit kind="number" label="Monto del pago suelto" value={payment.amount} onSave={(value) => save(() => api.patchPayment(payment.id, { amount: value }))} /></Campo>
                <Campo label="Notas" wide><Edit label="Notas del pago suelto" value={payment.notes} onSave={(value) => save(() => api.patchPayment(payment.id, { notes: value }))} /></Campo>
              </div>
              <button type="button" className="s-link-btn s-pas-quitar" aria-label={`Quitar pago suelto de ${payment.debtName || "deuda sin nombre"}`} onClick={() => {
                if (window.confirm(`¿Quitar el pago suelto de ${payment.debtName || "deuda sin nombre"}${payment.amount != null ? ` por ${money(payment.amount)}` : ""}${payment.date ? ` del ${shortDate(payment.date)}` : ""}?`)) save(() => api.deletePayment(payment.id));
              }}>Quitar</button>
            </li>
          ))}
        </ul>
      ) : null}
      {pagos.length > 1 ? <p className="s-pas-total"><span>Total</span><strong>{money(total)}</strong></p> : null}
      <datalist id="s-pas-deudas">
        {(debts.rows || []).map((debt) => <option key={debt.id} value={debt.name} />)}
      </datalist>
    </section>
  );
}

export default function Pasivos({ state, save }) {
  const debts = state.debts;
  const rows = useMemo(() => debts.rows || [], [debts.rows]);
  const estrategia = estrategiaElegida(state.settings);
  const orden = useMemo(() => orderDebts([...rows], estrategia), [rows, estrategia]);
  const [verOrden, setVerOrden] = useState(false);
  const progress = debtProgress(rows);
  const nextDue = nextDueDebt(rows, state.today, state.upcoming?.dueRows || state.upcoming?.rows);
  const missingBalances = rows.filter((debt) => debt.currentBalance == null).length;

  const [opened, setOpened] = useState(() => anchorRecordId("deuda"));
  const listRef = useRef(null);
  const [query, setQuery] = useState("");
  const [filtro, setFiltro] = useState("all");
  const [sort, setSort] = useState("urgencia");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const pendingName = useRef(null);
  // Algo a medio escribir frena la recarga de la actualización automática (PF-AUDIT-109).
  useDraftGuard(Boolean(adding && name.trim()) || busy);

  // Un enlace con #deuda-N (buscador, Hoy) abre esa deuda y la trae a la vista.
  useEffect(() => {
    const openFromHash = () => {
      const id = anchorRecordId("deuda");
      if (id == null) return;
      setQuery("");
      setFiltro("all");
      setOpened(id);
      window.requestAnimationFrame(() => document.getElementById(`deuda-${id}`)?.scrollIntoView({ block: "center" }));
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  // La deuda recién creada se abre con el foco en su saldo.
  useEffect(() => {
    if (!pendingName.current) return;
    const created = rows.find((row) => row.name === pendingName.current);
    if (!created) return;
    if (opened !== created.id) { setOpened(created.id); return; }
    pendingName.current = null;
    const target = document.querySelector(`#deuda-${created.id} input[aria-label^="Balance de"]`);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "center" });
  }, [rows, opened]);

  const conteo = useMemo(() => Object.fromEntries(FILTROS.map(([id]) => [id, rows.filter((debt) => pasaFiltro(debt, id)).length])), [rows]);
  const visibles = useMemo(() => {
    const q = plano(query.trim());
    const list = rows.filter((debt) => (!q || plano(debt.name).includes(q)) && pasaFiltro(debt, filtro));
    const desc = (key) => (a, b) => Number(b[key] ?? -Infinity) - Number(a[key] ?? -Infinity);
    if (sort === "urgencia") list.sort(porUrgencia);
    if (sort === "balance") list.sort(desc("currentBalance"));
    if (sort === "apr") list.sort(desc("apr"));
    if (sort === "name") list.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "es"));
    return list;
  }, [rows, query, filtro, sort]);
  const allowOpenChange = () => allowDetailChange(listRef.current?.querySelector(".s-pas-detalle"));
  const changeFilter = (nextQuery, nextFilter) => {
    const current = rows.find(debt => debt.id === opened);
    const q = plano(nextQuery.trim());
    if (current && (!plano(current.name).includes(q) || !pasaFiltro(current, nextFilter)) && !allowOpenChange()) return;
    setQuery(nextQuery);
    setFiltro(nextFilter);
  };
  const limpiar = () => { setQuery(""); setFiltro("all"); };

  const crear = async (event) => {
    event.preventDefault();
    const next = name.trim();
    if (!next || busy || isDuplicateDebt(rows, next)) return;
    setBusy(true);
    try {
      pendingName.current = next;
      await save(() => api.createDebt({ name: next }));
      setName("");
      limpiar();
      setAdding(false);
    } catch {
      pendingName.current = null; // save() enseña el error; el nombre se queda escrito.
    } finally {
      setBusy(false);
    }
  };

  const primero = orden[0];
  // Atrasadas, la más vieja primero: van antes que cualquier estrategia.
  const atrasadas = rows.filter((debt) => debt.overdue).sort((a, b) => String(a.cycleDue || "").localeCompare(String(b.cycleDue || "")));
  const verAtrasadas = () => {
    changeFilter("", "overdue");
    window.requestAnimationFrame(() => document.getElementById("s-pas-acreedores")?.scrollIntoView({ block: "start" }));
  };
  const mostrados = verOrden ? orden : orden.slice(0, 3);
  const mayorApr = orderDebts([...rows], "Avalancha")[0];
  const menorSaldo = orderDebts([...rows], "Bola de nieve")[0];
  // El héroe suma solo deudas con saldo (activeTotalMin); el total general, todas.
  const atrasoVista = overdueDisplay(debts);
  const pagosAmbiguos = ambiguousPaymentText(debts);
  const minimoTodas = Math.round((Number(debts.totalMin) || 0) * 100);
  const minimoActivas = Math.round((Number(debts.activeTotalMin ?? debts.totalMin) || 0) * 100);

  return (
    <div className="s-stack s-deudas-page s-pasivos">
      <DeudasEncabezado state={state} save={save} explainHybrid={!primero} />

      {primero ? (
        <section className="s-card" aria-labelledby="s-pas-orden">
          <header className="s-card-head">
            <h2 id="s-pas-orden">Qué pagar primero</h2>
            <span className="s-pill">{estrategia}</span>
          </header>
          {atrasadas.length ? (
            <p className="s-problem s-pas-aldia" role="status">
              Primero ponte al día: {atrasoVista.unknown ? `${atrasoVista.text} en ${cuenta(atrasadas.length, "deuda", "deudas")}` : `${money(debts.overdueTotal)} atrasado en ${cuenta(atrasadas.length, "deuda", "deudas")}`}. Más antigua: {atrasadas[0].name} · {shortDate(atrasadas[0].arrearsDue||atrasadas[0].cycleDue)}.{" "}
              <button type="button" className="s-link-btn" onClick={verAtrasadas}>Ver atrasadas</button>
            </p>
          ) : null}
          <p className="s-muted">
            {atrasadas.length ? "Después, paga" : "Paga"} el mínimo de todas; lo que sobre a <strong>{primero.name}</strong>.{" "}
            {estrategia === "Híbrida" ? "Orden: primero el saldo más chico; luego, el APR más alto. Se recalcula si cambian los saldos." : estrategia === "Bola de nieve" ? "Menor saldo primero: cierras deudas antes." : "Mayor APR primero: reduce intereses."}
          </p>
          <ol className="s-list s-pas-orden">
            {mostrados.map((debt, index) => (
              <li key={debt.id}>
                <span className="s-date-chip">{index + 1}º</span>
                <span className="s-list-main">
                  <strong>{debt.name}</strong>
                  <small>{razon(debt, estrategia, index)}</small>
                </span>
                <span className="s-amount-out">{debt.minPayment == null ? "Sin mín." : `${money(debt.minPayment)}/mes`}</span>
              </li>
            ))}
          </ol>
          {orden.length > 3 ? (
            <button type="button" className="s-details-toggle" aria-expanded={verOrden} onClick={() => setVerOrden(!verOrden)}>
              <span>{verOrden ? "Ver solo las 3 primeras" : `Ver el orden completo (${orden.length})`}</span><span aria-hidden="true">{verOrden ? "−" : "+"}</span>
            </button>
          ) : null}
          <p className="s-hint">
            {mayorApr && mayorApr === menorSaldo && !vacio(mayorApr.apr)
              ? `Mayor APR y menor saldo: ${mayorApr.name} · ${pct(mayorApr.apr, 1)} · ${money(mayorApr.currentBalance)}`
              : <>Mayor APR: {mayorApr ? `${mayorApr.name} (${mayorApr.apr == null ? "sin APR" : pct(mayorApr.apr, 1)})` : "—"} · Menor saldo: {menorSaldo ? `${menorSaldo.name} (${money(menorSaldo.currentBalance)})` : "—"}</>}
          </p>
        </section>
      ) : null}

      {pagosAmbiguos ? <p className="s-problem" role="status">{pagosAmbiguos}</p> : null}
      <div className="s-stats" aria-label="Cómo vas con tus deudas">
        <ExpandableCard as="div" className="s-stat" label="pagado este mes" summary={<>
          <span>Pagado este mes</span>
          <strong>{debtMoney(actualMonth(debts))}</strong>
          {recordedGap(debts, "month") > 0 ? <small>{debtMoney(recordedGap(debts, "month"))} registrado sin confirmar</small> : null}
          <small>Interés al mes {interestMonthDisplay(debts)}</small>
        </>} details={<CardDetailRows rows={rows.map(row=>[row.name,`${debtMoney(actualMonth(row))}${payAmbiguous(row)?" · asignación por confirmar":""}`])} note="Pagos ejecutados asignados al acreedor; no duplica los registrados por confirmar."/>}/>
        <ExpandableCard as="div" className={debts.overdueCount ? "s-stat is-warn" : "s-stat"} label="atrasado" summary={<>
          <span>Atrasado</span>
          <strong>{atrasoVista.value}</strong>
          {atrasoVista.unknown > 0 ? <small>{cuenta(atrasoVista.unknown, "importe", "importes")} por confirmar</small> : null}
          <small>{debts.overdueCount ? `${cuenta(debts.overdueCount, "deuda", "deudas")}${debts.overdueMonthsMax > 1 ? ` · hasta ${debts.overdueMonthsMax} meses` : ""}` : debts.previousCycleUnconfirmedCount ? "Ciclo anterior por confirmar" : atrasoVista.unknown ? "Atraso por confirmar" : "Nada atrasado"}</small>
        </>} details={<CardDetailRows rows={rows.filter(row=>row.overdue||row.overdueProvisional).map(row=>[row.name,row.overdueProvisional?"Por confirmar":moneyRecorded(row.overdueAmount)])} note="Importes atrasados conocidos; los datos pendientes no equivalen a cero."/>}/>
        <ExpandableCard as="div" className="s-stat" label="próximo pago pendiente" summary={<>
          <span>Próximo pago pendiente</span>
          <strong>{nextDue ? (nextDue.days === 0 ? "Hoy" : nextDue.days === 1 ? "Mañana" : shortDate(nextDue.date)) : "—"}</strong>
          <small>{nextDue ? `${nextDue.name}${nextDue.amount != null ? ` · ${money(nextDue.amount,{cents:true})}` : " · importe por confirmar"}${nextDue.sameDay > 1 ? ` y ${nextDue.sameDay - 1} más` : ""}` : "Sin cuotas pendientes con fecha en Próximos"}</small>
        </>} details={<CardDetailRows rows={nextDue?[[nextDue.name,moneyRecorded(nextDue.amount)],[shortDate(nextDue.date),nextDue.sameDay>1?`${nextDue.sameDay} cuotas ese día`:"Una cuota"]]:[]} href="#/proximos" link="Ver calendario de pagos →"/>}/>
        {progress.share != null ? (
          <ExpandableCard as="div" className="s-stat" label="pagado de lo original" summary={<>
            <span>Ya pagado de lo original</span>
            <strong>{pct(progress.share, 0)}</strong>
            <small>{money(progress.paid)} · {cuenta(progress.counted, "deuda", "deudas")}</small>
          </>} details={<CardDetailRows rows={rows.filter(row=>Number(row.originalBalance)>0&&row.currentBalance!=null).map(row=>[row.name,`Original ${moneyRecorded(row.originalBalance)} · saldo ${moneyRecorded(row.currentBalance)}`])} note="Deudas con monto original y saldo actual registrados."/>}/>
        ) : null}
      </div>

      <section className="s-card" aria-labelledby="s-pas-acreedores">
        <header className="s-card-head">
          <h2 id="s-pas-acreedores">Acreedores <span className="s-muted" aria-live="polite">{visibles.length === rows.length ? rows.length : `${visibles.length} de ${rows.length}`}</span></h2>
          <button type="button" className="s-primary" disabled={busy} aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? "Cancelar" : "+ Acreedor"}</button>
        </header>

        {adding ? (
          <form className="s-pas-crear" onSubmit={crear}>
            <label className="s-field">
              <span>Nombre del acreedor</span>
              <input autoFocus aria-label="Nombre de la deuda nueva" placeholder="Nombre del acreedor" value={name} onChange={(event) => setName(event.target.value)} />
            </label>
            <button type="submit" className="s-primary" disabled={!name.trim() || busy || isDuplicateDebt(rows, name)}>Agregar deuda</button>
            {isDuplicateDebt(rows, name) ? <p className="s-problem" role="status">Ya tienes un acreedor llamado así. Usa otro nombre o ábrelo en la lista.</p> : null}
          </form>
        ) : null}

        {conteo.incomplete ? (
          <p className="s-hint">
            {cuenta(conteo.incomplete, "acreedor tiene", "acreedores tienen")} datos por completar{missingBalances ? ` (${cuenta(missingBalances, "sin saldo", "sin saldo")})` : ""}.{" "}
            <button type="button" className="s-link-btn" onClick={() => changeFilter(query, "incomplete")}>Ver incompletos</button>
          </p>
        ) : null}

        {rows.length ? (
          <div className="s-pas-filtros">
            <label className="s-field">
              <span>Buscar</span>
              <input type="search" placeholder="Buscar acreedor…" aria-label="Buscar acreedor" value={query} onChange={(event) => changeFilter(event.target.value, filtro)} />
            </label>
            <label className="s-field">
              <span>Estado</span>
              <select aria-label="Filtrar acreedores" value={filtro} onChange={(event) => changeFilter(query, event.target.value)}>
                {FILTROS.map(([id, label]) => <option key={id} value={id}>{id === "all" ? label : `${label} (${conteo[id]})`}</option>)}
              </select>
            </label>
            <label className="s-field">
              <span>Orden</span>
              <select aria-label="Orden de acreedores" value={sort} onChange={(event) => setSort(event.target.value)}>
                {ORDENES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          </div>
        ) : null}

        {!rows.length ? (
          <p className="s-empty">Sin deudas aún. Usa «+ Acreedor» para registrar la primera.</p>
        ) : !visibles.length ? (
          <p className="s-empty">No hay acreedores con esos filtros. <button type="button" className="s-link-btn" onClick={limpiar}>Limpiar filtros</button></p>
        ) : (
          <ul ref={listRef} className="s-list s-pas-lista">
            {visibles.map((debt) => {
              const open = opened === debt.id;
              const e = estado(debt);
              // Una deuda saldada no tiene próximo pago: su fecha no va en la fila.
              const saldada = !vacio(debt.currentBalance) && Number(debt.currentBalance) <= 0;
              const fechaFila = debt.overdue ? (debt.arrearsDue||debt.cycleDue) : saldada ? null : debt.nextDue;
              const apr = debt.apr == null || debt.apr === "" ? "sin APR" : `APR ${pct(debt.apr, 1)}`;
              const minimo = debt.minPayment == null ? "sin mínimo" : `mín. ${money(debt.minPayment)}`;
              return (
                <li key={debt.id} id={`deuda-${debt.id}`} className={open ? "is-open" : ""}>
                  <button type="button" className="credit-toggle s-pas-fila" aria-expanded={open} aria-label={`Detalle de ${debt.name}`}
                    onClick={() => { if (allowOpenChange()) setOpened(open ? null : debt.id); }}>
                    <span className={debt.overdue ? "s-date-chip s-pas-chip-tarde" : "s-date-chip"}>{fechaFila ? shortDate(fechaFila) : saldada ? "—" : "Sin día"}</span>
                    <span className="s-list-main">
                      <strong>{debt.name}</strong>
                      <small>{debt.incomplete && faltantes(debt) ? `Falta ${faltantes(debt)}` : `${apr} · ${minimo}`}</small>
                    </span>
                    <span className="s-pas-fila-fin">
                      <span className="s-amount-out">{debt.currentBalance == null ? "—" : money(owedNow(debt))}</span>
                      <span className={`s-pill ${e.tone}`}>{e.text}</span>
                    </span>
                  </button>
                  {open ? <Detalle debt={debt} state={state} save={save} /> : null}
                </li>
              );
            })}
          </ul>
        )}

        {rows.length ? (
          <dl className="s-pas-datos s-pas-totales" aria-label="Total de acreedores">
            <div><dt>Saldo total{missingBalances ? ` · faltan ${cuenta(missingBalances, "saldo", "saldos")}` : ""}</dt><dd>{money(debts.totalBalance)}</dd></div>
            <div><dt>APR ponderado{debts.weightedAprMissing ? ` · sin contar ${cuenta(debts.weightedAprMissing, "deuda sin APR", "deudas sin APR")}` : ""}</dt><dd>{pct(debts.weightedApr, 1)}</dd></div>
            {minimoTodas !== minimoActivas ? <div><dt>Mínimos de todas las deudas, también saldadas o sin saldo</dt><dd>{money(debts.totalMin)}</dd></div> : null}
            <div><dt>Pagado en total</dt><dd>{debtMoney(actualTotal(debts))}</dd></div>
            <div><dt>En cobranza</dt><dd>{debts.collections?.count || 0} · {money(debts.collections?.balance)}</dd></div>
            <div><dt>Ofertas de liquidación</dt><dd>{money(debts.collections?.offers)}</dd></div>
          </dl>
        ) : null}
      </section>

      <PagosSueltos state={state} save={save} />

      {/* Como en Cheque: un párrafo suelto lleva la veladura del fondo Relieve. */}
      <p className="s-muted s-pas-pie">
        <a className="s-link" href={hrefOf("/metas/proximos")}>Ver vencimientos →</a>
        <a className="s-link" href="#/deudas" data-salir-del-marco="">Vista clásica con paneles movibles →</a>
      </p>
    </div>
  );
}
