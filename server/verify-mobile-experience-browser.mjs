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
}finally{await b.close();}
