import PaycheckGap from "../PaycheckGap.jsx";
import UnassignedNotice from "../UnassignedNotice.jsx";
import PendingPlansNotice from "../PendingPlansNotice.jsx";
import {WorkflowBar,useMaster} from "../master/Master.jsx";
import {Weekly,Purchase} from "../Weekly";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { Audit, Emergency, ReserveProtectionHint } from "../FinancialHealth";
import DebtComparison from "../DebtComparison";
import { Fragment, useMemo, useState } from "react";
import { fechaCorta, fecha, money } from "../format";
import { paycheckDefaults, planPaycheck } from "../paycheck";
import { paycheckCashConfidence } from "../paycheckConfidence.js";
import { savedScenario, usePaycheckSuggestions, useAccionesEscenario, useSharedScenario } from "../paycheckScenario";
import "../paycheck.css";

const fields = [
  ["cash","Banco y efectivo hoy"],["payday","Próximo cobro"],
  ["net","Cheque neto habitual"],["hours","Horas extra del próximo cheque"],
  ["hourlyNet","Neto por hora extra"],["essentials","Gastos por registrar"],
  ["weekly","Gastos por semana después"],["floor","Saldo mínimo protegido"],
  ["extra","Pago extra hoy"]
];
const usd = value => money(value,{digits:2});

export default function Paycheck({state, save}) {
  const {powerhouse}=useMaster();
  const [input,setInput] = useState(()=>({...paycheckDefaults(state), ...savedScenario(state)}));
  // Mismo escenario que el diseño nuevo: se guarda con el hogar.
  useSharedScenario(state, save, input, setInput);
  const [weeks,setWeeks] = useState(4);
  const [days,setDays] = useState(30);
  const { suggested, manualCash, accountCash } = usePaycheckSuggestions(state, input, setInput);
  const { hayGuardado, actualizar, borrar } = useAccionesEscenario(state, input, setInput, suggested);
  const plan = useMemo(()=>planPaycheck(state,input),[state,input]);
  const horizon = plan.horizons?.find(h=>h.days===days);
  const shortage = plan.shortfall > 0;
  const withoutAccount = state.accounts?.withoutAccount || 0;
  const cashConfidence=useMemo(()=>paycheckCashConfidence(state),[state]);
  const reviewArrears=Boolean(state.debts?.rows?.some(row=>row.overdueProvisional)||state.debts?.previousCycleUnconfirmedCount);
  const reviewMovements=cashConfidence.projectionReasons.some(reason=>!reason.endsWith("en Pasivos"));
  const incomplete = (plan.warnings?.length || 0) > 0 || withoutAccount > 0 || cashConfidence.provisional || cashConfidence.projectionProvisional;
  const rows = plan.timeline?.filter(row=>Date.parse(row.date)-Date.parse(state.today)<days*86400000);
  return <main className="tower paycheck">
    <header className="tower-head">
      <div><p className="tower-eyebrow">Flujo · {fecha(state.today)}</p><h1>Cheque</h1></div>
      <button className="button ghost" onClick={actualizar}>Actualizar saldo y fecha</button>
    </header>
      <WorkflowBar />
    {!powerhouse && !plan.error && <Weekly plan={plan} input={input} provisional={incomplete||manualCash}/>}
    {!powerhouse && !plan.error && <Purchase plan={plan} input={input} today={state.today} provisional={incomplete||manualCash}/>}
    <PanelWorkspace page="cheque" defaultOrder={powerhouse?["available","plan","decision-tools"]:undefined}>
      <WorkspacePanel id="plan" label="Plan semanal" span={5} minSpan={4}>
      <section className="pay-box">
        <h2>Plan semanal</h2>
        <p>Confirma el saldo real de hoy. Se excluyen tarjetas y otras cuentas. Si ya cobraste, incluye el depósito en el saldo. Cambiar el saldo crea una simulación local, no modifica cuentas.</p>
        {fields.map(([key,title])=><Fragment key={key}><label id={key==="floor"?"saldo-protegido":undefined}>{title}
          <input type={key==="payday"?"date":"number"} inputMode={key==="payday"?undefined:"decimal"} step={key==="payday"?1:"0.01"} placeholder="0.00" value={input[key]}
            onChange={e=>setInput({...input,[key]:e.target.value})}/>
        {key==="essentials"?<small className="hint">Hasta cobrar: excluye lo ya registrado o reservado. Ajusta el importe al anotar gastos.</small>:null}</label>{key==="floor"?<ReserveProtectionHint state={state} floor={input.floor} className="hint"/>:null}</Fragment>)}
        <p>Las horas extra solo se suman al próximo depósito. Usa la tarifa neta después de descuentos.</p>
        <p>El cheque, el neto por hora, los gastos y el saldo mínimo se guardan y se comparten con el diseño nuevo y tus otros aparatos.</p>
        {hayGuardado && <p><button type="button" className="button ghost" style={{minHeight:44}} onClick={borrar}>Borrar lo guardado</button></p>}
        <p className="pay-links"><a href="#/cuentas">Revisar cuentas</a> · <a href="#/presupuesto">Presupuesto</a></p>
      </section>
      </WorkspacePanel>
      <WorkspacePanel id="available" label="Disponible hasta el cobro" span={7} minSpan={4}>
        {cashConfidence.provisional?<div className="pay-alert" data-paycheck-cash-provisional role="status"><strong>Saldo de banco y efectivo provisional</strong><p>{cashConfidence.reasons.slice(0,3).join(" · ")}. <a href="#/cuentas">Revisar cuentas antes de gastar →</a></p></div>:null}
        {cashConfidence.projectionProvisional?<div className="pay-alert" data-paycheck-projection-provisional role="status"><strong>Proyección provisional</strong><p>{cashConfidence.projectionReasons.join(" · ")}. {reviewArrears?<a href="#/deudas">Revisar Pasivos →</a>:null}{reviewMovements?<><span>{" "}</span><a href="#/detalle">Revisar movimientos futuros →</a></>:null}</p></div>:null}
        {plan.warnings.length>0 && <div className="pay-alert" role="alert">
          <strong>Estimación incompleta</strong>
          <p>Revisa los importes o fechas excluidos antes de gastar.</p>
          {plan.warnings.join(" · ")} <a href="#/deudas">Ver Pasivos</a>
        </div>}
        <UnassignedNotice state={state} className="pay-alert" href="#/detalle#sin-cuenta"><span>{withoutAccount === 1 ? "1 movimiento sin cuenta. No se considera pago" : `${withoutAccount} movimientos sin cuenta. No se consideran pagos`} para el disponible hasta que indiques la cuenta líquida.</span></UnassignedNotice>
        {plan.error ? <section className="pay-box"><h2>Disponible hasta el cobro</h2><p role="status">{plan.error}</p></section> : (
          <section className={shortage?"pay-box":"pay-box is-holgado"} aria-live="polite">
            <div className="tower-eyebrow">{manualCash?(shortage?"Falta en simulación manual":"Margen de simulación manual"):shortage?(cashConfidence.provisional?"Falta provisional para cubrir el plan":"Falta para cubrir el plan"):incomplete?(plan.pendingPlans?.count?"Margen provisional sin previstos":"Margen provisional"):"Margen estimado"} · hasta el {fechaCorta(input.payday)}</div>
            <strong className={shortage?"pay-hero pay-red":"pay-hero"}>{usd(shortage?plan.shortfall:plan.available)}</strong>
            <p>No descuenta pagos posteriores al cobro.</p>
            {manualCash ? <p className="hint">Solo simulación. {accountCash === "" ? "Tus cuentas están sin saldo confirmado." : `Tus cuentas muestran ${usd(accountCash)}.`} No es dinero confirmado para gastar.</p> : null}
            <div className="pay-line"><span>{manualCash ? "Saldo manual de simulación" : cashConfidence.provisional?"Banco y efectivo registrado · provisional":"Banco y efectivo"}</span><b>{usd(input.cash)}</b></div>
            <div className="pay-line"><span>Pagos y vencimientos hasta cobrar</span><b>− {usd(plan.due)}</b></div>
            <div className="pay-line"><span>Gastos por registrar y extra</span><b>− {usd(Number(input.essentials)+Number(input.extra))}</b></div>
            <div className="pay-line"><span>Saldo protegido</span><b>− {usd(input.floor)}</b></div>
            <div className="pay-line"><span>Próximo cheque{plan.overtime > 0 ? ` · incluye ${usd(plan.overtime)} de horas extra` : ""}</span><b>{usd(plan.nextDeposit)}</b></div>
            <p>Los pagos se reservan antes del depósito, por su fecha prevista o vencimiento si es anterior.</p>
            <PendingPlansNotice plan={plan} state={state} payday={input.payday}/>
            {plan.margin30<0 && <div className="pay-alert">En 30 días podrías quedar {usd(-plan.margin30)} por debajo del saldo protegido. Primer cruce el {fecha(plan.horizons[1].gap)}.</div>}
          </section>
        )}
      </WorkspacePanel>
      {powerhouse?<WorkspacePanel id="decision-tools" label="Decisiones sobre el próximo cheque" span={12} enabled={!plan.error}><section className="ph-scenario-tools"><h2>Decisiones sobre el próximo cheque</h2><p>Usa estas herramientas después de revisar tu margen.</p><div className="ph-scenario-tools-grid"><Weekly plan={plan} input={input} provisional={incomplete||manualCash}/><Purchase plan={plan} input={input} today={state.today} provisional={incomplete||manualCash}/></div></section></WorkspacePanel>:null}
      <WorkspacePanel id="audit" label="Auditoría de datos" span={5} minSpan={4}><Audit state={state} /></WorkspacePanel>
      <WorkspacePanel id="emergency" label="Fondo de emergencia" span={7} minSpan={4} enabled={!plan.error}>
        {!plan.error && <Emergency state={state} input={input} plan={plan} weeks={weeks} setWeeks={setWeeks} />}
      </WorkspacePanel>
      <WorkspacePanel id="comparison" label="Comparador de deudas" minSpan={6} enabled={!plan.error}>
        {!plan.error && <DebtComparison state={state} payment={Number(input.extra)} margin={plan.margin30} incomplete={incomplete} />}
      </WorkspacePanel>
      <WorkspacePanel id="projection" label="Proyección de liquidez" minSpan={6} enabled={!plan.error}>
        {!plan.error && (
          <section className="pay-box">
            <h2>Proyección de liquidez</h2>
            <p>Esta vista conserva los mínimos aunque el extra liquide una deuda. El comparador calcula el efecto por separado.</p>
            <div className="pay-terms">{plan.horizons.map(h=><button key={h.days} aria-pressed={h.days===days} onClick={()=>setDays(h.days)}>
              {h.days} días <b>{usd(h.balance)}</b></button>)}</div>
            <p>Saldo más bajo <strong>{usd(horizon.low)}</strong> · {horizon.gap?"Bajo el mínimo el "+fecha(horizon.gap):"Sin cruces del mínimo"}</p>
            <PaycheckGap gap={horizon.gapDetail} />
            <p>Se repiten el cheque y los gastos semanales, los fijos y los mínimos mensuales. Incluye salidas registradas futuras sin duplicar obligaciones. No se estima la liquidación de deudas. Los periodos incluyen hoy.</p>
            <div className="pay-events" tabIndex={0} aria-label="Calendario de cobros y pagos">
              {rows.map(row=><article key={row.date}>
                <div className="pay-line"><b>{fecha(row.date)}</b><b className={row.balance<Number(input.floor)?"pay-red":""}>{usd(row.balance)}</b></div>
                {row.items.map((item,i)=><div className="pay-line" key={i}><span>{item.name}</span><span>− {usd(item.amount)}</span></div>)}
                {row.payday && <><div className="pay-line"><span>Cheque neto</span><span>+ {usd(row.deposit)}</span></div>
                  <div className="pay-line"><span>Reserva semanal</span><span>− {usd(input.weekly)}</span></div></>}
              </article>)}
              {!rows.length && <p>Sin eventos en este periodo.</p>}
            </div>
          </section>
        )}
      </WorkspacePanel>
    </PanelWorkspace>
  </main>;
}

