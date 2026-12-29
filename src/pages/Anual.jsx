import { CardDetailRows, moneyRecorded } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { money, pct, cuenta, mesCorto, mesLegible } from "../format";
import { Legend, LineChart } from "../ui";
import { themeColors } from "../themeColors";
import { monthReportHref } from "../monthReport.js";
import "./anual.css";

const tone = (value) => (Number(value) < 0 ? "anual-neg" : "");
const signed = (value) => (Number(value) > 0 ? `+${money(value)}` : money(value));

export default function Anual({ state, inFrame = false }) {
  const annual = state.annual;
  const series = [
    { name: "Ingreso", color: themeColors.primary, values: annual.rows.map((row) => row.ingreso) },
    { name: "Gastos", color: themeColors.negative, dash: "4 3", values: annual.rows.map((row) => (Number(row.fijo) || 0) + (Number(row.variable) || 0)) },
    { name: "Flujo neto", color: themeColors.accent, values: annual.rows.map((row) => row.flow) },
  ];
  const activeId = state.activeMonth?.id;
  const currentMonth = typeof state.today === "string" ? state.today.slice(0,7) : null;
  const monthKey = row => `${row.month.year}-${String(row.month.month).padStart(2,"0")}`;
  const selected = annual.rows.findIndex(row=>row.monthId===activeId);
  const ytdRows = selected < 0 ? [] : annual.rows.filter(row => Number(row.month.year) === Number(state.activeMonth.year) && Number(row.month.month) <= Number(state.activeMonth.month));
  const hasAccumulatedData = ytdRows.some(row=>row.hasData);

  // Los promedios salen de meses cerrados; el primer mes, de lo que lleves.
  const provisional=Boolean(annual.average.provisional),pendingMonths=annual.evidence?.pendingMonths||[];
  const base = annual.average.closed
    ? cuenta(annual.average.closed, "mes cerrado", "meses cerrados")
    : "Con lo que llevas este mes";
  const historyTotals = annual.history.reduce((acc, row) => ({
    ingreso: acc.ingreso + (Number(row.ingreso) || 0),
    spent: acc.spent + (Number(row.spent) || 0),
    ahorro: acc.ahorro + (Number(row.ahorro) || 0),
    flow: acc.flow + (Number(row.flow) || 0),
  }), { ingreso: 0, spent: 0, ahorro: 0, flow: 0 });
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
          {cuenta(withData, "mes", "meses")} con datos en el plan · {cuenta(annual.history.length, "mes", "meses")} de historial
        </p>
      </header>
      <WorkflowBar />

      <PanelWorkspace page="anual" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Indicadores anuales" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores anuales">
        <ExpandableCard as="article" className="ops-cell" label="ingreso acumulado" summary={<>
          <div className="ops-label">Ingreso acumulado del año</div>
          <div className="ops-value">{hasAccumulatedData ? money(annual.ytd.ingreso) : "—"}</div>
          <div className="ops-meta">Hasta {state.activeMonth?.label ? mesLegible(state.activeMonth.label) : "hoy"}</div>
        </>} details={<CardDetailRows rows={ytdRows.filter(row=>row.hasData).map(row=>[mesLegible(row.label),moneyRecorded(row.ingreso)])} note="Plan del año seleccionado hasta el mes activo; no es una observación confirmada de cada mes."/>}/>
        <ExpandableCard as="article" className={`ops-cell ${!hasAccumulatedData ? "" : annual.ytd.flow >= 0 ? "ops-good" : "ops-warn"}`} label="flujo acumulado" summary={<>
          <div className="ops-label">{annual.ytd.flow >= 0 ? "Sobrante del plan hasta el mes" : "Faltante del plan hasta el mes"}</div>
          <div className="ops-value">{hasAccumulatedData ? money(annual.ytd.flow) : "—"}</div>
          <div className="ops-meta">{hasAccumulatedData ? `Ahorrado del plan ${money(annual.ytd.ahorro)}` : "Sin movimientos en ese período"}</div>
        </>} details={<CardDetailRows rows={ytdRows.filter(row=>row.hasData).map(row=>[mesLegible(row.label),moneyRecorded(row.flow)])} note="Flujo registrado del año seleccionado hasta el mes activo."/>}/>
        <ExpandableCard as="article" className={`ops-cell${provisional?" ops-caution":""}`} label="ingreso promedio" summary={<>
          <div className="ops-label">Ingreso promedio</div>
          <div className="ops-value">{annual.average.months ? money(annual.average.ingreso) : "—"}</div>
          <div className="ops-meta">{annual.average.months ? `${base}${provisional?" · base parcial":""}` : provisional ? "Sin meses confirmados" : "Sin meses con datos"}</div>
        </>} details={<CardDetailRows rows={annual.average.months?[["Meses que entran al cálculo",annual.average.months],["Meses cerrados",annual.average.closed],["Ingreso promedio",moneyRecorded(annual.average.ingreso)],...pendingMonths.map(row=>[mesCorto(row.label),`${row.count} por confirmar`])]:pendingMonths.map(row=>[mesCorto(row.label),`${row.count} por confirmar`])} note={provisional?"Base parcial; los meses afectados no entran en el promedio.":base}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${provisional?"ops-caution":annual.average.months && annual.average.flow >= 0 ? "ops-good" : annual.average.months ? "ops-warn" : ""}`} label="sobrante promedio" summary={<>
          <div className="ops-label">Sobrante promedio</div>
          <div className="ops-value">{annual.average.months ? money(annual.average.flow) : "—"}</div>
          <div className="ops-meta">{provisional ? "Base por confirmar" : annual.average.months ? `Ahorras ${savingsRate} del ingreso` : "Sin meses con datos"}</div>
        </>} details={<CardDetailRows rows={annual.average.months?[["Ingreso promedio",moneyRecorded(annual.average.ingreso)],["Fijos",moneyRecorded(annual.average.fijo)],["Variables",moneyRecorded(annual.average.variable)],["Ahorro",moneyRecorded(annual.average.ahorro)],["Deudas",moneyRecorded(annual.average.deuda)],["Sobrante promedio",moneyRecorded(annual.average.flow)]]:[]} note={provisional?"Promedio parcial de registros confirmados.":base}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${annual.best && annual.bestFlow < 0 ? "ops-warn" : annual.best && annual.bestFlow > 0 && !provisional ? "ops-good" : ""}`} label="mejor mes" summary={<>
          <div className="ops-label">{provisional?"Mejor mes confirmado":"Mejor mes"}</div>
          <div className="ops-value ops-value-sm">{annual.best || "—"}</div>
          <div className="ops-meta">{annual.best
            ? `${annual.bestFlow != null ? `${signed(annual.bestFlow)} · ` : ""}El más flojo: ${annual.worst}${annual.worstFlow != null ? ` (${signed(annual.worstFlow)})` : ""}`
            : provisional ? "Historial por confirmar" : "Aparece cuando anotes movimientos"}</div>
        </>} details={<CardDetailRows rows={annual.best?[[mesLegible(annual.best),moneyRecorded(annual.bestFlow)],[mesLegible(annual.worst),moneyRecorded(annual.worstFlow)]]:[]} note={provisional?"Comparación de meses confirmados.":"Comparación de la base observada."}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${annual.negative ? "ops-warn" : ""}`} label="meses en negativo" summary={<>
          <div className="ops-label">Meses del plan en negativo</div>
          <div className="ops-value">{annual.negative}</div>
          <div className="ops-meta">{annual.forecast == null ? (provisional ? "Pronóstico por confirmar" : "Con 2 meses cerrados estimo el próximo") : `Estimado para ${annual.forecastLabel}: ${money(annual.forecast)}`}</div>
        </>} details={<CardDetailRows rows={annual.rows.filter(row=>row.flow<0).map(row=>[mesLegible(row.label),moneyRecorded(row.flow)])} note="Meses en negativo del plan registrado, no necesariamente una pérdida realizada."/>}/>
      </section>

      {provisional&&<section className="panel anual-evidence" aria-label="Evidencia histórica pendiente">
        <strong>Historial por confirmar</strong>
        <p className="hint">{cuenta(annual.evidence.excludedRows,"movimiento","movimientos")} con fecha, sección, importe o mes sin confirmar. Los meses afectados no entran en el promedio ni en el pronóstico; el plan registrado conserva sus importes.</p>
        <div className="traffic-board">{pendingMonths.map(row=><a key={row.monthId} className="traffic-chip traffic-warn" href={`#/mes/${row.monthId}`}>Revisar {mesCorto(row.label)} · {cuenta(row.count,"movimiento","movimientos")}</a>)}</div>
      </section>}
      <section className="traffic-board" aria-label="Estado del plan">
        <span className={`traffic-chip ${withData ? "traffic-ok" : ""}`}>{cuenta(withData, "mes", "meses")} con datos</span>
        <span className="traffic-chip">Plan de {cuenta(annual.rows.length, "mes", "meses")}</span>
        <span className={`traffic-chip ${annual.negative ? "traffic-warn" : withData ? "traffic-ok" : ""}`}>{!withData ? "Sin registros para evaluar faltantes" : annual.negative ? `${cuenta(annual.negative, "mes", "meses")} del plan en negativo` : "Ningún mes registrado en negativo"}</span>
        <span className="traffic-chip">{annual.slope == null ? (provisional?"Tendencia: historial por confirmar":"Tendencia: faltan meses cerrados") : Math.abs(annual.slope) < 0.5 ? "Tendencia: estable" : annual.slope > 0 ? `Tendencia: sube ${money(annual.slope)} al mes` : `Tendencia: baja ${money(-annual.slope)} al mes`}</span>
        <span className="traffic-chip">{cuenta(annual.history.length, "mes", "meses")} de historial</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="months" label="Plan anual" minSpan={6}>
      <h2>Plan mes a mes</h2>
      <p className="hint">Toca un mes para abrirlo. El rojo señala un faltante registrado en el plan; los meses futuros aún son previsiones.</p>
      <div className="table-wrap table-cards">
        <table>
          <thead>
            <tr>
              <th>Mes</th><th>Ingreso</th><th>Fijos</th><th>Variables</th><th>Ahorro</th><th>Deuda</th><th>Flujo</th><th>Acumulado</th><th></th>
            </tr>
          </thead>
          <tbody>
            {annual.rows.map((row) => {
              const isActive = activeId != null && row.monthId === activeId;
              const key = monthKey(row);
              const isCurrent = currentMonth === key;
              const isFuture = currentMonth != null && key > currentMonth;
              const classes = [isActive ? "anual-active" : "", row.hasData && row.flow < 0 ? "anual-row-neg" : "", row.hasData ? "" : "anual-empty"].filter(Boolean).join(" ");
              return (
              <tr key={row.label} className={classes}>
                <td className="name" data-label="Mes"><a href={`#/mes/${row.monthId}`}>{mesCorto(row.label)}</a>{isCurrent ? <span className="anual-badge">Este mes</span> : isActive ? <span className="anual-badge">Seleccionado</span> : null} <a className="anual-report" href={monthReportHref(row.monthId, inFrame)}>Reporte</a></td>
                <td className="num" data-label="Ingreso">{money(row.ingreso)}</td>
                <td className="num" data-label="Fijos">{money(row.fijo)}</td>
                <td className="num" data-label="Variables">{money(row.variable)}</td>
                <td className="num" data-label="Ahorro">{money(row.ahorro)}</td>
                <td className="num" data-label="Deuda">{money(row.deuda)}</td>
                <td className={`num ${tone(row.flow)}`} data-label="Flujo">{money(row.flow)}</td>
                <td className={`num ${tone(row.cumulative)}`} data-label="Acumulado">{money(row.cumulative)}</td>
                <td data-label="Datos">{row.evidencePending>0 ? "Por confirmar" : row.hasData ? isFuture ? "Previsto" : isCurrent ? "En curso" : "Registrado" : "Sin datos"}</td>
              </tr>
              );
            })}
            <tr className="table-total">
              <td className="name" data-label="Total"><strong>Total del plan</strong></td>
              <td className="num" data-label="Ingreso">{money(annual.totals.ingreso)}</td>
              <td className="num" data-label="Fijos">{money(annual.totals.fijo)}</td>
              <td className="num" data-label="Variables">{money(annual.totals.variable)}</td>
              <td className="num" data-label="Ahorro">{money(annual.totals.ahorro)}</td>
              <td className="num" data-label="Deuda">{money(annual.totals.deuda)}</td>
              <td className={`num ${tone(annual.totals.flow)}`} data-label="Flujo">{money(annual.totals.flow)}</td>
              <td data-label=""></td>
              <td data-label=""></td>
            </tr>
            <tr className="table-total">
              <td className="name" data-label="Hasta ahora"><strong>Año hasta {state.activeMonth?.label ? mesLegible(state.activeMonth.label) : "hoy"}</strong></td>
              <td className="num" data-label="Ingreso">{money(annual.ytd.ingreso)}</td>
              <td className="num" data-label="Fijos">{money(annual.ytd.fijo)}</td>
              <td className="num" data-label="Variables">{money(annual.ytd.variable)}</td>
              <td className="num" data-label="Ahorro">{money(annual.ytd.ahorro)}</td>
              <td className="num" data-label="Deuda">{money(annual.ytd.deuda)}</td>
              <td className={`num ${tone(annual.ytd.flow)}`} data-label="Flujo">{money(annual.ytd.flow)}</td>
              <td data-label=""></td>
              <td data-label=""></td>
            </tr>
          </tbody>
        </table>
      </div>
        </WorkspacePanel>
        <WorkspacePanel id="flow" label="Ingreso y flujo" minSpan={6}>
      <h2>Ingreso y flujo</h2>
      {withData === 0 ? <p className="muted">Todavía no hay meses con movimientos en el plan. La gráfica aparece cuando anotes el primero.</p> : <div className="chart-card">
        <LineChart
          label="Ingreso y flujo anual"
          series={series}
          labels={annual.rows.map((row) => row.label.slice(0, 3))}
        />
        <Legend series={series} />
      </div>}
        </WorkspacePanel>
        <WorkspacePanel id="history" label="Historial" minSpan={6}>
      <h2>Historial</h2>
      <p className="hint">Meses anteriores al plan. No entran en los totales de arriba, pero los pagos de deuda que anotaste ahí sí cuentan en tus deudas.</p>
      <div className="table-wrap table-cards">
        <table>
          <thead><tr><th>Mes</th><th>Ingreso</th><th>Gastado</th><th>Ahorro</th><th>Flujo</th></tr></thead>
          <tbody>
            {annual.history.length === 0 ? <tr><td colSpan={5} data-label="">Sin historial todavía. Los meses anteriores al plan aparecen aquí.</td></tr> : null}
            {annual.history.map((row) => (
              <tr key={row.label} className={row.flow < 0 ? "anual-row-neg" : ""}>
                <td className="name" data-label="Mes"><a href={`#/mes/${row.monthId}`}>{mesCorto(row.label)}</a> <a className="anual-report" href={monthReportHref(row.monthId, inFrame)}>Reporte</a></td>
                <td className="num" data-label="Ingreso">{money(row.ingreso)}</td>
                <td className="num" data-label="Gastado">{money(row.spent)}</td>
                <td className="num" data-label="Ahorro">{money(row.ahorro)}</td>
                <td className={`num ${tone(row.flow)}`} data-label="Flujo">{money(row.flow)}</td>
              </tr>
            ))}
            {annual.history.length > 1 && (
              <tr className="table-total">
                <td className="name" data-label="Total"><strong>Total del historial</strong></td>
                <td className="num" data-label="Ingreso">{money(historyTotals.ingreso)}</td>
                <td className="num" data-label="Gastado">{money(historyTotals.spent)}</td>
                <td className="num" data-label="Ahorro">{money(historyTotals.ahorro)}</td>
                <td className={`num ${tone(historyTotals.flow)}`} data-label="Flujo">{money(historyTotals.flow)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
