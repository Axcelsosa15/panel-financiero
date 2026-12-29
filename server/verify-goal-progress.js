import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {spawn} from "node:child_process";
import net from "node:net";
import {normalizeGoalMetadata,applyGoalContribution,goalContributionSummary,inspectGoalContributions} from "./goalProgress.js";
import {normalizeImportModel} from "./importModel.js";
import {openDb,loadModel,replaceModel} from "./db.js";
import {initialData} from "./initial.js";
import {compute} from "./finance.js";
import {mergeModels} from "../src/sync/merge.js";
import {resumenMetas} from "../src/simple/metasResumen.js";
import {explicitGoalForPlan,goalPlanRows} from "../src/simple/goalLinks.js";
const TODAY="2026-12-29",fail=m=>{throw new Error(m)},id=letter=>letter.repeat(32);
function entry(letter,date,amount,kind="deposit"){return {id:id(letter),kind,date,amount,note:null};}
const oct=entry("a","2026-10-15",100.01),nov=entry("b","2026-11-10",100.01),withdrawal=entry("c","2026-11-20",.02,"withdrawal");
const legacy={id:1,name:"Meta QA",targetAmount:500,targetDate:"2027-06-01",investmentAccountId:null,notes:null,sortOrder:1};
const history={...legacy,paused:false,contributions:[oct,nov,withdrawal]};
assert.deepEqual(normalizeGoalMetadata(legacy),{});
assert.deepEqual(normalizeGoalMetadata(history),{paused:false,contributions:[oct,nov,withdrawal]});
for(const row of [
 {...oct,id:"bad"},
 {...oct,amount:".01"},
 {...oct,amount:.005},
 {...oct,amount:0},
 {...oct,amount:-1},
 {...oct,amount:100000001},
 {...oct,amount:[100]},
 {...oct,date:"2026-11-31"},
 {...oct,date:"2026-10-15T10:00:00Z"},
 {...oct,kind:"profit"},
 {...oct,note:{text:"bad"}},
]){
 assert.throws(()=>normalizeGoalMetadata({...legacy,contributions:[row]}));
}
assert.throws(()=>normalizeGoalMetadata({...legacy,paused:"false"}));
assert.throws(()=>normalizeGoalMetadata({...legacy,contributions:[oct,{...oct,amount:1}]}),/identidad/);
assert.throws(()=>normalizeGoalMetadata({...legacy,contributions:null}));
const next=applyGoalContribution(legacy,{addContribution:{...oct,amount:"100,01"}},fail,TODAY);
assert.deepEqual(next,[oct]);
assert.deepEqual(applyGoalContribution({...legacy,contributions:next},{addContribution:oct},fail,TODAY),next,"operation retry does not duplicate");
assert.throws(()=>applyGoalContribution({...legacy,contributions:next},{addContribution:{...oct,amount:1}},fail,TODAY),/identidad/);
assert.deepEqual(applyGoalContribution({...legacy,contributions:next},{removeContributionId:oct.id,expectedContribution:oct},fail,TODAY),[]);
const replacement={...oct,id:id("9"),amount:100.02};
const editAction={editContribution:{expected:oct,next:replacement}};
const edited={...replacement,lineageId:oct.id,replaces:oct.id};
assert.deepEqual(applyGoalContribution({...legacy,contributions:next},editAction,fail,TODAY),[edited]);
assert.deepEqual(applyGoalContribution({...legacy,contributions:[edited]},editAction,fail,TODAY),[edited]);
assert.throws(()=>applyGoalContribution({...legacy,contributions:[{...oct,amount:5}]},{removeContributionId:oct.id,expectedContribution:oct},fail,TODAY),/cambió/);
assert.throws(()=>applyGoalContribution({...legacy,contributions:[{...edited,amount:5}]},editAction,fail,TODAY),/cambió/);
assert.throws(()=>applyGoalContribution({...legacy,contributions:[oct]},{editContribution:{expected:oct,next:{...oct,amount:5}}},fail,TODAY),/identidad nueva/);
assert.deepEqual(applyGoalContribution({...legacy,contributions:[edited]},{removeContributionId:edited.id,expectedContribution:edited},fail,TODAY),[]);
assert.throws(()=>applyGoalContribution(legacy,{addContribution:{...oct,date:"2027-01-01"}},fail,TODAY),/ya realizados/);
assert.throws(()=>applyGoalContribution(legacy,{addContribution:oct,paused:true},fail,TODAY),/Confirma únicamente/);
const evidence=goalContributionSummary(history,TODAY,300);
assert.equal(evidence.total,200);
assert.deepEqual(evidence.monthly,[{month:"2026-10",count:1,net:100.01},{month:"2026-11",count:2,net:99.99},{month:"2026-12",count:0,net:null}]);
assert.deepEqual(evidence.estimate,{date:"2027-03-31",days:92,net:200,observationDays:61,from:"2026-10",to:"2026-11"});
for(const args of [
 [legacy,TODAY,300],
 [{...history,contributions:[oct]},TODAY,300],
 [{...history,contributions:[oct,entry("b","2026-12-01",100)]},TODAY,300],
 [{...history,contributions:[oct,entry("b","2026-11-02",200,"withdrawal")]},TODAY,300],
 [history,TODAY,null],[history,TODAY,0],[history,TODAY,300,true],[history,TODAY,100000000],
 [{...history,contributions:[...history.contributions,{...oct,amount:99}]},TODAY,300],
 [{...history,contributions:[...history.contributions,entry("d","2027-01-01",1)]},TODAY,300],
]){
 assert.equal(goalContributionSummary(...args).estimate,null);
}
assert.equal(inspectGoalContributions({...history,contributions:[oct,{...oct,amount:99},nov]},TODAY).pending,2);
assert.equal(inspectGoalContributions({...history,contributions:[oct,{...oct,amount:99},nov]},TODAY).rows.length,1);
const zero=goalContributionSummary({...legacy,contributions:[oct,entry("b","2026-10-20",100.01,"withdrawal")]},TODAY,300);
assert.equal(zero.monthly[0].net,0,"confirmed zero net differs from missing month");
assert.equal(zero.monthly[1].net,null);
console.log("PASS exact contribution evidence, immutable retry, adverse dates/ids/amounts, pause/no-rhythm and ETA");

const {seedToModel,clientApi}=await import("../src/clientStore.js");
const seed=seedToModel(initialData(new Date(TODAY+"T12:00:00")));
seed.investmentAccounts=[{id:1,name:"Cuenta QA",sortOrder:1}];
seed.investments=[{id:1,name:"Fondo QA",investmentAccountId:1,assetClass:"otro",currentValue:200,costBasis:100,sortOrder:1}];
seed.investmentGoals=[{...history,investmentAccountId:1,creationId:id("6")}];
const state=compute(seed,TODAY);
let row=resumenMetas(state,TODAY).metas.rows[0];
assert.equal(row.current,200);assert.equal(row.remaining,300);assert.equal(row.history.total,200);
assert.equal(row.history.estimate.date,"2027-03-31");
const changed=structuredClone(seed);changed.investments[0].currentValue=300;
row=resumenMetas(compute(changed,TODAY),TODAY).metas.rows[0];
assert.equal(row.history.total,200,"market valuation is never a contribution");
assert.equal(row.remaining,200);
changed.investmentGoals[0].paused=true;
row=resumenMetas(compute(changed,TODAY),TODAY).metas.rows[0];
assert.equal(row.weeklyRecommended,null);assert.equal(row.history.estimate,null);assert.equal(row.paused,true);
const completed=structuredClone(seed);completed.investments[0].currentValue=600;
row=resumenMetas(compute(completed,TODAY),TODAY).metas.rows[0];assert.equal(row.done,true);assert.equal(row.remaining,0);assert.equal(row.history.estimate,null);
const noDate=structuredClone(seed);noDate.investmentGoals[0].targetDate=null;
row=resumenMetas(compute(noDate,TODAY),TODAY).metas.rows[0];assert.equal(row.weeklyRecommended,null);assert.equal(row.history.estimate.date,"2027-03-31","an evidence-based ETA does not require a contractual target date");
const provisional=structuredClone(seed);provisional.investments[0].currentValue=null;
assert.equal(resumenMetas(compute(provisional,TODAY),TODAY).metas.rows[0].history.estimate,null);
console.log("PASS explicit contributions never alter valuation, projected remaining, completed or unknown states");

const goals={rows:[{id:1,name:"Meta QA"},{id:2,name:"Otra"}]};
const plans=[
 {id:1,investmentGoalId:1,dueDate:TODAY,name:"Explícito"},
 {id:2,investmentGoalId:1,dueDate:"2027-01-28",name:"Día30"},
 {id:3,investmentGoalId:1,dueDate:"2027-01-29",name:"Fuera"},
 {id:4,name:"Meta QA",dueDate:TODAY},
 {id:5,investmentGoalId:"1",dueDate:TODAY,name:"Alias"},
 {id:6,investmentGoalId:99,dueDate:TODAY,name:"Huérfano"},
 {id:7,investmentGoalId:1,dueDate:TODAY,name:"Pagado",paid:true}
];
const linked={today:TODAY,investments:{goals},plans:{rows:plans,pending:plans.filter(row=>!row.paid)}};
assert.deepEqual(goalPlanRows(linked,1,true).map(row=>row.id),[1,2]);
assert.deepEqual(goalPlanRows(linked,1).map(row=>row.id),[1,2,3]);
for(const i of [3,4,5])assert.equal(explicitGoalForPlan(plans[i],goals),null);
assert.equal(explicitGoalForPlan(plans[0],{rows:[goals.rows[0],{id:"1",name:"Alias"}]}),null);
console.log("PASS 30-day boundary, explicit references only, invalid and duplicate aliases excluded");

const rowId=id("d"),baseGoal={...legacy,creationId:rowId,contributions:[],paused:false};
const b={investmentGoals:[baseGoal]},left={investmentGoals:[{...baseGoal,contributions:[oct]}]},right={investmentGoals:[{...baseGoal,contributions:[{...oct,id:nov.id}]}]};
assert.deepEqual(new Set(mergeModels(b,left,right).investmentGoals[0].contributions.map(r=>r.id)),new Set([oct.id,nov.id]));
assert.throws(()=>mergeModels(b,left,{investmentGoals:[{...baseGoal,contributions:[{...oct,amount:99}]}]}),/misma identidad/);
const savedGoal={...baseGoal,paused:true,contributions:[oct]};
const saved={investmentGoals:[savedGoal]},old={investmentGoals:[{...legacy,creationId:rowId,name:"Otro nombre"}]};
const merged=mergeModels(saved,saved,old).investmentGoals[0];assert.deepEqual(merged.contributions,[oct]);assert.equal(merged.paused,true);
const oneCorrection={investmentGoals:[{...savedGoal,contributions:[edited]}]};
const independentAdd={investmentGoals:[{...savedGoal,contributions:[oct,nov]}]};
assert.deepEqual(mergeModels(saved,oneCorrection,independentAdd).investmentGoals[0].contributions,[edited,nov]);
assert.throws(()=>mergeModels(saved,saved,{investmentGoals:[{...savedGoal,contributions:[{...oct,amount:7}]}]}),/misma identidad/);
assert.throws(()=>mergeModels(saved,{investmentGoals:[{...savedGoal,contributions:[{...oct,amount:7}]}]},{investmentGoals:[{...savedGoal,contributions:[{...oct,amount:7}]}]}),/misma identidad/);
assert.throws(()=>mergeModels(saved,oneCorrection,{investmentGoals:[{...savedGoal,contributions:[{...edited,id:id("8"),amount:7}]}]}),/mismo aporte/);
assert.throws(()=>mergeModels(saved,oneCorrection,{investmentGoals:[{...savedGoal,contributions:[]}]}),/mismo aporte/);
const revokeAndNew=mergeModels(saved,{investmentGoals:[{...savedGoal,contributions:[]}]},independentAdd);
assert.deepEqual(revokeAndNew.investmentGoals[0].contributions,[nov]);
const clear={investmentGoals:[{...savedGoal,contributions:[]}]};assert.deepEqual(mergeModels(saved,saved,clear).investmentGoals[0].contributions,[]);
const remoteGoal={...legacy,creationId:id("e"),name:"Meta remota"};
const remapped=mergeModels({investmentGoals:[],plans:[]},{investmentGoals:[baseGoal],plans:[]},{investmentGoals:[remoteGoal],plans:[{id:1,creationId:id("f"),name:"Plan remoto",investmentGoalId:1}]});
assert.equal(remapped.plans[0].investmentGoalId,remapped.investmentGoals.find(goal=>goal.creationId===remoteGoal.creationId).id);
assert.notEqual(remapped.plans[0].investmentGoalId,1);
console.log("PASS sync concurrent contributions, old omission and explicit plan FK remap");

const normalized=normalizeImportModel(seed);
assert.deepEqual(normalized.investmentGoals[0].contributions,history.contributions);
assert.throws(()=>normalizeImportModel({...seed,investmentGoals:[{...history,contributions:[{...oct,amount:.005}]}]}),/centavos/);
const store=new Map();
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>{store.set(k,String(v));},removeItem:k=>{store.delete(k);}};
await clientApi.importModel(seed,{replace:true});
const start=await clientApi.state();
const extra=entry("f","2026-11-28",12.34);
await clientApi.patchInvestmentGoal(1,{addContribution:extra});
await clientApi.patchInvestmentGoal(1,{addContribution:extra});
let current=await clientApi.state();assert.equal(current.investments.goals.rows[0].contributions.filter(c=>c.id===extra.id).length,1);
assert.equal(current.investments.goals.rows[0].scopeValue,start.investments.goals.rows[0].scopeValue);
await clientApi.patchInvestmentGoal(1,{paused:true});assert.equal((await clientApi.state()).investments.goals.rows[0].paused,true);
await clientApi.patchInvestmentGoal(1,{name:"Meta renombrada"});current=await clientApi.state();
assert.equal(current.investments.goals.rows[0].paused,true);assert.equal(current.investments.goals.rows[0].contributions.length,4);
const changedExtra={...extra,id:id("7"),amount:12.35};
const changedRecord={...changedExtra,lineageId:extra.id,replaces:extra.id};
await clientApi.patchInvestmentGoal(1,{editContribution:{expected:extra,next:changedExtra}});
await assert.rejects(async()=>clientApi.patchInvestmentGoal(1,{removeContributionId:changedRecord.id,expectedContribution:{...changedRecord,amount:1}}),/cambió/);
await clientApi.patchInvestmentGoal(1,{removeContributionId:changedRecord.id,expectedContribution:changedRecord});
assert.equal((await clientApi.state()).investments.goals.rows[0].contributions.some(c=>c.id===extra.id||c.lineageId===extra.id),false);
assert.deepEqual(JSON.parse(store.get("panel-financiero-model-v1")).txns,normalized.txns);
assert.equal(JSON.parse(store.get("panel-financiero-model-v1")).investmentGoals[0].creationId,id("6"));
const legacyBrowser=structuredClone(seed);delete legacyBrowser.investmentGoals[0].creationId;
await clientApi.importModel(legacyBrowser,{replace:true});await clientApi.patchInvestmentGoal(1,{paused:true});
const stamped=JSON.parse(store.get("panel-financiero-model-v1")).investmentGoals[0].creationId;
assert.match(stamped,/^[a-f0-9]{32}$/);
await clientApi.patchInvestmentGoal(1,{name:"Meta legacy actualizada"});assert.equal(JSON.parse(store.get("panel-financiero-model-v1")).investmentGoals[0].creationId,stamped);
const withPlan=JSON.parse(store.get("panel-financiero-model-v1"));withPlan.plans=[{id:1,name:"Previsto QA",amount:20,dueDate:TODAY,saved:0,section:"variable",investmentGoalId:1,sortOrder:1}];
store.set("panel-financiero-model-v1",JSON.stringify(withPlan));
await clientApi.deleteInvestmentGoal(1);
assert.equal(JSON.parse(store.get("panel-financiero-model-v1")).plans[0].investmentGoalId,null);
assert.equal(JSON.parse(store.get("panel-financiero-model-v1")).plans[0].amount,20);
console.log("PASS browser store, retry, pause/remove, stable legacy identity, unlink goal deletion and no transaction/valuation mutation");

const dir=fs.mkdtempSync(path.join(os.tmpdir(),"goal12-verify-")),dbPath=path.join(dir,"panel.db");
let child;
try{
 let db=openDb(dbPath);replaceModel(db,normalized);assert.deepEqual(loadModel(db).investmentGoals,normalized.investmentGoals);db.close();
 db=openDb(dbPath);assert.deepEqual(loadModel(db).investmentGoals,normalized.investmentGoals);db.close();
 // Additive migration opens an old DB without losing its legacy goal.
 db=openDb(dbPath);db.exec("ALTER TABLE investment_goal DROP COLUMN paused; ALTER TABLE investment_goal DROP COLUMN contributions_json; ALTER TABLE investment_goal DROP COLUMN creation_id;");db.close();
 db=openDb(dbPath);assert.equal(loadModel(db).investmentGoals[0].name,legacy.name);
 assert.equal(Object.hasOwn(loadModel(db).investmentGoals[0],"contributions"),false);
 replaceModel(db,normalized);db.close();
 const listener=net.createServer();await new Promise(resolve=>listener.listen(0,"127.0.0.1",resolve));const port=listener.address().port;await new Promise(resolve=>listener.close(resolve));
 child=spawn(process.execPath,["server/index.js"],{env:{...process.env,DB_PATH:dbPath,PANEL_BACKUPS_DIR:dir,PORT:String(port),PANEL_HOST:"127.0.0.1"},stdio:["ignore","pipe","pipe"]});
 let started=false;
 const origin=`http://127.0.0.1:${port}`;
 for(let i=0;i<80;i++){try{if((await fetch(origin+"/api/state")).ok){started=true;break;}}catch{/* wait for the disposable server to bind */}await new Promise(resolve=>setTimeout(resolve,100));}
 assert.ok(started,"disposable local server started");
 const request=async(body)=>{const res=await fetch(origin+"/api/investment-goals/1",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});return {code:res.status,state:await res.json()}};
 assert.equal((await request({addContribution:extra})).code,200);
 assert.equal((await request({addContribution:extra})).code,200);
 assert.equal((await request({addContribution:{...extra,amount:5}})).code,400);
 assert.equal((await request({paused:true})).code,200);
 assert.equal((await request({name:"Meta renombrada"})).code,200);
 assert.equal((await request({editContribution:{expected:extra,next:changedExtra}})).code,200);
 assert.equal((await request({removeContributionId:changedRecord.id,expectedContribution:{...changedRecord,amount:1}})).code,400);
 assert.equal((await request({removeContributionId:changedRecord.id,expectedContribution:changedRecord})).code,200);
 db=openDb(dbPath);const after=loadModel(db);db.close();
 assert.deepEqual(after.investmentGoals[0].contributions,history.contributions);assert.equal(after.investmentGoals[0].paused,true);assert.equal(after.investmentGoals[0].creationId,id("6"));
 assert.deepEqual(after.txns,normalized.txns);assert.deepEqual(after.investments,normalized.investments);
 // The plan lane installs the explicit FK. This integrated regression must
 // not silently skip the column or preserve a dangling/reused goal ID.
 const postPlan=await fetch(origin+"/api/plans",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:"Previsto vinculado QA",amount:27.13,saved:5,dueDate:TODAY,section:"variable",investmentGoalId:1})});
 assert.equal(postPlan.status,200);
 const linkedPlan=(await postPlan.json()).plans.rows.find(plan=>plan.name==="Previsto vinculado QA");assert.equal(linkedPlan.investmentGoalId,1);
 const deleted=await fetch(origin+"/api/investment-goals/1",{method:"DELETE"});assert.equal(deleted.status,200);
 const planAfter=(await deleted.json()).plans.rows.find(plan=>plan.id===linkedPlan.id);
 assert.ok(planAfter.investmentGoalId==null,"deleted goal link cannot survive in the SQLite model");assert.equal(planAfter.amount,27.13);assert.equal(planAfter.saved,5);
 const newGoal=await fetch(origin+"/api/investment-goals",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:"Meta nueva QA",targetAmount:10})});
 assert.equal(newGoal.status,200);assert.ok((await newGoal.json()).plans.rows.find(plan=>plan.id===linkedPlan.id).investmentGoalId==null,"reused goal ID cannot inherit a link");
 console.log("PASS SQLite additive migration, exact reopen/import, HTTP CRUD parity, goal deletion/reuse unlinks plans without changing money");
}finally{if(child&&child.exitCode==null){child.kill();await new Promise(resolve=>child.once("exit",resolve));}fs.rmSync(dir,{recursive:true,force:true});}
