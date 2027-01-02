import { txnDeletionResolver, txnDeletionPlan } from "./transferEvidence.js";
import { normalizeReviewEvents } from "../server/reconciliationReviews.js";
import { partialEntries } from "../server/partialPlanLinks.js";
import { normalizeOverdueApplied, overdueKey } from "./overdueApplied.js";
import { readAssistedMetadata } from "../server/assistedMetadata.js";

// Same persisted fields in both stores. Never compare derived UI summaries.
const FIELDS=["creationId","monthId","week","section","name","date","time","mood","amount","notes","paid","method","sortOrder","accountId","transferGroupId","transferLeg","transfer_group_id"];
const changed="Uno o más movimientos cambiaron. Revisa la selección; no se cambió nada.";
// Reconciliation can update bank evidence without changing any scalar ledger
// field. Snapshot the JSON value (including legacy shapes), independent of key
// order and without retaining a mutable reference to the selected row.
const jsonEvidence=raw=>raw==null?null:JSON.stringify(raw,(_key,value)=>value&&typeof value==="object"&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
export function batchTxnSnapshot(row,reviews=null,links=null){
  return [row.id,...FIELDS.map(k=>k==="paid"?Number(row[k]||0):row[k]??null),jsonEvidence(row.bank),jsonEvidence(reviews),jsonEvidence(links)];
}
// A duplicate decision or its reopening can change the meaning of a selected
// movement without touching that row. Include only events linked to its IDs;
// an unrelated review must never invalidate another selection.
function reviewEvidenceIndex(settings){
  const events=normalizeReviewEvents(settings?.reconciliationReviews);
  const index=new Map();
  for(const [id,event] of Object.entries(events).sort(([a],[b])=>a.localeCompare(b))){
    const ids=event.action==="reopen"?new Set(event.targets.flatMap(target=>events[target]?.ids||[])):event.ids;
    for(const txnId of ids||[]){
      if(!index.has(txnId))index.set(txnId,[]);
      index.get(txnId).push([id,event]);
    }
  }
  return index;
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const failDefault=(message, status=409)=>{throw Object.assign(Error(message),{status});};
// Reviewed writes yield to the browser and compare living same-origin peers
// before requiring the exact persisted target evidence.
export {yieldReviewedWriteTurn} from "./reviewedWriteFence.js";
const modernKey=row=>typeof row?.creationId==="string"&&/^[a-f0-9]{32}$/i.test(row.creationId)?row.creationId.toLowerCase():null;
// Paying a planned obligation or confirming a recurring occurrence may only
// change its linked record. A stale delete must not reopen that obligation.
// Keep the link and its financial context, not unrelated plan/recurrence rows.
function linkEvidenceIndex(relations,rows,settings){
  const index=new Map();
  const add=(id,evidence)=>{
    const key=Number(id);
    if(!Number.isSafeInteger(key)||key<=0)return;
    if(!index.has(key))index.set(key,[]);
    index.get(key).push(evidence);
  };
  for(const plan of relations?.plans||[]){
    const context=[plan.id,plan.creationId??null,plan.name??null,plan.section??null,plan.category??null,plan.amount??null,plan.dueDate??null,plan.dueTime??null,plan.accountId??null];
    if(plan.paidTxnId!=null)add(plan.paidTxnId,["plan",context,plan.paidTxnId,plan.paidDate??null]);
    for(const [eventId,event] of partialEntries(plan))if(event?.txnId!=null)add(event.txnId,["partial",context,eventId,event]);
  }
  for(const draft of relations?.recurringDrafts||[])if(draft?.txnId!=null)add(draft.txnId,["recurring",draft]);
  // A planned transfer can be confirmed or reopened independently of its
  // two actual legs. Snapshot the exact event and financial context on both.
  const assisted=readAssistedMetadata(settings?.assistedPlanning);
  for(const [id,transfer] of Object.entries(assisted?.transfers||{})){
    const context=[id,transfer.name,transfer.amount,transfer.dueDate,transfer.accountId,transfer.toAccountId,transfer.category??null,transfer.deleted===true];
    for(const [eventId,event] of Object.entries(transfer.links||{})){
      const evidence=["assisted-transfer",context,eventId,event];
      add(event.outId,evidence);add(event.inId,evidence);
    }
  }
  // A peer may reduce overdue months and attach the evidence to a ledger
  // payment after its selection. Preserve both modern and possible legacy
  // keys as evidence only, never infer or reconstruct months.
  const marks=new Map();
  for(const debt of relations?.debts||[]){
    const months=debt.overdueMonths==null||debt.overdueMonths===""?null:Math.trunc(Number(debt.overdueMonths));
    const context=[debt.id,debt.creationId??null,debt.name??null,debt.minPayment??null,months];
    for(const mark of normalizeOverdueApplied(debt.overdueApplied)||[]){
      if(!marks.has(mark.key))marks.set(mark.key,[]);
      marks.get(mark.key).push(["overdue",context,mark]);
    }
  }
  if(marks.size)for(const row of rows||[]){
    const legacy=Number.isSafeInteger(row.id)&&typeof row.date==="string"&&row.date? `i:${row.id}|${row.date}`:null;
    for(const key of new Set([overdueKey(row),legacy]))if(key)for(const entry of marks.get(key)||[])add(row.id,entry);
  }
  for(const entries of index.values())entries.sort((a,b)=>jsonEvidence(a).localeCompare(jsonEvidence(b)));
  return index;
}
export function batchSnapshotIndex(rows,settings={},relations={}){
  const byId=new Map(),duplicate=new Set(),creations=new Map();
  for(const row of rows||[]){
    if(byId.has(row.id))duplicate.add(row.id);
    byId.set(row.id,row);
    const key=modernKey(row);if(key)creations.set(key,(creations.get(key)||0)+1);
  }
  return {rows,byId,duplicate,creations,resolveDeletion:txnDeletionResolver(rows),reviews:reviewEvidenceIndex(settings),links:linkEvidenceIndex(relations,rows,settings)};
}
function uniqueTarget(index,id){
  const row=index.byId.get(id),key=modernKey(row);
  return Boolean(row&&!index.duplicate.has(id)&&(!key||index.creations.get(key)===1));
}

// A selected transfer represents both exact legs, when identifiable. An
// ambiguous transfer still goes through the existing atomic rejection path.
export function selectedTxnEvidence(index,id){
  if(!uniqueTarget(index,id))return null;
  const txn=index.byId.get(id);
  let targets=[id];
  if(txn.transferGroupId!=null||txn.transfer_group_id!=null||txn.section==="transferencia"){
    try{targets=index.resolveDeletion(txn,failDefault).ids;}catch{ /* existing write guard rejects ambiguity */ }
  }
  if(targets.some(target=>!uniqueTarget(index,target)))return null;
  return targets.slice().sort((a,b)=>a-b).map(target=>batchTxnSnapshot(index.byId.get(target),index.reviews.get(target)??null,index.links.get(target)??null));
}
export function selectionStillCurrent(records,index){
  const fresh=new Map();
  for(const [id,evidence] of records)if(equal(evidence,selectedTxnEvidence(index,id)))fresh.set(id,evidence);
  return fresh.size===records.size?records:fresh;
}
export function expectedTxnEvidence(records,ids){
  const out=new Map();
  for(const id of ids){
    const evidence=records.get(id);if(!evidence)failDefault(changed);
    for(const snapshot of evidence){if(out.has(snapshot[0])&&!equal(out.get(snapshot[0]),snapshot))failDefault(changed);out.set(snapshot[0],snapshot);}
  }
  return [...out.values()].sort((a,b)=>a[0]-b[0]);
}

// New UI always provides an expectation; older clients still work. Compare
// the exact requested targets INCLUDING the other leg, in the write transaction.
/** @param {any[]} txns
 * @param {number[]} ids
 * @param {unknown} expected
 * @param {(message:string,status?:number)=>void} [fail]
 * @param {any} [settings]
 * @param {any} [relations]
 */
export function requireBatchTxnEvidence(txns,ids,expected,fail=failDefault,settings={},relations={}){
  if(expected===undefined)return;
  if(!Array.isArray(expected))return fail(changed,409);
  // Preserve the first exact ID match (including duplicate rejection below)
  // without one complete ledger search per requested movement.
  const requested=new Set(ids),first=new Map();
  for(const row of txns)if(requested.has(row.id)&&!first.has(row.id)&&!Number.isNaN(row.id))first.set(row.id,row);
  const rows=ids.map(id=>first.get(id));
  if(rows.some(row=>!row))return fail(changed,409);
  const plan=txnDeletionPlan(txns,rows,(message,status)=>fail(message.replace("no se borró nada","no se cambió nada"),status));
  const targets=[...new Set(plan.flatMap(item=>item.ids))].sort((a,b)=>a-b);
  const index=batchSnapshotIndex(txns,settings,relations);
  if(targets.some(id=>!uniqueTarget(index,id)))return fail(changed,409);
  const actual=targets.map(id=>batchTxnSnapshot(index.byId.get(id),index.reviews.get(id)??null,index.links.get(id)??null));
  if(!equal(actual,expected))fail(changed,409);
}

// Sequential edits to independent fields of a modern ordinary movement
// need not discard a draft merely because the previous save changed another
// field. Only the explicitly reviewed field is changed; identity, links,
// bank/reconciliation evidence, financial context and transfer legs stay strict.
const independentFields=new Set(["amount","notes","method","time","mood"]);
function independentField(body){
  const keys=Object.keys(body||{}).filter(key=>key!=="expected");
  return keys.length===1&&independentFields.has(keys[0])?keys[0]:null;
}
export const reviewedPatchExpectation=(body,snapshot)=>independentField(body)?{mode:"independent-field",snapshot}:snapshot;
/**
 * @param {any[]} txns
 * @param {number} id
 * @param {any} body
 * @param {any} expected
 * @param {(message:string,status?:number)=>void} [fail]
 * @param {any} [settings]
 * @param {any} [relations]
 */
export function requireSinglePatchTxnEvidence(txns,id,body,expected,fail=failDefault,settings={},relations={}){
  if(expected===undefined||Array.isArray(expected))return requireBatchTxnEvidence(txns,[id],expected,fail,settings,relations);
  const field=independentField(body),proof=expected?.snapshot;
  if(expected?.mode!=="independent-field"||!field||!Array.isArray(proof)||!proof.length)return fail(changed,409);
  // A legacy or grouped movement has no safely independent target proof.
  const row=txns.find(r=>r.id===id),prior=proof[0];
  if(proof.length!==1||!Array.isArray(prior)||!row||!modernKey(row)||prior[0]!==id||prior[1]!==row.creationId||
    row.section==="transferencia"||row.transferGroupId!=null||row.transfer_group_id!=null){
    return requireBatchTxnEvidence(txns,[id],proof,fail,settings,relations);
  }
  const latest=batchTxnSnapshot(row),revised=prior.slice();
  for(const key of independentFields){
    if(key===field)continue;
    // An amount edit may preserve a concurrent note/method/time/mood. A
    // metadata edit may preserve a separately reviewed amount. Never rebase
    // account, category, date, paid status, identity, or relationship changes.
    const index=1+FIELDS.indexOf(key);
    revised[index]=latest[index];
  }
  return requireBatchTxnEvidence(txns,[id],[revised],fail,settings,relations);
}
