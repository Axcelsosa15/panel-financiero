import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { fileURLToPath } from "node:url";
import { openDb,replaceModel } from "./db.js";
import { isoDate,compute } from "./finance.js";
import { shiftDay } from "../src/financialMap.js";
import { paycheckDefaults,planPaycheck } from "../src/paycheck.js";
import { subscriptionPlanId, previewSubscriptionPlan, applySubscriptionPlan } from "./subscriptionPlanBridge.js";
import { appendSubscriptionPrice } from "./subscriptionBook.js";
import { applyPartialLink } from "./partialPlanLinks.js";
import { seedToModel } from "../src/clientModel.js";
import { initialData } from "./initial.js";
import { mergeModels } from "../src/sync/merge.js";

const today="2027-01-01",id="a".repeat(32),due="2027-01-05",accountCreationId="b".repeat(32),actualId="c".repeat(32);
const contract={creationId:id,name:"QA internet",currency:"USD",calendarPolicy:"last-day",anchorDate:due,intervalUnit:"month",intervalCount:1,terms:[{effectiveFrom:today,amountMinor:1234}],pauses:[],priority:"esencial",accountCreationId:null};
const request={contractId:id,cycle:0,cycleDate:due,section:"fijo"};
function fixture(changes={}){
 const m=seedToModel(initialData(new Date(today+"T12:00:00")));
 return {...m,settings:{...m.settings,subscriptionsV1:{version:1,contracts:{[id]:{...structuredClone(contract),...changes}}}}};
}
const planFixture=date=>({id:50,creationId:"d".repeat(32),name:"QA internet",section:"variable",amount:12.34,dueDate:date,accountId:null,saved:null,paidTxnId:null,paidDate:null,sortOrder:1});
const txnFixture=(amount=12.34)=>({id:51,creationId:actualId,name:"QA internet",notes:"",section:"fijo",amount,date:due,paid:1,accountId:null,monthId:1,week:1,sortOrder:1});
/** @param {import("./subscriptionPlanBridge.js").SubscriptionPlanPreview} p */
function draft(p){assert.ok(p.status==="borrador"||p.status==="posible-cobertura");return p;}
/** @param {import("./subscriptionPlanBridge.js").SubscriptionPlanPreview} p */
function linked(p){assert.ok(p.status==="ya-planeado");return p;}
export async function verifySubscriptionPlanBridge(){
 const derived=await subscriptionPlanId(id,0);
 assert.equal(derived,createHash("sha256").update(`panel-financiero:subscription-plan:v1:${id}:0`).digest("hex").slice(0,32));
 assert.notEqual(derived,await subscriptionPlanId(id,1));
 assert.notEqual(derived,await subscriptionPlanId(accountCreationId,0));
 await assert.rejects(()=>subscriptionPlanId(id,-1),/ciclo/);
 const m=fixture(),before=structuredClone(m);
 const preview=draft(previewSubscriptionPlan(m,request,today,derived));
 assert.equal(preview.status,"borrador");assert.equal(preview.entry.amount,12.34);
 assert.throws(()=>applySubscriptionPlan(m,{...request,proof:preview.proof,reviewed:false},today,derived),/confirma/);
 const approved={...request,proof:preview.proof,reviewed:true};
 const applied=applySubscriptionPlan(m,approved,today,derived);
 assert.ok(applied.changed);
 assert.deepEqual(m,before);
 assert.equal(applied.plans.length,1);assert.equal(applied.plans[0].creationId,derived);assert.equal(applied.plans[0].amount,12.34);
 const connected={...m,plans:applied.plans};
 assert.equal(previewSubscriptionPlan(connected,request,today,derived).status,"ya-planeado");
 assert.equal(previewSubscriptionPlan(connected,{...request,section:"variable"},today,derived).status,"ya-planeado","alternate section cannot duplicate");
 assert.equal(applySubscriptionPlan(connected,approved,today,derived).changed,false);
 // Independent devices generate the same ordinary-plan origin identity.
 const other=applySubscriptionPlan(m,approved,today,derived);
 const merged=mergeModels(m,connected,{...m,plans:other.plans},[]);
 assert.equal(merged.plans.filter(p=>p.creationId===derived).length,1);
 // Coincident old data blocks rather than manufacturing a second obligation.
 for(const [key,row] of /** @type {Array<[string, any]>} */ ([
   ["plans",planFixture(due)],["plans",planFixture("2027-01-03")],["plans",planFixture(null)],["txns",txnFixture()],["recurring",{id:1,kind:"recurring",name:"QA internet",startDate:due,cadence:"monthly",dayOfMonth:5,active:true,amount:12.34}],
   ["recurringDrafts",{id:1,name:"QA internet",recurringId:1,date:due,amount:12.34,status:"pending"}]
 ])){
   const changed={...m,[key]:[row]};
   const p=draft(previewSubscriptionPlan(changed,request,today,derived));
   assert.equal(p.status,"posible-cobertura",key);
   assert.throws(()=>applySubscriptionPlan(changed,approved,today,derived),/cobertura o el contrato cambiaron/);
   assert.throws(()=>applySubscriptionPlan(changed,{...approved,proof:p.proof},today,derived),/cobertura o el contrato cambiaron/);
 }
 // A retry with a known manual/imported forecast is not another expense.
 // Ambiguous same-price references remain separate review candidates, not
 // inferred matches. Cheque's exposure is conditional, never settled cash.
 const retryModel=fixture({terms:[{effectiveFrom:today,amountMinor:2999}]});
 const retryQuote=draft(previewSubscriptionPlan(retryModel,request,today,derived));
 const retryApproved={...request,reviewed:true,proof:retryQuote.proof};
 const manual={...planFixture(due),amount:29.99};
 const manualModel={...retryModel,plans:[manual]};
 const beforeManual=structuredClone(manualModel);
 const manualReview=draft(previewSubscriptionPlan(manualModel,request,today,derived));
 assert.equal(manualReview.status,"posible-cobertura");
 assert.equal(manualReview.overlapCounts.plans,1);
 for(const r of [retryApproved,{...retryApproved,proof:manualReview.proof}]){
   assert.throws(()=>applySubscriptionPlan(manualModel,r,today,derived),/cobertura o el contrato cambiaron/);
 }
 assert.deepEqual(manualModel,beforeManual);
 const start=compute(retryModel,new Date(today+"T12:00:00"));
 const untilPayday=state=>planPaycheck(state,{...paycheckDefaults(state),cash:"500",payday:"2027-01-08",net:"500",essentials:"0",weekly:"0",floor:"0",extra:"0"});
 const manualState=compute(manualModel,new Date(today+"T12:00:00"));
 assert.equal(manualState.plans.totalPlanned,29.99);
 assert.equal(manualState.plans.paid.length,0);
 assert.equal(untilPayday(manualState).pendingPlans.knownAmount,29.99);
 assert.equal(untilPayday(manualState).available,untilPayday(start).available);
 const second={...manual,id:52,creationId:"e".repeat(32)};
 const ambiguous={...retryModel,plans:[manual,second]};
 const ambiguousBefore=structuredClone(ambiguous);
 const ambiguousReview=draft(previewSubscriptionPlan(ambiguous,request,today,derived));
 assert.equal(ambiguousReview.status,"posible-cobertura");
 assert.equal(ambiguousReview.overlapCounts.plans,2);
 assert.deepEqual(ambiguousReview.overlap.plans.map(row=>row.id),[50,52]);
 assert.throws(()=>applySubscriptionPlan(ambiguous,{...retryApproved,proof:ambiguousReview.proof},today,derived),/cobertura o el contrato cambiaron/);
 assert.deepEqual(ambiguous,ambiguousBefore);
 const ambiguousState=compute(ambiguous,new Date(today+"T12:00:00"));
 const ambiguousCheque=untilPayday(ambiguousState);
 assert.equal(ambiguousState.plans.paid.length,0);
 assert.equal(ambiguousCheque.pendingPlans.knownAmount,59.98); // exposure if both are real, not certified unique
 assert.equal(ambiguousCheque.available,untilPayday(start).available);
 assert.ok(ambiguousCheque.warnings.some(w=>w.includes("previstos pendientes")));
 const retryApplied=applySubscriptionPlan(retryModel,retryApproved,today,derived);
 const oneLinked={...retryModel,plans:retryApplied.plans};
 assert.equal(applySubscriptionPlan(oneLinked,retryApproved,today,derived).changed,false);
 assert.equal(compute(oneLinked,new Date(today+"T12:00:00")).plans.totalPlanned,29.99);
 assert.equal(linked(previewSubscriptionPlan(oneLinked,request,today,derived)).paymentState,"pendiente");
 // A manual/imported peer may appear after a known cycle is associated.
 // Keep the authoritative link and the two independent rows, but expose
 // the potential coverage rather than calling the entire scope resolved.
 const late={...oneLinked,plans:[...oneLinked.plans,manual]};
 const lateSnapshot=structuredClone(late);
 const lateReview=linked(previewSubscriptionPlan(late,request,today,derived));
 assert.equal(lateReview.overlapCounts?.plans,1);
 assert.deepEqual(lateReview.overlap?.plans?.map(row=>row.id),[50]);
 assert.equal(lateReview.paymentState,"pendiente");
 assert.equal(applySubscriptionPlan(late,retryApproved,today,derived).changed,false);
 assert.deepEqual(late,lateSnapshot);
 assert.equal(untilPayday(compute(late,new Date(today+"T12:00:00"))).pendingPlans.knownAmount,59.98);
 // Distinct dated income and unrelated expenses are not peer obligations.
 const unrelated={...oneLinked,plans:[...oneLinked.plans,{...manual,section:"ingreso"}, {...manual,id:53,creationId:"8".repeat(32),name:"Otro QA",dueDate:"2027-01-22"}]};
 assert.equal(linked(previewSubscriptionPlan(unrelated,request,today,derived)).overlapCounts?.plans??0,0);
 const categorized=fixture({terms:[{effectiveFrom:today,amountMinor:2999}],category:"Suscripciones"});
 const categoryQuote=draft(previewSubscriptionPlan(categorized,request,today,derived));
 const categoryLinked=applySubscriptionPlan(categorized,{...request,reviewed:true,proof:categoryQuote.proof},today,derived);
 const sameCategory={...categorized,plans:[...categoryLinked.plans,{...manual,name:"QA Otra",category:"Suscripciones",amount:11.25}]};
 assert.equal(linked(previewSubscriptionPlan(sameCategory,request,today,derived)).overlapCounts?.plans??0,0,"generic category alone is not evidence");


 const settledPlan={...oneLinked.plans[0],paidTxnId:51,paidDate:due};
 const settled={...retryModel,plans:[settledPlan],txns:[txnFixture(29.99)]};
 const settledEvidence=linked(previewSubscriptionPlan(settled,request,due,derived));
 assert.equal(settledEvidence.paymentState,"registrado");
 assert.equal(settledEvidence.paidMinor,2999);
 assert.equal(settledEvidence.remainingMinor,0);
 const settledWithPeer={...settled,plans:[settledPlan,manual]};
 const paidPeer=linked(previewSubscriptionPlan(settledWithPeer,request,due,derived));
 assert.equal(paidPeer.paymentState,"registrado");
 assert.equal(paidPeer.paidMinor,2999);
 assert.equal(paidPeer.overlapCounts?.plans,1);
 assert.equal(compute(settledWithPeer,new Date(due+"T12:00:00")).plans.paid.length,1);

 const settledState=compute(settled,new Date(due+"T12:00:00"));
 assert.equal(settledState.plans.paid.length,1);
 assert.equal(settledState.plans.totalPlanned,0);
 assert.equal(untilPayday(settledState).pendingPlans.knownAmount,0);
 console.log("PASS retry $29.99: manual forecast blocks, distinct references review only, one settled payment and conditional Cheque exposure");
 const limit={...m,budgetLines:[{id:1,group:"fijo",name:"QA internet",monthlyAmount:12.34}]};
 const pLimit=draft(previewSubscriptionPlan(limit,request,today,derived));
 assert.equal(pLimit.status,"borrador");assert.equal(pLimit.overlapCounts.budget,1);
 assert.throws(()=>applySubscriptionPlan(limit,approved,today,derived),/cobertura o el contrato cambiaron/);
 assert.equal(applySubscriptionPlan(limit,{...approved,proof:pLimit.proof},today,derived).plans.length,1);
 for(const [contractPatch,status] of [[{terms:[{effectiveFrom:today,amountMinor:null}]},"por-confirmar"],[{terms:[{effectiveFrom:today,amountMinor:0}]},"sin-importes"],[{trialUntil:"2027-02-01"},"no-disponible"],[{cancelAt:due},"no-disponible"],[{pauses:[{from:due,until:"2027-01-06"}]},"no-disponible"],[{accountCreationId},"por-confirmar"]]){
   assert.equal(previewSubscriptionPlan(fixture(contractPatch),request,today,derived).status,status);
 }
 assert.equal(previewSubscriptionPlan(m,request,"2027-01-06",derived).status,"no-disponible");
 const priced={...m,settings:{...m.settings,subscriptionsV1:appendSubscriptionPrice(m.settings.subscriptionsV1,id,{effectiveFrom:due,amountMinor:1235},today)}};
 assert.throws(()=>applySubscriptionPlan(priced,approved,today,derived),/cobertura o el contrato cambiaron/);
 assert.equal(previewSubscriptionPlan({...priced,plans:applied.plans},request,today,derived).status,"revisar");
 assert.equal(previewSubscriptionPlan({...connected,plans:[...applied.plans,{...applied.plans[0],id:3,creationId:derived.toUpperCase()}]},request,today,derived).status,"revisar");
 assert.equal(previewSubscriptionPlan({...m,settings:{...m.settings,assistedPlanning:{templates:{[derived]:{}},transfers:{}}}},request,today,derived).status,"revisar");
 // Amount/date edits cannot silently cause another plan to be generated.
 assert.equal(previewSubscriptionPlan({...connected,plans:[{...applied.plans[0],dueDate:"2027-01-06"}]},request,today,derived).status,"revisar");
 // Full payment only if existing registered movement verifies exactly, no
 // duplicate claims, future, transfer or malformed evidence.
 const paidPlan={...applied.plans[0],paidTxnId:51,paidDate:due};
 const paid={...connected,plans:[paidPlan],txns:[txnFixture()]};
 let view=linked(previewSubscriptionPlan(paid,request,due,derived));
 assert.equal(view.paymentState,"registrado");assert.equal(view.paidMinor,1234);assert.equal(view.remainingMinor,0);
 for(const txns of [[],[{...txnFixture(),amount:12.35}],[{...txnFixture(),paid:0}],[{...txnFixture(),transfer_group_id:1}],[{...txnFixture(),transfer_leg:"in"}],[{...txnFixture(),account_id:777}],[{...txnFixture(),creationId:null}],[txnFixture(),{...txnFixture(),id:99,creationId:actualId.toUpperCase()}],[txnFixture(),{...txnFixture(),id:"051",creationId:"e".repeat(32)}]]){
  assert.equal(linked(previewSubscriptionPlan({...paid,txns},request,due,derived)).paymentState,"por-confirmar");
 }
 assert.equal(linked(previewSubscriptionPlan(paid,request,today,derived)).paymentState,"por-confirmar","future movement not actual");
 assert.equal(linked(previewSubscriptionPlan({...paid,plans:[paidPlan,{...planFixture(due),paidTxnId:51}]},request,due,derived)).paymentState,"por-confirmar");
 assert.equal(linked(previewSubscriptionPlan({...paid,plans:[paidPlan,{...planFixture(due),paidTxnId:"051"}]},request,due,derived)).paymentState,"por-confirmar");
 const partialModel={...connected,txns:[txnFixture(5.01)]};
 const partialPlans=applyPartialLink(partialModel,{planId:applied.plans[0].id,txnId:51,reviewedRemaining:1234,reviewedActual:501,reviewedDate:due,reviewedDueDate:due,acceptExcess:false},due,()=>"f".repeat(32));
 view=linked(previewSubscriptionPlan({...partialModel,plans:partialPlans},request,due,derived));
 assert.equal(view.paymentState,"parcial");assert.equal(view.paidMinor,501);assert.equal(view.remainingMinor,733);
 assert.equal(linked(previewSubscriptionPlan({...partialModel,plans:partialPlans,txns:[txnFixture(5.02)]},request,due,derived)).paymentState,"por-confirmar");
 // Explicit unassigned is fine; a purported account must be unique.
 const withAccount=fixture({accountCreationId});withAccount.accounts=[{id:1,creationId:accountCreationId,name:"QA cuenta",kind:"banco"}];
 assert.equal(draft(previewSubscriptionPlan(withAccount,request,today,derived)).entry.accountId,1);
 withAccount.accounts.push({id:2,creationId:accountCreationId.toUpperCase(),name:"Alias QA",kind:"banco"});
 assert.equal(previewSubscriptionPlan(withAccount,request,today,derived).status,"por-confirmar");

 // Two runtimes: test actual client methods and disposable HTTP/SQLite.
 // Use today's civil date for the production entry point, not the test clock.
 const actualToday=isoDate(new Date()),actualDue=shiftDay(actualToday,3);
 const initial=seedToModel(initialData());
 const local={...initial,settings:{...initial.settings,subscriptionsV1:{version:1,contracts:{[id]:{...contract,anchorDate:actualDue,terms:[{effectiveFrom:actualToday,amountMinor:1234}]}}}}};
 const liveRequest={contractId:id,cycle:0,cycleDate:actualDue,section:"fijo"};
 const cache=new Map();
 globalThis.localStorage={get length(){return cache.size;},getItem:k=>cache.get(k)??null,setItem:(k,v)=>{cache.set(k,String(v));},removeItem:k=>{cache.delete(k);},key:i=>[...cache.keys()][i]??null,clear:()=>{cache.clear();}};
 const {clientApi,getHouseholdGeneration,noteRemoteHouseholdReplacement}=await import("../src/clientStore.js");
 await clientApi.importModel(local,{replace:true});
 let baseline=clientApi.exportModel(),q=draft(await clientApi.previewSubscriptionPlan(liveRequest));
 assert.deepEqual(clientApi.exportModel(),baseline);
 let approvedLive={...liveRequest,reviewed:true,proof:q.proof};
 const oldGeneration=getHouseholdGeneration();noteRemoteHouseholdReplacement();
 await assert.rejects(()=>clientApi.createSubscriptionPlan(approvedLive,oldGeneration),/hogar cambió/);
 await clientApi.changeSubscription({action:"price",id,expected:baseline.settings.subscriptionsV1.contracts[id],term:{effectiveFrom:actualDue,amountMinor:1235}});
 baseline=clientApi.exportModel();
 await assert.rejects(()=>clientApi.createSubscriptionPlan(approvedLive),/contrato cambiaron/);
 assert.deepEqual(clientApi.exportModel(),baseline);
 q=draft(await clientApi.previewSubscriptionPlan(liveRequest));approvedLive={...liveRequest,reviewed:true,proof:q.proof};
 const saved=await clientApi.createSubscriptionPlan(approvedLive),after=clientApi.exportModel();
 assert.equal(saved.plans.totalPlanned,12.35);assert.equal(after.plans.length,1);
 assert.deepEqual({...after,plans:baseline.plans},baseline);
 assert.deepEqual(compute(after,new Date()).ledger,compute(baseline,new Date()).ledger);
 await clientApi.createSubscriptionPlan(approvedLive);assert.deepEqual(clientApi.exportModel(),after);
 // HTTP preview is read-only; invalid confirmation and stale price fail
 // without a new plan, and the accepted cycle inserts exactly one row.
 const dir=mkdtempSync(join(tmpdir(),"pf-subscription-plan-")),file=join(dir,"qa.db");
 const db=openDb(file);replaceModel(db,local);db.close();
 const socket=createServer();await new Promise(resolve=>socket.listen(0,"127.0.0.1",()=>resolve(undefined)));
 const address=socket.address();assert.ok(address&&typeof address==="object");const port=address.port;await new Promise(resolve=>socket.close(resolve));
 const server=spawn(process.execPath,[fileURLToPath(new URL("./index.js",import.meta.url))],{env:{...process.env,DB_PATH:file,PANEL_BACKUPS_DIR:join(dir,"backup"),PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:"ignore"});
 const ask=async(method,path,body)=>{const r=await fetch(`http://127.0.0.1:${port}${path}`,{method,headers:{"Content-Type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)});return {status:r.status,data:await r.json()};};
 try{
  let ready=false;for(let i=0;i<50;i++){try{if((await ask("GET","/api/export.json")).status===200){ready=true;break;}}catch{/* waiting for isolated server */}await new Promise(r=>setTimeout(r,100));}
  assert.equal(ready,true);
  const httpBefore=(await ask("GET","/api/export.json")).data;
  const first=await ask("POST","/api/subscriptions/plan-preview",liveRequest);assert.equal(first.status,200);
  assert.deepEqual((await ask("GET","/api/export.json")).data,httpBefore);
  const httpApproved={...liveRequest,reviewed:true,proof:first.data.proof};
  assert.equal((await ask("POST","/api/subscriptions/plan",{...httpApproved,reviewed:false})).status,400);
  assert.equal((await ask("POST","/api/subscriptions/plan",httpApproved)).status,200);
  const httpAfter=(await ask("GET","/api/export.json")).data;
  assert.equal(httpAfter.plans.length,1);assert.deepEqual({...httpAfter,plans:httpBefore.plans},httpBefore);
  assert.equal((await ask("POST","/api/subscriptions/plan",httpApproved)).status,200);
  assert.deepEqual((await ask("GET","/api/export.json")).data,httpAfter);
  assert.equal((await ask("POST","/api/subscriptions/plan-preview",liveRequest)).data.status,"ya-planeado");
 }finally{if(server.exitCode===null){server.kill();await new Promise(r=>server.once("exit",r));}rmSync(dir,{recursive:true,force:true});}
 console.log("PASS subscription plan runtime: client+HTTP SQLite, review stale and old home blocked, exact plan once, ledger untouched");
 console.log("PASS subscription-to-plan bridge: strong cycle identity, deterministic replay/two devices, exact review, overlap block, unknown/zero/trial/price change, direct and partial evidence, no second ledger");
}
if(import.meta.url===new URL(process.argv[1],"file:").href)await verifySubscriptionPlanBridge();
