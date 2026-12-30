import { compute, asDate, weekOf } from "./finance.js";
import { normalizeInstallmentHistory, installmentHeads, conflictingInstallmentHeads, partsFor, splitRemaining, validatePlan } from "./installments.js";

// An imported numeric alias must not make a canonical ID look unique.
export function uniqueObligationById(rows,id) {
  if(!Number.isSafeInteger(id)||id<=0||!Array.isArray(rows)) return null;
  const matches=rows.filter(row=>row&&(typeof row.id==="number"||typeof row.id==="string")&&Number(row.id)===id);
  return matches.length===1&&matches[0].id===id?matches[0]:null;
}

// Fingerprint of the current obligation and credit, not just its index/date.
export function installmentKey(row) {
  return JSON.stringify([row.source,row.id,row.cycle,row.index,row.origin??0,row.date,row.originalDate,row.contractualDate,
    row.amount,row.paid,row.remaining,row.note??"",row.name,row.week??null]);
}
export function editablePlan(item,row) {
  if(!item||!row.cycle||!row.originalDate||!(row.remaining>0)) return null;
  if(item.plan) return partsFor(item.plan,row.cycle)?item.plan:null;
  if(row.count!==1||!(row.amount>0)) return null;
  try {return validatePlan({repeat:false,parts:[{date:row.originalDate,amount:row.amount,note:row.note??""}]},row.amount);} catch {return null;}
}

/** Only the current, still-pending balance can be amended. No writes to txns. */
export function applyInstallmentChange(model,body,fail,today=new Date()) {
  const {source,id,cycle,index,expected,parts}=body||{};
  if((body?.action!=null&&body.action!=="resolve")||!["deuda","fijo"].includes(source)||!Number.isSafeInteger(id)||!Number.isSafeInteger(index)||
     typeof cycle!=="string"||typeof expected!=="string") return fail("Identificación de cuota no válida.");
  const item=uniqueObligationById(source==="deuda"?model.debts:model.budgetLines,id);
  if(!item||(source==="fijo"&&item.group!=="fijo")) return fail("Identidad de cuota ambigua o no válida.",409);
  const state=compute(model,today);
  // La cuota puede venir de Próximos (`rows`) o del Calendario (`dueRows`, que
  // no se recorta con la ventana de Próximos, AUD-045): vale la que coincide.
  const pick=list=>{const m=(list||[]).filter(r=>r.source===source&&r.id===id&&r.cycle===cycle&&r.index===index);return m.length===1?m[0]:null;};
  const fromRows=pick(state.upcoming.rows), fromDue=pick(state.upcoming.dueRows);
  const row=[fromRows,fromDue].find(r=>r&&installmentKey(r)===expected)??fromRows??fromDue;
  if(!item||!row||installmentKey(row)!==expected) return fail("El calendario o los abonos cambiaron. Recarga antes de editar.",409);
  if(!(row.remaining>0)) return fail("La cuota no tiene saldo pendiente.",409);
  const plan=editablePlan(item,row);
  if(!plan) return fail("No se puede modificar este ciclo individual. Revisa la serie.",409);
  const history=normalizeInstallmentHistory(model.settings.installmentHistory);
  const heads=installmentHeads(history,source,id,cycle);
  const conflict=conflictingInstallmentHeads(heads);
  const parents=heads.map(h=>h.key).sort();
  const current=partsFor(plan,cycle).map(({originalDate,...p})=>p);
  if(body.action==="resolve") {
    if(!conflict||!Array.isArray(body.expectedHeads)||JSON.stringify([...body.expectedHeads].sort())!==JSON.stringify(parents)) return fail("Las propuestas cambiaron. Actualiza antes de resolver.",409);
    history[crypto.randomUUID()]={source,id,cycle,index,paidCents:Math.round(row.paid*100),at:new Date().toISOString(),before:current,after:current,parents};
    model.settings.installmentHistory=history;
    return {source,id,plan:item.plan,history};
  }
  if(conflict) return fail("Hay varias propuestas de calendario para este ciclo. Resuelve el conflicto primero.",409);
  if(row.week!=null&&Array.isArray(parts)) {
    const [year,month]=cycle.split("-").map(Number);
    if(parts.some(p=>!asDate(p?.date)||weekOf(asDate(p?.date),year,month)!==Number(row.week)))
      return fail("Mantén el gasto dentro de su semana de presupuesto.",409);
  }
  const total=source==="deuda"?item.minPayment:item.monthlyAmount;
  const next=splitRemaining(plan,cycle,index,row.paid,parts,total,fail);
  history[crypto.randomUUID()]={source,id,cycle,index,paidCents:Math.round(row.paid*100),at:new Date().toISOString(),
    before:current,after:partsFor(next,cycle).map(({originalDate,...p})=>p),parents};
  model.settings.installmentHistory=history;
  item.plan=next;
  return {source,id,plan:next,history};
}
