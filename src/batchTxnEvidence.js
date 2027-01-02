import { txnDeletionIdentity, txnDeletionPlan } from "./transferEvidence.js";

// Same persisted fields in both stores. Never compare derived UI summaries.
const FIELDS=["creationId","monthId","week","section","name","date","time","mood","amount","notes","paid","method","sortOrder","accountId","transferGroupId","transferLeg","transfer_group_id"];
const changed="Uno o más movimientos cambiaron. Revisa la selección; no se cambió nada.";
// Reconciliation can update bank evidence without changing any scalar ledger
// field. Snapshot the JSON value (including legacy shapes), independent of key
// order and without retaining a mutable reference to the selected row.
const bankEvidence=bank=>bank==null?null:JSON.stringify(bank,(_key,value)=>value&&typeof value==="object"&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
export function batchTxnSnapshot(row){
  return [row.id,...FIELDS.map(k=>k==="paid"?Number(row[k]||0):row[k]??null),bankEvidence(row.bank)];
}
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const failDefault=(message, status=409)=>{throw Object.assign(Error(message),{status});};
const modernKey=row=>typeof row?.creationId==="string"&&/^[a-f0-9]{32}$/i.test(row.creationId)?row.creationId.toLowerCase():null;
export function batchSnapshotIndex(rows){
  const byId=new Map(),duplicate=new Set(),creations=new Map();
  for(const row of rows||[]){
    if(byId.has(row.id))duplicate.add(row.id);
    byId.set(row.id,row);
    const key=modernKey(row);if(key)creations.set(key,(creations.get(key)||0)+1);
  }
  return {rows,byId,duplicate,creations};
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
    try{targets=txnDeletionIdentity(index.rows,txn,failDefault).ids;}catch{ /* existing write guard rejects ambiguity */ }
  }
  if(targets.some(target=>!uniqueTarget(index,target)))return null;
  return targets.slice().sort((a,b)=>a-b).map(target=>batchTxnSnapshot(index.byId.get(target)));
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
 */
export function requireBatchTxnEvidence(txns,ids,expected,fail=failDefault){
  if(expected===undefined)return;
  if(!Array.isArray(expected))return fail(changed,409);
  const rows=ids.map(id=>txns.find(row=>row.id===id));
  if(rows.some(row=>!row))return fail(changed,409);
  const plan=txnDeletionPlan(txns,rows,(message,status)=>fail(message.replace("no se borró nada","no se cambió nada"),status));
  const targets=[...new Set(plan.flatMap(item=>item.ids))].sort((a,b)=>a-b);
  const index=batchSnapshotIndex(txns);
  if(targets.some(id=>!uniqueTarget(index,id)))return fail(changed,409);
  const actual=targets.map(id=>batchTxnSnapshot(index.byId.get(id)));
  if(!equal(actual,expected))fail(changed,409);
}
