import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {planPaycheck,paycheckDefaults,liquidCashToday} from "../src/paycheck.js";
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
const dateEditModel=model({accounts:[{id:1,name:"Bank QA",kind:"banco",openingBalance:100,sortOrder:1}],txns:[t(1,"variable","Gasto",7.25,"2026-12-17")]});
const beforeEdit=compute(dateEditModel,today);
assert.equal(paycheckDefaults(beforeEdit).cash,"100");
dateEditModel.txns[0].date=date;
const afterEdit=compute(dateEditModel,today);
assert.equal(beforeEdit.accounts.rows[0].balance,afterEdit.accounts.rows[0].balance,"all-date balance unchanged");
assert.equal(paycheckDefaults(afterEdit).cash,"92.75");
dateEditModel.accounts[0].openingBalance=null;
const unknownCash=compute(dateEditModel,today);
assert.equal(paycheckDefaults(unknownCash).cash,"","unknown opening balance must not yield a cash estimate");
assert.equal(liquidCashToday(unknownCash),"-7.25","registered amount remains available to explicitly provisional widgets");
assert.ok(planPaycheck(unknownCash,{...paycheckDefaults(unknownCash),payday,net:"0",essentials:"0",weekly:"0",floor:"0"}).error);
const mixedModel=structuredClone(dateEditModel);
mixedModel.accounts.push({id:2,name:"Confirmado",kind:"banco",openingBalance:20,sortOrder:2});
const mixedCash=compute(mixedModel,today);
assert.equal(paycheckDefaults(mixedCash).cash,"12.75","mixed opening balances retain the existing provisional estimate");
const mixedPlan=planPaycheck(mixedCash,{...paycheckDefaults(mixedCash),payday,net:"0",essentials:"0",weekly:"0",floor:"0"});
assert.ok(mixedPlan.warnings.some(w=>w.includes("falta saldo inicial")),"the partial estimate must not be presented as confirmed");
dateEditModel.accounts[0].openingBalance=0;
assert.equal(paycheckDefaults(compute(dateEditModel,today)).cash,"-7.25","explicit zero is not unknown");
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

// Aggregate liquidity is not the debit account's liquidity. Never deduct the
// same known debit twice, invent a funding account or assume future inflows.
const twoBanks=[{id:1,name:"Débito QA",kind:"banco",openingBalance:25,sortOrder:1},{id:2,name:"Reserva QA",kind:"banco",openingBalance:225,sortOrder:2}];
const out=t(1,"variable","Pago próximo",80,"2026-12-17",1);
const split=plan(model({accounts:twoBanks,txns:[out]}));
assert.equal(split.available,170);assert.equal(split.shortfall,0);assert.equal(split.due,80);
assert.deepEqual(split.accountLiquidity.risks,[{accountId:1,name:"Débito QA",balanceToday:25,recordedDebits:80,shortfall:55,firstShortfallDate:"2026-12-17",provisional:false,txnIds:[1]}]);
assert.ok(split.warnings.some(w=>w.includes("Débito QA")&&w.includes("$55.00")&&w.includes("si no entra dinero antes")));
const plus=plan(model({accounts:twoBanks,txns:[out,t(2,"variable","Otro",.01,"2026-12-18",1),t(3,"ingreso","No confirmado",100,"2026-12-17",1)]}));
assert.equal(plus.accountLiquidity.risks[0].shortfall,55.01);assert.equal(plus.available,169.99);
assert.equal(plus.accountLiquidity.includesFutureInflows,false);
const covered=plan(model({accounts:twoBanks,txns:[{...out,accountId:2}]}));
assert.equal(covered.available,170);assert.deepEqual(covered.accountLiquidity.risks,[]);
const unknown=plan(model({accounts:[{...twoBanks[0],openingBalance:null},twoBanks[1]],txns:[out]}),{cash:"250"});
assert.deepEqual(unknown.accountLiquidity.risks,[]);assert.equal(unknown.accountLiquidity.unknownAccounts[0].balanceKnown,false);
const transferRisk=plan(model({accounts:twoBanks,txns:[t(1,"transferencia",null,25.01,"2026-12-17",1,{transferGroupId:10,transferLeg:"out"}),t(2,"transferencia",null,25.01,"2026-12-17",2,{transferGroupId:10,transferLeg:"in"})]}));
assert.equal(transferRisk.available,250);assert.equal(transferRisk.accountLiquidity.risks[0].shortfall,.01);assert.equal(transferRisk.accountLiquidity.risks.length,1);
const later=plan(model({accounts:twoBanks,txns:[{...out,date:"2026-12-19"}]}));
assert.equal(later.accountLiquidity.risks.length,0);
const noAccount=plan(model({accounts:twoBanks,txns:[{...out,accountId:null}]}));
assert.equal(noAccount.accountLiquidity.risks.length,0);
console.log("PASS account liquidity stress: $250 total/$25 debit account/$80 due, exact $55 gap, transfer, unknown, no inferred account");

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

// A malformed inbound leg is not evidence that a recorded debit is covered.
const ambiguousBanks=[{id:1,name:"A QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"B QA",kind:"banco",openingBalance:0,sortOrder:2}];
const twoLegs=[t(10,"transferencia",null,80,"2026-12-17",1,{transferGroupId:1,transferLeg:"out"}),t(11,"transferencia",null,80,"2026-12-17",2,{transferGroupId:1,transferLeg:"in"})];
const clean=plan(model({accounts:ambiguousBanks,budgetLines:[],debts:[],txns:twoLegs}));
assert.equal(clean.available,100);assert.equal(clean.due,0);
for(const mutate of [rows=>rows[1].id=10,rows=>rows[1].transferGroupId="1",rows=>rows[1].date="2026-12-18",rows=>rows[1].amount=80.01,rows=>rows.pop()]){
 const rows=structuredClone(twoLegs);mutate(rows);
 const result=plan(model({accounts:ambiguousBanks,budgetLines:[],debts:[],txns:rows}));
 assert.equal(result.available,20);assert.equal(result.due,80);
 assert.ok(result.warnings.some(w=>w.includes("sin acreditar entradas sin verificar")));
 const item=result.timeline.flatMap(x=>x.items).find(x=>x.name==="Transferencia por revisar");
 assert.equal(item.amount,80);assert.equal(item.ref.id,10);
}
console.log("PASS known $80 debit without unverified inbound credit: $20 safe margin; valid bank-to-bank pair remains $100");


// A legacy invalid date can look like a future string and match the bill
// month, but never occur on its civil-date timeline. It is not a payment.
const malformedDates=["2026-12-17x","2026-12-00","2026-12-32",null];
for(const invalidDate of malformedDates){
 const m=model({accounts:[{id:1,name:"Bank QA",kind:"banco",openingBalance:100,sortOrder:1}],budgetLines:[bill("Internet",80,18)],txns:[t(1,"fijo","Internet",80,invalidDate)]});
 const p=plan(m);
 assert.equal(p.due,80,`invalid date ${invalidDate} must not release a known bill`);
 assert.ok(p.warnings.some(w=>w.includes("fecha válida")&&w.includes("no se usan como prueba de pago")));
 assert.deepEqual(p.timeline.filter(r=>r.date==="2026-12-18").flatMap(r=>r.items).map(i=>i.amount),[80]);
 if(invalidDate==="2026-12-17x"){assert.equal(p.available,20);assert.equal(p.shortfall,0);}
}
const malformedHistory=plan(model({months:[planMonth,historyMonth],budgetLines:[bill("Internet",80,18)],txns:[t(1,"fijo","Internet",80,"2026-12-17x",1,{monthId:2})]}));
assert.equal(malformedHistory.due,80);assert.equal(malformedHistory.available,920);
const undatedPlaceholder=plan(model({txns:[t(1,"variable","Sin monto",null,null)]}));
assert.ok(!undatedPlaceholder.warnings.some(w=>w.includes("no se usan como prueba de pago")));
console.log("PASS malformed dates never release known obligations or disappear as verified future payments");

// Two distinct fixed lines with the same name/day but different installment
// plans can be legitimate. The duplicate warning stays, but neither series
// nor its trace identity can disappear when their future plan starts.
const planned1={...bill("Internet",100.01,18),id:1,plan:{repeat:true,parts:[{date:"2027-01-05",amount:70.01},{date:"2027-01-18",amount:30}]}};
const planned2={...bill("Internet",100.02,18),id:2,plan:{repeat:true,parts:[{date:"2027-01-18",amount:100.02}]}};
const repeatedFixed=plan(model({budgetLines:[planned1,planned2]}));
assert.equal(repeatedFixed.due,200.03);
assert.ok(repeatedFixed.warnings.some(w=>w.includes("posible duplicado en presupuesto")));
const january=repeatedFixed.timeline.filter(r=>r.date.startsWith("2027-01")).flatMap(r=>r.items);
assert.equal(january.reduce((sum,item)=>sum+cents(item.amount),0),20003,"both installment series must be reserved");
assert.deepEqual(january.filter(x=>x.ref.id===1).map(x=>x.amount),[70.01,30]);
assert.deepEqual(january.filter(x=>x.ref.id===2).map(x=>x.amount),[100.02]);
for(let mo=1;mo<=11;mo++){
 const prefix="2027-"+String(mo).padStart(2,"0");
 assert.equal(repeatedFixed.timeline.filter(r=>r.date.startsWith(prefix)).flatMap(r=>r.items).reduce((sum,item)=>sum+cents(item.amount),0),20003,prefix);
}
// An unplanned duplicate still pools as before. A distinct planned duplicate
// is kept separately regardless of insertion order.
const plain={...bill("Internet",100.02,18),id:2};
for(const lines of [[planned1,plain],[plain,planned1]]){
 const mixed=plan(model({budgetLines:lines}));
 assert.equal(mixed.due,200.03);
 assert.equal(mixed.timeline.filter(r=>r.date.startsWith("2027-01")).flatMap(r=>r.items).reduce((sum,item)=>sum+cents(item.amount),0),20003);
}
const ordinary=plan(model({budgetLines:[{...bill("Internet",100.01,18),id:1},plain],txns:[t(1,"fijo","Internet",50,"2026-12-15")]}));
assert.equal(ordinary.due,150.03);
console.log("PASS distinct fixed recurrence schedules and exact trace ids; unchanged ordinary duplicate pooling");
// Credits to a shared label/calendar slot must be pooled across its series:
// separate traces must never manufacture an unpaid cent or credit a payment twice.
for(const lines of [[planned1,planned2],[planned2,planned1],[planned1,plain],[plain,planned1]]){
 for(const [paid,remaining] of [[200.03,0],[50,150.03],[100.03,100],[150.02,50.01],[200.04,0]]){
  const settled=plan(model({budgetLines:lines,txns:[t(1,"fijo","Internet",paid,"2026-12-15")]}));
  assert.equal(settled.due,remaining,`same-cycle paid ${paid}`);
  assert.equal(cents(settled.available),100000-cents(paid)-cents(remaining));
 }
 const futurePaid=plan(model({budgetLines:lines,txns:[t(1,"fijo","Internet",200.03,"2026-12-17")]}));
 assert.equal(futurePaid.due,200.03,"future pooled funding remains one cash outflow");
 const traced=futurePaid.timeline.filter(x=>x.date.startsWith("2026-12")).flatMap(x=>x.items);
 assert.equal(traced.reduce((s,x)=>s+cents(x.amount),0),20003);
 assert.equal(traced.filter(x=>x.ref.tipo==="movimiento"&&x.ref.id===1).reduce((s,x)=>s+cents(x.amount),0),20003);
 const partials=plan(model({budgetLines:lines,txns:[t(1,"fijo","Internet",100.01,"2026-12-14"),t(2,"fijo","Internet",100.02,"2026-12-15")]}));
 assert.equal(partials.due,0);
 const noAccount=plan(model({budgetLines:lines,txns:[t(1,"fijo","Internet",200.03,"2026-12-15",null)]}));
 assert.equal(noAccount.due,200.03);
}
const active1={...planned1,plan:{repeat:true,parts:[{date:"2026-12-17",amount:70.01},{date:"2026-12-18",amount:30}]}};
const active2={...planned2,plan:{repeat:true,parts:[{date:"2026-12-18",amount:100.02}]}};
const active=plan(model({budgetLines:[active1,active2],txns:[t(1,"fijo","Internet",200.03,"2026-12-15")]}));
assert.equal(active.due,0,"active split installments also share a fixed-cycle pooled payment");
const excessFuture=plan(model({budgetLines:[planned1,planned2],txns:[t(1,"fijo","Internet",200.04,"2026-12-17")]}));
assert.equal(excessFuture.due,200.04,"one excess cent still leaves cash exactly once");
const unrelatedIncome=plan(model({budgetLines:[planned1,planned2],txns:[t(1,"ingreso","Internet",200.03,"2026-12-15")]}));
assert.equal(unrelatedIncome.due,200.03);
const differentDates=plan(model({budgetLines:[planned1,{...planned2,dueDay:19}],txns:[t(1,"fijo","Internet",200.03,"2026-12-17")]}));
assert.equal(differentDates.timeline.filter(r=>r.date==="2026-12-19").flatMap(r=>r.items).reduce((s,x)=>s+cents(x.amount),0),10002,"credit must not spill to different contractual dates");
console.log("PASS pooled credits across same-cycle series: partial, future, excess, account and date isolation");
// A payment in another expense section still matches the equivalent pooled
// fixed obligation only by exact aggregate amount and near due date.
for(const section of ["variable","ahorro"]){
 for(const lines of [[planned1,planned2],[planned2,planned1],[planned1,plain],[plain,planned1]]){
  const settled=plan(model({budgetLines:lines,txns:[t(1,section,"Internet",200.03,"2026-12-15")]}));
  assert.equal(settled.due,0,`cross-section pooled ${section}`);
  assert.equal(settled.available,799.97);
  const future=plan(model({budgetLines:lines,txns:[t(1,section,"Internet",200.03,"2026-12-17")]}));
  assert.equal(future.due,200.03);
  const dec=future.timeline.filter(x=>x.date.startsWith("2026-12")).flatMap(x=>x.items);
  assert.equal(dec.reduce((s,x)=>s+cents(x.amount),0),20003);
  assert.equal(dec.filter(x=>x.ref.tipo==="movimiento"&&x.ref.id===1).reduce((s,x)=>s+cents(x.amount),0),20003);
  for(const [amount,at,account] of [[200.02,"2026-12-15",1],[200.04,"2026-12-15",1],[200.03,"2026-12-14",1],[200.03,"2026-12-15",null]]){
   assert.equal(plan(model({budgetLines:lines,txns:[t(1,section,"Internet",amount,at,account)]})).due,200.03);
  }
  const individual=plan(model({budgetLines:lines,txns:[t(1,section,"Internet",100.01,"2026-12-15")]}));
  assert.equal(individual.due,100.02,"individual matching is unchanged");
 }
}
const ambiguousPool=plan(model({budgetLines:[planned1,planned2,{...planned1,id:3,dueDay:17},{...planned2,id:4,dueDay:17}],txns:[t(1,"variable","Internet",200.03,"2026-12-15")]}));
assert.equal(ambiguousPool.due,400.06,"do not guess between two aggregate matches");
console.log("PASS cross-section aggregate exact matching, distinct obligations and ambiguity");
