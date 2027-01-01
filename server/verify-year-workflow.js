/** Independent integer-cent oracle for a year of weekly operation.
 * Uses actual CRUD, no real records or services. Opt in to many long histories. */
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel,clientApi as api} from "../src/clientStore.js";
import {ensayarRestauracion} from "./ensayo-restauracion.js";
import {STORAGE_KEY} from "../src/storageSafety.js";
const count=Number(process.env.QA_HOUSEHOLDS||2),start=performance.now(),sections=["ingreso","fijo","variable","ahorro","deuda"];
const format=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
const cents=n=>Math.round(Number(n)*100),fromCents=n=>n/100;
assert.ok(Number.isSafeInteger(count)&&count>0,"QA_HOUSEHOLDS positivo");
let allActions=0;
// Each synthetic household lives in its own civil year. The real execution
// date must not decide whether its recorded debt payments are future or after
// the opening statement. Use a clock only in this standalone verification.
const RealDate=Date;
let clock=RealDate.now();
globalThis.Date=class extends RealDate {
 constructor(...args){super(...(args.length?args:[clock]));}
 static now(){return clock;}
};
const setClock=(day)=>{clock=new RealDate(day.getFullYear(),day.getMonth(),day.getDate(),12).getTime();};
function memory(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
for(let household=1;household<=count;household++){
 let rng=(household*104729)>>>0;
 function rand(max){rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng%max;}
 const initialDate=new Date(2026+(household%3),household%12,1);
 setClock(initialDate);
 const m=seedToModel(initialData(initialDate));
 m.household.name="QA anual "+household;
 globalThis.localStorage=memory();localStorage.setItem(STORAGE_KEY,JSON.stringify(m));await api.clearUndo();
 const openings=[100000+rand(200000),10000+rand(50000),50000+rand(100000)];
 for(const [i,kind] of ["banco","efectivo","tarjeta"].entries())await api.createAccount({name:"Cuenta QA "+i,kind,openingBalance:fromCents(openings[i])});
 const ids=api.exportModel().accounts.map(a=>a.id),account=new Map(ids.map((id,i)=>[id,openings[i]]));
 const debtBalance=200000+rand(200000);await api.createDebt({name:"Acreedor anual QA"});
 const debt=api.exportModel().debts[0];await api.patchDebt(debt.id,{originalBalance:fromCents(debtBalance+50000),currentBalance:fromCents(debtBalance),minPayment:120,apr:.18,dueDay:28});
 const totals=new Map(m.months.map(m=>[m.id,Object.fromEntries(sections.map(s=>[s,0]))]));
 let txCount=0,transferCount=0,planCount=0,paidDebt=0;
 function adjustAccount(id,delta){account.set(id,account.get(id)+delta);}
 function updateLedger(monthId,section,id,amount){
  totals.get(monthId)[section]+=amount;
  if(section==="deuda")paidDebt+=amount;
  if(id===ids[2]){adjustAccount(id,["fijo","variable","ingreso"].includes(section)?amount:-amount);}
  else adjustAccount(id,section==="ingreso"?amount:-amount);
 }
 function verify(state,label){
  for(const [id,expected] of account)assert.equal(cents(state.accounts.rows.find(a=>a.id===id).balance),expected,label+" account "+id);
  const liquid=account.get(ids[0])+account.get(ids[1]);
  assert.equal(cents(state.balance.liquid),liquid,label+" liquid excludes card");
  const remainingDebt=Math.max(0,debtBalance-paidDebt);
  assert.equal(cents(state.debts.rows[0].owedAfterPayments),remainingDebt,label+" actual balance after recorded payments");
  assert.equal(cents(state.balance.netWorth),liquid-remainingDebt,label+" outstanding debt stated once");
  assert.equal(cents(state.debts.rows[0].totalPaid),paidDebt,label+" debt paid ledger");
  assert.equal(state.transfers.length,transferCount,label+" paired transfers");
  for(const [mid,t] of totals){
   const row=state.ledger.find(x=>x.month.id===mid);
   for(const section of sections)assert.equal(cents(row[section]),t[section],label+" "+mid+" "+section);
   assert.equal(cents(row.flow),t.ingreso-t.fijo-t.variable-t.ahorro-t.deuda,label+" month flow");
  }
  for(const section of sections)assert.equal(cents(state.annual.totals[section]),[...totals.values()].reduce((sum,r)=>sum+r[section],0),label+" annual "+section);
  const live=api.exportModel();assert.equal(live.txns.length,txCount,label+" txn count");assert.equal(live.plans.length,planCount);
  assert.equal(new Set(live.txns.map(t=>t.id)).size,txCount,label+" IDs unique");
  const groups=Map.groupBy(live.txns.filter(t=>t.transferGroupId!=null),t=>t.transferGroupId);
  assert.equal(groups.size,transferCount);for(const legs of groups.values()){assert.equal(legs.length,2);assert.equal(cents(legs[0].amount),cents(legs[1].amount));assert.deepEqual(legs.map(t=>t.transferLeg).sort(),["in","out"]);}
 }
 for(let w=0;w<52;w++){
  const day=new Date(initialDate.getFullYear(),initialDate.getMonth(),1+w*7+household%4),date=format(day),month=m.months.find(x=>x.year===day.getFullYear()&&x.month===day.getMonth()+1);
  assert.ok(month,"52-week scenario remains within 12-month ledger");
  setClock(day);
  const week=day.getDate()<=7?1:day.getDate()<=14?2:day.getDate()<=21?3:4;
  const common={monthId:month.id,week,date};
  async function record(section,id,amount,name){await api.createTxn({...common,section,accountId:id,amount:fromCents(amount),name});updateLedger(month.id,section,id,amount);txCount++;allActions++;}
  async function transfer(from,to,amount){
   await api.createTransfer({...common,fromAccountId:from,toAccountId:to,amount:fromCents(amount),notes:"QA transferencia "+w});
   adjustAccount(from,from===ids[2]?amount:-amount);adjustAccount(to,to===ids[2]?-amount:amount);txCount+=2;transferCount++;allActions++;
  }
  await record("ingreso",ids[0],22000+rand(65000),"Cheque QA "+w);
  await record("variable",ids[1],100+rand(7000),"Efectivo QA "+w);
  await record("fijo",ids[2],1000+rand(12000),"Compra tarjeta QA "+w);
  await record("deuda",ids[0],1000+rand(9000),"Acreedor anual QA");
  await transfer(ids[0],ids[1],500+rand(6000));
  await transfer(ids[0],ids[2],1000+rand(10000));
  if(w%8===0)await transfer(ids[2],ids[0],500+rand(3000));
  const planAmount=300+rand(4000),name="Previsto anual QA "+w;
  await api.createPlan({name,section:"variable",amount:fromCents(planAmount),dueDate:date,accountId:ids[0]});planCount++;allActions++;
  const plan=api.exportModel().plans.find(p=>p.name===name);await api.payPlan(plan.id,{amount:fromCents(planAmount),date,accountId:ids[0]});
  updateLedger(month.id,"variable",ids[0],planAmount);txCount++;allActions++;
  if(w%7===0){
   const txn=api.exportModel().txns.find(t=>t.name==="Efectivo QA "+w);
   const newAmount=cents(txn.amount)+17;await api.patchTxn(txn.id,{amount:fromCents(newAmount)});updateLedger(month.id,"variable",ids[1],17);allActions++;
   // Undo a standalone deletion; all oracle values must return.
   await api.deleteTxn(txn.id);await api.undo();allActions+=2;
  }
  if(w%4===3)verify(await api.state(),"household "+household+" week "+(w+1));
 }
 verify(await api.state(),"household "+household+" final");
 const serialized=api.exportModel(),trial=await ensayarRestauracion({formatVersion:1,...serialized});
 assert.equal(trial.ok,true,JSON.stringify(trial.fallas));
 console.log("PASS household",household,"of",count,"52 weeks",txCount,"txns",transferCount,"transfers",planCount,"plans","actions",allActions,"elapsed",Math.round((performance.now()-start)/1000)+"s");
}
console.log("PASS",count,"annual households",count*52,"weekly cycles",allActions,"actual CRUD actions; independent cent oracle and backup drill");
