/** A stale device may still use the original numeric ID after another device
 * rekeys its bank account. Never transfer that device's balance edit to a
 * different bank. Independent identical creations are evidence, not retries. */
import assert from "node:assert/strict";
import {clientApi,seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {setIdFloor} from "./plansJournal.js";
import {mergeModels} from "../src/sync/merge.js";
import {normalizeImportModel} from "./importModel.js";
import {bankDirectorySignature} from "./bankDirectory.js";
import {cuentaDeCategoria} from "../src/simple/topes.js";
import {accountWidgets} from "../src/accountWidgets.js";
import {liquidCashToday,paycheckDefaults} from "../src/paycheck.js";
import {calidadSaldos,trazaLiquido} from "../src/trazaCuentas.js";
import {buildBankFlow} from "../src/bankFlow.js";
import {projectAccounts} from "../src/financialMap.js";
const s=new Map();
globalThis.localStorage={getItem:k=>s.get(k)??null,setItem:(k,v)=>s.set(k,String(v)),removeItem:k=>s.delete(k)};
const base=seedToModel(initialData(new Date(2026,11,26)));base.accounts=[];base.txns=[];delete base.settings.topes;
async function create(name,balance,category=null){
 clientApi.applySyncedModel(base);await clientApi.createAccount({name,kind:"banco",openingBalance:balance});
 const row=clientApi.exportModel().accounts[0];
 if(category)await clientApi.patchSettings({topes:[{categoria:category,seccion:"variable",semana:20,cuentaId:row.id}]});
 return clientApi.exportModel();
}
const amount=(m,name)=>m.accounts.find(a=>a.name===name)?.openingBalance;
try{
 setIdFloor(()=>1900000000000);
 const a=await create("Banco A QA","10.01"),b=await create("Banco B QA","20.02","Comida");
 assert.equal(a.accounts[0].id,b.accounts[0].id);
 const cloud=mergeModels(base,a,b);
 clientApi.applySyncedModel(b);await clientApi.patchAccount(b.accounts[0].id,{openingBalance:"25.03"});const local=clientApi.exportModel();
 const conflicts=[],merged=mergeModels(b,local,cloud,conflicts);
 assert.equal(amount(merged,"Banco A QA"),10.01,"unrelated bank must keep its own balance");
 assert.equal(amount(merged,"Banco B QA"),25.03,"edited bank must retain its edit");
 assert.equal(merged.accounts.reduce((n,row)=>n+Math.round(row.openingBalance*100),0),3504);
 assert.equal(conflicts.length,0,"independent edit is not a field conflict");
 clientApi.applySyncedModel(normalizeImportModel(merged));const st=await clientApi.state();
 assert.equal(st.accounts.rows.find(a=>a.id===cuentaDeCategoria(st,"variable","Comida")).name,"Banco B QA");
 console.log("PASS stale account rekey: Banco A $10.01, Banco B edited to $25.03, total $35.04, category correct");
 const same1=await create("Cuenta QA","7.25"),same2=await create("Cuenta QA","7.25");
 assert.notEqual(same1.accounts[0].creationId,same2.accounts[0].creationId);
 const both=mergeModels(base,same1,same2);assert.equal(both.accounts.length,2);
 assert.equal(both.accounts.reduce((n,row)=>n+Math.round(row.openingBalance*100),0),1450);
 assert.equal(mergeModels(base,same1,same1).accounts.length,1);
 assert.equal(new Set(normalizeImportModel(both).accounts.map(a=>a.creationId)).size,2);
 console.log("PASS independent identical account creation preserved, retry deduplicated, backup IDs retained");
 clientApi.applySyncedModel(both);const ambiguous=await clientApi.state();
 assert.equal(accountWidgets(ambiguous).cash.registered,14.50);assert.equal(accountWidgets(ambiguous).cash.amount,null);
 assert.equal(paycheckDefaults(ambiguous).cash,"");assert.equal(liquidCashToday(ambiguous),"14.5");
 assert.ok([...calidadSaldos(ambiguous).values()].every(reasons=>reasons.some(x=>x.includes("Nombre de cuenta repetido"))));
 assert.ok(trazaLiquido(ambiguous).provisional.some(x=>x.includes("Nombre de cuenta repetido")));
 const bank=buildBankFlow(ambiguous,{}, {from:ambiguous.today,to:ambiguous.today});
 assert.equal(bank.exceptionCounts["duplicate-account-label"],2);
 assert.ok(bank.incomplete);
 assert.ok(projectAccounts(ambiguous,ambiguous.today).provisional);
 await clientApi.patchAccount(both.accounts[1].id,{name:"Cuenta QA distinta"});
 const confirmed=await clientApi.state();assert.equal(paycheckDefaults(confirmed).cash,"14.5");
 console.log("PASS same-label accounts remain visibly provisional; renaming restores confirmed cash without rewriting cents");

 // Institution and card aliases are metadata, not extra balances. They
 // must follow the original account identity through both rekeys.
 const directoryBranch=async(name,balance,suffix)=>{
  const m=await create(name,balance,"Comida"),id=m.accounts[0].id;
  await clientApi.saveBankDirectory({expected:bankDirectorySignature(m.settings.bankDirectory),directory:{
    version:1,institutions:[{id:"inst-"+suffix,name:"Institución "+suffix}],assignments:[{accountId:id,institutionId:"inst-"+suffix}],
    cards:[{id:"card-"+suffix,name:"Alias "+suffix,accountId:id}]
  }});
  return clientApi.exportModel();
 };
 const dirA=await directoryBranch("Banco A QA","10.01","a"),dirB=await directoryBranch("Banco B QA","20.02","b");
 const dirCloud=mergeModels(base,dirA,dirB);
 clientApi.applySyncedModel(dirB);await clientApi.patchAccount(dirB.accounts[0].id,{openingBalance:"25.03"});
 const dirMerged=normalizeImportModel(mergeModels(dirB,clientApi.exportModel(),dirCloud));
 assert.equal(dirMerged.accounts.length,2);
 for(const suffix of ["a","b"]){
  const name=suffix==="a"?"Banco A QA":"Banco B QA",row=dirMerged.accounts.find(a=>a.name===name);
  assert.equal(dirMerged.settings.bankDirectory.assignments.find(a=>a.institutionId==="inst-"+suffix).accountId,row.id);
  assert.equal(dirMerged.settings.bankDirectory.cards.find(a=>a.id==="card-"+suffix).accountId,row.id);
 }
 assert.equal(amount(dirMerged,"Banco A QA"),10.01);assert.equal(amount(dirMerged,"Banco B QA"),25.03);
 console.log("PASS stale account rekey preserves institution and card alias hierarchy, without extra assets");
 for(let i=0;i<64;i++){
  setIdFloor(()=>1900000010000+i*10);
  const a=await create(`A ${i}`,(101+i)/100),b=await create(`B ${i}`,(201+i)/100,"Comida");
  const cloud=mergeModels(base,a,b);
  clientApi.applySyncedModel(b);await clientApi.patchAccount(b.accounts[0].id,{openingBalance:(301+i)/100});
  const edit=clientApi.exportModel(),m=mergeModels(b,edit,cloud);
  assert.equal(amount(m,`A ${i}`),(101+i)/100);assert.equal(amount(m,`B ${i}`),(301+i)/100);
  assert.equal(m.accounts.find(a=>a.id===m.settings.topes[0].cuentaId).name,`B ${i}`);
  assert.equal(m.txns.length,0);
 }
 console.log("PASS 64 stale-balance scenarios, exact account identities/relationships");
}finally{setIdFloor(null);}
