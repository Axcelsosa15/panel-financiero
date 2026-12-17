import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { api } from "../api";
import EmptyState from "../EmptyState";
import { money, moneyWhole, pct } from "../format";
import { Legend, LineChart } from "../ui";
import { themeColors } from "../themeColors";

export default function Simulador({ state, save }) {
  const sim = state.simulator;
  const [open, setOpen] = useState(false);
  const series = [
    { name: "Deuda total (estrategia)", color: themeColors.primary, values: sim.chart.map((point) => point.strategy) },
    { name: "Deuda total (solo mínimo)", color: themeColors.accent, dash: "6 4", values: sim.chart.map((point) => point.minimum) },
  ];
  const shown = open ? sim.projection : sim.projection.slice(0, 12);
  return (
    <main className="tower simulador-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas · torre</p>
          <h1>Simulador</h1>
          <a href="#/cheque">Comparar un pago único en Cheque</a>
        </div>
        <p className="sub tower-brief">Desde Pasivos · arranca el mes siguiente</p>
      </header>
      <div className="month-row herramientas-controls">
        <label className="herramientas-field">
          <span className="muted">Pago extra mensual ($)</span>
          <EditNumber state={state} save={save} />
        </label>
        <label className="herramientas-field">
          <span className="muted">Estrategia</span>
          <select className="edit" aria-label="Estrategia" value={state.settings.strategy} onChange={(event) => save(() => api.patchSettings({ strategy: event.target.value }))}>
            <option>Avalancha</option>
            <option>Bola de nieve</option>
          </select>
        </label>
        <p className="hint herramientas-hint">Avalancha = APR alto · nieve = balance bajo · vacío = $0</p>
      </div>
      <PanelWorkspace page="simulador">
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores del simulador">
        <article className="ops-cell">
          <div className="ops-label">Inicio</div>
          <div className="ops-value ops-value-sm">{sim.startLabel}</div>
          <div className="ops-meta">Presupuesto {moneyWhole(sim.budget)}/mes</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Libre en</div>
          <div className="ops-value ops-value-sm">{sim.monthsLabel}</div>
          <div className="ops-meta">{sim.freeLabel}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Solo mínimo</div>
          <div className="ops-value ops-value-sm">{sim.minimumMonthsLabel}</div>
          <div className="ops-meta">{sim.minimumMonths == null ? "Interés total sin determinar" : "Interés " + moneyWhole(sim.minimumInterest)}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Interés estrategia</div>
          <div className="ops-value">{sim.months == null ? "—" : moneyWhole(sim.interest)}</div>
          <div className="ops-meta">{state.settings.strategy}</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Ahorro intereses</div>
          <div className="ops-value">{sim.monthsSaved == null ? "—" : moneyWhole(sim.savings)}</div>
          <div className="ops-meta">Meses ahorrados: {sim.monthsSaved == null ? "—" : sim.monthsSaved}</div>
        </article>
        <article className={`ops-cell ${sim.withoutBalance.length ? "ops-warn" : ""}`}>
          <div className="ops-label">Simuladas</div>
          <div className="ops-value">{sim.count}</div>
          <div className="ops-meta">Sin balance {sim.withoutBalance.length}</div>
        </article>
      </section>
      <section className="traffic-board" aria-label="Estado del simulador">
        <span className="traffic-chip traffic-ok">Libre {sim.freeLabel}</span>
        <span className="traffic-chip">{state.settings.strategy}</span>
        <span className={`traffic-chip ${sim.withoutBalance.length ? "traffic-warn" : ""}`}>
          Sin balance {sim.withoutBalance.length}
        </span>
      </section>
      <p className="hint">{sim.count} simuladas · {sim.withoutBalance.length} sin balance (no incluidas){sim.withoutBalance.length ? `: ${sim.withoutBalance.join(", ")}` : ""}.</p>

        </WorkspacePanel>
        <WorkspacePanel id="empty" label="Estado de simulación" enabled={sim.count === 0} minSpan={4}>
      {sim.count === 0 ? (
        <EmptyState
          title="Nada que simular"
          body="Necesitas deudas con balance. Completa acreedores en Pasivos y vuelve."
          actionHref="#/deudas"
          actionLabel="Ir a Pasivos"
          secondaryHref="#/presupuesto"
          secondaryLabel="Ir a Presupuesto"
        />
      ) : null}
        </WorkspacePanel>
        <WorkspacePanel id="chart" label="Estrategia vs mínimo" enabled={sim.count > 0} minSpan={6}>
          <h2>Estrategia vs mínimo</h2>
          <div className="chart-card chart-card-sparse">
            <LineChart
              label="Estrategia vs mínimo"
              series={series}
              labels={sim.chart.map((point) => point.month)}
              labelEvery={10}
            />
            <Legend series={series} />
          </div>

        </WorkspacePanel>
        <WorkspacePanel id="order" label="Orden de ataque" enabled={sim.count > 0} minSpan={6}>
          <h2>Orden de ataque</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th><th>Deuda</th><th>Balance</th><th>APR</th><th>Mínimo</th>
                  <th>Mes</th><th>Fecha</th><th>Interés</th>
                  <th>Mes mín</th><th>Fecha mín</th><th>Interés mín</th>
                </tr>
              </thead>
              <tbody>
                {sim.rows.map((row, index) => (
                  <tr key={row.id}>
                    <td>{index + 1}</td>
                    <td>{row.name}</td>
                    <td className="num">{money(row.balance)}</td>
                    <td className="num">{row.apr == null ? "—" : pct(row.apr, 1)}</td>
                    <td className="num">{row.minPayment == null ? "—" : money(row.minPayment)}</td>
                    <td>{row.payoff ?? "Más de 30 años"}</td>
                    <td>{row.payoffLabel || "—"}</td>
                <td className="num">{row.payoff != null ? moneyWhole(row.interest) : "—"}</td>
                <td>{row.minimumPayoff ?? "No se liquida"}</td>
                <td>{row.minimumPayoff ? row.minimumPayoffLabel : "—"}</td>
                <td className="num">{row.minimumPayoff != null ? moneyWhole(row.minimumInterest) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

        </WorkspacePanel>
        <WorkspacePanel id="projection" label="Proyección" enabled={sim.count > 0} minSpan={6}>
          <h2>Proyección</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Mes #</th><th>Fecha</th><th>Deuda</th><th>Solo mín</th><th>Pagado</th><th>Interés</th></tr></thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.month}>
                    <td>{row.month}</td>
                    <td>{row.label}</td>
                    <td className="num">{moneyWhole(row.strategy)}</td>
                    <td className="num">{moneyWhole(row.minimum)}</td>
                    <td className="num">{moneyWhole(row.paid)}</td>
                    <td className="num">{moneyWhole(row.interest)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="ghost" type="button" onClick={() => setOpen((value) => !value)}>{open ? "Ver menos" : "Ver 120 meses"}</button>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}

function EditNumber({ state, save }) {
  return (
    <input
      className="edit herramientas-input"
      aria-label="Pago extra mensual"
      placeholder="Vacío = $0"
      defaultValue={state.settings.extraPayment ?? ""}
      key={state.settings.extraPayment ?? "empty"}
      onBlur={(event) => {
        const text = event.target.value.trim();
        const current = state.settings.extraPayment == null ? "" : String(state.settings.extraPayment);
        if (text === current) return;
        save(() => api.patchSettings({ extraPayment: text === "" ? null : text }));
      }}
    />
  );
}
