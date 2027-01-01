import {guardarChoques,leerChoques} from "../src/sync/choques.js";
/** A remote account's numeric ID can change when two devices create accounts
 * offline. The category's debit account must follow that account, never a
 * coincident ID. Preserve an account when another device links a category. */
import assert from "node:assert/strict";
import {clientApi,seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {setIdFloor} from "./plansJournal.js";
import {mergeModels} from "../src/sync/merge.js";
import {normalizeImportModel} from "./importModel.js";
import {cuentaDeCategoria} from "../src/simple/topes.js";
const s=new Map();
globalThis.localStorage={getItem:k=>s.get(k)??null,setItem:(k,v)=>s.set(k,String(v)),removeItem:k=>s.delete(k)};
const base=seedToModel(initialData(new Date(2026,11,26)));base.accounts=[];base.txns=[];delete base.settings.topes;
const top=(categoria,cuentaId,semana=20)=>({categoria,seccion:"variable",dia:null,semana,cuentaId});
const create=async (household,name,amount,category=null)=>{
 clientApi.applySyncedModel(household);
 await clientApi.createAccount({name,kind:"banco",openingBalance:amount});
 const id=clientApi.exportModel().accounts.at(-1).id;
 if(category)await clientApi.patchSettings({topes:[top(category,id)]});
 return clientApi.exportModel();
};
const target=(m,row)=>{
 const account=m.accounts.find(x=>x.id===row.cuentaId);assert.ok(account,"valid account link");return account.name;
};
const verify=async(m,name,category="Comida")=>{
 const normal=normalizeImportModel(m);clientApi.applySyncedModel(normal);
 const state=await clientApi.state(),id=cuentaDeCategoria(state,"variable",category);
 assert.equal(state.accounts.rows.find(x=>x.id===id)?.name,name,"category must select intended account");
 assert.equal(m.txns.length,0);assert.equal(normal.settings.topes.find(x=>x.categoria===category).cuentaId,id);
};
try{
 setIdFloor(()=>1900000000000);
 const a=await create(base,"Banco A QA","10.01"),b=await create(base,"Banco B QA","20.02","Comida");
 assert.equal(a.accounts[0].id,b.accounts[0].id);
 for(const [local,remote] of [[a,b],[b,a]]){
  const m=mergeModels(base,local,remote);
  assert.equal(m.accounts.length,2);assert.equal(m.accounts.reduce((n,x)=>n+Math.round(x.openingBalance*100),0),3003);
  await verify(m,"Banco B QA");
 }
 console.log("PASS same-clock separate bank accounts: category selects Banco B $20.02, not Banco A $10.01");
 const a2=await create(base,"Banco A QA","10.01","Comida");
 for(const [local,remote] of [[a2,b],[b,a2]]){
  const conflicts=[];const m=mergeModels(base,local,remote,conflicts);
  const localName=local.accounts[0].name,remoteName=remote.accounts[0].name;
  await verify(m,localName);
  const conflict=conflicts.find(c=>c.lista==="settings.topes"&&c.ruta[0]==="variable:comida");
  assert.ok(conflict);assert.equal(target(m,conflict.queda),localName);assert.equal(target(m,conflict.descartado),remoteName);
  const withNotice=guardarChoques(m,conflicts);
  clientApi.applySyncedModel(withNotice);
  const notice=leerChoques(clientApi.exportModel().settings).find(c=>c.lista==="settings.topes");
  await clientApi.resolveSyncConflict(notice.id,{usar:true});
  await verify(clientApi.exportModel(),remoteName);
 }
 console.log("PASS concurrent category assignments: chosen and discarded alternatives retain correct links");
 const existing=await create(base,"Cuenta existente QA","40.05");
 const id=existing.accounts[0].id;
 clientApi.applySyncedModel(existing);await clientApi.deleteAccount(id);const deleted=clientApi.exportModel();
 clientApi.applySyncedModel(existing);await clientApi.patchSettings({topes:[top("Comida",id)]});const linked=clientApi.exportModel();
 for(const [local,remote] of [[deleted,linked],[linked,deleted]]){
  const m=mergeModels(existing,local,remote);assert.equal(m.accounts.length,1);assert.equal(m.accounts[0].openingBalance,40.05);await verify(m,"Cuenta existente QA");
 }
 assert.equal(mergeModels(existing,deleted,deleted).accounts.length,0);
 console.log("PASS deletion racing category assignment: preserve account and exact balance; no resurrection of agreed deletion");
 for(let i=0;i<64;i++){
  setIdFloor(()=>1900000001000+i*10);
  const left=await create(base,`Banco A ${i}`,(i+1)/100),right=await create(base,`Banco B ${i}`,(i+101)/100,"Comida");
  const joined=mergeModels(base,left,right);await verify(joined,`Banco B ${i}`);
  assert.equal(joined.accounts.reduce((n,x)=>n+Math.round(x.openingBalance*100),0),2*i+102);
 }
 console.log("PASS 64 synthetic collision cases and backup round-trip");
}finally{setIdFloor(null);}
