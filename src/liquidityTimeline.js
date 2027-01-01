/** Daily cash forecast using the same account deltas and starting balances as Mapa financiero.
 * All arithmetic is in cents. No write or implied bank balance, no credit-card cash. */
import { accountDelta, buildCalendarEvents, projectAccounts, shiftDay, validDate } from "./financialMap.js";
import { nextPaydayReference } from "./paydayReference.js";
import { buildCashForecast, recurringReadExposure } from "./cashForecast.js";
const cents = value => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Math.round(Number(value)*100);
const dollars = n => n == null ? null : n / 100;
const id = x => String(x);
const clock = x => typeof x === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(x) ? x.slice(0,5) + (x.length === 5 ? ":00" : x.slice(5)) : null;
const sum = items => items.reduce((a,b)=>a+b,0);
const orderTime = (time,delta) => time == null ? (delta<0 ? -1 : 86400) : time.split(":").reduce((acc,x)=>acc*60+Number(x),0);
const pending = p => !p.paid && p.paidTxnId == null;
const deltaFor = (event, ids) => sum([...event.deltas].filter(([key])=>ids.has(key)).map(([,v])=>v));
const incomeFor = (event, ids) => sum([...event.incomes].filter(([key])=>ids.has(key)).map(([,v])=>v));

/** Unknown hours: debit before timed events, credit after; same-time debits first.
 * Internal transfer legs from a verified pair are atomic. Each account's minimum
 * is a separate conservative ordering, not necessarily simultaneous. */
function simulate(events, start, ids) {
  const ordered = events.map(e=>({ ...e, delta:deltaFor(e,ids), income:incomeFor(e,ids) })).filter(e=>e.delta !== 0 || e.income > 0)
    .sort((a,b)=>orderTime(a.time,a.delta)-orderTime(b.time,b.delta) || (a.delta<0?0:1)-(b.delta<0?0:1) || a.key.localeCompare(b.key));
  let balance=start, low=start, incoming=0, outgoing=0, nextIncome=null;
  for(const e of ordered) {
    if(!nextIncome && e.income>0) nextIncome={name:e.name,amount:dollars(e.income),time:e.time,kind:e.kind,before:dollars(balance),minBefore:dollars(low)};
    if (balance != null) { balance+=e.delta; low=Math.min(low,balance); }
    if(e.delta>0) incoming+=e.delta; else outgoing-=e.delta;
  }
  return {close:balance,low,incoming,outgoing,nextIncome};
}

/** Horizon covers today + days-1, always independent of the calendar period.
 * Future booked items are already in the all-date ledger balance; remove them
 * from the baseline once, then reintroduce them on their dated day. */
export function buildLiquidityTimeline(state, days = 14, selected = "all") {
  const length = Math.min(90, Math.max(1, Number.isFinite(Number(days)) ? Math.round(Number(days)) : 14));
  const today=state.today, horizon=shiftDay(today,length-1);
  const projection=projectAccounts(state,horizon);
  const balances=projection.accounts.filter(a=>a.kind!=="tarjeta");
  const accounts=new Map(balances.map(a=>[id(a.id),a]));
  const focus=accounts.has(id(selected)) ? id(selected) : "all";
  const ids=new Set(focus==="all" ? [...accounts.keys()] : [focus]);
  const byDate=new Map();
  const completeTransfers=new Set(buildCalendarEvents(state).filter(e=>e.kind==="transfer" && e.complete).map(e=>id(e.entityId)));
  const excluded={unassigned:0,unassignedOut:0,unassignedIn:0,unknownAmount:0,undated:0,overdue:0,overdueOut:0,due:0,dueOut:0,dueUnknown:0,incompleteTransfer:0};
  function add({key,date,time,name,kind,txn,accountId,amount}) {
    let bucket=byDate.get(date); if(!bucket){bucket=new Map();byDate.set(date,bucket);}
    let event=bucket.get(key);
    if(!event){event={key,date,time:clock(time),name,kind,deltas:new Map(),incomes:new Map()};bucket.set(key,event);}
    else if(event.time!==clock(time)) event.time=null;
    const account=accounts.get(id(accountId)); if(!account)return;
    const accountKey=id(accountId);
    event.deltas.set(accountKey,(event.deltas.get(accountKey)||0)+accountDelta(account,txn));
    if(txn.section==="ingreso" && txn.transferGroupId==null && amount>0)
      event.incomes.set(accountKey,(event.incomes.get(accountKey)||0)+amount);
  }
  function trackUnassigned(txn,amount) {
    excluded.unassigned++;
    if(txn.section==="ingreso") excluded.unassignedIn+=Math.max(0,amount||0);
    else if(["fijo","variable","ahorro","deuda"].includes(txn.section)) excluded.unassignedOut+=Math.max(0,amount||0);
  }
  const allAccountIds=new Set((state.accounts?.rows||[]).map(a=>id(a.id)));
  for(const month of state.ledger||[]) for(const txn of month.transactions||[]) {
    const amount=cents(txn.amount);
    if (!validDate(txn.date) || txn.date<=today || txn.date>horizon) continue;
    if(amount==null){excluded.unknownAmount++;continue;}
    if(!allAccountIds.has(id(txn.accountId))){trackUnassigned(txn,amount);continue;}
    const transfer=txn.transferGroupId!=null || txn.section==="transferencia";
    const complete=transfer && completeTransfers.has(id(txn.transferGroupId));
    if(transfer && !complete)excluded.incompleteTransfer++;
    add({key:complete?"transfer:"+txn.transferGroupId:"txn:"+month.month?.id+":"+txn.id,date:txn.date,time:txn.time,name:txn.name||"Movimiento registrado",kind:"booked",txn,accountId:txn.accountId,amount});
  }
  for(const plan of state.plans?.pending||[]) {
    if(!pending(plan))continue;
    const amount=cents(plan.amount);
    if(!validDate(plan.dueDate)){excluded.undated++;continue;}
    if(plan.dueDate<today){excluded.overdue++;if(plan.section!=="ingreso")excluded.overdueOut+=Math.max(0,amount||0);continue;}
    if(plan.dueDate>horizon)continue;
    if(amount==null){excluded.unknownAmount++;continue;}
    if(!allAccountIds.has(id(plan.accountId))){trackUnassigned(plan,amount);continue;}
    add({key:"plan:"+plan.id,date:plan.dueDate,time:plan.dueTime,name:plan.name||plan.category||"Previsto",kind:"planned",txn:plan,accountId:plan.accountId,amount});
  }
  for(const due of state.upcoming?.dueRows||state.upcoming?.rows||[]) {
    const amount=cents(due.remaining);
    if(due.status==="Pagado ✓" || (amount!=null && amount<=0) || !validDate(due.date) || due.date>horizon)continue;
    excluded.due++;
    if(amount==null)excluded.dueUnknown++;else excluded.dueOut+=amount;
  }
  // Recurrentes are not transactions or contractual dues. Only the
  // independent, known liquid exposure is an extra dated scenario debit;
  // canonical overlaps (including excluded due slots) remain separate.
  const exposure=recurringReadExposure(state,length);
  const recurringRows=exposure.rows.map(row=>{
    if(!(row.reserveCents>0))return row;
    const account=accounts.get(id(row.accountId));
    if(!account||!["banco","efectivo"].includes(account.kind))return {...row,reserveCents:null};
    const txn={section:row.section,amount:row.reserveCents/100};
    add({key:"recurring:"+row.key,date:row.date,time:null,name:row.name,kind:"recurring",txn,accountId:row.accountId,amount:row.reserveCents});
    return row;
  });
  const scopedRecurring=recurringRows.filter(row=>focus==="all"||id(row.accountId)===focus);
  const recurringIssues=exposure.issues.filter(issue=>focus==="all"||scopedRecurring.some(row=>row.ruleId===issue.ruleId&&(issue.date==null||row.date===issue.date)));
  const recurring=scopedRecurring.length||recurringIssues.length?{
    rows:scopedRecurring,issues:recurringIssues,additionalOut:dollars(sum(scopedRecurring.map(row=>row.reserveCents??0))),
    readOnly:true,provisional:true
  }:null;
  const scopedBalances=balances.filter(a=>ids.has(a.id));
  const unknownAccounts=scopedBalances.filter(a=>a.current==null).map(({id,name})=>({id,name}));
  const provisionalTransfers=focus==="all"?projection.unverifiedTransferLedger:sum(scopedBalances.map(a=>a.unverifiedTransferLedger));
  const provisional=scopedBalances.some(a=>a.provisional)||provisionalTransfers>0||Boolean(recurring);
  let pool=unknownAccounts.length ? null : sum(scopedBalances.map(a=>cents(a.current)));
  const start=pool, perAccount=new Map(balances.map(a=>[a.id,cents(a.current)]));
  const rows=[]; let nextIncome=null, minimum=pool, minimumDate=pool == null ? null : today, beforeIncome=pool;
  let firstDeficit=null, firstAccountDeficit=null;
  for(let i=0;i<length;i++) {
    const date=shiftDay(today,i), events=[...(byDate.get(date)?.values()||[])];
    const opening=pool;
    const scoped=simulate(events,opening,ids);pool=scoped.close;
    if(scoped.low!=null && scoped.low<minimum){minimum=scoped.low;minimumDate=date;}
    if(!nextIncome){
      if(scoped.nextIncome){if(beforeIncome!=null)beforeIncome=Math.min(beforeIncome,cents(scoped.nextIncome.minBefore));nextIncome={...scoped.nextIncome,date};}
      else if(beforeIncome!=null)beforeIncome=Math.min(beforeIncome,scoped.low);
    }
    if(!firstDeficit && scoped.low!=null && scoped.low<0)firstDeficit=date;
    const risks=[];
    for(const [accountId,balance] of perAccount){
      const result=simulate(events,balance,new Set([accountId]));
      perAccount.set(accountId,result.close);
      if(ids.has(accountId)&&result.low!=null&&result.low<0)risks.push({id:accountId,name:accounts.get(accountId).name,minimum:dollars(result.low),closing:dollars(result.close)});
    }
    if(!firstAccountDeficit && risks.length)firstAccountDeficit={date,accounts:risks};
    rows.push({date,opening:dollars(opening),closing:dollars(pool),minimum:dollars(scoped.low),incoming:dollars(scoped.incoming),outgoing:dollars(scoped.outgoing),risks,events:events.filter(e=>deltaFor(e,ids)!==0 || [...e.deltas.keys()].some(a=>ids.has(a))).length,
      income:scoped.nextIncome,unknownTime:events.some(e=>!e.time && (deltaFor(e,ids)!==0 || [...e.deltas.keys()].some(a=>ids.has(a))))});
  }
  const nextFriday=nextPaydayReference(today);
  return {today,horizon,focus,unknownAccounts,provisional,provisionalTransfers,...(recurring?{recurring}:{}),accounts:balances.map(({id,name})=>({id,name})),rows,start:dollars(start),closing:dollars(pool),minimum:dollars(minimum),minimumDate,firstDeficit,firstAccountDeficit,nextIncome,nextFriday,minBeforeIncome:dollars(beforeIncome),
    excluded:{...excluded,unassignedOut:dollars(excluded.unassignedOut),unassignedIn:dollars(excluded.unassignedIn),overdueOut:dollars(excluded.overdueOut),dueOut:dollars(excluded.dueOut)}};
}

/** Consolidated 30/60/90 cash forecast. Account-level daily rows stay in
 * buildLiquidityTimeline; this view answers when the pooled balance drops
 * below the protected minimum. Read-only. */
export function liquidityCashForecast(state, days = 30, weekly, nextNet) {
  return buildCashForecast(state, { days, weekly, nextNet });
}
