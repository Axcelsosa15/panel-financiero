import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {paycheckDefaults, planPaycheck} from "../src/paycheck.js";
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
// Pagar una deuda es neutro para el patrimonio (sprint I, AUD-001/AUD-080):
// banco 10.01 → 9.21 y deuda 1000.01 → 999.21; el neto sigue en −990.00.
assert.equal(s.accounts.rows[0].balance,9.21);assert.equal(s.balance.netWorth,-990);
for(let i=1;i<=256;i++){
 const amounts=Array.from({length:3+i%12},(_,j)=>(1+((i*293+j*101)%20000))/100);
 const sum=amounts.reduce((n,v)=>n+cents(v),0),opening=(sum+10001)/100;
 const data=model(amounts,16,16,opening),out=compute(data,today);
 assert.equal(out.debts.rows[0].paymentStatus,"Pagado ✓");
 assert.equal(out.debts.rows[0].paidInDueMonth,sum/100);
 assert.equal(out.accounts.rows[0].balance,100.01);
 // La deuda baja con lo pagado (sin pasar de 0: un sobrepago es saldo a favor,
 // que no cuenta) y el banco queda en 100.01.
 const owed=Math.max(0,100001-sum);
 assert.equal(out.balance.debts,owed/100);
 assert.equal(out.balance.netWorth,(10001-owed)/100);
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

// Pagos ejecutados vs registrados y homónimos (regresión P0).
{
  const base = {
   household:{id:1,name:"QA"}, settings:{monthChoice:"AUTO",extraPayment:0,strategy:"Avalancha",windowDays:30},
   months:[{id:1,year:2026,month:12,kind:"plan",label:"Dic-2026",sortOrder:1}],
   accounts:[{id:1,kind:"banco",openingBalance:1200,name:"Banco",sortOrder:1}], budgetLines:[],
   debts:[{id:1,name:"Banco Z",currentBalance:1000,apr:.24,minPayment:100,dueDay:5,sortOrder:1}],
   debtPayments:[], manualPayments:[], txns:[], categories:[], investments:[], investmentAccounts:[], investmentGoals:[], savings:[], propFirms:[], plans:[]
  };
  const movimiento=(id,date,section,amount)=>({id,monthId:1,week:1,date,section,name:"Banco Z",amount,accountId:1,sortOrder:id});
  const leer=(model)=>compute(model,new Date(2026,11,10));
  const real=[movimiento(1,"2026-12-03","deuda",50.01),movimiento(2,"2026-12-04","variable",49.99)];
  // AUD-032: only «deuda» rows pay; both halves filed there still add up to 100 in cents.
  const realDeuda=real.map(row=>({...row,section:"deuda"}));
  const projected=[movimiento(3,"2026-12-09","ingreso",100),movimiento(4,"2026-12-20","deuda",100)];
  const a=leer({...base,txns:[...realDeuda,...projected]});
  assert.equal(a.debts.rows[0].totalPaid,200); // registrado incluye futuro, no ingreso
  assert.equal(a.debts.rows[0].actualPaid,100);
  assert.equal(a.debts.rows[0].paymentThisMonth,200);
  assert.equal(a.debts.rows[0].actualPaymentThisMonth,100);
  assert.equal(a.debts.rows[0].paidInCycle,100);
  assert.equal(a.debts.rows[0].overdue,false);
  const b=leer({...base,txns:projected});
  assert.equal(b.debts.rows[0].totalPaid,100);
  assert.equal(b.debts.rows[0].actualPaid,0);
  assert.equal(b.debts.rows[0].overdue,true);
  assert.equal(b.debts.rows[0].overdueAmount,100);
  const c=leer({...base,debts:[...base.debts,{...base.debts[0],id:2,currentBalance:500,sortOrder:2}],txns:realDeuda});
  assert.equal(c.debts.totalPaid,0,"no se asignan pagos sin ID de deuda");
  assert.equal(c.debts.unallocatedPaid,100,"cada centavo no vinculado cuenta una vez");
  for(const d of c.debts.rows){
   assert.equal(d.paymentAllocationAmbiguous,true);
   assert.equal(d.paidInCycle,0);
   assert.equal(d.overdue,true);
   assert.equal(d.overdueAmount,null,"atraso por acreedor desconocido");
  }
  assert.equal(c.debts.overdueUnknownCount,2);
  assert.equal(c.debts.overdueTotal,0,"subtotal conocido, no monto final");
  const manual=leer({...base,manualPayments:[
   {id:1,debtName:"Banco Z",amount:10.01,date:"2026-12-09"},
   {id:2,debtName:"Banco Z",amount:20.02,date:"2026-12-20"},
   {id:3,debtName:"Banco Z",amount:30.03,date:null},
   {id:4,debtName:"Banco Z",amount:40.04,date:"2026-11-31"},
  ]});
  assert.equal(manual.debts.rows[0].totalPaid,100.1);
  assert.equal(manual.debts.rows[0].actualPaid,10.01);
  assert.equal(manual.debts.rows[0].paidInCycle,0,"pagos sueltos no verifican una cuota del calendario");
  const partial=leer({...base,txns:[movimiento(1,"2026-12-03","deuda",99.99)]});
  assert.equal(partial.debts.rows[0].overdueAmount,.01);
  assert.equal(c.debts.unallocatedRecordedPaid,100);
  // Dos acreedores homónimos con día o monto distinto: regla exclusiva histórica.
  const distinct=leer({...base,debts:[...base.debts,{...base.debts[0],id:2,dueDay:6,minPayment:100.01,sortOrder:2}],txns:[...real]});
  assert.equal(distinct.debts.rows[0].actualPaid,50.01,"el pago expresamente deuda se aproxima al vencimiento");
  assert.equal(distinct.debts.rows[1].actualPaid,0);
  assert.equal(distinct.debts.unallocatedPaid,0,"AUD-032: un gasto «variable» con el nombre ya no paga ninguna deuda");
  const byAmount=leer({...base,debts:[...base.debts,{...base.debts[0],id:2,minPayment:100.01,sortOrder:2}],txns:[movimiento(1,"2026-12-03","deuda",100.01)]});
  assert.equal(byAmount.debts.rows[0].actualPaid,0);
  assert.equal(byAmount.debts.rows[1].actualPaid,100.01);
  assert.equal(byAmount.debts.rows[1].overdue,false);
  assert.equal(byAmount.debts.rows[0].overdueAmount,100);
  assert.equal(byAmount.debts.unallocatedPaid,0);
  // Futuro: no dice pagado, pero la proyección lo reserva en su fecha.
  const scheduled=leer({...base,debts:[{...base.debts[0],dueDay:17}],txns:[movimiento(1,"2026-12-17","deuda",100)]});
  assert.equal(scheduled.debts.rows[0].actualPaid,0);
  assert.equal(scheduled.debts.rows[0].scheduledPaidInDueMonth,100);
  assert.equal(scheduled.debts.rows[0].paymentStatus,"Pendiente");
  const ambiguousForecast=compute({...base,debts:[{...base.debts[0],dueDay:17},{...base.debts[0],id:2,dueDay:17,sortOrder:2}],txns:[movimiento(1,"2026-12-10","deuda",100)]},new Date(2026,11,16));
  const plan=planPaycheck(ambiguousForecast,{...paycheckDefaults(ambiguousForecast),net:"0",essentials:"0",weekly:"0",floor:"0"});
  assert.equal(plan.due,200,"no inventa cuál de las dos obligaciones quedó cubierta");
  assert.ok(plan.warnings.some(msg=>msg.includes("sin acreedor inequívoco")));
  console.log("PASS pagos actualizados al corte, ingresos/futuros excluidos, homónimos ambiguos sin duplicados");
}

// M09: metas de inversión usan los mismos centavos que los totales de cuenta.
{
 const m=structuredClone(base);m.investmentAccounts=[{id:1,name:"Roth",sortOrder:1},{id:2,name:"Otra",sortOrder:2}];
 m.investments=[{id:1,name:"A",investmentAccountId:1,currentValue:.1,sortOrder:1},{id:2,name:"B",investmentAccountId:1,currentValue:.7,sortOrder:2},{id:3,name:"C",investmentAccountId:2,currentValue:.01,sortOrder:3}];
 m.investmentGoals=[{id:1,name:"Exacta",investmentAccountId:1,targetAmount:.8,sortOrder:1},{id:2,name:"Un centavo falta",investmentAccountId:1,targetAmount:.81,sortOrder:2},{id:3,name:"Un centavo sobra",investmentAccountId:1,targetAmount:.79,sortOrder:3},{id:4,name:"Cartera",targetAmount:.81,sortOrder:4},{id:5,name:"Sin meta",investmentAccountId:1,targetAmount:null,sortOrder:5}];
 const {investments,equity}=compute(m,today);const rows=investments.goals.rows;
 assert.equal(rows[0].scopeValue,investments.accounts.rows[0].totalValue);
 assert.equal(rows[0].progressPct,1);assert.equal(rows[0].remaining,0);
 assert.equal(rows[1].remaining,.01);assert.equal(rows[2].remaining,-.01);assert.equal(rows[3].progressPct,1);
 assert.equal(rows[4].progressPct,null);assert.equal(rows[4].remaining,null);
 assert.equal(equity.goalsOnTrack,3);
}

for(let i=1;i<=256;i++){
 const m=structuredClone(base);const partes=Array.from({length:2+i%9},(_,j)=>1+(i*157+j*53)%100000);const scoped=partes.reduce((a,b)=>a+b,0);
 m.investmentAccounts=[{id:1,name:"Roth",sortOrder:1},{id:2,name:"Otra",sortOrder:2}];
 m.investments=[...partes.map((c,j)=>({id:j+1,name:`Parte ${j}`,investmentAccountId:1,currentValue:c/100,sortOrder:j+1})),{id:99,name:"Separada",investmentAccountId:2,currentValue:.01,sortOrder:99}];
 m.investmentGoals=[{id:1,name:"Exacta",investmentAccountId:1,targetAmount:scoped/100,sortOrder:1},{id:2,name:"Falta",investmentAccountId:1,targetAmount:(scoped+1)/100,sortOrder:2},{id:3,name:"Sobra",investmentAccountId:1,targetAmount:(scoped-1)/100,sortOrder:3},{id:4,name:"Cartera",targetAmount:(scoped+1)/100,sortOrder:4}];
 const before=JSON.stringify(m),{investments,equity}=compute(m,today),r=investments.goals.rows;
 assert.equal(r[0].scopeValue,scoped/100);assert.equal(r[0].remaining,0);assert.equal(r[0].progressPct,1);
 assert.equal(r[1].remaining,.01);assert.ok(r[1].progressPct<1);assert.equal(r[2].remaining,-.01);assert.ok(r[2].progressPct>1);
 assert.equal(r[3].scopeValue,(scoped+1)/100);assert.equal(r[3].progressPct,1);assert.equal(r[3].remaining,0);
 assert.equal(equity.goalsOnTrack,3);assert.equal(JSON.stringify(m),before);
}
console.log("PASS M09 256 portfolios: goals match cent totals, exact target and ±1 cent");
