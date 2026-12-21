import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useState } from "react";
import { api } from "../api";
import EmptyState from "../EmptyState";
import { money, moneyWhole, pct, cuenta } from "../format";
import { Legend, LineChart } from "../ui";
import { themeColors } from "../themeColors";
import { extraScenarios, parseExtra } from "../simuladorScenarios";
import "./simulador.css";

function listaNombres(names) {
  if (names.length <= 1) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

export default function Simulador({ state, save }) {
  const sim = state.simulator;
  const noMinimum = (state.debts?.rows || [])
    .filter((debt) => Number(debt.currentBalance) > 0 && !(Number(debt.minPayment) > 0))
    .map((debt) => debt.name);
  const [open, setOpen] = useState(false);
  const scenarios = sim.count > 0 ? extraScenarios(state) : [];
  const noApr = (state.debts?.rows || [])
    .filter((debt) => Number(debt.currentBalance) > 0 && (debt.apr == null || debt.apr === ""))
    .map((debt) => debt.name);
  const orderTotals = sim.rows.reduce((acc, row) => ({
    balance: acc.balance + (Number(row.balance) || 0),
    min: acc.min + (Number(row.minPayment) || 0),
    interest: acc.interest + (row.payoff != null ? Number(row.interest) || 0 : 0),
  }), { balance: 0, min: 0, interest: 0 });
  const setExtra = (value) => save(() => api.patchSettings({ extraPayment: value }));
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
        <p className="hint herramientas-hint">Avalancha paga primero el interés más alto. Bola de nieve paga primero el saldo más chico. Si dejas el pago extra vacío, cuenta como $0. La estrategia y el pago extra son tu plan real: también se cambian en Deudas › Pasivos.</p>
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
      {noApr.length > 0 && (
        <p className="hint warn-text">{listaNombres(noApr)} {noApr.length === 1 ? "no tiene" : "no tienen"} interés anotado, así que cuenta{noApr.length === 1 ? "" : "n"} como 0% y el interés total sale más bajo. <a href="#/deudas">Anotar en Pasivos</a></p>
      )}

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
        <WorkspacePanel id="whatif" label="¿Y si pagas más?" enabled={scenarios.length > 0} minSpan={6}>
          <h2>¿Y si pagas más?</h2>
          <p className="hint">Mismo plan ({state.settings.strategy}) con más pago extra cada mes. Hoy pones {moneyWhole(Number(state.settings.extraPayment) || 0)} de extra.</p>
          <div className="table-wrap table-cards">
            <table>
              <thead>
                <tr><th>Extra al mes</th><th>Sin deudas en</th><th>Antes que hoy</th><th>Interés que te ahorras</th><th></th></tr>
              </thead>
              <tbody>
                {scenarios.map((row) => (
                  <tr key={row.step}>
                    <td className="name" data-label="Extra al mes">{moneyWhole(row.extra)} <span className="muted">(+{moneyWhole(row.step)})</span></td>
                    <td data-label="Sin deudas en">{row.months == null ? "Más de 30 años" : `${cuenta(row.months, "mes", "meses")}${row.freeLabel ? ` · ${row.freeLabel}` : ""}`}</td>
                    <td data-label="Antes que hoy">{row.monthsSooner == null ? "—" : row.monthsSooner === 0 ? "Igual" : cuenta(row.monthsSooner, "mes", "meses")}</td>
                    <td data-label="Interés que te ahorras" className="num">{row.interestSaved == null ? "—" : moneyWhole(row.interestSaved)}</td>
                    <td data-label="">
                      <button type="button" className="ghost" onClick={() => setExtra(String(row.extra))}>Usar {moneyWhole(row.extra)}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
          {sim.rows[0] && <p className="hint">El extra va primero a <strong>{sim.rows[0].name}</strong>. Cuando se liquida, su mínimo y el extra pasan a la siguiente.</p>}
          <div className="table-wrap table-cards">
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
                  <tr key={row.id} className={index === 0 ? "sim-focus" : ""}>
                    <td data-label="#">{index + 1}</td>
                    <td className="name" data-label="Deuda">{row.name}</td>
                    <td className="num" data-label="Balance">{money(row.balance)}</td>
                    <td className="num" data-label="APR">{row.apr == null ? "—" : pct(row.apr, 1)}</td>
                    <td className="num" data-label="Mínimo">{row.minPayment == null ? "—" : money(row.minPayment)}</td>
                    <td data-label="Mes">{row.payoff ?? "Más de 30 años"}</td>
                    <td data-label="Fecha">{row.payoffLabel || "—"}</td>
                    <td className="num" data-label="Interés">{row.payoff != null ? moneyWhole(row.interest) : "—"}</td>
                    <td data-label="Mes mín">{row.minimumPayoff ?? "No se liquida"}</td>
                    <td data-label="Fecha mín">{row.minimumPayoff ? row.minimumPayoffLabel : "—"}</td>
                    <td className="num" data-label="Interés mín">{row.minimumPayoff != null ? moneyWhole(row.minimumInterest) : "—"}</td>
                  </tr>
                ))}
                {sim.rows.length > 1 && (
                  <tr className="table-total">
                    <td data-label="#"></td>
                    <td className="name" data-label="Total">Total</td>
                    <td className="num" data-label="Balance">{money(orderTotals.balance)}</td>
                    <td data-label="APR"></td>
                    <td className="num" data-label="Mínimos">{money(orderTotals.min)}</td>
                    <td data-label="Mes">{sim.months ?? "—"}</td>
                    <td data-label="Fecha">{sim.freeLabel || "—"}</td>
                    <td className="num" data-label="Interés">{sim.months == null ? "—" : moneyWhole(sim.interest)}</td>
                    <td data-label="Mes mín">{sim.minimumMonths ?? "—"}</td>
                    <td data-label="Fecha mín"></td>
                    <td className="num" data-label="Interés mín">{sim.minimumMonths == null ? "—" : moneyWhole(sim.minimumInterest)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

        </WorkspacePanel>
        <WorkspacePanel id="projection" label="Proyección" enabled={sim.count > 0} minSpan={6}>
          <h2>Proyección</h2>
          <div className="table-wrap table-cards">
            <table>
              <thead><tr><th>Mes #</th><th>Fecha</th><th>Deuda</th><th>Solo mín</th><th>Pagado</th><th>Interés</th></tr></thead>
              <tbody>
                {shown.map((row) => (
                  <tr key={row.month} className={row.strategy <= 0.005 && row.month === sim.months ? "sim-focus" : ""}>
                    <td data-label="Mes #">{row.month}</td>
                    <td className="name" data-label="Fecha">{row.label}</td>
                    <td className="num" data-label="Deuda">{moneyWhole(row.strategy)}</td>
                    <td className="num" data-label="Solo mín">{moneyWhole(row.minimum)}</td>
                    <td className="num" data-label="Pagado">{moneyWhole(row.paid)}</td>
                    <td className="num" data-label="Interés">{moneyWhole(row.interest)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sim.projection.length > 12 && (
            <button className="ghost" type="button" onClick={() => setOpen((value) => !value)}>{open ? "Ver solo 12 meses" : `Ver los ${sim.projection.length} meses`}</button>
          )}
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
      inputMode="decimal"
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.currentTarget.value = state.settings.extraPayment ?? "";
          event.currentTarget.blur();
        }
      }}
      onBlur={(event) => {
        const text = parseExtra(event.target.value);
        if (text === null) {
          event.target.setCustomValidity("Escribe un número, por ejemplo 150");
          event.target.reportValidity();
          event.target.setCustomValidity("");
          return;
        }
        const current = state.settings.extraPayment == null ? "" : String(state.settings.extraPayment);
        if (text === current) {
          event.target.value = current;
          return;
        }
        save(() => api.patchSettings({ extraPayment: text === "" ? null : text }));
      }}
    />
  );
}
