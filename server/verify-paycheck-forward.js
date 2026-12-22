import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {planPaycheck,paycheckDefaults} from "../src/paycheck.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const today=new Date(2026,11,16),date="2026-12-16",payday="2026-12-18";
const cents=n=>Math.round(n*100),money=n=>(n/100).toFixed(2);
function model(over={}){
 const m=seedToModel(initialData(today));m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];m.accounts=[{id:1,name:"Bank QA",kind:"banco",openingBalance:1000,sortOrder:1}];return {...m,...over};
}
const t=(id,section,name,amount,at,accountId=1,other={})=>({id,monthId:1,week:3,section,name,amount,date:at,accountId,sortOrder:id,...other});
const bill=(name,amount,dueDay)=>({id:1,group:"fijo",name,monthlyAmount:amount,dueDay,sortOrder:1});
const debt=(name,amount,dueDay,extra={})=>({id:1,name,currentBalance:1000,apr:.1,minPayment:amount,dueDay,sortOrder:1,...extra});
function plan(m,over={}){
 const s=compute(m,today);return planPaycheck(s,{...paycheckDefaults(s),payday,net:"0",essentials:"0",weekly:"0",floor:"0",extra:"0",...over});
}
const future=plan(model({budgetLines:[bill("Renta",100,18)],txns:[t(1,"fijo","Renta",100,"2026-12-18")]}));
assert.equal(future.due,100,"future posted rent still leaves cash on payday; reserve exactly once");
assert.equal(future.available,900);
const overd=plan(model({budgetLines:[bill("Renta",100,10)],txns:[t(1,"fijo","Renta",20,"2026-12-08")]}));
assert.equal(overd.due,80,"paid part must not be deducted from the overdue remainder twice");
const sameNamedIncome=plan(model({budgetLines:[bill("Renta",100,18)],txns:[t(1,"ingreso","Renta",100,"2026-12-18")]}));
assert.equal(sameNamedIncome.due,100,"a same-name income cannot settle an obligation");
const overdueDebt=plan(model({debts:[debt("Loan",100,10)],txns:[t(1,"deuda","Loan",20,"2026-12-08")]}));
assert.equal(overdueDebt.due,80,"debt arrears partial pay deducted once");
const explicit=plan(model({debts:[debt("Loan",100,10,{overdueMonths:2,overdueOverride:75})],txns:[t(1,"deuda","Loan",20,"2026-12-08")]}));
assert.equal(explicit.due,75,"manual remaining arrears preserved");
const lateRecorded=plan(model({budgetLines:[bill("Renta",100,18)],txns:[t(1,"fijo","Renta",100,"2026-12-21")]}));
assert.equal(lateRecorded.due,100,"later scheduled payment reserves cash at the contractual due date");
assert.equal(lateRecorded.available,900);
const overCredit=plan(model({budgetLines:[bill("Renta",100,18)],txns:[t(1,"fijo","Renta",120,"2026-12-21")]}));
assert.equal(overCredit.due,100);assert.equal(overCredit.timeline.find(r=>r.date==="2026-12-21").items[0].amount,20);
const partial=plan(model({budgetLines:[bill("Renta",100,18)],txns:[t(1,"fijo","Renta",30,"2026-12-17")]}));
assert.equal(partial.due,100);assert.equal(partial.available,900);
const both=plan(model({budgetLines:[bill("Renta",100,18)],txns:[t(1,"variable","Gas",25,"2026-12-17")]}));
assert.equal(both.due,125);assert.equal(both.available,875);
const transfer=plan(model({accounts:[{id:1,name:"Bank QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Cash QA",kind:"efectivo",openingBalance:0,sortOrder:2},{id:3,name:"Card QA",kind:"tarjeta",openingBalance:500,sortOrder:3}],txns:[t(1,"transferencia",null,30,"2026-12-17",1,{transferGroupId:1,transferLeg:"out"}),t(2,"transferencia",null,30,"2026-12-17",2,{transferGroupId:1,transferLeg:"in"}),t(3,"transferencia",null,75,"2026-12-18",1,{transferGroupId:2,transferLeg:"out"}),t(4,"transferencia",null,75,"2026-12-18",3,{transferGroupId:2,transferLeg:"in"})]}));
assert.equal(transfer.due,75);assert.equal(transfer.available,925);
// A future movement in an imported history month still changes the account
// balance. Reverse it today, then reserve it exactly once on its actual date.
const historyMonth={id:2,year:2026,month:11,label:"Nov 2026 (histórico)",kind:"history",sortOrder:2};
const planMonth=model().months[0];
const historyFuture=plan(model({months:[planMonth,historyMonth],txns:[
 t(1,"variable","Gasto registrado",75,"2026-12-17",1,{monthId:2}),
 t(2,"variable","Gas",25,"2026-12-18"),
 t(3,"ingreso","Depósito futuro",50,"2026-12-18",1,{monthId:2})
]}));
assert.equal(historyFuture.due,100,"future outflows in every ledger month must be reserved");
assert.equal(historyFuture.available,900);
assert.ok(historyFuture.warnings.some(w=>w.includes("ingresos futuros")));
const historicalTransfer=plan(model({months:[planMonth,historyMonth],accounts:[
 {id:1,name:"Bank QA",kind:"banco",openingBalance:1000,sortOrder:1},
 {id:2,name:"Card QA",kind:"tarjeta",openingBalance:0,sortOrder:2}
],txns:[
 t(1,"transferencia",null,75,"2026-12-17",1,{monthId:2,transferGroupId:1,transferLeg:"out"}),
 t(2,"transferencia",null,75,"2026-12-17",2,{monthId:2,transferGroupId:1,transferLeg:"in"})
]}));
assert.equal(historicalTransfer.due,75);
assert.equal(historicalTransfer.available,925);
const historyMatched=plan(model({months:[planMonth,historyMonth],budgetLines:[bill("Renta",100,18)],txns:[
 t(1,"fijo","Renta",100,"2026-12-17",1,{monthId:2})
]}));
assert.equal(historyMatched.due,100,"historical-month future matched payment reserves the bill exactly once");
assert.equal(historyMatched.available,900);

for(let i=0;i<256;i++){
 const cash=10000+(i*3179)%200000,gas=100+(i*1327)%30000,food=150+(i*527)%40000,ess=(i*391)%10000,extra=(i*71)%5000,floor=(i*397)%8000,net=(i*197)%50000,weekly=(i*41)%7000;
 const m=model({accounts:[{id:1,name:"Bank QA",kind:"banco",openingBalance:cash/100,sortOrder:1}],txns:[t(1,"variable","Gas",gas/100,"2026-12-17"),t(2,"variable","Food",food/100,"2026-12-18")]});
 const p=plan(m,{essentials:money(ess),extra:money(extra),floor:money(floor),net:money(net),weekly:money(weekly)});
 const free=cash-gas-food-ess-extra-floor;
 assert.equal(cents(p.due),gas+food);
 assert.equal(cents(p.available),Math.max(0,free));assert.equal(cents(p.shortfall),Math.max(0,-free));
 assert.equal(cents(p.horizons[0].balance),cash-gas-food-ess-extra+net-weekly);
}
console.log("PASS forward paycheck: exact future expenses, partial / overdue debt, transfers and 256 cent-exact independent cases");
