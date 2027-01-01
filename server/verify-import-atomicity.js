import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {clientApi as api,seedToModel} from "../src/clientStore.js";
import {STORAGE_KEY,BACKUP_KEY} from "../src/storageSafety.js";
const data=new Map();let failKey=null;
globalThis.localStorage={getItem:k=>data.get(k)??null,setItem(k,v){if(k===failKey){const e=new Error("quota");e.name="QuotaExceededError";throw e;}data.set(k,String(v));},removeItem:k=>data.delete(k),key:i=>[...data.keys()][i]??null,get length(){return data.size;}};
const initial=seedToModel(initialData(new Date(2026,11,22)));
initial.household.name="QA atomic import";
await api.importModel(initial,{replace:true});
const month=api.exportModel().months.find(x=>x.year===2026&&x.month===12)||api.exportModel().months[0];
const date=month.year+"-"+String(month.month).padStart(2,"0")+"-06";
await api.createAccount({name:"Banco QA",kind:"banco",openingBalance:123.45});
await api.createAccount({name:"Banco QA 2",kind:"banco",openingBalance:100});
await api.createDebt({name:"Acreedor QA"});
await api.createPayment({debtName:"Acreedor QA",amount:7.25,date});
await api.createBudget({group:"fijo",name:"Gasto QA",monthlyAmount:25.05,dueDay:15});
await api.createTxn({monthId:month.id,week:1,section:"variable",name:"Compra QA",date,amount:3.21,accountId:1});
await api.createTransfer({fromAccountId:1,toAccountId:2,amount:1.01,monthId:month.id,week:1,date});
await api.createPlan({name:"Pago futuro QA",section:"variable",amount:20,dueDate:date,accountId:1});
await api.createInvestmentAccount({name:"Broker QA"});
await api.createInvestment({name:"Activo QA",currentValue:100,investmentAccountId:1});
await api.createInvestmentGoal({name:"Meta QA",targetAmount:1000,investmentAccountId:1});
await api.createSaving({name:"Ahorro QA",balance:10,apr:.02});
const valid=api.exportModel();
const before=()=>[data.get(STORAGE_KEY),data.get(BACKUP_KEY)];
const checks=[
 ["duplicate txn",m=>m.txns.push({...m.txns[0]})],
 ["invalid txn amount",m=>m.txns[0].amount="abc"],
 ["negative txn",m=>m.txns[0].amount=-1],
 ["three decimals txn",m=>m.txns[0].amount=.123],
 ["nonexistent month",m=>m.txns[0].monthId=999999],
 ["nonexistent account",m=>m.txns[0].accountId=999999],
 ["week out of range",m=>m.txns[0].week=5],
 ["invalid date",m=>m.txns[0].date="2026-02-31"],
 ["invalid section",m=>m.txns[0].section="???"],
 ["invalid time",m=>m.txns[0].time="27:05"],
 ["invalid account id",m=>m.accounts[0].id=-1],
 ["object account name",m=>m.accounts[0].name={label:"Banco QA"}],
 ["list account name",m=>m.accounts[0].name=["Banco QA","Otro"]],
 ["object investment account name",m=>m.investmentAccounts[0].name={label:"Broker QA"}],
 ["list investment account name",m=>m.investmentAccounts[0].name=["Broker QA"]],
 ["invalid dept amount",m=>m.debts[0].currentBalance="abc"],
 ["invalid APR",m=>m.debts[0].apr="abc"],
 ["APR out of range",m=>m.debts[0].apr=2],
 ["due day out of range",m=>m.debts[0].dueDay=32],
 ["bad overdue month",m=>m.debts[0].overdueMonths=2.5],
 ["malformed override",m=>m.debts[0].overdueOverride="abc"],
 ["invalid budget week",m=>m.budgetLines[0].week=5],
 ["invalid calendar month",m=>m.months[0].month=13],
 ["non numeric year",m=>m.months[0].year="abc"],
 ["bad savings APR",m=>m.savings[0].apr="abc"],
 ["bad plan amount",m=>m.plans[0].amount="abc"],
 ["negative saved plan",m=>m.plans[0].saved=-1],
 ["invalid plan date",m=>m.plans[0].dueDate="2026-02-30"],
 ["bad plan account",m=>m.plans[0].accountId=999999],
 ["dangling holding",m=>m.investments[0].investmentAccountId=999999],
 ["dangling goal",m=>m.investmentGoals[0].investmentAccountId=999999],
 ["invalid plan ID",m=>m.plans[0].id=-2],
 ["malformed journal list",m=>m.journal="not a list"],
 ["missing months",m=>delete m.months],
 ["missing movements",m=>delete m.txns],
 ["unsupported future version",m=>m.formatVersion=99],
 ["versioned missing debts",m=>{m.formatVersion=1;delete m.debts;}],
 ["versioned missing categories",m=>{m.formatVersion=1;delete m.categories;}],
 ["versioned missing budget",m=>{m.formatVersion=1;delete m.budgetLines;}],
 ...["accounts","propEvals","investmentAccounts","investments","investmentGoals","savings","manualPayments","plans","journal"].map(key=>[
   "versioned missing "+key,m=>{m.formatVersion=1;delete m[key];}
 ]),
 ["no replacement consent",m=>m.household.name="Otro",false],
];
const accepted=[];
for(const [name,mutate,replace=true] of checks){
 const snapshot=before(),m=structuredClone(valid);mutate(m);
 try{await api.importModel(m,{replace});accepted.push(name);data.set(STORAGE_KEY,snapshot[0]);if(snapshot[1]==null)data.delete(BACKUP_KEY);else data.set(BACKUP_KEY,snapshot[1]);}
 catch{assert.deepEqual(before(),snapshot,name+" must not touch household nor backup");}
}
console.log("accepted invalid cases:",accepted.join(", ")||"none");
assert.deepEqual(accepted,[]);
// Valid request cannot erase data when the promised backup cannot be written.
const safe=before();failKey=BACKUP_KEY;
assert.throws(()=>api.importModel(initial,{replace:true}),/respaldo/);
assert.throws(()=>api.resetToSeed(),/respaldo/);assert.deepEqual(before(),safe);
console.log("PASS "+checks.length+" rejected imports byte-preserve existing household + backup; quota blocks reset/import");

// CSV linkage of legacy evidence must be safe at preview and write time,
// including ambiguous numeric/string aliases before the original review.
const {clasificar}=await import("../src/banco/clasificar.js");
const {aplicarImportacion}=await import("../src/banco/aplicar.js");
const {leerCsv,reconocer,leerFilas}=await import("../src/banco/csv.js");
const csv=reconocer(leerCsv("Date,Description,Amount\n2026-12-20,COMPRA QA,-7.25\n"));
const [bankRow]=leerFilas(csv.datos,{columnas:csv.columnas,orden:"md"}).filas;
const csvMonth={id:1,year:2026,month:12,kind:"plan"};
const bankAccount={id:1,name:"Cuenta QA",kind:"banco"};
const manual={id:7,monthId:1,week:3,section:"variable",amount:7.25,date:bankRow.fecha,name:"Compra QA",accountId:1};
const related=[
 ["duplicado numérico",[manual,{...manual,name:"Otro"}],[bankAccount]],
 ["alias numérico/texto",[manual,{...manual,id:"7",name:"Otro"}],[bankAccount]],
 ["transferencia legacy",[ {...manual,transfer_group_id:12} ],[bankAccount]],
 ["cuenta duplicada",[manual],[bankAccount,{...bankAccount,id:"1"}]],
 ["referencia de cuenta textual",[{...manual,accountId:"1"}],[bankAccount]],
];
for(const [label,txns,accounts] of related){
  const state={today:"2026-12-24",ledger:[{month:csvMonth,transactions:txns}],accounts:{rows:accounts},settings:{},reconciliationExclusions:[]};
  const model={accounts:structuredClone(accounts),months:[csvMonth],txns:structuredClone(txns),settings:{}};
  const input=JSON.stringify(model);
  const [review]=clasificar({filas:[bankRow],cuentaId:1,state,opciones:{has:Boolean}});
  assert.deepEqual(review.candidatos,[],label+" no puede certificar vínculo");
  assert.equal(review.grupo,"revisar",label+" debe pedir revisión");
  assert.throws(()=>aplicarImportacion(model,{accountId:1,rows:[{...bankRow,accion:"enlazar:7"}]},{today:state.today,fail:m=>{throw Error(m);}}),label);
  assert.equal(JSON.stringify(model),input,label+" no escribe");
}
const otherAccount={id:2,name:"Ahorros QA",kind:"banco"};
const out={...manual,section:"transferencia",transferGroupId:12,transferLeg:"out"};
const incoming={...out,id:8,accountId:2,transferLeg:"in"};
for(const hidden of [
  {...out,id:9,transferGroupId:"12"},
  {...out,id:9,transferGroupId:null,transfer_group_id:12},
  {...out,id:9,transferGroupId:13,transfer_group_id:12},
]){
  const txns=[out,incoming,hidden],accounts=[bankAccount,otherAccount];
  const state={today:"2026-12-24",ledger:[{month:csvMonth,transactions:txns}],accounts:{rows:accounts},settings:{}};
  assert.deepEqual(clasificar({filas:[bankRow],cuentaId:1,state,opciones:{has:Boolean}})[0].candidatos,[],"una tercera pata no puede quedar invisible");
  const model={accounts,months:[csvMonth],txns:structuredClone(txns),settings:{}};
  const input=JSON.stringify(model);
  assert.throws(()=>aplicarImportacion(model,{accountId:1,rows:[{...bankRow,accion:"enlazar:7"}]},{today:state.today,fail:m=>{throw Error(m);}}));
  assert.equal(JSON.stringify(model),input);
}
const invalidDate={...manual,date:"2026-11-31"};
const decemberBank={...bankRow,fecha:"2026-12-01"};
const dateState={today:"2026-12-24",ledger:[{month:csvMonth,transactions:[invalidDate]}],accounts:{rows:[bankAccount]},settings:{}};
assert.deepEqual(clasificar({filas:[decemberBank],cuentaId:1,state:dateState,opciones:{has:Boolean}})[0].candidatos,[]);
const dateModel={accounts:[bankAccount],months:[csvMonth],txns:[structuredClone(invalidDate)],settings:{}};
assert.throws(()=>aplicarImportacion(dateModel,{accountId:1,rows:[{...decemberBank,accion:"enlazar:7"}]},{today:dateState.today,fail:m=>{throw Error(m);}}),/fecha no válida/);
// Ordinary unique numeric identity remains available to explicitly link.
const healthy={today:"2026-12-24",ledger:[{month:csvMonth,transactions:[manual]}],accounts:{rows:[bankAccount]},settings:{},reconciliationExclusions:[]};
assert.deepEqual(clasificar({filas:[bankRow],cuentaId:1,state:healthy,opciones:{has:Boolean}})[0].candidatos,[manual]);
const model={accounts:[bankAccount],months:[csvMonth],txns:[structuredClone(manual)],settings:{}};
assert.equal(aplicarImportacion(model,{accountId:1,rows:[{...bankRow,accion:"enlazar:7"}]},{today:healthy.today,fail:m=>{throw Error(m);}}).enlazados,1);
assert.equal(model.txns[0].bank.ref,bankRow.ref);
console.log("PASS CSV linkage: duplicate IDs, string aliases, legacy transfers, duplicate accounts rejected; healthy manual link still valid");

// Import preview and atomic write must use the same connected numeric identity
// groups as the bank map, rather than treating aliases as separate groups.
for(const hidden of [
 {...out,id:9,transferGroupId:"012"},
 {...out,id:9,transferGroupId:"1.2e1"},
 {...out,id:9,transferGroupId:null,transfer_group_id:" 12 "},
 {...out,id:9,transferGroupId:"012",transfer_group_id:13},
]){
 const txns=[out,incoming,hidden],accounts=[bankAccount,otherAccount];
 const state={today:"2026-12-24",ledger:[{month:csvMonth,transactions:txns}],accounts:{rows:accounts},settings:{}};
 assert.deepEqual(clasificar({filas:[bankRow],cuentaId:1,state,opciones:{has:Boolean}})[0].candidatos,[],"alias must contaminate canonical group");
 const model={accounts,months:[csvMonth],txns:structuredClone(txns),settings:{}};
 const before=JSON.stringify(model);
 assert.throws(()=>aplicarImportacion(model,{accountId:1,rows:[{...bankRow,accion:"enlazar:7"}]},{today:state.today,fail:m=>{throw Error(m);}}),/transferencia incompleta/);
 assert.equal(JSON.stringify(model),before);
}
const {setIdFloor}=await import("./plansJournal.js");
setIdFloor(null);
for(const raw of [1,"01","1e0",17]){
 const legacy={...manual,section:"variable",transferGroupId:null,transfer_group_id:raw,transferLeg:"out"};
 const model={accounts:[bankAccount,otherAccount],months:[csvMonth],txns:[structuredClone(legacy)],settings:{}};
 const before=JSON.stringify(model.txns[0]);
 const imported=aplicarImportacion(model,{accountId:1,rows:[{...bankRow,accion:"transferencia:2"}]},{today:"2026-12-24",fail:m=>{throw Error(m);}});
 assert.equal(imported.transferencias,1);
 assert.equal(JSON.stringify(model.txns[0]),before);
 assert.equal(model.txns[1].transferGroupId,model.txns[2].transferGroupId);
 assert.ok(Number.isSafeInteger(model.txns[1].transferGroupId)&&model.txns[1].transferGroupId>Number(raw),"fresh group must not reuse a legacy alias");
}
{
 const legacy={...manual,section:"variable",transferGroupId:null,transfer_group_id:Number.MAX_SAFE_INTEGER,transferLeg:"out"};
 const model={accounts:[bankAccount,otherAccount],months:[csvMonth],txns:[structuredClone(legacy)],settings:{}};
 const before=JSON.stringify(model);
 assert.throws(()=>aplicarImportacion(model,{accountId:1,rows:[{...bankRow,accion:"transferencia:2"}]},{today:"2026-12-24",fail:m=>{throw Error(m);}}),/identidad.*transferencia/i);
 assert.equal(JSON.stringify(model),before);
}
