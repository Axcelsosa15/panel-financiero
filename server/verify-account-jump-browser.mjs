import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
import {waitForHouseholdOpen,waitForPageState} from "./browserWait.mjs";
const now=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(now)),key="panel-financiero-model-v1";
m.accounts=[{id:1,name:"Banco ambiguo QA",kind:"banco",openingBalance:500,sortOrder:1},{id:"01",name:"Alias ambiguo QA",kind:"banco",openingBalance:200,sortOrder:2},{id:3,name:"Banco sano QA",kind:"banco",openingBalance:100.02,sortOrder:3}];
const root=process.env.ACCOUNT_JUMP_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,full] of [[320,"actual"],[390,"patrimonial"],[430,"actual"],[1280,"patrimonial"]]){
  const cx=await b.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({m,key,width,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}if(width===320)addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize="200%";});},{m,key,width,full});
   await p.goto(root+"#/cuentas");
   const tree=p.locator('[data-panel="estructura"]'),table=p.locator('[data-panel="accounts"]');
   await tree.waitFor();await waitForHouseholdOpen(p,key);await table.waitFor();const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const group=tree.locator('[data-group="disponible"]');const summary=group.locator(":scope > details > summary");
   assert.doesNotMatch(await summary.innerText(),/Banco, efectivo y otras cuentas/);
   assert.match(await group.innerText(),/Banco, efectivo y otras cuentas/);
   assert.doesNotMatch(await tree.innerText(),/Mueve una cuenta de banco aquí mismo/);
   const bad=tree.locator(".ec-account").filter({hasText:"Banco ambiguo QA"});
   assert.match(await bad.innerText(),/Identidad por confirmar/);
   const wrong=bad.getByRole("link",{name:"Banco ambiguo QA",exact:true});
   if(await wrong.count()){await wrong.click();console.log("OLD MISLEADING STATUS",await tree.innerText());}
   assert.equal(await wrong.count(),0,"do not offer a jump for a row without confirmed identity");
   assert.doesNotMatch(await tree.innerText(),/tabla de Cuentas está quitada/, "visible table is not the issue");
   const good=tree.getByRole("link",{name:"Banco sano QA",exact:true});await good.click();
   await waitForPageState(p,()=>document.activeElement?.closest("#cuenta-3")!=null,undefined,8000);
   await p.getByRole("button",{name:"Personalizar layout",exact:true}).click();
   const hide=p.getByRole("button",{name:"Quitar Cuentas de la vista",exact:true});p.on("dialog",d=>d.accept());await hide.click();
   await table.waitFor({state:"detached"});
   const done=p.getByRole("button",{name:"Listo",exact:true});if(await done.isVisible())await done.click();
   await good.click();assert.match(await tree.innerText(),/Tabla de Cuentas oculta/);
   assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS account identity vs hidden panel, exact valid-row focus, no finance writes",width,full);
  }finally{await cx.close();}
 }
}finally{await b.close();}
