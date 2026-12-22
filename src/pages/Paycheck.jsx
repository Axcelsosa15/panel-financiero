import {WorkflowBar,useMaster} from "../master/Master.jsx";
import {Weekly,Purchase} from "../Weekly";
import PanelWorkspace, { WorkspacePanel } from "../PanelWorkspace";
import { Audit, Emergency } from "../FinancialHealth";
import DebtComparison from "../DebtComparison";
import { useEffect, useMemo, useRef, useState } from "react";
import { fechaCorta, fecha, money } from "../format";
import { paycheckDefaults, planPaycheck } from "../paycheck";
import { savedScenario, useSharedScenario } from "../paycheckScenario";
import "../paycheck.css";

const fields = [
  ["cash","Banco y efectivo hoy"],["payday","Próximo cobro"],
  ["net","Cheque neto habitual"],["hours","Horas extra del próximo cheque"],
  ["hourlyNet","Neto por hora extra"],["essentials","Gastos hasta cobrar"],
  ["weekly","Gastos por semana después"],["floor","Saldo mínimo protegido"],
  ["extra","Pago extra hoy"]
];
const usd = value => money(value,{digits:2});

/** Fingerprint of store data that should refresh suggested cash/payday. */
function stateSyncKey(state) {
  return [
    state.today,
    (state.accounts.rows || []).map((a) => `${a.id}:${a.balance}`).join(","),
    (state.debts.rows || []).map((d) => `${d.id}:${d.currentBalance}:${d.nextDue}:${d.minPayment}`).join(","),
    (state.budget?.fijo?.lines || []).map((l) => `${l.id}:${l.monthlyAmount}:${l.nextDue}:${l.dueDay}`).join(","),
    (state.ledger || []).map((m) => `${m.month?.id}:${(m.transactions || []).length}`).join(","),
  ].join("|");
}

export default function Paycheck({state, save}) {
  const {powerhouse}=useMaster();
  const [input,setInput] = useState(()=>({...paycheckDefaults(state), ...savedScenario(state)}));
  // Mismo escenario que el diseño nuevo: se guarda con el hogar.
  useSharedScenario(state, save, input, setInput);
  const [weeks,setWeeks] = useState(4);
  const [days,setDays] = useState(30);
  const syncKey = useMemo(() => stateSyncKey(state), [state]);
  const prevSync = useRef(syncKey);
  const suggestedPayday = useRef(input.payday);
  useEffect(() => {
    if (prevSync.current === syncKey) return;
    prevSync.current = syncKey;
    const next = paycheckDefaults(state);
    // Refresh suggested cash; only roll payday if the user still has the last suggestion.
    setInput((prev) => {
      if (prev.payday === suggestedPayday.current) {
        suggestedPayday.current = next.payday;
        return { ...prev, cash: next.cash, payday: next.payday };
      }
      return { ...prev, cash: next.cash };
    });
  }, [syncKey, state]);
  const plan = useMemo(()=>planPaycheck(state,input),[state,input]);
  const horizon = plan.horizons?.find(h=>h.days===days);
  const shortage = plan.shortfall > 0;
  const withoutAccount = state.accounts?.withoutAccount || 0;
  const incomplete = (plan.warnings?.length || 0) > 0 || withoutAccount > 0;
  const rows = plan.timeline?.filter(row=>Date.parse(row.date)-Date.parse(state.today)<days*86400000);
  return <main className="tower paycheck">
    <header className="tower-head">
      <div><p className="tower-eyebrow">Flujo · {fecha(state.today)}</p><h1>Cheque</h1></div>
      <button className="button ghost" onClick={()=>{
        const next = paycheckDefaults(state);
        suggestedPayday.current = next.payday;
        setInput(next);
        setWeeks(4);
        setDays(30);
      }}>Restablecer escenario</button>
    </header>
      <WorkflowBar />
    {!powerhouse && !plan.error && <Weekly plan={plan} input={input}/>}
    {!powerhouse && !plan.error && <Purchase plan={plan} input={input} today={state.today}/>}
    <PanelWorkspace page="cheque" defaultOrder={powerhouse?["available","plan","decision-tools"]:undefined}>
      <WorkspacePanel id="plan" label="Plan semanal" span={5} minSpan={4}>
      <section className="pay-box">
        <h2>Plan semanal</h2>
        <p>Confirma el saldo real de hoy. Se excluyen tarjetas y otras cuentas. Si ya cobraste, incluye el depósito en el saldo.</p>
        {fields.map(([key,title])=><label key={key}>{title}
          <input type={key==="payday"?"date":"number"} step={key==="payday"?1:"0.01"} placeholder="0.00" value={input[key]}
            onChange={e=>setInput({...input,[key]:e.target.value})}/>
        </label>)}
        <p>Las horas extra solo se suman al próximo depósito. Usa la tarifa neta después de descuentos.</p>
        <p>Incluye comida, transporte y otros gastos aún sin registrar. No repitas los pagos, atrasos o mínimos ya reservados por el sistema.</p>
        <p>El cheque, el neto por hora, los gastos y el saldo mínimo se guardan y se comparten con el diseño nuevo y tus otros aparatos.</p>
        <a href="#/cuentas">Revisar cuentas</a> · <a href="#/presupuesto">Presupuesto</a>
      </section>
      </WorkspacePanel>
      <WorkspacePanel id="available" label="Disponible hasta el cobro" span={7} minSpan={4}>
        {plan.warnings.length>0 && <div className="pay-alert" role="alert">
          <strong>Estimación incompleta</strong>
          <p>Revisa los importes o fechas excluidos antes de gastar.</p>
          {plan.warnings.join(" · ")} <a href="#/deudas">Ver Pasivos</a>
        </div>}
        {withoutAccount > 0 && <p className="pay-alert" role="alert">{withoutAccount === 1 ? "1 movimiento sin cuenta. No se considera pago" : `${withoutAccount} movimientos sin cuenta. No se consideran pagos`} para el disponible hasta que indiques la cuenta líquida. <a href="#/detalle#sin-cuenta">Asignar cuenta</a></p>}
        {plan.error ? <section className="pay-box"><h2>Disponible hasta el cobro</h2><p role="status">{plan.error}</p></section> : (
          <section className="pay-box" aria-live="polite">
            <div className="tower-eyebrow">{shortage?"Falta para cubrir el plan":incomplete?"Margen provisional":"Disponible estimado"} · hasta el {fechaCorta(input.payday)}</div>
            <strong className={shortage?"pay-hero pay-red":"pay-hero"}>{usd(shortage?plan.shortfall:plan.available)}</strong>
            <div className="pay-line"><span>Banco y efectivo</span><b>{usd(input.cash)}</b></div>
            <div className="pay-line"><span>Pagos y vencimientos hasta cobrar</span><b>− {usd(plan.due)}</b></div>
            <div className="pay-line"><span>Gastos y pago extra</span><b>− {usd(Number(input.essentials)+Number(input.extra))}</b></div>
            <div className="pay-line"><span>Saldo protegido</span><b>− {usd(input.floor)}</b></div>
            <div className="pay-line"><span>Próximo cheque{plan.overtime > 0 ? ` · incluye ${usd(plan.overtime)} de horas extra` : ""}</span><b>{usd(plan.nextDeposit)}</b></div>
            <p>Los pagos se reservan antes del depósito, por su fecha prevista o vencimiento si es anterior.</p>
            {plan.margin30<0 && <div className="pay-alert">En 30 días podrías quedar {usd(-plan.margin30)} por debajo del saldo protegido. Primer cruce el {fecha(plan.horizons[1].gap)}.</div>}
          </section>
        )}
      </WorkspacePanel>
      {powerhouse?<WorkspacePanel id="decision-tools" label="Decisiones sobre el próximo cheque" span={12} enabled={!plan.error}><section className="ph-scenario-tools"><h2>Decisiones sobre el próximo cheque</h2><p>Usa estas herramientas después de revisar tu margen.</p><div className="ph-scenario-tools-grid"><Weekly plan={plan} input={input}/><Purchase plan={plan} input={input} today={state.today}/></div></section></WorkspacePanel>:null}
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

