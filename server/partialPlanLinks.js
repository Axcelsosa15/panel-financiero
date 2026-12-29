import { mergeEvidenceMap, mergeEvidenceRow } from "./immutableEvidence.js";
/** Actual payment references only: never create/modify a ledger transaction.
 * Concurrent offline additions union by operation key; credit only unchanged,
 * unique evidence, and fail closed on ambiguity or unreviewed overpayment. */
import { AMOUNT_MAX } from "./fieldParsers.js";
import { isTransfer } from "./ledgerRules.js";
const ID=/^[a-f0-9]{32}$/;
const integer=id=>Number.isSafeInteger(id)&&id>0;
const failDefault=message=>{throw new Error(message);};
const norm=s=>String(s??"").trim().toLocaleLowerCase("es");
const moneyCents=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=AMOUNT_MAX&&Math.abs(Math.round(n*100)-n*100)<=1e-6?Math.round(n*100):null;
const dateOk=s=>typeof s==="string"&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
const sections=new Set(["ingreso","fijo","variable","ahorro","deuda"]);
const asKey=id=>String(id);
export const partialEntries=plan=>plan?.partialLinks&&typeof plan.partialLinks==="object"&&!Array.isArray(plan.partialLinks)?Object.entries(plan.partialLinks):[];
export const activePartialEntries=plan=>partialEntries(plan).filter(([,event])=>event?.revoked!==true);
export const partialTxnIds=plan=>activePartialEntries(plan).map(([,event])=>event?.txnId).filter(integer);
function validEvent(e){
 return Boolean(e&&typeof e==="object"&&!Array.isArray(e)&&integer(e.txnId)&&
   (e.txnCreationId==null||ID.test(e.txnCreationId))&&Number.isSafeInteger(e.cents)&&e.cents>0&&e.cents<=AMOUNT_MAX*100&&dateOk(e.date)&&
   sections.has(e.section)&&(e.accountId==null||integer(e.accountId))&&typeof e.name==="string"&&typeof e.notes==="string"&&
   (e.paid===0||e.paid===1||e.paid==null)&&Number.isSafeInteger(e.reviewedRemaining)&&e.reviewedRemaining>0&&e.reviewedRemaining<=AMOUNT_MAX*100&&
   typeof e.acceptExcess==="boolean"&&(e.revoked==null||typeof e.revoked==="boolean")&&(e.invalidated==null||typeof e.invalidated==="boolean"));
}
export function normalizePartialLinks(value,fail=failDefault){
 if(value==null)return null;
 if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).length>500){fail("Vínculos de pagos parciales no válidos");return null;}
 const out={};
 for(const [id,event] of Object.entries(value)){if(!ID.test(id)||!validEvent(event)){fail("Evidencia de pago parcial no válida");return null;}out[id]={...event};}
 return Object.keys(out).length?out:null;
}
function stamp(txn,remaining,acceptExcess){
 return {txnId:txn.id,txnCreationId:ID.test(txn.creationId||"")?txn.creationId:null,cents:moneyCents(txn.amount),date:txn.date,section:txn.section,accountId:txn.accountId??null,name:String(txn.name??""),notes:String(txn.notes??""),paid:txn.paid==null?null:Number(Boolean(txn.paid)),reviewedRemaining:remaining,acceptExcess};
}
function sameEvidence(event,txn){
 if(!validEvent(event)||!txn||!integer(txn.id)||txn.id!==event.txnId||isTransfer(txn)||txn.transferLeg!=null||moneyCents(txn.amount)!==event.cents||txn.date!==event.date||txn.section!==event.section||(txn.accountId??null)!==event.accountId||String(txn.name??"")!==event.name||String(txn.notes??"")!==event.notes)return false;
 if(event.invalidated===true||!ID.test(event.txnCreationId||"")||txn.creationId!==event.txnCreationId)return false;
 if(txn.section==="fijo"&&txn.paid!==1)return false;
 return txn.paid==null?event.paid===null:Number(Boolean(txn.paid))===event.paid;
}
function namesMatch(plan,txn){
 return [norm(txn.name),norm(txn.notes)].filter(Boolean).some(name=>name===norm(plan.name)||plan.category&&name===norm(plan.category));
}
/** Bind a previously identity-less actual only during explicit approval.
 * The returned rows differ only in immutable creation ID, not finance data. */
export function ensureActualIdentity(txns,ids,makeId,fail=failDefault){
 const needed=new Set(ids),rows=[...txns];
 for(const id of needed){
   const found=rows.filter(t=>String(t.id)===String(id));
   if(found.length!==1||found[0].id!==id||!integer(id))fail("Identidad del movimiento no confirmada");
   const t=found[0];
   if(t.creationId!=null&&(!ID.test(t.creationId)||rows.filter(row=>typeof row.creationId==="string"&&row.creationId.toLowerCase()===t.creationId.toLowerCase()).length!==1))fail("Identidad de origen del movimiento no confirmada");
   if(t.creationId==null){let identity=makeId();if(!ID.test(identity)||rows.some(row=>row.creationId===identity))fail("No se pudo asignar identidad única");rows[rows.indexOf(t)]={...t,creationId:identity};}
 }
 return rows;
}
export function invalidatePartialTxnLinks(plans,ids){
 const affected=new Set(ids.map(String));
 return plans.map(plan=>{
  if(!partialEntries(plan).some(([,e])=>affected.has(String(e.txnId))&&e.invalidated!==true))return plan;
  return {...plan,partialLinks:Object.fromEntries(partialEntries(plan).map(([id,e])=>[id,affected.has(String(e.txnId))?{...e,invalidated:true}:e]))};
 });
}
/** Projection keeps raw amount unchanged. A stale or competing linkage blocks
 * confirmed remaining rather than subtracting unproven money. */
export function projectPartialPlans(plans,txns,today){
 const txnCounts=new Map(),txnById=new Map(),createdCounts=new Map(),claims=new Map();
 for(const txn of txns||[]){const k=asKey(txn?.id);txnCounts.set(k,(txnCounts.get(k)||0)+1);if(integer(txn?.id))txnById.set(k,txn);if(ID.test(txn?.creationId||""))createdCounts.set(txn.creationId,(createdCounts.get(txn.creationId)||0)+1);}
 for(const plan of plans||[]){
   const ids=new Set(partialTxnIds(plan).map(asKey));if(plan.paidTxnId!=null)ids.add(asKey(plan.paidTxnId));
   for(const id of ids){const set=claims.get(id)||new Set();set.add(plan);claims.set(id,set);}
 }
 return (plans||[]).map(plan=>{
   if(plan.partialLinks==null)return plan;
   const events=activePartialEntries(plan),total=moneyCents(plan.amount);
   if(!events.length&&partialEntries(plan).length)return plan;
   let uncertain=total==null||plan.paidTxnId!=null||events.length===0,credit=0;
   const accepted=[],seen=new Set();
   for(const [operation,event] of events){
     if(!ID.test(operation)||!validEvent(event)){uncertain=true;continue;}
     const k=asKey(event.txnId),txn=txnById.get(k);
     if(txnCounts.get(k)!==1||claims.get(k)?.size!==1||!sameEvidence(event,txn)||event.section!==plan.section||!namesMatch(plan,txn)||(plan.accountId!=null&&txn.accountId!==plan.accountId)||(ID.test(txn?.creationId||"")&&createdCounts.get(txn.creationId)!==1)||today&&event.date>today){uncertain=true;continue;}
     if(seen.has(k))continue;seen.add(k);credit+=event.cents;accepted.push(event);
   }
   if(total!=null&&credit>total){
     // An explicit overage is valid only with the exact previous credit the
     // user reviewed; concurrent independent over-payments remain provisional.
     const excess=accepted.filter(e=>e.acceptExcess&&e.cents>e.reviewedRemaining&&credit-e.cents+e.reviewedRemaining===total);
     if(excess.length!==1)uncertain=true;
   }
   const paid=!uncertain&&credit>=total;
   return {...plan,originalAmount:plan.amount,amount:uncertain?null:Math.max(0,total-credit)/100,
    partialPaid:credit/100,partialUncertain:uncertain,partialComplete:paid,partialOverage:!uncertain?Math.max(0,credit-total)/100:null,
    ...(paid?{paidDate:accepted.map(e=>e.date).sort().at(-1)}:{})};
 });
}
/** The review fence is explicit; different amount/date accepted by user, and
 * one actual row can never be assigned to multiple plans. */
export function applyPartialLink(model,request,today,makeId,fail=failDefault){
 const {planId,txnId,reviewedRemaining,reviewedActual,reviewedDate,reviewedDueDate,acceptExcess}=request||{};
 const plans=model.plans||[],txns=model.txns||[];
 const matches=plans.filter(p=>String(p.id)===String(planId)),actuals=txns.filter(t=>String(t.id)===String(txnId));
 if(matches.length!==1||actuals.length!==1||!integer(planId)||!integer(txnId)||matches[0].id!==planId||actuals[0].id!==txnId)fail("Identidad del previsto o movimiento no confirmada");
 const plan=matches[0],txn=actuals[0];
 // A lost acknowledgement is idempotent; conflicting evidence is rejected.
 const prior=activePartialEntries(plan).filter(([,e])=>e.txnId===txnId);
 if(prior.length){if(prior.every(([,e])=>sameEvidence(e,txn)))return plans;fail("Cambió el movimiento vinculado; revisa el vínculo");}
 if(plan.paidTxnId!=null||plans.some(p=>String(p.paidTxnId)===String(txnId)||partialTxnIds(p).includes(txnId)))fail("Este movimiento o previsto ya está vinculado");
 if(plan.saved!=null&&plan.saved!==0)fail("Revisa el importe apartado y déjalo en cero antes de vincular un pago parcial; no se modifica automáticamente");
 const projected=projectPartialPlans(plans,txns,today).find(p=>p.id===planId),remaining=moneyCents(projected.amount),actual=moneyCents(txn.amount);
 if(projected.partialUncertain||remaining==null||remaining<=0||actual==null||actual<=0||isTransfer(txn)||txn.transferLeg!=null||!dateOk(txn.date)||txn.date>today||txn.section!==plan.section||!namesMatch(plan,txn)||(plan.accountId!=null&&txn.accountId!==plan.accountId)||txn.section==="fijo"&&txn.paid!==1)fail("No hay evidencia suficiente para vincular este movimiento");
 if(remaining!==reviewedRemaining||actual!==reviewedActual||txn.date!==reviewedDate||(plan.dueDate??null)!==(reviewedDueDate??null))fail("La evidencia cambió; revisa los importes y fechas");
 if(actual>remaining&&acceptExcess!==true)fail("Confirma explícitamente la diferencia de importe");
 const event=stamp(txn,remaining,actual>remaining&&acceptExcess===true);
 if(!validEvent(event)||!ID.test(event.txnCreationId||""))fail("El movimiento real necesita una identidad persistente");
 const operation=makeId();
 if(!ID.test(operation)||Object.hasOwn(plan.partialLinks||{},operation))fail("Identidad de vínculo inválida");
 return plans.map(p=>p===plan?{...p,partialLinks:{...p.partialLinks,[operation]:event}}:p);
}
/** Revocation retains audit evidence and cannot delete/mutate actual ledger. */
export function revokePartialLink(plans,planId,operation,expectedTxnId,fail=failDefault){
 const rows=plans.filter(p=>p.id===planId);
 if(rows.length!==1||!ID.test(operation||""))fail("Vínculo no encontrado");
 const plan=rows[0],event=plan.partialLinks?.[operation];
 if(!validEvent(event)||event.txnId!==expectedTxnId)fail("Cambió la evidencia del vínculo");
 if(event.revoked===true)return plans;
 return plans.map(p=>p===plan?{...p,partialLinks:{...p.partialLinks,[operation]:{...event,revoked:true}}}:p);
}
/** Candidate suggestions are not a dedup rule or a financial event. */
export function partialCandidates(plan,state){
 if(plan?.amount==null||plan.amount<=0||plan.partialUncertain)return [];
 const used=new Set((state?.storedPlans||[]).flatMap(p=>[p.paidTxnId,...partialTxnIds(p)]).filter(id=>id!=null));
 const date=plan.dueDate;
 return (state?.ledger||[]).flatMap(b=>b.transactions||[]).filter(txn=>integer(txn?.id)&&!used.has(txn.id)&&!isTransfer(txn)&&txn.transferLeg==null&&txn.section===plan.section&&namesMatch(plan,txn)&&
 (plan.accountId==null||plan.accountId===txn.accountId)&&moneyCents(txn.amount)>0&&dateOk(txn.date)&&txn.date<=state.today&&(txn.section!=="fijo"||txn.paid===1)&&(!dateOk(date)||Math.abs(Date.parse(txn.date)-Date.parse(date))<=45*86400000))
 .sort((a,b)=>Math.abs(Date.parse(a.date)-Date.parse(date||state.today))-Math.abs(Date.parse(b.date)-Date.parse(date||state.today))||a.id-b.id).slice(0,20);
}
export function remapPartialLinks(plan,moves,field="txnId"){
 if(!plan?.partialLinks)return plan;
 const entries=partialEntries(plan);if(!entries.some(([,e])=>moves.has(String(e?.[field]))))return plan;
 return {...plan,partialLinks:Object.fromEntries(entries.map(([id,e])=>[id,moves.has(String(e[field]))?{...e,[field]:moves.get(String(e[field]))}:e]))};
}

/** The same operation ID cannot be rewritten to a different payment. */
export function mergePartialLinks(base,local,remote,sameValue){
 const versions=[base,local,remote].map(value=>normalizePartialLinks(value));
 if(versions.every(value=>value==null))return null;
 const merged=mergeEvidenceMap(...versions,(b,l,r)=>mergeEvidenceRow(b,l,r,sameValue,{refs:["txnId","accountId"],flags:["revoked","invalidated"]}));
 return normalizePartialLinks(merged);
}
