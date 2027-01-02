import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {compute} from "./finance.js";
import {paycheckDefaults,planPaycheck} from "../src/paycheck.js";
import {NATIVE_PATHS,IMMERSIVE_PREFIX,IMMERSIVE_HOME,IMMERSIVE_PURCHASE} from "../src/master/immersiveRoutes.js";
import fs from "node:fs";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const KEY="panel-financiero-model-v1",ROOT=process.env.IM_VERIFY_URL||"http://127.0.0.1:4173/panel-financiero/",BASE=ROOT+"#";
const date=new Date("2027-01-22T12:00:00"),prefs="panel-financiero-layout-prefs-v1";
const raw=initialData(date);raw.settings.householdName="Hogar QA inmersiva";
raw.debts.push({name:"Tarjeta QA",currentBalance:910,originalBalance:1000,apr:.2499,minPayment:40,dueDay:25,sortOrder:1});
const fixture=seedToModel(raw);
fixture.accounts.push({id:101,name:"Banco QA",kind:"banco",openingBalance:1180,sortOrder:1},{id:102,name:"Ahorro QA",kind:"ahorro",openingBalance:400,sortOrder:2});
fixture.settings.paycheck={net:650,hourlyNet:0,essentials:125,weekly:200,floor:80};
const state=compute(structuredClone(fixture),date);
const expected=planPaycheck(state,{...paycheckDefaults(state),net:"650",hourlyNet:"0",essentials:"125",weekly:"200",floor:"80"});
assert(!expected.error);
const output=process.env.IM_SCREENSHOTS;if(output)fs.mkdirSync(output,{recursive:true});
let checks=0;
try{
for(const width of [320,390,768,1024,1440]){
 const ctx=await browser.newContext({viewport:{width,height:950},serviceWorkers:"block",reducedMotion:"reduce"});
 await ctx.route("**/*",r=>r.request().url().startsWith(ROOT)?r.continue():r.abort());
 const p=await ctx.newPage();p.setDefaultTimeout(12000);await p.clock.setFixedTime(date);const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
 await p.addInitScript(({KEY,prefs,fixture})=>{if(!localStorage.getItem(KEY)){localStorage.setItem(KEY,JSON.stringify(fixture));localStorage.setItem(prefs,JSON.stringify({daily:"v3",full:"patrimonial"}));}},{KEY,prefs,fixture});
 const get=()=>p.evaluate(KEY=>JSON.parse(localStorage.getItem(KEY)),KEY);
 const go=async route=>{await p.goto(BASE+route);await p.locator(".wrap.patrimonial .app-main h1").first().waitFor();await p.waitForTimeout(50);assert.equal(await p.locator(".wrap.patrimonial").count(),1);assert.equal(await p.locator(".route-unknown").count(),0)};
 const click=async href=>{await p.locator("a[href='"+href+"']:visible").first().click();await p.waitForURL("**/"+href);await p.locator(".wrap.patrimonial .app-main h1").first().waitFor()};
 const snap=async name=>{if(output)await p.screenshot({path:output+"/"+name+".png",fullPage:true})};
 await go(IMMERSIVE_HOME);const initial=await p.evaluate(KEY=>localStorage.getItem(KEY),KEY);
 assert.equal(Number(await p.locator("[data-im-margin]").getAttribute("data-im-margin")),expected.shortfall>0?-expected.shortfall:expected.available);
 assert.match(await p.locator(".im-hero-note").first().innerText(),/No es un depósito confirmado\. No descuenta pagos posteriores al cobro\./);
 if(width===1440||width===390)await snap("hoy-"+width);
 if(width===390){const dock=p.getByRole("navigation",{name:"Navegación principal móvil"});await dock.getByRole("link",{name:"Cheques"}).click();await p.waitForURL("**/#/cheque");await dock.getByRole("button",{name:"Más: abrir menú"}).click();await p.locator("#main-side-panel").getByRole("link",{name:"Hoy",exact:true}).click();await p.waitForURL("**/#"+IMMERSIVE_HOME);assert.equal(await dock.getByRole("link",{name:"Hoy"}).getAttribute("aria-current"),"page");}
 for(const route of [...NATIVE_PATHS.map(p=>IMMERSIVE_PREFIX+p),IMMERSIVE_PURCHASE]){
  await go(route);const over=await p.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth}));assert(over.s<=over.w+1,JSON.stringify({route,width,over}));checks++;
  const bad=await p.locator(".im-native a[href^='#/']").evaluateAll(nodes=>nodes.filter(a=>!a.target&&!a.hasAttribute("data-salir-del-marco")).map(a=>a.getAttribute("href")).filter(h=>/^#\/(hoy|plan|metas|rutina|mas|patrimonio|herramientas)(\/|#|$)/.test(h)));
  assert.deepEqual(bad,[],route);
 }
 assert.equal(await p.evaluate(KEY=>localStorage.getItem(KEY),KEY),initial,"Read-only immersive navigation must not edit model");
 if(width===390||width===1440){
  // Capture with the actual product component, then classify the same movement.
  await go(IMMERSIVE_HOME);await p.locator(".im-card-body a[href='#/inmersiva/hoy/anotar']").click();await p.waitForURL("**/#/inmersiva/hoy/anotar");
  await p.locator("#s-quick-amount").fill("12.34");await p.getByRole("button",{name:"Guardar gasto · $12.34",exact:true}).click();await p.locator(".s-done").waitFor();
  let m=await get();assert.equal(m.txns.length,1);const id=m.txns[0].id;assert.equal(m.txns[0].amount,12.34);assert(!m.txns[0].name);
  await go(IMMERSIVE_HOME);await p.locator(".im-card-body a[href='#/mes/"+m.txns[0].monthId+"#mov-"+id+"']").click();await p.waitForURL("**/#/mes/"+m.txns[0].monthId+"#mov-"+id);await p.locator("#mov-"+id).waitFor();
  await go(IMMERSIVE_PREFIX+"/plan/pendientes");await p.locator(".s-pending-actions select").first().selectOption("Alimentos");await waitForPageState(p, ({KEY,id})=>JSON.parse(localStorage.getItem(KEY)).txns.find(t=>t.id===id)?.name==="Alimentos", {KEY,id}, 12000);
  m=await get();assert.equal(m.txns.length,1);assert.equal(m.txns[0].id,id);assert.equal(m.txns[0].amount,12.34);
  await go(IMMERSIVE_PREFIX+"/hoy/cierre");await p.getByRole("button",{name:"Impulsivos",exact:true}).click();await p.getByRole("button",{name:"Guardar cierre",exact:true}).click();await p.getByRole("button",{name:"Cambiar",exact:true}).waitFor();m=await get();assert.equal(m.journal.length,1);assert.equal(m.journal[0].mood,"impulsivo");assert.equal(m.txns.length,1);await snap("cierre-"+width);
  await go(IMMERSIVE_PREFIX+"/hoy/patrones");assert.match(await p.locator(".im-native").innerText(),/14/);
  await go(IMMERSIVE_PREFIX+"/hoy/retos");await p.getByLabel("Qué quieres comprar").fill("Audífonos QA");await p.getByLabel("Cuánto cuesta").fill("79.99");await p.getByRole("button",{name:"Esperar 48 h"}).click();await p.getByText("Audífonos QA",{exact:true}).waitFor();assert.equal((await get()).txns.length,1);await snap("retos-"+width);
  await go(IMMERSIVE_PREFIX+"/metas/ideas");await p.getByLabel("¿Qué vas a pagar?").fill("Computadora QA");await p.getByLabel("Monto (si lo sabes)").fill("450.50");await p.getByRole("button",{name:"Guardar idea"}).click();await p.getByText("Computadora QA",{exact:true}).waitFor();m=await get();assert.equal(m.plans.length,1);assert.equal(m.plans[0].amount,450.5);assert.equal(m.txns.length,1);
  const idea=m.plans[0].id;
  await go(IMMERSIVE_PURCHASE);const before=await p.evaluate(KEY=>localStorage.getItem(KEY),KEY);await p.getByLabel("Precio USD").fill("25");assert.match(await p.locator(".im-card").first().innerText(),/Mínimo base/);assert.equal(await p.evaluate(KEY=>localStorage.getItem(KEY),KEY),before);await snap("simular-"+width);
  // Real data index returns native alias for a planned record and preserves the exact anchor.
  await p.getByRole("button",{name:"Salto rápido"}).click();await p.locator(".cmd-input").fill("Computadora QA");await p.getByRole("option").filter({hasText:"Computadora QA"}).first().click();await p.waitForURL("**/#/inmersiva/metas/ideas#plan-"+idea);await p.locator("#plan-"+idea).waitFor();
  // Existing V3 and Actual mode routes see exactly the same records.
  await p.goto(BASE+"/hoy/cierre");await p.locator(".simple.s-v3-layout").waitFor();assert.match(await p.locator(".s-cierre").innerText(),/Impulsivo/);
  await p.goto(BASE+"/metas/ideas");await p.getByText("Computadora QA",{exact:true}).waitFor();assert.equal((await get()).txns.length,1);
  await go(IMMERSIVE_HOME);assert.equal(await p.locator(".im-cockpit").count(),1);assert.deepEqual(errors,[]);
 }
 assert.deepEqual(errors,[]);await ctx.close();console.log("PASS",width,"native immersive routes and shared model");
}
console.log("PASS "+checks+" responsive route combinations, cross-surface capture/classify/cierre/retos/idea/preview/search. Network limited to localhost.");

// A mobile layout must fit the actual physical viewport. innerWidth alone can expand.
{
const root=ROOT,key=KEY;
const model=seedToModel(initialData(new Date(2027,0,1,12)));
model.accounts=[{id:1,name:"QA Banco",kind:"banco",openingBalance:1000,sortOrder:1}];
model.debts=[{id:1,name:"Acreedor QA",currentBalance:500,minPayment:20,dueDay:17,sortOrder:1}];
model.txns=[{id:1,monthId:model.months[0].id,week:1,name:"Comida QA",section:"variable",amount:20,date:"2027-01-01",accountId:1,sortOrder:1}];
 for(const glass of [false,true])for(const [width,height,font] of [[320,568,200],[390,844,200],[430,932,200],[667,375,200],[390,844,100]]){
  const cx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();p.setDefaultTimeout(12000);await p.clock.setFixedTime(new Date("2027-01-01T12:00:00-05:00"));const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({model,key,glass,font})=>{
     localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"full":"patrimonial","daily":"v3"}');
     if(glass)localStorage.setItem("panel-financiero-vidrio","on");addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font+"%");
   },{model,key,glass,font});
   await p.goto(root+"#/inmersiva/hoy");await p.locator("h1").first().waitFor();if(glass)await p.locator("html[data-vidrio]").waitFor();
   await p.evaluate(()=>document.fonts.ready);
   await p.evaluate(font=>document.documentElement.style.fontSize=font+"%",font);
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const m=await p.evaluate(()=>{
    const r=document.documentElement, v=visualViewport;
    return {inner:innerWidth,outer:outerWidth,client:r.clientWidth,scroll:r.scrollWidth,visual:v.width,scale:v.scale,height:innerHeight,visualHeight:v.height,
      targets:[...document.querySelectorAll(".im-mobile-dock > :is(a,button)")].map(n=>{
       const b=n.getBoundingClientRect(),h=document.elementFromPoint((b.left+b.right)/2,(b.top+b.bottom)/2);
       return {w:b.width,h:b.height,left:b.left,right:b.right,top:b.top,bottom:b.bottom,hit:n.contains(h),scroll:n.scrollWidth,client:n.clientWidth};
      })};
   });
   assert.deepEqual([m.inner,m.outer,m.client,m.scroll,m.visual,m.height,m.visualHeight,m.scale],[width,width,width,width,width,height,height,1],`physical not merely layout width: ${JSON.stringify(m)}`);
   // Keep the opening compact without hiding the two actionable routes.
   assert.equal(await p.locator(".im-cockpit .im-heading h1").innerText(),"Hoy");
   assert.equal(await p.locator(".im-cockpit .im-heading p,.im-cockpit .im-heading span").count(),0);
   if(width<=430){
     const heights=await p.locator(".im-cockpit .im-heading-actions a").evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().height));
     assert.equal(heights.length,2);
     assert.ok(heights[0]>=44&&heights[1]>=44&&Math.abs(heights[0]-heights[1])<=1,JSON.stringify(heights));
   }

   if(width<=700){
     assert.equal(m.targets.length,5);
     for(const t of m.targets)assert.ok(t.w>=44&&t.h>=44&&t.left>=0&&t.right<=width+1&&t.top>=0&&t.bottom<=height+1&&t.hit&&t.scroll<=t.client+1,JSON.stringify(t));
   }
   assert.deepEqual(errors,[]);
   console.log("PASS Patrimonial physical viewport",width,height,font,glass);
  }finally{await cx.close();}
 }

}
}finally{await browser.close()}
