import Disponibilidad from "../Disponibilidad.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import { flujoDelMes } from "../simple/flujoDinero.js";
import { trazaPresupuesto } from "../trazaCuentas.js";
import PatrimonialOverview from "../master/PatrimonialOverview.jsx";
import {patrimonialSummary} from "../master/patrimonialSummary.js";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import { Review } from "../Review";
import { api } from "../api";
import { EMERGENCY_FUND_HREF } from "../emergencyFundRoute.js";
import EmptyState from "../EmptyState";
import DashboardWorkspace from "../DashboardWorkspace";
import { cuenta, money, moneyWhole } from "../format";
import {
  opsTone,
  avalancheProgress,
  bufferHealth,
  budgetPace,
  panoramaKpis,
  panoramaSignals,
  signalTone,
} from "../panoramaSignals";
import "./panorama-preview.css";

/** KPI drilldown uses already-computed monthly flow, budget trace, debt
 * projection and buffer health; links lead to the exact source sections. */
function PanoramaCardDetail({state,kpi}) {
  if(kpi.id==="flow"){
    let flow=null;
    try{flow=flujoDelMes(state);}catch{/* keep the original indicator */}
    const rows=flow&&!flow.vacio&&kpi.value!=="—"?[["Entró",flow.ingreso],...(flow.grupos||[]).map(group=>[group.label,-group.centavos]),["Resultado registrado",flow.queda]]:[];
    return <div className="pf-inline-trace">
      {kpi.provisional||flow?.incompleto?<p className="hint">Importes registrados por confirmar.</p>:null}
      {rows.length?<dl>{rows.map(([label,cents])=><div key={label}><dt>{label}</dt><dd>{cents==null?"Sin confirmar":money(cents/100,{digits:2})}</dd></div>)}</dl>:<p className="hint">{kpi.provisional||flow?.incompleto?"Hay movimientos, pero sus importes no se pueden confirmar.":"Sin movimientos registrados para desglosar."}</p>}
      <a href="#/mes">Ver movimientos →</a>
    </div>;
  }
  if(kpi.id==="plan"){
    const pace=budgetPace(state);
    let trace=null;try{trace=trazaPresupuesto(state);}catch{/* preserve original indicator */}
    return <div className="pf-inline-trace">
      <p className="hint">{pace.status}</p>
      {pace.provisional||trace?.provisional?.length?<p className="hint">Importes registrados por confirmar. {trace?.provisional?.join(" · ")}</p>:null}
      {trace?.filas?.length?<dl>{trace.filas.slice(0,8).map(row=><div key={row.clave}><dt>{row.label}</dt><dd>{row.monto==null?"Sin confirmar":money(row.monto,{digits:2})}</dd></div>)}</dl>:null}
      {trace?.filas?.length>8?<p className="hint">Mostrando las primeras 8 partidas.</p>:null}
      <a href="#/presupuesto">Revisar Presupuesto →</a>
    </div>;
  }
  const info=kpi.id==="libre"?avalancheProgress(state):bufferHealth(state);
  return <div className="pf-inline-trace">
    <p className="hint">{info.status}</p>
    {kpi.id==="libre"?<><p className="hint">Plazo proyectado por el simulador; no es una fecha garantizada.</p><a href="#/simulador">Ver estrategia, interés y calendario →</a></>:<a href={info.href}>Revisar fondo y gasto medio →</a>}
  </div>;
}

function alertCount(alerts, titlePart) {
  const match = (alerts || []).find((alert) => alert.title.includes(titlePart));
  return match?.count || 0;
}

function roomTone(level) {
  if (level === "warn") return "traffic-warn";
  if (level === "caution") return "traffic-warning";
  return "traffic-ok";
}

function buildRooms(state, flowKpi) {
  const dash = state.dashboard;
  const debts = state.debts || {};
  const upcoming = state.upcoming || {};
  const monthId = state.activeMonth?.id;
  const mesHref = monthId ? `#/mes/${monthId}` : "#/mes";

  const noIncome = alertCount(state.alerts, "sin ingresos");
  const overIncome = alertCount(state.alerts, "por encima del ingreso");
  const flujoWarn = !flowKpi?.provisional && (dash.flow < 0 || overIncome > 0);
  const flujoCaution = flowKpi?.provisional || !flujoWarn && (noIncome > 0 || dash.flow === 0);
  const spent = Number(dash.fixed || 0) + Number(dash.variable || 0) + Number(dash.debtPaid || 0) + Number(dash.savings || 0);
  const flujoStatus = flowKpi?.provisional ? "Resultado registrado por confirmar · revisa Movimientos" : flowKpi?.meta==="Sin movimientos registrados"?"Sin movimientos anotados este mes":noIncome > 0
    ? (spent > 0 ? `Sin ingresos anotados · salieron ${money(spent)}` : "Sin movimientos anotados este mes")
    : dash.flow > 0
      ? `Sobran ${money(dash.flow)} este mes`
      : dash.flow < 0
        ? `Faltan ${money(-dash.flow)} este mes`
        : "Entra lo mismo que sale";

  const incomplete = debts.incomplete || 0;
  const collections = debts.collections?.count || 0;
  let patrimonioLevel = "ok";
  const quality=patrimonialSummary(state);
  let patrimonioStatus = quality.net==null?"Sin patrimonio registrado":`Neto registrado ${moneyWhole(quality.net)}`;
  if (collections > 0) {
    patrimonioLevel = "warn";
    patrimonioStatus = `${cuenta(collections, "deuda", "deudas")} en colección`;
  } else if (incomplete > 0) {
    patrimonioLevel = "caution";
    patrimonioStatus = `${cuenta(incomplete, "deuda", "deudas")} con datos incompletos`;
  } else if (quality.net==null || quality.warnings.length) {
    patrimonioLevel = "caution";
    if(quality.net!=null)patrimonioStatus = `Neto provisional ${moneyWhole(quality.net)}`;
  }

  const count7 = upcoming.count7 || 0;
  const count15 = upcoming.count15 || 0;
  let proximosLevel = "ok";
  let proximosStatus = "Nada que pagar en 7 días";
  if (count7 > 0) {
    proximosLevel = "warn";
    proximosStatus = `${cuenta(count7, "pago", "pagos")} en los próximos 7 días`;
  } else if (count15 > 0) {
    proximosLevel = "caution";
    proximosStatus = `${cuenta(count15, "pago", "pagos")} en los próximos 15 días`;
  }

  return [
    {
      id: "flujo",
      label: "Flujo",
      status: flujoStatus,
      level: flujoWarn ? "warn" : flujoCaution ? "caution" : "ok",
      href: mesHref,
      hrefLabel: "Mes",
      secondaryHref: "#/detalle",
      secondaryLabel: "Movimientos",
    },
    {
      id: "patrimonio",
      label: "Patrimonio",
      status: patrimonioStatus,
      level: patrimonioLevel,
      href: "#/balance",
      hrefLabel: "Balance",
      secondaryHref: "#/equity#ahorros",
      secondaryLabel: "Ahorros",
    },
    {
      id: "proximos",
      label: "Próximos",
      status: proximosStatus,
      level: proximosLevel,
      href: "#/proximos",
      hrefLabel: "Pagos",
      secondaryHref: "#/cheque",
      secondaryLabel: "Cheque",
    },
  ];
}

function actionForSuggestion(text, monthId) {
  const lower = (text || "").toLowerCase();
  const mesHref = monthId ? `#/mes/${monthId}` : "#/mes";
  if (lower.includes("colección") || lower.includes("interés") || lower.includes("avalancha")) {
    return { href: "#/deudas", label: "Revisar Pasivos" };
  }
  if (lower.includes("emergencia")) {
    return { href: EMERGENCY_FUND_HREF, label: "Fondo de emergencia" };
  }
  if (lower.includes("ahorro")) {
    return { href: mesHref, label: "Abrir Mes" };
  }
  if (lower.includes("gastando") || lower.includes("recorta") || lower.includes("ingreso")) {
    return { href: mesHref, label: "Abrir Mes" };
  }
  if (lower.includes("saludables") || lower.includes("sigue")) {
    return { href: "#/balance", label: "Ver Balance" };
  }
  return { href: mesHref, label: "Abrir Mes" };
}

function actionForAlert(alert, monthId) {
  const title = alert.title || "";
  const mesHref = monthId ? `#/mes/${monthId}` : "#/mes";
  if (title.includes("próximos 7") || title.includes("próximos 15")) {
    return { href: "#/proximos", label: "Ir a Próximos" };
  }
  if (title.includes("presupuesto")) {
    return { href: "#/presupuesto", label: "Ir a Presupuesto" };
  }
  if (title.includes("interés") || title.includes("incompletos") || title.includes("Deudas")) {
    return { href: "#/deudas", label: "Revisar Pasivos" };
  }
  if (title.includes("flujo neto negativo")) {
    return { href: "#/anual", label: "Anual" };
  }
  if (title.includes("ingresos") || title.includes("por encima")) {
    return { href: mesHref, label: "Abrir Mes" };
  }
  return { href: mesHref, label: "Abrir Mes" };
}

function buildNextActions(state) {
  const monthId = state.activeMonth?.id;
  const seen = new Set();
  const actions = [];

  const push = (key, text, href, label) => {
    if (!text || actions.length >= 5) return;
    if (seen.has(key) || seen.has(href + text)) return;
    seen.add(key);
    seen.add(href + text);
    actions.push({ id: key, text, href, label });
  };

  for (const [index, suggestion] of (state.suggestions || []).entries()) {
    const { href, label } = actionForSuggestion(suggestion, monthId);
    push(`sug-${index}`, suggestion, href, label);
  }

  const emptyMonth = (state.suggestions || []).some((text) => text.startsWith("Todavía no anotas movimientos"));
  const ranked = (state.alerts || [])
    .filter((alert) => alert.count > 0)
    // Con el mes vacío ya se pide anotar el ingreso; no se repite con otras palabras.
    .filter((alert) => !(emptyMonth && alert.title.includes("sin ingresos")))
    .sort((a, b) => b.count - a.count);

  for (const alert of ranked) {
    const { href, label } = actionForAlert(alert, monthId);
    const text = alert.detail || alert.title;
    push(`alert-${alert.title}`, text, href, label);
  }

  if (actions.length === 0) {
    push("balance", "Sin urgencias · revisa patrimonio", "#/balance", "Ver Balance");
  }

  return actions.slice(0, 5);
}

const SIGNAL_HREF_LABEL = {
  plan: "Presupuesto",
  payday: "Cheque",
  avalanche: "Pasivos",
  buffer: "Movimientos",
  habit: "Anual",
};

export default function Resumen({ state, save }) {
  const {powerhouse}=useMaster();
  const label = state.activeMonth?.label || "sin mes";
  const kpis = panoramaKpis(state);
  const rooms = buildRooms(state,kpis.find(kpi=>kpi.id==="flow"));
  const signals = panoramaSignals(state);
  const nextActions = buildNextActions(state);
  const accounts = state.accounts?.rows || [];
  const investments = state.investments?.rows || [];
  const savingsRows = state.savings?.rows || [];
  const debts = state.debts?.rows || [];
  const bare = accounts.length === 0
    && investments.length === 0
    && savingsRows.length === 0
    && debts.length === 0;

  const monthSelector=(<div className="month-row panorama-month-row">
        <strong>Mes a ver:</strong>
        <select
          className="edit month-select"
          aria-label="Mes a ver"
          value={state.settings.monthChoice}
          onChange={({ target: { value } }) => save(() => api.patchSettings({ monthChoice: value }))}
        >
          <option value="AUTO">Mes actual (auto)</option>
          {state.months.plan.map((month) => (
            <option key={month.id} value={month.label}>{month.label}</option>
          ))}
        </select>
      </div>);

  return (
    <main className="tower resumen-tower resumen-hub panorama-preview">
      <header className="tower-head">
        <div>
          <h1>Panorama</h1>
          <p className="sub tower-brief">Mes {label} · {state.today.split("-").reverse().join("/")}</p>
        </div>
        {!powerhouse?<div className="panorama-header-actions">
          <a className="workspace-button" href="#/etapas">Plan financiero</a>
          <a className="workspace-button is-primary" href="#/cheque">Planificar cheque</a>
        </div>:monthSelector}
      </header>
      {bare?null:<Disponibilidad state={state} chequeHref="#/cheque" cuentasHref="#/cuentas"/>}
      {powerhouse&&!bare?<PatrimonialOverview state={state}/>:null}
      <WorkflowBar />

      {!powerhouse?monthSelector:null}

      {bare ? (
        <EmptyState
          title="Empezar"
          body="Todavía no hay datos. Empieza por tu cuenta de banco: Cheque y la liquidez diaria salen de su saldo. También puedes agregar una deuda o importar un respaldo JSON."
          actionHref="#/cuentas"
          actionLabel="Agregar una cuenta"
          extraHref="#/deudas"
          extraLabel="Agregar una deuda"
          secondaryHref="#/ayuda#importar"
          secondaryLabel="Importar respaldo"
        />
      ) : null}

      <DashboardWorkspace modules={{
        kpis: (<section className="ops-strip ops-strip-compact" aria-label="Indicadores del hub">
        {kpis.map((kpi) => (
          <ExpandableCard as="article" key={kpi.id} data-pano-kpi={kpi.id} data-pano-positive={kpi.positiveRemaining?"true":undefined} className={`ops-cell ${opsTone(kpi.level)}`} label={kpi.label} summary={<>
            <div className="ops-label">{kpi.label}{kpi.level==="caution"?<span className="pano-status-icon" aria-hidden="true"/>:null}</div>
            <div className={`ops-value${kpi.valueSm ? " ops-value-sm" : ""}`}>{kpi.value}</div>
            <div className="ops-meta">{kpi.meta}</div>
          </>} details={<PanoramaCardDetail state={state} kpi={kpi}/>}/>
        ))}
      </section>),
        rooms: (<section className="room-board" aria-label="Estado de salas">
        <h2>Estado general</h2>
        {rooms.map((room) => (
          <article key={room.id} className="room-row">
            <div className="room-main">
              <span className={`traffic-chip ${roomTone(room.level)}`}>{room.level!=="ok"?<span className="pano-status-icon" aria-hidden="true"/>:null}{room.label}</span>
              <span className="room-status">{room.status}</span>
            </div>
            <div className="room-links">
              <a href={room.href}>{room.hrefLabel}</a>
              {room.secondaryHref ? (
                <a href={room.secondaryHref}>{room.secondaryLabel}</a>
              ) : null}
            </div>
          </article>
        ))}
      </section>),
        signals: bare ? null : (<section className="signal-board" aria-label="Señales de comportamiento">
          <h2 className="signal-board-title">Señales</h2>
          <ul className="signal-list">
            {signals.map((signal) => (
              <li key={signal.id} className="signal-row">
                <div className="signal-main">
                  <span className={`traffic-chip ${signalTone(signal.level)}`}>{["warn","caution"].includes(signal.level)?<span className="pano-status-icon" aria-hidden="true"/>:null}{signal.label}</span>
                  <span className="signal-status">{signal.status}</span>
                </div>
                <a className="signal-link" href={signal.href}>
                  {SIGNAL_HREF_LABEL[signal.id] || "Abrir"}
                </a>
              </li>
            ))}
          </ul>
        </section>),
        actions: (<section className="next-actions" aria-label="Próximas acciones">
        <h2 className="next-actions-title">Próximas acciones</h2>
        <ul className="next-actions-list">
          {nextActions.map((action) => (
            <li key={action.id} className="next-action-row">
              <span className="next-action-text">{action.text}</span>
              <a className="next-action-link" href={action.href}>{action.label}</a>
            </li>
          ))}
        </ul>
      </section>),
      }} />
      <Review state={state} />
    </main>
  );
}

