import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",origin=`http://127.0.0.1:${process.env.PF_PREVIEW_PORT || "4173"}/`,base=origin+"panel-financiero/#";
try{
 for(const [full,daily,width] of [["actual","actual",320],["patrimonial","v3",390],["patrimonial","v3",430],["actual","actual",1440]]){
  const model=seedToModel(initialData());model.accounts.push({id:88,name:"Cuenta teclado QA",kind:"banco",openingBalance:200,sortOrder:1});
  model.accounts.push({id:201,name:"Cuentas QA temporal",kind:"banco",openingBalance:50,sortOrder:101});
  model.accounts.push({id:199,name:"Sobregiro QA",kind:"banco",openingBalance:-7.25,sortOrder:99},{id:200,name:"Sin apertura QA",kind:"banco",openingBalance:null,sortOrder:100});
  model.accounts.push(...Array.from({length:38},(_,i)=>({id:101+i,name:`Banco prueba ${String(i+1).padStart(2,"0")}`,kind:"banco",openingBalance:i,sortOrder:i+2})));
  const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,model,full,daily});
  for(const simple of [false,true]){
   await p.goto(base+(simple?"/hoy":"/panorama"));await p.locator("h1").first().waitFor();
   const trigger=simple?p.locator(".s-search-btn"):p.getByRole("button",{name:"Salto rápido"});
   for(const opts of [{isComposing:true},{keyCode:229}]){
    for(const shortcut of [{key:"k",ctrlKey:true},{key:"/"},...(!simple?[{key:"n"}]:[])]){
     assert.ok(await trigger.evaluate((el,opts)=>el.dispatchEvent(new KeyboardEvent("keydown",{bubbles:true,cancelable:true,...opts})),{...shortcut,...opts}),"IME: global shortcut must not consume composition key");
     assert.equal(await p.getByRole("dialog",{name:simple?"Buscar en el panel":"Salto rápido"}).count(),0);
     assert.equal(await p.getByRole("dialog",{name:"Captura rápida"}).count(),0);
    }
   }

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
   const selected=dialog.locator('[role="option"][aria-selected="true"]');
   await input.fill("−$7.25");await selected.waitFor();assert.match(await selected.textContent(),/Sobregiro QA/);
   assert.match(await selected.textContent(),/−\$7\.25/);
   await input.fill("Sin apertura QA");await selected.waitFor();assert.match(await selected.textContent(),/Saldo de hoy por confirmar/);
   assert.doesNotMatch(await selected.textContent(),/\$0/);
   await input.fill("Cuenta teclado QA");await selected.waitFor();
   const activeId=await input.getAttribute("aria-activedescendant");assert.equal(await selected.getAttribute("id"),activeId);
   // An IME uses the same keys to navigate/accept composition candidates.
   // The search must remain open, without choosing a different item or
   // consuming the key before the input method has finished.
   await input.fill("Banco prueba");
   await selected.waitFor();
   const composingId=await input.getAttribute("aria-activedescendant");
   const modelBeforeComposition=await p.evaluate(k=>localStorage.getItem(k),key);
   for(const opts of [{isComposing:true},{keyCode:229}]){
    for(const key of ["ArrowDown","ArrowUp","Enter","Escape"]){
     const unhandled=await input.evaluate((el,{key,opts})=>el.dispatchEvent(new KeyboardEvent("keydown",{key,bubbles:true,cancelable:true,...opts})),{key,opts});
     assert.ok(unhandled,`${simple?"daily":"complete"}: IME composing ${key} must not be consumed`);
     assert.ok(await dialog.isVisible(),"IME input must not close search");
     assert.equal(await input.getAttribute("aria-activedescendant"),composingId,"IME candidate selection must not change panel selection");
     assert.equal(p.url(),base+(simple?"/hoy":"/panorama"));
    }
   }
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),modelBeforeComposition,"IME input must not mutate data");
   await input.fill("Cuenta teclado QA");await selected.waitFor();

   await close.focus();await p.keyboard.press("Enter");await dialog.waitFor({state:"detached"});for(let i=0;i<20;i++){if(await trigger.evaluate(e=>e===document.activeElement))break;await p.waitForTimeout(30);}
   assert.ok(await trigger.evaluate(e=>e===document.activeElement),"close restores trigger focus");
   await trigger.click();await focused();await input.fill("Cuenta teclado QA");await selected.waitFor();await input.press("Enter");
   await p.waitForURL(simple?"**/#/patrimonio#cuenta-88":"**/#/cuentas#cuenta-88");
   await p.locator("#cuenta-88").waitFor({state:"attached"});
   assert.equal(await p.locator("#cuenta-88").count(),1);
   if (!simple) {
    await p.goto(base+"/panorama");await trigger.click();await focused();
    await input.fill("Banco prueba");
    const filter=dialog.getByRole("combobox",{name:"Filtrar por tipo de resultado"});
    await filter.selectOption("cuenta");
    const status=dialog.getByRole("status");
    assert.equal(await status.textContent(),"6 de 38");
    const more=dialog.getByRole("button",{name:"Mostrar más resultados"});
    const touchTarget=await more.boundingBox(); assert.ok(touchTarget.height>=44);
    const filterBox=await filter.boundingBox();assert.ok(filterBox.height>=44);
    await input.press("ArrowDown");const selectedBefore=await selected.textContent();
    await more.click();assert.equal(await status.textContent(),"26 de 38");
    assert.equal(await selected.textContent(),selectedBefore,"expansion preserves keyboard selection by ID");
    await more.click();assert.equal(await status.textContent(),"38 de 38");
    assert.equal(await more.count(),0);await focused();
    assert.equal(await dialog.locator('.cmd-list [role="option"]').count(),38);
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"palette fits mobile width");
    assert.ok(await dialog.locator(".cmd-list").evaluate(el=>el.scrollHeight>el.clientHeight),"list remains scrollable");
    const last=dialog.getByRole("option",{name:/Banco prueba 38/});
    await last.click();await p.waitForURL("**/#/cuentas#cuenta-138");
    await p.locator("#cuenta-138").waitFor({state:"attached"});
   }
   {
    // A different tab can rename records while either search is open.
    // Preserve the keyboard target rather than silently moving it by index.
    await p.goto(base+(simple?"/hoy":"/panorama"));await trigger.click();await focused();
    await input.fill("Banco prueba");
    const filter=dialog.getByRole("combobox",{name:simple?"Filtrar por tipo":"Filtrar por tipo de resultado"});
    await filter.selectOption("cuenta");
    await input.press("ArrowDown");
    assert.match(await selected.textContent(),/Banco prueba 02/);
    const chosenId=await input.getAttribute("aria-activedescendant");
    const status=dialog.getByRole("status");
    assert.equal(await status.textContent(),"6 de 38");
    const other=await cx.newPage();await other.goto(base+"/hoy");
    await other.evaluate(({key})=>{const m=JSON.parse(localStorage.getItem(key));m.accounts.find(a=>a.id===101).name="Renombrada externa QA";localStorage.setItem(key,JSON.stringify(m));},{key});
    for(let i=0;i<40&&(await status.textContent())!=="6 de 37";i++)await p.waitForTimeout(50);
    assert.equal(await status.textContent(),"6 de 37","search refreshed from another tab");
    assert.equal(await input.getAttribute("aria-activedescendant"),chosenId,"same record remains selected across refresh");
    assert.match(await selected.textContent(),/Banco prueba 02/);
    const externalModel=await other.evaluate(k=>localStorage.getItem(k),key);
    await input.press("Enter");await p.waitForURL(simple?"**/#/patrimonio#cuenta-102":"**/#/cuentas#cuenta-102");
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),externalModel,"search navigation writes no financial data");
    // If the selected account itself vanishes, Enter cannot open a
    // substitute until the user explicitly selects another result.
    await p.goto(base+(simple?"/hoy":"/panorama"));await trigger.click();await focused();
    await input.fill("Banco prueba");await filter.selectOption("cuenta");
    assert.match(await selected.textContent(),/Banco prueba 02/);
    await other.evaluate(({key})=>{const m=JSON.parse(localStorage.getItem(key));m.accounts.find(a=>a.id===102).name="Renombrada elegida QA";localStorage.setItem(key,JSON.stringify(m));},{key});
    for(let i=0;i<40&&!(await status.textContent()).startsWith("6 de 36");i++)await p.waitForTimeout(50);
    assert.match(await status.textContent(),/^6 de 36/);
    assert.equal(await input.getAttribute("aria-activedescendant"),null,"no arbitrary replacement when selected account disappears");
    assert.equal(await selected.count(),0);
    assert.match(await status.textContent(),/Selecciona otro resultado/);
    // Loading additional results is not an explicit choice of a record.
    await dialog.getByRole("button",{name:"Mostrar más resultados"}).click();
    assert.equal(await input.getAttribute("aria-activedescendant"),null);
    assert.equal(await selected.count(),0);
    await input.press("Enter");assert.ok(await dialog.isVisible());assert.equal(p.url(),base+(simple?"/hoy":"/panorama"));
    await input.press("ArrowDown");assert.match(await selected.textContent(),/Banco prueba 03/);
    await input.press("Enter");await p.waitForURL(simple?"**/#/patrimonio#cuenta-103":"**/#/cuentas#cuenta-103");
    // If the only record in a filter no longer matches, users must see
    // the remaining search results, not an empty list under an invalid filter.
    await p.goto(base+(simple?"/hoy":"/panorama"));await trigger.click();await focused();
    await input.fill("cuentas");await filter.selectOption("cuenta");
    assert.match(await selected.textContent(),/Cuentas QA temporal/);
    await other.evaluate(({key})=>{const m=JSON.parse(localStorage.getItem(key));m.accounts.find(a=>a.id===201).name="Renombrada temporal QA";localStorage.setItem(key,JSON.stringify(m));},{key});
    for(let i=0;i<40&&(await filter.locator('option[value="cuenta"]').count())>0;i++)await p.waitForTimeout(50);
    assert.equal(await filter.locator('option[value="cuenta"]').count(),0,"filter category disappeared");
    if(simple)assert.equal(await filter.inputValue(),"");else assert.equal(await filter.count(),0);
    assert.ok(await dialog.locator('[role="option"]').count()>0,"remaining screen results are visible");
    assert.equal(await input.getAttribute("aria-activedescendant"),null,"filter loss does not silently choose a screen");
    assert.match(await dialog.getByRole("status").textContent(),/Selecciona otro resultado/);
    await input.press("Enter");assert.ok(await dialog.isVisible());assert.equal(p.url(),base+(simple?"/hoy":"/panorama"));
    await other.evaluate(({key})=>{const m=JSON.parse(localStorage.getItem(key));m.accounts.find(a=>a.id===201).name="Cuentas QA temporal";localStorage.setItem(key,JSON.stringify(m));},{key});
    await filter.locator('option[value="cuenta"]').waitFor({state:"attached"});
    assert.equal(await filter.inputValue(),"","a restored result type must not silently reactivate the old filter");
    assert.equal(await input.getAttribute("aria-activedescendant"),null,"returning account must not reactivate selection");
    await input.fill("Cuentas QA temporal");assert.match(await selected.textContent(),/Cuentas QA temporal/,"new query selects first result normally");
    await close.click();
    // Restore synthetic account names before exercising the other shell.
    await other.evaluate(({key})=>{const m=JSON.parse(localStorage.getItem(key));m.accounts.find(a=>a.id===101).name="Banco prueba 01";m.accounts.find(a=>a.id===102).name="Banco prueba 02";localStorage.setItem(key,JSON.stringify(m));},{key});
    await other.close();
   }
  }
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS keyboard search and record link",full,daily,width);
 }
}finally{await browser.close();}
