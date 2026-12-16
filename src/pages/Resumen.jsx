import { api } from "../api";
import { moneyWhole, pct } from "../format";
import { Legend, LineChart } from "../ui";
import DataLinks from "../DataLinks";

export default function Resumen({ state, save }) {
  const dash = state.dashboard;
  const label = state.activeMonth?.label || "sin mes";
  const flowSeries = [
    { name: "Ingreso", color: "#1a6f93", values: state.annual.rows.map((row) => row.ingreso) },
    { name: "Flujo neto", color: "#d36b2c", values: state.annual.rows.map((row) => row.flow) },
  ];
  const alertWarn = state.alerts.filter((alert) => alert.count > 0).length;
  const alertOk = state.alerts.length - alertWarn;

  return (
    <main className="tower resumen-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo · torre</p>
          <h1>Resumen</h1>
        </div>
        <p className="sub tower-brief">
          Sala de control del mes en uso: {label} · Hoy {state.today.split("-").reverse().join("/")}.
          Lo amarillo se edita; el resto se calcula.
        </p>
      </header>

      <DataLinks route="/" state={state} />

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

      <section className="ops-strip" aria-label="Indicadores del mes">
        <article className="ops-cell">
          <div className="ops-label">Ingreso</div>
          <div className="ops-value">{moneyWhole(dash.income, true)}</div>
          <div className="ops-meta">Mes {label}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Gastos</div>
          <div className="ops-value">{moneyWhole(dash.expenses, true)}</div>
          <div className="ops-meta">Fijos + variables + deudas</div>
        </article>
        <article className={`ops-cell ${dash.flow >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Flujo neto</div>
          <div className="ops-value">{moneyWhole(dash.flow, true)}</div>
          <div className="ops-meta">{dash.flow >= 0 ? "Te sobra este mes" : "Te falta este mes"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Ahorro</div>
          <div className="ops-value">{moneyWhole(dash.savings, true)}</div>
          <div className="ops-meta">{pct(dash.savingsRate, 0)} del ingreso</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Deuda total</div>
          <div className="ops-value">{moneyWhole(dash.totalBalance)}</div>
          <div className="ops-meta">Interés {moneyWhole(dash.interestMonth)}/mes · mín {moneyWhole(dash.totalMin)}</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Libre de deudas</div>
          <div className="ops-value ops-value-sm">{dash.freeLabel}</div>
          <div className="ops-meta">Por pagar 15d: {moneyWhole(dash.due15, true)} ({dash.due15Count})</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Alertas resumidas">
        <span className={`traffic-chip ${alertWarn ? "traffic-warn" : "traffic-ok"}`}>
          Revisar {alertWarn}
        </span>
        <span className="traffic-chip traffic-ok">Bien {alertOk}</span>
        <span className="traffic-chip">APR {pct(dash.weightedApr, 1)}</span>
        <span className="traffic-chip">Ventana 15d · {dash.due15Count} pago(s)</span>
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
        <a href="#/equity">→ Equity</a>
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
