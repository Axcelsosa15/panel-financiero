import { useState } from "react";
import { api } from "../api";
import { money } from "../format";
import { Edit } from "../ui";
import EmptyState from "../EmptyState";

const KINDS = [
  ["efectivo", "Efectivo"],
  ["banco", "Banco"],
  ["tarjeta", "Tarjeta"],
  ["otro", "Otro"],
];

const KIND_LABEL = Object.fromEntries(KINDS);

export default function Cuentas({ state, save }) {
  const accounts = state.accounts?.rows || [];
  const transfers = state.transfers || [];
  const months = [...state.months.plan, ...state.months.history];
  const defaultMonthId = state.activeMonth?.id || months[0]?.id || "";
  const [name, setName] = useState("");
  const [kind, setKind] = useState("banco");
  const [opening, setOpening] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(state.today || "");
  const [monthId, setMonthId] = useState(String(defaultMonthId));
  const [notes, setNotes] = useState("");

  return (
    <main>
      <h1>Cuentas</h1>
      <p className="sub">
        Saldos líquidos por cuenta. Una transferencia mueve dinero entre cuentas y <strong>no cuenta como ingreso ni gasto</strong>.
        La cuenta en un movimiento es opcional.
      </p>

      <section className="stats" aria-label="Totales de cuentas">
        <article className="kpi">
          <div className="label">Líquido total</div>
          <div className="value">{money(state.accounts?.totalLiquid ?? 0)}</div>
          <p className="sub">{accounts.length} cuenta(s)</p>
        </article>
        <article className="kpi">
          <div className="label">Sin cuenta asignada</div>
          <div className="value">{state.accounts?.withoutAccount ?? 0}</div>
          <p className="sub">Movimientos con monto (no transferencias)</p>
        </article>
      </section>

      <h2>Tus cuentas</h2>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return;
          setName("");
          setOpening("");
          save(() => api.createAccount({ name: next, kind, openingBalance: opening === "" ? null : opening }));
        }}
      >
        <input className="edit grow" aria-label="Nombre de la cuenta" placeholder="Nueva cuenta" value={name} onChange={(event) => setName(event.target.value)} />
        <select className="edit" aria-label="Tipo de cuenta" value={kind} onChange={(event) => setKind(event.target.value)}>
          {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input className="edit" aria-label="Saldo inicial" placeholder="Saldo inicial" inputMode="decimal" value={opening} onChange={(event) => setOpening(event.target.value)} />
        <button type="submit">Agregar cuenta</button>
      </form>

      {accounts.length === 0 ? (
        <EmptyState
          title="Todavía no hay cuentas"
          body="Agrega Banco o Efectivo arriba para registrar transferencias y alimentar el Balance."
          actionHref="#/balance"
          actionLabel="Ver Balance"
        />
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Cuenta</th>
                <th>Tipo</th>
                <th>Saldo inicial</th>
                <th>Saldo actual</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {accounts.map((account) => (
                <tr key={account.id}>
                  <td className="name" data-label="Cuenta">
                    <Edit label={`Nombre de ${account.name}`} value={account.name} onSave={(value) => save(() => api.patchAccount(account.id, { name: value }))} />
                  </td>
                  <td data-label="Tipo">
                    <select
                      className="edit"
                      aria-label={`Tipo de ${account.name}`}
                      value={account.kind}
                      onChange={(event) => save(() => api.patchAccount(account.id, { kind: event.target.value }))}
                    >
                      {KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                    </select>
                  </td>
                  <td data-label="Saldo inicial">
                    <Edit
                      kind="number"
                      label={`Saldo inicial de ${account.name}`}
                      value={account.openingBalance}
                      onSave={(value) => save(() => api.patchAccount(account.id, { openingBalance: value }))}
                    />
                  </td>
                  <td className="num calc" data-label="Saldo actual">{money(account.balance)}</td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm(`¿Eliminar ${account.name}?`)) save(() => api.deleteAccount(account.id));
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Transferencia</h2>
      <p className="hint">Crea dos movimientos enlazados (salida y entrada). No cambian el flujo del mes.</p>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!fromId || !toId || !monthId) return;
          save(() => api.createTransfer({
            fromAccountId: Number(fromId),
            toAccountId: Number(toId),
            amount,
            date: date || null,
            monthId: Number(monthId),
            week: 1,
            notes: notes || null,
          })).then(() => {
            setAmount("");
            setNotes("");
          }).catch(() => {});
        }}
      >
        <select className="edit" aria-label="Cuenta origen" value={fromId} onChange={(event) => setFromId(event.target.value)} required>
          <option value="">Desde…</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
        <select className="edit" aria-label="Cuenta destino" value={toId} onChange={(event) => setToId(event.target.value)} required>
          <option value="">Hacia…</option>
          {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
        </select>
        <input className="edit" aria-label="Monto a transferir" placeholder="Monto" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} required />
        <input className="edit" type="date" aria-label="Fecha de transferencia" value={date} onChange={(event) => setDate(event.target.value)} />
        <select className="edit" aria-label="Mes de la transferencia" value={monthId} onChange={(event) => setMonthId(event.target.value)}>
          {months.map((month) => <option key={month.id} value={month.id}>{month.label}</option>)}
        </select>
        <input className="edit grow" aria-label="Notas de transferencia" placeholder="Notas" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <button type="submit" disabled={accounts.length < 2}>Transferir</button>
      </form>

      <h2>Transferencias recientes</h2>
      {transfers.length === 0 ? (
        <p className="hint">No hay transferencias todavía.</p>
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Desde</th>
                <th>Hacia</th>
                <th>Monto</th>
                <th>Notas</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {transfers.map((transfer) => (
                <tr key={transfer.groupId}>
                  <td data-label="Fecha">{transfer.date || "—"}</td>
                  <td data-label="Desde">{transfer.fromName}</td>
                  <td data-label="Hacia">{transfer.toName}</td>
                  <td className="num" data-label="Monto">{money(transfer.amount)}</td>
                  <td className="muted" data-label="Notas">{transfer.notes || ""}</td>
                  <td data-label="">
                    <button
                      className="danger"
                      type="button"
                      onClick={() => {
                        if (window.confirm("¿Eliminar esta transferencia (ambos lados)?")) {
                          save(() => api.deleteTransfer(transfer.groupId));
                        }
                      }}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="footer-note">
        Tipos: {KINDS.map(([, label]) => label).join(" · ")}. Las tarjetas pueden vivir aquí como cuenta y/o en Deudas (híbrido).
        {accounts[0] ? ` Ejemplo: ${KIND_LABEL[accounts[0].kind] || accounts[0].kind}.` : ""}
      </p>
    </main>
  );
}
