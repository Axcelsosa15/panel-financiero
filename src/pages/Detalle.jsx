import { CardDetailRows, LedgerCardDetail, moneyRecorded } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import { actualMonth, interestMonthDisplay } from "../debtPaymentDisplay.js";
import {immersiveHref} from "../master/immersiveRoutes.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Review } from "../Review";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { api } from "../api";
import { EMERGENCY_FUND_HREF } from "../emergencyFundRoute.js";
import { fechaCorta, mesLegible, money, pct } from "../format";
import { Edit, formatPayoff } from "../ui";
import TableWorkspace from "../TableWorkspace";
import { trendTotals, promedioCerrado, payoffLabel, partirTendencia, esMovimientosVacio } from "../movimientosStats.js";
import LedgerTools from "../LedgerTools";
import { LedgerViews } from "../Views.jsx";
import {
  emptyLedgerFilter,
  filterTxns,
  ledgerFilterIsActive,
  ledgerFilterTotals,
  ledgerAmountCents,
  ledgerMonths,
  ledgerTxnRows,
  normalizeLedgerFilter,
} from "../ledgerFilter";
import { leerLedgerFilter, leerLedgerViews, ledgerViewIdFromAnchor } from "../views";
import { reconciliationIndex } from "../reconciliation.js";
import "../ledgerFilter.css";

const COL_TRENDS = [
  { id: 'month', label: 'Mes', width: 136, required: true, pin: 'start' },
  { id: 'income', label: 'Ingreso', width: 122 },
  { id: 'fixed', label: 'Fijos', width: 108 },
  { id: 'variable', label: 'Variables', width: 112 },
  { id: 'savings', label: 'Ahorro', width: 112 },
  { id: 'debt', label: 'Deuda', width: 112 },
  { id: 'flow', label: 'Flujo neto', width: 132 },
];

function avisoIdsOf(state) {
  const findings = reconciliationIndex(state);
  const ids = new Set([
    ...(findings.withoutAccount || []).map((txn) => txn.id),
    ...(findings.withoutDate || []).map((txn) => txn.id),
    ...(findings.duplicateIds || []),
    ...ledgerTxnRows(state).filter(txn => ledgerAmountCents(txn) == null).map(txn => txn.id),
  ]);
  return ids;
}

export default function Detalle({ state, save, anchor }) {
  const {powerhouse}=useMaster();
  const dash = state.dashboard;
  const k = state.kpis;
  const active = state.activeMonth?.label || "—";
  const flowText = String(state.traffic.flow || "");
  const flowTone = flowText.startsWith("OK") ? "traffic-ok" : flowText.startsWith("ALERTA") ? "traffic-warn" : flowText.startsWith("Justo") ? "traffic-warning" : "";
  const coverageOk = String(state.traffic.coverage || "").startsWith("OK");
  const trend = trendTotals(state.annual.rows);
  const promedio = promedioCerrado(state.annual, state.today);
  const [mostrarVacios, setMostrarVacios] = useState(false);
  const tendencia = partirTendencia(state.annual.rows, active, mostrarVacios);
  const vacios = state.annual.rows.filter((row) => !row.hasData && row.label !== active).length;
  const payoff = payoffLabel(state.debts.rows, actualMonth(state.debts));
  const collections = state.debts.collections;
  const vacio = esMovimientosVacio(dash, k, trend.months);
  const hasEditableMonth = state.ledger.find(row=>row.month.id===state.activeMonth?.id)?.transactions.some(row=>row.transferGroupId==null && row.section!=="transferencia" && row.amount!=null);
  const [filter, setFilter] = useState(() => emptyLedgerFilter());
  const [mostrarTodos, setMostrarTodos] = useState(false);
  const rows = useMemo(() => ledgerTxnRows(state), [state]);
  const months = useMemo(() => ledgerMonths(state), [state]);
  const avisoIds = useMemo(() => avisoIdsOf(state), [state]);
  const visible = useMemo(
    () => filterTxns(rows, filter, { months, avisoIds }),
    [rows, filter, months, avisoIds],
  );
  const totals = useMemo(() => ledgerFilterTotals(visible), [visible]);
  const filtering = ledgerFilterIsActive(filter);
  const savedViews = useMemo(
    () => leerLedgerViews(state.settings?.ledgerViews) || [],
    [state.settings?.ledgerViews],
  );

  // Apply an intentional URL navigation once. A refresh of settings is
  // not a request to replace the reader's currently edited filter.
  const anchorApplied = useRef(null);
  useEffect(() => {
    const id = ledgerViewIdFromAnchor(anchor);
    if (id == null) { anchorApplied.current = null; return; }
    if (anchorApplied.current?.id !== id) anchorApplied.current = {id, applied:false};
    if (anchorApplied.current.applied) return;
    const view = savedViews.find((row) => row.id === id);
    if (view) {
      anchorApplied.current.applied = true;
      setFilter(normalizeLedgerFilter(view.filter));
      setMostrarTodos(false);
    }
  }, [anchor, savedViews]);

  function applyFilter(next) {
    setFilter(current => {
      const merged = { ...current, ...next, query: next.query ?? current.query, sectionId: next.sectionId ?? current.sectionId };
      return leerLedgerFilter(merged) || merged;
    });
    setMostrarTodos(false);
  }

  return (
    <main className="tower detalle-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Flujo de dinero</p>
          <h1>Movimientos</h1>
        </div>
        <p className="sub tower-brief detalle-brief">
          <span>{mesLegible(active)} · hoy {fechaCorta(state.today)}</span>
          <a className="tw-transaction-link" href="#/mes">Editar transacciones del mes →</a>
          {hasEditableMonth ? <a className="tw-transaction-link" href="#/plan#metodos-grupo">Editar movimientos en grupo (modo diario) →</a> : null}
        </p>
      </header>
      <WorkflowBar />
      {vacio && !rows.length && !savedViews.length ? (
        <section className="panel detalle-vacio" aria-label="Sin movimientos todavía">
          <h2>Todavía no hay movimientos</h2>
          <p>Anota el primero y aquí verás tu flujo, los ratios y la tendencia mes a mes, sin paneles en $0.</p>
          <p className="detalle-vacio-actions">
            <a className="tw-transaction-link" href={powerhouse?immersiveHref("#/hoy/anotar"):"#/hoy/anotar"}>Anotar el primer movimiento →</a>
            <a className="tw-transaction-link" href={EMERGENCY_FUND_HREF}>Anotar fondo de emergencia →</a>
          </p>
        </section>
      ) : (<>
      <section className="panel ledger-filter-panel" aria-label="Filtros de movimientos">
        <div className="ledger-filter-totals" role="status" aria-live="polite">
          <ExpandableCard as="article" label="registros del filtro" summary={<>
            <div className="ops-label">En este filtro</div>
            <div className="ops-value">{totals.count}</div>
            <div className="ops-meta">{filtering ? `${totals.count} de ${rows.length}` : `${rows.length} movimientos`}</div>
          </>} details={<LedgerCardDetail rows={visible} all note="Registros del filtro actual, incluidos los que no afectan flujo."/>}/>
          <ExpandableCard as="article" label="ingresos del filtro" summary={<>
            <div className="ops-label">{totals.unknown ? "Ingresos conocidos" : "Ingresos"}</div>
            <div className="ops-value">{money(totals.income)}</div>
          </>} details={<LedgerCardDetail rows={visible} groups={["ingreso"]}/>}/>
          <ExpandableCard as="article" label="salidas del filtro" summary={<>
            <div className="ops-label">{totals.unknown ? "Salidas conocidas" : "Salidas"}</div>
            <div className="ops-value">{money(totals.outflow)}</div>
          </>} details={<LedgerCardDetail rows={visible} groups={["fijo","variable","ahorro","deuda"]}/>}/>
          <ExpandableCard as="article" label="neto del filtro" summary={<>
            <div className="ops-label">{totals.unknown ? "Neto conocido" : "Neto del filtro"}</div>
            <div className="ops-value">{money(totals.net)}</div>
            {totals.unknown ? <div className="ops-meta">{totals.unknown} sin monto confirmado</div> : null}
          </>} details={<LedgerCardDetail rows={visible} groups={["ingreso","fijo","variable","ahorro","deuda"]}/>}/>
        </div>
        <LedgerTools
          query={filter.query}
          onQueryChange={(query) => { setFilter((current) => ({ ...current, query })); setMostrarTodos(false); }}
          sectionId={filter.sectionId}
          onSectionChange={(sectionId) => { setFilter((current) => ({ ...current, sectionId })); setMostrarTodos(false); }}
          advanced={{
            state,
            txns: rows,
            filter,
            onFilterChange: applyFilter,
            onClear: () => { setFilter(emptyLedgerFilter()); setMostrarTodos(false); },
          }}
        />
        <LedgerViews
          state={state}
          save={save}
          filter={filter}
          onApply={(view) => { setFilter(normalizeLedgerFilter(view.filter)); setMostrarTodos(false); }}
        />
        {normalizeLedgerFilter(filter).invalid ? <p role="alert">Revisa los filtros: algún valor o rango no es válido.</p> : null}
        {visible.length ? (
          <>
            <ul className="ledger-filter-list" aria-label="Movimientos del filtro">
              {(mostrarTodos ? visible : visible.slice(0, 40)).map((txn) => (
                <li key={txn.id} id={`mov-${txn.id}`}>
                  <a href={`#/mes/${txn.monthId}#mov-${txn.id}`}>
                    <strong>{txn.notes || txn.name || (txn.section === "ingreso" ? "Ingreso" : "Movimiento")}</strong>
                    <small>{[txn.monthLabel, txn.date ? fechaCorta(txn.date) : "Sin fecha", typeof txn.method === "string" ? txn.method : null, txn.section].filter(Boolean).join(" · ")}</small>
                  </a>
                  <span className="ledger-filter-amount">{ledgerAmountCents(txn) == null ? "Sin monto confirmado" : money(txn.amount)}</span>
                </li>
              ))}
            </ul>
            {visible.length > 40 ? (
              <button type="button" className="ghost" onClick={() => setMostrarTodos((open) => !open)}>
                {mostrarTodos ? "Ver menos" : `Ver los ${visible.length} movimientos`}
              </button>
            ) : null}
          </>
        ) : (
          <p className="hint ledger-filter-empty">Ningún movimiento coincide con este filtro.</p>
        )}
      </section>
      <Review state={state} save={save} anchor={anchor} showClear />

      <PanelWorkspace page="movimientos" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Indicadores" minSpan={4}>
      <section className="ops-strip" aria-label="Indicadores clave">
        <ExpandableCard as="article" className={`ops-cell ${dash.flow >= 0 ? "ops-good" : "ops-warn"}`} label="flujo neto" summary={<>
          <div className="ops-label">Flujo neto</div>
          <div className="ops-value">{money(dash.flow)}</div>
          <div className="ops-meta">{dash.flow >= 0 ? "Te queda después de gastos, ahorro y deudas" : "Gastas más de lo que entra"}</div>
        </>} details={<LedgerCardDetail rows={state.ledger.find(row=>row.month.id===state.activeMonth?.id)?.transactions||[]} groups={["ingreso","fijo","variable","ahorro","deuda"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="ingreso" summary={<>
          <div className="ops-label">Ingreso</div>
          <div className="ops-value">{money(dash.income)}</div>
          <div className="ops-meta">Fijos {money(dash.fixed)} · variables {money(dash.variable)}</div>
        </>} details={<LedgerCardDetail rows={state.ledger.find(row=>row.month.id===state.activeMonth?.id)?.transactions||[]} groups={["ingreso"]}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="deuda total" summary={<>
          <div className="ops-label">Deuda total</div>
          <div className="ops-value">{money(dash.totalBalance)}</div>
          <div className="ops-meta">Mínimo {money(dash.totalMin)} · interés anual {pct(dash.weightedApr, 1)} · <a href="#/deudas">Ver deudas</a></div>
        </>} details={<CardDetailRows rows={state.debts.rows.map(row=>[row.name,moneyRecorded(row.currentBalance)])} href="#/deudas" link="Ver Pasivos →"/>}/>
        <ExpandableCard as="article" className={`ops-cell ${dash.interestMonth > 0 ? "ops-warn" : ""}`} label="interés mensual" summary={<>
          <div className="ops-label">Interés / mes</div>
          <div className="ops-value">{interestMonthDisplay(dash)}</div>
          <div className="ops-meta">Pagado a deudas este mes {money(dash.debtPaid)}</div>
        </>} details={<CardDetailRows rows={state.debts.rows.map(row=>[row.name,moneyRecorded(row.monthlyInterest)])} note="Interés registrado o estimado según el indicador; no es un cobro confirmado." href="#/deudas"/>}/>
        <ExpandableCard as="article" className="ops-cell" label="ahorro" summary={<>
          <div className="ops-label">Ahorro</div>
          <div className="ops-value">{money(dash.savings)}</div>
          <div className="ops-meta">{dash.income ? `${pct(k.savingsRate, 1)} del ingreso` : "Sin ingreso anotado"}</div>
        </>} details={<LedgerCardDetail rows={state.ledger.find(row=>row.month.id===state.activeMonth?.id)?.transactions||[]} groups={["ahorro"]}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${dash.totalBalance > 0 ? "" : "ops-good"}`} label="libre de deudas" summary={<>
          <div className="ops-label">Libre de deudas</div>
          <div className="ops-value ops-value-sm">{dash.freeLabel}</div>
          <div className="ops-meta">Al presupuesto le quedan {money(k.budgetLeft)}</div>
        </>} details={<CardDetailRows rows={state.debts.rows.map(row=>[row.name,formatPayoff(row.months)])} note="El plazo es una proyección, no fecha garantizada." href="#/simulador" link="Ver simulación →"/>}/>
      </section>

      <section className="traffic-board" aria-label="Semáforo">
        <a href="#/mes" className={`traffic-chip ${flowTone}`}>Flujo · {state.traffic.flow}</a>
        <a href="#/deudas" className={`traffic-chip ${coverageOk ? "traffic-ok" : "traffic-warn"}`}>Cobertura · {state.traffic.coverage}</a>
        <a href="#/deudas" className={`traffic-chip ${collections.count ? "traffic-warn" : ""}`}>
          En cobranza {collections.count}
        </a>
        <span className="traffic-chip">Día {k.elapsed} de {k.daysInMonth}</span>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="suggestions" label="Sugerencias" minSpan={4}>
      <h2>Sugerencias</h2>
      {!state.suggestions.length && <p className="suggest good">Sin sugerencias por ahora. Tus números de este mes no muestran alertas.</p>}
      {state.suggestions.map((text) => (
        <p key={text} className={text.startsWith("Tus números") ? "suggest good" : "suggest"}>{text}</p>
      ))}
        </WorkspacePanel>
        <WorkspacePanel id="ratios" label="Ratios" minSpan={4}>
      <h2>Ratios</h2>
      <section className="panel" style={{ padding: "4px 16px" }}>
        <Metric label="Ahorro del ingreso" value={dash.income ? pct(k.savingsRate, 1) : "Sin ingreso"} />
        <Metric label="Pago a deudas del ingreso" value={dash.income ? pct(k.debtPayRate, 1) : "Sin ingreso"} />
        <Metric label="Mínimos del ingreso promedio" value={k.minVsAverageIncome == null ? (k.averageProvisional ? "Por confirmar" : "Sin datos") : pct(k.minVsAverageIncome, 1)} />
        <Metric label="Deuda frente al ingreso anual" value={k.debtVsAnnualIncome == null ? (k.averageProvisional ? "Por confirmar" : "Sin datos") : pct(k.debtVsAnnualIncome, 1)} />
        <Metric label="Mínimos del ingreso del mes" value={dash.income ? pct(dash.totalMin / dash.income, 1) : "Sin ingreso"} />
        <Metric label="En cobranza" value={`${collections.count} · ${money(collections.balance)}`} />
        <div className="metric">
          <span>Fondo de emergencia</span>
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
        <p className="hint">También se edita en Metas › Resumen de metas.</p>
        <Metric label="Meses que cubre el fondo" value={k.emergencyMonths == null ? (k.emergencyFund == null ? (k.emergencyFundProvisional ? "Por confirmar" : "Sin fondo") : k.averageProvisional ? "Por confirmar" : k.averageFromCurrentMonth ? "Al cerrar el primer mes" : "Sin gasto medio") : String(Math.round(k.emergencyMonths * 10) / 10) + " meses"} />
        <Metric label="Gasto real por día" value={k.dailySpendProvisional?"Por confirmar":k.dailySpend==null?"Sin datos":money(k.dailySpend,{digits:2})} />
        <Metric label="Le queda al presupuesto" value={money(k.budgetLeft)} />
        <Metric label="Presupuesto diario del plan" value={k.dailyBudget == null ? (k.remaining <= 0 ? "Mes cerrado" : "Sin plan") : money(k.dailyBudget)} />
        <Metric label="Margen diario del plan" value={k.dailyFree == null ? "Mes cerrado" : money(k.dailyFree)} />
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="trends" label="Tendencia" minSpan={6}>
      <h2>Tendencia</h2>
      <TableWorkspace id="trends" title="Tendencia mensual" columns={COL_TRENDS}>
            {tendencia.visibles.map((row) => (
              <tr key={row.label} className={!row.hasData ? "trend-empty" : row.label === active ? "trend-current" : undefined}>
                <td data-col="month">{row.label}{row.label === active && <small className="trend-tag"> actual</small>}{!row.hasData && <small className="trend-tag"> sin datos</small>}</td>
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
            {promedio.months > 1 && <tr className="table-total">
              <td data-col="month">Promedio de {promedio.months} meses cerrados{promedio.provisional ? " · provisional" : ""}</td>
              <td data-col="income" className="num">{money(promedio.average.ingreso)}</td>
              <td data-col="fixed" className="num">{money(promedio.average.fijo)}</td>
              <td data-col="variable" className="num">{money(promedio.average.variable)}</td>
              <td data-col="savings" className="num">{money(promedio.average.ahorro)}</td>
              <td data-col="debt" className="num">{money(promedio.average.deuda)}</td>
              <td data-col="flow" className={`num ${promedio.average.flow < 0 ? "warn-text" : ""}`}>{money(promedio.average.flow)}</td>
            </tr>}
          </TableWorkspace>
      {vacios > 0 && (
        <button
          type="button"
          className="ghost trend-toggle"
          aria-expanded={mostrarVacios}
          onClick={() => setMostrarVacios((open) => !open)}
        >
          {mostrarVacios
            ? "Ocultar meses sin datos"
            : `Ver ${vacios} ${vacios === 1 ? "mes" : "meses"} sin datos`}
          <span aria-hidden="true">{mostrarVacios ? " ▴" : " ▾"}</span>
        </button>
      )}
      <p className="hint">Al ritmo de pago actual terminas tus deudas en: <b>{formatPayoff(payoff)}</b>.{promedio.negative > 0 && <> {promedio.negative === 1 ? "1 mes cerró" : `${promedio.negative} meses cerraron`} con flujo negativo.</>}</p>
        </WorkspacePanel>
      </PanelWorkspace>
      </>)}
    </main>
  );
}

function Metric({ label, value }) {
  return <div className="metric"><span>{label}</span><b>{value}</b></div>;
}
