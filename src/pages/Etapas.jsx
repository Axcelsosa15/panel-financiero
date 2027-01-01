import { CardDetailRows, moneyRecorded } from "../simple/CardDetails.jsx";
import { ExpandableCard } from "../simple/PressableCard.jsx";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { money } from "../format";
import { liquidCashToday } from "../paycheck.js";
import { financialStages } from "../etapas.js";
import { EMERGENCY_FUND_HREF } from "../emergencyFundRoute.js";
import "./etapas.css";

const statusLabel = { complete: "Cumplida", current: "En curso", locked: "Más adelante" };
const criterionLabel = { ok: "Cumple", pending: "Pendiente", unknown: "Sin datos" };
const displayMoney = (n) => n == null ? "—" : money(n);
const shortDate = (s) => s.slice(5).split("-").reverse().join("/");

export default function Etapas({ state }) {
  const cashRaw = liquidCashToday(state);
  const cash = cashRaw === "" ? null : Number(cashRaw);
  const plan = financialStages(state, Number.isFinite(cash) ? cash : null);
  const current = plan.current;
  const firstLocked = plan.stages.findIndex((stage) => stage.status === "locked");
  const missing = current ? current.criteria.filter((c) => c.result !== "ok") : [];
  const closed = plan.weeks.filter((w) => w.count);
  const fourWeeks = closed.reduce((sum, w) => sum + (Number(w.flow) || 0), 0);
  return (
    <main className="tower etapas-tower">
      <header className="tower-head">
        <div><p className="tower-eyebrow">Metas</p><h1>Plan financiero</h1></div>
        <p className="sub tower-brief">Revisión semanal · viernes a jueves</p>
      </header>
      <WorkflowBar />
      <PanelWorkspace page="etapas" title="Distribución de paneles">
        <WorkspacePanel id="current" label="Etapa actual" minSpan={5}>
      <section className="etapas-focus" aria-label="Etapa actual">
        <div>
          <p className="ops-label">Etapa actual</p>
          <h2>{current?.name || "Crecimiento continuo"}</h2>
          <p>{current?.action || "Mantén los criterios y revisa tus objetivos periódicamente."}</p>
          {missing.length > 0 && (
            <ul className="etapas-missing" aria-label="Lo que falta en esta etapa">
              {missing.map((c) => (
                <li key={c.label}>
                  <span className={"etapas-tag etapas-tag-" + c.result}>{criterionLabel[c.result]}</span>{" "}
                  <a href={c.href}>{c.label}</a>
                </li>
              ))}
            </ul>
          )}
          <a className="button" href={current?.href || "#/equity"}>{current ? "Abrir próxima acción" : "Revisar capital"}</a>
        </div>
        <div className="etapas-progress">
          <strong>{plan.complete} / {plan.stages.length}</strong>
          <progress max={plan.stages.length} value={plan.complete} aria-label="Etapas cumplidas" />
          <span>Etapas cumplidas</span>
        </div>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="metrics" label="Indicadores del plan" minSpan={4}>
      <section className="ops-strip ops-strip-compact" aria-label="Indicadores del plan">
        <ExpandableCard as="article" className="ops-cell" label="pasivos" summary={<><div className="ops-label">Pasivos</div><div className="ops-value">{displayMoney(plan.total)}</div><a href="#/deudas">Actualizar saldos</a></>} details={<CardDetailRows rows={state.debts.rows.map(row=>[row.name,moneyRecorded(row.currentBalance)])} href="#/deudas"/>}/>
        <ExpandableCard as="article" className="ops-cell" label="fondo de emergencia" summary={<><div className="ops-label">Fondo de emergencia</div><div className="ops-value">{displayMoney(plan.reserve)}</div><a href={EMERGENCY_FUND_HREF}>Actualizar fondo</a></>} details={<CardDetailRows rows={plan.reserve==null?[]:[["Fondo registrado",moneyRecorded(plan.reserve)]]} href={EMERGENCY_FUND_HREF} link="Editar fondo →"/>}/>
        <ExpandableCard as="article" className="ops-cell" label="cobertura" summary={<><div className="ops-label">Cobertura</div><div className="ops-value">{plan.reserveWeeks == null ? "—" : `${plan.reserveWeeks.toFixed(1)} sem`}</div><div className="ops-meta">{plan.reserveWeeks == null ? "Anota gastos y el fondo para calcularla" : "Semanas de gasto registrado"}</div></>} details={<CardDetailRows rows={plan.weeks.map(row=>[`${shortDate(row.start)} – ${shortDate(row.end)}`,row.unverified?"Importes por revisar":row.count?moneyRecorded(row.out):"Sin movimientos"])} note={plan.reserveWeeks==null?"Faltan datos para confirmar la cobertura.":"Cobertura estimada con gastos registrados."}/>}/>
        <ExpandableCard as="article" className="ops-cell" label="semanas sin déficit" summary={<><div className="ops-label">Semanas sin déficit</div><div className="ops-value">{plan.positive} de 4</div><div className="ops-meta">{plan.recorded} de 4 con ingreso anotado{plan.unverified > 0 ? " · Importes por revisar" : ""}</div></>} details={<CardDetailRows rows={plan.weeks.map(row=>[`${shortDate(row.start)} – ${shortDate(row.end)}`,row.unverified?"Importes por revisar":!row.hasIncome?"Sin ingreso registrado":moneyRecorded(row.flow)])} note="Semanas cerradas con ingresos anotados; el flujo parcial no confirma una semana sin déficit."/>}/>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="weeks" label="Últimas 4 semanas" minSpan={5}>
      <section aria-labelledby="etapas-week-heading" className="panel etapas-week">
        <h2 id="etapas-week-heading">Últimas 4 semanas cerradas</h2>
        <div className="etapas-weeks">
          {plan.weeks.map(w => (
            <article key={w.start} className="etapas-week-card">
              <div className="ops-label">{shortDate(w.start)} – {shortDate(w.end)}</div>
              <strong className={!w.hasIncome || w.unverified ? "" : w.flow < 0 ? "warn-text" : "ok-text"}>{w.count ? money(w.flow) : "—"}</strong>
              <span>{w.hasIncome ? "Ingreso " + money(w.income) + (w.cheque ? " · mitad del cheque quincenal" : "") : "Sin ingreso registrado"}</span>
              <span>{w.count ? "Salidas " + money(w.out) : w.unverified ? "Sin importes confirmados" : "Sin movimientos"}</span>
              {w.unverified > 0 && <span className="warn-text">Flujo parcial · {w.unverified === 1 ? "1 importe por revisar" : `${w.unverified} importes por revisar`}</span>}
            </article>
          ))}
        </div>
        {closed.length > 0 && (
          <p className={"etapas-week-total " + (plan.unverified || fourWeeks < 0 ? "warn-text" : "ok-text")}>
            {plan.unverified ? "Flujo registrado parcial" : closed.length === 1 ? "En la semana con movimientos" : `En ${closed.length} semanas con movimientos`}: {money(fourWeeks)}{!plan.unverified && closed.length > 1 ? ` · ${money(fourWeeks / closed.length)} por semana` : ""}
          </p>
        )}
        <p className="hint">Flujo = ingresos − gastos − pagos de deuda − ahorro. No incluye transferencias ni fechas futuras.</p>
      </section>
        </WorkspacePanel>
        <WorkspacePanel id="stages" label="Etapas del plan" minSpan={6}>
      <section aria-label="Etapas del plan" className="etapas-list">
        {plan.stages.map((stage, i) => (
          <article key={stage.name} className={"etapas-stage panel etapas-" + stage.status}>
            <div className="etapas-stage-head">
              <div className="etapas-stage-index" aria-hidden="true">{String(i + 1).padStart(2, "0")}</div>
              <div><h2>{stage.name}</h2><p>{stage.description}</p></div>
              <span className={"traffic-chip " + (stage.status === "complete" ? "traffic-ok" : stage.status === "current" ? "traffic-warning" : "")}>{i === firstLocked ? "Siguiente" : statusLabel[stage.status]}</span>
            </div>
            <div className="etapas-stage-meter"><progress max={stage.criteria.length} value={stage.done} aria-label={"Criterios de " + stage.name} /><span>{stage.done}/{stage.criteria.length}</span></div>
            <ul className="etapas-criteria">
              {stage.criteria.map(c => (
                <li key={c.label}>
                  <span className={"etapas-tag etapas-tag-" + c.result}>{criterionLabel[c.result]}</span>
                  <div><strong>{c.label}</strong><div className="ops-meta">{c.detail}</div></div>
                  <a href={c.href} aria-label={"Revisar: " + c.label}>Revisar</a>
                </li>
              ))}
            </ul>
            {stage.status === "current" && <p className="etapas-stage-action">{stage.action} <a href={stage.href}>Abrir</a></p>}
          </article>
        ))}
      </section>
      <p className="hint">Progreso orientativo según registros del panel. Revisa que todos los ingresos, gastos, pasivos y saldos estén conciliados. Las etapas se recalculan y pueden retroceder; no se ejecutan pagos. Las metas de 1 y 13 semanas son criterios iniciales del plan.</p>
        </WorkspacePanel>
      </PanelWorkspace>
    </main>
  );
}
