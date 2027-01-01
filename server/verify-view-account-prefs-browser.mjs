import "./browserFailureAnnotation.mjs";
import {waitForPageState,waitForHouseholdOpen} from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {ACCOUNT_WIDGET_PREFS_KEY as widget} from "../src/accountWidgetPrefs.js";
import {CERRADOS_KEY as closed} from "../src/pages/estructuraCuentas.js";
import {presentationKey} from "../src/master/presentationStorage.js";
const now=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(now)),key="panel-financiero-model-v1";
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
const root=process.env.ACCOUNT_VIEWS_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,scope] of [[320,"actual"],[390,"patrimonial"],[430,"actual"],[1280,"patrimonial"]]){
  const other=scope==="actual"?"patrimonial":"actual",otherWidget=presentationKey(widget,other),otherClosed=presentationKey(closed,other);
  const cx=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);p.on("dialog",d=>d.accept());const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({m,key,width,scope,otherWidget,otherClosed})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:scope}));localStorage.setItem(otherWidget,JSON.stringify({hidden:["cash-today"]}));localStorage.setItem(otherClosed,JSON.stringify(["tarjetas"]));}if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{m,key,width,scope,otherWidget,otherClosed});
   const group=p.locator('.ec-group[data-group="disponible"] details'),controls=p.locator("details.account-widget-controls"),detail=p.locator('[data-panel="account-activity-details"]');
   const goAccounts=async()=>{await p.goto(root+"#/cuentas");await group.waitFor();await controls.waitFor();};
   const setting=p.locator("details").filter({has:p.getByText(/Vistas guardadas ·/)}).first();
   const goSettings=async()=>{await p.goto(root+"#/ajustes");await setting.locator("summary").waitFor();if(!await setting.evaluate(e=>e.open))await setting.locator("summary").click();};
   const saveView=async name=>{await goSettings();await setting.getByLabel("Nombre de la vista").fill(name);await setting.getByRole("button",{name:"Guardar vista actual",exact:true}).click();await setting.getByRole("button",{name:"Aplicar · "+name,exact:true}).waitFor();};
   const apply=async name=>{await goSettings();await Promise.all([p.waitForEvent("load"),setting.getByRole("button",{name:"Aplicar · "+name,exact:true}).click()]);};
   const toggleWidget=async on=>{if(!await controls.evaluate(e=>e.open))await controls.locator("summary").click();const box=controls.getByRole("checkbox",{name:"Detalle de actividad por cuenta",exact:true});if(on)await box.check();else await box.uncheck();};
   await goAccounts();await waitForHouseholdOpen(p,key);await detail.waitFor();assert.equal(await group.evaluate(e=>e.open),true);
   const before=await p.evaluate(({key,otherWidget,otherClosed})=>({model:localStorage.getItem(key),widget:localStorage.getItem(otherWidget),closed:localStorage.getItem(otherClosed)}),{key,otherWidget,otherClosed});
   await toggleWidget(false);await detail.waitFor({state:"detached"});await group.locator(":scope > summary").click();await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)||"[]").includes("disponible"),presentationKey(closed,scope));assert.equal(await group.evaluate(e=>e.open),false);
   await saveView("Compacta QA");await goAccounts();assert.equal(await detail.count(),0);assert.equal(await group.evaluate(e=>e.open),false);
   await toggleWidget(true);await detail.waitFor();await group.locator(":scope > summary").click();await waitForPageState(p,k=>!JSON.parse(localStorage.getItem(k)||"[]").includes("disponible"),presentationKey(closed,scope));assert.equal(await group.evaluate(e=>e.open),true);
   await saveView("Abierta QA");await apply("Compacta QA");await goAccounts();assert.equal(await detail.count(),0);assert.equal(await group.evaluate(e=>e.open),false);
   await apply("Abierta QA");await goAccounts();await detail.waitFor();assert.equal(await group.evaluate(e=>e.open),true);
   const after=await p.evaluate(({key,otherWidget,otherClosed})=>({model:localStorage.getItem(key),widget:localStorage.getItem(otherWidget),closed:localStorage.getItem(otherClosed)}),{key,otherWidget,otherClosed});assert.deepEqual(after,before);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS real saved view restores widget and folded group, other design unchanged",width,scope);
  }finally{await cx.close();}
 }
}finally{await b.close();}
