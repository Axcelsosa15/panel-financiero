import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { api } from "../api";
import { money, cuenta } from "../format";
import { Edit } from "../ui";
import EmptyState from "../EmptyState";

const KINDS = [
  ["efectivo", "Efectivo"],
  ["banco", "Banco"],
  ["tarjeta", "Tarjeta"],
  ["otro", "Otro"],
];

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

  const kindCounts = KINDS.map(([value, label]) => ({
    value,
    label,
    count: accounts.filter((account) => (account.kind || "otro") === value).length,
  })).filter((row) => row.count > 0);
  const without = state.accounts?.withoutAccount ?? 0;

  return (
    <main className="tower cuentas-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio</p>
          <h1>Cuentas</h1>
        </div>
        <p className="sub tower-brief">Banco, efectivo y tarjetas: el dinero que puedes usar</p>
      </header>

      <PanelWorkspace page="cuentas" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Totales de cuentas" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Totales de cuentas">
        <article className="ops-cell">
          <div className="ops-label">Dinero disponible</div>
          <div className="ops-value">{money(state.accounts?.totalLiquid ?? 0)}</div>
          <div className="ops-meta">{cuenta(accounts.length, "cuenta", "cuentas")}</div>
        </article>
        <article className={`ops-cell ${without ? "ops-warn" : ""}`}>
          <div className="ops-label">Movimientos sin cuenta</div>
          <div className="ops-value">{without}</div>
          <div className="ops-meta">{without ? "No cambian ningún saldo hasta que les pongas cuenta" : "Todos tienen cuenta"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Transferencias</div>
          <div className="ops-value">{transfers.length}</div>
          <div className="ops-meta">Mueven dinero entre tus cuentas; no cuentan como gasto</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Tipos de cuenta</div>
          <div className="ops-value">{kindCounts.length}</div>
          <div className="ops-meta">{kindCounts.map((row) => row.label).join(" · ") || "Aún no agregas cuentas"}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado de cuentas">
        {kindCounts.map((row) => (
          <span className="traffic-chip" key={row.value}>{row.label} {row.count}</span>
        ))}
        <span className={`traffic-chip ${without ? "traffic-warn" : "traffic-ok"}`}>{without ? `${cuenta(without, "movimiento", "movimientos")} sin cuenta` : "Todos los movimientos con cuenta"}</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="accounts" label="Cuentas" minSpan={6}>
      <h2>Cuentas</h2>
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
          title="Sin cuentas"
          body="Agrega Banco o Efectivo."
          actionHref="#/balance"
          actionLabel="Ver Balance"
          secondaryHref="#/equity"
          secondaryLabel="Ir a Capital"
        />
      ) : (
        <div className="table-wrap table-cards">
          <table>
            <thead>
              <tr>
                <th>Cuenta</th>
                <th>Tipo</th>
                <th>Inicial</th>
                <th>Actual</th>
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
                  <td data-label="Inicial">
                    <Edit
                      kind="number"
                      label={`Saldo inicial de ${account.name}`}
                      value={account.openingBalance}
                      onSave={(value) => save(() => api.patchAccount(account.id, { openingBalance: value }))}
                    />
                  </td>
                  <td className="num calc" data-label="Actual">{money(account.balance)}</td>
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
        </WorkspacePanel>
        <WorkspacePanel id="transfer" label="Nueva transferencia" minSpan={6}>
      <h2 id="transferencia">Transferencia</h2>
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
        </WorkspacePanel>
        <WorkspacePanel id="history" label="Transferencias" minSpan={6}>
      <h2>Transferencias</h2>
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
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
