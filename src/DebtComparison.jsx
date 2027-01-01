import { useMemo } from "react";
import { money } from "./format";
import { compareDebts } from "./debtScenarios";

export default function DebtComparison({ state, payment, margin, incomplete }) {
  const comparison = useMemo(()=>compareDebts(state.debts.rows,state.today,payment),[state,payment]);
  const {options,missing,limit,budget,count} = comparison;
  if (comparison.empty) return <section className="pay-box"><a href="#/deudas">Registrar pasivos para comparar estrategias</a></section>;
  return <section className="pay-box">
    <h2>Impacto del pago extra</h2>
    {missing && <p>Completa saldo, APR y mínimo en <a href="#/deudas">Pasivos</a> para comparar sin omisiones. Revisa {missing.join(", ")}.</p>}
    {limit!=null && <p role="alert">El pago supera la deuda total de {money(limit)}. Reduce el pago extra.</p>}
    {options && <>
      <p>{count} deudas · {money(payment)} una sola vez hoy · {money(budget)} al mes desde el mes siguiente.</p>
      {margin<0 && <p className="pay-alert">Con este escenario faltarían {money(-margin)} para mantener tu reserva durante los próximos 30 días.</p>}
      {incomplete && <p>Hay gastos sin verificar. El ahorro calculado no garantiza que el pago sea viable.</p>}
      {state.debts.rows.some(row=>row.balanceProvisional===true) && <p className="hint warn-text">Proyección provisional: hay saldos de deuda por confirmar.</p>}
      <div className="debt-options">
        {options.map(option=><article key={option.strategy}>
          <h3>{option.strategy}</h3>
          <b>{option.months==null ? "Más de 30 años" : option.freeLabel}</b>
          <p>{option.interest==null ? "Interés total indeterminado" : money(option.interest)+" en intereses"}</p>
          {payment>0 && <p>{option.savings==null ? "Sin comparación completa a 360 meses" :
            money(option.savings)+" de ahorro · "+option.sooner+" meses antes"}</p>}
          {payment===0 ? <small>Prioridad inicial · {option.target}</small> :
            <details><summary>Reparto de hoy</summary>{option.allocations.map((a,i)=><div className="pay-line" key={i}>{a.name} <b>{money(a.amount)}</b></div>)}</details>}
        </article>)}
      </div>
      <p>Avalancha prioriza el APR más alto. Nieve empieza por el saldo menor. Híbrida liquida primero la más pequeña y luego sigue el APR.</p>
      <p>Se compara cada estrategia con la misma sin el pago de hoy. Se mantienen los mínimos liberados en el presupuesto. Interés mensual con APR fijo, sin cargos ni compras nuevas.</p>
      <a href="#/simulador">Ver simulador mensual independiente</a>
    </>}
  </section>;
}
