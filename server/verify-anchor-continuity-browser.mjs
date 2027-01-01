import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",root=process.env.ANCHOR_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",today=new Date("2026-12-24T12:00:00-05:00");
const m=seedToModel(initialData(today));m.txns=[{id:1,monthId:m.months[0].id,week:3,section:"variable",name:"Sin cuenta QA",amount:10,date:"2026-12-24",accountId:null,sortOrder:1}];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});

// Record links are one-time arrivals, not sticky commands. An edit in a
// second tab must not close the current inline editor or restore an old filter.
async function verifyRecordArrival(width,daily,reducedMotion,type){
 const height=width<500?844:900;
 const fixture=seedToModel(initialData(today));
 const plan=(id,name,dueDate)=>({id,name,amount:50,dueDate,saved:0,section:"variable",accountId:null,category:null,dueTime:null,notes:null,sortOrder:id});
 fixture.plans=[plan(901,"Previsto A QA","2026-12-26"),plan(902,"Previsto B QA","2026-12-27"),plan(903,"Idea A QA",null),plan(904,"Idea B QA",null)];
 fixture.investmentAccounts=[{id:1,name:"Inversión QA",sortOrder:1}];
 fixture.investments=[{id:1,name:"Posición QA",investmentAccountId:1,assetClass:"otro",currentValue:20,costBasis:10,sortOrder:1}];
 fixture.investmentGoals=[{id:1,name:"Meta A QA",investmentAccountId:1,targetAmount:500,targetDate:"2027-06-01",sortOrder:1},{id:2,name:"Meta B QA",investmentAccountId:1,targetAmount:550,targetDate:"2027-06-01",sortOrder:2}];
 fixture.txns=[{id:1,monthId:fixture.months[0].id,week:3,section:"variable",name:"Movimiento A QA",amount:10,date:"2026-12-24",accountId:null,sortOrder:1},{id:2,monthId:fixture.months[0].id,week:1,section:"variable",name:"Movimiento B QA",amount:20,date:"2026-12-03",accountId:null,sortOrder:2}];
 const destinations={plan:["/metas","plan-901","plan-902"],ideas:["/metas/ideas","plan-903","plan-904"],mov:["/plan","mov-1","mov-2"],goal:["/equity","goal-1","goal-2"]};
 const [path,first,second]=destinations[type];
 const cx=await browser.newContext({viewport:{width,height},isMobile:width<500,hasTouch:width<500,reducedMotion,serviceWorkers:"block",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({key,fixture,daily,first,second})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));const orig=Element.prototype.scrollIntoView;window.__recordScroll=[];Element.prototype.scrollIntoView=function(opts){if(this.id===first||this.id===second)window.__recordScroll.push({id:this.id,opts});return orig.call(this,opts);};},{key,fixture,daily,first,second});
  const p=await cx.newPage(),other=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.clock.setFixedTime(today);await other.clock.setFixedTime(today);
  await p.goto(root+"#"+path+"#"+first);await p.locator("#"+first).waitFor();
  await other.goto(root+"#/hoy");await other.locator("h1").first().waitFor();await p.waitForTimeout(200);
  const row=id=>p.locator("#"+id), hash=anchor=>p.evaluate(({path,anchor})=>{location.hash=path+(anchor?"#"+anchor:"");},{path,anchor});
  if(type==="plan"||type==="ideas"){
   await row(first).getByRole("button",{name:"Cerrar",exact:true}).waitFor();
   await row(second).getByRole("button",{name:"Editar",exact:true}).click();
   await row(second).getByRole("button",{name:"Cerrar",exact:true}).waitFor();
  }else if(type==="mov"){
   await p.getByRole("button",{name:"Todo el mes",exact:true}).waitFor();
   assert.equal(await p.getByRole("button",{name:"Todo el mes",exact:true}).getAttribute("aria-pressed"),"true");
   await p.getByRole("button",{name:"Hoy",exact:true}).click();
   assert.equal(await p.getByRole("button",{name:"Hoy",exact:true}).getAttribute("aria-pressed"),"true");
  }
  const before=await p.evaluate(()=>window.__recordScroll.length);
  await p.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  await other.evaluate(({key,type})=>{const x=JSON.parse(localStorage.getItem(key));if(type==="plan"||type==="ideas")x.plans.find(r=>r.id===(type==="plan"?902:904)).name+=" editada";if(type==="mov")x.txns[0].name+=" editado";if(type==="goal")x.investmentGoals[1].name+=" editada";localStorage.setItem(key,JSON.stringify(x));},{key,type});
  const updated=type==="mov"?row(first):row(second);
  if(type==="goal")await updated.getByLabel("Nombre de Meta B QA editada").waitFor();
  else await updated.getByText(/editad[ao]/).first().waitFor();
  await p.waitForTimeout(250);
  if(type==="plan"||type==="ideas"){
   assert.equal(await row(second).getByRole("button",{name:"Cerrar",exact:true}).count(),1,"Refresh keeps user-selected editor");
   assert.equal(await row(first).getByRole("button",{name:"Editar",exact:true}).count(),1,"Old anchor does not reopen");
  }else if(type==="mov"){
   assert.equal(await p.getByRole("button",{name:"Hoy",exact:true}).getAttribute("aria-pressed"),"true","Refresh preserves period");
   assert.equal(await row(second).count(),0,"Older movement remains outside today");
  }
  const after=await p.evaluate(()=>({calls:window.__recordScroll.length,y:scrollY}));
  assert.equal(after.calls,before,"Refresh must not replay arrival scroll "+type);
  assert.ok(after.y<24,JSON.stringify(after));
  // An intentional new anchor (even to the previous record) still works.
  const firstCalls=await p.evaluate(id=>window.__recordScroll.filter(r=>r.id===id).length,first);
  await hash(second);await row(second).waitFor();
  if(type==="plan"||type==="ideas")await row(second).getByRole("button",{name:"Cerrar",exact:true}).waitFor();
  if(type==="mov")assert.equal(await p.getByRole("button",{name:"Todo el mes",exact:true}).getAttribute("aria-pressed"),"true");
  await hash(first);await row(first).waitFor();await p.waitForTimeout(180);
  if(type==="plan"||type==="ideas")await row(first).getByRole("button",{name:"Cerrar",exact:true}).waitFor();
  assert.ok(await p.evaluate(id=>window.__recordScroll.filter(r=>r.id===id).length,first)>firstCalls,"Fresh explicit navigation scrolls to the original record");
  assert.deepEqual(errors,[]);
  console.log("PASS record arrival",type,width,daily,reducedMotion);
 }finally{await cx.close();}
}

try {
if(!process.env.RECORD_ARRIVAL_QA)for(const [width,height,route] of [[390,844,"/plan/movimientos"],[1280,900,"/detalle"]]){
 for(const reducedMotion of ["reduce","no-preference"]){
 const cx=await browser.newContext({viewport:{width,height},reducedMotion,serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 await cx.addInitScript(({key,m})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));const orig=Element.prototype.scrollIntoView;window.__reviewScroll=[];Element.prototype.scrollIntoView=function(opts){if(this.id==="sin-cuenta")window.__reviewScroll.push(opts);return orig.call(this,opts);};},{key,m});
 const a=await cx.newPage(),other=await cx.newPage();await a.clock.setFixedTime(today);await other.clock.setFixedTime(today);await a.goto(root+"#"+route+"#sin-cuenta");await a.locator("#sin-cuenta").waitFor();await other.goto(root+"#/hoy");await other.locator("h1").first().waitFor();
 await a.waitForTimeout(200);
 const initial=await a.evaluate(()=>window.__reviewScroll.slice());assert.ok(initial.length>=1,"Deep link scrolls on arrival");
 await a.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
 await other.evaluate(key=>{const m=JSON.parse(localStorage.getItem(key));m.txns[0].name="Cambio externo QA";localStorage.setItem(key,JSON.stringify(m));},key);
 await a.locator("#sin-cuenta").getByText(/Cambio externo QA/).waitFor();
 await a.waitForTimeout(250);
 const after=await a.evaluate(()=>({calls:window.__reviewScroll.length,y:window.scrollY}));
 assert.equal(after.calls,initial.length,"Un cambio de datos no repite el desplazamiento del enlace");
 assert.ok(after.y<24,JSON.stringify(after));
 assert.equal(initial[0].behavior,"instant","El enlace llega directamente sin scroll largo");
 // A deliberate anchor change is a new navigation, unlike a storage refresh.
 await a.evaluate(route=>{window.location.hash=route;},route);
 await a.locator("h1:focus").waitFor();
 await a.evaluate(route=>{window.location.hash=route+"#sin-cuenta";},route);
 await a.locator("#sin-cuenta:focus").waitFor();
 assert.equal(await a.evaluate(()=>window.__reviewScroll.length),initial.length+1);
 assert.equal(await a.evaluate(()=>window.__reviewScroll.at(-1).behavior),"instant");
 assert.equal(await a.evaluate(()=>document.activeElement.id),"sin-cuenta");
 await cx.close();console.log("PASS anchor continuity",width,route,reducedMotion);
 }
}

 const cases=process.env.RECORD_ARRIVAL_QA?[[390,"actual","reduce"]]:[[320,"v3","reduce"],[390,"actual","no-preference"],[1280,"actual","reduce"]];
 const types=(process.env.RECORD_ARRIVAL_QA||"plan,ideas,mov,goal").split(",");
 const failures=[];
 for(const [width,daily,motion] of cases)for(const type of types){try{await verifyRecordArrival(width,daily,motion,type);}catch(error){failures.push(error);console.error("FAIL record arrival",type,width,error.message);}}
 if(failures.length)throw new AggregateError(failures);
}finally{await browser.close();}
