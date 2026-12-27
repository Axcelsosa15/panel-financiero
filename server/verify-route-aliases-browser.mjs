/** A user-friendly alias must preserve the real hash history and section,
 * not navigate twice or lose reading context. Synthetic fixture only. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.ALIAS_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const day=new Date(2026,11,24,12),model=seedToModel(initialData(day));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const width of [320,390,430,1280]){
  const cx=await b.newContext({viewport:{width,height:900},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"reduce"});
  const p=await cx.newPage();await p.clock.setFixedTime(day);p.setDefaultTimeout(10000);
  const errors=[],dialogs=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{dialogs.push(d.message());return d.dismiss();});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await p.addInitScript(({key,model})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"actual"}));window.aliasEvents=[];window.addEventListener("hashchange",e=>window.aliasEvents.push(new URL(e.newURL).hash));},{key,model});
  await p.goto(root+"#/capital#ahorros");
  await p.waitForURL("**/#/equity#ahorros");
  await p.locator("#ahorros:focus").waitFor();
  assert.ok(await p.getByRole("heading",{name:"Capital",exact:true,level:1}).isVisible());
  const financial=await p.evaluate(k=>localStorage.getItem(k),key);
  // A spelling change to the exact same route/anchor is not leaving the
  // editor. The amount must not be dismissed nor ask about discarding.
  await p.keyboard.press("n");
  const draft=p.getByRole("dialog",{name:"Captura rápida"});
  await draft.getByLabel("Monto",{exact:true}).fill("7.25");
  await p.evaluate(()=>{location.hash="#/capital#ahorros";});
  await p.waitForURL("**/#/equity#ahorros");
  assert.equal(await draft.getByLabel("Monto",{exact:true}).inputValue(),"7.25");
  assert.deepEqual(dialogs,[]);
  await draft.getByLabel("Monto",{exact:true}).fill("");
  await p.keyboard.press("Escape");await draft.waitFor({state:"detached"});
  for(const [alias,canonical,heading] of [["movimientos","detalle","Movimientos"],["pasivos","deudas","Pasivos"],["capital","equity","Capital"],["fondeo","prop-firms","Fondeo"],["guia","ayuda","Guía"]]){
   await p.goto(root+"#/hoy");await p.getByRole("heading",{name:"Hoy",exact:true,level:1}).waitFor();
   const length=await p.evaluate(()=>history.length);
   await p.evaluate(a=>{window.aliasEvents=[];location.hash="#/"+a;},alias);
   await p.waitForURL("**/#/"+canonical);
   await p.getByRole("heading",{name:heading,exact:true,level:1}).waitFor();
   await p.waitForTimeout(200);
   const events=await p.evaluate(()=>window.aliasEvents);
   assert.equal(await p.evaluate(()=>history.length),length+1,"one history entry");
   assert.equal(events.length,1,"one navigation, no second redirect event "+JSON.stringify(events));
   assert.equal(await p.locator(".route-unknown").count(),0);
   await p.goBack();await p.waitForURL("**/#/hoy");
   await p.goForward();await p.waitForURL("**/#/"+canonical);
   await p.getByRole("heading",{name:heading,exact:true,level:1}).waitFor();
  }
  await p.goto(root+"#/guia#respaldos");await p.waitForURL("**/#/ayuda#respaldos");
  await p.locator("#respaldos:focus").waitFor();
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),financial);
  assert.deepEqual(errors,[]);assert.deepEqual(dialogs,[]);
  await cx.close();console.log("PASS aliases history/focus",width);
 }
}finally{await b.close();}
