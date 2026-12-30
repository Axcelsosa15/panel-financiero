import { ExpandableCard } from "../simple/PressableCard.jsx";
import { CardDetailRows,CanonicalCardDetail,moneyRecorded } from "../simple/CardDetails.jsx";
import { trazaPatrimonio,trazaDeudas,trazaLiquido } from "../trazaCuentas.js";
import { useState } from "react";
import { money, fechaCorta } from "../format";
import { LineChart } from "../ui";
import { patrimonialSummary, patrimonialHistory } from "./patrimonialSummary.js";
import { balanceHoy } from "../cuentasStats.js";
const kinds={efectivo:"Efectivo",banco:"Banco",ahorro:"Ahorro",tarjeta:"Tarjeta",otro:"Otro"};
function amount(value){return value==null?"—":money(value)}
export default function PatrimonialOverview({state}){
 const [period,setPeriod]=useState("3");
 const {accounts,debts,cashRows,missing,unassigned,warnings,saldoCalidad,saldoProvisional,net,assets,debt,liquid,liquidExpected,parts}=patrimonialSummary(state);
 const posParts=parts.filter(p=>Number(p[1])>0),denom=posParts.reduce((n,p)=>n+Number(p[1]),0);
 const next=(state.upcoming?.dueRows||state.upcoming?.rows||[]).filter(r=>r.remaining>0).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
 const {visible,only}=patrimonialHistory(state,period),d=state.dashboard||{};
 const allMetrics=[
  ["Patrimonio neto",net,warnings.length?"Provisional · revisar datos":"Activos menos pasivos"],
  ["Activos registrados",assets,saldoProvisional?"Provisional · revisa los saldos":"Cuentas sin tarjeta + inversiones + ahorros"],
  ["Deuda registrada",debt,missing?missing+" deudas incompletas":debts.length?debts.length+" acreedores":"Sin acreedores anotados"],
  ["Saldo sin tarjetas",liquid,[saldoProvisional?"Saldo registrado provisional":null,unassigned?unassigned+" sin cuenta":"No equivale a dinero libre",liquidExpected!=null?"Previsto "+money(liquidExpected)+" con lo futuro":null].filter(Boolean).join(" · ")],
  ["Por pagar · 15 días",state.upcoming?.sum15,(state.upcoming?.count15||0)+" pagos en ventana"],
 ];
 return <section className="pat-overview" aria-label="Vista patrimonial">
  <div className="pat-summary">{allMetrics.map(([name,value,meta],i)=><ExpandableCard as="div" key={name} className="pat-metric" label={name} summary={<><span>{name}</span><strong className={i===0&&value!=null&&value<0?"pat-negative":""}>{amount(value)}</strong><small>{meta}</small></>} details={i===0?<CanonicalCardDetail trace={()=>trazaPatrimonio(state,net)} href="#/balance"/>:i===1?<CardDetailRows rows={parts.map(([label,value])=>[label,moneyRecorded(value)])} note={saldoProvisional?"Activos registrados provisionales.":null} href="#/balance"/>:i===2?<CanonicalCardDetail trace={()=>trazaDeudas(state,debt)} href="#/deudas"/>:i===3?<CanonicalCardDetail trace={()=>trazaLiquido(state,liquid)} href="#/cuentas"/>:<CardDetailRows rows={(state.upcoming?.horizonRows||state.upcoming?.rows||[]).filter(row=>row.days<=15&&row.remaining>0).map(row=>[`${row.name} · ${fechaCorta(row.date)}`,moneyRecorded(row.remaining)])} note="Vencimientos registrados en la ventana de 15 días." href="#/proximos"/>}/>)}</div>
  {warnings.length>0?<div className="pat-data-warning" role="status">Resumen provisional: {warnings.map(([n,label,path],index)=><span key={label}>{index>0?" · ":""}<a href={"#"+path}>{n} {label}</a></span>)}. {warnings.some(([,label])=>label.startsWith("tarjetas"))?"Las tarjetas se excluyen del líquido; registra sus deudas sin duplicarlas.":""}</div>:null}
  <div className="pat-chart-row">
   <div className="pat-chart">
    <header className="pat-section-title"><div><h2>Flujo neto registrado</h2><small>Histórico contable, no cotizaciones ni evolución de patrimonio</small></div><div className="pat-range" role="group" aria-label="Meses registrados a mostrar">{[["3","3 meses"],["6","6 meses"],["12","12 meses"]].map(([v,t])=><button key={v} type="button" aria-pressed={period===v} onClick={()=>setPeriod(v)}>{t}</button>)}</div></header>
    {visible.length>1?<LineChart series={[{name:"Flujo",color:"var(--pat-theme-positive,#5c9270)",values:visible.map(r=>Number(r.flow))}]} labels={visible.map(r=>String(r.label||"").slice(0,3)+(r.month?.year?" "+String(r.month.year).slice(-2):""))} label="Flujo por meses con registros" compact showPoints/>:
    <div className="pat-one-month"><div><span>Ingresos · {only?.label||"Sin registros"}</span><b>{money(only?.ingreso)}</b></div><div className="pat-month-bar"><i style={{width:Math.min(100,Math.abs(Number(only?.flow||0))/(Math.abs(Number(only?.ingreso||0))||1)*100)+"%"}}/></div><div><span>Flujo neto · {only?.label||"Sin registros"}</span><b className={Number(only?.flow)<0?"pat-negative":""}>{money(only?.flow)}</b></div><small>{visible.length?"Solo un mes con registros; no se inventa una serie histórica.":"Sin historial suficiente; registra movimientos para comparar."}</small></div>}
    {visible.length>1?<details className="pat-chart-data"><summary>Ver cifras por mes</summary><div className="pat-table-wrap" role="region" tabIndex={0} aria-label="Cifras por mes · tabla desplazable"><table className="pat-table"><thead><tr><th>Mes</th><th>Ingresos</th><th>Flujo neto</th></tr></thead><tbody>{visible.map((r,i)=><tr key={r.monthId??r.label??i}><td>{r.label}</td><td className="num">{money(r.ingreso)}</td><td className={Number(r.flow)<0?"num pat-negative":"num"}>{money(r.flow)}</td></tr>)}</tbody></table></div></details>:null}
   </div>
   <div className="pat-composition"><header className="pat-section-title"><h2>Composición de activos</h2></header>{denom>0?<div className="pat-composition-bar" aria-label="Composición de valores positivos">{posParts.map(([n,v,c])=><span key={n} style={{width:Number(v)/denom*100+"%",background:c}} title={n}/>)}</div>:<p className="hint">Sin activos positivos registrados.</p>}{parts.map(([n,v,c])=><div className="pat-line" key={n}><span><i style={{background:c}}/>{n}</span><b>{amount(v)}</b></div>)}<a className="pat-link" href="#/balance">Ver balance completo ↗</a></div>
  </div>
  <header className="pat-section-title"><h2>Cuentas financieras <small>{accounts.length} registradas</small></h2><a className="pat-link" href="#/cuentas">Gestionar cuentas ↗</a></header>
  {accounts.length?<div className="pat-table-wrap pat-table-labels" role="region" tabIndex={0} aria-label="Cuentas financieras · tabla desplazable"><table className="pat-table"><thead><tr><th>Cuenta</th><th>Tipo</th><th>Saldo inicial</th><th>Saldo hoy</th><th>Clasificación</th></tr></thead><tbody>{accounts.map(a=><tr key={a.id}><td><a href={"#/cuentas#cuenta-"+a.id}>{a.name}</a></td><td>{kinds[a.kind]||a.kind}</td><td className="num">{money(a.openingBalance)}</td><td className="num">{money(balanceHoy(a))}{saldoCalidad.get(a.id)?.length?<small className="hint" data-saldo-provisional=""> · Saldo registrado provisional · {saldoCalidad.get(a.id).join(" · ")}</small>:null}{balanceHoy(a)!==a.balance?<small className="hint"> · Previsto {money(a.balance)}</small>:null}</td><td>{a.kind==="tarjeta"?"Crédito · excluido del saldo":"Sin tarjeta"}</td></tr>)}<tr className="pat-total"><td colSpan={3}>Total sin tarjetas hoy</td><td className="num">{amount(liquid)}{saldoProvisional?<small className="hint"> · registrado provisional</small>:null}</td><td>{cashRows.length} cuentas no tarjeta</td></tr></tbody></table></div>:<p className="hint">Todavía no hay cuentas. <a href="#/cuentas#nueva-cuenta">Agrega una cuenta.</a></p>}
  <div className="pat-lower">
   <div><header className="pat-section-title"><h2>Próximas obligaciones</h2><a className="pat-link" href="#/proximos">Ver todas ↗</a></header>
   {next.length?<div className="pat-table-wrap pat-table-labels" role="region" tabIndex={0} aria-label="Próximas obligaciones · tabla desplazable"><table className="pat-table"><thead><tr><th>Obligación</th><th>Fecha</th><th>Pendiente</th><th>Estado</th></tr></thead><tbody>{next.slice(0,5).map(r=><tr key={r.key||r.id+":"+r.date+":"+r.index}><td>{r.name}</td><td>{fechaCorta(r.date)}</td><td className="num">{money(r.remaining)}</td><td><span className={r.contractualLate?"pat-badge pat-overdue":"pat-badge"}>{r.contractualLate?"Vencido contractual":r.status||"Pendiente"}</span></td></tr>)}</tbody></table></div>:<p className="hint">Sin pagos pendientes en la ventana configurada.</p>}</div>
   <div className="pat-week"><header className="pat-section-title"><h2>Decisión semanal</h2><a className="pat-link" href="#/cheque">Distribuir cheque ↗</a></header><div className="pat-line"><span>Vencimientos · 7 días</span><b>{money(state.upcoming?.sum7)}</b></div><div className="pat-line"><span>Flujo del mes</span><b>{money(d.flow)}</b></div><div className="pat-line"><span>Movimientos sin cuenta</span><b>{unassigned}</b></div><small>Abre Cheque para calcular margen hasta cobrar con gastos esenciales, reserva y fecha real.</small></div>
  </div>
 </section>
}
