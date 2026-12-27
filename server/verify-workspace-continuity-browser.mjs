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
 // Al quitar una fila con teclado, el foco conserva la posición lógica;
 // Cancelar preserva la fila, Deshacer devuelve los datos sin duplicarlos.
 for (const [width,daily,full] of [[320,"actual","actual"],[390,"v3","actual"],[430,"actual","patrimonial"]]) {
  for (const simple of [true,false]) {
   const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(), errors=[];p.on("pageerror",e=>errors.push(String(e)));p.setDefaultTimeout(5000);await p.clock.setFixedTime(today);
   const m=structuredClone(model), monthId=m.months[0].id;
   m.txns=[1,2,3].map(id=>({id,monthId,week:4,section:"variable",name:`Gasto QA ${id}`,amount:id+0.01,date:"2026-12-24",accountId:1,sortOrder:id}));
   m.budgetLines=[1,2,3].map(id=>({id,group:"variable",name:`Línea QA ${id}`,monthlyAmount:id+0.02,sortOrder:id}));
   m.accounts.push({id:2,name:"Otra QA",kind:"banco",openingBalance:100,sortOrder:2});
   m.txns.push(...[4,5].map((id,i)=>({id,monthId,week:4,section:"transferencia",name:"Transferencia QA",amount:0.01,date:"2026-12-24",accountId:i+1,transferGroupId:9,transferLeg:i?"in":"out",sortOrder:id})));
   await p.addInitScript(({key,m,daily,full})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));},{key,m,daily,full});
   const stored=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   const ordinary=async()=> (await stored()).txns.filter(t=>t.transferGroupId==null).map(x=>[x.id,x.amount]);
   const legs=async()=> (await stored()).txns.filter(t=>t.transferGroupId===9).map(x=>[x.id,x.amount,x.transferLeg]);
   const waitFocus=async (kind,wanted)=>{
    let actual;
    for(let attempt=0;attempt<40;attempt++){
     actual=await p.evaluate(kind=>kind==="row"?document.activeElement?.closest('[id^="mov-"],[id^="budget-line-"]')?.id||document.activeElement?.tagName:document.activeElement?.getAttribute("aria-label")||document.activeElement?.tagName,kind);
     if(actual===wanted)return;
     await p.waitForTimeout(50);
    }
    assert.equal(actual,wanted,`foco ${kind} tras quitar`);
   };
   const focusInside=id=>waitFocus("row",id),focusLabel=label=>waitFocus("label",label);
   const remove=async(id,accept=true)=>{
    const row=p.locator(`[id="${id}"]`);await row.waitFor();
    if(simple&&id.startsWith("mov-")&&await row.getByRole("button",{name:/Ver detalles/}).count())await row.getByRole("button",{name:/Ver detalles/}).click();
    const button=row.getByRole("button",{name:/^Quitar/});await button.focus();
    p.once("dialog",d=>accept?d.accept():d.dismiss());await button.press("Enter");
    if(!accept){assert.ok(await button.evaluate(e=>document.activeElement===e));assert.equal(await row.count(),1);}
    else await row.waitFor({state:"detached"});
   };
   await p.goto(root+(simple?`#/plan/mes/${monthId}`:`#/mes/${monthId}`));
   await remove("mov-2",false);assert.equal((await ordinary()).length,3);
   // El editor del modo simple quedó abierto al cancelar.
   if(simple)await p.locator("#mov-2").getByRole("button",{name:/Ocultar detalles/}).click();
   await remove("mov-2");await focusInside("mov-3");
   assert.deepEqual(await ordinary(),[[1,1.01],[3,3.01]]);
   await remove("mov-3");await focusInside("mov-1");await remove("mov-1");await focusLabel("Buscar movimientos");
   await p.getByRole("button",{name:"Deshacer",exact:true}).click();await p.locator("#mov-1").waitFor();
   assert.deepEqual(await ordinary(),[[1,1.01]]);
   // Borrado múltiple por teclado y transferencia de dos partes: se mantiene
   // el mismo fallback cuando el control o ambas filas desaparecen.
   await p.locator("#mov-1").getByRole("checkbox").check();
   const bulk=p.locator(".s-mes-select,.bulk-bar").getByRole("button",{name:"Quitar",exact:true});await bulk.focus();p.once("dialog",d=>d.accept());await bulk.press("Enter");
   await p.locator("#mov-1").waitFor({state:"detached"});await focusLabel("Buscar movimientos");assert.deepEqual(await ordinary(),[]);
   assert.deepEqual(await legs(),[[4,0.01,"out"],[5,0.01,"in"]]);
   await p.getByRole("button",{name:"Deshacer",exact:true}).click();await p.locator("#mov-1").waitFor();
   await remove("mov-4");await p.locator("#mov-5").waitFor({state:"detached"});await focusLabel("Buscar movimientos");assert.deepEqual(await legs(),[]);
   await p.getByRole("button",{name:"Deshacer",exact:true}).click();await p.locator("#mov-4").waitFor();assert.deepEqual(await legs(),[[4,0.01,"out"],[5,0.01,"in"]]);
   await p.goto(root+(simple?"#/plan/presupuesto/completo":"#/presupuesto"));
   await remove("budget-line-2",false);assert.equal((await stored()).budgetLines.length,3);
   await remove("budget-line-2");await focusInside("budget-line-3");
   assert.deepEqual((await stored()).budgetLines.map(x=>[x.id,x.monthlyAmount]),[[1,1.02],[3,3.02]]);
   await remove("budget-line-3");await focusInside("budget-line-1");await remove("budget-line-1");await focusLabel("Nueva línea de variable");
   await p.getByRole("button",{name:"Deshacer",exact:true}).click();await p.locator("#budget-line-1").waitFor();
   assert.deepEqual((await stored()).budgetLines.map(x=>[x.id,x.monthlyAmount]),[[1,1.02]]);
   assert.deepEqual(await ordinary(),[[1,1.01]]);assert.deepEqual(await legs(),[[4,0.01,"out"],[5,0.01,"in"]]);
   assert.deepEqual(errors,[]);console.log("PASS quitar y foco Mes/Presupuesto",width,daily,simple?"simple":"clásico");await cx.close();
  }
 }
}finally{await b.close();}
