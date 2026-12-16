import { useState } from "react";
import { api } from "../api";
import { money, moneyWhole, pct } from "../format";
import { Legend, LineChart } from "../ui";
import DataLinks from "../DataLinks";

export default function Simulador({ state, save }) {
  const sim = state.simulator;
  const [open, setOpen] = useState(false);
  const series = [
    { name: "Deuda total (estrategia)", color: "#1a6f93", values: sim.chart.map((point) => point.strategy) },
    { name: "Deuda total (solo mínimo)", color: "#c4503a", dash: "6 4", values: sim.chart.map((point) => point.minimum) },
  ];
  const shown = open ? sim.projection : sim.projection.slice(0, 12);
  return (
    <main className="tower simulador-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Herramientas · torre</p>
          <h1>Simulador de pago de deudas</h1>
        </div>
        <p className="sub tower-brief">
          Usa el balance, el APR y el pago mínimo de Deudas. El mes de inicio es el primer día del mes siguiente.
        </p>
      </header>
      <DataLinks route="/simulador" state={state} />
      <div className="month-row">
        <label>
          Pago extra mensual ($)
          <EditNumber state={state} save={save} />
        </label>
        <label>
          Estrategia
          <select className="edit" aria-label="Estrategia" value={state.settings.strategy} onChange={(event) => save(() => api.patchSettings({ strategy: event.target.value }))}>
            <option>Avalancha</option>
            <option>Bola de nieve</option>
          </select>
        </label>
        <span className="hint">Avalancha = primero la de APR más alta. Bola de nieve = primero la más chica. Vacío = $0 extra.</span>
      </div>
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
          <div className="ops-meta">Interés {moneyWhole(sim.minimumInterest)}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Interés estrategia</div>
          <div className="ops-value">{moneyWhole(sim.interest)}</div>
          <div className="ops-meta">{state.settings.strategy}</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Ahorro intereses</div>
          <div className="ops-value">{moneyWhole(sim.savings)}</div>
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

      <h2>Deuda total: estrategia vs. solo mínimo</h2>
      <div className="chart-card">
        <LineChart series={series} labels={sim.chart.map((point) => point.month)} labelEvery={10} />
        <Legend series={series} />
      </div>

      <h2>Orden de ataque</h2>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>#</th><th>Deuda</th><th>Balance</th><th>APR</th><th>Mínimo</th>
              <th>Mes</th><th>Fecha</th><th>Interés</th>
              <th>Mes (mínimo)</th><th>Fecha (mínimo)</th><th>Interés (mínimo)</th>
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
                <td className="num">{row.interest ? moneyWhole(row.interest) : "—"}</td>
                <td>{row.minimumPayoff ?? "No se liquida"}</td>
                <td>{row.minimumPayoff ? row.minimumPayoffLabel : "—"}</td>
                <td className="num">{row.minimumInterest ? moneyWhole(row.minimumInterest) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Proyección mes a mes</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Mes #</th><th>Fecha</th><th>Deuda (estrategia)</th><th>Deuda (solo mínimo)</th><th>Pagado</th><th>Interés</th></tr></thead>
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
    </main>
  );
}

function EditNumber({ state, save }) {
  return (
    <span style={{ display: "block", width: 160, marginTop: 4 }}>
      <input
        className="edit"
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
    </span>
  );
}
