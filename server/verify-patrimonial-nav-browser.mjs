import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {immersiveNavDestination} from "../src/master/immersiveRoutes.js";
import {approvedOrder} from "../src/master/patrimonialNav.js";
const flows=JSON.parse(fs.readFileSync(new URL("../src/master/flowMap.json",import.meta.url)));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1", navKey="panel-financiero-nav-prefs-v1",base="http://127.0.0.1:4173/panel-financiero/#";
try{
for(const width of [1440,390]){
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 const model=seedToModel(initialData());
 await p.addInitScript(({key,model,navKey,approvedOrder})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem(navKey,JSON.stringify({order:approvedOrder,hidden:["/equity"]}));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"actual","full":"patrimonial"}');}},{key,model,navKey,approvedOrder});
 const go=async path=>{await p.goto(base+path);await p.locator(".wrap.patrimonial").waitFor()};
 const nav=()=>p.locator("#main-nav a").evaluateAll(nodes=>nodes.map(n=>n.hash.slice(1)));
 await go("/panorama");const before=await p.evaluate(k=>localStorage.getItem(k),key);assert.deepEqual(await nav(),approvedOrder.map(immersiveNavDestination));
 const flow=()=>p.locator(width>700?".ph-desktop-flow":".ph-mobile-flow");
 const openFlow=async()=>{if(width<=700&&!await flow().evaluate(e=>e.open))await flow().locator("summary").click()};
 const expectStep=async(path,flowId)=>{await p.waitForURL("**/#"+path);const current=flow().locator('[aria-current="step"]');await flow().locator('[aria-current="step"][href="#'+path+'"]').waitFor({state:"attached"});for(let i=0;i<20&&!await current.isVisible();i++){await openFlow();await p.waitForTimeout(50);}await current.waitFor();assert.equal(await current.getAttribute("href"),"#"+path);assert.equal(await flow().locator(".ph-flow-header b").innerText(),flows[flowId].title);};
 // Choose shared route explicitly, then begin a different flow from the hub.
 await p.locator(".ph-flow-hub-list a").filter({hasText:flows.weekly.title}).click();await expectStep("/cheque","weekly");
 await flow().locator('a[href="#/proximos"]').click();await expectStep("/proximos","weekly");
 await flow().getByLabel("Recorrido de trabajo").selectOption("debt");await expectStep("/proximos","debt");
 await p.locator("#main-nav a[href='#/panorama']").evaluate(e=>e.click());await p.locator(".ph-flow-hub-list").waitFor();
 await p.locator(".ph-flow-hub-list a").filter({hasText:flows.goals.title}).click();await expectStep("/etapas","goals");
 await flow().locator('a[href="#/proximos"]').click();await expectStep("/proximos","goals");
 for(const [flowId,f] of Object.entries(flows)){
  if(flowId==="tools"){await go(f.steps[0][0]);}
  else{await go("/panorama");await p.locator(".ph-flow-hub-list a").filter({hasText:f.title}).click();}
  await expectStep(f.steps[0][0],flowId);
  for(const [path] of f.steps.slice(1)){await flow().locator('a[href="#'+path+'"]').click();await expectStep(path,flowId);}
 }
 if(width>700){
  await go("/ajustes");await p.getByRole("button",{name:"Ajustes de la vista"}).click();await p.getByRole("menuitem",{name:/Personalizar/}).click();
  await p.getByRole("button",{name:"Ocultar Resumen anual"}).click();await p.getByRole("button",{name:"Listo",exact:true}).first().click();
  assert.ok(!(await nav()).includes("/anual"));assert.ok((await nav()).includes("/equity"));
  const picker=p.getByRole("group",{name:"Diseño del Panel completo"});
  await picker.getByRole("button",{name:"Actual",exact:true}).click();
  assert.ok(!(await nav()).includes("/equity"));assert.ok((await nav()).includes("/anual"));
  await picker.getByRole("button",{name:"Patrimonial",exact:true}).click();assert.ok(!(await nav()).includes("/anual"));
 }
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);await cx.close();
 console.log("PASS workflow and navigation",width);
}
}finally{await browser.close();}
