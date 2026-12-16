import { api } from "../api";
import { fecha, money, pct } from "../format";
import { Edit, formatPayoff } from "../ui";

export default function Detalle({ state, save }) {
  const dash = state.dashboard;
  const k = state.kpis;
  const active = state.activeMonth?.label || "—";
  return (
    <main>
      <h1>Vista detallada</h1>
      <p className="sub">El mes se elige en Resumen. Ahora mismo es {active}. Hoy {fecha(state.today)}.</p>

      <h2>Métricas</h2>
      <section className="panel" style={{ padding: "4px 16px" }}>
        <Metric label="Ingreso del mes" value={money(dash.income)} />
        <Metric label="Gastos fijos del mes" value={money(dash.fixed)} />
        <Metric label="Gastos variables del mes" value={money(dash.variable)} />
        <Metric label="Ahorro del mes" value={money(dash.savings)} />
        <Metric label="Pago a deudas del mes" value={money(dash.debtPaid)} />
        <Metric label="Flujo neto (ingreso − todo lo demás)" value={money(dash.flow)} />
        <Metric label="Deuda total pendiente" value={money(dash.totalBalance)} />
        <Metric label="Pago mínimo mensual" value={money(dash.totalMin)} />
        <Metric label="APR promedio ponderado" value={pct(dash.weightedApr, 1)} />
        <Metric label="Interés que pagas al mes" value={money(dash.interestMonth)} />
        <Metric label="% del ingreso que se va en el pago mínimo" value={dash.income ? pct(dash.totalMin / dash.income, 1) : "0%"} />
        <Metric label="Cuentas en colección" value={String(state.debts.collections.count)} />
        <Metric label="Deuda total en colección" value={money(state.debts.collections.balance)} />
      </section>

      <h2>Semáforo</h2>
      <section className="panel" style={{ padding: "4px 16px" }}>
        <Metric label="Flujo neto del mes" value={state.traffic.flow} />
        <Metric label="Deudas que no se pagan solas" value={state.traffic.coverage} />
      </section>

      <h2>Sugerencias</h2>
      {state.suggestions.map((text) => (
        <p key={text} className={text.startsWith("Tus números") ? "suggest good" : "suggest"}>{text}</p>
      ))}

      <h2>Indicadores</h2>
      <section className="panel" style={{ padding: "4px 16px" }}>
        <Metric label="Tasa de ahorro (ahorro ÷ ingreso)" value={pct(k.savingsRate, 1)} />
        <Metric label="Pagos a deudas ÷ ingreso del mes" value={pct(k.debtPayRate, 1)} />
        <Metric label="Pagos mínimos ÷ ingreso promedio mensual" value={k.minVsAverageIncome == null ? "Sin datos" : pct(k.minVsAverageIncome, 1)} />
        <Metric label="Deuda total ÷ ingreso anual estimado" value={k.debtVsAnnualIncome == null ? "Sin datos" : pct(k.debtVsAnnualIncome, 1)} />
        <div className="metric">
          <span>Fondo de emergencia actual</span>
          <span style={{ width: 160 }}>
            <Edit
              kind="number"
              label="Fondo de emergencia"
              placeholder="Vacío"
              value={state.settings.emergencyFund}
              onSave={(value) => save(() => api.patchSettings({ emergencyFund: value }))}
            />
          </span>
        </div>
        <Metric label="Gasto mensual promedio (fijo + variable + deuda)" value={state.annual.average.months ? money(k.averageSpend) : "Sin datos"} />
        <Metric label="Meses cubiertos por el fondo" value={k.emergencyMonths == null ? "Falta llenar el fondo" : String(Math.round(k.emergencyMonths * 10) / 10)} />
        <Metric label="Días transcurridos / restantes del mes" value={`${k.elapsed} / ${k.remaining}`} />
        <Metric label="Gasto diario promedio (fijo + variable)" value={money(k.dailySpend)} />
        <Metric label="Presupuesto total del mes" value={money(k.budgetTotal)} />
        <Metric label="Presupuesto que te queda" value={money(k.budgetLeft)} />
        <Metric label="Puedes gastar por día (según presupuesto)" value={k.dailyBudget == null ? (k.remaining <= 0 ? "Mes cerrado" : "Llena el presupuesto") : money(k.dailyBudget)} />
        <Metric label="Dinero libre por día" value={k.dailyFree == null ? "Mes cerrado" : money(k.dailyFree)} />
        <Metric label="Libre de deudas según el simulador" value={dash.freeLabel} />
      </section>

      <h2>Tendencia mensual</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Mes</th><th>Ingreso</th><th>Fijos</th><th>Variables</th><th>Ahorro</th><th>Deuda</th><th>Flujo neto</th>
            </tr>
          </thead>
          <tbody>
            {state.annual.rows.map((row) => (
              <tr key={row.label}>
                <td>{row.label}</td>
                <td className="num">{money(row.ingreso)}</td>
                <td className="num">{money(row.fijo)}</td>
                <td className="num">{money(row.variable)}</td>
                <td className="num">{money(row.ahorro)}</td>
                <td className="num">{money(row.deuda)}</td>
                <td className="num">{money(row.flow)} {row.flow < 0 ? "⚠" : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Meses hasta quedar libre con los pagos de este mes: {formatPayoff(state.debts.rows.some((debt) => typeof debt.monthsToPayoff === "number") ? Math.max(...state.debts.rows.filter((debt) => typeof debt.monthsToPayoff === "number").map((debt) => debt.monthsToPayoff)) : (state.debts.paymentThisMonth ? "Nunca (un pago no cubre el interés)" : "Sin pagos en el mes activo"))}.</p>
    </main>
  );
}

function Metric({ label, value }) {
  return <div className="metric"><span>{label}</span><b>{value}</b></div>;
}
