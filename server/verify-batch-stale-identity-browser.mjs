import {waitForPageState} from "./browserWait.mjs";
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {pairKey} from "./reconciliationReviews.js";
const key="panel-financiero-model-v1",root=process.env.BATCH_BROWSER_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const today=new Date("2026-12-22T12:00:00-05:00"),model=seedToModel(initialData(today)),month=model.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12);
model.txns=["A","B","C"].map((name,i)=>({id:301+i,creationId:String(i+1).repeat(32),monthId:month.id,week:3,section:"fijo",name:"QA lote "+name,amount:11+i,date:"2026-12-18",sortOrder:i+1}));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,full,route,action,mutation] of [
 [320,"actual","actual",`/plan/mes/${month.id}`,"Quitar","reuse"],
 [390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"Marcar pagado","amount"],
 [430,"actual","actual",`/plan/mes/${month.id}/dia/2026-12-18`,"Quitar","reuse"],
 [1280,"actual","actual",`/mes/${month.id}`,"Marcar pagado","amount"],
 [1440,"actual","patrimonial",`/mes/${month.id}/semana/3`,"Quitar","reuse"],
 [390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"Quitar","bank"],
 [1440,"actual","patrimonial",`/mes/${month.id}`,"Marcar pagado","bank"],
 [390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"Quitar","plan"],
 [390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"Quitar","overdue"],
 [390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"Quitar","assisted"]
 ]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const fixture=structuredClone(model);
   if(mutation==="bank"||mutation==="plan"||mutation==="overdue"||mutation==="assisted"){fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1}];for(const row of fixture.txns)row.accountId=1;}
   if(mutation==="plan"){const row=fixture.txns[2];row.paid=1;fixture.plans=[{id:41,creationId:"a1".repeat(16),name:row.name,amount:row.amount,dueDate:row.date,section:row.section,accountId:1,saved:0,paidTxnId:null,paidDate:null,sortOrder:1}];}
   if(mutation==="overdue"){const row=fixture.txns[2];row.section="deuda";fixture.debts=[{id:1,name:row.name,currentBalance:1000,minPayment:10,apr:.24,dueDay:28,overdueMonths:2,sortOrder:1}];}
   if(mutation==="assisted"){
    fixture.accounts.push({id:2,name:"Ahorros QA",kind:"banco",openingBalance:100,sortOrder:2});
    const row=fixture.txns[2];Object.assign(row,{section:"transferencia",transferGroupId:7,transferLeg:"out"});
    fixture.txns.push({...row,id:304,creationId:"4".repeat(32),transferLeg:"in",accountId:2,sortOrder:4});
    fixture.settings.assistedPlanning={version:1,transfers:{["b1".repeat(16)]:{name:row.name,section:"transferencia",amount:row.amount,accountId:1,toAccountId:2,dueDate:row.date,category:null}},templates:{}};
   }
   await c.addInitScript(({model,key,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{model:fixture,key,daily,full});
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);p.on("dialog",d=>d.accept());const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.goto(root+"#"+route);const box=n=>mutation==="assisted"&&n==="C"?p.locator("#mov-303").getByRole("checkbox",{name:"Seleccionar QA lote C",exact:true}):p.getByRole("checkbox",{name:"Seleccionar QA lote "+n,exact:true});
   for(const n of ["A","B","C"])await box(n).check();
   const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
   const writes=await p.evaluate(({key,mutation})=>{const m=JSON.parse(localStorage.getItem(key));const t=m.txns.find(row=>row.id===303);if(mutation==="bank")t.bank={ref:"b1:a:1",text:"Banco QA conciliado"};else if(mutation==="plan"){m.plans[0].paidTxnId=t.id;m.plans[0].paidDate=t.date;}else if(mutation==="overdue"){m.debts[0].overdueMonths=1;m.debts[0].overdueApplied=[{key:"c:"+t.creationId,amount:10}];}else if(mutation==="assisted"){m.settings.assistedPlanning.transfers["b1".repeat(16)].links={[ "b2".repeat(16) ]:{outId:303,inId:304,outCreationId:t.creationId,inCreationId:"4".repeat(32),cents:1300,date:t.date,accountId:1,toAccountId:2}};}else{if(mutation==="reuse")t.creationId="a".repeat(32);t.amount=99;}localStorage.setItem(key,JSON.stringify(m));return window.qaWrites},{key,mutation});
   const before=await get(),beforePlans=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).plans,key),beforeMarks=await p.evaluate(k=>(JSON.parse(localStorage.getItem(k)).debts||[]).map(d=>[d.id,d.overdueMonths??null,d.overdueApplied??null]),key),beforeAssisted=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings.assistedPlanning??null,key),btn=p.getByRole("button",{name:new RegExp("^"+action+"(?:\\s|$)","i")}).first();
   await btn.click();
   await p.waitForTimeout(900);
   const after=await get();
   assert.deepEqual(after,before,JSON.stringify({width,route,action,mutation,before,after}));
   assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).plans,key),beforePlans);assert.deepEqual(await p.evaluate(k=>(JSON.parse(localStorage.getItem(k)).debts||[]).map(d=>[d.id,d.overdueMonths??null,d.overdueApplied??null]),key),beforeMarks);assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings.assistedPlanning??null,key),beforeAssisted);
   assert.equal(await p.evaluate(()=>window.qaWrites),writes);
   for(let i=0;i<50&&await box("C").isChecked();i++)await new Promise(r=>setTimeout(r,100));assert.equal(await box("C").isChecked(),false);
   assert.equal(await box("A").isChecked(),true);assert.equal(await box("B").isChecked(),true);
   await btn.click();
   await waitForPageState(p,({key,action,mutation})=>{const rows=JSON.parse(localStorage.getItem(key)).txns;return action==="Quitar"?rows.length===(mutation==="assisted"?2:1):rows.filter(t=>t.id!==303).every(t=>t.paid===1)},{key,action,mutation});
   if(mutation==="assisted")assert.deepEqual((await get()).find(t=>t.id===304),before.find(t=>t.id===304));
   assert.deepEqual((await get()).find(t=>t.id===303),before.find(t=>t.id===303));assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).plans,key),beforePlans);assert.deepEqual(await p.evaluate(k=>(JSON.parse(localStorage.getItem(k)).debts||[]).map(d=>[d.id,d.overdueMonths??null,d.overdueApplied??null]),key),beforeMarks);assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings.assistedPlanning??null,key),beforeAssisted);assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);assert.deepEqual(errors,[]);
   console.log("PASS stale batch all ids still exist",width,action,mutation);
  }finally{await c.close();}
 }
 // A live cross-tab refresh must not transfer a checked state to the new
 // movement. When it reverts again, the user still has to choose it.
 for(const [width,daily,full,route] of [[390,"v3","actual",`/plan/mes/${month.id}`],[1440,"actual","patrimonial",`/mes/${month.id}`]]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({key,model,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}},{key,model,daily,full});
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);p.on("dialog",d=>d.accept());
   await p.goto(root+"#"+route);const box=n=>p.getByRole("checkbox",{name:"Seleccionar QA lote "+n,exact:true});
   for(const n of ["A","B","C"])await box(n).check();
   const peer=async (creationId,amount)=>p.evaluate(({key,creationId,amount})=>{const m=JSON.parse(localStorage.getItem(key));Object.assign(m.txns.find(t=>t.id===303),{creationId,amount});const value=JSON.stringify(m);localStorage.setItem(key,value);window.dispatchEvent(new StorageEvent("storage",{key,newValue:value}));},{key,creationId,amount});
   await peer("a".repeat(32),99);
   await waitForPageState(p,()=>[...document.querySelectorAll('input[type="checkbox"]')].some(e=>e.getAttribute("aria-label")==="Seleccionar QA lote C"&&!e.checked));
   assert.ok(await box("A").isChecked()&&await box("B").isChecked());
   await peer("3".repeat(32),13);
   // Allow React's data-backed render; absence of selection cannot revive.
   await p.waitForTimeout(350);assert.equal(await box("C").isChecked(),false);
   await box("C").check();assert.equal(await box("C").isChecked(),true,"explicit new choice works");
   await p.evaluate(k=>{const gen=k+".household-generation",value="qa-replaced";localStorage.setItem(gen,value);window.dispatchEvent(new StorageEvent("storage",{key:gen,newValue:value}));},key);
   await waitForPageState(p,()=>["A","B","C"].every(name=>[...document.querySelectorAll('input[type="checkbox"]')].some(e=>e.getAttribute("aria-label")==="Seleccionar QA lote "+name&&!e.checked)));
   console.log("PASS refreshed stale selection clears and never revives; replacement clears all",width);
  }finally{await c.close();}
 }
 // The peer reviewed an actual matching pair C/D, without changing either
 // movement. A/B are unrelated and must remain selected, C must not.
 for(const [width,daily,full,route,action,refresh] of [
  [390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"Quitar",false],
  [1440,"actual","patrimonial",`/mes/${month.id}`,"Marcar pagado",false],
  [390,"actual","actual",`/plan/mes/${month.id}`,"Quitar",true]
 ]){
  const fixture=structuredClone(model);fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1}];
  fixture.txns.forEach(t=>t.accountId=1);
  fixture.txns.push({...fixture.txns[2],id:304,creationId:"4".repeat(32),sortOrder:4});
  const reviewId="12345678-1234-4321-8765-123456789abc",review={action:"distinct",ids:[303,304],key:pairKey(fixture.txns[2],fixture.txns[3]),at:"2026-12-22T12:00:00Z"};
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({model,key,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{model:fixture,key,daily,full});
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);p.on("dialog",d=>d.accept());const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.goto(root+"#"+route);
   const box=id=>p.locator("#mov-"+id).getByRole("checkbox",{name:/^Seleccionar /});
   for(const id of [301,302,303])await box(id).check();
   const writes=await p.evaluate(({key,reviewId,review,refresh})=>{const m=JSON.parse(localStorage.getItem(key));m.settings.reconciliationReviews={[reviewId]:review};const value=JSON.stringify(m);localStorage.setItem(key,value);if(refresh)window.dispatchEvent(new StorageEvent("storage",{key,newValue:value}));return window.qaWrites;},{key,reviewId,review,refresh});
   const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const before=await get(),btn=p.getByRole("button",{name:new RegExp("^"+action+"(?:\\s|$)","i")}).first();
   if(!refresh){
    await btn.click();await p.waitForTimeout(900);assert.deepEqual(await get(),before,"review changed, no stale write");
    assert.equal(await p.evaluate(()=>window.qaWrites),writes);
   }
   await waitForPageState(p,()=>document.querySelector('#mov-303 input[aria-label^="Seleccionar "]')?.checked===false);
   assert.equal(await box(301).isChecked(),true);assert.equal(await box(302).isChecked(),true);assert.equal(await box(304).isChecked(),false);
   await btn.click();await waitForPageState(p,({key,action})=>{const rows=JSON.parse(localStorage.getItem(key)).txns;return action==="Quitar"?rows.length===2:rows.filter(t=>[301,302].includes(t.id)).every(t=>t.paid===1);},{key,action});
   const after=await get();
   assert.deepEqual(after.txns.filter(t=>[303,304].includes(t.id)),before.txns.filter(t=>[303,304].includes(t.id)));
   assert.deepEqual(after.settings.reconciliationReviews,before.settings.reconciliationReviews);
   assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);assert.deepEqual(errors,[]);
   console.log("PASS stale reconciliation evidence",width,action,refresh?"live refresh":"queued action","review preserved");
  }finally{await c.close();}
 }

 // Native confirm pauses this tab. Peer edits while confirm is open must
 // be seen by the persisted proof before a batch is allowed to write.
 for(const [width,daily,full,route,mutation] of [
  [390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"reuse"],
  [1280,"actual","actual",`/mes/${month.id}`,"reuse"],
  [430,"actual","actual",`/plan/mes/${month.id}/dia/2026-12-18`,"plan"]
 ]){
  const fixture=structuredClone(model);
  if(mutation==="plan"){
   const row=fixture.txns[2];row.paid=1;row.accountId=1;
   fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1}];
   fixture.plans=[{id:41,creationId:"a1".repeat(16),name:row.name,amount:row.amount,dueDate:row.date,section:row.section,accountId:1,saved:0,paidTxnId:null,paidDate:null,sortOrder:1}];
  }
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({fixture,key,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily,full});
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#"+route);
   const box=n=>p.getByRole("checkbox",{name:"Seleccionar QA lote "+n,exact:true});
   for(const n of ["A","B","C"])await box(n).check();
   const peer=await c.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
   const writes=await p.evaluate(()=>window.qaWrites);let expectedBytes,peerError;
   p.once("dialog",async d=>{try{
    expectedBytes=await peer.evaluate(({key,mutation})=>{
     const m=JSON.parse(localStorage.getItem(key)),row=m.txns.find(t=>t.id===303);
     if(mutation==="plan"){m.plans[0].paidTxnId=row.id;m.plans[0].paidDate=row.date;}
     else Object.assign(row,{creationId:"ff".repeat(16),amount:99.01});
     const value=JSON.stringify(m);localStorage.setItem(key,value);return value;
    },{key,mutation});
   }catch(e){peerError=e;}finally{await d.accept();}});
   const button=p.getByRole("button",{name:/^Quitar(?:\s|$)/i}).first();
   await button.click();await p.getByText(/movimientos cambiaron/).first().waitFor();
   if(peerError)throw peerError;
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),expectedBytes);
   assert.equal(await p.evaluate(()=>window.qaWrites),writes);
   assert.ok(await box("A").isChecked()&&await box("B").isChecked());assert.equal(await box("C").isChecked(),false);
   const close=p.locator(".avisos-error").getByRole("button",{name:"Cerrar aviso"});if(await close.count())await close.click();
   p.once("dialog",d=>d.accept());await button.click();
   await waitForPageState(p,k=>{const rows=JSON.parse(localStorage.getItem(k)).txns;return rows.length===1&&rows[0].id===303;},key);
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=JSON.parse(expectedBytes);
   assert.deepEqual(after.txns,before.txns.filter(row=>row.id===303));assert.deepEqual(after.plans,before.plans);
   assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);assert.deepEqual(errors,[]);
   console.log("PASS batch stale confirmation",width,mutation,"peer bytes preserved; explicit retry once");
  }finally{await c.close();}
 }

 // The renderer may still return its pre-dialog storage cache after a peer
 // completed a write. Simulate that exact cache boundary while retaining real
 // BroadcastChannel traffic; the peer digest must reject without writing.
 {
  const fixture=structuredClone(model),row=fixture.txns[2];
  row.paid=1;fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1}];row.accountId=1;
  fixture.plans=[{id:41,creationId:"a1".repeat(16),name:row.name,amount:row.amount,dueDate:row.date,section:row.section,accountId:1,saved:0,paidTxnId:null,paidDate:null,sortOrder:1}];
  const c=await browser.newContext({viewport:{width:320,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({fixture,key})=>{
    if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}
    window.qaWrites=0;window.qaFrozenRaw=null;window.qaFenceMessages=[];
    const real=Storage.prototype.setItem,read=Storage.prototype.getItem,send=BroadcastChannel.prototype.postMessage;
    window.qaReadRaw=()=>read.call(localStorage,key);
    Storage.prototype.getItem=function(k){return k===key&&window.qaFrozenRaw!==null?window.qaFrozenRaw:read.call(this,k);};
    Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v);};
    BroadcastChannel.prototype.postMessage=function(data){if(this.name.endsWith(".reviewed-write-fence"))window.qaFenceMessages.push(data);return send.call(this,data);};
   },{fixture,key});
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);await p.goto(root+`#/plan/mes/${month.id}`);
   const target=p.locator("#mov-303");await target.locator(".s-mrow-more").click();const button=target.getByRole("button",{name:"Quitar",exact:true});await button.waitFor();
   const peer=await c.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
   const writes=await p.evaluate(()=>{window.qaFrozenRaw=window.qaReadRaw();return window.qaWrites;});
   let expected,peerError;
   p.once("dialog",async d=>{try{
    expected=await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k)),r=m.txns.find(t=>t.id===303);m.plans[0].paidTxnId=303;m.plans[0].paidDate=r.date;const raw=JSON.stringify(m);localStorage.setItem(k,raw);return raw;},key);
   }catch(e){peerError=e;}finally{await d.accept();}});
   await button.click();await p.getByText(/movimientos cambiaron/).first().waitFor();if(peerError)throw peerError;
   assert.equal(await p.evaluate(()=>window.qaReadRaw()),expected);assert.equal(await p.evaluate(()=>window.qaWrites),writes);
   const messages=await peer.evaluate(()=>window.qaFenceMessages);const response=messages.find(m=>m.type==="reply");
   assert.ok(response&&/^[a-f0-9]{64}$/.test(response.value.model)&&/^[a-f0-9]{64}$/.test(response.value.household));
   assert.deepEqual(Object.keys(response).sort(),["nonce","type","value"]);assert.deepEqual(Object.keys(response.value).sort(),["household","model"]);
   assert.ok(!JSON.stringify(messages).includes("QA lote"),"no records in peer messages");
   await p.evaluate(()=>{window.qaFrozenRaw=null;});
   console.log("PASS same-origin reviewed-write fence with frozen renderer cache, digests only, no write");
  }finally{await c.close();}
 }

 // Single-row deletion is also a reviewed gesture. A real second tab writes
 // while native confirm blocks the first tab, then accepts. This reproduces
 // the queued storage-event race, including a reused numeric ID.
 const singleCases=[
   ["hoy",390,"v3","actual","/hoy","reuse"],
   ["native-month",320,"actual","actual",`/plan/mes/${month.id}`,"plan"],
   ["native-week",390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"reuse"],
   ["native-day",430,"actual","actual",`/plan/mes/${month.id}/dia/2026-12-18`,"overdue"],
   ["classic-month",1280,"actual","actual",`/mes/${month.id}`,"reuse"],
   ["classic-week",1440,"actual","patrimonial",`/mes/${month.id}/semana/3`,"reuse"],
   ["classic-day",390,"actual","actual",`/mes/${month.id}/dia/2026-12-18`,"reuse"],
   ["pending",320,"v3","actual","/plan/pendientes","reuse"],
   ["native-transfer",390,"v3","actual",`/plan/mes/${month.id}/semana/3`,"transfer"],
   ["hoy",390,"v3","actual","/hoy","generation"]
 ];
 for(const [mode,width,daily,full,route,mutation] of singleCases){
  const fixture=structuredClone(model),t=fixture.txns.find(r=>r.id===303);
  Object.assign(t,{section:"variable",name:mode==="pending"?null:"QA single",notes:"QA pendiente"});
  if(mode==="hoy")Object.assign(t,{week:4,date:"2026-12-22"});
  if(mutation==="plan"){
    t.section="fijo";t.paid=1;fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1}];t.accountId=1;
    fixture.plans=[{id:41,creationId:"a1".repeat(16),name:t.name,amount:t.amount,dueDate:t.date,section:t.section,accountId:1,saved:0,paidTxnId:null,paidDate:null,sortOrder:1}];
  }
  if(mutation==="overdue"){t.section="deuda";fixture.debts=[{id:1,name:t.name,currentBalance:1000,minPayment:10,apr:.24,dueDay:28,overdueMonths:2,sortOrder:1}];}
  if(mutation==="transfer"){
    fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1},{id:2,name:"Ahorro QA",kind:"banco",openingBalance:100,sortOrder:2}];
    Object.assign(t,{section:"transferencia",transferGroupId:7,transferLeg:"out",accountId:1});fixture.txns.push({...t,id:304,creationId:"4".repeat(32),transferLeg:"in",accountId:2,sortOrder:4});
  }
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
    await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    await c.addInitScript(({fixture,key,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily,full});
    const p=await c.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#"+route);
    async function removeButton(){
      if(mode==="pending")return p.getByRole("button",{name:"Quitar QA pendiente",exact:true});
      let row=p.locator("#mov-303");
      if(mode==="classic-week"||mode==="classic-day")row=p.getByRole("checkbox",{name:"Seleccionar QA single",exact:true}).locator("xpath=ancestor::div[contains(concat(' ',normalize-space(@class),' '),' txn ')][1]");
      await row.waitFor();
      if(mode==="hoy"){const summary=row.locator(".s-txn-row");if(await summary.getAttribute("aria-expanded")!=="true")await summary.click();}
      if(["native-month","native-week","native-day"].includes(mode)){const more=row.locator(".s-mrow-more");if(await more.getAttribute("aria-expanded")!=="true")await more.click();}
      return row.getByRole("button",{name:"Quitar",exact:true});
    }
    const button=await removeButton();await button.waitFor();
    const peer=await c.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
    const writes=await p.evaluate(()=>window.qaWrites);let expectedBytes,peerError;
    p.once("dialog",async d=>{try{
      expectedBytes=await peer.evaluate(({key,mutation})=>{
        const m=JSON.parse(localStorage.getItem(key)),row=m.txns.find(t=>t.id===303);
        if(mutation==="generation"){localStorage.setItem(key+".household-generation","qa-single-replaced");return localStorage.getItem(key);}
        if(mutation==="plan"){m.plans[0].paidTxnId=row.id;m.plans[0].paidDate=row.date;}
        else if(mutation==="overdue"){m.debts[0].overdueMonths=1;m.debts[0].overdueApplied=[{key:"c:"+row.creationId,amount:10}];}
        else if(mutation==="transfer")m.txns.find(t=>t.id===304).notes="QA changed other leg";
        else Object.assign(row,{creationId:"ff".repeat(16),amount:99.01});
        const value=JSON.stringify(m);localStorage.setItem(key,value);return value;
      },{key,mutation});
    }catch(e){peerError=e;}finally{await d.accept();}});
    await button.click();await p.getByText(mutation==="generation"?/El hogar cambió/:/movimientos cambiaron/).first().waitFor();
    if(peerError)throw peerError;
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),expectedBytes,mode+" must preserve peer bytes");
    assert.equal(await p.evaluate(()=>window.qaWrites),writes,mode+" writes nothing on rejection");
    assert.deepEqual(errors,[]);
    if(mutation==="reuse"){
      // A new explicit gesture on the refreshed row can delete it, once.
      const close=p.locator(".avisos-error").getByRole("button",{name:"Cerrar aviso"});if(await close.count())await close.click();
      const retry=await removeButton();p.once("dialog",d=>d.accept());await retry.click();
      await waitForPageState(p,k=>!JSON.parse(localStorage.getItem(k)).txns.some(t=>t.id===303),key);
      assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);
    }
    console.log("PASS single stale confirmation",mode,width,mutation,"peer bytes preserved");
  }finally{await c.close();}
 }
 // The native month/week/day share their editable row components. An
 // already-dirty field can survive a refresh even when a numeric ID is reused.
 for(const [width,daily,route,mutation] of [
  [320,"actual",`/plan/mes/${month.id}`,"modern"],
  [390,"v3",`/plan/mes/${month.id}/semana/3`,"modern"],
  [430,"actual",`/plan/mes/${month.id}/dia/2026-12-18`,"legacy"],
  [390,"v3",`/plan/mes/${month.id}/semana/3`,"transfer-confirm"]
 ]){
  const fixture=structuredClone(model),t=fixture.txns.find(row=>row.id===303);
  fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1},{id:2,name:"Ahorro QA",kind:"banco",openingBalance:100,sortOrder:2}];
  Object.assign(t,{notes:"QA original",accountId:1});
  if(mutation==="legacy")t.creationId=null;
  if(mutation==="transfer-confirm"){
   Object.assign(t,{section:"transferencia",transferGroupId:7,transferLeg:"out"});
   fixture.txns.push({...t,id:304,creationId:"4".repeat(32),transferLeg:"in",accountId:2,sortOrder:4});
  }
  const c=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily});
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#"+route);
   const row=p.locator("#mov-303"),amount=row.getByLabel("Monto",{exact:true});await amount.fill("44.55");
   const peer=await c.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
   const writes=await p.evaluate(()=>window.qaWrites);
   let expected=await peer.evaluate(({key,mutation})=>{const m=JSON.parse(localStorage.getItem(key)),r=m.txns.find(t=>t.id===303);r.notes="QA nuevo";
    if(mutation==="modern")r.creationId="ff".repeat(16);
    if(mutation==="transfer-confirm"){r.amount=22.33;m.txns.find(t=>t.id===304).amount=22.33;}
    const raw=JSON.stringify(m);localStorage.setItem(key,raw);return raw;},{key,mutation});
   if(mutation==="transfer-confirm")await waitForPageState(p,()=>document.querySelector('#mov-303 input[aria-label="Notas"]')?.value==="QA nuevo");
   else await row.getByText("QA nuevo",{exact:true}).waitFor();
   let prompts=0,peerError;
   p.on("dialog",async d=>{prompts++;try{
    if(mutation==="transfer-confirm")expected=await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns.find(t=>t.id===304).notes="QA nueva otra pata";const raw=JSON.stringify(m);localStorage.setItem(k,raw);return raw;},key);
   }catch(e){peerError=e;}finally{await d.accept();}});
   await amount.press("Enter");await row.getByText(/No guardado\./).waitFor();
   if(peerError)throw peerError;assert.equal(prompts,mutation==="transfer-confirm"?1:0);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),expected);assert.equal(await p.evaluate(()=>window.qaWrites),writes);assert.equal(await amount.inputValue(),"44.55");
   await row.getByRole("button",{name:"Descartar",exact:true}).click();
   await amount.fill("44.55");await amount.press("Enter");
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===303).amount===44.55,key);
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=JSON.parse(expected),target=after.txns.find(t=>t.id===303);
   assert.equal(target.creationId,before.txns.find(t=>t.id===303).creationId);assert.equal(target.notes,before.txns.find(t=>t.id===303).notes);
   assert.deepEqual(after.txns.filter(t=>[301,302].includes(t.id)),before.txns.filter(t=>[301,302].includes(t.id)));
   if(mutation==="transfer-confirm"){const other=after.txns.find(t=>t.id===304);assert.equal(other.amount,44.55);assert.equal(other.notes,"QA nueva otra pata");}
   assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);assert.deepEqual(errors,[]);
   console.log("PASS native stale inline",width,mutation,"peer preserved; reviewed retry once");
  }finally{await c.close();}
 }
 // The classic month/week/day use the same reviewed edit proof. An
 // already-dirty field can survive a refresh even when a numeric ID is reused.
 for(const [width,daily,route,mutation] of [
  [1280,"actual",`/mes/${month.id}`,"modern"],
  [1440,"actual",`/mes/${month.id}/semana/3`,"modern"],
  [430,"actual",`/mes/${month.id}/dia/2026-12-18`,"legacy"],
  [390,"actual",`/mes/${month.id}`,"transfer-confirm"]
 ]){
  const fixture=structuredClone(model),t=fixture.txns.find(row=>row.id===303);
  fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:200,sortOrder:1},{id:2,name:"Ahorro QA",kind:"banco",openingBalance:100,sortOrder:2}];
  Object.assign(t,{notes:"QA original",accountId:1});
  if(mutation==="legacy")t.creationId=null;
  if(mutation==="transfer-confirm"){
   Object.assign(t,{section:"transferencia",transferGroupId:7,transferLeg:"out"});
   fixture.txns.push({...t,id:304,creationId:"4".repeat(32),transferLeg:"in",accountId:2,sortOrder:4});
  }
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}window.qaWrites=0;const real=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return real.call(this,k,v)};},{fixture,key,daily});
   const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#"+route);
   const row=route.includes("/semana/")||route.includes("/dia/")?p.getByRole("checkbox",{name:"Seleccionar QA lote C",exact:true}).locator("xpath=ancestor::div[contains(concat(' ',normalize-space(@class),' '),' txn ')][1]"):p.locator("#mov-303");
   const amount=row.getByLabel("Monto",{exact:true});await amount.fill("44.55");
   const peer=await c.newPage();await peer.clock.setFixedTime(today);await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
   const writes=await p.evaluate(()=>window.qaWrites);
   let expected=await peer.evaluate(({key,mutation})=>{const m=JSON.parse(localStorage.getItem(key)),r=m.txns.find(t=>t.id===303);r.notes="QA nuevo";
    if(mutation==="modern")r.creationId="ff".repeat(16);
    if(mutation==="transfer-confirm"){r.amount=22.33;m.txns.find(t=>t.id===304).amount=22.33;}
    const raw=JSON.stringify(m);localStorage.setItem(key,raw);return raw;},{key,mutation});
   const notes=row.getByLabel("Notas",{exact:true});
   for(let attempt=0;attempt<50&&await notes.inputValue()!=="QA nuevo";attempt++)await new Promise(resolve=>setTimeout(resolve,100));
   assert.equal(await notes.inputValue(),"QA nuevo");
   let prompts=0,peerError;
   p.on("dialog",async d=>{prompts++;try{
    if(mutation==="transfer-confirm")expected=await peer.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns.find(t=>t.id===304).notes="QA nueva otra pata";const raw=JSON.stringify(m);localStorage.setItem(k,raw);return raw;},key);
   }catch(e){peerError=e;}finally{await d.accept();}});
   await amount.press("Enter");await row.getByText(/No guardado\./).waitFor();
   if(peerError)throw peerError;assert.equal(prompts,mutation==="transfer-confirm"?1:0);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),expected);assert.equal(await p.evaluate(()=>window.qaWrites),writes);assert.equal(await amount.inputValue(),"44.55");
   await row.getByRole("button",{name:"Descartar",exact:true}).click();
   await amount.fill("44.55");await amount.press("Enter");
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===303).amount===44.55,key);
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=JSON.parse(expected),target=after.txns.find(t=>t.id===303);
   assert.equal(target.creationId,before.txns.find(t=>t.id===303).creationId);assert.equal(target.notes,before.txns.find(t=>t.id===303).notes);
   assert.deepEqual(after.txns.filter(t=>[301,302].includes(t.id)),before.txns.filter(t=>[301,302].includes(t.id)));
   if(mutation==="transfer-confirm"){const other=after.txns.find(t=>t.id===304);assert.equal(other.amount,44.55);assert.equal(other.notes,"QA nueva otra pata");}
   assert.equal(await p.evaluate(()=>window.qaWrites),writes+1);assert.deepEqual(errors,[]);
   console.log("PASS classic stale inline",width,mutation,"peer preserved; reviewed retry once");
  }finally{await c.close();}
 }
}finally{await browser.close();}
