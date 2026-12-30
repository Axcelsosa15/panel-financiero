/** Explicitly recorded investment-goal history. A contribution is evidence
 * supplied by the user, not a transaction, a valuation, or a reservation.
 * Existing goal records need no migration in the JSON household. */
import { AMOUNT_MAX, optionalDate, optionalUserAmount } from "./fieldParsers.js";
import { isoDate } from "./financePrimitives.js";

export const GOAL_CONTRIBUTIONS_MAX = 1000;
export const GOAL_CONTRIBUTION_ID = /^[a-f0-9]{32}$/;
const DAY = 86400000;
const failDefault = message => { throw new Error(message); };
const plain = value => value != null && typeof value === "object" && !Array.isArray(value);

function civilDate(value, fail) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail("Fecha del aporte no válida");
  const date = optionalDate(value, fail);
  if (date !== value) fail("Fecha del aporte no válida");
  return date;
}

/** Strict stored numeric cents; never convert a damaged legacy string into a
 * confirmed contribution, even if the string looks like an amount. */
export function contributionCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > AMOUNT_MAX) return null;
  const cents = Math.round(value * 100);
  return Number.isSafeInteger(cents) && Math.abs(value * 100 - cents) <= 1e-6 ? cents : null;
}
function contribution(row, fail, typed = false) {
  if (!plain(row)) fail("Aporte no válido");
  if (typeof row.id !== "string" || !GOAL_CONTRIBUTION_ID.test(row.id)) fail("Identidad del aporte no válida");
  if (!["deposit", "withdrawal"].includes(row.kind)) fail("Tipo de aporte no válido");
  const date = civilDate(row.date, fail);
  const amount = typed ? optionalUserAmount(row.amount, fail) : row.amount;
  if (contributionCents(amount) == null) fail("El aporte necesita un monto positivo de centavos exactos");
  if (row.note != null && (typeof row.note !== "string" || row.note.length > 240)) fail("La nota del aporte admite hasta 240 caracteres");
  // A correction replaces an immutable record with a fresh ID. All
  // revisions keep the original lineage identity, allowing concurrent
  // corrections of the same deposit to conflict rather than double count.
  const meta=Object.hasOwn(row,"lineageId")||Object.hasOwn(row,"replaces");
  if(meta&&(typed||typeof row.lineageId!=="string"||!GOAL_CONTRIBUTION_ID.test(row.lineageId)
    ||typeof row.replaces!=="string"||!GOAL_CONTRIBUTION_ID.test(row.replaces)
    ||row.lineageId===row.id||row.replaces===row.id))fail("Identidad de corrección no válida");
  return { id: row.id, kind: row.kind, date, amount: Math.round(amount * 100) / 100, note: typeof row.note === "string" ? row.note.trim() || null : null,
    ...(meta?{lineageId:row.lineageId,replaces:row.replaces}:{}) };
}
export function normalizeGoalContributions(value, fail = failDefault) {
  if (!Array.isArray(value) || value.length > GOAL_CONTRIBUTIONS_MAX) fail(`El historial admite hasta ${GOAL_CONTRIBUTIONS_MAX} aportes por meta`);
  const ids = new Set(),lineages=new Set();
  return value.map(raw => {
    const row = contribution(raw, fail);
    if (ids.has(row.id)) fail("Hay aportes con identidad repetida");
    ids.add(row.id);
    const lineage=row.lineageId||row.id;
    if(lineages.has(lineage))fail("Hay correcciones incompatibles del mismo aporte");
    lineages.add(lineage);
    return row;
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
}
export function normalizeGoalPaused(value, fail = failDefault) {
  if (typeof value !== "boolean") fail("La pausa de la meta no es válida");
  return value;
}
/** No absent fields added to legacy JSON or old SQLite records. */
export function normalizeGoalMetadata(row, fail = failDefault) {
  const out = {};
  if (Object.hasOwn(row,"paused")) out.paused = normalizeGoalPaused(row.paused,fail);
  if (Object.hasOwn(row,"contributions")) out.contributions = normalizeGoalContributions(row.contributions,fail);
  return out;
}
export function applyGoalContribution(row, body, fail = failDefault, today = isoDate(new Date())) {
  if (!plain(body)) fail("Acción de aporte no válida");
  const operations=["addContribution","editContribution","removeContributionId"].filter(key=>Object.hasOwn(body,key));
  if(operations.length!==1)fail("Registra, corrige o quita un aporte en una sola acción");
  const operation=operations[0];
  const allowed=operation==="removeContributionId"?["removeContributionId","expectedContribution"]:[operation];
  if(Object.keys(body).length!==allowed.length||Object.keys(body).some(key=>!allowed.includes(key)))fail("Confirma únicamente el aporte elegido");
  const existing = normalizeGoalContributions(Object.hasOwn(row,"contributions") ? row.contributions : [], fail);
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  if (operation==="removeContributionId") {
    const expected=contribution(body.expectedContribution,fail);
    if(expected.id!==body.removeContributionId)fail("Identidad del aporte no válida");
    const current=existing.find(item=>item.id===expected.id);
    if(!current)return existing; // exact revocation retry
    if(!equal(current,expected))fail("El aporte cambió en otro lugar. Revisa el historial antes de quitarlo.");
    return existing.filter(item=>item.id!==expected.id);
  }
  if(operation==="editContribution"){
    if(!plain(body.editContribution)||Object.keys(body.editContribution).length!==2)fail("Corrección del aporte no válida");
    const expected=contribution(body.editContribution.expected,fail);
    const replacement=contribution(body.editContribution.next,fail,true);
    const lineageId=expected.lineageId||expected.id;
    if(replacement.id===expected.id||replacement.id===lineageId)fail("La corrección necesita una identidad nueva");
    if(!today||replacement.date>today)fail("Registra solo aportes o retiros ya realizados");
    const next={...replacement,lineageId,replaces:expected.id};
    const current=existing.find(item=>item.id===expected.id);
    const retry=existing.find(item=>item.id===next.id);
    if(!current&&retry&&equal(retry,next))return existing; // exact edit retry
    if(!current||!equal(current,expected)||retry)fail("El aporte cambió en otro lugar. Revisa el historial antes de corregirlo.");
    return normalizeGoalContributions(existing.map(item=>item.id===expected.id?next:item),fail);
  }
  const next = contribution(body.addContribution,fail,true);
  if (!today || next.date > today) fail("Registra solo aportes o retiros ya realizados");
  const duplicate = existing.find(item=>item.id===next.id);
  if (duplicate) {
    if (!equal(duplicate,next)) fail("La identidad del aporte ya pertenece a otro registro");
    return existing; // Reintento exacto, no duplica.
  }
  return normalizeGoalContributions([...existing,next],fail);
}

/** Read-only inspection of old/cloud data. Invalid, future and identity-
 * ambiguous records are disclosed and excluded, never replaced by zero. */
export function inspectGoalContributions(row,today) {
  const raw = row?.contributions;
  if (!Object.hasOwn(row||{},"contributions")) return {rows:[],pending:0,recorded:false};
  if (!Array.isArray(raw) || raw.length>GOAL_CONTRIBUTIONS_MAX) return {rows:[],pending:1,recorded:true};
  const counts=new Map(),lineages=new Map();
  for(const item of raw) if(typeof item?.id==="string"){
    counts.set(item.id,(counts.get(item.id)||0)+1);
    const lineage=item.lineageId||item.id;
    lineages.set(lineage,(lineages.get(lineage)||0)+1);
  }
  const rows=[];
  let pending=0;
  for(const item of raw){
    try {
      const itemClean=contribution(item,failDefault);
      if(counts.get(itemClean.id)!==1 || lineages.get(itemClean.lineageId||itemClean.id)!==1 || !today || itemClean.date>today) throw new Error("Aporte no confirmado");
      rows.push(itemClean);
    } catch {pending++;}
  }
  rows.sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  return {rows,pending,recorded:true};
}
function monthKey(today,offset) {
  const [y,m]=today.slice(0,7).split("-").map(Number);
  const date=new Date(Date.UTC(y,m-1+offset,1));
  return date.toISOString().slice(0,7);
}
function dayNumber(day) { return Date.parse(day+"T00:00:00Z")/DAY; }
function exactNet(rows) { return rows.reduce((sum,row)=>sum+BigInt(contributionCents(row.amount))*(row.kind==="deposit"?1n:-1n),0n); }

/** Estimate only when both of the two immediately preceding closed civil
 * months contain explicit records, net additions are positive, and the
 * remaining amount is confirmed. This is a labeled projection of recorded
 * contribution pace, not an assumed balance/return. */
export function goalContributionSummary(row, today, remaining, paused = false) {
  const history=inspectGoalContributions(row,today);
  let date;
  try {date=civilDate(today,failDefault);}catch{date=null;}
  if (!date) return {...history,total:null,monthly:[],estimate:null};
  const monthly=[-2,-1,0].map(offset=>{
    const month=monthKey(date,offset);
    const items=history.rows.filter(row=>row.date.startsWith(month+"-"));
    return {month,count:items.length,net:items.length?Number(exactNet(items))/100:null};
  });
  const total=history.rows.length?Number(exactNet(history.rows))/100:null;
  let estimate=null;
  const target=contributionCents(remaining);
  if (!paused && !history.pending && target!=null && monthly[0].count && monthly[1].count) {
    const previous=history.rows.filter(row=>row.date>=monthly[0].month+"-01"&&row.date<monthly[2].month+"-01");
    const net=exactNet(previous);
    const observationDays=dayNumber(monthly[2].month+"-01")-dayNumber(monthly[0].month+"-01");
    if(net>0n&&observationDays>0) {
      const days=(BigInt(target)*BigInt(observationDays)+net-1n)/net;
      // Extremely distant dates are not decision-useful; don't invent an
      // out-of-range date or imply a reliable decades-long constant pace.
      if(days>0n&&days<=3650n) {
        const projected=new Date((dayNumber(date)+Number(days))*DAY).toISOString().slice(0,10);
        estimate={date:projected,days:Number(days),net:Number(net)/100,observationDays,from:monthly[0].month,to:monthly[1].month};
      }
    }
  }
  return {...history,total,monthly,estimate};
}

/** Validate immutable identity even when an ordinary three-way merge
 * would shortcut because one or both sides match the shared base. */
export function assertGoalContributionIdentities(...histories) {
  const byId=new Map();
  for(const raw of histories){
    if(raw===undefined)continue;
    for(const row of normalizeGoalContributions(raw)){
      const before=byId.get(row.id);
      if(before&&JSON.stringify(before)!==JSON.stringify(row))
        throw new Error("Hay aportes con la misma identidad y datos distintos. Revisa el historial antes de sincronizar.");
      byId.set(row.id,row);
    }
  }
}
/** Immutable history records merge by lineage, preserving independent
 * deposits even when date and amount match. Divergent correction or
 * revocation of a single lineage blocks sync rather than double counting. */
export function mergeGoalContributions(base,local,remote) {
  assertGoalContributionIdentities(base,local,remote);
  const toMap=value=>new Map(normalizeGoalContributions(value??[]).map(row=>[row.lineageId||row.id,row]));
  const b=toMap(base),l=toMap(local),r=toMap(remote),out=[];
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  for(const id of new Set([...b.keys(),...l.keys(),...r.keys()])){
    const before=b.get(id),here=l.get(id),there=r.get(id);
    let next;
    if(equal(here,there))next=here;
    else if(equal(here,before))next=there;
    else if(equal(there,before))next=here;
    else throw new Error("Dos dispositivos corrigieron o quitaron el mismo aporte. Revisa ambas decisiones antes de sincronizar.");
    if(next)out.push(next);
  }
  return normalizeGoalContributions(out);
}
