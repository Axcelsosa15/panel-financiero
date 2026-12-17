import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { money, pct, cuenta } from "../format";
import { Legend, LineChart } from "../ui";
import { themeColors } from "../themeColors";

export default function Anual({ state }) {
  const annual = state.annual;
  const series = [
    { name: "Ingreso", color: themeColors.primary, values: annual.rows.map((row) => row.ingreso) },
    { name: "Flujo neto", color: themeColors.accent, values: annual.rows.map((row) => row.flow) },
  ];
  const withData = annual.rows.filter((row) => row.hasData).length;
  const savingsRate = annual.average.ingreso ? pct(annual.average.ahorro / annual.average.ingreso, 1) : "—";

  return (
    <main className="tower anual-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de dinero</p>
          <h1>Resumen anual</h1>
        </div>
        <p className="sub tower-brief">
          {annual.average.months} meses con datos · historial aparte
        </p>
      </header>

      <PanelWorkspace page="anual" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Indicadores anuales" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores anuales">
        <article className="ops-cell">
          <div className="ops-label">Ingreso YTD</div>
          <div className="ops-value">{money(annual.ytd.ingreso)}</div>
          <div className="ops-meta">Hasta {state.activeMonth?.label || "hoy"}</div>
        </article>
        <article className={`ops-cell ${annual.ytd.flow >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Flujo YTD</div>
          <div className="ops-value">{money(annual.ytd.flow)}</div>
          <div className="ops-meta">Ahorro YTD {money(annual.ytd.ahorro)}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Promedio ingreso</div>
          <div className="ops-value">{annual.average.months ? money(annual.average.ingreso) : "—"}</div>
          <div className="ops-meta">{cuenta(annual.average.months, "mes", "meses")} con datos</div>
        </article>
        <article className={`ops-cell ${annual.average.months && annual.average.flow >= 0 ? "ops-good" : annual.average.months ? "ops-warn" : ""}`}>
          <div className="ops-label">Promedio flujo</div>
          <div className="ops-value">{annual.average.months ? money(annual.average.flow) : "—"}</div>
          <div className="ops-meta">Ahorro {savingsRate}</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Mejor mes</div>
          <div className="ops-value ops-value-sm">{annual.best || "—"}</div>
          <div className="ops-meta">Peor: {annual.worst || "—"}</div>
        </article>
        <article className={`ops-cell ${annual.negative ? "ops-warn" : ""}`}>
          <div className="ops-label">Flujo negativo</div>
          <div className="ops-value">{annual.negative}</div>
          <div className="ops-meta">Pronóstico {annual.forecast == null ? "—" : money(annual.forecast)}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Estado del plan">
        <span className="traffic-chip traffic-ok">Con datos {withData}</span>
        <span className="traffic-chip">Plan de {cuenta(annual.rows.length, "mes", "meses")}</span>
        <span className={`traffic-chip ${annual.negative ? "traffic-warn" : "traffic-ok"}`}>Negativos {annual.negative}</span>
        <span className="traffic-chip">Pendiente {annual.slope == null ? "—" : money(annual.slope)}</span>
        <span className="traffic-chip">Historial {annual.history.length}</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="months" label="Plan anual" minSpan={6}>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mes</th><th>Ingreso</th><th>Fijos</th><th>Variables</th><th>Ahorro</th><th>Deuda</th><th>Flujo</th><th>Acumulado</th><th></th>
            </tr>
          </thead>
          <tbody>
            {annual.rows.map((row) => (
              <tr key={row.label}>
                <td><a href={`#/mes/${row.monthId}`}>{row.label}</a></td>
                <td className="num">{money(row.ingreso)}</td>
                <td className="num">{money(row.fijo)}</td>
                <td className="num">{money(row.variable)}</td>
                <td className="num">{money(row.ahorro)}</td>
                <td className="num">{money(row.deuda)}</td>
                <td className="num">{money(row.flow)}</td>
                <td className="num">{money(row.cumulative)}</td>
                <td>{row.hasData ? "Con datos" : "Sin datos"}</td>
              </tr>
            ))}
            <tr>
              <td><strong>Total</strong></td>
              <td className="num">{money(annual.totals.ingreso)}</td>
              <td className="num">{money(annual.totals.fijo)}</td>
              <td className="num">{money(annual.totals.variable)}</td>
              <td className="num">{money(annual.totals.ahorro)}</td>
              <td className="num">{money(annual.totals.deuda)}</td>
              <td className="num">{money(annual.totals.flow)}</td>
              <td></td>
              <td></td>
            </tr>
            <tr>
              <td><strong>Año hasta {state.activeMonth?.label || "hoy"}</strong></td>
              <td className="num">{money(annual.ytd.ingreso)}</td>
              <td className="num">{money(annual.ytd.fijo)}</td>
              <td className="num">{money(annual.ytd.variable)}</td>
              <td className="num">{money(annual.ytd.ahorro)}</td>
              <td className="num">{money(annual.ytd.deuda)}</td>
              <td className="num">{money(annual.ytd.flow)}</td>
              <td></td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
        </WorkspacePanel>
        <WorkspacePanel id="flow" label="Ingreso y flujo" minSpan={6}>
      <h2>Ingreso y flujo</h2>
      <div className="chart-card">
        <LineChart
          label="Ingreso y flujo anual"
          series={series}
          labels={annual.rows.map((row) => row.label.slice(0, 3))}
        />
        <Legend series={series} />
      </div>
        </WorkspacePanel>
        <WorkspacePanel id="history" label="Historial" minSpan={6}>
      <h2>Historial</h2>
      <p className="hint">Fuera del plan · pagos sí suman</p>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Mes</th><th>Ingreso</th><th>Gastado</th><th>Ahorro</th><th>Flujo</th></tr></thead>
          <tbody>
            {annual.history.length === 0 ? <tr><td colSpan={5}>Sin historial.</td></tr> : null}
            {annual.history.map((row) => (
              <tr key={row.label}>
                <td><a href={`#/mes/${row.monthId}`}>{row.label}</a></td>
                <td className="num">{money(row.ingreso)}</td>
                <td className="num">{money(row.spent)}</td>
                <td className="num">{money(row.ahorro)}</td>
                <td className="num">{money(row.flow)}</td>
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
