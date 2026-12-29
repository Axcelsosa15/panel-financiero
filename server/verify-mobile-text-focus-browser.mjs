import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const clock=new Date("2026-12-24T15:13:00-05:00"),today="2026-12-24";
const key="panel-financiero-model-v1",model=seedToModel(initialData(clock));
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1200,sortOrder:1}];
model.plans=[{id:1,name:"Servicio de internet QA",section:"variable",amount:75,dueDate:today,saved:0,accountId:1,sortOrder:1},{id:2,name:"Ingreso de prueba QA",section:"ingreso",amount:300,dueDate:today,saved:0,accountId:1,sortOrder:2}];
const routes=[
 ["/hoy",".s-hoy-resumen"],["/plan/cheque",".s-cheque"],["/plan/presupuesto",".s-budget-simple"],
 ["/patrimonio",".s-patrimonio-head"],["/metas",".s-proximos"],["/herramientas/ajustes",".tower"],
 ["/cheque",".tower.paycheck"],["/presupuesto",".tower"],["/cuentas",".cuentas-tower"]
];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const failures=[];
try{
for(const [mode,prefs] of [["actual",{daily:"actual",full:"actual"}],["patrimonial",{daily:"v3",full:"patrimonial"}]]){
 const c=await browser.newContext({viewport:{width:320,height:568},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
 await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const p=await c.newPage();await p.clock.setFixedTime(clock);
 await p.addInitScript(({model,key,prefs,glass})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify(prefs));localStorage.setItem("panel-financiero-simple-density","compact");if(glass)localStorage.setItem("panel-financiero-vidrio","on");}
 window.scrollCalls=[];const orig=Element.prototype.scrollIntoView;Element.prototype.scrollIntoView=function(options){window.scrollCalls.push({options,confirm:!!this.closest('[aria-label="Confirmar movimiento previsto"]')});return orig.call(this,options);};},{model,key,prefs,glass:process.env.GLASS==="1"});
 await p.goto(base+"#/hoy");await p.locator(".s-hoy-resumen").waitFor();
 for(const zoom of [100,200]){
  await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
  for(const [route,selector] of routes){
    await p.evaluate(route=>{location.hash="#"+route;},route);
    await p.locator(selector).first().waitFor();await p.waitForTimeout(80);await p.evaluate(()=>document.fonts.ready);
    const data=await p.evaluate(()=>{
      const root=document.documentElement,vis=e=>e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0;
      const boxes=[...document.querySelectorAll(".s-top-inner > *, .s-flows-bottom > a,.s-flows-bottom > button")].filter(vis);
      const bad=boxes.filter(el=>el.getBoundingClientRect().right>322||el.scrollWidth>el.clientWidth+3).map(el=>({cls:el.className,label:el.textContent.trim(),right:el.getBoundingClientRect().right,w:el.clientWidth,scroll:el.scrollWidth}));
      const labels=[...document.querySelectorAll(".s-flows-bottom .s-flow-label")].filter(vis).filter(el=>el.scrollWidth>el.clientWidth+3).map(el=>el.textContent);
      const outer=[...document.querySelectorAll(".s-main *,.app-main *")].filter(vis).filter(e=>e.getBoundingClientRect().right>322&&!e.closest("table")).slice(0,25).map(e=>({cls:e.className?.baseVal||e.className,txt:e.textContent.slice(0,60),r:Math.round(e.getBoundingClientRect().right)}));
      const header=document.querySelector(".s-top"),dock=document.querySelector(".s-flows-bottom");
      const height=header?.getBoundingClientRect().height||0, dockHeight=dock?.getBoundingClientRect().height||0;
      const clock=document.querySelector(".day-clock.is-simple"),clockWidth=clock?.getBoundingClientRect().width||0;
      return {font:getComputedStyle(root).fontSize,doc:root.scrollWidth,viewport:innerWidth,bad,labels,outer,height,dockHeight,clockWidth};
    });
    if(data.font!== (zoom===100?"16px":"32px")||data.doc>321||data.bad.length||data.labels.length||(zoom===200&&(data.height>190||data.dockHeight>175||(data.clockWidth>0&&data.clockWidth<130))))failures.push({mode,zoom,route,...data});
    console.log(mode,zoom,route,data.doc,data.bad.length,data.labels.length,"header",data.height,"dock",data.dockHeight);
    if(process.env.EVIDENCE_DIR&&route==="/hoy") { await p.evaluate(()=>scrollTo(0,0));await p.screenshot({path:process.env.EVIDENCE_DIR+"/"+mode+"-"+zoom+"-hoy-fixed.png"}); }
  }
 }
 const dataBefore=await p.evaluate(k=>localStorage.getItem(k),key);
 for(const zoom of [100,200]) {
 await p.evaluate(zoom=>{document.documentElement.style.fontSize=zoom+"%";location.hash="#/metas";},zoom);
 await p.locator(".s-proximos").waitFor();
 for(const label of ["Pagado","Recibido"]){
   const opener=p.getByRole("button",{name:label,exact:true}).first();
   await opener.focus();await p.keyboard.press("Enter");
   const confirm=p.getByRole("region",{name:"Confirmar movimiento previsto",exact:true});
   await confirm.waitFor();
   // Locator polling works under the Pages CSP; waitForFunction may compile
   // string JavaScript in Chromium's main world, which script-src forbids.
   await confirm.locator("h2:focus").waitFor({state:"attached",timeout:5000});
   await p.keyboard.press("Tab");
   assert.equal(await confirm.getByLabel("Monto real",{exact:true}).evaluate(el=>document.activeElement===el),true);
   const calls=await p.evaluate(()=>window.scrollCalls.filter(x=>x.confirm));
   assert.ok(calls.length&&calls.every(x=>x.options?.behavior!=="smooth"),JSON.stringify(calls));
   await confirm.getByRole("button",{name:"Cancelar",exact:true}).click();
   await confirm.waitFor({state:"detached"});
   await opener.and(p.locator(":focus")).waitFor({state:"attached",timeout:5000});
   assert.equal(await opener.evaluate(el=>document.activeElement===el),true);
   console.log("focus",mode,zoom,label,"PASS");
 }
 }
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),dataBefore,"cancel and navigation leave local model unmodified");
 await c.close();
}

// The visible keyboard/landscape area may be short even on a wide mobile
// screen. At enlarged text size the complete search's result list used to
// shrink to its 16px padding, and its dialog could extend below the window.
for(const [width,height,zoom,full] of [[320,320,200,"actual"],[390,380,200,"patrimonial"],[430,400,100,"actual"],[844,390,200,"patrimonial"],[320,568,200,"actual"]]){
 const cx=await browser.newContext({viewport:{width,height},isMobile:width<700,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const page=await cx.newPage();page.setDefaultTimeout(8000);
 const searchModel={...model,accounts:Array.from({length:30},(_,i)=>({id:i+1,name:`Banco prueba ${String(i+1).padStart(2,"0")}`,kind:"banco",openingBalance:i,sortOrder:i+1}))};
 await page.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{model:searchModel,key,full});
 await page.goto(base+"#/panorama");await page.locator("h1").first().waitFor();
 await page.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
 const before=await page.evaluate(k=>localStorage.getItem(k),key);
 await page.getByRole("button",{name:"Salto rápido"}).click();
 const dialog=page.getByRole("dialog",{name:"Salto rápido"});await dialog.waitFor();
 await dialog.locator('input[role=combobox]').fill("Banco prueba");
 const list=dialog.locator(".cmd-list");
 await list.locator("[role=option]").first().waitFor();
 const geometry=await dialog.evaluate(el=>({top:el.getBoundingClientRect().top,bottom:el.getBoundingClientRect().bottom,height:innerHeight,list:el.querySelector(".cmd-list").clientHeight}));
 assert.ok(geometry.top>=0&&geometry.bottom<=height+1,`search must stay in viewport: ${JSON.stringify(geometry)}`);
 assert.ok(geometry.list>=Math.min(100,height*.3),`usable result viewport instead of 16px padding: ${JSON.stringify(geometry)}`);
 const more=dialog.getByRole("button",{name:"Mostrar más resultados"});
 await more.click();await more.click();
 const last=list.getByRole("option",{name:/Banco prueba 30/});
 assert.ok((await last.boundingBox()).height>=44,"result keeps touch target");
 await last.click();
 await page.waitForURL("**/#/cuentas#cuenta-30");
 assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),before,"short search navigation does not alter data");
 await cx.close();console.log("PASS short search",width,height,zoom,full,geometry.list);
}
}finally{await browser.close();}
assert.deepEqual(failures,[]);
console.log("PASS mobile text-resize and planned-payment focus/reduced-motion");
