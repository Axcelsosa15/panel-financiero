import {validDate} from "./financialMap.js";
import {editablePlan,installmentKey,uniqueObligationById} from "../server/installmentChanges.js";
import {splitRemaining,installmentHeads,conflictingInstallmentHeads} from "../server/installments.js";
import {asDate,weekOf} from "../server/finance.js";
function fail(message){throw new Error(message);}
export function calendarDueContext(state,event){
 if(event?.kind!=="due"||event?.source==="recurring"||event?.readOnly===true)return null;
 const matches=(state.upcoming?.dueRows||state.upcoming?.rows)?.filter(r=>"due:"+r.key===event.id)??[];
 const row=matches.length===1?matches[0]:null;
 if(!row||!["deuda","fijo"].includes(row.source)||!(row.remaining>0))return null;
 const item=uniqueObligationById(row.source==="deuda"?state.debts?.rows:state.budget?.fijo?.lines,row.id);
 const plan=editablePlan(item,row);
 if(!plan||conflictingInstallmentHeads(installmentHeads(state.settings?.installmentHistory,row.source,row.id,row.cycle)))return null;
 return {row,item,plan,expected:installmentKey(row)};
}
export function calendarMoveRequest(state,event,target,expectedDue){
 if(event?.kind==="recurring"||event?.source==="recurring"||event?.readOnly===true)fail("El recurrente por confirmar es de solo lectura.");
 if(!validDate(target))fail("Elige una fecha válida.");
 if(event?.kind==="planned"){
  const latest=uniqueObligationById(state.plans?.rows??state.plans?.pending,event.entityId);
  if(!latest)fail("La identidad del previsto es ambigua o no válida.");
  // A confirmed or remotely modified plan is no longer the event being moved.
  const original=Object.hasOwn(latest,"originalAmount")?latest.originalAmount:latest.amount;
  const eventOriginal=Object.hasOwn(event,"originalAmount")?event.originalAmount:event.amount;
  if(latest.paid||latest.paidTxnId!=null||latest.partialUncertain||(latest.dueDate??null)!==(event.date??null)||(latest.amount??null)!==(event.amount??null)||(original??null)!==(eventOriginal??null))fail("El previsto cambió. Actualiza el calendario antes de moverlo.");
  return {kind:"planned",id:event.entityId,body:{dueDate:target,expectedDueDate:event.date??null,expectedAmount:eventOriginal??null,...(Object.hasOwn(event,"originalAmount")?{expectedProjectedAmount:event.amount??null}:{})}};
 }
 const due=calendarDueContext(state,event);
 if(!due||due.expected!==expectedDue)fail("El calendario o los abonos cambiaron. Revisa la cuota antes de moverla.");
 const {row,item,plan}=due;
 if(target.slice(0,7)!==row.cycle)fail("El saldo solo se puede mover dentro del mismo ciclo. No cambia el vencimiento contractual.");
 if(row.week!=null){const [year,month]=row.cycle.split("-").map(Number);if(weekOf(asDate(target),year,month)!==Number(row.week))fail("Mantén el gasto dentro de su semana de presupuesto.");}
 const parts=[{date:target,amount:row.remaining,note:row.note||""}],total=row.source==="deuda"?item.minPayment:item.monthlyAmount;
 splitRemaining(plan,row.cycle,row.index,row.paid,parts,total,fail);
 return {kind:"due",body:{source:row.source,id:row.id,cycle:row.cycle,index:row.index,expected:due.expected,parts}};
}
