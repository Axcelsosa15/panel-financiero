/** Account-scoped activity, never a cash forecast. Ledger and pending plans
 * are independent sources. A possible overlap is marked, not merged/assigned. */
import { isTransfer } from "../server/reconciliationReviews.js";
import { reconciliationIndex } from "./reconciliation.js";
import { exactTransferCents, transferEvidenceGroups, transferEvidenceLookups, transferIdentityKey, verifiedTransferPair } from "./transferEvidence.js";
import { validDate, shiftDay } from "./financialMap.js";

const OUT = new Set(["fijo","variable","ahorro","deuda"]);
const flow = section => section === "ingreso" || OUT.has(section);
const present = v => v != null && v !== "";
const cents = v => {const n=exactTransferCents(v);return n!=null&&n>=0?n:null;};
const amount = v => cents(v)==null ? null : cents(v)/100;
const idOf = n => n == null ? null : String(n);
const normalize = text => String(text || "").trim().toLocaleLowerCase("es").normalize("NFD").replace(/\p{Diacritic}/gu,"");
const validTime = t => typeof t === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(t) ? t : null;
const meaningful = t => Boolean(t.name?.trim?.() || t.notes?.trim?.() || t.date || t.accountId!=null || present(t.amount));
const compareId = (a,b) => a.id.localeCompare(b.id,undefined,{numeric:true});
const dateSort = (a,b) => a.date.localeCompare(b.date);
function summarize(rows) {
  let income=0,expense=0,knownCount=0;
  for (const row of rows) {
    const n=cents(row.amount);
    if(n==null) continue;
    knownCount++;
    if(row.section==="ingreso") income+=n;
    else if(OUT.has(row.section)) expense+=n;
  }
  return {count:rows.length,knownCount,income:income/100,expense:expense/100,net:(income-expense)/100,unknownCount:rows.length-knownCount};
}
const overlapKey = row => row.amount==null || !normalize(row.name) ? null :
  JSON.stringify([normalize(row.name),row.date,row.section,cents(row.amount)]);

export function accountActivityDetails(state={}, {accountId=null,period="recent"}={}) {
  const future=period==="future";
  period=future?"future":"recent";
  const today=validDate(state.today)?state.today:null;
  const from=today?shiftDay(today,future?1:-6):null;
  const to=today?shiftDay(today,future?14:0):null;
  const rawAccounts=Array.isArray(state.accounts?.rows)?state.accounts.rows:[];
  const accountCounts=new Map();
  for(const a of rawAccounts){const key=transferIdentityKey(a?.id);if(key!=null)accountCounts.set(key,(accountCounts.get(key)||0)+1);}
  const ambiguousAccountCount=[...accountCounts.values()].filter(n=>n>1).length;
  const accounts=new Map(rawAccounts.filter(a=>Number.isSafeInteger(a?.id)&&a.id>0&&accountCounts.get(transferIdentityKey(a.id))===1).map(a=>[idOf(a.id),a]));
  const selected=idOf(accountId);
  const invalidAccount=selected!=null&&selected!=="unassigned"&&!accounts.has(selected);
  const inPeriod=date=>Boolean(from&&validDate(date)&&date>=from&&date<=to);
  const matches=row=>!invalidAccount&&(selected==null||(selected==="unassigned"?row.unassigned:row.accountIds.includes(selected)));
  const accountFields=id=>{
    const raw=idOf(id), candidate=accounts.get(raw), a=candidate?.id===id?candidate:null;
    return {accountId:a?.id??null,accountName:a?.name||(id!=null?"Cuenta por confirmar":"Sin cuenta"),accountKind:a?.kind||null,accountIds:a?[raw]:[],unassigned:!a};
  };
  const ledger=(Array.isArray(state.ledger)?state.ledger:[]).filter(m=>m?.month&&Array.isArray(m.transactions));
  const txns=ledger.flatMap(m=>m.transactions.filter(Boolean).map(t=>({...t,monthId:t.monthId??m.month.id})));
  const evidence=transferEvidenceLookups(rawAccounts,txns);
  const ambiguousTxn=t=>!Number.isSafeInteger(t.id)||t.id<=0||evidence.duplicateTxn(t);
  const recorded=txns.filter(t=>!isTransfer(t)&&flow(t.section)&&meaningful(t));
  // Equal-date reconciliation candidates necessarily lie within this date
  // window. Restrict pairwise matching to the 7/14-day period; retain explicit
  // pending confirmation conflicts even when the counterpart is outside it.
  const datedLedger=ledger.map(m=>({...m,transactions:m.transactions.filter(t=>t&&inPeriod(t.date))}));
  const planConflicts=(Array.isArray(state.planConfirmationConflicts)?state.planConfirmationConflicts:[]).filter(e=>Array.isArray(e?.ids));
  const findings=reconciliationIndex({...state,ledger:datedLedger,planConfirmationConflicts:planConflicts,accounts:{...state.accounts,rows:[...accounts.values()]}});
  const candidateIds=new Set([...findings.duplicateIds,...planConflicts.filter(e=>e.pending).flatMap(e=>e.ids)]);
  const bookRows=recorded.filter(t=>inPeriod(t.date)).map((t,index)=>{
    const ambiguous=ambiguousTxn(t);
    return {
    id:"txn:"+t.monthId+":"+t.id+(ambiguous?":review:"+index:""),source:"ledger",entityId:t.id,name:t.name||t.notes||"Movimiento sin concepto",
    date:t.date,time:validTime(t.time),section:t.section,amount:ambiguous?null:amount(t.amount),
    kind:future?"booked":"actual",...accountFields(t.accountId),
    href:!ambiguous&&t.monthId!=null&&t.id!=null?"#/mes/"+t.monthId+"#mov-"+t.id:"#/detalle",
    possibleDuplicate:ambiguous||candidateIds.has(t.id),possibleOverlap:false
  };});
  const planSource=Array.isArray(state.plans?.pending)?state.plans.pending:Array.isArray(state.plans?.rows)?state.plans.rows:[];
  const plans=planSource.filter(p=>p&&!p.paid&&p.paidTxnId==null&&flow(p.section));
  const countPlans=rows=>{const counts=new Map();for(const p of rows){const key=transferIdentityKey(p?.id);if(key!=null)counts.set(key,(counts.get(key)||0)+1);}return counts;};
  const planCounts=countPlans(planSource);
  // The full list can retain a paid row with the same legacy identity. The
  // pending view is a subset, not extra evidence to count twice.
  if(Array.isArray(state.plans?.rows))for(const [key,count] of countPlans(state.plans.rows))planCounts.set(key,Math.max(count,planCounts.get(key)||0));
  const futurePlans=future?plans.filter(p=>inPeriod(p.dueDate)).map((p,index)=>{
    const ambiguous=!Number.isSafeInteger(p.id)||p.id<=0||planCounts.get(transferIdentityKey(p.id))!==1 || p.paid_txn_id!=null;
    return {
    id:"plan:"+p.id+(ambiguous?":review:"+index:""),source:"plan",entityId:p.id,name:p.name||p.category||"Previsto sin concepto",
    date:p.dueDate,time:validTime(p.dueTime),section:p.section,amount:ambiguous?null:amount(p.amount),
    kind:"planned",...accountFields(p.accountId),href:!ambiguous&&p.id!=null?"#/metas#plan-"+p.id:"#/metas",
    possibleDuplicate:ambiguous,possibleOverlap:false
  };}):[];
  // Detect overlap without inventing a match or moving a plan to the ledger's
  // account. If both account IDs are known and different they are separate.
  const booksByKey=new Map();
  if(future)for(const row of bookRows){const key=overlapKey(row);if(key){if(!booksByKey.has(key))booksByKey.set(key,[]);booksByKey.get(key).push(row);}}
  for(const p of futurePlans){
    for(const b of booksByKey.get(overlapKey(p))||[]){
      if(p.accountId!=null&&b.accountId!=null&&idOf(p.accountId)!==idOf(b.accountId))continue;
      p.possibleOverlap=true;b.possibleOverlap=true;
    }
  }
  // One row per transfer group, not one per accounting leg. A malformed
  // transfer never contributes to either the income/expense or known transfer
  // subtotal; it remains visible and marked incomplete for review.
  const groups=transferEvidenceGroups(txns,isTransfer);
  const transferRows=[];
  let undatedTransferCount=0;
  for(const [groupId,legs] of groups){
    const out=legs.find(t=>t.transferLeg==="out"),inn=legs.find(t=>t.transferLeg==="in");
    // An inconsistent group is evidence in any window containing a leg.
    // Choosing only the outgoing date can hide a credit already recorded in
    // the selected window. A verified pair still has exactly one common date.
    const periodLeg=[out,inn,...legs].find(t=>t&&inPeriod(t.date));
    const date=periodLeg?.date;
    const datedLink=[periodLeg,out,inn,...legs].find(t=>t?.monthId!=null&&t?.id!=null&&inPeriod(t.date)&&!ambiguousTxn(t));
    const src=accountFields(out?.accountId),dst=accountFields(inn?.accountId);
    const accountIds=[...new Set(legs.flatMap(t=>accountFields(t.accountId).accountIds))];
    const pair=verifiedTransferPair(legs,{...evidence,validDate});
    const complete=pair!=null;
    const entityId=legs[0]?.transferGroupId??null;
    const row={id:"transfer:"+groupId,source:"transfer",entityId,
      name: (src.accountId!=null?src.accountName:"Sin origen")+" → "+(dst.accountId!=null?dst.accountName:"Sin destino"),
      date,time:validTime(periodLeg?.time),section:"transferencia",amount:pair?pair.amount/100:null,
      kind:"transfer",accountId:null,accountName:[src.accountName,dst.accountName].join(" → "),accountKind:null,accountIds,
      unassigned:!complete&&(!evidence.accountFor(out)||!evidence.accountFor(inn)),complete,
      href:datedLink?"#/mes/"+datedLink.monthId+"#mov-"+datedLink.id:"#/cuentas#transferencia",
      possibleDuplicate:false,possibleOverlap:false};
    if(!matches(row))continue;
    if(inPeriod(date))transferRows.push(row);
    if(legs.some(t=>!validDate(t.date)))undatedTransferCount++;
  }
  const visibleLedger=bookRows.filter(matches),visiblePlans=futurePlans.filter(matches);
  const rows=[...visibleLedger,...visiblePlans,...transferRows];
  const transferKnown=transferRows.filter(t=>t.amount!=null);
  const totals={ledger:summarize(visibleLedger),plans:summarize(visiblePlans),transfers:{count:transferRows.length,knownCount:transferKnown.length,
    amount:transferKnown.reduce((n,t)=>n+cents(t.amount),0)/100,unknownCount:transferRows.length-transferKnown.length}};
  const unassignedCount=rows.filter(r=>r.unassigned).length;
  const unknownCount=rows.filter(r=>r.amount==null).length;
  const duplicateCount=[...visibleLedger,...visiblePlans].filter(r=>r.possibleDuplicate).length;
  // Plan count describes matched planned records. For a chosen assigned
  // account, also surface overlap evidence against an unassigned plan.
  const overlapCount=futurePlans.filter(p=>p.possibleOverlap&&(matches(p)||
    (booksByKey.get(overlapKey(p))||[]).some(b=>matches(b)&&(p.accountId==null||b.accountId==null||idOf(p.accountId)===idOf(b.accountId))))).length;
  const undatedCount=recorded.filter(t=>!validDate(t.date)&&matches(accountFields(t.accountId))).length+
    (future?plans.filter(p=>!validDate(p.dueDate)&&matches(accountFields(p.accountId))).length:0)+undatedTransferCount;
  rows.sort((a,b)=>future?(dateSort(a,b)||(a.time||"99").localeCompare(b.time||"99")||compareId(a,b)):
    (-dateSort(a,b)||(b.time||"00").localeCompare(a.time||"00")||compareId(a,b)));
  return {accountId,period,from,to,count:rows.length,rows,totals,unassignedCount,unknownCount,
    duplicateCount,overlapCount,undatedCount,invalidAccount,ambiguousAccountCount,provisional:!today||invalidAccount||ambiguousAccountCount>0||unassignedCount>0||unknownCount>0||duplicateCount>0||overlapCount>0||undatedCount>0};
}
