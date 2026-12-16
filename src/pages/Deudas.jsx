import { useState } from "react";
import { api } from "../api";
import { aprInput, fecha, money, pct } from "../format";
import { Edit, formatPayoff } from "../ui";

export default function Deudas({ state, save }) {
  const [name, setName] = useState("");
  const debts = state.debts;
  return (
    <main>
      <h1>Deudas</h1>
      <p className="sub">
        Azul sobre amarillo lo llenas tú. El pago de este mes, el interés, las prioridades y el total pagado se calculan.
        Total pagado histórico: <strong>{money(debts.totalPaid)}</strong>. Cuenta cualquier movimiento con el mismo nombre, en cualquier mes, más el registro manual.
      </p>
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
      <div className="table-wrap table-cards">
        <table>
          <thead>
            <tr>
              <th>Acreedor</th>
              <th>Balance actual</th>
              <th>APR %</th>
              <th>Pago mínimo</th>
              <th>Día límite</th>
              <th>Pago este mes</th>
              <th>Total pagado</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {debts.rows.map((debt) => (
              <tr key={debt.id} className={debt.incomplete ? "missing" : ""}>
                <td className="name" data-label="Acreedor"><Edit label={`Nombre de ${debt.name}`} value={debt.name} onSave={(value) => save(() => api.patchDebt(debt.id, { name: value }))} /></td>
                <td data-label="Balance actual"><Edit kind="number" label={`Balance actual de ${debt.name}`} value={debt.currentBalance} onSave={(value) => save(() => api.patchDebt(debt.id, { currentBalance: value }))} /></td>
                <td data-label="APR %"><Edit label={`APR de ${debt.name}`} value={aprInput(debt.apr)} onSave={(value) => save(() => api.patchDebt(debt.id, { apr: value == null || value === "" ? null : Number(String(value).replace(",", ".")) / 100 }))} /></td>
                <td data-label="Pago mínimo"><Edit kind="number" label={`Pago mínimo de ${debt.name}`} value={debt.minPayment} onSave={(value) => save(() => api.patchDebt(debt.id, { minPayment: value }))} /></td>
                <td data-label="Día límite"><Edit kind="number" label={`Día límite de ${debt.name}`} value={debt.dueDay} onSave={(value) => save(() => api.patchDebt(debt.id, { dueDay: value }))} /></td>
                <td className="num calc" data-label="Pago este mes">{money(debt.paymentThisMonth)}</td>
                <td className="num calc" data-label="Total pagado">{money(debt.totalPaid)}</td>
                <td className={debt.paymentStatus === "Pagado ✓" ? "ok-text" : ""} data-label="Estado">{debt.paymentStatus || "—"}</td>
                <td data-label=""><button className="danger" type="button" onClick={() => { if (window.confirm(`¿Eliminar ${debt.name}? Los movimientos se quedan.`)) save(() => api.deleteDebt(debt.id)); }}>Quitar</button></td>
              </tr>
            ))}
            <tr className="table-total">
              <td data-label=""><strong>Total</strong></td>
              <td className="num" data-label="Balance">{money(debts.totalBalance)}</td>
              <td className="num" data-label="APR">{pct(debts.weightedApr, 1)}</td>
              <td className="num" data-label="Mínimo">{money(debts.totalMin)}</td>
              <td data-label=""></td>
              <td className="num" data-label="Pago mes">{money(debts.paymentThisMonth)}</td>
              <td className="num" data-label="Total pagado">{money(debts.totalPaid)}</td>
              <td data-label=""></td>
              <td data-label=""></td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Detalle, notas y colecciones</h2>
      {debts.rows.map((debt) => (
        <details key={debt.id} className="block">
          <summary><strong>{debt.name}</strong> · interés {debt.monthlyInterest == null ? "—" : money(debt.monthlyInterest)} · vence {fecha(debt.nextDue)} · meses con el pago de este mes: {formatPayoff(debt.monthsToPayoff)} · avalancha {debt.avalancheRank ?? "—"} · nieve {debt.snowballRank ?? "—"}</summary>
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
            Balance después del pago de este mes: {money(debt.balanceAfter)} · % pagado del original: {debt.percentPaid == null ? "—" : pct(debt.percentPaid, 1)} · interés proyectado con el pago de este mes: {debt.projectedInterest == null ? "—" : money(debt.projectedInterest)}
          </p>
        </details>
      ))}

      <h2>Estrategia</h2>
      <div className="stats">
        <article className="kpi"><div className="label">APR promedio</div><div className="value">{pct(debts.weightedApr, 1)}</div></article>
        <article className="kpi"><div className="label">Interés al mes</div><div className="value">{money(debts.interestMonth)}</div></article>
        <article className="kpi"><div className="label">Mayor APR</div><div className="value">{debts.highest?.name || "—"}</div></article>
        <article className="kpi"><div className="label">Balance más chico</div><div className="value">{debts.smallest?.name || "—"}</div></article>
        <article className="kpi"><div className="label">En colección</div><div className="value">{debts.collections.count}</div><p className="sub">{money(debts.collections.balance)}</p></article>
        <article className="kpi"><div className="label">Ofertas de liquidación</div><div className="value">{money(debts.collections.offers)}</div></article>
      </div>
      <p className="hint">Si el pago de este mes no cubre el interés, esa deuda no se paga sola. Una oferta de colección por debajo del 50% del balance suele poder negociarse.</p>

      <h2>Registro de pagos sueltos</h2>
      <p className="hint">Úsalo solo para pagos que no anotaste en un mes. Si también están en el mes, se cuentan dos veces.</p>
      <button type="button" onClick={() => save(() => api.createPayment({}))}>Agregar pago suelto</button>
      <div className="table-wrap" style={{ marginTop: 10 }}>
        <table>
          <thead><tr><th>Deuda</th><th>Fecha</th><th>Monto</th><th>Notas</th><th></th></tr></thead>
          <tbody>
            {state.manualPayments.length === 0 ? <tr><td colSpan={5} className="muted">No hay pagos sueltos.</td></tr> : null}
            {state.manualPayments.map((payment) => (
              <tr key={payment.id}>
                <td><Edit label="Deuda del pago suelto" list="debt-names" value={payment.debtName} onSave={(value) => save(() => api.patchPayment(payment.id, { debtName: value }))} /></td>
                <td><input className="edit" type="date" aria-label="Fecha del pago suelto" value={payment.date || ""} onChange={(event) => save(() => api.patchPayment(payment.id, { date: event.target.value }))} /></td>
                <td><Edit kind="number" label="Monto del pago suelto" value={payment.amount} onSave={(value) => save(() => api.patchPayment(payment.id, { amount: value }))} /></td>
                <td><Edit label="Notas del pago suelto" value={payment.notes} onSave={(value) => save(() => api.patchPayment(payment.id, { notes: value }))} /></td>
                <td><button className="danger" type="button" onClick={() => save(() => api.deletePayment(payment.id))}>Quitar</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <datalist id="debt-names">
        {debts.rows.map((debt) => <option key={debt.id} value={debt.name} />)}
      </datalist>
    </main>
  );
}
