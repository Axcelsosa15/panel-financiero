import assert from "node:assert/strict";
import {clientApi,seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {setIdFloor} from "./plansJournal.js";
import {mergeModels} from "../src/sync/merge.js";
import {normalizeImportModel} from "./importModel.js";
import {compute} from "./finance.js";
const storage=new Map();
globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
const day=new Date(2026,11,24),date="2026-12-24",base=seedToModel(initialData(day));
base.propEvals=[];base.investmentAccounts=[];base.investments=[];base.investmentGoals=[];base.savings=[];base.txns=[];
setIdFloor(()=>1900000000000);
const collections=["propEvals","savings","investmentAccounts","investments","investmentGoals"];
const assertIds=m=>{for(const key of collections){assert.equal(m[key].length,2,key);assert.equal(new Set(m[key].map(r=>r.id)).size,2,key);assert.equal(new Set(m[key].map(r=>r.creationId)).size,2,key);}};
const cents=(rows,field)=>rows.reduce((sum,row)=>sum+Math.round(row[field]*100),0);
async function branch(){
 clientApi.applySyncedModel(base);
 await clientApi.createPropEval({firmName:"Firm QA",cost:"7.25",purchaseDate:date});
 await clientApi.createSaving({name:"Ahorro QA",balance:"10.01",apr:0});
 await clientApi.createInvestmentAccount({name:"Broker QA"});
 const a=clientApi.exportModel().investmentAccounts[0];
 await clientApi.createInvestment({name:"Posición QA",currentValue:"8.03",costBasis:"8",investmentAccountId:a.id});
 await clientApi.createInvestmentGoal({name:"Meta QA",targetAmount:"20.01",investmentAccountId:a.id});
 return clientApi.exportModel();
}
const a=await branch(),b=await branch();
for(const key of collections){
 assert.equal(a[key][0].id,b[key][0].id);
 assert.notEqual(a[key][0].creationId,b[key][0].creationId);
}
const merged=mergeModels(base,a,b);assertIds(merged);
assert.equal(cents(merged.propEvals,"cost"),1450);
assert.equal(cents(merged.savings,"balance"),2002);
assert.equal(cents(merged.investments,"currentValue"),1606);
assert.equal(cents(merged.investmentGoals,"targetAmount"),4002);
for(const original of [a,b]){
 const account=merged.investmentAccounts.find(r=>r.creationId===original.investmentAccounts[0].creationId);
 for(const key of ["investments","investmentGoals"])assert.equal(merged[key].find(r=>r.creationId===original[key][0].creationId).investmentAccountId,account.id);
}
assert.equal(merged.txns.length,0);
const state=compute(merged,day);
assert.equal(state.propFirms.spent,14.50);assert.equal(state.propFirms.net,-14.50);
assert.equal(state.savings.totalBalance,20.02);
assert.equal(state.investments.totalValue,16.06);
assert.deepEqual(state.investments.accounts.rows.map(r=>r.totalValue),[8.03,8.03]);
assert.deepEqual(state.investments.goals.rows.map(r=>r.scopeValue),[8.03,8.03]);
assert.deepEqual(state.investments.goals.rows.map(r=>r.remaining),[11.98,11.98]);
for(const key of collections){
 assert.equal(mergeModels(base,a,a)[key].length,1,"same request not duplicated: "+key);
 assert.equal(mergeModels(base,a,merged)[key].length,2,"renumbered retry not duplicated: "+key);
 const restored=normalizeImportModel(JSON.parse(JSON.stringify(merged)));
 assert.deepEqual(restored[key].map(r=>r.creationId),merged[key].map(r=>r.creationId),key+" backup identities");
}
console.log("PASS independent identical patrimony records, costs $14.50, savings $20.02, positions $16.06, goals $40.02, two correctly linked broker accounts, no ledger rows");
clientApi.applySyncedModel(b);
await clientApi.patchInvestmentAccount(b.investmentAccounts[0].id,{name:"Broker B"});
await clientApi.patchPropEval(b.propEvals[0].id,{cost:8.25});
await clientApi.patchInvestment(b.investments[0].id,{currentValue:9.03});
await clientApi.patchSaving(b.savings[0].id,{balance:11.01});
await clientApi.patchInvestmentGoal(b.investmentGoals[0].id,{targetAmount:21.01});
const edited=mergeModels(b,clientApi.exportModel(),merged);
assertIds(edited);
assert.equal(cents(edited.propEvals,"cost"),1550);
assert.equal(cents(edited.savings,"balance"),2102);
assert.equal(cents(edited.investments,"currentValue"),1706);
assert.equal(cents(edited.investmentGoals,"targetAmount"),4102);
assert.equal(edited.investmentAccounts.find(r=>r.creationId===b.investmentAccounts[0].creationId).name,"Broker B");
clientApi.applySyncedModel(b);
// La meta va antes que su cuenta: una cuenta que mide una meta no se quita (PF-AUDIT-016).
// El resultado borrado es el mismo de antes: las cinco filas fuera.
await clientApi.deleteInvestmentGoal(b.investmentGoals[0].id);
await clientApi.deleteInvestmentAccount(b.investmentAccounts[0].id);
await clientApi.deletePropEval(b.propEvals[0].id);
await clientApi.deleteSaving(b.savings[0].id);
await clientApi.deleteInvestment(b.investments[0].id);
const deleted=mergeModels(b,clientApi.exportModel(),merged);
for(const key of collections){assert.equal(deleted[key].length,1,key);assert.equal(deleted[key][0].creationId,a[key][0].creationId,key);}
console.log("PASS edit and delete from stale numeric refs after rekey, no other record affected");

const c=await branch();
const three=mergeModels(base,c,merged);
for(const key of collections){
 assert.equal(three[key].length,3,key);assert.equal(new Set(three[key].map(r=>r.id)).size,3,key);
 assert.equal(mergeModels(base,c,three)[key].length,3,key+" retry");
 const legacy=structuredClone(a);delete legacy[key][0].creationId;
 assert.equal(mergeModels(base,a,legacy)[key].length,1,key+" old backup compatible");
}
for(const original of [a,b,c]){
 const account=three.investmentAccounts.find(r=>r.creationId===original.investmentAccounts[0].creationId);
 for(const key of ["investments","investmentGoals"]) assert.equal(three[key].find(r=>r.creationId===original[key][0].creationId).investmentAccountId,account.id);
}
assert.equal(compute(three,day).propFirms.spent,21.75);
assert.equal(compute(three,day).savings.totalBalance,30.03);
console.log("PASS third offline device, retries, legacy backup and account relationship invariants");

// Deterministic stress: three isolated copies, all five numeric IDs collide
// at the same clock, rekey order may change but exact cents and immutable
// account relationships never may.
let stressChecks=0;
for(let i=0;i<64;i++){
 const branches=[0,1,2].map(device=>{
  const m=structuredClone(base),id=1900000000000+i;
  const token=j=>(i*100+device*10+j+1).toString(16).padStart(32,"0");
  const amount=(1+(i%17)*100+device)/100;
  m.investmentAccounts=[{id,creationId:token(0),name:"Broker QA",sortOrder:1}];
  m.propEvals=[{id,creationId:token(1),firmName:"Firm QA",cost:amount,status:"activa",purchaseDate:date,sortOrder:1}];
  m.savings=[{id,creationId:token(2),name:"Ahorro QA",balance:amount,apr:0,sortOrder:1}];
  m.investments=[{id,creationId:token(3),name:"Posición QA",currentValue:amount,costBasis:amount,investmentAccountId:id,sortOrder:1}];
  m.investmentGoals=[{id,creationId:token(4),name:"Meta QA",targetAmount:amount+10,investmentAccountId:id,sortOrder:1}];
  return m;
 });
 const orderings=[[0,1,2],[2,1,0]];
 for(const [x,y,z] of orderings){
  const m=mergeModels(base,branches[x],mergeModels(base,branches[y],branches[z]));
  const sum=branches.reduce((total,row)=>total+Math.round(row.savings[0].balance*100),0);
  assert.equal(Math.round(compute(m,day).savings.totalBalance*100),sum);
  assert.equal(Math.round(compute(m,day).propFirms.spent*100),sum);
  assert.equal(Math.round(compute(m,day).investments.totalValue*100),sum);stressChecks+=3;
  for(const key of collections){
   assert.equal(m[key].length,3);assert.equal(new Set(m[key].map(row=>row.id)).size,3);
   assert.equal(mergeModels(base,branches[y],m)[key].length,3);stressChecks+=3;
  }
  for(const branch of branches){
   const account=m.investmentAccounts.find(row=>row.creationId===branch.investmentAccounts[0].creationId);
   for(const key of ["investments","investmentGoals"]){assert.equal(m[key].find(row=>row.creationId===branch[key][0].creationId).investmentAccountId,account.id);stressChecks++;}
  }
 }
}
console.log("PASS 64 portfolios, 3 devices, "+stressChecks+" exact cent/identity/link/retry assertions");
