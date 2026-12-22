import {validDate} from "./financialMap.js";
import {editablePlan,installmentKey} from "../server/installmentChanges.js";
import {splitRemaining,installmentHeads,conflictingInstallmentHeads} from "../server/installments.js";
import {asDate,weekOf} from "../server/finance.js";
function fail(message){throw new Error(message);}
export function calendarDueContext(state,event){
 if(event?.kind!=="due")return null;
 const row=state.upcoming?.rows?.find(r=>"due:"+r.key===event.id);
 if(!row||!(row.remaining>0))return null;
 const item=(row.source==="deuda"?state.debts?.rows:state.budget?.fijo?.lines)?.find(t=>t.id===row.id);
 const plan=editablePlan(item,row);
 if(!plan||conflictingInstallmentHeads(installmentHeads(state.settings?.installmentHistory,row.source,row.id,row.cycle)))return null;
 return {row,item,plan,expected:installmentKey(row)};
}
export function calendarMoveRequest(state,event,target,expectedDue){
 if(!validDate(target))fail("Elige una fecha válida.");
 if(event?.kind==="planned"){
  const latest=state.plans?.pending?.find(p=>p.id===event.entityId);
  // A confirmed or remotely modified plan is no longer the event being moved.
  if(!latest||latest.paid||latest.paidTxnId!=null||(latest.dueDate??null)!==(event.date??null)||(latest.amount??null)!==(event.amount??null))fail("El previsto cambió. Actualiza el calendario antes de moverlo.");
  return {kind:"planned",id:event.entityId,body:{dueDate:target,expectedDueDate:event.date??null,expectedAmount:event.amount??null}};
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
