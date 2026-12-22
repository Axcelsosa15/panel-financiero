/** Optional compatibility test: use actual CRUD from an older repository checkout
 * to generate a valid household, then import it with candidate API. Synthetic. */
import assert from "node:assert/strict";
import path from "node:path";
import {pathToFileURL} from "node:url";
import {initialData} from "./initial.js";
import {seedToModel,clientApi as current} from "../src/clientStore.js";
import {STORAGE_KEY} from "../src/storageSafety.js";
const oldRoot=process.env.QA_OLD_ROOT;assert.ok(oldRoot,"Provide local checkout of prior main.");
const {seedToModel:oldSeed,clientApi:old}=await import(pathToFileURL(path.join(oldRoot,"src/clientStore.js")).href);
const {initialData:oldInitial}=await import(pathToFileURL(path.join(oldRoot,"server/initial.js")).href);
function memory(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};}
const count=Number(process.env.QA_LEGACY_SEEDS||32),cents=n=>Math.round(Number(n)*100);
for(let i=1;i<=count;i++){
 globalThis.localStorage=memory();
 const priorModel=oldSeed(oldInitial());priorModel.household.name="QA old main "+i;localStorage.setItem(STORAGE_KEY,JSON.stringify(priorModel));await old.clearUndo();
 const month=old.exportModel().months[0],ym=month.year+"-"+String(month.month).padStart(2,"0"),date=ym+"-16";
 await old.createAccount({name:"Banco anterior QA",kind:"banco",openingBalance:i%4===0?-18.99:700.01});
 await old.createAccount({name:"Tarjeta anterior QA",kind:"tarjeta",openingBalance:120.25});
 await old.createDebt({name:"Deuda anterior QA"});const debt=old.exportModel().debts[0];await old.patchDebt(debt.id,{currentBalance:400.01,apr:i%2?null:.17,minPayment:50.25,dueDay:18});
 const [a,b]=old.exportModel().accounts;
 const base={monthId:month.id,week:3,date};
 await old.createTxn({...base,name:"Gasto anterior QA",section:"variable",amount:17.25,accountId:a.id});
 await old.createTxn({...base,name:"Compra tarjeta anterior QA",section:"fijo",amount:11.11,accountId:b.id});
 await old.createTxn({...base,name:"No asignado anterior QA",section:"variable",amount:i%3===0?null:0,accountId:null});
 await old.createTransfer({...base,fromAccountId:a.id,toAccountId:b.id,amount:30.01});
 await old.createBudget({group:"variable",name:"Gasto anterior QA",monthlyAmount:100.25,week:3});
 await old.createPlan({name:"Previsto anterior QA",section:"variable",amount:55.01,dueDate:date,accountId:a.id});
 const plan=old.exportModel().plans[0];await old.payPlan(plan.id,{amount:55.01,date,accountId:a.id});
 await old.createInvestmentAccount({name:"Broker anterior QA"});const invAccount=old.exportModel().investmentAccounts[0];
 await old.createInvestment({name:"Activo anterior QA",assetClass:"otro",currentValue:100.25,costBasis:80.01,investmentAccountId:invAccount.id});
 await old.createInvestmentGoal({name:"Meta anterior QA",targetAmount:200,targetDate:date,investmentAccountId:invAccount.id});
 const legacy=old.exportModel(),before=await old.state();
 // Isolated fresh destination: neither local storage nor undo belongs to old browser.
 globalThis.localStorage=memory();localStorage.setItem(STORAGE_KEY,JSON.stringify(seedToModel(initialData())));await current.clearUndo();
 const newState=await current.importModel(i%2?legacy:{formatVersion:1,...legacy},{replace:true}),after=current.exportModel();
 const pick=(rows,fields)=>rows.map(row=>fields.map(k=>row[k]??null)).sort();
 for(const [collection,fields] of Object.entries({
  txns:["id","name","amount","date","accountId","transferGroupId","transferLeg"],
  accounts:["id","name","kind","openingBalance"],
  debts:["id","name","currentBalance","apr","minPayment","dueDay"],
  plans:["id","name","amount","accountId","paidTxnId","paidDate"],
  budgetLines:["id","name","group","monthlyAmount","week"],
  investments:["id","name","currentValue","costBasis","investmentAccountId"],
  investmentGoals:["id","name","targetAmount","targetDate","investmentAccountId"],
 }))assert.deepEqual(pick(after[collection],fields),pick(legacy[collection],fields),"legacy seed "+i+" "+collection);
 assert.equal(after.household.name,legacy.household.name);
 for(const part of ["liquid","investments","savings","debts","netWorth"])assert.equal(cents(newState.balance[part]),cents(before.balance[part]),"legacy balance "+part);
}
console.log("PASS",count,"actual previous-main exports, legacy/unversioned and versioned, preserved ids/links/values and cent-equivalent balances");
