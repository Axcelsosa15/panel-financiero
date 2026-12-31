import { propCashEvidence, propEvidenceReason } from "../propFirmsStats.js";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import { trazaPatrimonio, trazaLiquido, trazaCapital, trazaDeudas } from "../trazaCuentas.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import {patrimonialSummary} from "../master/patrimonialSummary.js";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { money, moneyWhole, cuenta, fecha } from "../format";
import { balanceHoy } from "../cuentasStats";
import EmptyState from "../EmptyState";
import { Legend, LineChart, Sparkline } from "../ui";
import { themeColors } from "../themeColors";
import {
  balanceAccountsToRows,
  balanceInvestmentsToRows,
  downloadCsv,
  rowsToCsv,
} from "../csv";
import "./patrimonio.css";

const KIND_LABEL = {
  efectivo: "Efectivo",
  banco: "Banco",
  tarjeta: "Tarjeta",
  otro: "Otro",
};

const CLASS_LABEL = {
  efectivo_broker: "Efectivo en broker",
  acciones: "Acciones",
  fondos: "Fondos",
  crypto: "Crypto",
  otro: "Otro",
};

function groupAccountsByKind(accounts) {
  const map = new Map();
  for (const account of accounts) {
    const kind = account.kind || "otro";
    const prev = map.get(kind) || { kind, label: KIND_LABEL[kind] || kind, count: 0, total: 0 };
    prev.count += 1;
    prev.total = (Math.round(prev.total * 100) + Math.round((Number(balanceHoy(account)) || 0) * 100)) / 100;
    map.set(kind, prev);
  }
  return [...map.values()].sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}

/** Inline metrics use the existing exact traces. This is presentation only:
 * the complete Balance and its workspace panels stay unchanged. */
function BalanceCardDetail({state,kind,quality,fundEvidence}) {
  if(kind==="fondeo"){
    if(!state.propFirms?.rows?.length)return <p className="hint">No hay evaluaciones de fondeo registradas.</p>;
    return <div className="pf-inline-trace"><dl>
      <div><dt>Pagos registrados</dt><dd>{fundEvidence?.payoutsKnown?money(fundEvidence.payouts):"Sin confirmar"}</dd></div>
      <div><dt>Costos registrados</dt><dd>{fundEvidence?.spentKnown?money(fundEvidence.spent):"Sin confirmar"}</dd></div>
    </dl>{fundEvidence?.provisional?<p className="hint">Parcial · {propEvidenceReason(fundEvidence)}</p>:null}</div>;
  }
  const individual=kind==="inversiones"||kind==="ahorros";
  let trace=null;
  try{
    trace=kind==="neto"?trazaPatrimonio(state,quality.net):kind==="liquido"?trazaLiquido(state,quality.liquid):kind==="deudas"?trazaDeudas(state,quality.debt):trazaCapital(state);
  }catch{/* Preserve original summary even when trace evidence is unreadable. */}
  if(!trace||trace.sinDatos)return <div className="pf-inline-trace"><p className="hint">Sin datos suficientes para confirmar un desglose.</p>{trace?.provisional?.map(reason=><p className="hint" key={reason}>{reason}</p>)}</div>;
  const rows=individual?(trace.filas||[]).filter(row=>row.clave===kind).flatMap(row=>row.hijos || []):(trace.filas || []);
  return <div className="pf-inline-trace">
    <dl>{rows.slice(0,12).map((row,i)=><div key={row.clave||i}><dt>{row.label}</dt><dd>{row.monto==null?"Sin confirmar":money(row.monto)}</dd></div>)}</dl>
    {rows.length>12?<p className="hint">Mostrando 12 de {rows.length}; el total incluye todas las partidas.</p>:null}
    {!rows.length?<p className="hint">No hay partidas registradas para este indicador.</p>:null}
    {trace.provisional?.length?<p className="hint">Por confirmar: {trace.provisional.join(" · ")}</p>:null}
    {!individual&&trace.cuadra&&trace.partesCompletas!==false?<p className="hint">Cuadra al centavo.</p>:null}
  </div>;
}

export default function Balance({ state }) {
  const bal = state.balance || {
    liquid: state.accounts?.totalLiquid || 0,
    investments: state.investments?.totalValue || 0,
    savings: state.savings?.totalBalance || 0,
    debts: state.debts?.totalBalance || 0,
    propNet: state.propFirms?.net || 0,
    netWorth: 0,
    withoutAccount: state.accounts?.withoutAccount || 0,
  };
  const fundEvidence = Array.isArray(state.propFirms?.rows) ? propCashEvidence(state.propFirms.rows,state.today) : null;
  const accounts = state.accounts?.rows || [];
  const investments = state.investments?.rows || [];
  const savingsRows = state.savings?.rows || [];
  const debts = state.debts?.rows || [];
  const goals = state.investments?.goals?.rows || [];
  const invAccounts = state.investments?.accounts?.rows || [];
  const bare = accounts.length === 0 && investments.length === 0 && savingsRows.length === 0 && debts.length === 0;
  const kindTotals = groupAccountsByKind(accounts);
  const quality = patrimonialSummary({...state,balance:bal});
  const provisional = quality.warnings.length > 0;
  const saldoCalidad = quality.saldoCalidad;

  // The legend is the same signed, evidence-aware amount as the KPI.
  // Only positive magnitudes can occupy a stacked bar; a deficit is neither
  // positive liquidity nor a fabricated zero, even in an all-negative home.
  const parts = [
    { id: "liquid", label: "Líquido", value: quality.liquid, color: themeColors.primary },
    { id: "inv", label: "Inversiones", value: quality.investments, color: themeColors.positive },
    { id: "save", label: "Ahorros", value: quality.savings, color: themeColors.savings },
    { id: "debt", label: "Pasivos", value: quality.debt, color: themeColors.negative },
  ].map(part => ({ ...part, barValue: Math.max(0, part.value ?? 0) }));
  const compositionTotal = parts.reduce((sum, part) => sum + part.barValue, 0);
  const compositionVisible = parts.some(part => part.value != null && part.value !== 0);

  const annualRows = state.annual?.rows || [];
  const flowHasData = annualRows.length > 1 && annualRows.some((row) => row.hasData);
  const flowSeries = [
    { name: "Flujo neto", color: themeColors.primary, values: annualRows.map((row) => row.flow) },
    { name: "Flujo acumulado", color: themeColors.accent, values: annualRows.map((row) => row.cumulative) },
  ];
  const flowLabels = annualRows.map((row) => String(row.label || "").slice(0, 3));
  const debtChart = (state.simulator?.chart || []).slice(0, 25);
  const debtSeries = debtChart.length > 1
    ? [
      { name: "Estrategia", color: themeColors.primary, values: debtChart.map((point) => point.strategy) },
      { name: "Solo mínimo", color: themeColors.accent, dash: "6 4", values: debtChart.map((point) => point.minimum) },
    ]
    : [];
  const flowSpark = annualRows.map((row) => row.flow);
  const debtSpark = debtChart.map((point) => point.strategy);

  return (
    <main className="tower balance-tower">
      <header className="tower-head">
        <div>
          <p className="tower-eyebrow">Patrimonio</p>
          <h1>Balance</h1>
        </div>
        <p className="sub tower-brief">
          Líquido + inversiones + ahorros − deudas
        </p>
      </header>
      <WorkflowBar />
      <div className="month-row">
        <button
          type="button"
          className="button ghost"
          onClick={() => {
            downloadCsv(
              "balance-cuentas.csv",
              rowsToCsv(["Cuenta", "Tipo", "Saldo"], balanceAccountsToRows(accounts)),
            );
          }}
        >
          CSV cuentas
        </button>
        <button
          type="button"
          className="button ghost"
          onClick={() => {
            downloadCsv(
              "balance-inversiones.csv",
              rowsToCsv(
                ["Nombre", "Cuenta", "Clase", "Valor", "Costo"],
                balanceInvestmentsToRows(investments),
              ),
            );
          }}
        >
          CSV inversiones
        </button>
      </div>

      {bare ? (
        <EmptyState
          title="Sin patrimonio aún"
          body="Agrega una cuenta líquida o una posición."
          actionHref="#/cuentas"
          actionLabel="Agregar cuenta"
          secondaryHref="#/equity"
          secondaryLabel="Ir a Capital"
        />
      ) : null}

      <PanelWorkspace page="balance" title="Distribución de paneles">
        <WorkspacePanel id="metrics" label="Patrimonio" minSpan={4}>
      <section className="ops-strip" aria-label="Patrimonio">
        <ExpandableCard as="article" className={`ops-cell ${quality.net == null || provisional ? "" : quality.net >= 0 ? "ops-good" : "ops-warn"}`} label="patrimonio neto" summary={<>
          <div className="ops-label">Patrimonio neto</div>
          <div className="ops-value">{money(quality.net)}</div>
          <div className="ops-meta">
            {quality.net == null ? "Sin datos suficientes"
              : provisional ? "Provisional · revisar los datos"
              : accounts.length === 0 && investments.length === 0 && savingsRows.length === 0
                ? "Solo deudas registradas; faltan activos"
                : "Activos registrados menos pasivos registrados"}
            {flowSpark.length > 1 ? (
              <span className="kpi-spark">
                <Sparkline values={flowSpark} color={themeColors.primary} label="Flujo neto por mes" />
              </span>
            ) : null}
          </div>
        </>} details={<BalanceCardDetail state={state} quality={quality} kind="neto" fundEvidence={fundEvidence}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="líquido" summary={<>
          <div className="ops-label">Líquido</div>
          <div className="ops-value">{money(quality.liquid)}</div>
          <div className="ops-meta"><a href="#/cuentas">Cuentas</a>{quality.saldoProvisional ? " · registrado provisional" : ""}{quality.liquidExpected == null ? "" : ` · previsto ${money(quality.liquidExpected)} con ${cuenta(quality.futureCount, "movimiento futuro", "movimientos futuros")}`}</div>
        </>} details={<BalanceCardDetail state={state} quality={quality} kind="liquido" fundEvidence={fundEvidence}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="inversiones" summary={<>
          <div className="ops-label">Inversiones</div>
          <div className="ops-value">{money(quality.investments)}</div>
          <div className="ops-meta"><a href="#/equity">{cuenta(investments.length, "posición", "posiciones")} en Capital</a></div>
        </>} details={<BalanceCardDetail state={state} quality={quality} kind="inversiones" fundEvidence={fundEvidence}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="ahorros" summary={<>
          <div className="ops-label">Ahorros</div>
          <div className="ops-value">{money(quality.savings)}</div>
          <div className="ops-meta"><a href="#/equity">{cuenta(savingsRows.length, "fondo", "fondos")} en Capital</a></div>
        </>} details={<BalanceCardDetail state={state} quality={quality} kind="ahorros" fundEvidence={fundEvidence}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="pasivos" summary={<>
          <div className="ops-label">Pasivos</div>
          <div className="ops-value">{money(quality.debt)}</div>
          <div className="ops-meta">
            <a href="#/deudas">{cuenta(debts.length, "deuda", "deudas")}</a>
            {debtSpark.length > 1 ? (
              <span className="kpi-spark">
                <Sparkline values={debtSpark} color={themeColors.negative} label="Tendencia de deuda (estrategia)" />
              </span>
            ) : null}
          </div>
        </>} details={<BalanceCardDetail state={state} quality={quality} kind="deudas" fundEvidence={fundEvidence}/>}/>
        <ExpandableCard as="article" className={`ops-cell ${fundEvidence?.provisional ? "ops-warn" : bal.propNet >= 0 ? "ops-good" : ""}`} label="fondeo neto" summary={<>
          <div className="ops-label">Fondeo neto</div>
          <div className="ops-value">{money(fundEvidence && !fundEvidence.netKnown ? null : bal.propNet)}</div>
          <div className="ops-meta"><a href="#/prop-firms">{fundEvidence?.provisional ? fundEvidence.netKnown ? `Neto parcial · ${propEvidenceReason(fundEvidence)}` : "Neto por confirmar" : "Pagos recibidos menos lo gastado"}</a></div>
        </>} details={<BalanceCardDetail state={state} quality={quality} kind="fondeo" fundEvidence={fundEvidence}/>}/>
      </section>

      <section className="traffic-board" aria-label="Estado de patrimonio">
        <span className={`traffic-chip ${quality.net == null || provisional ? "traffic-warning" : quality.net >= 0 ? "traffic-ok" : "traffic-warn"}`}>
          {quality.net == null ? "Sin datos suficientes" : provisional ? "Balance provisional" : quality.net === 0 ? "Activos y pasivos registrados se equilibran" : quality.net > 0 ? "Activos registrados superan pasivos" : "Pasivos registrados superan activos"}
        </span>
        <span className="traffic-chip">{cuenta(accounts.length, "cuenta", "cuentas")}</span>
        <span className="traffic-chip">{cuenta(investments.length, "posición", "posiciones")}</span>
        <span className="traffic-chip">{cuenta(savingsRows.length, "ahorro", "ahorros")}</span>
        <span className="traffic-chip">{cuenta(debts.length, "deuda", "deudas")}</span>
        {bal.withoutAccount ? (
          <a className="traffic-chip traffic-warn" href="#/detalle#sin-cuenta">
            {cuenta(bal.withoutAccount, "movimiento", "movimientos")} sin cuenta · asignar
          </a>
        ) : null}
      </section>
      {provisional?<div className="balance-data-quality hint" role="status">
        <strong>Completa o concilia antes de interpretar el neto:</strong>{" "}
        {quality.warnings.map(([n,label,path],index)=><span key={label}>{index?" · ":""}<a href={"#"+path}>{n} {label}</a></span>)}.
        {quality.warnings.some(([,label])=>label.startsWith("tarjetas"))?" Las tarjetas no son efectivo; registra sus deudas en Acreedores sin duplicarlas.":""}
      </div>:null}
        </WorkspacePanel>
        <WorkspacePanel id="composition" label="Composición" minSpan={4} enabled={compositionVisible}>
      {compositionVisible ? (
        <section className="panel composition" aria-label="Composición">
          <h2 className="composition-title">Composición</h2>
          {compositionTotal > 0 ? <div className="composition-bar" role="img" aria-label="Composición de magnitudes positivas; los importes negativos se muestran en la leyenda">
            {parts.filter((part) => part.barValue > 0).map((part) => (
              <span
                key={part.id}
                className="composition-segment"
                style={{
                  width: `${(part.barValue / compositionTotal) * 100}%`,
                  background: part.color,
                }}
                title={`${part.label}: ${money(part.value)}`}
              />
            ))}
          </div> : null}
          <ul className="composition-legend">
            {parts.map((part) => (
              <li key={part.id}>
                <i style={{ background: part.color }} />
                {part.label}
                <strong>{money(part.value)}</strong>
                {part.barValue > 0 ? <span className="muted"> · {Math.round((part.barValue / compositionTotal) * 100)}%</span> : part.value < 0 ? <span className="muted"> · {compositionTotal > 0 ? "Déficit, fuera de la barra" : "Déficit"}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
        </WorkspacePanel>
        <WorkspacePanel id="flow" label="Flujo del plan" minSpan={6} enabled={flowHasData}>
      {flowHasData ? (
        <section className="chart-card balance-chart" aria-label="Flujo anual">
          <h2 className="composition-title">Flujo del plan</h2>
          <LineChart
            label="Flujo del plan"
            series={flowSeries}
            labels={flowLabels}
            labelEvery={Math.max(1, Math.ceil(flowLabels.length / 8))}
          />
          <Legend series={flowSeries} />
        </section>
      ) : null}
        </WorkspacePanel>
        <WorkspacePanel id="debt" label="Trayectoria de pasivos" minSpan={6} enabled={debtSeries.length > 0}>
      {debtSeries.length ? (
        <section className="chart-card balance-chart" aria-label="Trayectoria de deudas">
          <h2 className="composition-title">
            Deudas en los próximos 24 meses
            {state.simulator?.freeLabel ? (
              <span className="muted"> · libre de deudas cerca de {state.simulator.freeLabel}</span>
            ) : null}
          </h2>
          <LineChart
            label="Trayectoria de deudas · 24 meses"
            series={debtSeries}
            labels={debtChart.map((point) => point.month)}
            labelEvery={Math.max(1, Math.ceil(debtChart.length / 6))}
          />
          <Legend series={debtSeries} />
        </section>
      ) : null}
        </WorkspacePanel>
        <WorkspacePanel id="goals" label="Metas de inversión" minSpan={4} enabled={goals.length > 0}>
      {goals.length > 0 ? (
        <section className="panel goals-strip" aria-label="Metas de inversión">
          <h2 className="composition-title">Metas de inversión</h2>
          <ul className="goals-strip-list">
            {goals.map((goal) => {
              const pct = Math.min(100, Math.max(0, (goal.progressPct || 0) * 100));
              const over = goal.remaining != null && goal.remaining <= 0;
              return (
                <li key={goal.id}>
                  <div className="goals-strip-row">
                    <span>
                      {goal.name}
                      <span className="muted"> · {goal.accountName || "Todo el portafolio"}</span>
                    </span>
                    <span className={over ? "ok-text" : "muted"}>{Math.round(pct)}%</span>
                  </div>
                  <div className="goal-progress-track">
                    <span className="goal-progress-bar" style={{ width: `${pct}%` }} />
                  </div>
                  <p className="goals-strip-meta">
                    {money(goal.scopeValue)} / {money(goal.targetAmount)}
                    {goal.remaining == null
                      ? ""
                      : over
                        ? " · ¡Meta alcanzada!"
                        : ` · falta ${money(goal.remaining)}`}
                    {goal.targetDate ? ` · para el ${fecha(goal.targetDate)}` : ""}
                  </p>
                </li>
              );
            })}
          </ul>
          <p className="hint"><a href="#/equity">Editar metas en Capital</a></p>
        </section>
      ) : null}
        </WorkspacePanel>
        <WorkspacePanel id="additional" label="Otros indicadores" minSpan={4}>
      <section className="stats">
        <ExpandableCard as="article" className="kpi" label="fondeo neto" summary={<>
          <div className="label">Fondeo (neto)</div>
          <div className="value">{money(fundEvidence && !fundEvidence.netKnown ? null : bal.propNet)}</div>
          <p className="sub"><a href="#/prop-firms">{fundEvidence?.provisional ? fundEvidence.netKnown ? `Neto parcial · ${propEvidenceReason(fundEvidence)}` : "Neto por confirmar" : "Pagos recibidos menos lo gastado"}</a></p>
        </>} details={<BalanceCardDetail state={state} quality={quality} kind="fondeo" fundEvidence={fundEvidence}/>}/>
        <ExpandableCard as="article" className="kpi" label="movimientos sin cuenta" summary={<>
          <div className="label">Movimientos sin cuenta</div>
          <div className="value">{bal.withoutAccount}</div>
          <p className="sub">
            {bal.withoutAccount
              ? <a href="#/detalle#sin-cuenta">Asígnales una cuenta para que cuenten en tus saldos</a>
              : "Todos tienen cuenta"}
          </p>
        </>} details={<p className="hint">{bal.withoutAccount?<>Hay movimientos sin cuenta; asígnalos para confirmar su efecto. <a href="#/detalle#sin-cuenta">Revisar movimientos →</a></>:"No hay movimientos pendientes de asignación."}</p>}/>
        {invAccounts.length ? (
          <ExpandableCard as="article" className="kpi" label="cuentas de inversión" summary={<>
            <div className="label">Cuentas de inversión</div>
            <div className="value">{invAccounts.length}</div>
            <p className="sub">{moneyWhole(invAccounts.reduce((sum, row) => sum + (Number(row.totalValue) || 0), 0))} a valor de hoy</p>
          </>} details={<div className="pf-inline-trace"><dl>{invAccounts.slice(0,12).map((row,i)=><div key={row.id||i}><dt>{row.name||"Cuenta sin nombre"}</dt><dd>{row.totalValue==null?"Sin confirmar":money(row.totalValue)}</dd></div>)}</dl>{invAccounts.length>12?<p className="hint">Mostrando 12 de {invAccounts.length}. <a href="#/equity">Ver Capital →</a></p>:null}</div>}/>
        ) : null}
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="accounts" label="Cuentas" minSpan={6}>
      <h2>Cuentas</h2>
      {accounts.length === 0 ? (
        <EmptyState
          title="Sin cuentas líquidas"
          body="Agrega tu banco, efectivo o tarjeta con su saldo de hoy."
          actionHref="#/cuentas"
          actionLabel="Ir a Cuentas"
        />
      ) : (
        <>
          {kindTotals.length > 1 ? (
            <ul className="kind-subtotals" aria-label="Subtotales por tipo">
              {kindTotals.map((row) => (
                <li key={row.kind}>
                  <span>{row.label}</span>
                  <span className="muted">{row.count}</span>
                  <strong>{money(row.total)}{accounts.some(a=>(a.kind||"otro")===row.kind&&saldoCalidad.get(a.id)?.length)?<small className="cta-note">Registrado provisional</small>:null}</strong>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="table-wrap">
            <table>
              <thead><tr><th>Cuenta</th><th>Tipo</th><th>Saldo</th></tr></thead>
              <tbody>
                {accounts.map((account) => (
                  <tr key={account.id}>
                    <td>{account.name}</td>
                    <td className="muted">{KIND_LABEL[account.kind] || account.kind}</td>
                    <td className="num">{money(balanceHoy(account))}{saldoCalidad.get(account.id)?.length?<span className="cta-note cta-warn" data-saldo-provisional="">Saldo registrado provisional · {saldoCalidad.get(account.id).join(" · ")}</span>:null}</td>
                  </tr>
                ))}
                {accounts.length > 1 ? (
                  <tr className="table-total">
                    <td><strong>Total</strong></td>
                    <td />
                    <td className="num">{money(accounts.reduce((sum, account) => sum + (Number(balanceHoy(account)) || 0), 0))}{accounts.some(a=>saldoCalidad.get(a.id)?.length)?<span className="cta-note">Registrado provisional</span>:null}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="positions" label="Posiciones" minSpan={6}>
      <h2>Posiciones</h2>
      {investments.length === 0 ? (
        <EmptyState
          title="Sin posiciones"
          body="Anota tus acciones, fondos o crypto en Capital con su valor de hoy."
          actionHref="#/equity"
          actionLabel="Ir a Capital"
        />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Nombre</th><th>Cuenta</th><th>Clase</th><th>Valor</th><th>G/P</th></tr></thead>
            <tbody>
              {investments.map((row) => (
                <tr key={row.id}>
                  <td>{row.name}</td>
                  <td className="muted">{row.accountName || "Sin cuenta"}</td>
                  <td className="muted">{CLASS_LABEL[row.assetClass] || row.assetClass}</td>
                  <td className="num">{money(row.currentValue)}</td>
                  <td className={`num ${row.gain != null && row.gain >= 0 ? "ok-text" : row.gain != null ? "warn-text" : "muted"}`}>
                    {row.gain == null ? "Por confirmar" : money(row.gain)}
                  </td>
                </tr>
              ))}
              {investments.length > 1 ? (
                <tr className="table-total">
                  <td><strong>Total</strong></td>
                  <td />
                  <td />
                  <td className="num">{money(state.investments?.totalValue)}</td>
                  <td className="num">{state.investments?.totalGain == null ? "—" : money(state.investments.totalGain)}{state.investments?.withoutGain > 0 ? <div className="muted">{cuenta(state.investments.withoutGain, "posición", "posiciones")} por confirmar</div> : null}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      )}
        </WorkspacePanel>
        <WorkspacePanel id="liabilities" label="Pasivos principales" minSpan={4}>
      <h2>Pasivos (top)</h2>
      {debts.length === 0 ? (
        <p className="hint">Sin deudas anotadas. <a href="#/deudas">Agregar en Pasivos</a></p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Acreedor</th><th>Balance</th></tr></thead>
            <tbody>
              {[...debts]
                .sort((a, b) => (Number(b.currentBalance) || 0) - (Number(a.currentBalance) || 0))
                .slice(0, 8)
                .map((debt) => (
                  <tr key={debt.id}>
                    <td>{debt.name}</td>
                    <td className="num">{money(debt.currentBalance)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
      {debts.length > 8 ? (
        <p className="hint">Y {cuenta(debts.length - 8, "deuda más", "deudas más")}. <a href="#/deudas">Ver todas en Pasivos →</a></p>
      ) : debts.length ? (
        <p className="hint"><a href="#/deudas">Mínimos y fechas en Pasivos →</a></p>
      ) : null}
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
