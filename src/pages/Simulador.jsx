import { ExpandableCard } from "../simple/PressableCard.jsx";
import KpiRows from "../simple/KpiRows.jsx";
import {WorkflowBar} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { useMemo, useRef, useState } from "react";
import { useDraftGuard } from "../draftGuard.js";
import { api } from "../api";
import EmptyState from "../EmptyState";
import { money, pct, cuenta } from "../format";
import { simulatorOrderTotals } from "../../server/finance.js";
import { DEBT_STRATEGIES, normalizeDebtStrategy } from "../../server/debtStrategy.js";
import { Legend, LineChart } from "../ui";
import { themeColors } from "../themeColors";
import { extraScenarios, minimumOnlyReason, parseDraftExtra, previewSimulation, savingsReason, simulationDataQuality } from "../simuladorScenarios";
import { DebtExitPlan } from "../PaymentPlan";
import SimuladorEscenarios from "./SimuladorEscenarios.jsx";
import "./simulador.css";

function listaNombres(names) {
  if (names.length <= 1) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

export default function Simulador({ state, save }) {
  // Solo los campos editados se retienen: cambios externos a otros campos
  // se reflejan en la comparación y no se pisan al aplicar el escenario.
  const [draftExtra, setDraftExtra] = useState(null);
  const [draftStrategy, setDraftStrategy] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState("");
  const busyRef = useRef(false);
  const scenarioRef = useRef(null);
  const actual = state.settings;
  const extraText = draftExtra ?? String(actual.extraPayment ?? "");
  const { value: parsedExtra, error: invalidExtra } = parseDraftExtra(extraText);
  const strategy = draftStrategy ?? normalizeDebtStrategy(actual.strategy);
  const extraChanged = draftExtra !== null && (invalidExtra || parsedExtra !== (actual.extraPayment == null ? null : Number(actual.extraPayment)));
  const strategyChanged = draftStrategy !== null && strategy !== actual.strategy;
  const dirty = Boolean(extraChanged || strategyChanged);
  const provisionalDraft = dirty && !invalidExtra;
  useDraftGuard(dirty || busy);
  const sim = useMemo(() => provisionalDraft
    ? previewSimulation(state, { strategy, extraPayment: parsedExtra })
    : state.simulator, [state, provisionalDraft, strategy, parsedExtra]);
  const scenarioState = useMemo(() => provisionalDraft ? {
    ...state, settings: { ...actual, strategy, extraPayment: parsedExtra },
  } : state, [state, provisionalDraft, actual, strategy, parsedExtra]);
  const shownSettings = scenarioState.settings;

  function resetDraft() {
    setDraftExtra(null);
    setDraftStrategy(null);
    setProblem("");
    setNotice("");
  }
  function changeExtra(text) {
    setDraftExtra(text);
    setProblem("");
    setNotice("");
  }

  function chooseScenario(extra) {
    if (busyRef.current) return;
    changeExtra(String(extra));
    // El botón puede estar varias pantallas abajo: vuelve al escenario para
    // enseñar cuánto cambia el resultado y dónde se aplica, sin abrir teclado.
    scenarioRef.current?.focus({ preventScroll: true });
    scenarioRef.current?.scrollIntoView({ block: "start", behavior: "instant" });
  }

  /** El pago extra de un escenario llena el de arriba; el plan real sigue igual hasta aplicar. */
  function probarEscenario({ extra, estrategia }) {
    if (busyRef.current) return;
    setDraftStrategy(estrategia);
    chooseScenario(extra);
  }

  async function applyDraft() {
    if (!dirty || invalidExtra || busyRef.current) return;
    const body = {};
    if (extraChanged) body.extraPayment = parsedExtra;
    if (strategyChanged) body.strategy = strategy;
    busyRef.current = true;
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      await save(() => api.patchSettings(body));
      resetDraft();
      setNotice("Cambios aplicados a tu plan real.");
    } catch (error) {
      setProblem(error.message || "No se pudo aplicar. El escenario sigue aquí para reintentar.");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const calidad=simulationDataQuality(state);
  const {noMinimum,noApr,unknownBalance,unconfirmedBalance,closed,minimumBelowInterest,provisional: datosProvisionales}=calidad;
  const provisional = datosProvisionales || sim.centPrecisionLimited;
  const hasProjection=sim.count>0;
  const [open, setOpen] = useState(false);
  const scenarios = useMemo(() => sim.count > 0 ? extraScenarios(scenarioState) : [], [sim.count, scenarioState]);

  const orderTotals = simulatorOrderTotals(sim.rows);
  const series = [
    { name: "Deuda total (estrategia)", color: themeColors.primary, values: sim.chart.map((point) => point.strategy) },
    { name: "Deuda total (solo mínimo)", color: themeColors.accent, dash: "6 4", values: sim.chart.map((point) => point.minimum) },
  ];
  const shown = open ? sim.projection : sim.projection.slice(0, 12);
  return (
    <main className="tower simulador-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Deudas</p>
          <h1>Simulador</h1>
          <a href="#/cheque">Comparar un pago único en Cheque</a>
        </div>
        <p className="sub tower-brief">Usa tus deudas de Pasivos y empieza el mes que viene</p>
      </header>
      <WorkflowBar />
      <section className="sim-draft" aria-label="Escenario de pago" ref={scenarioRef} tabIndex={-1}>
        <div className="sim-draft-title">
          <h2>Simula antes de aplicar</h2>
          <span className="traffic-chip" role="status">{provisionalDraft ? "Escenario sin guardar" : invalidExtra && dirty ? "Escenario pendiente de corregir" : "Plan real guardado"}</span>
        </div>
        <div className="month-row herramientas-controls">
          <label className="herramientas-field">
            <span className="muted">Pago extra mensual ($)</span>
            <input className="edit herramientas-input" aria-label="Pago extra mensual" aria-invalid={Boolean(invalidExtra)} aria-describedby={invalidExtra ? "sim-extra-error" : "sim-draft-help"} placeholder="Vacío = $0" inputMode="decimal" disabled={busy}
              value={extraText} onChange={event => changeExtra(event.target.value)} />
          </label>
          <label className="herramientas-field">
            <span className="muted">Estrategia</span>
            <select className="edit" aria-label="Estrategia" value={strategy} disabled={busy}
              onChange={event => { setDraftStrategy(event.target.value); setProblem(""); setNotice(""); }}>
              {DEBT_STRATEGIES.map(name => <option key={name}>{name}</option>)}
            </select>
          </label>
          <p className="hint herramientas-hint" id="sim-draft-help">Avalancha empieza por el interés más alto; Bola de nieve por el saldo más pequeño; Híbrida primero por el saldo más pequeño y luego por el interés más alto, según los saldos actuales. Vacío cuenta como $0. Cambiar valores aquí no modifica Deudas ni el plan real hasta aplicar. Cancelar o salir descarta el escenario.</p>
        </div>
        {invalidExtra ? <p id="sim-extra-error" className="warn-text hint" role="alert">{invalidExtra} Se muestran los resultados guardados.</p> : null}
        {dirty && !invalidExtra ? <div className="sim-draft-compare" aria-label="Comparación del plan real y el escenario">
          <PlanSummary label="Plan real" settings={actual} sim={state.simulator} provisional={datosProvisionales || state.simulator.centPrecisionLimited} />
          <PlanSummary label="Escenario sin guardar" settings={shownSettings} sim={sim} provisional={provisional} />
        </div> : null}
        <div className="sim-draft-actions">
          <button type="button" className="ghost" disabled={!dirty || busy} onClick={resetDraft}>Cancelar cambios</button>
          <button type="button" disabled={!dirty || Boolean(invalidExtra) || busy} onClick={applyDraft}>{busy ? "Aplicando…" : "Aplicar cambios al plan"}</button>
        </div>
        {problem ? <p className="warn-text hint" role="alert">{problem}</p> : null}
        {notice ? <p className="hint" role="status">{notice}</p> : null}
      </section>
      <PanelWorkspace page="simulador">
        <WorkspacePanel id="escenarios" label="Escenarios lado a lado" minSpan={6}>
          <SimuladorEscenarios state={state} busy={busy} onProbar={probarEscenario} />
        </WorkspacePanel>
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores del simulador">
        <ExpandableCard as="article" className="ops-cell" label="Inicio" summary={<>
          <div className="ops-label">Inicio</div>
          <div className="ops-value ops-value-sm">{sim.startLabel}</div>
          <div className="ops-meta">Pagas {money(sim.budget)} al mes</div>
         </>} details={<KpiRows rows={[...(sim.rows||[]).map(r=>[r.name,r.minPayment==null?"Mínimo por confirmar":money(r.minPayment)]),["Extra mensual",money(Number(sim.extra)||0)]]} note="Pagos de referencia usados en la proyección. Los mínimos no confirmados cuentan como cero en el cálculo."/>} />
        <ExpandableCard as="article" data-sim-metric="plazo" className={`ops-cell ${!hasProjection?"":sim.months!=null&&!provisional?"ops-good":"ops-warn"}`} label="Plazo proyectado" summary={<>
          <div className="ops-label">Plazo proyectado</div>
          <div className="ops-value ops-value-sm">{/^\d+$/.test(String(sim.monthsLabel)) ? cuenta(Number(sim.monthsLabel), "mes", "meses") : sim.monthsLabel}</div>
          <div className="ops-meta">{!hasProjection?"Sin saldos positivos para proyectar":provisional?"Provisional · revisa los datos":sim.freeLabel!=="—"?`Para ${sim.freeLabel} · estimación`:"No termina dentro de 30 años"}</div>
         </>} details={<KpiRows rows={(sim.rows||[]).map(r=>[r.name,r.payoffLabel])} note={provisional?"Fechas provisionales por datos por confirmar; no son vencimientos reales.":"Fechas estimadas con el pago extra y mínimos actuales."} href="#/deudas" link="Ver acreedores"/>} />
        <ExpandableCard as="article" className="ops-cell" label="Solo mínimo" summary={<>
          <div className="ops-label">Solo mínimo</div>
          <div className="ops-value ops-value-sm">{/^\d+$/.test(String(sim.minimumMonthsLabel)) ? cuenta(Number(sim.minimumMonthsLabel), "mes", "meses") : sim.minimumMonthsLabel}</div>
          <div className={sim.minimumMonths == null && (noMinimum.length || minimumBelowInterest.length) ? "ops-meta warn-text" : "ops-meta"}>{sim.minimumMonths == null
            ? minimumOnlyReason(calidad)
            : "Pagarías " + money(sim.minimumInterest) + " de interés"}</div>
         </>} details={<KpiRows rows={(sim.rows||[]).map(r=>[r.name,r.minimumPayoffLabel+(r.minimumPayoff!=null?" · interés "+money(r.minimumInterest):"")])} note="Escenario sin pago extra; no representa pagos registrados."/>} />
        <ExpandableCard as="article" className="ops-cell" label="Interés proyectado" summary={<>
          <div className="ops-label">{provisionalDraft ? "Interés con el escenario" : "Interés con tu plan"}</div>
          <div className="ops-value">{sim.months == null ? "—" : money(sim.interest)}</div>
          <div className="ops-meta">{shownSettings.strategy}</div>
         </>} details={<KpiRows rows={(sim.rows||[]).map(r=>[r.name,r.payoff==null?"No liquidada en el horizonte":money(r.interest)])} note={provisional?"Interés estimado provisional; faltan datos.":"Interés proyectado por acreedor según la estrategia elegida."}/>} />
        <ExpandableCard as="article" className="ops-cell ops-good" label="Ahorro estimado en interés" summary={<>
          <div className="ops-label">Ahorro estimado en interés</div>
          <div className="ops-value">{sim.monthsSaved == null ? "—" : money(sim.savings)}</div>
          <div className="ops-meta">{sim.monthsSaved == null ? savingsReason(calidad) : `Terminas ${cuenta(sim.monthsSaved, "mes", "meses")} antes`}</div>
         </>} details={<KpiRows rows={[["Solo mínimo",sim.minimumMonths==null?"No liquidado":money(sim.minimumInterest)],["Plan elegido",sim.months==null?"No liquidado":money(sim.interest)],["Diferencia",sim.monthsSaved==null?null:money(sim.savings)]]} note="Comparación de escenarios, no dinero cobrado ni ahorrado."/>} />
        <ExpandableCard as="article" data-sim-metric="deudas" className={`ops-cell ${unknownBalance.length ? "ops-warn" : ""}`} label="Deudas incluidas" summary={<>
          <div className="ops-label">Deudas incluidas</div>
          <div className="ops-value">{sim.count}</div>
          <div className="ops-meta">{unknownBalance.length ? cuenta(unknownBalance.length,"saldo desconocido","saldos desconocidos") : closed.length?cuenta(closed.length,"deuda en cero excluida","deudas en cero excluidas"):hasProjection?"Saldos positivos registrados":"Sin registros"}</div>
         </>} details={<KpiRows rows={[...(sim.rows||[]).map(r=>[r.name,money(r.balance)]),...unknownBalance.map(name=>[name,"Saldo sin confirmar · excluida"]),...closed.map(name=>[name,"Saldo cero · excluida"])]} note="Solo saldos positivos registrados entran en el cálculo." href="#/deudas" link="Revisar acreedores"/>} />
      </section>
      <section className="traffic-board" aria-label="Estado del simulador">
        <span className={`traffic-chip ${!hasProjection||provisional||sim.months==null?"traffic-warning":"traffic-ok"}`}>{!hasProjection?"Sin proyección":provisional?"Resultado provisional":sim.months==null?"Más de 30 años":`Fin estimado: ${sim.freeLabel}`}</span>
        <span className="traffic-chip">{shownSettings.strategy}</span>
        <span className={`traffic-chip ${unknownBalance.length ? "traffic-warn" : ""}`}>
          {unknownBalance.length ? cuenta(unknownBalance.length,"saldo por completar","saldos por completar") : closed.length?cuenta(closed.length,"deuda en cero","deudas en cero"):hasProjection?"Todas con saldo registrado":"Sin acreedores activos"}
        </span>
      </section>
      <p className="hint">{cuenta(sim.count, "deuda", "deudas")} en la simulación. Supone APR y pagos constantes, sin cargos nuevos; no es una fecha garantizada.</p>
      {sim.centPrecisionLimited ? <p className="hint warn-text" role="status">Por importes extremos, la proyección puede perder precisión de centavos. Lee los resultados como aproximaciones.</p> : null}
      {unknownBalance.length?<p className="hint warn-text" role="status">Saldos por completar: {listaNombres(unknownBalance)}. No entran en el cálculo. <a href="#/deudas">Completar en Acreedores</a></p>:null}
      {unconfirmedBalance.length?<p className="hint warn-text" role="status">Saldos por confirmar: {listaNombres(unconfirmedBalance)}. <a href="#/deudas">Revisar en Acreedores</a></p>:null}
      {closed.length?<p className="hint">Saldos en cero, sin pago proyectado: {listaNombres(closed)}.</p>:null}
      {noMinimum.length?<p className="hint warn-text">Sin pago mínimo positivo: {listaNombres(noMinimum)}. El plan usa $0 como mínimo hasta que lo completes, sin garantizar un pago real.</p>:null}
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
        <WorkspacePanel id="salida" label="Plan de salida" enabled={sim.count > 0} minSpan={6}>
          <DebtExitPlan
            state={state}
            debts={state.debts.rows}
            today={state.today}
            strategy={shownSettings.strategy}
            extra={Number(shownSettings.extraPayment) || 0}
          />
        </WorkspacePanel>
        <WorkspacePanel id="whatif" label="¿Y si pagas más?" enabled={scenarios.length > 0} minSpan={6}>
          <h2>¿Y si pagas más?</h2>
          <p className="hint">Misma estrategia ({shownSettings.strategy}) con más pago extra cada mes. Extra de referencia: {money(Number(shownSettings.extraPayment) || 0)}. Probar una opción no la guarda.</p>
          <div className="table-wrap table-cards">
            <table>
              <thead>
                <tr><th>Extra al mes</th><th>Sin deudas en</th><th>Antes que la referencia</th><th>Interés que te ahorras</th><th></th></tr>
              </thead>
              <tbody>
                {scenarios.map((row) => (
                  <tr key={row.step}>
                    <td className="name" data-label="Extra al mes">{money(row.extra)} <span className="muted">(+{money(row.step)})</span></td>
                    <td data-label="Sin deudas en">{row.months == null ? "Más de 30 años" : `${cuenta(row.months, "mes", "meses")}${row.freeLabel ? ` · ${row.freeLabel}` : ""}`}</td>
                    <td data-label="Antes que la referencia">{row.monthsSooner == null ? "—" : row.monthsSooner === 0 ? "Igual" : cuenta(row.monthsSooner, "mes", "meses")}</td>
                    <td data-label="Interés que te ahorras" className="num">{row.interestSaved == null ? "—" : money(row.interestSaved)}</td>
                    <td data-label="">
                      <button type="button" className="ghost" disabled={busy || Boolean(invalidExtra)} onClick={() => chooseScenario(row.extra)}>Probar {money(row.extra)}</button>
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
                    <td className="num" data-label="Interés">{row.payoff != null ? money(row.interest) : "—"}</td>
                    <td data-label="Mes mín">{row.minimumPayoff ?? "No se liquida"}</td>
                    <td data-label="Fecha mín">{row.minimumPayoff ? row.minimumPayoffLabel : "—"}</td>
                    <td className="num" data-label="Interés mín">{row.minimumPayoff != null ? money(row.minimumInterest) : "—"}</td>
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
                    <td className="num" data-label="Interés">{sim.months == null ? "—" : money(sim.interest)}</td>
                    <td data-label="Mes mín">{sim.minimumMonths ?? "—"}</td>
                    <td data-label="Fecha mín"></td>
                    <td className="num" data-label="Interés mín">{sim.minimumMonths == null ? "—" : money(sim.minimumInterest)}</td>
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
                    <td className="num" data-label="Deuda">{money(row.strategy)}</td>
                    <td className="num" data-label="Solo mín">{money(row.minimum)}</td>
                    <td className="num" data-label="Pagado">{money(row.paid)}</td>
                    <td className="num" data-label="Interés">{money(row.interest)}</td>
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

function PlanSummary({label, settings, sim, provisional}) {
  return <section className="sim-draft-plan" aria-label={label}>
    <h3>{label}</h3>
    <dl>
      <div><dt>Estrategia</dt><dd>{settings.strategy}</dd></div>
      <div><dt>Extra mensual</dt><dd>{money(Number(settings.extraPayment) || 0)}</dd></div>
      <div><dt>Plazo estimado</dt><dd>{sim.months == null || sim.count === 0 ? "—" : cuenta(sim.months, "mes", "meses")}</dd></div>
      <div><dt>Interés estimado</dt><dd>{sim.months == null || sim.count === 0 ? "—" : money(sim.interest)}</dd></div>
    </dl>
    {provisional ? <p className="hint warn-text">{sim.centPrecisionLimited ? "Resultado provisional por precisión limitada." : "Resultado provisional por datos faltantes."}</p> : null}
  </section>;
}
