import { Review } from "../Review";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { api } from "../api";
import { fecha, money, pct } from "../format";
import { Edit, formatPayoff } from "../ui";
import TableWorkspace from "../TableWorkspace";

const COL_TRENDS = [
  { id: 'month', label: 'Mes', width: 136, required: true, pin: 'start' },
  { id: 'income', label: 'Ingreso', width: 122 },
  { id: 'fixed', label: 'Fijos', width: 108 },
  { id: 'variable', label: 'Variables', width: 112 },
  { id: 'savings', label: 'Ahorro', width: 112 },
  { id: 'debt', label: 'Deuda', width: 112 },
  { id: 'flow', label: 'Flujo neto', width: 132 },
];

export default function Detalle({ state, save, anchor }) {
  const dash = state.dashboard;
  const k = state.kpis;
  const active = state.activeMonth?.label || "—";
  const flowText = String(state.traffic.flow || "");
  const flowTone = flowText.startsWith("OK") ? "traffic-ok" : flowText.startsWith("ALERTA") ? "traffic-warn" : flowText.startsWith("Justo") ? "traffic-warning" : "";
  const coverageOk = String(state.traffic.coverage || "").startsWith("OK");

  return (
    <main className="tower detalle-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de dinero</p>
          <h1>Movimientos</h1>
        </div>
        <p className="sub tower-brief">
          {active} · hoy {fecha(state.today)}{" · "}<a className="tw-transaction-link" href="#/mes">Editar transacciones del mes →</a>
        </p>
      </header>
      <Review state={state} save={save} anchor={anchor} />

      <PanelWorkspace page="movimientos" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores clave">
        <article className={`ops-cell ${dash.flow >= 0 ? "ops-good" : "ops-warn"}`}>
          <div className="ops-label">Flujo neto</div>
          <div className="ops-value">{money(dash.flow)}</div>
          <div className="ops-meta">Ingreso − gastos</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Ingreso</div>
          <div className="ops-value">{money(dash.income)}</div>
          <div className="ops-meta">Fijos {money(dash.fixed)} · vars {money(dash.variable)}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Deuda total</div>
          <div className="ops-value">{money(dash.totalBalance)}</div>
          <div className="ops-meta">Mín {money(dash.totalMin)} · APR {pct(dash.weightedApr, 1)}</div>
        </article>
        <article className="ops-cell ops-warn">
          <div className="ops-label">Interés / mes</div>
          <div className="ops-value">{money(dash.interestMonth)}</div>
          <div className="ops-meta">Pago deudas {money(dash.debtPaid)}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Ahorro</div>
          <div className="ops-value">{money(dash.savings)}</div>
          <div className="ops-meta">{dash.income ? `${pct(k.savingsRate, 1)} del ingreso` : "Sin ingreso anotado"}</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Libre de deudas</div>
          <div className="ops-value ops-value-sm">{dash.freeLabel}</div>
          <div className="ops-meta">Presupuesto queda {money(k.budgetLeft)}</div>
        </article>
      </section>

      <section className="traffic-board" aria-label="Semáforo">
        <span className={`traffic-chip ${flowTone}`}>Flujo · {state.traffic.flow}</span>
        <span className={`traffic-chip ${coverageOk ? "traffic-ok" : "traffic-warn"}`}>Cobertura · {state.traffic.coverage}</span>
        <span className={`traffic-chip ${state.debts.collections.count ? "traffic-warn" : ""}`}>
          Colección {state.debts.collections.count}
        </span>
        <span className="traffic-chip">Día {k.elapsed} de {k.daysInMonth}</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="suggestions" label="Sugerencias" minSpan={4}>
      <h2>Sugerencias</h2>
      {state.suggestions.map((text) => (
        <p key={text} className={text.startsWith("Tus números") ? "suggest good" : "suggest"}>{text}</p>
      ))}
        </WorkspacePanel>
        <WorkspacePanel id="ratios" label="Ratios" minSpan={4}>
      <h2>Ratios</h2>
      <section className="panel" style={{ padding: "4px 16px" }}>
        <Metric label="Ahorro %" value={dash.income ? pct(k.savingsRate, 1) : "Sin ingreso"} />
        <Metric label="Deudas ÷ ingreso" value={dash.income ? pct(k.debtPayRate, 1) : "Sin ingreso"} />
        <Metric label="Mín ÷ ingreso avg" value={k.minVsAverageIncome == null ? "Sin datos" : pct(k.minVsAverageIncome, 1)} />
        <Metric label="Deuda ÷ ingreso anual" value={k.debtVsAnnualIncome == null ? "Sin datos" : pct(k.debtVsAnnualIncome, 1)} />
        <Metric label="Mín ÷ ingreso" value={dash.income ? pct(dash.totalMin / dash.income, 1) : "Sin ingreso"} />
        <Metric label="Colección" value={`${state.debts.collections.count} · ${money(state.debts.collections.balance)}`} />
        <div className="metric">
          <span>Fondo emergencia</span>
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
        <Metric label="Meses de fondo" value={k.emergencyMonths == null ? "Sin fondo" : String(Math.round(k.emergencyMonths * 10) / 10)} />
        <Metric label="Gasto/día" value={money(k.dailySpend)} />
        <Metric label="Presupuesto queda" value={money(k.budgetLeft)} />
        <Metric label="Gasto/día plan" value={k.dailyBudget == null ? (k.remaining <= 0 ? "Mes cerrado" : "Sin plan") : money(k.dailyBudget)} />
        <Metric label="Libre / día" value={k.dailyFree == null ? "Mes cerrado" : money(k.dailyFree)} />
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="trends" label="Tendencia" minSpan={6}>
      <h2>Tendencia</h2>
      <TableWorkspace id="trends" title="Tendencia mensual" columns={COL_TRENDS}>
            {state.annual.rows.map((row) => (
              <tr key={row.label}>
                <td data-col="month">{row.label}</td>
                <td data-col="income" className="num">{money(row.ingreso)}</td>
                <td data-col="fixed" className="num">{money(row.fijo)}</td>
                <td data-col="variable" className="num">{money(row.variable)}</td>
                <td data-col="savings" className="num">{money(row.ahorro)}</td>
                <td data-col="debt" className="num">{money(row.deuda)}</td>
                <td data-col="flow" className={`num ${row.flow < 0 ? "warn-text" : ""}`} title={row.flow < 0 ? "Flujo negativo" : undefined}>
                  {money(row.flow)}
                </td>
              </tr>
            ))}
          </TableWorkspace>
      <p className="hint">Payoff este ritmo: {formatPayoff(state.debts.rows.some((debt) => typeof debt.monthsToPayoff === "number") ? Math.max(...state.debts.rows.filter((debt) => typeof debt.monthsToPayoff === "number").map((debt) => debt.monthsToPayoff)) : (state.debts.paymentThisMonth ? "Nunca" : "Sin pagos"))}</p>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}

function Metric({ label, value }) {
  return <div className="metric"><span>{label}</span><b>{value}</b></div>;
}

