import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { api } from "../api";
import { fecha, money, statusIsOk, statusText } from "../format";
import { Edit } from "../ui";
import EmptyState from "../EmptyState";

function patchUpcoming(row, patch) {
  if (row.source === "deuda") {
    const body = {};
    if ("name" in patch) body.name = patch.name;
    if ("amount" in patch) body.minPayment = patch.amount;
    if ("dueDay" in patch) body.dueDay = patch.dueDay;
    return api.patchDebt(row.id, body);
  }
  const body = {};
  if ("name" in patch) body.name = patch.name;
  if ("amount" in patch) body.monthlyAmount = patch.amount;
  if ("dueDay" in patch) body.dueDay = patch.dueDay;
  return api.patchBudget(row.id, body);
}

function deleteUpcoming(row) {
  if (row.source === "deuda") return api.deleteDebt(row.id);
  return api.deleteBudget(row.id);
}

export default function Proximos({ state, save }) {
  const upcoming = state.upcoming;
  const paid = upcoming.rows.filter((row) => row.status === "Pagado ✓").length;
  const pending = upcoming.rows.length - paid;
  const [name, setName] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [amount, setAmount] = useState("");

  const fijoNames = (state.budget?.fijo?.lines || []).map((line) => line.name).filter(Boolean);
  const categoryFijo = state.categories
    .filter((category) => category.group === "fijo")
    .map((category) => category.name);

  return (
    <main className="tower proximos-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo · torre</p>
          <h1>Próximos</h1>
        </div>
        <p className="sub tower-brief">
          Pasivos y fijos · hoy {fecha(state.today)}
        </p>
      </header>

      <div className="month-row herramientas-controls">
        <label className="herramientas-field">
          <span className="muted">Ventana (días)</span>
          <Edit
            kind="number"
            label="Ventana en días"
            value={state.settings.windowDays}
            onSave={(value) => save(() => api.patchSettings({ windowDays: value == null ? 30 : Math.round(Number(value)) }))}
          />
        </label>
      </div>

      <PanelWorkspace page="proximos" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Ventanas de pago" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Ventanas de pago">
        <article className="ops-cell">
          <div className="ops-label">En 7 días</div>
          <div className="ops-value">{money(upcoming.sum7, { dashZero: true })}</div>
          <div className="ops-meta">{upcoming.count7} pago(s)</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">En 15 días</div>
          <div className="ops-value">{money(upcoming.sum15, { dashZero: true })}</div>
          <div className="ops-meta">{upcoming.count15} pago(s)</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">En la ventana</div>
          <div className="ops-value">{money(upcoming.sumAll)}</div>
          <div className="ops-meta">{upcoming.rows.length} concepto(s)</div>
        </article>
        <article className={`ops-cell ${pending ? "ops-caution" : "ops-good"}`}>
          <div className="ops-label">Pendientes</div>
          <div className="ops-value">{pending}</div>
          <div className="ops-meta">Pagados {paid}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado de próximos">
        <span className="traffic-chip traffic-ok">Pagado {paid}</span>
        <span className={`traffic-chip ${pending ? "traffic-warning" : ""}`}>Pendiente {pending}</span>
        <span className="traffic-chip">Ventana {state.settings.windowDays}d</span>
        <span className="traffic-chip">7d · {upcoming.count7}</span>
        <span className="traffic-chip">15d · {upcoming.count15}</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="create" label="Agregar vencimiento" minSpan={6}>
      <h2>Agregar</h2>
      <p className="hint">
        Fijo + día aquí · o edita día/mínimo en <a href="#/deudas">Pasivos</a>
        {" · "}
        líneas fijas en <a href="#/presupuesto">Presupuesto</a>
      </p>
      <form
        className="add-form"
        onSubmit={(event) => {
          event.preventDefault();
          const next = name.trim();
          if (!next) return;
          const day = dueDay.trim() === "" ? null : dueDay.trim();
          const monthlyAmount = amount.trim() === "" ? null : amount.trim();
          setName("");
          setDueDay("");
          setAmount("");
          save(() => api.createBudget({ group: "fijo", name: next, dueDay: day, monthlyAmount }));
        }}
      >
        <input
          className="edit grow"
          list="proximos-fijo-names"
          aria-label="Concepto del próximo pago"
          placeholder="Concepto"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <input
          className="edit"
          style={{ width: 88 }}
          inputMode="numeric"
          aria-label="Día de pago"
          placeholder="Día"
          value={dueDay}
          onChange={(event) => setDueDay(event.target.value)}
        />
        <input
          className="edit"
          style={{ width: 120 }}
          inputMode="decimal"
          aria-label="Monto del pago"
          placeholder="Monto"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <button type="submit">Agregar</button>
      </form>
      <datalist id="proximos-fijo-names">
        {[...new Set([...categoryFijo, ...fijoNames])].map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>
        </WorkspacePanel>
        <WorkspacePanel id="calendar" label="Calendario" minSpan={6}>
      <h2>Calendario</h2>
      <div className="table-wrap table-cards">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Fecha</th>
              <th>Días</th>
              <th>Concepto</th>
              <th>Tipo</th>
              <th>Día</th>
              <th>Monto</th>
              <th>Estado</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {upcoming.rows.length === 0 ? (
              <tr>
                <td colSpan={9}>
                  <EmptyState
                    title="Sin próximos"
                    body="Agrega un fijo arriba, o pon día de pago en Pasivos / Presupuesto."
                    actionHref="#/deudas"
                    actionLabel="Ir a Pasivos"
                    secondaryHref="#/presupuesto"
                    secondaryLabel="Ir a Presupuesto"
                  />
                </td>
              </tr>
            ) : upcoming.rows.map((row, index) => (
              <tr key={`${row.source}-${row.id}-${row.date}`}>
                <td data-label="#">{index + 1}</td>
                <td data-label="Fecha">{fecha(row.date)}</td>
                <td data-label="Días">{row.days}</td>
                <td className="name" data-label="Concepto">
                  <Edit
                    label={`Concepto de ${row.name}`}
                    value={row.name}
                    onSave={(value) => save(() => patchUpcoming(row, { name: value }))}
                  />
                </td>
                <td data-label="Tipo">{row.type}</td>
                <td data-label="Día">
                  <Edit
                    kind="number"
                    label={`Día de pago de ${row.name}`}
                    value={row.dueDay}
                    onSave={(value) => save(() => patchUpcoming(row, { dueDay: value }))}
                  />
                </td>
                <td data-label="Monto">
                  <Edit
                    kind="number"
                    label={`Monto de ${row.name}`}
                    value={row.amount}
                    onSave={(value) => save(() => patchUpcoming(row, { amount: value }))}
                  />
                </td>
                <td
                  className={
                    statusIsOk(row.status)
                      ? "ok-text"
                      : row.status === "Pendiente" || row.status === "Pago parcial"
                        ? "caution-text"
                        : ""
                  }
                  data-label="Estado"
                >
                  {statusText(row.status)}
                </td>
                <td data-label="">
                  <button
                    className="danger"
                    type="button"
                    onClick={() => {
                      const label = row.source === "deuda"
                        ? `¿Quitar la deuda ${row.name}? También desaparece de Pasivos.`
                        : `¿Quitar el gasto fijo ${row.name}?`;
                      if (window.confirm(label)) save(() => deleteUpcoming(row));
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
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
