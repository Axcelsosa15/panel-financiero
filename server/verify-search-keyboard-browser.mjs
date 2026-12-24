import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
try{
 for(const [full,daily,width] of [["actual","actual",1440],["patrimonial","v3",390]]){
  const model=seedToModel(initialData());model.accounts.push({id:88,name:"Cuenta teclado QA",kind:"banco",openingBalance:200,sortOrder:1});
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,model,full,daily});
  for(const simple of [false,true]){
   await p.goto(base+(simple?"/hoy":"/panorama"));await p.locator("h1").first().waitFor();
   const trigger=simple?p.locator(".s-search-btn"):p.getByRole("button",{name:"Salto rápido"});
   await trigger.click();const dialog=p.getByRole("dialog",{name:simple?"Buscar en el panel":"Salto rápido"});await dialog.waitFor();
   // El filtro «Todos (1)» también es combobox/option: aquí, el campo y la lista.
   const input=dialog.locator('input[role="combobox"]');await input.waitFor();
   const focused=async()=>{for(let i=0;i<20;i++){if(await input.evaluate(e=>document.activeElement===e))break;await p.waitForTimeout(30);}
   assert.ok(await input.evaluate(e=>document.activeElement===e));};await focused();
   const close=dialog.getByRole("button",{name:simple?"Cerrar":"Cerrar salto rápido",exact:true});
   const focusInside=()=>dialog.evaluate(e=>e.contains(document.activeElement));
   for(let i=0;i<8;i++){await p.keyboard.press("Tab");assert.ok(await focusInside());}
   for(let i=0;i<8;i++){await p.keyboard.press("Shift+Tab");assert.ok(await focusInside());}
   await input.fill("zzzz-no-existe-qa");assert.equal(await input.getAttribute("aria-expanded"),"false");assert.equal(await input.getAttribute("aria-activedescendant"),null);
   await input.fill("Cuenta teclado QA");const selected=dialog.locator('[role="option"][aria-selected="true"]');await selected.waitFor();
   const activeId=await input.getAttribute("aria-activedescendant");assert.equal(await selected.getAttribute("id"),activeId);
   await close.focus();await p.keyboard.press("Enter");await dialog.waitFor({state:"detached"});for(let i=0;i<20;i++){if(await trigger.evaluate(e=>e===document.activeElement))break;await p.waitForTimeout(30);}
   assert.ok(await trigger.evaluate(e=>e===document.activeElement),"close restores trigger focus");
   await trigger.click();await focused();await input.fill("Cuenta teclado QA");await selected.waitFor();await input.press("Enter");
   await p.waitForURL(simple?"**/#/patrimonio#cuenta-88":"**/#/cuentas#cuenta-88");
   await p.locator("#cuenta-88").waitFor({state:"attached"});
   assert.equal(await p.locator("#cuenta-88").count(),1);
  }
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS keyboard search and record link",full,daily,width);
 }
}finally{await browser.close();}
