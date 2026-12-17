import { PlanButton } from "../PaymentPlan";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { api } from "../api";
import { fecha, money, statusIsOk, statusText } from "../format";
import { Edit } from "../ui";
function deleteUpcoming(row) {
  if (row.source === "deuda") return api.deleteDebt(row.id);
  return api.deleteBudget(row.id);
}

export default function Proximos({ state, save, onPayment }) {
  const upcoming = state.upcoming;
  const paid = upcoming.rows.filter((row) => row.status === "Pagado ✓").length;
  const pending = upcoming.rows.length - paid;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState("date");
  const sources = [
    ...state.debts.rows.map((item) => ({ item, source: "deuda" })),
    ...state.budget.fijo.lines
      .filter((l) => !state.debts.rows.some((d) => d.name === l.name))
      .map((item) => ({ item, source: "fijo" })),
  ];
  const [key, setKey] = useState("");
  const selected = sources.find((x) => x.source + x.item.id === key);
  const rows = upcoming.rows.filter(
    (row) =>
      row.name.toLowerCase().includes(query.trim().toLowerCase()) &&
      (filter === "all" ||
        filter === row.source ||
        (filter === "paid" && row.status === "Pagado ✓") ||
        (filter === "pending" && row.status !== "Pagado ✓") ||
        (filter === "late" && row.days < 0)),
  );
  if (sort === "amount") rows.sort((a, b) => b.remaining - a.remaining);
  if (sort === "name") rows.sort((a, b) => a.name.localeCompare(b.name, "es"));

  return (
    <main className="tower proximos-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de caja</p>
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
            onSave={(value) =>
              save(() =>
                api.patchSettings({
                  windowDays: value == null ? 30 : Math.round(Number(value)),
                }),
              )
            }
          />
        </label>
      </div>

      <PanelWorkspace page="proximos" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Ventanas de pago" minSpan={4}>
          <section
            className="ops-strip ops-strip-compact"
            aria-label="Ventanas de pago"
          >
            <article className="ops-cell">
              <div className="ops-label">Hasta 7 días</div>
              <div className="ops-value">
                {money(upcoming.sum7, { dashZero: true })}
              </div>
              <div className="ops-meta">{upcoming.count7} pago(s)</div>
            </article>
            <article className="ops-cell">
              <div className="ops-label">Hasta 15 días</div>
              <div className="ops-value">
                {money(upcoming.sum15, { dashZero: true })}
              </div>
              <div className="ops-meta">{upcoming.count15} pago(s)</div>
            </article>
            <article className="ops-cell">
              <div className="ops-label">En la ventana</div>
              <div className="ops-value">{money(upcoming.sumAll)}</div>
              <div className="ops-meta">
                {upcoming.rows.length} vencimientos
              </div>
            </article>
            <article
              className={`ops-cell ${pending ? "ops-caution" : "ops-good"}`}
            >
              <div className="ops-label">Pendientes</div>
              <div className="ops-value">{pending}</div>
              <div className="ops-meta">Pagados {paid}</div>
            </article>
          </section>

          <p className="hint">
            Los totales incluyen cuotas vencidas del mes en curso y descuentan
            los abonos registrados.
          </p>
        </WorkspacePanel>
        <WorkspacePanel id="create" label="Programar pagos" minSpan={6}>
          <h2>Programar pagos</h2>
          <div className="pf-tools">
            <PlanButton today={state.today} save={save}>
              + Gasto fijo
            </PlanButton>
            <select
              className="edit"
              aria-label="Concepto existente"
              value={key}
              onChange={(e) => setKey(e.target.value)}
            >
              <option value="">Elegir deuda o gasto existente</option>
              {sources.map(({ item, source }) => (
                <option key={source + item.id} value={source + item.id}>
                  {item.name} · {source} {item.week ? " · S" + item.week : ""}{" "}
                  {item.plan ? " · " + item.plan.parts.length + " cuotas" : ""}
                </option>
              ))}
            </select>
            {selected && (
              <PlanButton {...selected} today={state.today} save={save} />
            )}
            <a href="#/deudas">Pasivos</a>
            <a href="#/presupuesto">Presupuesto</a>
          </div>
        </WorkspacePanel>
        <WorkspacePanel id="calendar" label="Calendario" minSpan={6}>
          <h2>Calendario</h2>
          <div className="pf-tools">
            <input
              type="search"
              className="edit"
              placeholder="Buscar concepto"
              aria-label="Buscar concepto"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="edit"
              aria-label="Filtrar pagos"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="all">Todos</option>
              <option value="pending">Pendientes</option>
              <option value="late">Vencidos</option>
              <option value="paid">Pagados</option>
              <option value="deuda">Deudas</option>
              <option value="fijo">Gastos fijos</option>
            </select>
            <select
              className="edit"
              aria-label="Ordenar pagos"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="date">Fecha</option>
              <option value="amount">Mayor saldo</option>
              <option value="name">Concepto A–Z</option>
            </select>
            <strong>
              {rows.length} visibles ·{" "}
              {money(rows.reduce((sum, r) => sum + (r.remaining || 0), 0))} por
              pagar
            </strong>
          </div>
          <div className="table-wrap table-cards">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Concepto</th>
                  <th>Programado</th>
                  <th>Saldo</th>
                  <th>Estado</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {!rows.length && (
                  <tr>
                    <td colSpan={6}>
                      Sin resultados. Revisa los filtros o amplía la ventana de
                      días.
                    </td>
                  </tr>
                )}
                {rows.map((row) => {
                  const firstPending = upcoming.rows.find(
                    (r) =>
                      r.id === row.id &&
                      r.source === row.source &&
                      r.date.slice(0, 7) === row.date.slice(0, 7) &&
                      r.remaining > 0,
                  );
                  const entry = sources.find(
                    (x) => x.source === row.source && x.item.id === row.id,
                  );
                  return (
                    <tr key={row.key}>
                      <td data-label="Fecha">
                        {fecha(row.date)}
                        <small className="pf-note">
                          {row.days < 0
                            ? "Vencido"
                            : row.days === 0
                              ? "Hoy"
                              : "En " + row.days + " días"}
                        </small>
                      </td>
                      <td data-label="Concepto" className="name">
                        {row.name}
                        <small className="pf-note">
                          {row.type}
                          {row.count > 1 &&
                            " · " + (row.index + 1) + "/" + row.count}
                        </small>
                        {row.note && (
                          <small className="pf-note">{row.note}</small>
                        )}
                      </td>
                      <td data-label="Programado">{money(row.amount)}</td>
                      <td data-label="Saldo">
                        <strong>{money(row.remaining)}</strong>
                      </td>
                      <td
                        data-label="Estado"
                        className={
                          statusIsOk(row.status) ? "ok-text" : "caution-text"
                        }
                      >
                        {statusText(row.status)}
                      </td>
                      <td data-label="Acciones">
                        <div className="pf-tools">
                          {firstPending === row && (
                            <button onClick={() => onPayment(row)}>
                              Registrar
                            </button>
                          )}
                          <PlanButton
                            {...entry}
                            today={state.today}
                            save={save}
                          >
                            Editar
                          </PlanButton>
                          <button
                            className="ghost"
                            onClick={() => {
                              if (
                                window.confirm(
                                  "¿Eliminar " +
                                    row.name +
                                    " y todas sus cuotas de " +
                                    (row.source === "deuda"
                                      ? "Pasivos"
                                      : "Presupuesto") +
                                    "?",
                                )
                              )
                                save(() => deleteUpcoming(row));
                            }}
                          >
                            Eliminar concepto
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
