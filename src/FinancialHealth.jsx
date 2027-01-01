import { useMemo } from "react";
import { EMERGENCY_FUND_HREF } from "./emergencyFundRoute.js";
import { fecha, money, pct } from "./format";
import { auditPanel, emergencyPlan, reserveProtection } from "./financialHealth";

function coverage(days) {
  if (days==null) return "Sin registrar";
  if (days>=365) return "365 días o más";
  return Math.floor(days/7)+" sem · "+(days%7)+" días";
}

export function Audit({state}) {
  const entries = useMemo(()=>auditPanel(state),[state]);
  return <section className="pay-box">
    <h2>Auditoría financiera</h2>
    <p>Todos los movimientos y presupuesto del mes seleccionado. Las alertas no cambian tus datos.</p>
    {!entries.length && <p>Sin alertas en las comprobaciones disponibles.</p>}
    {entries.map(row=><div className="audit-item" key={row.label}>
      <a href={row.href}>{row.label} ({row.count})</a>
      <small>{row.detail}</small>
    </div>)}
  </section>;
}

/** Context next to the existing floor field in both Cheque layouts. */
export function ReserveProtectionHint({state,floor,className}) {
  const reserve=reserveProtection(state,floor);
  if(!reserve?.review)return null;
  return <small className={className} data-reserve-floor-hint>Fondo registrado: {money(reserve.fund,{digits:2})}. Si está dentro del efectivo, ajusta el saldo protegido sin duplicarlo.</small>;
}

export function Emergency({state,input,plan,weeks,setWeeks}) {
  const data = emergencyPlan(state,input,plan,weeks);
  if (!data) return null;
  return <section className="pay-box">
    <h2>Si dejaras de cobrar hoy</h2>
    {plan.warnings.length>0 && <p className="pay-alert">Hay compromisos sin cuantificar. La cobertura puede estar sobreestimada.</p>}
    {data.noCosts ? <p>Faltan gastos para estimar la cobertura.</p> : <>
      <div className="pay-line"><span>Banco y efectivo tras el pago extra</span><b>{coverage(data.cashDays)}</b></div>
      {data.gap && <p>Primer día sin dinero suficiente <strong>{fecha(data.gap)}</strong>.</p>}
      <div className="pay-line"><span>Solo el fondo de emergencia</span><b>{coverage(data.fundDays)}</b></div>
      <p>El fondo registrado se evalúa aparte: podría estar dentro del saldo bancario. No se bloquea dinero.</p>
      <h3>Meta del fondo</h3>
      <div className="pay-terms">{[4,8,13,26].map(n=><button type="button" key={n} aria-pressed={n===weeks} onClick={()=>setWeeks(n)}>{n} semanas</button>)}</div>
      <div className="pay-line"><span>Gastos previstos en {weeks} semanas</span><b>{money(data.target)}</b></div>
      {data.reserve==null ? <a href={EMERGENCY_FUND_HREF}>Registrar fondo</a> : <>
        <div className="pay-line"><a href="#/detalle">Fondo registrado</a><b>{money(data.reserve)}</b></div>
        {data.progress!=null && <progress aria-label="Fondo frente a la meta" value={data.progress} max="1"/>}
        <div className="pay-line"><span>{data.missing ? "Falta para la meta":"Meta cubierta"}</span><b>{money(data.missing)}</b></div>
      </>}
    </>}
    <div className="pay-line"><span>Mínimos sobre el ingreso habitual</span><b>{data.debtRatio==null?"Sin estimación":pct(data.debtRatio,1)}</b></div>
    {!data.noCosts && <div className="pay-line"><span>Margen con 52 cheques habituales</span><b className={data.annualMargin<0?"pay-red":""}>{money(data.annualMargin)}</b></div>}
    <p>Los indicadores usan 52 cheques netos sin horas extra. El margen descuenta 365 días de gastos, sin saldo inicial ni pago extraordinario. La cobertura reserva cada semana de gastos por adelantado.</p>
  </section>;
}
