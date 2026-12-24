import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.WORKSPACE_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00"),model=seedToModel(initialData(today));
model.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:1000,sortOrder:1}];
model.txns=[{id:1,monthId:model.months[0].id,week:3,section:"variable",name:"QA",amount:15,date:"2026-12-24",accountId:1,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
 for(const [width,height,full] of [[320,568,"actual"],[390,844,"actual"],[430,932,"patrimonial"],[1280,900,"patrimonial"]]) {
  const cx=await b.newContext({viewport:{width,height},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"no-preference",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
  await p.addInitScript(({key,model,full})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full}));const orig=Element.prototype.scrollIntoView;window.__panelScroll=[];Element.prototype.scrollIntoView=function(opts){if(this.matches(".pw-panel"))window.__panelScroll.push({id:this.dataset.panel,opts});return orig.call(this,opts);};},{key,model,full});
  await p.goto(root+"#/detalle");
  const workspace=p.locator('.pw-workspace[data-page-layout="movimientos"]');
  const edit=workspace.getByRole("button",{name:"Personalizar layout"});await edit.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await edit.scrollIntoViewIfNeeded();
  const rect=loc=>loc.evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,left:r.left,right:r.right,top:r.top,bottom:r.bottom,cx:r.x+r.width/2,cy:r.y+r.height/2}});
  const origin=await rect(edit);
  if(width<760)await edit.tap();else await edit.click();
  const done=workspace.getByRole("button",{name:"Listo",exact:true});await done.waitFor();
  const after=await rect(done),hit=await p.evaluate(({cx,cy})=>document.elementFromPoint(cx,cy)?.closest("button")?.innerText.trim()||null,origin);
  console.log("layout toggle",width,full,JSON.stringify({origin,after,hit}));
  assert.equal(hit,"Listo","Al entrar en edición el toque previo no debe caer sobre otra acción");
  const order=()=>workspace.locator(".pw-panel").evaluateAll(nodes=>nodes.map(n=>n.dataset.panel));
  const originalOrder=await order();
  // Repeat the exact tap without re-resolving the UI: it must only close.
  if(width<760)await p.touchscreen.tap(origin.cx,Math.min(origin.cy,height-2));else await p.mouse.click(origin.cx,origin.cy);
  await edit.waitFor();assert.deepEqual(await order(),originalOrder);
  await edit.click();
  await workspace.getByRole("button",{name:"Mover Indicadores después"}).click();
  const changedOrder=await order();assert.notDeepEqual(changedOrder,originalOrder);
  const indicator=workspace.locator('[data-panel="metrics"]');
  const originalSpan=await indicator.getAttribute("data-span");
  const widthField=indicator.getByLabel("Ancho de Indicadores");
  const nextSpan=originalSpan==="6"?"5":"6";
  await widthField.focus();await widthField.selectOption(nextSpan);assert.equal(await indicator.getAttribute("data-span"),nextSpan);
  assert.ok(await widthField.evaluate(e=>document.activeElement===e),"El selector conserva foco al ajustar ancho");
  await workspace.getByRole("button",{name:"Deshacer diseño"}).click();
  assert.equal(await indicator.getAttribute("data-span"),originalSpan);assert.deepEqual(await order(),changedOrder);
  await workspace.getByRole("button",{name:"Restaurar layout"}).click();assert.deepEqual(await order(),originalOrder);
  await done.click();
  const select=workspace.getByLabel("Ir a panel");await select.selectOption("trends");
  const target=workspace.locator('[data-panel="trends"]');
  const call=await p.evaluate(()=>window.__panelScroll.at(-1));
  assert.equal(call?.opts?.behavior,"instant","Ir a panel no hace un recorrido largo");
  assert.ok(await target.evaluate(e=>document.activeElement===e));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  console.log("PASS workspace continuity",width,full);
  await cx.close();
 }
}finally{await b.close();}
