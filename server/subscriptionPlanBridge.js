/** Subscription → ordinary existing plan. A forecast never changes cash,
 * spending or balances. An explicit confirmed cycle can create exactly one
 * ordinary planned obligation. Identity is stable across price edits/retries,
 * and potential existing coverage blocks rather than silently duplicating it.
 *
 * Existing manually-created plans are never re-keyed or inferred as a match.
 * They remain review candidates until durable explicit association is added.
 */
import { readSubscriptionBook } from "./subscriptionBook.js";
import { subscriptionForecast } from "./subscriptionSchedule.js";
import { addAssistedPlans } from "./assistedPlanning.js";
import { projectPartialPlans, activePartialEntries } from "./partialPlanLinks.js";
import { resolveExclusions } from "./reconciliationReviews.js";
import { occurrencesInMonth } from "./recurring.js";
import { EXPENSE_SECTIONS, isTransfer } from "./ledgerRules.js";
import { validDate, shiftDay } from "../src/financialMap.js";
import { transferEvidenceLookups, exactTransferCents, transferIdentityKey } from "../src/transferEvidence.js";
import { AMOUNT_MAX } from "./fieldParsers.js";

const ID=/^[a-f0-9]{32}$/;
const validId=n=>Number.isSafeInteger(n)&&n>0;
const lowerId=x=>typeof x==="string"&&ID.test(x.toLowerCase())?x.toLowerCase():null;
const date=x=>validDate(x)&&x>="1900-01-01"&&x<="9998-12-30";
const norm=x=>typeof x==="string"?x.trim().toLocaleLowerCase("es").normalize("NFC"):"";
const exactMoney=x=>{const c=exactTransferCents(x);return c!==null&&c>=0&&c<=AMOUNT_MAX*100&&Math.abs(x*100-c)<=1e-6?c:null;};
/** @returns {never} */
const stop=x=>{throw Error("Suscripciones: "+x);};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const plain=x=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const count=(xs,p)=>xs.reduce((n,x)=>n+Number(p(x)),0);
const overlapName=(a,b)=>Boolean(norm(a)&&norm(a)===norm(b));
const actualSection=t=>EXPENSE_SECTIONS.has(t.section)&&!isTransfer(t)&&t.transferLeg==null&&t.transfer_leg==null&&(t.account_id==null||t.account_id===t.accountId);
const sortProof=rows=>rows.map(row=>JSON.stringify(row)).sort();

/** Strong domain-separated identity. Caller passes only a valid cycle key,
 * never amount, date or editable metadata. No custom hash implementation. */
export async function subscriptionPlanId(contractId,cycle) {
  if(typeof contractId!=="string"||!ID.test(contractId)||!Number.isSafeInteger(cycle)||cycle<0||cycle>1_000_000)stop("ciclo no válido.");
  const input=new TextEncoder().encode(`panel-financiero:subscription-plan:v1:${contractId}:${cycle}`);
  const digest=await crypto.subtle.digest("SHA-256",input);
  return Array.from(new Uint8Array(digest).slice(0,16),n=>n.toString(16).padStart(2,"0")).join("");
}

function actualAccount(contract,accounts){
  if(contract.accountCreationId==null)return {ok:true,id:null,name:null};
  const matches=accounts.filter(a=>lowerId(a.creationId)===contract.accountCreationId);
  if(matches.length!==1||matches[0].creationId!==contract.accountCreationId)return {ok:false};
  const a=matches[0],lookup=transferEvidenceLookups(accounts,[]);
  return lookup.accountFor({accountId:a.id})?{ok:true,id:a.id,name:a.name}: {ok:false};
}
function samePlan(plan,entry){
  return plan.name===entry.name&&plan.section===entry.section&&exactMoney(plan.amount)===exactMoney(entry.amount)&&
    plan.dueDate===entry.dueDate&&(plan.category??null)===(entry.category??null)&&(plan.accountId??null)===(entry.accountId??null)&&plan.investmentGoalId==null;
}
function planPaymentEvidence(model,plan,expectedMinor,today) {
  const plans=model.plans||[],raw=model.txns||[],review=resolveExclusions(model),txns=review.effectiveTxns;
  const lookup=transferEvidenceLookups(model.accounts||[],raw);
  const claims=t=>count(plans,p=>p.paidTxnId!=null&&transferIdentityKey(p.paidTxnId)===transferIdentityKey(t.id)||activePartialEntries(p).some(([,e])=>e?.txnId!=null&&transferIdentityKey(e.txnId)===transferIdentityKey(t.id)));
  const valid=t=>t&&validId(t.id)&&ID.test(t.creationId||"")&&!lookup.duplicateTxn(t)&&!review.excludedIds.has(t.id)&&!review.records.some(r=>r.status==="conflict"&&(r.keepId===t.id||r.excludeId===t.id))&&actualSection(t)&&t.section===plan.section&&
    date(t.date)&&t.date<=today&&exactMoney(t.amount)>0&&(t.section!=="fijo"||t.paid===1)&&
    (t.accountId==null||lookup.accountFor(t))&&(plan.accountId==null||t.accountId===plan.accountId)&&claims(t)===1;
  const provisional={paymentState:"por-confirmar",paidMinor:null,remainingMinor:null};
  if(plan.paidTxnId!=null){
    if(activePartialEntries(plan).length||!validId(plan.paidTxnId))return provisional;
    const entries=raw.filter(t=>String(t.id)===String(plan.paidTxnId)),t=entries[0];
    if(entries.length!==1||t.id!==plan.paidTxnId||!valid(t)||exactMoney(t.amount)!==expectedMinor||
      plan.paidDate!==t.date||![t.name,t.notes].some(x=>overlapName(x,plan.name)||overlapName(x,plan.category)))return provisional;
    return {paymentState:"registrado",paidMinor:expectedMinor,remainingMinor:0};
  }
  const partial=activePartialEntries(plan);
  if(!partial.length)return {paymentState:"pendiente",paidMinor:0,remainingMinor:expectedMinor};
  // The existing plan projection checks immutable exact payment evidence;
  // use raw identity validation as an additional guard, not a second ledger.
  if(partial.some(([,event])=>{
    const rows=raw.filter(t=>String(t.id)===String(event?.txnId));
    return rows.length!==1||rows[0].id!==event?.txnId||!valid(rows[0]);
  }))return provisional;
  const p=projectPartialPlans(plans,txns,today).find(row=>row.id===plan.id);
  if(!p||p.partialUncertain||!Number.isFinite(p.partialPaid))return provisional;
  const paidMinor=exactMoney(p.partialPaid);
  if(paidMinor==null||paidMinor>expectedMinor||exactMoney(p.amount)!==expectedMinor-paidMinor)return provisional;
  return {paymentState:paidMinor===expectedMinor?"registrado":"parcial",paidMinor,remainingMinor:expectedMinor-paidMinor};
}
function candidateMatcher(entry) {
  const date=entry.dueDate,cents=exactMoney(entry.amount);
  const names=[entry.name,entry.category].filter(Boolean);
  const candidateNorm=v=>norm(v).normalize("NFD").replace(/\p{Diacritic}/gu,"");
  const nameMatches=(...values)=>values.some(v=>candidateNorm(v)&&names.some(n=>candidateNorm(v)===candidateNorm(n)));
  const near=d=>validDate(d)&&Math.abs(Date.parse(d)-Date.parse(date))<=2*86400000;
  const similar=(r,dateValue,name,account)=>{
    return (!validDate(dateValue)||near(dateValue))&&nameMatches(name,r.name,r.category,r.notes)
      || dateValue===date&&exactMoney(r.amount)===cents&&(entry.accountId==null||entry.accountId===account);
  };
  return {near,nameMatches,similar};
}
/** Review-only evidence for a late manual/imported peer of a linked cycle.
 * Never merge or alter either record, even when their names and amounts match. */
export function potentialSubscriptionPlanPeers(plans,entry) {
  // Shared category alone does not make a peer of an already linked cycle.
  const {similar}=candidateMatcher({...entry,category:null});
  return (plans||[]).filter(p=>EXPENSE_SECTIONS.has(p.section)&&lowerId(p.creationId)!==entry.creationId&&similar(p,p.dueDate,p.name,p.accountId));
}
function candidates(model,entry) {
  const date=entry.dueDate;
  const {near,nameMatches,similar}=candidateMatcher(entry);
  const plans=(model.plans||[]).filter(p=>lowerId(p.creationId)!==entry.creationId&&similar(p,p.dueDate,p.name,p.accountId));
  const txns=(model.txns||[]).filter(t=>actualSection(t)&&similar(t,t.date,t.name,t.accountId));
  const months=[...new Set([shiftDay(date,-2),date,shiftDay(date,2)].map(d=>d.slice(0,7)))];
  const recurring=(model.recurring||[]).filter(r=>{
    if(!nameMatches(r.name,r.category)||r.kind!=="recurring"||r.active===false)return false;
    if(!validDate(r.startDate))return true;
    try{return months.some(m=>{const [y,n]=m.split("-").map(Number);return occurrencesInMonth(r,y,n).some(near);});}
    catch{return true;} // malformed matching rule deserves review, not automatic duplication.
  });
  const recurringDrafts=(model.recurringDrafts||[]).filter(r=>(!validDate(r.date)||near(r.date))&&r.status!=="skipped"&&nameMatches(r.name,r.category));
  // Fixed or variable budget lines are reviewed separately from explicit
  // planned/recorded occurrences: they are category limits, not liabilities.
  const budget=(model.budgetLines||[]).filter(r=>EXPENSE_SECTIONS.has(r.group)&&nameMatches(r.name,r.category));
  return {plans,txns,recurring,recurringDrafts,budget};
}
function proofFor(contract,occurrence,entry,overlap,accountName){
 return JSON.stringify([
  contract.creationId,contract.name,contract.category??null,contract.accountCreationId??null,
  occurrence.key,occurrence.date,occurrence.amountMinor,occurrence.termsEffectiveFrom,
  entry.creationId,entry.section,entry.accountId,entry.category,accountName,
  sortProof(overlap.plans.map(p=>[p.id,p.creationId??null,p.name,p.amount,p.dueDate,p.section,p.accountId??null,p.paidTxnId??null,p.saved??null])),
  sortProof(overlap.txns.map(t=>[t.id,t.creationId??null,t.name,t.amount,t.date,t.section,t.accountId??null,t.paid??null])),
  sortProof(overlap.recurring.map(r=>[r.id,r.creationId??null,r.name,r.amount,r.startDate,r.cadence,r.active])),
  sortProof(overlap.recurringDrafts.map(r=>[r.id,r.creationId??null,r.recurringId,r.amount,r.date,r.status])),
  sortProof(overlap.budget.map(r=>[r.id,r.name,r.group,r.monthlyAmount]))
 ]);
}
function publicOverlap(overlap){
 return Object.fromEntries(Object.entries(overlap).map(([kind,rows])=>[kind,rows.slice(0,20).map(r=>({
  id:r.id,name:r.name??r.category??"Sin concepto",amountMinor:exactMoney(r.amount??r.monthlyAmount),date:r.dueDate??r.date??null
 }))]));
}
/** @typedef {{creationId:string,name:string,section:string,amount:number,dueDate:string,category:string|null,accountId:number|null}} SubscriptionPlanEntry */
/** @typedef {{status:"no-disponible"|"por-confirmar"|"sin-importes"|"revisar",reason:string}
 * | {status:"ya-planeado",planId:number,section:string,expectedMinor:number,paymentState:string,paidMinor:number|null,remainingMinor:number|null,overlap?:Record<string,Array<{id:number,name:string,amountMinor:number|null,date:string|null}>>,overlapCounts?:Record<string,number>}
 * | {status:"borrador"|"posible-cobertura",entry:SubscriptionPlanEntry,accountName:string|null,proof:string,
 * overlap:Record<string,Array<{id:number,name:string,amountMinor:number|null,date:string|null}>>,overlapCounts:Record<string,number>,reason:string|null}} SubscriptionPlanPreview */
/** Must receive the identity computed by the trusted runtime, never from a
 * submitted arbitrary creationId. Preview reads only the current model.
 * @returns {SubscriptionPlanPreview}
 */
export function previewSubscriptionPlan(model,request,today,derivedId) {
  if(!plain(request)||!ID.test(request.contractId||"")||!Number.isSafeInteger(request.cycle)||request.cycle<0||
    !date(request.cycleDate)||!date(today)||!EXPENSE_SECTIONS.has(request.section)||!ID.test(derivedId||""))stop("revisa la fecha, ciclo y tipo de gasto.");
  const book=readSubscriptionBook(model.settings);
  if(!book.ok)stop("el libro necesita revisión.");
  const contract=book.book.contracts[request.contractId];
  if(!contract)stop("no se encontró el contrato.");
  const result=subscriptionForecast(contract,{from:request.cycleDate,to:shiftDay(request.cycleDate,1)});
  const occurrence=result.occurrences.find(r=>r.cycle===request.cycle&&r.date===request.cycleDate);
  if(!result.ok||!occurrence||occurrence.kind!=="scheduled")return {status:"no-disponible",reason:"El ciclo cambió, está en prueba, pausado o cancelado."};
  if(occurrence.amountMinor===null)return {status:"por-confirmar",reason:"Falta confirmar el importe exacto."};
  if(occurrence.amountMinor===0)return {status:"sin-importes",reason:"Este ciclo tiene un importe explícito de cero."};
  const account=actualAccount(contract,model.accounts||[]);
  if(!account.ok)return {status:"por-confirmar",reason:"La cuenta del contrato no tiene una identidad confirmada."};
  const entry={creationId:derivedId,name:contract.name,section:request.section,amount:occurrence.amountMinor/100,
    dueDate:occurrence.date,category:contract.category??null,accountId:account.id};
    const auxiliary=model.settings?.assistedPlanning;
  if([auxiliary?.transfers,auxiliary?.templates].some(records=>records&&Object.keys(records).some(key=>lowerId(key)===derivedId)))return {status:"revisar",reason:"La identidad coincide con otra partida asistida. No se creará otra."};
  const plans=(model.plans||[]).filter(p=>lowerId(p.creationId)===derivedId);
  if(plans.length){
    const p=plans[0],uniqueId=validId(p.id)&&count(model.plans||[],row=>transferIdentityKey(row.id)===transferIdentityKey(p.id))===1;
    if(plans.length!==1||p.creationId!==derivedId||!uniqueId||!EXPENSE_SECTIONS.has(p.section)||!samePlan(p,{...entry,section:p.section}))return {status:"revisar",reason:"Ya existe una partida de este ciclo que cambió o tiene identidad ambigua. No se creará otra."};
    const peers=potentialSubscriptionPlanPeers(model.plans,{...entry,section:p.section});
    // A later manual plan cannot invalidate a proven link or payment by
    // similarity alone. Surface the ambiguity separately and preserve both.
    const lateCoverage=peers.length?{overlap:publicOverlap({plans:peers}),overlapCounts:{plans:peers.length}}:{};
    return {status:"ya-planeado",planId:p.id,section:p.section,expectedMinor:occurrence.amountMinor,...planPaymentEvidence(model,p,occurrence.amountMinor,today),...lateCoverage};
  }
  if(request.cycleDate<today)return {status:"no-disponible",reason:"El ciclo ya pasó. Revisa primero los movimientos registrados."};
  const overlap=candidates(model,entry);
  const blocked=["plans","txns","recurring","recurringDrafts"].some(k=>overlap[k].length>0);
  return {status:blocked?"posible-cobertura":"borrador",entry,accountName:account.name,
    overlap:publicOverlap(overlap),overlapCounts:Object.fromEntries(Object.entries(overlap).map(([k,v])=>[k,v.length])),
    proof:proofFor(contract,occurrence,entry,overlap,account.name),
    reason:blocked?"Revisa las partidas existentes antes de crear otro previsto. No se ha sumado nada.":null};
}
/** Explicit approval is tied to exact reviewed proof. Add one ordinary plan;
 * no mutation of the input, no reservation, no transaction, no bank action. */
export function applySubscriptionPlan(model,request,today,derivedId) {
  if(!plain(request)||request.reviewed!==true||typeof request.proof!=="string")stop("confirma el borrador revisado.");
  const preview=previewSubscriptionPlan(model,request,today,derivedId);
  if(preview.status==="ya-planeado")return {plans:model.plans,changed:false,planId:preview.planId};
  if(preview.status!=="borrador"||!same(preview.proof,request.proof))return stop("la cobertura o el contrato cambiaron. Revisa antes de guardar.");
  const plans=addAssistedPlans(model.plans||[],[preview.entry],message=>stop(message));
  return {plans,changed:true,planId:plans.at(-1).id};
}
