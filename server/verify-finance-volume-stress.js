import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {compute,allocateNamedPayments,controlMessage} from "./finance.js";
import {countsTowardDebtPaid} from "./ledgerRules.js";
import {fixture,today} from "./finance-volume-fixture.mjs";
const cents=n=>Math.round(Number(n)*100);
const sum=rows=>rows.reduce((total,row)=>total+cents(row.amount),0)/100;
for(const [r,d,b] of [[360,12,24],[3600,24,80],[14400,80,200]]){
 const m=fixture(r,d,b),raw=JSON.stringify(m);
 const t=performance.now(),out=compute(m,today),ms=Math.round(performance.now()-t);
 assert.equal(JSON.stringify(m),raw,"compute must not mutate input");
 assert.equal(out.ledger.reduce((count,month)=>count+month.transactions.length,0),r);
 for(const month of m.months) {
   const result=out.ledger.find(row=>row.month.id===month.id);
   const moves=m.txns.filter(txn=>txn.monthId===month.id);
   for(const section of ["fijo","variable","deuda"])assert.equal(result[section],sum(moves.filter(txn=>txn.section===section)));
 }
 const byId=new Map(m.accounts.map(a=>[a.id,a]));
 for(const debt of out.debts.rows){
   const named=m.txns.filter(t=>t.name===debt.name&&countsTowardDebtPaid(t,byId));
   assert.equal(debt.totalPaid,sum(named));
   assert.equal(debt.paymentThisMonth,sum(named.filter(t=>t.monthId===m.months[0].id)));
 }
 for(const group of ["fijo","variable"]){
  for(const line of out.budget[group].lines)assert.equal(line.spent,sum(m.txns.filter(t=>t.name===line.name&&t.monthId===m.months[0].id&&(line.week==null||line.week===t.week))));
 }
 for(const account of out.accounts.rows){
  const owed=account.kind==="tarjeta";
  const delta=m.txns.filter(t=>t.accountId===account.id).reduce((n,t)=>n+(owed&&t.section!=="deuda"?1:-1)*cents(t.amount),0);
  assert.equal(account.balance,(cents(account.openingBalance)+delta)/100);
 }
 console.log(JSON.stringify({rows:r,debts:d,budget:b,accounts:m.accounts.length,computedMs:ms,correct:true}));
}

// Names absent from every bill can never receive a credit. They should not
// enter the sort; no skipped-account callback, allocation or balance changes.
const bills=[{key:"qa",name:"Factura QA",date:"2026-12-12",amount:10.01,kind:"fijo"}];
let unlinkedDateReads=0;
const irrelevant=Array.from({length:5000},(_,i)=>({id:i+1,name:"Otro QA "+i,section:"fijo",amount:1,get date(){unlinkedDateReads++;return "2026-12-"+String(i%28+1).padStart(2,"0");},accountId:1}));
const relevant={id:6000,name:"Factura QA",date:"2026-12-12",amount:10.01,section:"fijo",accountId:1};
const credited=[];
assert.deepEqual([...allocateNamedPayments(bills,[...irrelevant,relevant],{onApplied:(row,bill)=>credited.push([row.id,bill.key])})],[["qa",10.01]]);
assert.deepEqual(credited,[[6000,"qa"]]);
console.log("unrelated allocation date reads",unlinkedDateReads);
assert.ok(unlinkedDateReads<=irrelevant.length*2,"sorting unrelated movements wastes work");

// Control labels maintain the standalone date/civil-week contract even for
// old malformed values, blanks, alternate books and repeated dates.
const labels=fixture(0,0,0),months=labels.months.slice(0,3);
const dates=["2026-12-01","2026-12-08","2026-12-15","2026-12-22","2026-12-31","2026-12-32","2026-02-31","2026-11-30","2026-12-08T15:00:00Z",null,"","not-a-date","2027-01-01","2027-02-28"];
let id=1;
for(const month of months)for(const date of dates)for(const week of [1,2,3,4,"2"]){
 labels.txns.push({id:id++,monthId:month.id,week,section:"variable",name:id%6===0?"":"QA",amount:id%7===0?null:10.01,date,sortOrder:id});
}
const rawLabels=JSON.stringify(labels),state=compute(labels,today);
for(const block of state.ledger)for(const row of block.transactions)assert.equal(row.control,controlMessage(row,block.month));
assert.equal(JSON.stringify(labels),rawLabels);
console.log("PASS",labels.txns.length,"civil control labels, exact standalone parity");
