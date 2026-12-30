/** Deterministic exact-cent oracle for account/bank flow summaries.
 * BigInt expectations come from integer-cent fixture rows, not the finance
 * implementation. No real data, browser storage or network is used.
 */
import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {migrateModel,seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {pairKey} from "./reconciliationReviews.js";
import {liquidCashToday} from "../src/paycheck.js";
import {accountWidgets} from "../src/accountWidgets.js";
import {buildBankFlow} from "../src/bankFlow.js";
import {accountActivityDetails} from "../src/accountActivityDetails.js";

const today=new Date(2026,11,24,12),iso="2026-12-24";
const base=seedToModel(initialData(today)),sects=["ingreso","fijo","variable","ahorro","deuda"];
const kinds=["banco","banco","efectivo","ahorro","otro","tarjeta","tarjeta"];
const months=[{id:1,year:2026,month:11,label:"Nov 2026",kind:"plan",sortOrder:1},{id:2,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:2},{id:3,year:2027,month:1,label:"Ene 2027",kind:"plan",sortOrder:3}];
const dates=["2026-11-29","2026-12-01","2026-12-07","2026-12-08","2026-12-14","2026-12-15","2026-12-18","2026-12-21","2026-12-22","2026-12-24","2026-12-25","2026-12-31","2027-01-01","2027-01-07","2027-01-08"];
const rng=seed => {let x=seed>>>0;return n=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)%n;};};
const zero=()=>Object.fromEntries(sects.map(k=>[k,0n]));
const sum=(vals)=>vals.reduce((s,v)=>s+v,0n);
const cents=n=>BigInt(Math.round(Number(n)*100));
let bankChecks=0,checks=0,scenario=0,txnCount=0,transferCount=0,exclusions=0,unknowns=0,pureCentFailures=[],rawFailures=new Map();
function check(label,actual,expected) {
 checks++;
 const exp=Number(expected)/100;
 if (typeof actual !== "number" || !Number.isFinite(actual) || cents(actual)!==expected) {
  pureCentFailures.push({scenario,label,actual,expected:exp,deltaCents:typeof actual==="number"&&Number.isFinite(actual)?Number(cents(actual)-expected):null});return;
 }
 if(actual!==exp) {
  const prior=rawFailures.get(label);rawFailures.set(label,{count:(prior?.count||0)+1,first:prior?.first||{scenario,actual,expected:exp,actualText:String(actual)}});

 }
}
const monthOf=date=>date?.startsWith("2026-11")?1:date?.startsWith("2027-01")?3:2;
const weekOf=date=>date?Math.min(4,Math.ceil(Number(date.slice(8))/7)):4;
const signedEffect=(t,c,card)=>{
 if(t.transferGroupId!=null)return t.transferLeg==="out"?(card?c:-c):(card?-c:c);
 // AUD-014: un ingreso en una tarjeta es un reembolso y baja lo que se debe.
 if(t.section==="ingreso")return card?-c:c;
 if(card&&(t.section==="fijo"||t.section==="variable"))return c;
 return -c;
};
const flow=t=>t.transferGroupId==null&&sects.includes(t.section);
const range=(t,start,end)=>t.date&&t.date>=start&&t.date<=end;
const actual=(rows,oracle)=>({income:sum(rows.filter(t=>t.section==="ingreso").map(t=>oracle.get(t.id)??0n)),expense:sum(rows.filter(t=>t.section!=="ingreso").map(t=>oracle.get(t.id)??0n))});
for(scenario=1;scenario<=64;scenario++){
 const rand=rng(0x9e3779b9^scenario),m=structuredClone(base),oracle=new Map(),excluded=new Set();
 m.months=structuredClone(months);m.settings.monthChoice="AUTO";m.settings.reconciliationReviews={};
 m.budgetLines=[];m.debts=[];m.manualPayments=[];m.plans=[];m.investments=[];m.savings=[];m.propEvals=[];m.txns=[];
 const openings=new Map();
 m.accounts=kinds.map((kind,index)=>{
  const id=index+1,opening=scenario%7===0&&id===1?null:BigInt(rand(200000)-50000);
  openings.set(id,opening??0n);
  return {id,kind,name:"Cuenta QA "+id,openingBalance:opening==null?null:Number(opening)/100,sortOrder:id};
 });
 const add=(fields,n)=>{
  const id=m.txns.length+1,date=fields.date??null;
  const row={id,monthId:monthOf(date),week:weekOf(date),section:"variable",name:"QA "+id,date,amount:n==null?null:Number(n)/100,sortOrder:id,accountId:1,transferGroupId:null,transferLeg:null,...fields};
  m.txns.push(row);oracle.set(id,n);return row;
 };
 for(let i=0;i<480+scenario;i++){
  const date=i%41===0?null:dates[rand(dates.length)],accountId=i%31===0?null:i%47===0?999:1+rand(7);
  const section=sects[rand(sects.length)],n=i%53===0?null:BigInt(1+rand(997)); // tiny, varied cents
  add({date,accountId,section,...(i%13===0?{bank:{ref:"b1:"+i.toString(16)+":1",text:"CSV QA"}}:{})},n);
  if(n==null||date==null||accountId==null||accountId===999)unknowns++;
 }
 for(let i=1;i<=148;i++){
  const date=dates[rand(dates.length)],from=1+rand(7),to=1+(from+rand(6))%7,n=BigInt(1+rand(1999));
  add({date,accountId:from,section:"transferencia",transferGroupId:i,transferLeg:"out"},n);
  add({date,accountId:to,section:"transferencia",transferGroupId:i,transferLeg:"in"},n);transferCount++;
 }
 for(let i=1;i<=12;i++){
  const date=dates[rand(dates.length)],accountId=1+rand(7),n=BigInt(1+rand(499));
  const f={name:"Reviewed "+i,date,accountId,section:"variable"};
  const keep=add(f,n),dup=add(f,n);
  const id="aaaaaaaa-aaaa-4aaa-aaaa-"+i.toString(16).padStart(12,"0");
  m.settings.reconciliationReviews[id]={action:"exclude",ids:[keep.id,dup.id],key:pairKey(keep,dup),keepId:keep.id,excludeId:dup.id,reason:"synthetic verified",at:"2026-12-24T12:00:00Z"};
  // Distinct bank refs intentionally make old evidence stale. Both count.
  if(i%4===0){
   keep.bank={ref:"b1:bc"+i.toString(16)+":1",text:"CSV distinct A"};
   dup.bank={ref:"b1:bc"+i.toString(16)+":2",text:"CSV distinct B"};
  } else {excluded.add(dup.id);exclusions++;}
 }
 txnCount+=m.txns.length;
 const effective=m.txns.filter(t=>!excluded.has(t.id)),expectedNow=new Map(openings),expectedAll=new Map(openings);
 for(const t of effective){
  const n=oracle.get(t.id);if(n==null||!openings.has(t.accountId))continue;
  const effect=signedEffect(t,n,kinds[t.accountId-1]==="tarjeta");
  expectedAll.set(t.accountId,expectedAll.get(t.accountId)+effect);
  if(!t.date||t.date<=iso)expectedNow.set(t.accountId,expectedNow.get(t.accountId)+effect);
 }
 const state=compute(m,today);assert.equal(state.activeMonth.id,2);
 // New institutional model: compare raw integer fixture oracles, not precomputed balances.
 const directory={institutions:[{id:1,name:"Banco A QA"},{id:2,name:"Banco B QA"}],assignments:[{accountId:1,institutionId:1},{accountId:2,institutionId:2},{accountId:4,institutionId:1},{accountId:6,institutionId:1},{accountId:7,institutionId:2}],cards:[{id:1,name:"Tarjeta 1",accountId:6},{id:2,name:"Tarjeta 2",accountId:7}]};
 const bank=buildBankFlow(state,directory,{from:"2026-12-18",to:"2027-01-07"});
 const aggregate=(rows)=>{const d={inCents:0n,outCents:0n,transferInCents:0n,transferOutCents:0n,deltaCents:0n};
 for(const t of rows){const n=oracle.get(t.id);if(n==null)continue;
 const card=kinds[t.accountId-1]==="tarjeta";if(t.transferGroupId!=null)d[t.transferLeg==="out"?"transferOutCents":"transferInCents"]+=n;
 else if(t.section==="ingreso")d.inCents+=n;else d.outCents+=n;
 d.deltaCents+=signedEffect(t,n,card);
 }return {...d,netCents:d.inCents-d.outCents+d.transferInCents-d.transferOutCents}};
 const verifyFlow=(label,display,rows)=>{const expected=aggregate(rows);for(const [key,n] of Object.entries(expected)){assert.equal(display[key],Number(n),label+":"+scenario+":"+key);bankChecks++}};
 for(const a of bank.accounts){assert.equal(a.balanceTodayCents,Number(expectedNow.get(a.id)));bankChecks++;
 verifyFlow("account actual",a,effective.filter(t=>t.accountId===a.id&&range(t,"2026-12-18","2026-12-24")));
 verifyFlow("account future",a.future,effective.filter(t=>t.accountId===a.id&&range(t,"2026-12-25","2027-01-07")));
 }
 for(const institution of bank.institutions){const ids=directory.assignments.filter(a=>a.institutionId===institution.id).map(a=>a.accountId);
 verifyFlow("institution actual",institution,effective.filter(t=>ids.includes(t.accountId)&&range(t,"2026-12-18","2026-12-24")));
 verifyFlow("institution future",institution.future,effective.filter(t=>ids.includes(t.accountId)&&range(t,"2026-12-25","2027-01-07")));
 assert.equal(institution.balanceLiquidTodayCents,Number(sum(ids.filter(i=>kinds[i-1]!=="tarjeta").map(i=>expectedNow.get(i)))));bankChecks++;
 assert.equal(institution.liabilityTodayCents,Number(sum(ids.filter(i=>kinds[i-1]==="tarjeta").map(i=>expectedNow.get(i)))));bankChecks++;
 }
 verifyFlow("total actual",bank.totals,effective.filter(t=>openings.has(t.accountId)&&range(t,"2026-12-18","2026-12-24")));
 verifyFlow("total future",bank.totals.future,effective.filter(t=>openings.has(t.accountId)&&range(t,"2026-12-25","2027-01-07")));
 const incomingByGroup=new Map(effective.filter(t=>t.transferLeg==="in").map(t=>[t.transferGroupId,t]));
 for(const [edges,start,end] of [[bank.edges,"2026-12-18","2026-12-24"],[bank.futureEdges,"2026-12-25","2027-01-07"]]){
  const legs=effective.filter(t=>t.transferLeg==="out"&&range(t,start,end));
  const expected=new Map();for(const t of legs){const other=incomingByGroup.get(t.transferGroupId);const k=t.accountId+"|"+other.accountId;expected.set(k,(expected.get(k)||0n)+oracle.get(t.id));}
  const shown=new Map(edges.map(e=>[e.fromAccountId+"|"+e.toAccountId,BigInt(e.cents)]));
  assert.deepEqual([...shown.entries()].sort(),[...expected.entries()].sort());bankChecks+=expected.size;
 }
 assert.deepEqual(state.reconciliationExclusions.filter(r=>r.status==="active").map(r=>r.excludeId).sort((a,b)=>a-b),[...excluded].sort((a,b)=>a-b));
 for(const row of state.accounts.rows){
  check("account.balance",row.balance,expectedAll.get(row.id));
  check("account.balanceToday",row.balanceToday,expectedNow.get(row.id));
  assert.equal(row.openingBalance,m.accounts.find(a=>a.id===row.id).openingBalance);
 }
 const liquidIds=[1,2,3,4,5],cashIds=[1,2,3];
 const allLiquid=sum(liquidIds.map(id=>expectedAll.get(id))),todayLiquid=sum(liquidIds.map(id=>expectedNow.get(id))),cash=sum(cashIds.map(id=>expectedNow.get(id)));
 check("accounts.totalLiquid",state.accounts.totalLiquid,allLiquid);check("accounts.totalLiquidToday",state.accounts.totalLiquidToday,todayLiquid);
 check("balance.liquid",state.balance.liquid,allLiquid);check("balance.liquidToday",state.balance.liquidToday,todayLiquid);
 check("paycheck.liquidCashToday",Number(liquidCashToday(state)),cash);
 const future=new Set(effective.filter(t=>t.date&&t.date>iso&&oracle.get(t.id)!=null&&liquidIds.includes(t.accountId)).map(t=>t.transferGroupId!=null?"g:"+t.transferGroupId:"t:"+t.id));
 assert.equal(state.accounts.futureCount,future.size);
 assert.equal(state.accounts.withoutAccount,effective.filter(t=>flow(t)&&oracle.get(t.id)!=null&&!openings.has(t.accountId)).length);
 assert.equal(state.transfers.length,148);
 for(const t of state.transfers)check("transfer.amount",t.amount,oracle.get(t.outId));
 const periods=new Map(months.map(month=>[month.id,zero()]));
 for(const t of effective.filter(flow)){periods.get(t.monthId)[t.section]+=oracle.get(t.id)??0n;}
 let cumulative=0n;
 for(const row of state.ledger){
  const expected=periods.get(row.month.id);
  for(const sect of sects)check("ledger."+sect,row[sect],expected[sect]);
  const d=expected.ingreso-expected.fijo-expected.variable-expected.ahorro-expected.deuda;
  check("ledger.flow",row.flow,d);
  for(const week of row.weeks){
   const rows=effective.filter(t=>flow(t)&&t.monthId===row.month.id&&t.week===week.week),ex=zero();
   for(const t of rows)ex[t.section]+=oracle.get(t.id)??0n;
   for(const sect of sects)check("week."+sect,week[sect],ex[sect]);
   check("week.flow",week.flow,ex.ingreso-ex.fijo-ex.variable-ex.ahorro-ex.deuda);
  }
 }
 for(const row of state.annual.rows){
  const p=periods.get(row.month.id);cumulative+=p.ingreso-p.fijo-p.variable-p.ahorro-p.deuda;
  check("annual.cumulative",row.cumulative,cumulative);
 }
 for(const section of sects)check("annual.totals."+section,state.annual.totals[section],sum([...periods.values()].map(p=>p[section])));
 const dec=periods.get(2);
 check("dashboard.expenses",state.dashboard.expenses,dec.fijo+dec.variable+dec.deuda);
 check("dashboard.flow",state.dashboard.flow,dec.ingreso-dec.fijo-dec.variable-dec.deuda-dec.ahorro);
 check("budgetSpent",state.budgetSpent,dec.fijo+dec.variable+dec.deuda+dec.ahorro);
 const widget=accountWidgets(state);
 check("widgets.cash.registered",widget.cash.registered,cash);
 check("widgets.cards.registered",widget.cards.registered,sum([6,7].map(id=>expectedAll.get(id))));
 for(const d of widget.distribution)check("widgets.distribution."+d.kind,d.registered,sum(m.accounts.filter(a=>a.kind===d.kind).map(a=>expectedAll.get(a.id))));
 for(const futureMode of [false,true]){
  const start=futureMode?"2026-12-25":"2026-12-18",end=futureMode?"2027-01-07":"2026-12-24";
  const detail=accountActivityDetails(state,{period:futureMode?"future":"recent"});
  const rows=effective.filter(t=>flow(t)&&range(t,start,end)),a=actual(rows,oracle);
  check("activity.ledger.income",detail.totals.ledger.income,a.income);
  check("activity.ledger.expense",detail.totals.ledger.expense,a.expense);
  check("activity.ledger.net",detail.totals.ledger.net,a.income-a.expense);
  const transferTotal=sum(effective.filter(t=>t.transferGroupId!=null&&t.transferLeg==="out"&&range(t,start,end)).map(t=>oracle.get(t.id)));
  check("activity.transfers.amount",detail.totals.transfers.amount,transferTotal);
  assert.equal(detail.totals.ledger.count,rows.length);
  if(!futureMode){
   check("widgets.activity.income",widget.activity.income,a.income);
   check("widgets.activity.expense",widget.activity.expense,a.expense);
   check("widgets.activity.net",widget.activity.net,a.income-a.expense);
  }
 }
}
console.log(JSON.stringify({scenarios:scenario-1,bankChecks,totalMonetaryChecks:checks+bankChecks,txnCount,transferCount,exclusions,unknowns,checks,realCentFailures:pureCentFailures.slice(0,15),realCentFailureCount:pureCentFailures.length,noncanonicalFields:Object.fromEntries(rawFailures)},null,2));
assert.equal(pureCentFailures.length,0,"actual currency cents must match independent integer oracle");
assert.equal(rawFailures.size,0,"money outputs must also have the canonical cents/100 representation");

// Legacy localStorage can contain an old sub-cent amount which new writes or
// JSON imports reject. Keep the raw amount untouched. The engine's computed
// balanceToday is authoritative; reversing with another rounding rule used to
// overstate available cash by one cent.
const legacy=structuredClone(base);
legacy.months=[months[1]];legacy.accounts=[{id:1,kind:"banco",name:"Legacy QA",openingBalance:10,sortOrder:1}];
legacy.txns=[{id:1,monthId:2,week:4,section:"variable",name:"Legacy QA",amount:1.005,date:"2026-12-25",accountId:1,sortOrder:1}];
legacy.debts=[];legacy.budgetLines=[];legacy.plans=[];
const legacyState=compute(migrateModel(legacy),today);
assert.equal(legacyState.accounts.rows[0].balanceToday,10);
assert.equal(liquidCashToday(legacyState),"10");
const legacyWidgets=accountWidgets(legacyState);
assert.equal(legacyWidgets.cash.registered,10);
assert.equal(legacyWidgets.cash.amount,null,"invalid source amount must not certify cash");
assert.equal(legacyWidgets.cash.provisional,true);
assert.ok(legacyWidgets.cash.reasons.includes("Importes con precisión no válida"));
assert.ok(legacyWidgets.alerts.some(a=>a.id==="invalidPrecision"&&a.count===1));
assert.ok(legacyWidgets.distribution.every(row=>row.percentage===null));
const unknownWidgets=accountWidgets({...legacyState,accounts:{...legacyState.accounts,rows:legacyState.accounts.rows.map(a=>({...a,balanceToday:null}))}});
assert.equal(unknownWidgets.cash.amount,null);assert.equal(unknownWidgets.cash.provisional,true);
assert.ok(unknownWidgets.cash.reasons.includes("Saldo de hoy sin confirmar"));
assert.equal(legacy.txns[0].amount,1.005,"legacy data is not silently rounded or rewritten");
const legacyBank=buildBankFlow(legacyState,{institutions:[{id:1,name:"Banco QA"}],assignments:[{institutionId:1,accountId:1}],cards:[]},{from:"2026-12-24",to:"2026-12-31"});
assert.ok(legacyBank.exceptions.some(e=>e.type==="invalid-amount"&&e.txnId===1&&e.amountCents===null),"new bank flow explicitly discloses the invalid legacy source");
assert.equal(legacyBank.accounts[0].balanceTodayCents,1000,"registered current balance remains authoritative");
const mixed={today:iso,accounts:{rows:[
 {id:1,kind:"banco",balance:9,balanceToday:10},
 {id:2,kind:"efectivo",balance:15}
]},ledger:[{transactions:[
 {id:1,accountId:1,section:"variable",amount:1.005,date:"2026-12-25"},
 {id:2,accountId:2,section:"ingreso",amount:5,date:"2026-12-25"}
]}]};
assert.equal(liquidCashToday(mixed),"20","reverse future entries only for accounts missing computed today amount");
const explicitUnknown={...mixed,accounts:{rows:[{id:1,kind:"banco",balance:9,balanceToday:null}]}};
assert.equal(liquidCashToday(explicitUnknown),"","explicit unknown today cannot fall back to registered balance");
assert.equal(liquidCashToday({...explicitUnknown,accounts:{rows:[{id:1,kind:"banco",balance:null}]}}),"","legacy unknown balance is not zero");
console.log("PASS legacy fractional cent, authoritative/mixed balanceToday, explicit Cuentas quality and unknowns");
