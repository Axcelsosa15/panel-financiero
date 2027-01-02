import assert from "node:assert/strict";
import { paycheckDefaults, planPaycheck, paycheckCashSchedule } from "../src/paycheck.js";
import { compute } from "./finance.js";
import { captureRecurring, occurrenceIdentity, proposeDrafts, confirmDraft, skipDraft } from "./recurring.js";
import { buildLiquidityTimeline } from "../src/liquidityTimeline.js";
import { pagosFijos } from "../src/simple/pagosFijos.js";
import { recurringViewRows } from "../src/recurringViews.js";
import { buildCalendarEvents, periodSummary, filterCalendarEvents } from "../src/financialMap.js";
import { calendarDueContext, calendarMoveRequest } from "../src/calendarMove.js";
import { recurringForecastExposure } from "../src/recurringForecast.js";
import { buildCashForecast, forecastUntilPayday } from "../src/cashForecast.js";

const today=new Date(2026,11,30,12);
const date="2027-01-05";
function fixture(){
  const model={
    household:{id:1,name:"QA"},settings:{monthChoice:"AUTO",extraPayment:null,strategy:"Avalancha",windowDays:1,emergencyFund:null,paycheck:{net:0,weekly:0}},
    months:[{id:1,year:2026,month:12,kind:"plan",label:"Dic-2026",sortOrder:1}],
    accounts:[{id:1,kind:"banco",openingBalance:1250,name:"Banco",sortOrder:1},{id:2,kind:"tarjeta",openingBalance:0,name:"Crédito",sortOrder:2},{id:3,kind:"efectivo",openingBalance:0,name:"Caja",sortOrder:3}],
    budgetLines:[],debts:[],debtPayments:[],manualPayments:[],
    txns:[{id:1,monthId:1,week:1,section:"fijo",name:"Vivienda",amount:450,date:"2026-12-05",accountId:1,paid:1,sortOrder:1}],
    categories:[],investments:[],investmentAccounts:[],investmentGoals:[],savings:[],propFirms:[],plans:[]};
  Object.assign(model,captureRecurring([],[],"monthly",model.txns[0]));
  return model;
}
const stateOf=(model,t=today)=>({...compute(model,t),settings:model.settings,recurring:model.recurring,recurringDrafts:model.recurringDrafts});
const reserve=(model,coverage=[],days=30)=>recurringForecastExposure(stateOf(model),days,coverage);
const target=(model,coverage=[])=>reserve(model,coverage).rows.find(r=>r.date===date);
const attachMonth=model=>model.months.push({id:2,year:2027,month:1,kind:"plan",label:"Ene-2027",sortOrder:2});
const fixed={key:"fixed:1:jan",source:"fixed",section:"fijo",name:"Vivienda",date,amount:450};
const plan={...fixed,key:"plan:1",source:"plan",accountId:1};
const booked={...plan,key:"booked:1",source:"booked"};

{
  const model=fixture(),before=JSON.stringify(model),state=stateOf(model);
  // The original AUD-019 fixture, using the actual capture and compute paths.
  const cash=buildCashForecast(state,{days:30,weekly:"0"});
  assert.equal(cash.start,800);
  const v=recurringForecastExposure(state,30);
  assert.equal(v.rows.length,1);
  assert.equal(v.rows[0].date,date);
  assert.equal(v.rows[0].cents,45000);
  assert.equal(v.reserveCents,45000);
  assert.equal(v.rows[0].status,"por-confirmar");
  assert.equal(v.rows[0].key,occurrenceIdentity(model.recurring[0],date,"draft"));
  assert.equal(v.readOnly,true);
  assert.equal(v.provisional,true);
  assert.equal(cash.start-v.reserveCents/100,350);
  assert.deepEqual(recurringForecastExposure(state,1).rows,[]);
  assert.equal(recurringForecastExposure(state,90).rows.length,3);
  assert.equal(JSON.stringify(model),before);
  assert.equal(model.months.length,1);
  assert.equal(model.recurringDrafts.length,1);
  assert.equal(model.txns.length,1);
  const onFirst=recurringForecastExposure(stateOf(model,new Date(2026,11,5,12)),1);
  assert.deepEqual(onFirst.rows,[]);
  assert.ok(onFirst.excluded.some(e=>e.reason==="confirmed"&&e.date==="2026-12-05"),"first real capture has a unique link, even without a deterministic txn ID");
}

{
  // Existing coverage is ONE canonical reserve, not every source alias.
  const model=fixture();
  for(const source of [fixed,plan,booked]){
    const v=reserve(model,[source]);
    assert.equal(v.reserveCents,0);
    assert.equal(v.rows[0].cents,45000);
    assert.equal(v.rows[0].overlap.key,source.key);
    assert.equal(v.rows[0].status,"por-confirmar");
    assert.ok(v.issues.some(i=>i.reason==="possible-overlap"));
  }
  for(const difference of [{date:"2027-01-06"},{name:"Vivienda distinta"},{section:"variable"},{amount:449.99},{accountId:3}]){
    assert.equal(reserve(model,[{...plan,...difference}]).reserveCents,45000);
  }
  assert.equal(reserve(model,[plan,{...plan}]).reserveCents,45000,"duplicate coverage identity is not proof");
  model.recurring.push({...model.recurring[0],id:2,creationId:"12345678123456781234567812345678"});
  const twice=reserve(model,[fixed]);
  assert.equal(twice.rows.length,2);
  assert.equal(twice.reserveCents,45000,"one canonical reserve covers at most one distinct occurrence");
  assert.equal(twice.rows.filter(r=>r.overlap).length,1);
  assert.equal(reserve(model).reserveCents,90000,"homonymous occurrences are independent");
  model.recurring[1].creationId=model.recurring[0].creationId;
  assert.equal(reserve(model).rows.length,0);
  assert.equal(reserve(model).issues.filter(i=>i.reason==="invalid-rule").length,2);
}
{
  // The actual draft/confirm/skip methods govern exact occurrence identity.
  const model=fixture();attachMonth(model);assert.equal(proposeDrafts(model,2),1);
  const d=model.recurringDrafts.find(r=>r.date===date);
  assert.equal(target(model).draftId,d.id);
  assert.equal(reserve(model).reserveCents,45000);
  const pending=structuredClone(model);
  const txn=confirmDraft(model,d.id);
  assert.equal(reserve(model).reserveCents,0);
  assert.ok(reserve(model).excluded.some(e=>e.date===date&&e.reason==="booked"));
  model.recurringDrafts=model.recurringDrafts.filter(d=>d.date!==date);
  assert.equal(reserve(model).reserveCents,0,"stable booked identity survives missing draft");
  assert.equal(model.txns.at(-1).creationId,txn.creationId);
  skipDraft(pending,d.id);
  assert.equal(reserve(pending).reserveCents,0);
  assert.ok(reserve(pending).excluded.some(e=>e.reason==="skipped"));
  pending.recurringDrafts.at(-1).txnId=88;
  assert.equal(reserve(pending).reserveCents,45000,"malformed skipped cannot suppress exposure");
  pending.recurringDrafts.at(-1).txnId=null;
  pending.recurringDrafts.push({...pending.recurringDrafts.at(-1),id:3});
  assert.equal(reserve(pending).reserveCents,45000,"duplicate skipped evidence is ambiguous");
  assert.ok(reserve(pending).issues.some(e=>e.reason==="draft-identity"));
}
{
  const model=fixture();attachMonth(model);proposeDrafts(model,2);
  const d=model.recurringDrafts.at(-1);
  d.status="confirmed";d.txnId=88;
  assert.equal(reserve(model).reserveCents,45000);
  assert.ok(reserve(model).issues.some(e=>e.reason==="confirmed-without-evidence"));
  model.txns.push({...model.txns[0],id:88,monthId:2,date,paid:1});
  assert.equal(reserve(model).reserveCents,0,"explicit unique legacy linkage proves confirmation");
  model.txns.at(-1).date="2027-01-06";
  assert.equal(reserve(model).reserveCents,45000,"moved confirmed payment is conflict, not exact occurrence");
  model.txns.at(-1).date=date;
  model.recurring.push({...model.recurring[0],id:2,creationId:"12345678123456781234567812345678"});
  model.recurringDrafts.push({...d,id:3,recurringId:2,creationId:occurrenceIdentity(model.recurring[1],date,"draft")});
  assert.equal(reserve(model).reserveCents,90000,"same linked booked row cannot certify two occurrences");
}
{
  const model=fixture();attachMonth(model);proposeDrafts(model,2);
  const draft=model.recurringDrafts.at(-1);
  draft.amount=455.01; // pending actual snapshot can have an explicit amount different from rule
  assert.equal(target(model).cents,45501);
  assert.equal(target(model,[fixed]).reserveCents,45501);
  assert.equal(target(model,[{...fixed,amount:455.01}]).reserveCents,0);
}
{
  const model=fixture();model.recurring[0].accountId=2;
  assert.equal(target(model).reserveCents,0,"card purchase is not a bank debit");
  assert.ok(reserve(model).excluded.some(e=>e.reason==="non-liquid"));
  model.recurring[0].accountId=null;
  assert.equal(target(model).reserveCents,null,"unknown account is not known zero");
  assert.ok(reserve(model).issues.some(e=>e.reason==="unknown-account"));
  model.recurring[0].accountId=1;model.accounts.push({...model.accounts[0]});
  assert.equal(target(model).reserveCents,null,"ambiguous account must stay unknown");
}
{
  const model=fixture();
  for(const amount of ["450",450.001,0,-450,NaN,Infinity]){
    model.recurring[0].amount=amount;
    assert.equal(reserve(model).rows.length,0);
    assert.ok(reserve(model).issues.some(e=>e.reason==="invalid-rule"));
  }
  model.recurring[0].amount=450;
  model.recurring[0].section="ingreso";
  assert.equal(reserve(model).reserveCents,0,"unconfirmed recurring income never credits cash");
  model.recurring[0].section="fijo";
  model.recurring[0].active=false;
  assert.equal(reserve(model).rows.length,0);
  model.recurring[0].active=true;model.recurring[0].kind="template";
  assert.equal(reserve(model).rows.length,0);
}
{
  const model=fixture();
  const rule=model.recurring[0];
  rule.startDate="2026-12-31";rule.dayOfMonth=31;
  assert.deepEqual(reserve(model,[],90).rows.map(r=>r.date),["2026-12-31","2027-01-31","2027-02-28"]);
  rule.startDate="2027-01-01";rule.cadence="weekly";
  assert.deepEqual(reserve(model).rows.map(r=>r.date),["2027-01-01","2027-01-08","2027-01-15","2027-01-22"]);
  rule.cadence="biweekly";
  assert.deepEqual(reserve(model).rows.map(r=>r.date),["2027-01-01","2027-01-15"]);
}
console.log("PASS AUD-019 recurring projection: exact identities, distinct occurrences, one-to-one canonical coverage, actual confirmations/skips, bounded civil dates, account evidence, no writes");

// Long-horizon integration: this used to overstate cash by $450 for Jan 5.
{
  const model=fixture(),state=stateOf(model),before=JSON.stringify(state);
  const cash=buildCashForecast(state,{days:30,weekly:"0"});
  assert.equal(cash.start,800);
  assert.equal(cash.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(cash.rows.find(r=>r.date===date).closing,350);
  assert.equal(cash.minimum,350);
  assert.equal(cash.provisional,true);
  assert.ok(cash.rows.find(r=>r.date===date).items.some(i=>i.kind==="recurring"&&i.amount===450));
  assert.equal(cash.recurringExposure.rows.find(r=>r.date===date).reserveCents,45000);
  assert.deepEqual(cash.horizons.map(h=>h.closing),[350,-100,-550]);
  for(const days of [30,60,90]){
    const f=buildCashForecast(state,{days,weekly:"0"});
    assert.equal(f.closing,800-days/30*450);
  }
  assert.equal(JSON.stringify(state),before);
  assert.equal(model.recurringDrafts.length,1);
  const input={...paycheckDefaults(state),net:"0",weekly:"0",floor:"0",essentials:"0",extra:"0"};
  const legacy={...state,recurring:[],recurringDrafts:[]};
  assert.deepEqual(planPaycheck(state,input),planPaycheck(legacy,input));
  assert.deepEqual(buildCashForecast(state,{days:30,matchPaycheck:true,paycheckInput:input}),buildCashForecast(legacy,{days:30,matchPaycheck:true,paycheckInput:input}));
  assert.equal(forecastUntilPayday(state,input).match,true);
}
{
  // $450 contractual, $100 booked against it, $450 explicit plan already
  // matched against the same fixed bill: recurring is one further source,
  // not a fourth independent reservation.
  const model=fixture();attachMonth(model);
  model.budgetLines=[{id:1,group:"fijo",name:"Vivienda",monthlyAmount:450,dueDay:5,sortOrder:1}];
  model.plans=[{id:21,name:"Vivienda",section:"fijo",amount:450,dueDate:date,accountId:1,sortOrder:1}];
  model.txns.push({...model.txns[0],id:31,monthId:2,date,amount:100});
  const state=stateOf(model),before=JSON.stringify(state);
  const cash=buildCashForecast(state,{days:30,weekly:"0"});
  assert.equal(cash.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(cash.closing,350);
  assert.equal(cash.recurringExposure.rows.find(r=>r.date===date).reserveCents,0);
  assert.equal(cash.recurringExposure.rows.find(r=>r.date===date).overlap.source,"fixed");
  assert.ok(cash.warnings.some(w=>w.includes("Coincidencia")||w.includes("coincidencia")));
  assert.equal(JSON.stringify(state),before);
  model.recurring.push({...model.recurring[0],id:2,creationId:"12345678123456781234567812345678"});
  const twice=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(twice.rows.find(r=>r.date===date).outgoing,900,"a single existing reserve covers at most one distinct recurring rule");
  assert.equal(twice.recurringExposure.rows.filter(r=>r.date===date&&r.overlap).length,1);
}
{
  const model=fixture();attachMonth(model);
  model.txns.push({...model.txns[0],id:31,monthId:2,date,amount:450});
  let f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(f.recurringExposure.rows.find(r=>r.date===date).overlap.source,"booked");
  model.txns.at(-1).accountId=3;
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,900);
  model.txns.at(-1).accountId=1;model.txns.at(-1).date="2027-01-06";
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,450);assert.equal(f.rows.find(r=>r.date==="2027-01-06").outgoing,450);
  model.txns.pop();model.plans=[{id:20,name:"Vivienda",section:"fijo",amount:450,dueDate:date,accountId:1,sortOrder:1}];
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(f.recurringExposure.rows.find(r=>r.date===date).overlap.source,"plan");
  model.plans[0].accountId=3;
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,900);
}
{
  const model=fixture();model.recurring[0].accountId=null;
  let f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.closing,800);
  assert.equal(f.provisional,true);
  assert.equal(f.recurringExposure.rows.find(r=>r.date===date).reserveCents,null);
  model.recurring[0].accountId=2;
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.closing,800);
  model.recurring[0].accountId=1;model.recurring[0].section="ingreso";
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.closing,800);
  assert.equal(f.rows.find(r=>r.date===date).incoming,0);
}
console.log("PASS AUD-019 long cash forecast: 30/60/90, one canonical reserve, distinct accounts/dates, no writes, exact Cheque parity");

{
  const model=fixture();attachMonth(model);
  model.budgetLines=[{id:1,group:"fijo",name:"Vivienda",monthlyAmount:450,dueDay:5,sortOrder:1}];
  model.txns.push({...model.txns[0],id:31,monthId:2,date,amount:600});
  const second={...model.recurring[0],id:2,creationId:"12345678123456781234567812345678",amount:150};
  model.recurring.push(second);
  const state=stateOf(model),old=paycheckCashSchedule(state),withCoverage=paycheckCashSchedule(state,{includeRecurringCoverage:true});
  assert.deepEqual(withCoverage.events,old.events);
  assert.deepEqual(withCoverage.warnings,old.warnings);
  const coverage=withCoverage.recurringCoverage.filter(r=>r.date===date);
  assert.deepEqual(coverage.map(r=>[r.source,r.amount,r.accountId]),[["fixed",450,1],["booked",150,1]],"full slot plus only independent booked remainder");
  let f=buildCashForecast(state,{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,600);
  assert.equal(f.recurringExposure.rows.filter(r=>r.date===date&&r.overlap).length,2);
  model.recurring.pop();
  model.plans=[{id:21,name:"Vivienda",section:"fijo",amount:450,dueDate:date,accountId:3,sortOrder:1}];
  model.txns.at(-1).amount=100;
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,900,"matched explicit plan account cannot hide a distinct account recurrence");
  model.txns.at(-1).amount=450;
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,900,"conflicting full booked and explicit plan account does not certify coverage");
  assert.ok(f.warnings.some(w=>w.includes("cuentas distintas")));
  model.plans[0].accountId=1;
  f=buildCashForecast(stateOf(model),{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(f.recurringExposure.rows.find(r=>r.date===date).overlap.matchedPlanId,21);
}
{
  const model=fixture();attachMonth(model);
  model.budgetLines=[{id:1,group:"fijo",name:"Vivienda",monthlyAmount:450,dueDay:20,sortOrder:1,
    plan:{repeat:true,parts:[{date:"2026-12-05",amount:200},{date:"2026-12-20",amount:250}]}}];
  model.recurring[0].amount=200;
  model.txns.push({...model.txns[0],id:31,monthId:2,date,amount:50});
  model.plans=[{id:21,name:"Vivienda",section:"fijo",amount:200,dueDate:date,accountId:1,sortOrder:1}];
  const state=stateOf(model),f=buildCashForecast(state,{days:30,weekly:"0"});
  assert.equal(f.rows.find(r=>r.date===date).outgoing,200);
  assert.equal(f.rows.find(r=>r.date==="2027-01-20").outgoing,250);
  assert.equal(f.recurringExposure.rows.find(r=>r.date===date).overlap.cents,20000);
}
{
  const model=fixture();attachMonth(model);
  model.recurring[0].startDate="2026-12-30";model.recurring[0].dayOfMonth=30;
  model.txns.push({...model.txns[0],id:31,date:"2026-12-30",amount:450});
  const f=buildCashForecast(stateOf(model),{days:1,weekly:"0"});
  assert.equal(f.start,350);
  assert.equal(f.rows[0].outgoing,0,"today's booked debit is already in starting cash");
  assert.equal(f.recurringExposure.rows.find(r=>r.date==="2026-12-30").overlap.source,"booked");
}
console.log("PASS AUD-019 contractual parts, credited remainders, explicit account conflicts, same-day cash");

{
  const model=fixture(),state=stateOf(model),before=JSON.stringify(state);
  assert.equal(recurringViewRows(state,1).length,0);
  assert.equal(recurringViewRows(state,30).length,1);
  assert.equal(recurringViewRows(state,90).length,3);
  assert.equal(recurringViewRows(state,366).length,12);
  const row=recurringViewRows(state,30)[0];
  assert.equal(row.date,date);
  assert.equal(row.amount,450);
  assert.equal(row.status,"Por confirmar");
  assert.equal(row.readOnly,true);
  assert.equal(row.source,"recurring");
  assert.ok(!Object.hasOwn(row,"id"),"read-only view cannot be looked up as editable obligation");
  assert.ok(!Object.hasOwn(row,"remaining"),"view is not a balance due");
  assert.equal(state.upcoming.rows.length,0);
  const base=buildCalendarEvents(state),events=buildCalendarEvents(state,[row]);
  const event=events.find(e=>e.kind==="recurring");
  assert.equal(event.id,row.key);
  assert.equal(event.ruleId,model.recurring[0].id);
  assert.equal(event.entityId,null);
  assert.equal(event.href,null);
  assert.equal(event.amount,450);
  assert.deepEqual(event.accountIds,["1"]);
  assert.equal(filterCalendarEvents(events,{kind:"recurring"}).length,1);
  assert.equal(filterCalendarEvents(events,{kind:"recurring",account:"3"}).length,0);
  const sum=periodSummary(events,"2027-01-01","2027-01-31"),legacySum=periodSummary(base,"2027-01-01","2027-01-31");
  assert.deepEqual({...sum,count:legacySum.count},legacySum,"read-only recurrence never alters period cash totals");
  assert.equal(sum.count,legacySum.count+1);
  assert.equal(calendarDueContext(state,event),null);
  assert.throws(()=>calendarMoveRequest(state,event,"2027-01-06"),/solo lectura/);
  assert.equal(JSON.stringify(state),before);
  assert.equal(model.months.length,1,"there is no future month");
  // Existing Próximos includes the last day, not today's plus N-1.
  model.recurring[0].startDate="2026-12-31";model.recurring[0].dayOfMonth=31;
  assert.equal(recurringViewRows(stateOf(model),1)[0].date,"2026-12-31");
}
{
  const model=fixture();attachMonth(model);
  model.budgetLines=[{id:1,group:"fijo",name:"Vivienda",monthlyAmount:450,dueDay:5,sortOrder:1}];
  let state=stateOf(model);
  let rows=recurringViewRows(state,30),events=buildCalendarEvents(state,rows);
  assert.equal(rows.length,1);assert.equal(rows[0].overlap.source,"fixed");
  assert.ok(events.some(e=>e.kind==="due"&&e.entityId===1));
  const r=events.find(e=>e.kind==="recurring");
  assert.equal(r.ruleId,1);assert.equal(r.entityId,null);
  // Even a disguised due event must not move a fixed bill with the same ID.
  assert.equal(calendarDueContext(state,{...r,kind:"due",entityId:1,id:events.find(e=>e.kind==="due").id}),null);
  assert.throws(()=>calendarMoveRequest(state,{...r,kind:"planned",entityId:1},"2027-01-06"),/solo lectura/);
  model.recurring.push({...model.recurring[0],id:2,creationId:"12345678123456781234567812345678"});
  state=stateOf(model);rows=recurringViewRows(state,30);events=buildCalendarEvents(state,rows);
  assert.equal(rows.length,2);
  assert.equal(new Set(rows.map(r=>r.key)).size,2);
  assert.equal(events.filter(e=>e.kind==="recurring").length,2);
  assert.equal(rows.filter(r=>r.overlap).length,1);
  // Official draft operations, not edits to forecast rows.
  model.recurring.pop();proposeDrafts(model,2);
  const pending=structuredClone(model),draft=model.recurringDrafts.at(-1);
  confirmDraft(model,draft.id);
  assert.equal(recurringViewRows(stateOf(model),30).length,0);
  skipDraft(pending,draft.id);
  assert.equal(recurringViewRows(stateOf(pending),30).length,0);
}
console.log("PASS AUD-019 recurring read-only views: inclusive 1/30/90/366 days, no future month, two identities, actual skip/confirm, calendar guard and unchanged cash totals");

{
  const model=fixture(),state=stateOf(model),before=JSON.stringify(state);
  for(const [days,ending] of [[30,350],[60,-100],[90,-550]]){
    const t=buildLiquidityTimeline(state,days);
    assert.equal(t.start,800);
    assert.equal(t.closing,ending);
    assert.equal(t.rows.find(r=>r.date===date).outgoing,450);
    assert.equal(t.provisional,true);
    assert.equal(t.recurring.rows.find(r=>r.date===date).reserveCents,45000);
  }
  assert.equal(buildLiquidityTimeline(state,30,"1").closing,350);
  const unrelated=buildLiquidityTimeline(state,30,"3");
  assert.equal(unrelated.closing,0);
  assert.equal(unrelated.recurring?.rows?.length??0,0);
  assert.equal(JSON.stringify(state),before);
  assert.equal(model.months.length,1);
  assert.equal(model.recurringDrafts.length,1);
}
{
  const model=fixture();attachMonth(model);
  model.budgetLines=[{id:1,group:"fijo",name:"Vivienda",monthlyAmount:450,dueDay:5,sortOrder:1}];
  const state=stateOf(model),ledgerOnly={...state,recurring:[],recurringDrafts:[]};
  const old=buildLiquidityTimeline(ledgerOnly,30),t=buildLiquidityTimeline(state,30);
  assert.deepEqual(t.rows,old.rows,"daily liquidity never injects contractual dues already excluded by design");
  assert.equal(t.closing,800);
  assert.equal(t.recurring.rows.find(r=>r.date===date).overlap.source,"fixed");
  assert.equal(t.recurring.rows.find(r=>r.date===date).reserveCents,0);
  assert.deepEqual(t.excluded,old.excluded);
  assert.deepEqual(pagosFijos(state),pagosFijos(ledgerOnly),"recurring exposure is outside fixed-payment recorded totals");
  // The daily view has always counted assigned planned/booked movements and
  // excluded the contractual due. Keep that baseline, even if the long cash
  // schedule normalizes these possible overlaps.
  model.plans=[{id:21,name:"Vivienda",section:"fijo",amount:450,dueDate:date,accountId:1,sortOrder:1}];
  model.txns.push({...model.txns[0],id:31,monthId:2,date,amount:100});
  const partial=stateOf(model),partialDaily=buildLiquidityTimeline(partial,30),oldPartial=buildLiquidityTimeline({...partial,recurring:[],recurringDrafts:[]},30);
  assert.deepEqual(partialDaily.rows,oldPartial.rows);
  assert.equal(partialDaily.recurring.additionalOut,0);
  model.txns.pop();model.budgetLines=[];
  model.plans=[{id:21,name:"Vivienda",section:"fijo",amount:450,dueDate:date,accountId:1,sortOrder:1}];
  let f=buildLiquidityTimeline(stateOf(model),30);
  assert.equal(f.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(f.recurring.rows.find(r=>r.date===date).overlap.source,"plan");
  model.plans=[];
  model.txns.push({...model.txns[0],id:31,monthId:2,date,amount:450});
  f=buildLiquidityTimeline(stateOf(model),30);
  assert.equal(f.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(f.recurring.rows.find(r=>r.date===date).overlap.source,"booked");
  model.recurring.push({...model.recurring[0],id:2,creationId:"12345678123456781234567812345678"});
  f=buildLiquidityTimeline(stateOf(model),30);
  assert.equal(f.rows.find(r=>r.date===date).outgoing,900,"one booked event covers only one independent rule");
}
{
  const model=fixture();
  model.recurring[0].accountId=null;
  let t=buildLiquidityTimeline(stateOf(model),30);
  assert.equal(t.closing,800);
  assert.equal(t.recurring.rows[0].reserveCents,null);
  assert.equal(t.provisional,true);
  model.recurring[0].accountId=2;
  t=buildLiquidityTimeline(stateOf(model),30);
  assert.equal(t.closing,800);
  assert.equal(t.recurring.rows[0].reserveCents,0);
  model.recurring[0].accountId=1;model.recurring[0].section="ingreso";
  t=buildLiquidityTimeline(stateOf(model),30);
  assert.equal(t.closing,800);assert.equal(t.rows.find(r=>r.date===date).incoming,0);
}
console.log("PASS AUD-019 daily liquidity: independent known cash exposure only, unchanged assigned/contractual exclusions, account scope, no writes");

{
  const model=fixture();attachMonth(model);proposeDrafts(model,2);
  const d=model.recurringDrafts.at(-1),skipped=structuredClone(model);
  confirmDraft(model,d.id);
  const confirmed=buildLiquidityTimeline(stateOf(model),30);
  assert.equal(confirmed.rows.find(r=>r.date===date).outgoing,450);
  assert.equal(confirmed.recurring?.rows.length??0,0);
  skipDraft(skipped,d.id);
  assert.equal(buildLiquidityTimeline(stateOf(skipped),30).recurring?.rows.length??0,0);
  const unknown=fixture();unknown.accounts[0].openingBalance=null;
  const projected=buildLiquidityTimeline(stateOf(unknown),30);
  assert.equal(projected.start,null);assert.equal(projected.closing,null);
  assert.equal(projected.recurring.additionalOut,450,"known exposure does not invent an unknown starting balance");
}
