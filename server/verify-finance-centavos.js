import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
const today=new Date(2026,11,16),base=seedToModel(initialData(today)),month=base.months[0];
const cents=n=>Math.round(n*100);
function model(amounts,dueDay,todayDay=16,opening=10.01){
 const m=structuredClone(base);m.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:opening,sortOrder:1}];
 const sum=amounts.reduce((n,v)=>n+cents(v),0);
 m.debts=[{id:1,name:"Acreedor QA",currentBalance:1000.01,minPayment:sum/100,apr:.1,dueDay,sortOrder:1}];
 m.txns=amounts.map((amount,i)=>({id:i+1,monthId:month.id,week:1,section:"deuda",name:"Acreedor QA",amount,date:"2026-12-04",accountId:1,sortOrder:i+1}));
 return m;
}
const exact=model([.1,.7],16);
const s=compute(exact,today);
assert.equal(s.debts.rows[0].paymentStatus,"Pagado ✓","0.1+0.7 fully covers $0.80");
assert.equal(s.debts.rows[0].paidInDueMonth,.8);
const past=compute(model([.1,.7],10),today);
assert.equal(past.debts.rows[0].overdue,false,"no false arrears from floating point underflow");
assert.equal(past.debts.rows[0].overdueAmount,null);
assert.equal(s.accounts.rows[0].balance,9.21);assert.equal(s.balance.netWorth,-990.8);
for(let i=1;i<=256;i++){
 const amounts=Array.from({length:3+i%12},(_,j)=>(1+((i*293+j*101)%20000))/100);
 const sum=amounts.reduce((n,v)=>n+cents(v),0),opening=(sum+10001)/100;
 const data=model(amounts,16,16,opening),out=compute(data,today);
 assert.equal(out.debts.rows[0].paymentStatus,"Pagado ✓");
 assert.equal(out.debts.rows[0].paidInDueMonth,sum/100);
 assert.equal(out.accounts.rows[0].balance,100.01);
 assert.equal(out.balance.netWorth,-900);
 assert.equal(out.ledger.find(r=>r.month.id===month.id).deuda,sum/100);
 assert.equal(out.ledger.find(r=>r.month.id===month.id).weeks[0].deuda,sum/100);
 assert.equal(out.annual.totals.deuda,sum/100);
}
// Totales de deudas (B9 / TD20): cada suma es exacta, no 0.7999999999999999.
for(let i=1;i<=100;i++){
 const partes=Array.from({length:3+i%7},(_,j)=>1+((i*197+j*89)%20000)),total=partes.reduce((n,v)=>n+v,0)/100;
 const m=structuredClone(base);m.txns=[];
 m.debts=partes.map((c,j)=>({id:j+1,name:`Deuda ${j}`,currentBalance:c/100,minPayment:c/100,settlementOffer:c/100,overdueManual:c/100,inCollection:"Sí",apr:.1,sortOrder:j+1}));
 m.manualPayments=partes.map((c,j)=>({id:j+1,debtName:`Deuda ${j}`,amount:c/100,date:"2026-11-04"}));
 const {debts}=compute(m,today);
 for(const [campo,valor] of Object.entries({minimos:debts.totalMin,pagado:debts.totalPaid,cobranza:debts.collections.balance,ofertas:debts.collections.offers}))assert.equal(valor,total,campo);
 const atraso=debts.rows.filter(d=>d.overdue).reduce((n,d)=>n+cents(d.overdueAmount),0)/100;
 assert.equal(debts.overdueTotal,atraso);
}
console.log("PASS 256 exact-cent payment/account/ledger fixtures; no phantom arrears or partial status");
