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
