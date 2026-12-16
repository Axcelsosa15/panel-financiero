import { api } from "../api";
import { fecha, money } from "../format";
import { Edit } from "../ui";

export default function Proximos({ state, save }) {
  const upcoming = state.upcoming;
  return (
    <main>
      <h1>Próximos pagos</h1>
      <p className="sub">Sale de las deudas con día límite y de los gastos fijos con día de pago. Hoy {fecha(state.today)}.</p>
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
      <section className="stats">
        <article className="kpi"><div className="label">En 7 días</div><div className="value">{money(upcoming.sum7, { dashZero: true })}</div><p className="sub">{upcoming.count7} pago(s)</p></article>
        <article className="kpi"><div className="label">En 15 días</div><div className="value">{money(upcoming.sum15, { dashZero: true })}</div><p className="sub">{upcoming.count15} pago(s)</p></article>
        <article className="kpi"><div className="label">En la ventana</div><div className="value">{money(upcoming.sumAll)}</div><p className="sub">{upcoming.rows.length} concepto(s)</p></article>
      </section>
      <div className="table-wrap">
        <table>
          <thead><tr><th>#</th><th>Fecha</th><th>Días</th><th>Concepto</th><th>Tipo</th><th>Monto</th><th>Estado</th></tr></thead>
          <tbody>
            {upcoming.rows.length === 0 ? (
              <tr><td colSpan={7}>¿Lista vacía? Llena el día límite en Deudas o el día de pago en Presupuesto.</td></tr>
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
