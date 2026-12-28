import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const today=new Date(2026,11,24,12),model=seedToModel(initialData(today)),key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/";
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,height] of [[320,568],[390,844],[430,932],[1280,900]])for(const [daily,full,glass] of [["actual","actual",false],["v3","patrimonial",true]]){
  const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({model,key,daily,full,glass})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));localStorage.setItem("panel-financiero-vidrio",glass?"on":"off");}},{model,key,daily,full,glass});
  for(const route of ["/patrimonio/panorama","/panorama"]){
    await p.goto(root+"#"+route);const select=p.getByLabel("Mes a ver");await select.waitFor();await p.evaluate(()=>document.fonts.ready);
    const m=await select.evaluate(n=>{const cs=getComputedStyle(n),c=document.createElement("canvas").getContext("2d");c.font=cs.font;return {need:c.measureText(n.options[n.selectedIndex].text).width,room:n.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight)-24}});
    if(width<760)assert.ok(m.need<=m.room+2,JSON.stringify({route,width,daily,full,...m}));
  }
  await p.goto(root+"#/plan/cheque");const go=p.getByRole("button",{name:/Completar plan semanal/});await go.waitFor();
  const snapshot=()=>p.evaluate(k=>localStorage.getItem(k),key),before=await snapshot();
  await go.click();const form=p.getByRole("region",{name:"Plan semanal"});assert.ok(await form.evaluate(n=>document.activeElement===n));
  const f=await form.evaluate(n=>{const r=n.getBoundingClientRect(),header=document.querySelector(".s-top")?.getBoundingClientRect(),dock=document.querySelector(".s-flows-bottom")?.getBoundingClientRect();return {top:r.top,header:header?.bottom||0,dock:dock?.height?dock.top:innerHeight}});
  assert.ok(f.top>=f.header-2&&f.top<f.dock-30,JSON.stringify({width,daily,...f}));
  assert.equal(await snapshot(),before,"Ir al plan no cambia los datos");
  await p.goto(root+"#/mas");await p.getByRole("heading",{name:"Atajos",exact:true}).waitFor();
  const first=await p.getByRole("heading",{name:"Atajos",exact:true}).evaluate(n=>({y:n.getBoundingClientRect().top,viewport:innerHeight}));
  if(width<760)assert.ok(first.y<first.viewport-110,"Atajos visible en el primer viewport");
  const status=p.getByRole("button",{name:/Sincronización/}).first();
  await status.click();const connection=p.getByRole("region",{name:"Conexión del hogar"});
  assert.ok(await connection.evaluate(n=>document.activeElement===n));
  await connection.getByRole("heading",{name:"Sincronizar móvil y computadora"}).waitFor();
  await p.getByRole("heading",{name:"Notificaciones y widget"}).waitFor();
  assert.equal(await snapshot(),before,"Navegar Más no cambia el hogar");
  assert.deepEqual(errors,[]);
  console.log("PASS mobile experience",width,height,daily,full,glass);await cx.close();
 }
 for(const [width,daily,full] of [[320,"actual","actual"],[390,"v3","patrimonial"],[430,"actual","actual"]]){
  const cx=await b.newContext({viewport:{width,height:844},reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
  const ledger=structuredClone(model);
  const monthId=ledger.months.find(m=>m.year===2026&&m.month===12).id;
  const row=(id,extra={})=>({id,monthId,week:4,section:"variable",name:"Revisar QA "+id,date:"2026-12-24",amount:7.25,accountId:1,sortOrder:1,...extra});
  ledger.txns=[row(1),row("01",{amount:2}),row(2,{amount:"7.25"}),row(3,{date:"2026-12-32"}),row(4,{amount:0}),row(5,{amount:null})];
  await p.addInitScript(({ledger,key,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(ledger));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}},{ledger,key,daily,full});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto(root+"#/mas");await p.getByRole("heading",{name:"Atajos",exact:true}).waitFor();
  const beforeGuide=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.deepEqual(JSON.parse(beforeGuide).txns.map(t=>[t.id,t.amount,t.date]),ledger.txns.map(t=>[t.id,t.amount,t.date]));
  await p.goto(root+"#/herramientas/guia#salud-datos");
  const group=p.locator(".salud-grupo").filter({has:p.getByRole("heading",{name:/Identidades de movimientos por revisar · 2/})});
  await group.waitFor();await p.getByRole("heading",{name:"Importes por confirmar · 1",exact:true}).waitFor();
  await p.getByRole("heading",{name:"Fechas por corregir · 1",exact:true}).waitFor();
  const links=group.getByRole("link",{name:"Revisar movimiento"});
  assert.equal(await links.count(),2);
  const destinations=await links.evaluateAll(els=>els.map(e=>e.getAttribute("href")));
  assert.ok(destinations.every(h=>["#/detalle","#/plan/movimientos"].includes(h)),JSON.stringify(destinations));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),beforeGuide);
  assert.deepEqual(errors,[]);
  console.log("PASS mobile data health uncertain amounts/dates/identities",width,daily);
  await cx.close();
 }
}finally{await b.close();}
