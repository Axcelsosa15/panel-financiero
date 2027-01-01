/** Integrated preview QA: exact registered flow states, local read-only drilldowns, palette and independent account controls. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const mode="after",root=process.env.PANEL_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-15T12:00:00-05:00");
const model=seedToModel(initialData(now));
model.settings.householdName="QA sintético";
model.debts=[{id:1,name:"Préstamo QA",currentBalance:1000,originalBalance:1300,apr:.12,minPayment:100,dueDay:15,sortOrder:1},{id:2,name:"Sin saldo QA",currentBalance:null,apr:null,minPayment:20,sortOrder:2}];
model.accounts=[{id:1,name:"Banco de prueba",kind:"banco",openingBalance:350,sortOrder:1}];
const mes=(month)=>{let m=model.months.find(m=>m.year===2026&&m.month===month);if(m)return m.id;let id=Math.max(...model.months.map(m=>m.id))+1;model.months.push({id,label:"Hist "+month,year:2026,month,kind:"history",sortOrder:id});return id};
model.txns=[[12,"ingreso","Cobro QA",1000,4],[12,"fijo","Renta QA",1200,3],[12,"variable","Comida QA",50.01,8],[12,"variable","Comida QA",25.11,9],[11,"ingreso","Cobro QA",1000,4],[11,"fijo","Renta QA",750,3],[10,"ingreso","Cobro QA",300,4],[10,"fijo","Renta QA",300,3],[9,"ingreso","Cobro QA",0,4],[8,"variable","Sin importe QA",null,3],[7,"variable","Fecha inválida",12.34,0]].map(([month,section,name,amount,day],i)=>({id:i+1,monthId:mes(month),week:1,section,name,amount,date:`2026-${String(month).padStart(2,"0")}-${String(day).padStart(2,"0")}`,paid:1,sortOrder:i+1,accountId:1,transferGroupId:null,transferLeg:null}));
mes(6);
mkdirSync("qa-screenshots",{recursive:true});
const contrast=(fg,bg)=>{
 const lum=rgb=>rgb.match(/\d+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((r,v,i)=>r+v*[.2126,.7152,.0722][i],0);
 const a=lum(fg),b=lum(bg);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
};
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,full,classic,font] of [[320,"actual","actual",false],[390,"v3","patrimonial",false],[430,"actual","actual",false],[1280,"actual","actual",false],[1440,"v3","patrimonial",true],[390,"actual","actual",true],[320,"v3","patrimonial",false,"200%"]]){
 const c=await browser.newContext({viewport:{width,height:900},hasTouch:width<=430,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await c.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);
 await p.addInitScript(({model,key,daily,full,font})=>{if(font)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=font});if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}},{model,key,daily,full,font});
 for(const [route,sel,name] of [["/patrimonio/flujo",".s-flujo-mes","flujo"],["/patrimonio/panorama",".resumen-hub","panorama"],["/patrimonio",".cuentas-tower","cuentas"],["/plan/simulador",".simulador-tower","simulador"]]){
 const direct=classic&&name!=="flujo"?"/"+name:route;
 await p.goto(root+"#"+direct);const el=p.locator(sel);await el.waitFor();if(name==="cuentas"){await el.locator(".account-widget-controls summary").click();}
 if(!classic&&!font&&(width===390||width===1280)){await el.scrollIntoViewIfNeeded();await p.screenshot({path:`qa-screenshots/patrimonio19-${mode}-${name}-${width}.png`,fullPage:true});}
 assert.deepEqual(errors,[],route);
 if(mode==="after"&&name==="panorama"){
   const cells=el.locator("[data-pano-kpi]");assert.equal(await cells.count(),4);
   const palette=await cells.evaluateAll(els=>els.map(e=>[e.dataset.panoKpi,getComputedStyle(e).backgroundColor,getComputedStyle(e.querySelector(".ops-value")).color]));
   console.log("pano palette",JSON.stringify(palette));
   assert.ok(palette.every(x=>x[1]==="rgb(255, 255, 255)"));
   assert.equal(palette.find(x=>x[0]==="flow")[2],"rgb(29, 56, 85)");
   assert.equal(await cells.filter({hasText:"Flujo neto"}).locator(".ops-value").innerText(),"-$275.12");
   assert.ok(palette.every(x=>contrast(x[2],x[1])>=4.5));
   if(!classic&&!font&&(width===390||width===1280))await el.locator('[data-panel="kpis"]').screenshot({path:`qa-screenshots/patrimonio19-after-panorama-kpis-${width}.png`});
 }
 if(mode==="after"&&name==="simulador"){
   const palette=await el.locator("[data-sim-metric]").evaluateAll(els=>els.map(e=>[e.dataset.simMetric,getComputedStyle(e).backgroundColor,getComputedStyle(e.querySelector(".ops-value")).color]));
   console.log("sim palette",JSON.stringify(palette));assert.ok(palette.every(x=>x[1]==="rgb(243, 238, 249)"&&x[2]==="rgb(82, 52, 113)"&&contrast(x[2],x[1])>=4.5));
   if(!classic&&!font&&(width===390||width===1280))await el.locator('[data-panel="metrics"]').screenshot({path:`qa-screenshots/patrimonio19-after-simulador-kpis-${width}.png`});
 }
 if(mode==="after"&&name==="flujo"){
   assert.equal(await el.locator(".s-flujo-resultado dt").innerText(),"Faltante");assert.equal(await el.locator(".s-flujo-resultado dd").innerText(),"−$275.12");
   const original=await p.evaluate(key=>localStorage.getItem(key),key);
   await el.getByRole("button",{name:"Salió"}).click();assert.equal(await el.getByRole("button",{name:"Salió"}).getAttribute("aria-pressed"),"true");
   await p.getByRole("button",{name:/Comida QA/}).click();let detalle=p.locator(".s-flujo-cat-detalle:not([hidden])");assert.match(await detalle.innerText(),/\$50\.01[\s\S]*\$25\.11/);
   if(!classic&&!font&&(width===390||width===1280))await p.locator(".s-flujo-desglose").screenshot({path:`qa-screenshots/patrimonio19-after-flujo-desglose-${width}.png`});
   for(const expected of ["Sobrante","En equilibrio","En equilibrio","Resultado por confirmar","Resultado por confirmar",null]){
    await el.getByRole("button",{name:"Mes anterior"}).click();
    if(expected)assert.equal(await el.locator(".s-flujo-resultado dt").innerText(),expected);
    else assert.match(await el.innerText(),/Aún no hay ingresos/);
   }
   assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),original);
 }
 if(mode==="after"&&name==="cuentas"&&(width===390||width===1280))await el.locator(".aw-action-area").screenshot({path:`qa-screenshots/patrimonio19-after-cuentas-actions-${width}.png`});
 const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);console.log(mode,width,daily,name,"overflow",overflow);if(mode==="after")assert.ok(overflow<=2);
 if(mode==="after"&&name==="cuentas"&&!classic){
   const cards=p.locator(".s-patrimonio-head .s-stat"),rawBefore=await p.evaluate(key=>localStorage.getItem(key),key);
   assert.equal(await cards.count(),5);
   const geometry=await cards.evaluateAll(items=>items.map(e=>{
     const b=e.getBoundingClientRect(),t=e.querySelector(".pf-card-detail-toggle").getBoundingClientRect(),a=e.querySelector(":scope > small a")?.getBoundingClientRect();
     const overlap=a?Math.max(0,Math.min(a.right,t.right)-Math.max(a.left,t.left))*Math.max(0,Math.min(a.bottom,t.bottom)-Math.max(a.top,t.top)):0;
     return {name:e.querySelector("span")?.textContent,right:b.right,left:b.left,screen:innerWidth,touch:[t.width,t.height],link:a?[a.width,a.height]:null,overlap};
   }));
   for(const x of geometry){assert.ok(x.left>=-1&&x.right<=x.screen+1,JSON.stringify(x));assert.ok(x.touch.every(n=>n>=43.5),JSON.stringify(x));if(x.link)assert.ok(x.link.every(n=>n>=43.5),JSON.stringify(x));assert.equal(x.overlap,0,JSON.stringify(x));}
   const cash=cards.filter({hasText:"Saldo sin tarjetas"}),toggle=cash.locator(".pf-card-detail-toggle"),detail=cash.locator(".pf-card-detail");
   assert.match(await cash.locator(":scope > small").innerText(),/Provisional/);
   assert.doesNotMatch(await cash.locator(":scope > small").innerText(),/revisa registros/);
   await toggle.click();await detail.waitFor();assert.match(await detail.innerText(),/Provisional · revisa registros/);
   assert.ok(await cash.evaluate(e=>e.getBoundingClientRect().right<=innerWidth+1),"detalle de patrimonio cabe");
   await toggle.click();assert.equal(await toggle.getAttribute("aria-expanded"),"false");
   assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),rawBefore);
   console.log("PASS patrimonio compacto, acciones independientes y evidencia intacta",width,font||"100%");
 }
 if(mode==="after"&&name==="cuentas"){const nav=el.locator(".aw-quick-links");const heights=await nav.locator(":scope > button,:scope > a").evaluateAll(items=>items.map(el=>Math.round(el.getBoundingClientRect().height)));assert.ok(heights.every(h=>h>=44&&(font||h<96)),String(heights));
   await el.locator(".account-widget-controls summary").click();
   const collapsed=await nav.locator(":scope > button,:scope > a").evaluateAll(items=>items.map(el=>Math.round(el.getBoundingClientRect().height)));
   assert.deepEqual(collapsed,heights,"Abrir widgets no cambia la altura de acciones");}
 }
 await c.close();
 }
 for(const [width,route,full] of [[390,"/plan/simulador","actual"],[1280,"/simulador","patrimonial"]]){
   const fixture=structuredClone(model);fixture.debts=fixture.debts.slice(0,1);fixture.budgetLines=[{id:1,name:"Renta QA",group:"fijo",monthlyAmount:2000,sortOrder:1}];
   const c=await browser.newContext({viewport:{width,height:900},hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await c.newPage();await p.clock.setFixedTime(now);
   await p.addInitScript(({fixture,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{fixture,key,full});
   await p.goto(root+"#/panorama");const plan=p.locator('[data-pano-kpi="plan"]');await plan.waitFor();
   assert.equal(await plan.getAttribute("data-pano-positive"),"true");
   assert.equal(await plan.locator(".ops-value").innerText(),"$724.88");
   assert.equal(await plan.locator(".ops-value").evaluate(e=>getComputedStyle(e).color),"rgb(23, 63, 51)");
   await p.goto(root+"#"+route);const sim=p.locator(".simulador-tower");await sim.waitFor();
   const projection=sim.locator('[data-sim-metric="plazo"]'),count=sim.locator('[data-sim-metric="deudas"]');
   assert.equal(await projection.evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(23, 63, 51)");
   assert.equal(await projection.locator(".ops-value").evaluate(e=>getComputedStyle(e).color),"rgb(255, 255, 255)");
   assert.equal(await count.evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(234, 243, 251)");
   assert.equal(await count.locator(".ops-value").evaluate(e=>getComputedStyle(e).color),"rgb(29, 56, 85)");
   await sim.locator('[data-panel="metrics"]').screenshot({path:`qa-screenshots/patrimonio19-after-simulador-confirmado-${width}.png`});
   await c.close();
 }
 console.log("PASS 19: flujo real, paleta Panorama/Simulador, acciones Cuentas sin estiramiento");
}finally{await browser.close();}
