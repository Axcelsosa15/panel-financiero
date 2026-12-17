import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { api } from "../api";
import EmptyState from "../EmptyState";
import { money, moneyWhole, pct, cuenta } from "../format";

function listaNombres(names) {
  if (names.length <= 1) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}
import { Legend, LineChart } from "../ui";
import { themeColors } from "../themeColors";

export default function Simulador({ state, save }) {
  const sim = state.simulator;
  const noMinimum = (state.debts?.rows || [])
    .filter((debt) => Number(debt.currentBalance) > 0 && !(Number(debt.minPayment) > 0))
    .map((debt) => debt.name);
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
          <p className="tower-eyebrow">Herramientas</p>
          <h1>Simulador</h1>
          <a href="#/cheque">Comparar un pago único en Cheque</a>
        </div>
        <p className="sub tower-brief">Usa tus deudas de Pasivos y empieza el mes que viene</p>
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
        <p className="hint herramientas-hint">Avalancha paga primero el interés más alto. Bola de nieve paga primero el saldo más chico. Si dejas el pago extra vacío, cuenta como $0.</p>
      </div>
      <PanelWorkspace page="simulador">
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores del simulador">
        <article className="ops-cell">
          <div className="ops-label">Inicio</div>
          <div className="ops-value ops-value-sm">{sim.startLabel}</div>
          <div className="ops-meta">Pagas {moneyWhole(sim.budget)} al mes</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Sin deudas en</div>
          <div className="ops-value ops-value-sm">{/^\d+$/.test(String(sim.monthsLabel)) ? cuenta(Number(sim.monthsLabel), "mes", "meses") : sim.monthsLabel}</div>
          <div className="ops-meta">{sim.freeLabel ? `Para ${sim.freeLabel}` : "—"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Solo mínimo</div>
          <div className="ops-value ops-value-sm">{/^\d+$/.test(String(sim.minimumMonthsLabel)) ? cuenta(Number(sim.minimumMonthsLabel), "mes", "meses") : sim.minimumMonthsLabel}</div>
          <div className={sim.minimumMonths == null && noMinimum.length ? "ops-meta warn-text" : "ops-meta"}>{sim.minimumMonths == null
            ? (noMinimum.length ? `${listaNombres(noMinimum)} ${noMinimum.length === 1 ? "no tiene" : "no tienen"} pago mínimo, así que con solo mínimos nunca se paga${noMinimum.length === 1 ? "" : "n"}` : "No se puede calcular el interés total")
            : "Pagarías " + moneyWhole(sim.minimumInterest) + " de interés"}</div>
        </article>
        <article className="ops-cell">
          <div className="ops-label">Interés con tu plan</div>
          <div className="ops-value">{sim.months == null ? "—" : moneyWhole(sim.interest)}</div>
          <div className="ops-meta">{state.settings.strategy}</div>
        </article>
        <article className="ops-cell ops-good">
          <div className="ops-label">Te ahorras en interés</div>
          <div className="ops-value">{sim.monthsSaved == null ? "—" : moneyWhole(sim.savings)}</div>
          <div className="ops-meta">{sim.monthsSaved == null ? "Se compara cuando todas las deudas tengan pago mínimo" : `Terminas ${cuenta(sim.monthsSaved, "mes", "meses")} antes`}</div>
        </article>
        <article className={`ops-cell ${sim.withoutBalance.length ? "ops-warn" : ""}`}>
          <div className="ops-label">Deudas incluidas</div>
          <div className="ops-value">{sim.count}</div>
          <div className="ops-meta">{sim.withoutBalance.length ? `${cuenta(sim.withoutBalance.length, "sin saldo, no entra", "sin saldo, no entran")}` : "Todas tienen saldo"}</div>
        </article>
      </section>
      <section className="traffic-board" aria-label="Estado del simulador">
        <span className="traffic-chip traffic-ok">Sin deudas en {sim.freeLabel || "—"}</span>
        <span className="traffic-chip">{state.settings.strategy}</span>
        <span className={`traffic-chip ${sim.withoutBalance.length ? "traffic-warn" : ""}`}>
          {sim.withoutBalance.length ? cuenta(sim.withoutBalance.length, "deuda sin saldo", "deudas sin saldo") : "Todas con saldo"}
        </span>
      </section>
      <p className="hint">{cuenta(sim.count, "deuda", "deudas")} en la simulación.{sim.withoutBalance.length ? ` Sin saldo, no entran: ${sim.withoutBalance.join(", ")}. Anota su saldo en Pasivos para incluirlas.` : ""}</p>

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
