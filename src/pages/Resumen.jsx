import { api } from "../api";
import { moneyWhole, pct } from "../format";
import { Legend, LineChart } from "../ui";
import DataLinks from "../DataLinks";
import { themeColors } from "../themeColors";

export default function Resumen({ state, save }) {
  const dash = state.dashboard;
  const label = state.activeMonth?.label || "sin mes";
  const flowSeries = [
    { name: "Ingreso", color: themeColors.primary, values: state.annual.rows.map((row) => row.ingreso) },
    { name: "Flujo neto", color: themeColors.accent, values: state.annual.rows.map((row) => row.flow) },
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
          Mes {label} · hoy {state.today.split("-").reverse().join("/")}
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
          <div className="ops-meta">Fijos + vars + deudas</div>
        </article>
        <article className={`ops-cell ${dash.flow >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Flujo neto</div>
          <div className="ops-value">{moneyWhole(dash.flow, true)}</div>
          <div className="ops-meta">{dash.flow >= 0 ? "Sobra" : "Falta"}</div>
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
          <div className="ops-meta">15d {moneyWhole(dash.due15, true)} · {dash.due15Count}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Alertas resumidas">
        <span className={`traffic-chip ${alertWarn ? "traffic-warn" : "traffic-ok"}`}>
          Revisar {alertWarn}
        </span>
        <span className="traffic-chip traffic-ok">Bien {alertOk}</span>
        <span className="traffic-chip">APR {pct(dash.weightedApr, 1)}</span>
        <span className="traffic-chip">15d · {dash.due15Count}</span>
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

      <h2>Ingreso y flujo</h2>
      <div className="chart-card">
        <LineChart series={flowSeries} labels={state.annual.rows.map((row) => row.label.slice(0, 3))} />
        <Legend series={flowSeries} />
      </div>
    </main>
  );
}
