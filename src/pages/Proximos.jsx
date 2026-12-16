import { api } from "../api";
import { fecha, money } from "../format";
import { Edit } from "../ui";
import DataLinks from "../DataLinks";
import EmptyState from "../EmptyState";

export default function Proximos({ state, save }) {
  const upcoming = state.upcoming;
  const paid = upcoming.rows.filter((row) => row.status === "Pagado ✓").length;
  const pending = upcoming.rows.length - paid;

  return (
    <main className="tower proximos-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo · torre</p>
          <h1>Próximos pagos</h1>
        </div>
        <p className="sub tower-brief">
          Sale de las deudas con día límite y de los gastos fijos con día de pago. Hoy {fecha(state.today)}.
        </p>
      </header>

      <DataLinks route="/proximos" state={state} />

      <div className="month-row">
        <span>Ventana (días)</span>
        <span style={{ width: 120 }}>
          <Edit
            kind="number"
            label="Ventana en días"
            value={state.settings.windowDays}
            onSave={(value) => save(() => api.patchSettings({ windowDays: value == null ? 30 : Math.round(Number(value)) }))}
          />
        </span>
      </div>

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
        <article className={`ops-cell ${pending ? "ops-warn" : "ops-good"}`}>
          <div className="ops-label">Pendientes</div>
          <div className="ops-value">{pending}</div>
          <div className="ops-meta">Pagados {paid}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado de próximos">
        <span className="traffic-chip traffic-ok">Pagado {paid}</span>
        <span className={`traffic-chip ${pending ? "traffic-warn" : ""}`}>Pendiente {pending}</span>
        <span className="traffic-chip">Ventana {state.settings.windowDays}d</span>
        <span className="traffic-chip">7d · {upcoming.count7}</span>
        <span className="traffic-chip">15d · {upcoming.count15}</span>
      </section>

      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Fecha</th><th>Días</th><th>Concepto</th><th>Tipo</th><th>Monto</th><th>Estado</th></tr></thead>
          <tbody>
            {upcoming.rows.length === 0 ? (
              <tr>
                <td colSpan={7}>
                  <EmptyState
                    title="Sin próximos pagos"
                    body="Llena el día límite en Deudas o el día de pago en Presupuesto (gastos fijos)."
                    actionHref="#/deudas"
                    actionLabel="Ir a Deudas"
                    secondaryHref="#/presupuesto"
                    secondaryLabel="Ir a Presupuesto"
                  />
                </td>
              </tr>
            ) : upcoming.rows.map((row, index) => (
              <tr key={`${row.name}-${row.date}-${index}`}>
                <td>{index + 1}</td>
                <td>{fecha(row.date)}</td>
                <td>{row.days}</td>
                <td>{row.name}</td>
                <td>{row.type}</td>
                <td className="num">{row.amount == null ? "Falta monto" : money(row.amount)}</td>
                <td className={row.status === "Pagado ✓" ? "ok-text" : ""}>{row.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
