import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const raw=initialData();raw.settings.householdName="QA solo sintético";raw.debts.push({name:"Acreedor prueba",currentBalance:900,originalBalance:1000,apr:.15,minPayment:50,dueDay:15,sortOrder:1});
const model=seedToModel(raw),key="panel-financiero-model-v1",prefix="panel-financiero-patrimonial-prefs-v1:";
const root=process.env.VIEWS_TEST_URL||"http://127.0.0.1:4173/panel-financiero/";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
const cx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
const p=await cx.newPage();p.setDefaultTimeout(10000);const base=root+"#",errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));},{model,key});
const snapshot=()=>p.evaluate(()=>Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith("panel-financiero-panel-layout")||k.startsWith("panel-financiero-table")||k==="panel-financiero-ui-prefs-v1").map(k=>[k,localStorage.getItem(k)])));
const go=async path=>{await p.goto(base+path);await p.locator("h1").first().waitFor()};
const picker=p.getByRole("group",{name:"Diseño del Panel completo"});
const layout=()=>p.locator(".pw-panel").evaluateAll(nodes=>nodes.map(x=>x.dataset.panel));
const getModel=()=>p.evaluate(k=>localStorage.getItem(k),key);
await go("/panorama");const originalModel=await getModel();
await p.getByRole("button",{name:"Personalizar layout"}).click();await p.getByRole("button",{name:"Mover Indicadores después"}).click();await p.getByRole("button",{name:"Listo",exact:true}).click();
const originalOrder=await layout(),before=await snapshot();
await go("/ajustes");await picker.getByRole("button",{name:"Patrimonial",exact:true}).click();
await p.getByLabel("Ancho del área de trabajo").selectOption("focused");
await go("/panorama");assert.notDeepEqual(await layout(),originalOrder,"Patrimonial starts from independent defaults");
await p.getByRole("button",{name:"Personalizar layout"}).click();await p.getByRole("button",{name:"Restaurar layout",exact:true}).click();await p.getByRole("button",{name:"Listo",exact:true}).click();
await go("/deudas");const t=p.locator('[data-table-id="creditors"]');
const pin=await t.locator('td[data-col="actions"]').first().evaluate(e=>{const sc=e.closest(".tw-scroll"),r=e.getBoundingClientRect(),s=sc.getBoundingClientRect();return {position:getComputedStyle(e).position,right:r.right,edge:s.right};});
assert.equal(pin.position,"sticky");assert.ok(pin.right<=pin.edge+2,"Patrimonial actions are visible without horizontal scroll");
await t.getByRole("button",{name:/Columnas/}).click();await t.getByLabel("Mostrar Día").uncheck();
assert.equal(await t.locator('th[data-col="day"]').count(),0);
assert.deepEqual(await snapshot(),before,"Patrimonial writes only scoped storage");
await go("/ajustes");
const summary=p.locator("details").filter({hasText:"Vistas guardadas"}).locator("summary").first();
await summary.click();await p.getByLabel("Nombre de la vista").fill("Patrimonial QA");await p.getByRole("button",{name:"Guardar vista actual",exact:true}).click();
await p.getByLabel("Ancho del área de trabajo").selectOption("fluid");
await p.getByRole("button",{name:"Aplicar · Patrimonial QA",exact:true}).click();await p.getByLabel("Ancho del área de trabajo").waitFor();assert.equal(await p.getByLabel("Ancho del área de trabajo").inputValue(),"focused");
assert.deepEqual(await snapshot(),before,"applying a saved Patrimonial view leaves Actual untouched");
await picker.getByRole("button",{name:"Actual",exact:true}).click();assert.equal(await p.getByLabel("Ancho del área de trabajo").inputValue(),"fluid");
await go("/deudas");assert.equal(await p.locator('th[data-col="day"]').count(),1);
assert.equal(await p.locator(".pat-credit-grid").count(),0,"no structural wrapper in Actual");
await go("/panorama");assert.deepEqual(await layout(),originalOrder);
await go("/herramientas/ajustes");assert.equal(await p.getByRole("group",{name:"Diseño del modo diario"}).count(),1);assert.equal(await picker.count(),1);
await picker.getByRole("button",{name:"Patrimonial",exact:true}).click();assert.equal(await p.locator(".wrap.patrimonial,.ph-workflow,.pat-related-views").count(),0,"embedded daily page stays Actual");
await go("/plan/pasivos");assert.equal(await p.locator(".pat-credit-grid,.pat-credit-inspector,.ph-workflow").count(),0);
await go("/ajustes");assert.equal(await p.getByLabel("Ancho del área de trabajo").inputValue(),"focused");
await go("/deudas");assert.equal(await p.locator('th[data-col="day"]').count(),0);
assert.equal(await getModel(),originalModel,"all presentation operations preserve finance model byte for byte");
assert.deepEqual(errors,[]);
// Same operation on touch devices with an actual mid-apply quota failure.
for(const [width,scope] of [[320,"actual"],[390,"patrimonial"],[430,"patrimonial"]]){
 const c=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const page=await c.newPage(),issues=[];page.on("pageerror",e=>issues.push(e.message));page.on("dialog",d=>d.accept());
  const scopePrefix=scope==="patrimonial"?prefix:"",ui=scopePrefix+"panel-financiero-ui-prefs-v1",panel=scopePrefix+"panel-financiero-panel-layout-v2:qa-view",journal="panel-financiero-view-recovery-v1:"+scope;
  await page.addInitScript(({key,model,scope,panel,prefix})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:scope}));localStorage.setItem(panel,"[]");localStorage.setItem((scope==="actual"?prefix:"")+"panel-financiero-panel-layout-v2:other-qa","[]");}},{key,model,scope,panel,prefix});
  await page.goto(root+"#/ajustes");
  const details=page.locator("details").filter({hasText:"Vistas guardadas"}).first();await details.locator("summary").tap();
  const widthField=page.getByLabel("Ancho del área de trabajo");await widthField.selectOption("focused");
  await details.getByLabel("Nombre de la vista").fill("Vista QA segura");await details.getByRole("button",{name:"Guardar vista actual"}).tap();
  const apply=details.getByRole("button",{name:"Aplicar · Vista QA segura",exact:true});await apply.waitFor();
  await widthField.selectOption("fluid");await page.evaluate(panel=>localStorage.setItem(panel,'[{"id":"old","span":12}]'),panel);
  const before=await page.evaluate(({key,ui,panel,prefix,scope})=>({model:localStorage.getItem(key),ui:localStorage.getItem(ui),panel:localStorage.getItem(panel),other:localStorage.getItem((scope==="actual"?prefix:"")+"panel-financiero-panel-layout-v2:other-qa")}),{key,ui,panel,prefix,scope});
  await page.evaluate(({ui,panel})=>{const original=Storage.prototype.setItem;let writes=0;window.restoreQaStorage=()=>{Storage.prototype.setItem=original;};Storage.prototype.setItem=function(k,v){if((k===ui||k===panel)&&++writes>=2)throw Error("QA mid-apply quota");return original.call(this,k,v);};},{ui,panel});
  await apply.tap();await details.getByRole("alert").waitFor();assert.match(await details.getByRole("alert").innerText(),/Conservamos una copia/);assert.ok(await apply.isDisabled());
  const recovery=details.getByRole("button",{name:"Recuperar presentación anterior"});await recovery.waitFor();
  const copy=await page.evaluate(journal=>JSON.parse(localStorage.getItem(journal)),journal);assert.equal(copy["panel-financiero-ui-prefs-v1"],before.ui);assert.equal(copy["panel-financiero-panel-layout-v2:qa-view"],before.panel);
  await page.evaluate(()=>window.restoreQaStorage());await Promise.all([page.waitForEvent("load"),recovery.tap()]);
  await widthField.waitFor();assert.equal(await widthField.inputValue(),"fluid");
  assert.deepEqual(await page.evaluate(({key,ui,panel,prefix,scope})=>({model:localStorage.getItem(key),ui:localStorage.getItem(ui),panel:localStorage.getItem(panel),other:localStorage.getItem((scope==="actual"?prefix:"")+"panel-financiero-panel-layout-v2:other-qa")}),{key,ui,panel,prefix,scope}),before);
  assert.equal(await page.evaluate(journal=>localStorage.getItem(journal),journal),null);
  await details.locator("summary").tap();await apply.waitFor();await Promise.all([page.waitForEvent("load"),apply.tap()]);await widthField.waitFor();assert.equal(await widthField.inputValue(),"focused");
  // Keep a partially applied presentation: the mounted UI must reload to
  // reflect the already persisted preference, without changing financial data.
  await details.locator("summary").tap();
  await widthField.selectOption("fluid");
  await page.evaluate(panel=>localStorage.setItem(panel,'[{"id":"old","span":12}]'),panel);
  await page.evaluate(({ui,panel})=>{const original=Storage.prototype.setItem;let changed=false;Storage.prototype.setItem=function(k,v){if(k===ui){if(changed)throw Error("QA rollback blocked");changed=true;return original.call(this,k,v);}if(k===panel)throw Error("QA panel blocked");return original.call(this,k,v);};},{ui,panel});
  await apply.tap();
  await details.getByRole("button",{name:"Conservar presentación actual"}).waitFor();
  assert.equal(await widthField.inputValue(),"fluid","mounted UI still reflects the previous preference");
  assert.equal(await page.evaluate(ui=>JSON.parse(localStorage.getItem(ui)).workspaceWidth,ui),"focused");
  await Promise.all([page.waitForEvent("load"),details.getByRole("button",{name:"Conservar presentación actual"}).tap()]);
  await widthField.waitFor();assert.equal(await widthField.inputValue(),"focused","keeping partial result synchronizes mounted presentation");
  assert.equal(await page.evaluate(journal=>localStorage.getItem(journal),journal),null);
  await details.locator("summary").tap();await details.getByLabel("Nombre de la vista").fill("Silenciosa QA");
  await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.startsWith("pf-views-v1-"))return;return original.call(this,k,v);};});
  await details.getByRole("button",{name:"Guardar vista actual"}).tap();await details.getByRole("alert").waitFor();assert.match(await details.getByRole("alert").innerText(),/No se pudo guardar/);assert.equal(await details.getByRole("button",{name:"Aplicar · Silenciosa QA"}).count(),0);
  assert.deepEqual(issues,[]);assert.equal(await page.evaluate(key=>localStorage.getItem(key),key),before.model);
  console.log("PASS saved-presentation recovery on write failure and verified save",width,scope);
 }finally{await c.close();}
}
console.log("PASS presentation browser: independent UI/panels/tables/views, saved view restore, Actual exact, embedded daily scope, persisted Patrimonial, unchanged model");
}finally{await browser.close();}
