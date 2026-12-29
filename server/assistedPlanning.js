import { addAssistedMetadata, readAssistedMetadata, candidateTransferPairs, occurrenceFor } from "./assistedMetadata.js";
import { activePartialEntries, partialTxnIds } from "./partialPlanLinks.js";
/** Local assisted planner. A draft is NOT a transaction. Explicitly approved rows
 * become ordinary pending plans, with stable operation IDs (not fuzzy dedup). */
import { addPlan, markPlanPaid, PLAN_SECTIONS, unlinkDeletedTxns, validatePlanGoal } from "./plansJournal.js";
import { optionalUserAmount, AMOUNT_MAX } from "./fieldParsers.js";
import { occurrencesInMonth } from "./recurring.js";
import { isTransfer } from "./ledgerRules.js";
import { resolveExclusions } from "./reconciliationReviews.js";

const ID = /^[a-f0-9]{32}$/;
const PERIOD_LIMIT = 240;
const PLANNER_SECTIONS=new Set([...PLAN_SECTIONS,"transferencia"]);
const failDefault = message => { throw new Error(message); };
const norm = value => String(value ?? "").trim().toLocaleLowerCase("es");
const plain = value => norm(value).normalize("NFD").replace(/\p{Diacritic}/gu, "");
const dateText = date => date.toISOString().slice(0, 10);
export function validCivilDate(value) {
  if(typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value+"T00:00:00Z");
  return Number.isFinite(+date) && dateText(date) === value;
}
export function shiftCivil(value, days) {
  if(!validCivilDate(value)) return "";
  const d = new Date(value+"T00:00:00Z"); d.setUTCDate(d.getUTCDate()+days); return dateText(d);
}
export function paycheckPeriods(month) {
 const first=`${month.year}-${String(month.month).padStart(2,"0")}-01`;
 const last=`${month.year}-${String(month.month).padStart(2,"0")}-${String(new Date(Date.UTC(month.year,month.month,0)).getUTCDate()).padStart(2,"0")}`;
 const weekday=new Date(first+"T00:00:00Z").getUTCDay();
 let from=shiftCivil(first,-((weekday-5+7)%7));const rows=[];
 while(from&&from<=last){rows.push({key:"pay:"+from,from,to:shiftCivil(from,6)});from=shiftCivil(from,7);}
 return rows;
}
function monthsInPeriod(period){
 const [startYear,startMonth]=period.from.split("-").map(Number),[endYear,endMonth]=period.to.split("-").map(Number);
 return startYear===endYear&&startMonth===endMonth?[[startYear,startMonth]]:[[startYear,startMonth],[endYear,endMonth]];
}
export function plannerPeriod(month, week = "all") {
  if(typeof week==="string"&&week.startsWith("pay:")){
    const match=paycheckPeriods(month).find(row=>row.key===week);
    if(match)return {...match,year:month.year,month:month.month};
  }
  const prefix = `${month.year}-${String(month.month).padStart(2,"0")}`;
  const last = new Date(Date.UTC(month.year, month.month, 0)).getUTCDate();
  const start = week === "all" ? 1 : 1+7*(Number(week)-1);
  const end = week === "all" || Number(week) === 4 ? last : Math.min(start+6,last);
  return { from: `${prefix}-${String(start).padStart(2,"0")}`, to:`${prefix}-${String(end).padStart(2,"0")}`, year:month.year, month:month.month };
}
const includesDate = (period,date) => validCivilDate(date) && date>=period.from && date<=period.to;
export function amountCents(value, allowNegative = false) {
  try { const amount=optionalUserAmount(value,failDefault,{allowNegative});return amount==null?null:Math.round(amount*100); }
  catch { return null; }
}
function storedCents(value) {
  if(typeof value!=="number" || !Number.isFinite(value)||value<0||value>AMOUNT_MAX)return null;
  return Math.abs(Math.round(value*100)-value*100)<=1e-6?Math.round(value*100):null;
}
export function plannerId() {
  return Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
}
export function blankPlannerRow(section="variable",id=plannerId()) {
  return {id,section,name:"",amount:"",date:"",cadence:"once",future:false,category:"",accountId:null,toAccountId:null,source:null};
}
export const hasPlannerContent = row => Boolean(row.name?.trim() || String(row.amount??"").trim() || row.date || row.category);
function recurringRowId(rule,date,makeId) {
  return ID.test(rule.creationId||"") ? (BigInt("0x"+rule.creationId) ^ ((4n<<96n)|(BigInt(date.replaceAll("-",""))<<32n))).toString(16).padStart(32,"0") : makeId();
}
function creationFor(id,date) {
  if(!ID.test(id)||!validCivilDate(date))return null;
  // Distinct domain from recurring's txn/draft identity. One row can repeat
  // across dates, while independently copied rows receive random identities.
  return occurrenceFor(id,date);
}
function datesFor(row,period) {
  if(!validCivilDate(row.date)) return [];
  if(row.cadence==="once")return includesDate(period,row.date)?[row.date]:[];
  if(row.cadence==="monthly") {
    return monthsInPeriod(period).map(([year,month])=>{
      const d=Math.min(Number(row.date.slice(-2)),new Date(Date.UTC(year,month,0)).getUTCDate());
      return `${year}-${String(month).padStart(2,"0")}-${String(d).padStart(2,"0")}`;
    }).filter(date=>date>=row.date&&includesDate(period,date));
  }
  const step=row.cadence==="weekly"?7:row.cadence==="biweekly"?14:0;
  if(!step)return [];
  // Jump directly rather than walking from an arbitrarily old date.
  const offset=Math.max(0,Math.ceil((Date.parse(period.from)-Date.parse(row.date))/(step*86400000)));
  let date=shiftCivil(row.date,offset*step);const dates=[];
  while(date&&date<=period.to&&dates.length<32){if(includesDate(period,date))dates.push(date);date=shiftCivil(date,step);}
  return dates;
}
export function expandPlannerRows(rows,period,accounts=[]) {
  const entries=[],issues=new Map(),seen=new Set();
  for(const row of rows) {
    if(!hasPlannerContent(row))continue;
    const errors=[];
    if(!ID.test(row.id)||seen.has(row.id))errors.push("Identidad de fila no válida");
    seen.add(row.id);
    if(!PLANNER_SECTIONS.has(row.section))errors.push("Elige el tipo");
    if(!String(row.name??"").trim())errors.push("Falta el concepto");
    const amount=amountCents(row.amount);
    if(amount==null)errors.push("Falta un importe válido de hasta dos decimales");
    if(!validCivilDate(row.date))errors.push("Falta una fecha válida");
    const dates=datesFor(row,period);
    if(validCivilDate(row.date)&&!dates.length)errors.push("No cae en el periodo elegido");
    if(row.accountId!=null&&!accounts.some(a=>a.id===row.accountId))errors.push("Elige una cuenta válida o ninguna");
    if(row.section==="transferencia"&&(amount==null||amount<=0||!accounts.some(a=>a.id===row.accountId)||!accounts.some(a=>a.id===row.toAccountId)||row.accountId===row.toAccountId))errors.push("Transferencia: importe positivo y dos cuentas distintas confirmadas");
    if(row.future&&row.cadence==="once")errors.push("Elige repetición para usar desde ahora");
    if(errors.length){issues.set(row.id,errors);continue;}
    for(const date of dates)entries.push({rowId:row.id,creationId:creationFor(row.id,date),name:row.name.trim(),amount:amount/100,section:row.section,dueDate:date,category:row.section==="transferencia"?null:row.category?.trim()||null,accountId:row.accountId??null,...(row.section==="transferencia"?{toAccountId:row.toAccountId}:{})});
  }
  if(entries.length>PERIOD_LIMIT)issues.set("limit",["Máximo 240 partidas por confirmación"]);
  return {entries,issues};
}
function nameAndKind(label) {
  const clean=label.trim();
  const p=plain(clean);
  if(/^(transferencia|transferir|traspaso)\b/.test(p))return {section:"transferencia",name:clean};
  if(/^(cobro|cobrar|sueldo|salario|ingreso|nomina|paga)\b/.test(p))return {section:"ingreso",name:clean};
  if(/^(renta|alquiler|hipoteca|seguro|internet|telefono|electricidad|agua|luz)\b/.test(p))return {section:"fijo",name:clean};
  if(/^(ahorro|ahorrar)\b/.test(p))return {section:"ahorro",name:clean};
  if(/^(deuda|prestamo|pago de deuda)\b/.test(p))return {section:"deuda",name:clean};
  if(/^(gasolina|supermercado|comida|transporte|compras|ocio)\b/.test(p))return {section:"variable",name:clean};
  return {section:"",name:clean};
}
const weekdays=["domingo","lunes","martes","miercoles","jueves","viernes","sabado"];
/** Explicit local grammar only; preserve unparsed rows for correction.
 * Decimal commas and thousands separators inside amounts are not separators. */
export function parsePlannerText(text,period,makeId=plannerId) {
  const fragments=String(text??"").split(/(?:[;\n]+|,\s+(?=\p{L})|\s+y\s+(?=\p{L}))/u).map(t=>t.trim().replace(/[.]$/,"")).filter(Boolean);
  return fragments.slice(0,100).map(fragment=>{
    const fallback={...blankPlannerRow("",makeId()),name:fragment,source:"Texto · revisar"};
    const match=/^(.*?)\s+\$?\s*([+-]?\d[\d.,]*)(?:\s+(.*))?$/u.exec(fragment);
    if(!match)return fallback;
    const [,label,amount,rawFrequency=""]=match;
    const normalized=plain(rawFrequency);const base={...fallback,...nameAndKind(label),amount,source:"Texto local · revisa tipo y fecha"};
    // Explicit civil date is never normalized to another day.
    const iso=normalized.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0];
    if(iso)return {...base,date:validCivilDate(iso)?iso:""};
    const weekday=weekdays.findIndex(d=>new RegExp("\\bcada "+d+"\\b").test(normalized));
    if(weekday>=0){const start=new Date(period.from+"T00:00:00Z").getUTCDay();return {...base,date:shiftCivil(period.from,(weekday-start+7)%7),cadence:"weekly"};}
    if(/\b(cada|por) semana\b|\bsemanal\b/.test(normalized))return {...base,cadence:"weekly"};
    const day=normalized.match(/\b(?:el dia|dia|cada dia)\s+(\d{1,2})\b/);
    if(day){
      const dates=monthsInPeriod(period).map(([year,month])=>`${year}-${String(month).padStart(2,"0")}-${String(Number(day[1])).padStart(2,"0")}`).filter(date=>includesDate(period,date));
      return {...base,date:dates.length===1?dates[0]:"",cadence:/cada dia/.test(normalized)?"monthly":"once"};
    }
    return base;
  });
}
export function configuredPlannerRows(state, period, makeId=plannerId) {
  const out=[];
  for(const rule of state.recurring||[]) {
    if(rule.kind==="template"&&rule.active!==false&&PLAN_SECTIONS.has(rule.section)){
      const cents=storedCents(rule.amount);
      out.push({...blankPlannerRow(rule.section,makeId()),name:rule.name,amount:cents==null?"":String(cents/100),category:rule.category||"",accountId:rule.accountId??null,source:"Plantilla "+rule.id+" · confirma fecha",sourceKey:"template:"+rule.id});
      continue;
    }
    if(rule.kind!=="recurring"||rule.active===false||!PLAN_SECTIONS.has(rule.section))continue;
    const dates=monthsInPeriod(period).flatMap(([year,month])=>occurrencesInMonth(rule,year,month)).filter(date=>includesDate(period,date));
    for(const date of dates) {
      if((state.recurringDrafts||[]).some(d=>d.recurringId===rule.id&&d.date===date&&["confirmed","skipped"].includes(d.status)))continue;
      const pending=(state.recurringDrafts||[]).find(d=>d.recurringId===rule.id&&d.date===date&&d.status==="pending");
      const cents=storedCents(pending?pending.amount:rule.amount);
      const id=recurringRowId(rule,date,makeId);
      if((state.storedPlans||state.plans?.rows||[]).some(p=>p.creationId===creationFor(id,date)))continue;
      out.push({...blankPlannerRow(rule.section,id),name:rule.name,amount:cents==null?"":String(cents/100),date,category:rule.category||"",accountId:rule.accountId??null,source:"Recurrente "+rule.id+(pending&&pending.amount!==rule.amount?" · cambió importe respecto a regla":" · revisa antes de guardar"),sourceKey:"recurring:"+rule.id+":"+date});
    }
  }
  // Only recurring/templated suggestions auto-fill. Repeated actual records
  // are hints, not proof of recurrence; require date and explicit review.
  const seen=new Map();
  for(const bucket of state.ledger||[])for(const t of bucket.transactions||[]) {
    if(!t || !PLAN_SECTIONS.has(t.section)||isTransfer(t)||!validCivilDate(t.date)||t.date>=period.from||t.date>state.today||storedCents(t.amount)==null||!norm(t.name))continue;
    const key=[t.section,norm(t.name),t.amount,t.accountId??""].join("|");
    const group=seen.get(key)||{dateSet:new Set(),txn:t};group.dateSet.add(t.date);seen.set(key,group);
  }
  for(const [key,group] of seen) {
    const t=group.txn;
    if(group.dateSet.size<2||out.length>=80||out.some(row=>row.section===t.section&&norm(row.name)===norm(t.name)&&amountCents(row.amount)===storedCents(t.amount)))continue;
    out.push({...blankPlannerRow(t.section,makeId()),name:t.name,category:t.name,amount:String(t.amount),accountId:t.accountId??null,source:"Detectado "+group.dateSet.size+" días · confirma fecha y repetición",sourceKey:"seen:"+key});
  }
  return out;
}
function txnMatches(entry,t,{strictAmount=true}={}) {
  return t && !isTransfer(t) && entry.section===t.section && entry.dueDate===t.date &&
    [norm(t.name),norm(t.notes)].filter(Boolean).some(name=>name===norm(entry.name)||entry.category&&name===norm(entry.category)) &&
    (!strictAmount||storedCents(entry.amount)===storedCents(t.amount)) &&
    (entry.accountId==null||entry.accountId===t.accountId);
}
export function plannerMatches(entries,state) {
  const map=new Map();
  const regular=state.storedPlans||state.plans?.rows||[];
  const metadata=readAssistedMetadata(state.settings?.assistedPlanning);
  const previous=[...regular,...Object.entries(metadata?.transfers||{}).filter(([,r])=>!r.deleted).map(([id,r])=>({...r,creationId:id,id}))];
  const batchIds=new Set(entries.map(e=>e.creationId));
  const txns=(state.ledger||[]).flatMap(b=>b.transactions||[]);
  for(const e of entries){
    const maybePlans=previous.filter(p=>!batchIds.has(p.creationId) && p.section===e.section && p.dueDate===e.dueDate && (norm(p.name)===norm(e.name)||e.category&&norm(p.category)===norm(e.category)) && (e.accountId==null||p.accountId===e.accountId)&&(e.section!=="transferencia"||p.toAccountId===e.toAccountId));
    const recorded=e.section==="transferencia"?candidateTransferPairs(e,{settings:state.settings,accounts:state.accounts?.rows||state.accounts||[],txns},"9999-12-31",{strictAmount:false}).filter(p=>p.out.date===e.dueDate).flatMap(p=>[p.out,p.inn]):txns.filter(t=>txnMatches(e,t,{strictAmount:false}));
    const local=entries.filter(p=>p.creationId!==e.creationId&&p.section===e.section&&p.dueDate===e.dueDate&&norm(p.name)===norm(e.name)&&p.accountId===e.accountId&&(e.section!=="transferencia"||p.toAccountId===e.toAccountId));
    if(maybePlans.length||recorded.length||local.length)map.set(e.creationId,{maybePlans,recorded,local});
  }
  return map;
}
/** Review fence: the user must confirm the same candidate evidence that
 * still exists at write time. A coincident row added in another tab is not
 * silently accepted as independent. Operation IDs from the current batch
 * are excluded from external candidates so a lost acknowledgement is safe. */
export function plannerMatchProof(entries,state) {
  const matches=plannerMatches(entries,state);
  // A coincident plan can change its remaining obligation without changing
  // its nominal amount. Include reservations, payment evidence and goal
  // attribution; canonicalize map keys because sync may reorder them.
  const canonical=value=>Array.isArray(value)?value.map(canonical):
    value!=null&&typeof value==="object"?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
  const txnView=t=>JSON.stringify([t.id,t.creationId??null,t.section,t.name,t.notes??null,t.amount,t.date,t.accountId??null,t.paid??null,t.transferGroupId??null,t.transfer_group_id??null,t.transferLeg??null]);
  // A linked actual can lose credit because another row claims its ID or
  // duplicates its creation identity, even outside the reviewed date/name.
  const txnsById=new Map(),createdCounts=new Map(),claimsById=new Map();
  for(const p of state.storedPlans||state.plans?.rows||[]){
    const ids=new Set([...partialTxnIds(p),p.paidTxnId].filter(id=>id!=null).map(String));
    for(const id of ids){
      if(!claimsById.has(id))claimsById.set(id,[]);
      claimsById.get(id).push(JSON.stringify([p.id,p.creationId??null]));
    }
  }
  for(const bucket of state.ledger||[])for(const txn of bucket.transactions||[]){
    const key=String(txn.id);
    if(!txnsById.has(key))txnsById.set(key,[]);
    txnsById.get(key).push(txn);
    if(ID.test(txn.creationId||""))createdCounts.set(txn.creationId,(createdCounts.get(txn.creationId)||0)+1);
  }
  const planView=p=>{
    // Linked actuals can be on a different date than the planned due date.
    // Their deletion, exclusion or modification also changes the review.
    const ids=new Set([p.paidTxnId,
      ...Object.values(p.partialLinks||{}).map(event=>event?.txnId),
      ...Object.values(p.links||{}).flatMap(event=>[event?.outId,event?.inId])]
      .filter(id=>id!=null).map(String));
    const actuals=[...ids].sort().map(id=>[id,(txnsById.get(id)||[]).map(txn=>JSON.stringify([txnView(txn),createdCounts.get(txn.creationId)||0])).sort(),(claimsById.get(id)||[]).slice().sort()]);
    return JSON.stringify([p.id,p.creationId??null,p.section,p.name,p.category,p.amount,p.dueDate,p.dueTime??null,p.accountId??null,p.toAccountId??null,p.saved??null,p.paidTxnId??null,p.paidDate??null,p.investmentGoalId??null,canonical(p.links??null),canonical(p.partialLinks??null),actuals]);
  };
  return JSON.stringify([...matches.entries()].map(([id,{maybePlans,recorded,local}])=>[id,maybePlans.map(planView).sort(),recorded.map(txnView).sort(),local.map(planView).sort()]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
function assertIdempotentPayload(existing,payload,fail) {
  if(existing.name!==payload.name||existing.section!==payload.section||storedCents(existing.amount)!==storedCents(payload.amount)||existing.dueDate!==payload.dueDate||(existing.category??null)!==(payload.category??null)||(existing.accountId??null)!==(payload.accountId??null)||(existing.investmentGoalId??null)!==(payload.investmentGoalId??null))fail("Una partida de este borrador ya fue guardada y cambió. Revisa los previstos antes de volver a guardar.");
}
/** Pure all-or-nothing. No fuzzy matches are dropped. Payload identity survives
 * a reload or lost acknowledgement and is the existing sync creationId. */
export function addAssistedPlans(plans, entries, fail=failDefault) {
  if(!Array.isArray(entries)||!entries.length||entries.length>PERIOD_LIMIT)fail("Elige de 1 a 240 partidas");
  const seen=new Set();let result=[...plans];
  for(const raw of entries){
    if(!raw||!ID.test(raw.creationId)||seen.has(raw.creationId)||!validCivilDate(raw.dueDate)||storedCents(raw.amount)==null||typeof raw.name!=="string"||!raw.name.trim()||raw.name!==raw.name.trim()||!PLAN_SECTIONS.has(raw.section))fail("Partida no válida");
    seen.add(raw.creationId);
    const payload={name:raw.name,amount:raw.amount,dueDate:raw.dueDate,section:raw.section,category:raw.category??null,accountId:raw.accountId??null,...(raw.investmentGoalId!=null?{investmentGoalId:raw.investmentGoalId}:{})};
    const existing=result.filter(p=>p.creationId===raw.creationId);
    if(existing.length>1)fail("Identidad de partida duplicada; revisa los previstos");
    if(existing.length){assertIdempotentPayload(existing[0],payload,fail);continue;}
    result=addPlan(result,payload,fail);result[result.length-1].creationId=raw.creationId;
  }
  return result;
}
/** Shared batch entry point used by localStorage and transactional SQLite.
 * No account creation, no financial movements, no fuzzy auto-dedup. */
export function applyAssistedBatch(model,entries,reviewedProof,fail=failDefault,templates=[]) {
  if(!Array.isArray(entries)||!entries.length||entries.length>PERIOD_LIMIT)fail("Elige partidas válidas");
  const validated=entries.map(row=>{
    if(!row||row.newAccount!=null)fail("Usa solo una cuenta existente");
    if(row.accountId!=null&&(!Number.isSafeInteger(row.accountId)||(model.accounts||[]).filter(a=>String(a.id)===String(row.accountId)).length!==1))fail("Identidad de cuenta no confirmada");
    validatePlanGoal(model,row,fail);
    return {...row,accountId:row.accountId??null};
  });
  const current=unlinkDeletedTxns(model.plans||[],(model.txns||[]).map(row=>row.id));
  const proof=plannerMatchProof(validated,{storedPlans:current,settings:model.settings,accounts:model.accounts,ledger:[{transactions:resolveExclusions(model).effectiveTxns}]});
  if(proof!==reviewedProof)fail("Las coincidencias del borrador cambiaron. Revisa los previstos y movimientos antes de confirmar.");
  const transfers=validated.filter(row=>row.section==="transferencia"),regular=validated.filter(row=>row.section!=="transferencia");
  if(new Set(validated.map(row=>row.creationId)).size!==validated.length)fail("Identidad de partida duplicada");
  const plans=regular.length?addAssistedPlans(current,regular,fail):current;
  if(transfers.length||templates?.length){const metadata=addAssistedMetadata(model,transfers,templates,validated,fail);model.settings={...model.settings,assistedPlanning:metadata};}
  return plans;
}
/** Exactly one actual transaction may satisfy one full plan. Partial or
 * mismatched payments require explicit handling rather than hiding residuals. */
export function linkAssistedExisting(plans,txns,planId,txnId,fail=failDefault) {
  const planRows=plans.filter(p=>p.id===planId||String(p.id)===String(planId));
  const txnRows=txns.filter(t=>t.id===txnId||String(t.id)===String(txnId));
  if(planRows.length!==1||txnRows.length!==1)fail("Identidad de previsto o movimiento no válida");
  const plan=planRows[0],t=txnRows[0];
  if(!Number.isSafeInteger(plan.id)||!Number.isSafeInteger(t.id))fail("Identidad inválida");
  const repeated=(rows,row)=>typeof row.creationId==="string"&&ID.test(row.creationId.toLowerCase())&&rows.filter(item=>typeof item.creationId==="string"&&item.creationId.toLowerCase()===row.creationId.toLowerCase()).length!==1;
  if(repeated(plans,plan)||repeated(txns,t))fail("Identidad de origen duplicada");
  if(plan.paidTxnId===t.id)return plans;
  if(activePartialEntries(plan).length||plans.some(p=>partialTxnIds(p).includes(t.id)))fail("El movimiento ya tiene un vínculo parcial; revisa los vínculos existentes");
  if(plan.paidTxnId!=null||plans.some(p=>p.paidTxnId!=null&&String(p.paidTxnId)===String(t.id)))fail("El movimiento o previsto ya tiene un vínculo");
  if(storedCents(plan.amount)==null||storedCents(plan.amount)<=0||storedCents(t.amount)==null||t.section==="fijo"&&t.paid!==1||!txnMatches(plan,t))fail("El importe, fecha, tipo o cuenta no coinciden exactamente; no se vinculó");
  return markPlanPaid(plans,plan.id,t.id,t.date);
}
export function plannerSummary(entries) {
  let incoming=0,outgoing=0;
  for(const e of entries){const c=storedCents(e.amount);if(c==null||e.section==="transferencia")continue;if(e.section==="ingreso")incoming+=c;else outgoing+=c;}
  return {incoming:incoming/100,outgoing:outgoing/100,unassigned:(incoming-outgoing)/100};
}
/** Scenario only. Start cash is an explicit amount just before this period.
 * Outgoing before incoming on same day, without guessing intraday times. */
export function plannerTrajectory(entries,period,opening,{uncertain=0}={}) {
  let balance=amountCents(opening,true), first=null,minimum=balance;
  const missingOpening=balance==null;
  const rows=[];
  for(let date=period.from;validCivilDate(date)&&date<=period.to;date=shiftCivil(date,1)){
    const items=entries.filter(e=>e.dueDate===date);
    const order=e=>e.section==="ingreso"||e.section==="transferencia"&&e.liquidDelta>0?1:e.scenarioAfterIncome===true&&e.section==="variable"?2:0;
    const ordered=[...items].sort((a,b)=>order(a)-order(b));
    const start=balance;let low=balance,knownIn=0,knownOut=0,culprits=[];
    for(const item of ordered){
      const c=storedCents(item.amount);
      let delta;
      if(item.section==="transferencia"){if(item.liquidDelta==null||!Number.isFinite(item.liquidDelta)||Math.abs(item.liquidDelta*100-Math.round(item.liquidDelta*100))>1e-6){uncertain++;continue;}delta=Math.round(item.liquidDelta*100);}
      else {if(c==null||!PLAN_SECTIONS.has(item.section)){uncertain++;continue;}delta=item.section==="ingreso"?c:-c;}
      if(delta>0)knownIn+=delta;else knownOut-=delta;
      if(balance!=null){balance+=delta;if(balance<low){low=balance;culprits.push(item.name);}}
    }
    if(low!=null&&low<minimum)minimum=low;
    if(!first&&low!=null&&low<0)first={date,shortfall:-low/100,items:culprits};
    if(items.length||date===period.from||date===period.to)rows.push({date,opening:start==null?null:start/100,closing:balance==null?null:balance/100,minimum:low==null?null:low/100,incoming:knownIn/100,outgoing:knownOut/100,names:items.map(e=>e.name)});
  }
  return {rows,first,closing:balance==null?null:balance/100,minimum:minimum==null?null:minimum/100,missingOpening,uncertain};
}
