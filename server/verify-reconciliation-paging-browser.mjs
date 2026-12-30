import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {performance} from "node:perf_hooks";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date(2026,11,24,12);
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [n,width,height,cpu,path,full] of [[512,390,844,4,"/detalle","patrimonial"],[80,1280,900,1,"/detalle","patrimonial"],[80,320,568,1,"/plan/movimientos","actual"],[80,430,932,1,"/detalle","actual"]]){
 const c=await b.newContext({viewport:{width,height},isMobile:width<760,hasTouch:width<760,serviceWorkers:"block",reducedMotion:"reduce"});
 await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await c.newPage();p.setDefaultTimeout(25000);await p.clock.setFixedTime(now);
 const cdp=await c.newCDPSession(p);if(cpu>1)await cdp.send("Emulation.setCPUThrottlingRate",{rate:cpu});
 const model=seedToModel(initialData(now));model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:10000,sortOrder:1}];model.txns=Array.from({length:n},(_,i)=>({id:i+1,monthId:1,week:4,section:"variable",name:"Duplicado QA",date:"2026-12-24",amount:25,accountId:1,sortOrder:i+1}));
 await p.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full}));},{model,key,full});
 const errors=[],prompts=[],promptTypes=[];let accept=false;
 p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push(d.message());promptTypes.push(d.type());return accept?d.accept():d.dismiss();});
 await p.goto(root+"#"+path);await p.locator(".rev-nav").waitFor();
 const t=performance.now(),total=n*(n-1)/2;
 await p.getByRole("link",{name:"Pares similares "+total,exact:true}).click();
 const card=p.locator(".rev-row");await card.first().waitFor();const activeHash=await p.evaluate(()=>location.hash);const openMs=Math.round(performance.now()-t);
 assert.equal(await card.count(),24);assert.ok(await p.getByText("Mostrando 1–24 de "+total,{exact:true}).first().isVisible());
 const dom=await p.evaluate(()=>document.querySelectorAll("*").length);assert.ok(dom<5000,dom+" DOM elements");
 const storageBefore=await p.evaluate(k=>localStorage.getItem(k),key);
 // Guía must not materialize the quadratic list of pairs before opening the
 // paginated evidence. Keep the exact count and a direct, visible link.
 const guia=width<760?"/herramientas/guia":"/ayuda";
 await p.goto(root+"#"+guia+"#salud-datos");
 const health=p.locator(".salud-grupo").filter({has:p.getByRole("heading",{name:"Posibles duplicados · "+total,exact:true})});
 await health.waitFor();
 assert.equal(await health.locator(".salud-lista li").count(),24);
 await health.getByText("Mostrando 24 de "+total+" revisiones.",{exact:true}).waitFor();
 const seeAll=health.getByRole("link",{name:"Ver todas en Conciliación",exact:true});
 assert.ok(await seeAll.evaluate(e=>e.getBoundingClientRect().height>=44),"touch target");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 assert.ok(await p.evaluate(()=>document.querySelectorAll("*").length)<5000);
 await seeAll.click();await p.getByText("Mostrando 1–24 de "+total,{exact:true}).first().waitFor();
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),storageBefore);
 // Return to original page for the remaining original tests.
 await p.goto(root+"#"+path);await p.locator(".rev-nav").waitFor();
 await p.getByRole("link",{name:"Pares similares "+total,exact:true}).click();await card.first().waitFor();
 console.log("PASS Guía preview "+width+" · "+total+" exact pairs, 24 rendered");

 const first=card.first();
 await first.getByRole("button",{name:/Conservar #1 y excluir #2/}).click();
 const reason=first.getByRole("textbox",{name:/Motivo de la exclusión/});await reason.fill("Importación repetida QA");
 const top=p.getByRole("group",{name:"Paginación de conciliación superior"});await top.getByRole("button",{name:"Siguiente",exact:true}).click();
 assert.match(prompts.at(-1),/descartarlos/);assert.equal(await reason.inputValue(),"Importación repetida QA");
 // Browser history cancellation retains the same page and draft.
 const beforePrompts=prompts.length;
 // Explicit URL predicate avoids waitForFunction compiling text under Pages CSP.
 await p.evaluate(()=>history.back());await p.waitForURL(url=>url.hash===activeHash,{timeout:25000});
 await p.waitForTimeout(250);assert.equal(prompts.length,beforePrompts+1);assert.equal(await reason.inputValue(),"Importación repetida QA");
 const beforeReload=prompts.length;
 await p.evaluate(()=>location.reload());
 for(let i=0;i<30&&prompts.length===beforeReload;i++)await p.waitForTimeout(75);
 assert.equal(prompts.length,beforeReload+1);assert.equal(promptTypes.at(-1),"beforeunload");assert.equal(await reason.inputValue(),"Importación repetida QA");

 // Selecting another pair is explicitly guarded too.
 await card.nth(1).getByRole("button",{name:/Conservar #1 y excluir #3/}).click();assert.match(prompts.at(-1),/motivo sin guardar/);assert.equal(await reason.inputValue(),"Importación repetida QA");
 accept=true;await top.getByRole("button",{name:"Última página",exact:true}).click();await p.getByText("Mostrando "+(Math.floor((total-1)/24)*24+1)+"–"+total+" de "+total,{exact:true}).first().waitFor();
 assert.ok(await card.last().getByRole("button",{name:new RegExp("Conservar #"+(n-1)+" y excluir #"+n+"$")}).isVisible());
 const visiblePageHeading=async()=>{
   const heading=p.locator(".rev-box h3:focus");await heading.waitFor();
   const rect=await heading.evaluate(n=>{const r=n.getBoundingClientRect(),header=document.querySelector(".s-top,.shell-top")?.getBoundingClientRect(),dock=document.querySelector(".s-flows-bottom,.im-mobile-dock")?.getBoundingClientRect();return {top:r.top,bottom:r.bottom,header:header?.bottom||0,dock:dock?.height?dock.top:innerHeight};});
   assert.ok(rect.top>=rect.header-1&&rect.bottom<=rect.dock+1,`${width} ${path}: focused heading is visible below sticky shell ${JSON.stringify(rect)}`);
   return rect;
 };
 const pageLanding=await visiblePageHeading();
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),storageBefore,"navigation never writes model");
 await top.getByRole("button",{name:"Primera página",exact:true}).click();await p.getByText("Mostrando 1–24 de "+total,{exact:true}).first().waitFor();await visiblePageHeading();
 // Resolve the first pair. Next candidate must remain, all original amounts intact.
 await card.first().getByRole("button",{name:"Son distintos",exact:true}).click();await p.getByRole("link",{name:"Pares similares "+(total-1),exact:true}).waitFor();
 assert.ok(await card.first().getByRole("button",{name:/Conservar #1 y excluir #3/}).count());
 const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.equal(after.txns.length,n);assert.ok(after.txns.every(t=>t.amount===25));
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({width,n,pairs:total,dom,openMs,visible:24,exact:true,reasonGuard:true,path,pageLanding}));
 await c.close();
}
 // A retained legacy transfer can resemble a previously excluded expense.
 // Its stale exclusion is never applied or offered as an ordinary candidate.
 for(const width of [320,390,430]){
  const model=seedToModel(initialData(now));model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
  const row=(id,extra={})=>({id,monthId:1,week:4,section:"variable",name:"Registro repetido QA",date:"2026-12-24",amount:7.25,accountId:1,sortOrder:id,...extra});
  model.txns=[row(1),row(2,{transfer_group_id:42})];
  const {pairKey}=await import("./reconciliationReviews.js");
  model.settings.reconciliationReviews={"00000000-0000-4000-8000-000000000042":{action:"exclude",ids:[1,2],key:pairKey(model.txns[0],model.txns[1]),keepId:1,excludeId:2,reason:"Antes de identificar transferencia QA",at:"2026-12-24T12:00:00Z"}};
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(now);
  await p.addInitScript(({key,model})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"actual"}));},{key,model});
  await p.goto(root+"#/detalle");await p.locator(".rev-nav").waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await p.getByRole("link",{name:"Pares similares 0",exact:true}).waitFor();
  assert.equal(await p.getByRole("button",{name:/Conservar #/}).count(),0);
  await p.goto(root+"#/cuentas");const summary=p.locator('[data-panel="activity-week"]'),detail=p.locator('[data-panel="account-activity-details"]');
  await summary.waitFor();
  assert.match(await summary.innerText(),/Salidas[\s\S]*\$7\.25/);
  assert.match(await detail.innerText(),/Transferencia incompleta/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await cx.close();console.log("PASS legacy transfer alias preserved and stale ordinary exclusion disabled",width);
 }
}finally{await b.close();}
