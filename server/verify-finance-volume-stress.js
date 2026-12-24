import {performance} from "node:perf_hooks";
import assert from "node:assert/strict";
import {compute} from "./finance.js";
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
