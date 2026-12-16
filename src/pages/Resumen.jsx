import { api } from "../api";
import { moneyWhole, pct } from "../format";
import { Legend, LineChart } from "../ui";

export default function Resumen({ state, save }) {
  const dash = state.dashboard;
  const label = state.activeMonth?.label || "sin mes";
  const flowSeries = [
    { name: "Ingreso", color: "#1a6f93", values: state.annual.rows.map((row) => row.ingreso) },
    { name: "Flujo neto", color: "#d36b2c", values: state.annual.rows.map((row) => row.flow) },
  ];
  return (
    <main>
      <h1>Mi panel financiero</h1>
      <p className="sub">Mes en uso: {label} · Hoy: {state.today.split("-").reverse().join("/")}</p>
      <div className="month-row">
        <strong>Mes a ver:</strong>
        <select
          className="edit month-select"
          aria-label="Mes a ver"
          value={state.settings.monthChoice}
          onChange={(event) => save(() => api.patchSettings({ monthChoice: event.target.value }))}
        >
          <option value="AUTO">AUTO</option>
          {state.months.plan.map((month) => <option key={month.id} value={month.label}>{month.label}</option>)}
        </select>
        <span className="hint">AUTO = el mes de hoy. Elige otro mes para verlo.</span>
      </div>

      <section className="kpis" aria-label="Indicadores del mes">
        <article className="kpi">
          <div className="label">Ingreso del mes</div>
          <div className="value">{moneyWhole(dash.income, true)}</div>
          <p className="sub">Mes {label}</p>
        </article>
        <article className="kpi">
          <div className="label">Gastos del mes</div>
          <div className="value">{moneyWhole(dash.expenses, true)}</div>
          <p className="sub">Fijos + variables + deudas</p>
        </article>
        <article className="kpi">
          <div className="label">Flujo neto</div>
          <div className="value">{moneyWhole(dash.flow, true)}</div>
          <p className="sub">{dash.flow >= 0 ? "Te sobra este mes" : "Te falta este mes"}</p>
        </article>
        <article className="kpi">
          <div className="label">Ahorro del mes</div>
          <div className="value">{moneyWhole(dash.savings, true)}</div>
          <p className="sub">{pct(dash.savingsRate, 0)} de tu ingreso</p>
        </article>
        <article className="kpi">
          <div className="label">Deuda total</div>
          <div className="value">{moneyWhole(dash.totalBalance)}</div>
          <p className="sub">Interés: {moneyWhole(dash.interestMonth)} al mes</p>
        </article>
        <article className="kpi">
          <div className="label">Pago mínimo mensual</div>
          <div className="value">{moneyWhole(dash.totalMin)}</div>
          <p className="sub">APR promedio {pct(dash.weightedApr, 1)}</p>
        </article>
        <article className="kpi good">
          <div className="label">Libre de deudas</div>
          <div className="value">{dash.freeLabel}</div>
          <p className="sub">Interés total {moneyWhole(dash.simulatorInterest)}</p>
        </article>
        <article className="kpi">
          <div className="label">Por pagar en 15 días</div>
          <div className="value">{moneyWhole(dash.due15, true)}</div>
          <p className="sub">{dash.due15Count} pago(s) pendiente(s)</p>
        </article>
      </section>

      <h2>Alertas</h2>
      <section className="panel" aria-label="Alertas">
        {state.alerts.map((alert) => (
          <div key={alert.title} className={alert.count > 0 ? "alert warn" : "alert ok"}>
            <span className="badge">{alert.count > 0 ? "⚠ Revisar" : "✓ Bien"}</span>
            <span>{alert.title}</span>
            <span className="detail">{alert.detail}</span>
          </div>
        ))}
      </section>

      <h2>Ingreso y flujo neto por mes</h2>
      <div className="chart-card">
        <LineChart series={flowSeries} labels={state.annual.rows.map((row) => row.label.slice(0, 3))} />
        <Legend series={flowSeries} />
      </div>

      <h2>Ir a</h2>
      <nav className="links">
        <a href="#/balance">→ Balance de todo</a>
        <a href="#/proximos">→ Próximos pagos</a>
        <a href="#/deudas">→ Deudas</a>
        <a href="#/cuentas">→ Cuentas</a>
        <a href="#/inversiones">→ Inversiones</a>
        <a href="#/presupuesto">→ Presupuesto</a>
        <a href="#/simulador">→ Simulador</a>
        <a href="#/anual">→ Resumen anual</a>
        <a href="#/detalle">→ Vista detallada</a>
        <a href="#/categorias">→ Categorías</a>
        <a href="#/mes">→ Mes en uso</a>
        <a href="#/ayuda">→ Cómo usar</a>
      </nav>
      <p className="footer-note">Los campos amarillos se editan. Todo lo demás se calcula solo.</p>
    </main>
  );
}
