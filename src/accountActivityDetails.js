/** Account-scoped activity, never a cash forecast. Ledger and pending plans
 * are independent sources. A possible overlap is marked, not merged/assigned. */
import { roundHalfAway } from "../server/finance.js";
import { isTransfer } from "../server/reconciliationReviews.js";
import { reconciliationFindings } from "./reconciliation.js";
import { validDate, shiftDay } from "./financialMap.js";

const OUT = new Set(["fijo","variable","ahorro","deuda"]);
const flow = section => section === "ingreso" || OUT.has(section);
const known = v => v != null && v !== "" && Number.isFinite(Number(v));
const cents = v => known(v) ? Math.round(roundHalfAway(Number(v),2)*100) : null;
const amount = v => cents(v)==null ? null : cents(v)/100;
const idOf = n => n == null ? null : String(n);
const normalize = text => String(text || "").trim().toLocaleLowerCase("es").normalize("NFD").replace(/\p{Diacritic}/gu,"");
const validTime = t => typeof t === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(t) ? t : null;
const meaningful = t => Boolean(t.name?.trim?.() || t.notes?.trim?.() || t.date || t.accountId!=null || known(t.amount));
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
  const accounts=new Map((Array.isArray(state.accounts?.rows)?state.accounts.rows:[]).filter(a=>a?.id!=null).map(a=>[idOf(a.id),a]));
  const selected=idOf(accountId);
  const invalidAccount=selected!=null&&selected!=="unassigned"&&!accounts.has(selected);
  const inPeriod=date=>Boolean(from&&validDate(date)&&date>=from&&date<=to);
  const matches=row=>!invalidAccount&&(selected==null||(selected==="unassigned"?row.unassigned:row.accountIds.includes(selected)));
  const accountFields=id=>{
    const raw=idOf(id), a=accounts.get(raw);
    return {accountId:a?.id??null,accountName:a?.name||"Sin cuenta",accountKind:a?.kind||null,accountIds:a?[raw]:[],unassigned:!a};
  };
  const ledger=(Array.isArray(state.ledger)?state.ledger:[]).filter(m=>m?.month&&Array.isArray(m.transactions));
  const txns=ledger.flatMap(m=>m.transactions.filter(Boolean).map(t=>({...t,monthId:t.monthId??m.month.id})));
  const recorded=txns.filter(t=>!isTransfer(t)&&flow(t.section)&&meaningful(t));
  // Equal-date reconciliation candidates necessarily lie within this date
  // window. Restrict pairwise matching to the 7/14-day period; retain explicit
  // pending confirmation conflicts even when the counterpart is outside it.
  const datedLedger=ledger.map(m=>({...m,transactions:m.transactions.filter(t=>t&&inPeriod(t.date))}));
  const findings=reconciliationFindings({...state,ledger:datedLedger,accounts:{...state.accounts,rows:[...accounts.values()]}});
  const candidateIds=new Set([...findings.duplicateIds,...(state.planConfirmationConflicts||[]).filter(e=>e.pending).flatMap(e=>e.ids||[])]);
  const bookRows=recorded.filter(t=>inPeriod(t.date)).map(t=>({
    id:"txn:"+t.monthId+":"+t.id,source:"ledger",entityId:t.id,name:t.name||t.notes||"Movimiento sin concepto",
    date:t.date,time:validTime(t.time),section:t.section,amount:amount(t.amount),
    kind:future?"booked":"actual",...accountFields(t.accountId),
    href:t.monthId!=null&&t.id!=null?"#/mes/"+t.monthId+"#mov-"+t.id:"#/detalle",
    possibleDuplicate:candidateIds.has(t.id),possibleOverlap:false
  }));
  const planSource=Array.isArray(state.plans?.pending)?state.plans.pending:Array.isArray(state.plans?.rows)?state.plans.rows:[];
  const plans=planSource.filter(p=>p&&!p.paid&&p.paidTxnId==null&&flow(p.section));
  const futurePlans=future?plans.filter(p=>inPeriod(p.dueDate)).map(p=>({
    id:"plan:"+p.id,source:"plan",entityId:p.id,name:p.name||p.category||"Previsto sin concepto",
    date:p.dueDate,time:validTime(p.dueTime),section:p.section,amount:amount(p.amount),
    kind:"planned",...accountFields(p.accountId),href:p.id!=null?"#/metas#plan-"+p.id:"#/metas",
    possibleDuplicate:false,possibleOverlap:false
  })):[];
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
  const groups=new Map();
  for(const t of txns.filter(isTransfer)){
    const key=t.transferGroupId==null?"orphan:"+t.monthId+":"+t.id:idOf(t.transferGroupId);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(t);
  }
  const transferRows=[];
  let undatedTransferCount=0;
  for(const [groupId,legs] of groups){
    const out=legs.find(t=>t.transferLeg==="out"),inn=legs.find(t=>t.transferLeg==="in");
    const date=validDate(out?.date)?out.date:validDate(inn?.date)?inn.date:legs.find(t=>validDate(t.date))?.date;
    const src=accountFields(out?.accountId),dst=accountFields(inn?.accountId);
    const accountIds=[...new Set(legs.map(t=>idOf(t.accountId)).filter(id=>accounts.has(id)))];
    const complete=legs.length===2&&!!out&&!!inn&&out.transferGroupId!=null&&src.accountId!=null&&dst.accountId!=null&&
      src.accountId!==dst.accountId&&validDate(out.date)&&out.date===inn.date&&cents(out.amount)!=null&&cents(out.amount)===cents(inn.amount);
    const row={id:"transfer:"+groupId,source:"transfer",entityId:out?.transferGroupId??inn?.transferGroupId??null,
      name: (src.accountId!=null?src.accountName:"Sin origen")+" → "+(dst.accountId!=null?dst.accountName:"Sin destino"),
      date,time:validTime(out?.time||inn?.time),section:"transferencia",amount:complete?amount(out.amount):null,
      kind:"transfer",accountId:null,accountName:[src.accountName,dst.accountName].join(" → "),accountKind:null,accountIds,
      unassigned:!complete&&(src.accountId==null||dst.accountId==null),complete,
      href:out?.monthId!=null&&out?.id!=null?"#/mes/"+out.monthId+"#mov-"+out.id:
        inn?.monthId!=null&&inn?.id!=null?"#/mes/"+inn.monthId+"#mov-"+inn.id:"#/cuentas#transferencia",
      possibleDuplicate:false,possibleOverlap:false};
    if(!matches(row))continue;
    if(inPeriod(date))transferRows.push(row);
    else if(!validDate(date))undatedTransferCount++;
  }
  const visibleLedger=bookRows.filter(matches),visiblePlans=futurePlans.filter(matches);
  const rows=[...visibleLedger,...visiblePlans,...transferRows];
  const transferKnown=transferRows.filter(t=>t.amount!=null);
  const totals={ledger:summarize(visibleLedger),plans:summarize(visiblePlans),transfers:{count:transferRows.length,knownCount:transferKnown.length,
    amount:transferKnown.reduce((n,t)=>n+cents(t.amount),0)/100,unknownCount:transferRows.length-transferKnown.length}};
  const unassignedCount=rows.filter(r=>r.unassigned).length;
  const unknownCount=rows.filter(r=>r.amount==null).length;
  const duplicateCount=visibleLedger.filter(r=>r.possibleDuplicate).length;
  // Plan count describes matched planned records. For a chosen assigned
  // account, also surface overlap evidence against an unassigned plan.
  const overlapCount=futurePlans.filter(p=>p.possibleOverlap&&(matches(p)||
    (booksByKey.get(overlapKey(p))||[]).some(b=>matches(b)&&(p.accountId==null||b.accountId==null||idOf(p.accountId)===idOf(b.accountId))))).length;
  const undatedCount=recorded.filter(t=>!validDate(t.date)&&matches(accountFields(t.accountId))).length+
    (future?plans.filter(p=>!validDate(p.dueDate)&&matches(accountFields(p.accountId))).length:0)+undatedTransferCount;
  rows.sort((a,b)=>future?(dateSort(a,b)||(a.time||"99").localeCompare(b.time||"99")||compareId(a,b)):
    (-dateSort(a,b)||(b.time||"00").localeCompare(a.time||"00")||compareId(a,b)));
  return {accountId,period,from,to,count:rows.length,rows:rows.slice(0,6),totals,unassignedCount,unknownCount,
    duplicateCount,overlapCount,undatedCount,invalidAccount,provisional:!today||invalidAccount||unassignedCount>0||unknownCount>0||duplicateCount>0||overlapCount>0||undatedCount>0};
}
