import { useMemo, useRef } from "react";
import { ExpandableCard, PressableSurface } from "./PressableCard.jsx";
import { paycheckDefaults, planPaycheck } from "../paycheck.js";
import { paycheckCashConfidence } from "../paycheckConfidence.js";
import { savedScenario } from "../paycheckScenario.js";
import { money, fechaCorta } from "../format.js";
import { hrefOf } from "./routes.js";
import { weekdayLetter, parseIso } from "./simpleModel.js";
import PendingPlansNotice from "../PendingPlansNotice.jsx";
import { isoDate } from "../../server/finance.js";

const usd = value => money(value, { digits: 2 });

/** Lectura del motor de Cheque. El escenario no se modifica desde Hoy. Las
 * fechas y las obligaciones provienen del mismo resultado que la pestaña Cheque. */
export function usePaycheckPeek(state, enabled) {
  return useMemo(() => {
    if (!enabled) return null;
    const input = { ...paycheckDefaults(state), ...savedScenario(state) };
    const complete = ["cash", "net", "essentials", "weekly"].every(key => String(input[key] ?? "").trim() !== "");
    const plan = complete ? planPaycheck(state, input) : null;
    const cashConfidence=paycheckCashConfidence(state);
    return { input, plan, state, today: state.today, cashConfidence, provisional: Boolean(plan?.warnings?.length || state.accounts?.withoutAccount || cashConfidence.provisional || cashConfidence.projectionProvisional) };
  }, [state, enabled]);
}

export default function PaycheckPeek({ data, showBalance, onToggleBalance }) {
  const { input, plan, provisional, state, cashConfidence } = data;
  const setupAction = useRef(null);
  if (!plan || plan.error) {
    return (
      <PressableSurface className="s-card s-v3-paycheck s-v3-paycheck-empty" aria-labelledby="s-v3-paycheck-title" action={() => setupAction.current?.click()}>
        <div><p className="s-eyebrow">Tu ciclo de pago</p><h2 id="s-v3-paycheck-title">Margen hasta el cobro</h2></div>
        <p className="s-muted">Completa saldo, cheque y gastos para calcular tu margen.</p>
        <a ref={setupAction} className="s-link" href={hrefOf("/plan/cheque")}>Abrir Cheque →</a>
      </PressableSurface>
    );
  }
  const shortage = plan.shortfall > 0;
  const label = shortage ? (cashConfidence?.provisional?"Falta provisional para cubrir el plan":"Falta para cubrir el plan") : provisional ? (plan.pendingPlans?.count ? "Margen provisional sin previstos pendientes" : "Margen provisional hasta el cobro") : "Margen estimado hasta el cobro";
  const val = v => showBalance ? usd(v) : "••••";
  return (
    <ExpandableCard className={`s-hero s-v3-paycheck${shortage ? " is-over" : ""}`} aria-labelledby="s-v3-paycheck-title"
      label="margen hasta el cobro"
      summary={<>
      <div className="s-v3-hero-top">
        <div><h2 id="s-v3-paycheck-title">{label}</h2>
          <p className="s-hero-number">{val(shortage ? plan.shortfall : plan.available)}</p>
          <p className="s-hero-foot">Después de separar vencimientos, gastos y saldo protegido. No descuenta pagos posteriores al cobro.</p>
        </div>
        <button type="button" className="s-v3-eye" onClick={onToggleBalance} aria-label={showBalance ? "Ocultar saldo del cheque" : "Mostrar saldo del cheque"} aria-pressed={!showBalance}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.7"/>{!showBalance?<path d="m3 3 18 18"/>:null}</svg>
        </button>
      </div>
      <div className="s-v3-payday"><strong>Próximo cobro sugerido</strong><span>{fechaCorta(input.payday)}</span></div>
      <div className="s-v3-paycheck-metrics">
        <div><span>Vencimientos reservados</span><strong>{val(plan.due)}</strong></div>
        <div><span>Próximo cheque</span><strong>{val(plan.nextDeposit)}</strong></div>
      </div>
      <PendingPlansNotice plan={plan} state={state} payday={input.payday} showBalance={showBalance}/>
      {provisional ? <p className="s-hero-foot">{cashConfidence?.provisional?"Saldo de banco y efectivo registrado provisional. ":""}Hay datos incompletos o sin cuenta: revísalos antes de gastar.</p> : null}
      <a className="s-v3-hero-link" href={hrefOf("/plan/cheque")}>Ver el plan del cheque →</a>
      </>}
      details={<div className="pf-paycheck-card-detail">
        <dl>
          <div><dt>{cashConfidence?.provisional ? "Saldo registrado provisional" : "Banco y efectivo hoy"}</dt><dd>{val(Number(input.cash))}</dd></div>
          <div><dt>Vencimientos hasta cobrar</dt><dd>{val(-plan.due)}</dd></div>
          <div><dt>Gastos por registrar y extra</dt><dd>{val(-(Number(input.essentials) + Number(input.extra)))}</dd></div>
          <div><dt>Saldo mínimo protegido</dt><dd>{val(-Number(input.floor))}</dd></div>
        </dl>
        <p className="s-hero-foot">Este desglose usa el mismo escenario guardado de Cheque. {provisional ? "Hay datos por confirmar." : "Es una proyección, no un movimiento registrado."}</p>
      </div>}
    />
  );
}

/** Desglose factual del mismo plan, distinto del presupuesto mensual.
 * No inventa días de pago, saldos ni depósitos. Solo muestra eventos conocidos. */
export function PaycheckDetails({ data, showBalance }) {
  const { input, plan, provisional, today, cashConfidence } = data;
  if (!plan || plan.error) return null;
  const val = v => showBalance ? usd(v) : "••••";
  const untilPayday = (plan.timeline || []).filter(row => row.date <= input.payday);
  const dueRows = untilPayday.flatMap(row => row.items.map(item => ({ ...item, date: row.date })));
  // Presentación del calendario: los importes salen solo de los eventos devueltos
  // por planPaycheck. Nunca se estiman gastos diarios de forma independiente.
  const start = parseIso(today);
  const calendar = Array.from({length: 8}, (_,i)=> {
    const date = new Date(start.getFullYear(),start.getMonth(),start.getDate()+i);
    const iso = isoDate(date);
    const event = untilPayday.find(row=>row.date===iso);
    return { iso, date, cost: (event?.items || []).reduce((total,item)=>total+item.amount,0), payday: Boolean(event?.payday) };
  }).filter(day=>day.iso<=input.payday);
  const maxCost = Math.max(1,...calendar.map(day=>day.cost));
  const rows = [
    [cashConfidence?.provisional?"Saldo registrado provisional":"Banco y efectivo hoy", Number(input.cash)],
    ["Vencimientos hasta cobrar", -plan.due],
    ["Gastos por registrar y extra", -(Number(input.essentials) + Number(input.extra))],
    ["Saldo mínimo protegido", -Number(input.floor)],
  ];
  return (
    <>
      <section className="s-card s-v3-breakdown" aria-labelledby="s-v3-breakdown-title">
        <header className="s-card-head"><div><p className="s-eyebrow">Esta semana</p><h2 id="s-v3-breakdown-title">Tu cheque, distribuido</h2></div><span className="s-tag">{provisional ? "Provisional" : "Estimado"}</span></header>
        <dl>{rows.map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{val(value)}</dd></div>)}
          <div className="s-v3-breakdown-total"><dt>{plan.shortfall > 0 ? "Falta por cubrir" : provisional ? "Margen provisional" : "Margen hasta el cobro"}</dt><dd>{val(plan.shortfall > 0 ? -plan.shortfall : plan.available)}</dd></div>
        </dl>
        {plan.pendingPlans?.count?<p className="s-hint">El margen anterior no separa de nuevo tus previstos pendientes.</p>:null}
        <p className="s-hint">Escenario guardado, fecha sugerida. Edita fecha, horas extra y pago extra en Cheque.</p>
      </section>
      <section className="s-card s-v3-agenda" aria-labelledby="s-v3-agenda-title">
        <div><p className="s-eyebrow">Agenda de pagos</p><h2 id="s-v3-agenda-title">Antes del próximo cheque</h2></div>
        {dueRows.length ? <ul className="s-list">{dueRows.slice(0,5).map((row,i) => <li key={`${row.date}-${i}`} className="s-v3-agenda-row"><span className="s-v3-calendar" aria-hidden="true">{weekdayLetter(row.date)}</span><div><strong>{row.name}</strong><small>{fechaCorta(row.date)}</small></div><strong>{val(row.amount)}</strong></li>)}</ul> : <p className="s-muted">No hay vencimientos conocidos hasta la fecha sugerida.</p>}
        <a className="s-link" href={hrefOf("/plan/cheque")}>{dueRows.length>5 ? `Ver los ${dueRows.length} vencimientos y el plan →` : "Ver calendario del cheque →"}</a>
      </section>
      <section className="s-card s-v3-cycle" aria-labelledby="s-v3-cycle-title">
        <div><p className="s-eyebrow">Ciclo de pago</p><h2 id="s-v3-cycle-title">Día por día hasta cobrar</h2></div>
        <div className="s-v3-calendar-strip" style={{"--s-v3-days":calendar.length}} role="list" aria-label="Calendario de vencimientos hasta el cobro">
          {calendar.map(day=><div role="listitem" key={day.iso} className={`s-v3-calendar-day${day.iso===today?" is-today":""}`} aria-label={`${fechaCorta(day.iso)}: ${val(day.cost)} reservado${day.payday?", cobro sugerido":""}`}>
            <small>{day.date.toLocaleDateString("es-US",{weekday:"short"}).replace(".","")}</small><strong>{day.date.getDate()}</strong>
            <span className="s-v3-calendar-bar" aria-hidden="true"><i style={{height: Math.max(2,day.cost/maxCost*32)}}/></span>
            <span className="s-v3-calendar-marker" aria-hidden="true">{day.payday?"◆":day.cost?"●":""}</span>
          </div>)}
        </div>
        <p className="s-hint s-v3-calendar-legend"><span>▮ Vencimientos reservados</span><span>◆ Cobro sugerido</span></p>
        <ul className="s-v3-cycle-list">{untilPayday.map(row => <li key={row.date}><div><strong>{fechaCorta(row.date)}</strong><small>{row.payday?"Cobro sugerido":"Vencimiento"}</small></div><div><strong>{row.payday ? val(row.deposit) : val(row.items.reduce((total,item)=>total+item.amount,0))}</strong><small>{row.payday?"Depósito estimado":"Reservado"}</small></div></li>)}</ul>
        <p className="s-hint">Eventos de la proyección real, no movimientos ya registrados.</p>
        <a className="s-link" href={hrefOf("/plan/cheque")}>Ver la proyección completa →</a>
      </section>
    </>
  );
}
