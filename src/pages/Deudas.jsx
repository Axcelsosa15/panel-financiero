import { PlanButton } from "../PaymentPlan";
import PagarButton from "../PagoDeuda";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useMemo, useState } from "react";
import { api } from "../api";
import { aprInput, fecha, money, pct, statusIsOk, statusText } from "../format";
import EmptyState from "../EmptyState";
import TableWorkspace from "../TableWorkspace";
import { Edit, formatPayoff } from "../ui";
import { doubleCountConfirmMessage } from "../../server/validation.js";

const COL_CREDITORS = [
  { id: 'name', label: 'Acreedor', width: 188, required: true, pin: 'start' },
  { id: 'balance', label: 'Balance', width: 114 },
  { id: 'apr', label: 'APR %', width: 88 },
  { id: 'min', label: 'Mínimo', width: 100 },
  { id: 'day', label: 'Día', width: 88 },
  { id: 'month', label: 'Este mes', width: 100 },
  { id: 'paid', label: 'Pagado', width: 100 },
  { id: 'status', label: 'Estado', width: 108 },
  { id: 'months', label: 'Meses atraso', width: 118 },
  { id: 'overdue', label: 'Dinero atrasado', width: 136 },
  { id: 'actions', label: 'Acciones', width: 150, required: true, pin: 'end' },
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
        <span className="deudas-dinero-dias muted">ciclo</span>
      ) : null}
    </span>
  );
}

/** Primary: monto atrasado editable (override). Days stay secondary. */
function DineroAtrasadoCell({ debt, save }) {
  if (!debt.overdue) {
    return <span className="muted">—</span>;
  }
  return (
    <span className="deudas-dinero-atrasado">
      <Edit
        kind="number"
        label={`Dinero atrasado de ${debt.name}`}
        placeholder={debt.overdueAmount == null && debt.overdueOverride == null ? "Sin mín." : ""}
        value={debt.overdueAmount}
        onSave={(value) => save(() => api.patchDebt(debt.id, { overdueOverride: value }))}
      />
      {debt.monthsOverdue > 1 ? (
        <span className="deudas-dinero-dias muted">{debt.monthsOverdue} meses</span>
      ) : debt.daysOverdue != null ? (
        <span className="deudas-dinero-dias muted">{debt.daysOverdue} d</span>
      ) : null}
    </span>
  );
}

/** Sparse block: edit monto (override) or drivers (mín / día). Vacío limpia override o día. */
function DineroAtrasadoBlock({ debt, save }) {
  if (!debt.overdue) return null;
  const metaBits = [];
  if (debt.monthsOverdue > 1) metaBits.push(`${debt.monthsOverdue} meses`);
  if (debt.overdueOverride != null) metaBits.push("ajuste manual");
  else if (debt.overdueMonths > 1) metaBits.push(`mínimo × ${debt.overdueMonths}`);
  else if (debt.overdueAmount == null) metaBits.push("vencido sin mínimo");
  else metaBits.push("mínimo vencido");
  if (debt.cycleDue) metaBits.push(fecha(debt.cycleDue));
  if (debt.daysOverdue != null) metaBits.push(`${debt.daysOverdue} d`);
  if (debt.paidInCycle != null) metaBits.push(`pagado ${money(debt.paidInCycle)}`);
  return (
    <div
      className="deudas-dinero-block ops-caution"
      aria-label={`Dinero atrasado de ${debt.name}`}
    >
      <div className="ops-label">Dinero atrasado</div>
      <Edit
        kind="number"
        label={`Monto atrasado de ${debt.name}`}
        placeholder="Monto o vacío"
        value={debt.overdueAmount}
        onSave={(value) => save(() => api.patchDebt(debt.id, { overdueOverride: value }))}
      />
      <div className="deudas-dinero-drivers add-form">
        <Edit
          kind="number"
          label={`Meses atrasados de ${debt.name}`}
          placeholder="Meses"
          value={debt.overdueMonths}
          onSave={(value) => save(() => api.patchDebt(debt.id, { overdueMonths: value }))}
        />
        <Edit
          kind="number"
          label={`Mínimo de ${debt.name}`}
          placeholder="Mínimo"
          value={debt.minPayment}
          onSave={(value) => save(() => api.patchDebt(debt.id, { minPayment: value }))}
        />
        <Edit
          kind="number"
          label={`Día de ${debt.name}`}
          placeholder="Día"
          value={debt.dueDay}
          onSave={(value) => save(() => api.patchDebt(debt.id, { dueDay: value }))}
        />
      </div>
      <div className="ops-meta">{metaBits.join(" · ")}</div>
    </div>
  );
}

export default function Deudas({ state, save }) {
  const [name, setName] = useState("");
  const debts = state.debts;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState("original");
  const visibleDebts = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("es");
    const rows = (debts.rows || []).filter(debt => {
      if (q && !String(debt.name || "").toLocaleLowerCase("es").includes(q)) return false;
      if (statusFilter === "overdue") return debt.overdue;
      if (statusFilter === "incomplete") return debt.incomplete;
      if (statusFilter === "collection") return ["Sí", "Si"].includes(debt.inCollection);
      return true;
    });
    const numericDesc = (a,b,key) => Number(b[key] ?? -Infinity) - Number(a[key] ?? -Infinity);
    if (sort === "balance") rows.sort((a,b) => numericDesc(a,b,"currentBalance"));
    if (sort === "apr") rows.sort((a,b) => numericDesc(a,b,"apr"));
    if (sort === "name") rows.sort((a,b) => String(a.name || "").localeCompare(String(b.name || ""),"es"));
    return rows;
  }, [debts.rows, query, statusFilter, sort]);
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
      else if (status === "Pendiente") pending += 1;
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
        <div>
          <p className="tower-eyebrow">Patrimonio · torre</p>
          <h1>Pasivos</h1>
        </div>
        <p className="sub tower-brief">
          Balance, APR y pagos · pagado <strong>{money(debts.totalPaid)}</strong>
        </p>
      </header>

      <PanelWorkspace page="pasivos" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores de pasivos">
        <article className="ops-cell">
          <div className="ops-label">Balance</div>
          <div className="ops-value">{money(debts.totalBalance)}</div>
          <div className="ops-meta">{debts.rows.length} acreedor(es)</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">APR ponderado</div>
          <div className="ops-value">{pct(debts.weightedApr, 1)}</div>
          <div className="ops-meta">Mayor: {debts.highest?.name || "—"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Interés / mes</div>
          <div className="ops-value">{money(debts.interestMonth)}</div>
          <div className="ops-meta">Quema por APR</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Pago este mes</div>
          <div className="ops-value">{money(debts.paymentThisMonth)}</div>
          <div className="ops-meta">Mín. total {money(debts.totalMin)}</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Total pagado</div>
          <div className="ops-value">{money(debts.totalPaid)}</div>
          <div className="ops-meta">Ledger + sueltos</div>
        </article>
        <article className={`ops-cell ${traffic.incomplete ? "ops-warn" : ""}`}>
          <div className="ops-label">Incompletos</div>
          <div className="ops-value">{traffic.incomplete}</div>
          <div className="ops-meta">Balance / APR / mín / día</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado de pagos">
        <span className="traffic-chip traffic-ok">Pagado {traffic.paid}</span>
        <span className={`traffic-chip ${traffic.pending ? "traffic-warning" : ""}`}>Pendiente {traffic.pending}</span>
        <span className={`traffic-chip ${traffic.overdue ? "traffic-warning" : ""}`}>
          Atrasado {traffic.overdue}
          {traffic.overdue ? ` · ${money(debts.overdueTotal)}` : ""}
          {debts.overdueMonthsMax > 1 ? ` · hasta ${debts.overdueMonthsMax} meses` : ""}
        </span>
        <span className="traffic-chip">Parcial {traffic.partial}</span>
        <span className={`traffic-chip ${traffic.liquidated ? "traffic-ok" : ""}`}>Liquidada {traffic.liquidated}</span>
        <span className={`traffic-chip ${traffic.collection ? "traffic-warn" : ""}`}>Colección {traffic.collection}</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="creditors" label="Acreedores" minSpan={6}>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return;
          setName("");
          save(() => api.createDebt({ name: next }));
        }}
      >
        <input className="edit grow" aria-label="Nombre de la deuda nueva" placeholder="Nueva deuda" value={name} onChange={(event) => setName(event.target.value)} />
        <button type="submit">Agregar deuda</button>
      </form>

      <h2>Acreedores</h2>
      {debts.rows.length === 0 ? (
        <EmptyState
          title="Sin deudas aún"
          body="Agrega tu primera deuda arriba (nombre → balance, APR, mínimo y día)."
          actionHref="#/presupuesto"
          actionLabel="Ir a Presupuesto"
          secondaryHref="#/simulador"
          secondaryLabel="Ver Simulador"
        />
      ) : (
      <TableWorkspace id="creditors" title="Acreedores" columns={COL_CREDITORS} toolbar={<>
          <input className="edit" type="search" placeholder="Buscar acreedor…" aria-label="Buscar acreedor" value={query} onChange={event => setQuery(event.target.value)} />
          <select className="edit" aria-label="Filtrar acreedores" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
            <option value="all">Todos los estados</option><option value="overdue">Atrasados</option><option value="incomplete">Incompletos</option><option value="collection">En colección</option>
          </select>
          <select className="edit" aria-label="Orden de acreedores" value={sort} onChange={event => setSort(event.target.value)}>
            <option value="original">Orden original</option><option value="name">Nombre A–Z</option><option value="balance">Mayor balance</option><option value="apr">Mayor APR</option>
          </select>
          <span className="tw-results" role="status">{visibleDebts.length} de {debts.rows.length}</span>
        </>}>
            {visibleDebts.length === 0 ? <tr><td colSpan={10} className="tw-empty">No hay acreedores con esos filtros.</td></tr> : null}
            {visibleDebts.map((debt) => (
              <tr key={debt.id} className={debt.incomplete ? "missing" : ""}>
                <td data-col="name" className="name" data-label="Acreedor"><Edit label={`Nombre de ${debt.name}`} value={debt.name} onSave={(value) => save(() => api.patchDebt(debt.id, { name: value }))} /></td>
                <td data-col="balance" data-label="Balance"><Edit kind="number" label={`Balance de ${debt.name}`} value={debt.currentBalance} onSave={(value) => save(() => api.patchDebt(debt.id, { currentBalance: value }))} /></td>
                <td data-col="apr" data-label="APR %"><Edit label={`APR de ${debt.name}`} value={aprInput(debt.apr)} onSave={(value) => save(() => api.patchDebt(debt.id, { apr: value == null || value === "" ? null : Number(String(value).replace(",", ".")) / 100 }))} /></td>
                <td data-col="min" data-label="Mínimo"><Edit kind="number" label={`Mínimo de ${debt.name}`} value={debt.minPayment} onSave={(value) => save(() => api.patchDebt(debt.id, { minPayment: value }))} /></td>
                <td data-col="day" data-label="Día"><Edit kind="number" label={`Día de ${debt.name}`} value={debt.dueDay} onSave={(value) => save(() => api.patchDebt(debt.id, { dueDay: value }))} /><PlanButton item={debt} source="deuda" today={state.today} save={save} /></td>
                <td data-col="month" className="num calc" data-label="Este mes">{money(debt.paymentThisMonth)}</td>
                <td data-col="paid" className="num calc" data-label="Pagado">{money(debt.totalPaid)}</td>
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
                  {statusText(debt.paymentStatus)}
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
                <td data-col="actions" data-label=""><PagarButton debt={debt} state={state} save={save} /><button className="danger" type="button" onClick={() => { if (window.confirm(`¿Eliminar ${debt.name}? Los movimientos se quedan.`)) save(() => api.deleteDebt(debt.id)); }}>Quitar</button></td>
              </tr>
            ))}
            <tr className="table-total">
              <td data-col="name" data-label=""><strong>Total general</strong></td>
              <td data-col="balance" className="num" data-label="Balance">{money(debts.totalBalance)}</td>
              <td data-col="apr" className="num" data-label="APR">{pct(debts.weightedApr, 1)}</td>
              <td data-col="min" className="num" data-label="Mínimo">{money(debts.totalMin)}</td>
              <td data-col="day" data-label=""></td>
              <td data-col="month" className="num" data-label="Este mes">{money(debts.paymentThisMonth)}</td>
              <td data-col="paid" className="num" data-label="Pagado">{money(debts.totalPaid)}</td>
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
                    <span className="deudas-dinero-monto caution-text">{money(debts.overdueTotal)}</span>
                    <span className="deudas-dinero-dias muted">{debts.overdueCount} deuda(s)</span>
                  </span>
                ) : (
                  <span className="muted">—</span>
                )}
              </td>
              <td data-col="actions" data-label=""></td>
            </tr>
          </TableWorkspace>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="strategy" label="Estrategia" minSpan={4}>
      <h2>Estrategia</h2>
      <div className="ops-strip ops-strip-compact" aria-label="Estrategia de pago">
        <article className="ops-cell">
          <div className="ops-label">Avalancha #1</div>
          <div className="ops-value ops-value-sm">{debts.highest?.name || "—"}</div>
          <div className="ops-meta">{debts.highest ? pct(debts.highest.apr, 1) : "Mayor APR"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Nieve #1</div>
          <div className="ops-value ops-value-sm">{debts.smallest?.name || "—"}</div>
          <div className="ops-meta">{debts.smallest ? money(debts.smallest.balance) : "Balance más chico"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">En colección</div>
          <div className="ops-value">{debts.collections.count}</div>
          <div className="ops-meta">{money(debts.collections.balance)}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Ofertas</div>
          <div className="ops-value">{money(debts.collections.offers)}</div>
          <div className="ops-meta">Liquidación</div>
        </article>
      </div>
      <p className="hint">Pago &lt; interés → no baja. <a href="#/simulador">Simular</a>.</p>
        </WorkspacePanel>
        <WorkspacePanel id="details" label="Detalle y colección" minSpan={6}>
      <h2>Detalle y colección</h2>
      {debts.rows.map((debt) => (
        <details key={debt.id} className="block">
          <summary>
            <strong>{debt.name}</strong>
            {" · "}interés {debt.monthlyInterest == null ? "—" : money(debt.monthlyInterest)}
            {" · "}vence {fecha(debt.nextDue)}
            {debt.overdue ? (
              <>
                {" · "}
                <span className="caution-text">
                  dinero atrasado {debt.overdueAmount == null ? "sin mín." : money(debt.overdueAmount)}
                  {debt.monthsOverdue > 1 ? ` (${debt.monthsOverdue} meses)` : ""}
                </span>
              </>
            ) : null}
            {" · "}meses con el pago de este mes: {formatPayoff(debt.monthsToPayoff)}
            {" · "}avalancha {debt.avalancheRank ?? "—"}
            {" · "}nieve {debt.snowballRank ?? "—"}
          </summary>
          <DineroAtrasadoBlock debt={debt} save={save} />
          <div className="add-form">
            <Edit label={`Tipo de ${debt.name}`} placeholder="Tipo" value={debt.debtType} onSave={(value) => save(() => api.patchDebt(debt.id, { debtType: value }))} />
            <Edit kind="number" label={`Balance original de ${debt.name}`} placeholder="Balance original" value={debt.originalBalance} onSave={(value) => save(() => api.patchDebt(debt.id, { originalBalance: value }))} />
            <Edit label={`Estado de ${debt.name}`} placeholder="Estado" value={debt.status} onSave={(value) => save(() => api.patchDebt(debt.id, { status: value }))} />
            <select className="edit" aria-label={`Colección de ${debt.name}`} value={debt.inCollection || ""} onChange={(event) => save(() => api.patchDebt(debt.id, { inCollection: event.target.value }))}>
              <option value="">En colección…</option>
              <option value="No">No</option>
              <option value="Sí">Sí</option>
            </select>
            <Edit label={`Agencia de ${debt.name}`} placeholder="Agencia" value={debt.collector} onSave={(value) => save(() => api.patchDebt(debt.id, { collector: value }))} />
            <Edit label={`Oferta de ${debt.name}`} kind="number" placeholder="Oferta $" value={debt.settlementOffer} onSave={(value) => save(() => api.patchDebt(debt.id, { settlementOffer: value }))} />
            <input className="edit" type="date" aria-label={`Fecha límite de oferta de ${debt.name}`} value={debt.settlementDeadline || ""} onChange={(event) => save(() => api.patchDebt(debt.id, { settlementDeadline: event.target.value }))} />
            <Edit label={`Decisión de ${debt.name}`} placeholder="Decisión" value={debt.decision} onSave={(value) => save(() => api.patchDebt(debt.id, { decision: value }))} />
          </div>
          <Edit label={`Notas de ${debt.name}`} placeholder="Notas" value={debt.notes} onSave={(value) => save(() => api.patchDebt(debt.id, { notes: value }))} />
          <p className="hint">
            Tras pago: {money(debt.balanceAfter)} · pagado {debt.percentPaid == null ? "—" : pct(debt.percentPaid, 1)} · interés {debt.projectedInterest == null ? "—" : money(debt.projectedInterest)}
          </p>
        </details>
      ))}
        </WorkspacePanel>
        <WorkspacePanel id="payments" label="Pagos sueltos" minSpan={6}>
      <h2>Pagos sueltos</h2>
      <p className="hint">Solo si no están en el mes.</p>
      {(debts.doubleCountRisks || []).length > 0 ? (
        <p className="hint guard-hint" role="status">
          Posible doble conteo: {(debts.doubleCountRisks || []).map((row) => row.name).join(", ")} (mes + pago suelto).
        </p>
      ) : null}
      {(debts.cardPurchasePayoffRisks || []).length > 0 ? (
        <p className="hint guard-hint" role="status">
          Compra tarjeta + payoff: {(debts.cardPurchasePayoffRisks || []).map((row) => row.name).join(", ")}.
        </p>
      ) : null}
      {(debts.transferPayoffRisks || []).length > 0 ? (
        <p className="hint guard-hint" role="status">
          Transferencia a tarjeta + pago deuda: {(debts.transferPayoffRisks || []).map((row) => row.name).join(", ")}.
        </p>
      ) : null}
      <button type="button" onClick={() => save(() => api.createPayment({}))}>Agregar pago suelto</button>
      <TableWorkspace id="manual-payments" title="Pagos sueltos" columns={COL_MANUAL_PAYMENTS}>
            {state.manualPayments.length === 0 ? (
              <tr><td colSpan={5} className="muted" data-label="">No hay pagos sueltos.</td></tr>
            ) : null}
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
                        if (!window.confirm(doubleCountConfirmMessage(next))) throw new Error("cancelado");
                      }
                      await save(() => api.patchPayment(payment.id, { debtName: value }));
                    }}
                  />
                </td>
                <td data-col="date" data-label="Fecha"><input className="edit" type="date" aria-label="Fecha del pago suelto" value={payment.date || ""} onChange={(event) => save(() => api.patchPayment(payment.id, { date: event.target.value }))} /></td>
                <td data-col="amount" data-label="Monto"><Edit kind="number" label="Monto del pago suelto" value={payment.amount} onSave={(value) => save(() => api.patchPayment(payment.id, { amount: value }))} /></td>
                <td data-col="notes" data-label="Notas"><Edit label="Notas del pago suelto" value={payment.notes} onSave={(value) => save(() => api.patchPayment(payment.id, { notes: value }))} /></td>
                <td data-col="actions" data-label=""><button className="danger" type="button" onClick={() => save(() => api.deletePayment(payment.id))}>Quitar</button></td>
              </tr>
            ))}
          </TableWorkspace>
      <datalist id="debt-names">
        {debts.rows.map((debt) => <option key={debt.id} value={debt.name} />)}
      </datalist>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
