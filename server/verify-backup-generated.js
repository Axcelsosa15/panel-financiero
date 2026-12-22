/** Generated, valid households made using the actual client API, then rehearsed
 * through the restoration utility. No real records, network or disk writes. */
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {weekOf,asDate} from "./finance.js";
import {ensayarRestauracion} from "./ensayo-restauracion.js";
function memory(){const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),clear:()=>m.clear(),key:i=>[...m.keys()][i]??null,get length(){return m.size;}};}
const {clientApi:api,seedToModel}=await import("../src/clientStore.js");
const rng=seed=>{let x=seed>>>0;return n=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x%n;};};
const count=Number(process.env.QA_SEEDS||24),start=Date.now();
for(let seed=1;seed<=count;seed++){
 globalThis.localStorage=memory();const random=rng(seed);
 const initial=seedToModel(initialData());initial.household.name="Hogar generado "+seed;
 await api.importModel(initial,{replace:true});
 const model=()=>api.exportModel(),month=model().months[0],ym=`${month.year}-${String(month.month).padStart(2,"0")}`;
 const days=new Date(month.year,month.month,0).getDate(),date=day=>ym+"-"+String(day).padStart(2,"0");
 const d=[1,7,8,14,15,21,22,days][seed%8],at=date(d),week=weekOf(asDate(at),month.year,month.month);
 const cents=()=>1+random(200000),amt=()=>cents()/100;
 await api.createAccount({name:"Banco QA",kind:"banco",openingBalance:seed%3===0?-amt():amt()});
 await api.createAccount({name:"Ahorro QA",kind:"banco",openingBalance:amt()});
 const [a,b]=model().accounts;
 await api.createCategory({group:"variable",name:"Gasto QA"});
 await api.createBudget({group:"variable",name:"Gasto QA",monthlyAmount:amt(),week:seed%2?week:null});
 await api.createDebt({name:"Deuda QA"});const debt=model().debts[0],min=101.01;
 await api.patchDebt(debt.id,{originalBalance:3000,currentBalance:2150.13,minPayment:min,apr:.12+(seed%6)/100,dueDay:days,overdueMonths:seed%4,plan:{repeat:true,parts:[{date:date(7),amount:50.50},{date:date(days),amount:50.51}]}});
 const txn={monthId:month.id,week,date:at,accountId:a.id};
 await api.createTxn({...txn,section:"ingreso",name:"Cheque QA",amount:amt()});
 await api.createTxn({...txn,section:"variable",name:"Gasto QA",amount:seed%5===0?0:amt()});
 await api.createTxn({...txn,section:"deuda",name:"Deuda QA",amount:20.17});
 await api.createTransfer({fromAccountId:a.id,toAccountId:b.id,amount:12.34,monthId:month.id,week,date:at});
 await api.createPlan({name:"Compra QA",section:"variable",amount:amt(),saved:1,dueDate:at,accountId:a.id});
 await api.createPlan({name:"Ingreso esperado QA",section:"ingreso",amount:75.55,dueDate:at,accountId:a.id});
 const income=model().plans.find(x=>x.name==="Ingreso esperado QA");
 await api.payPlan(income.id,{amount:seed%2?74.44:75.55,date:at,accountId:a.id});
 await api.createInvestmentAccount({name:"Broker QA"});
 const ia=model().investmentAccounts[0];await api.createInvestment({name:"Activo QA",assetClass:"otro",costBasis:amt(),currentValue:amt(),investmentAccountId:ia.id});
 await api.createInvestmentGoal({name:"Meta QA",targetAmount:1000.01,targetDate:at,investmentAccountId:ia.id});
 await api.createSaving({name:"Meta ahorro QA",balance:amt(),apr:.02});
 await api.createPropEval({firmName:"Firma QA",label:"Evaluación",status:seed%2?"pagada":"aprobada",cost:20.01,payoutAmount:75.25,payoutDate:seed%2?at:null});
 await api.saveJournal({date:at,mood:"planeado",note:"Solo prueba QA"});
 const saved=model();assert.equal(saved.txns.filter(x=>x.transferGroupId!=null).length,2);
 const trial=await ensayarRestauracion({formatVersion:1,...saved});
 if(!trial.ok){console.log("FAIL seed",seed,trial.fallas);process.exit(1);}
 if(seed%50===0)console.log("PASS generated fixtures",seed,"of",count,"elapsed",Math.round((Date.now()-start)/1000)+"s");
}
console.log("PASS",count,"rich API-generated backup rehearsals; import, undo, exact cents, linked plans, assets, debts, journals");
