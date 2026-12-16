import { money, pct } from "../format";
import { Legend, LineChart } from "../ui";
import DataLinks from "../DataLinks";

export default function Anual({ state }) {
  const annual = state.annual;
  const series = [
    { name: "Ingreso", color: "#1a6f93", values: annual.rows.map((row) => row.ingreso) },
    { name: "Flujo neto", color: "#d36b2c", values: annual.rows.map((row) => row.flow) },
  ];
  const withData = annual.rows.filter((row) => row.hasData).length;
  const savingsRate = annual.average.ingreso ? pct(annual.average.ahorro / annual.average.ingreso, 1) : "Sin datos";

  return (
    <main className="tower anual-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo · torre</p>
          <h1>Resumen anual</h1>
        </div>
        <p className="sub tower-brief">
          Solo entran los meses del plan. El historial (Sep y Oct 2026) se muestra aparte y no entra en totales, promedios ni tendencia.
          Meses con datos: {annual.average.months}.
        </p>
      </header>

      <DataLinks route="/anual" state={state} />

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
          <div className="ops-meta">{annual.average.months} mes(es) con datos</div>
        </article>
        <article className={`ops-cell ${annual.average.months && annual.average.flow >= 0 ? "ops-good" : annual.average.months ? "ops-warn" : ""}`}>
          <div className="ops-label">Promedio flujo</div>
          <div className="ops-value">{annual.average.months ? money(annual.average.flow) : "—"}</div>
          <div className="ops-meta">Ahorro avg {savingsRate}</div>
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
        <span className="traffic-chip">Plan {annual.rows.length} mes(es)</span>
        <span className={`traffic-chip ${annual.negative ? "traffic-warn" : "traffic-ok"}`}>Negativos {annual.negative}</span>
        <span className="traffic-chip">Pendiente {annual.slope == null ? "—" : money(annual.slope)}</span>
        <span className="traffic-chip">Historial {annual.history.length}</span>
      </section>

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

      <h2>Indicadores</h2>
      <section className="panel" style={{ padding: "4px 16px" }}>
        <div className="metric"><span>Promedio mensual de ingreso (meses con datos)</span><b>{annual.average.months ? money(annual.average.ingreso) : "Sin datos"}</b></div>
        <div className="metric"><span>Promedio de flujo neto</span><b>{annual.average.months ? money(annual.average.flow) : "Sin datos"}</b></div>
        <div className="metric"><span>Tasa de ahorro promedio</span><b>{savingsRate}</b></div>
        <div className="metric"><span>Mejor mes</span><b>{annual.best || "—"}</b></div>
        <div className="metric"><span>Peor mes</span><b>{annual.worst || "—"}</b></div>
        <div className="metric"><span>Meses con flujo negativo</span><b>{annual.negative}</b></div>
        <div className="metric"><span>Pendiente del flujo</span><b>{annual.slope == null ? "Faltan datos" : money(annual.slope)}</b></div>
        <div className="metric"><span>Pronóstico del mes siguiente</span><b>{annual.forecast == null ? "Faltan datos" : money(annual.forecast)}</b></div>
      </section>

      <h2>Ingreso y flujo</h2>
      <div className="chart-card">
        <LineChart series={series} labels={annual.rows.map((row) => row.label.slice(0, 3))} />
        <Legend series={series} />
      </div>

      <h2>Historial anterior</h2>
      <p className="hint">Estos meses no entran en el panel de 12 meses. Sus pagos sí cuentan en el total pagado de cada deuda.</p>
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
    </main>
  );
}
