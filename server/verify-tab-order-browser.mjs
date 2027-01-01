import "./browserFailureAnnotation.mjs";
import {waitForPageState} from "./browserWait.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { FLOWS } from "../src/simple/routes.js";
const base=process.env.TAB_ORDER_TEST_URL || "http://127.0.0.1:4173/panel-financiero/";
const key="panel-financiero-model-v1", today=new Date("2026-12-15T12:00:00-05:00");
const model=seedToModel(initialData(today));
model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:400.01,sortOrder:1}];
model.settings.paycheck={net:600,hourlyNet:0,essentials:40,weekly:120,floor:30};
model.settings.emergencyFund=200.01;
model.household.name="Perfil QA Alfa";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const take=process.env.TAB_ORDER_SCREENSHOT_DIR;
if(take)await mkdir(take,{recursive:true});

async function open(width,daily="v3",motion="reduce") {
  const mobile=width<600;
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,reducedMotion:motion,serviceWorkers:"block",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
  const p=await cx.newPage(); await p.clock.setFixedTime(today);p.setDefaultTimeout(12000);
  const errors=[];p.on("pageerror",e=>errors.push(String(e)));
  await p.addInitScript(({model,key,daily})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));
    if(!localStorage.getItem("panel-financiero-layout-prefs-v1"))localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));
  },{model,key,daily});
  return {cx,p,errors};
}
const getOrder=(p,nav=".s-subtabs")=>p.locator(`${nav} > a`).evaluateAll(nodes=>nodes.map(node=>node.getAttribute("href")));
const route=(p)=>p.evaluate(()=>location.hash);
const active=(p,nav=".s-subtabs")=>p.locator(`${nav} > a[aria-current=page]`).getAttribute("href");
const editor=(p)=>p.locator(".pf-flow-order .pf-tab-order-trigger");
const panel=(p)=>p.locator(".pf-tab-order-panel");
const list=(p)=>panel(p).locator("li");
const modelRaw=(p)=>p.evaluate(k=>localStorage.getItem(k),key);
async function go(p,path,nav=".s-subtabs") {
  await p.goto(base+"#"+path);await p.locator(nav+" a").first().waitFor();
  await editor(p).waitFor();await waitForPageState(p,()=>!document.querySelector(".pf-tab-order-trigger")?.disabled,undefined,12000);
}
async function ensureVisible(p,nav=".s-subtabs"){
  assert.ok(await p.locator(nav).evaluate(n=>{const a=n.querySelector('[aria-current="page"]');if(!a)return false;const r=a.getBoundingClientRect(),b=n.getBoundingClientRect();return r.left>=b.left-1&&r.right<=b.right+1;}),"active tab must be visible");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"no horizontal page overflow");
}
async function dragMouse(p,from,to){
  const handle=list(p).nth(from).locator(".pf-tab-order-handle");
  await handle.scrollIntoViewIfNeeded();await list(p).nth(to).scrollIntoViewIfNeeded();
  const a=await handle.boundingBox(),b=await list(p).nth(to).boundingBox();
  assert.ok(a&&b);
  const x=a.x+a.width/2,y=a.y+a.height/2;
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,b.y+b.height/2,{steps:8});await p.mouse.up();
}
async function dragTouch(p,cx,from,to){
  const handle=list(p).nth(from).locator(".pf-tab-order-handle");
  await handle.scrollIntoViewIfNeeded();await list(p).nth(to).scrollIntoViewIfNeeded();
  const a=await handle.boundingBox(),b=await list(p).nth(to).boundingBox();
  const cdp=await cx.newCDPSession(p),x=a.x+a.width/2,y=a.y+a.height/2,end=b.y+b.height/2;
  await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});
  for(let i=1;i<=5;i++)await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x,y:y+(end-y)*i/5,id:1}]});
  await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await cdp.detach();
}
try {
 for(const [width,daily,motion] of [[320,"actual","reduce"],[390,"v3","no-preference"],[430,"v3","reduce"],[1440,"actual","no-preference"]]){
  const {cx,p,errors}=await open(width,daily,motion);
  try {
   await go(p,"/plan/mes");
   const before=await getOrder(p),selected=await active(p),raw=await modelRaw(p);
   await editor(p).click();await panel(p).waitFor();
   const firstId=await list(p).first().getAttribute("data-order-tab");
   const firstLabel=(await list(p).first().locator(".pf-tab-order-name").innerText()).replace(/\nActual$/,"");
   for(let i=0;i<before.length-1;i++) {
    const btn=panel(p).getByRole("button",{name:"Bajar "+firstLabel,exact:true});
    const rect=await btn.boundingBox();assert.ok(rect?.width>=43.5&&rect?.height>=43.5);
    await btn.focus();await btn.press("Enter");
   }
   assert.equal(await list(p).last().getAttribute("data-order-tab"),firstId,"first tab can move to last");
   assert.equal(await route(p),selected);assert.deepEqual(await getOrder(p),before,"draft cannot change navigation before Listo");
   await panel(p).getByRole("button",{name:"Listo",exact:true}).click();
   const expected=[...before.slice(1),before[0]];
   assert.deepEqual(await getOrder(p),expected);
   assert.equal(await active(p),selected);
   await ensureVisible(p);
   await p.reload();await editor(p).waitFor();await waitForPageState(p,()=>!document.querySelector(".pf-tab-order-trigger")?.disabled,undefined,12000);
   assert.deepEqual(await getOrder(p),expected,"persist after reload");
   // Cancellation and reset are staged independently of navigation.
   await editor(p).click();await panel(p).getByRole("button",{name:"Restablecer orden"}).click();await panel(p).getByRole("button",{name:"Cancelar"}).click();
   assert.deepEqual(await getOrder(p),expected);
   await editor(p).click();
   const dragBefore=await list(p).evaluateAll(nodes=>nodes.map(n=>n.dataset.orderTab));
   if(width===390)await dragTouch(p,cx,0,1);else await dragMouse(p,0,1);
   const dragAfter=await list(p).evaluateAll(nodes=>nodes.map(n=>n.dataset.orderTab));
   assert.deepEqual(dragAfter,[dragBefore[1],dragBefore[0],...dragBefore.slice(2)],"pointer handle drag moves order "+width);
   await panel(p).getByRole("button",{name:"Listo",exact:true}).click();
   assert.equal(await active(p),selected);assert.equal(await modelRaw(p),raw,"no financial model writes");
   if(take){await p.screenshot({path:`${take}/after-ordered-${width}.png`});await editor(p).click();await panel(p).scrollIntoViewIfNeeded();await p.screenshot({path:`${take}/after-editor-${width}.png`});await panel(p).getByRole("button",{name:"Cancelar"}).click();}
   // Other flow retains its independent default, with an editable first position.
   for(const flow of FLOWS.filter(flow=>flow.id!=="plan")){
    await go(p,flow.tabs[0].path);
    const order=await getOrder(p);
    assert.equal(new Set(order).size,flow.tabs.length);
    await editor(p).click();await panel(p).waitFor();
    assert.equal(await list(p).count(),flow.tabs.length);
    await panel(p).getByRole("button",{name:"Cancelar"}).click();
   }
   // Selected route follows history, not custom visual index.
   await go(p,"/plan/mes");const target=await p.locator(".s-subtabs a:not([aria-current])").first().getAttribute("href");
   await p.locator(`.s-subtabs a[href="${target}"]`).click();await waitForPageState(p,h=>location.hash===h,target,12000);await p.goBack();await waitForPageState(p,h=>location.hash===h,selected,12000);
   await ensureVisible(p);
   if(width===430){await p.evaluate(()=>document.documentElement.style.fontSize="200%");await p.setViewportSize({width:390,height:844});await ensureVisible(p);if(take)await p.screenshot({path:`${take}/after-200-percent.png`});}
   assert.deepEqual(errors,[]);
   console.log("PASS tab order/drag/history/reload/no writes",width,daily,motion);
  }finally{await cx.close();}
 }
 // Full Patrimonial equivalent uses own section scope and preserves active route.
 for(const width of [390,1440]){
  const {cx,p,errors}=await open(width);
  try{
   await go(p,"/cheque",".im-context");
   const before=await getOrder(p,".im-context"),selected=await active(p,".im-context");
   await editor(p).click();await panel(p).locator("li").first().getByRole("button",{name:/Bajar/}).click();
   await panel(p).getByRole("button",{name:"Listo",exact:true}).click();
   const after=await getOrder(p,".im-context");assert.deepEqual(after,[before[1],before[0],...before.slice(2)]);
   assert.equal(await active(p,".im-context"),selected);await ensureVisible(p,".im-context");
   await p.reload();await editor(p).waitFor();await waitForPageState(p,()=>!document.querySelector(".pf-tab-order-trigger")?.disabled,undefined,12000);
   assert.deepEqual(await getOrder(p,".im-context"),after);
   if(take)await p.screenshot({path:`${take}/after-full-tabs-${width}.png`});
   assert.deepEqual(errors,[]);console.log("PASS full Patrimonial tab order/reload",width);
  }finally{await cx.close();}
 }
 // Real touch swipe across overflowed tab strip must scroll, not navigate.
 {
  const {cx,p,errors}=await open(390);
  try{
   await go(p,"/plan/mes");
   const nav=p.locator(".s-subtabs"),original=await route(p);
   await nav.evaluate(n=>n.scrollLeft=0);
   const box=await nav.boundingBox(),cdp=await cx.newCDPSession(p),y=box.y+box.height/2;
   const x=box.x+box.width-30;
   await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});
   for(let i=1;i<=6;i++) await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x-i*32,y,id:1}]});
   await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
   await cdp.detach();
   assert.equal(await route(p),original,"horizontal swipe is not selection");
   assert.ok(await nav.evaluate(n=>n.scrollLeft>10),"touch scrolls strip");
   assert.deepEqual(errors,[]);
   console.log("PASS real touch scroll without changing tabs");
  }finally{await cx.close();}
 }
 // Simultaneous edits and per-profile isolation on the same browser.
 {
  const {cx,p,errors}=await open(390);
  try {
   await go(p,"/plan/mes");const defaultOrder=await getOrder(p);
   await editor(p).click();await panel(p).locator("li").first().getByRole("button",{name:/Bajar/}).click();
   await panel(p).getByRole("button",{name:"Listo",exact:true}).click();
   const changed=await getOrder(p);assert.notDeepEqual(changed,defaultOrder);
   const prefKey=await p.evaluate(()=>Object.keys(localStorage).find(k=>k.startsWith("panel-financiero-tab-order-v1:")));
   await editor(p).click();
   await p.evaluate(k=>{const newValue=JSON.stringify(["mes"]);localStorage.setItem(k,newValue);window.dispatchEvent(new StorageEvent("storage",{key:k,newValue}));},prefKey);
   await panel(p).getByRole("button",{name:"Listo",exact:true}).click();
   assert.match(await panel(p).getByRole("alert").innerText(),/otra ventana/);
   await panel(p).getByRole("button",{name:"Cancelar"}).click();
   const newModel=structuredClone(model);newModel.household.name="Perfil QA Beta";
   await p.evaluate(({k,m})=>localStorage.setItem(k,JSON.stringify(m)),{k:key,m:newModel});await p.reload();await editor(p).waitFor();
   await waitForPageState(p,()=>!document.querySelector(".pf-tab-order-trigger")?.disabled,undefined,12000);
   assert.deepEqual(await getOrder(p),defaultOrder,"a different profile must never inherit reordered tabs");
   await p.evaluate(({k,m})=>localStorage.setItem(k,JSON.stringify(m)),{k:key,m:model});await p.reload();await editor(p).waitFor();await waitForPageState(p,()=>!document.querySelector(".pf-tab-order-trigger")?.disabled,undefined,12000);
   assert.equal((await getOrder(p))[0],"#/plan/mes","original profile gets its own last saved order");
   assert.deepEqual(errors,[]);console.log("PASS simultaneous preference change + profile isolation");
  }finally{await cx.close();}
 }
 // Explicit inline details and native controls: one action per tap/click.
 for(const width of [390,1440]){
  const {cx,p,errors}=await open(width);
  try {
   await go(p,"/hoy");const raw=await modelRaw(p);
   const card=p.locator(".s-v3-paycheck.pf-pressable-card");await card.waitFor();
   const toggle=card.getByRole("button",{name:/Ver detalle de margen hasta el cobro/});
   await toggle.waitFor();assert.equal(await toggle.getAttribute("aria-expanded"),"false");
   const title=card.locator("h2");
   if(width===390)await title.tap();else await title.click();
   assert.equal(await card.getByRole("button",{name:/Ocultar detalle/}).getAttribute("aria-expanded"),"true");
   assert.match(await card.locator(".pf-card-detail").innerText(),/Banco y efectivo hoy/);
   const eye=card.getByRole("button",{name:"Ocultar saldo del cheque"});await eye.click();
   assert.equal(await card.getByRole("button",{name:/Ocultar detalle/}).getAttribute("aria-expanded"),"true","internal eye must not toggle card");
   assert.doesNotMatch(await card.locator(".pf-card-detail").innerText(),/\$\d/,"detail obeys privacy");
   const close=card.getByRole("button",{name:/Ocultar detalle/});await close.focus();await close.press("Space");
   assert.equal(await toggle.getAttribute("aria-expanded"),"false");
   await go(p,"/patrimonio");const patrimonio=p.locator(".s-patrimonio-head .s-stat.is-neto");await patrimonio.waitFor();
   const openDetail=patrimonio.getByRole("button",{name:/Ver detalle de Patrimonio neto/});await openDetail.click();
   assert.match(await patrimonio.locator(".pf-inline-trace").innerText(),/Cuentas sin tarjeta|Sin datos suficientes/);
   const trace=patrimonio.locator(".cifra-traza");if(await trace.count()){await trace.click();await p.getByRole("dialog").waitFor();assert.equal(await patrimonio.getByRole("button",{name:/Ocultar detalle/}).getAttribute("aria-expanded"),"true");await p.getByRole("button",{name:"Cerrar de dónde sale"}).click();}
   assert.equal(await modelRaw(p),raw);
   if(take){await patrimonio.scrollIntoViewIfNeeded();await p.screenshot({path:`${take}/after-card-${width}.png`});}
   assert.deepEqual(errors,[]);console.log("PASS expandable cards, privacy, independent controls",width);
  }finally{await cx.close();}
 }
 // A catalog card with no debt data exposes an explanation and its original link;
 // blank paycheck card opens only the explicit Cheque route.
 {
  const {cx,p,errors}=await open(390);
  try{
   await go(p,"/hoy");
   const emptyModel=structuredClone(model);emptyModel.settings.paycheck=null;emptyModel.accounts=[];
   await p.evaluate(({k,m})=>{localStorage.setItem(k,JSON.stringify(m));localStorage.setItem("panel-financiero-hoy-widgets-v1",JSON.stringify({hidden:[],added:["deuda"],order:[]}));},{k:key,m:emptyModel});await p.reload();
   const catalog=p.locator(".s-widget-catalogo.s-widget-deuda");await catalog.waitFor();
   const control=catalog.getByRole("button",{name:/Ver detalle/});await control.click();assert.match(await catalog.locator(".pf-card-detail").innerText(),/Completa|fuente|deuda/i);
   assert.equal(await catalog.getByRole("link",{name:"Ver tus deudas →"}).first().count(),1);
   const setup=p.locator(".s-v3-paycheck-empty");await setup.waitFor();
   const raw=await modelRaw(p);await setup.getByRole("heading").tap();await waitForPageState(p,()=>location.hash==="#/plan/cheque",undefined,12000);
   assert.equal(await modelRaw(p),raw);assert.deepEqual(errors,[]);
   console.log("PASS empty-card explicit action + catalog disclosure");
  }finally{await cx.close();}
 }
 // Additional daily and full summary surfaces with exact, synthetic cents.
 for(const width of [320,1440]){
  const {cx,p,errors}=await open(width);
  try{
   await go(p,"/hoy");
   const f=structuredClone(model);
   f.budgetLines=[
    {id:91,group:"ingreso",name:"Cobro QA",monthlyAmount:600.03,sortOrder:1},
    {id:92,group:"variable",name:"Gasolina QA",monthlyAmount:100.03,sortOrder:2},
    {id:93,group:"fijo",name:"Pago QA",monthlyAmount:15.51,dueDay:17,sortOrder:3}
   ];
   const monthId=f.months.find(m=>m.year===2026&&m.month===12&&m.kind==="plan").id;
   f.txns=[{id:91,monthId,week:3,section:"variable",name:"Gasolina QA",date:"2026-12-15",amount:10.01,accountId:1,sortOrder:1}];
   f.plans=[
    {id:91,name:"Compra QA",section:"variable",amount:50.15,saved:20.01,dueDate:"2026-12-18",sortOrder:1},
    {id:92,name:"Idea QA",section:"variable",amount:12.31,saved:5.02,dueDate:null,sortOrder:2},
    {id:93,name:"Por cotizar QA",section:"variable",amount:null,saved:31.07,dueDate:"2026-12-19",sortOrder:3},
    {id:94,name:"Exceso QA",section:"variable",amount:10.01,saved:13.05,dueDate:"2026-12-20",sortOrder:4}
   ];
   await p.evaluate(({k,m})=>localStorage.setItem(k,JSON.stringify(m)),{k:key,m:f});await p.reload();
   await p.locator(".s-v3-paycheck").waitFor();
   const raw=await modelRaw(p);
   async function check(path,selector,detailsPattern){
    await p.goto(base+"#"+path);
    const card=p.locator(selector).first();await card.waitFor();
    const control=card.getByRole("button",{name:/Ver detalle/});await control.waitFor();
    const bounds=await control.boundingBox();assert.ok(bounds.height>=43.5);
    if(width<600)await card.locator(".ops-label,.s-eyebrow,span").first().tap();else await control.click();
    assert.equal(await card.getByRole("button",{name:/Ocultar detalle/}).getAttribute("aria-expanded"),"true");
    const detail=await card.locator(".pf-card-detail").innerText();
    assert.match(detail,detailsPattern,path);
    if(path==="/metas"){
      assert.match(await card.locator("strong").first().innerText(),/Al menos.*30\.02/,"solo cobertura confirmada");
      assert.equal(await card.locator("small").first().innerText(),"1 por confirmar","aviso compacto");
      assert.match(detail,/Sin fecha[\s\S]*Idea QA[\s\S]*5\.02/);
      assert.match(detail,/Monto objetivo por confirmar[\s\S]*Por cotizar QA[\s\S]*31\.07/);
      assert.match(detail,/Apartado de más[\s\S]*Exceso QA[\s\S]*3\.04/);
      assert.ok(await card.evaluate(node=>{const box=node.getBoundingClientRect();const detail=node.querySelector(".pf-card-detail").getBoundingClientRect();return box.left>=0&&box.right<=innerWidth+1&&detail.left>=box.left-1&&detail.right<=box.right+1;}),"Planificar: panel expandido dentro de la pantalla");
    }
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),path+" overflow");
    if(take){await card.scrollIntoViewIfNeeded();await p.screenshot({path:`${take}/after-summary-${path.replaceAll("/","-")}-${width}.png`});}
    await card.getByRole("button",{name:/Ocultar detalle/}).click();
    assert.equal(await card.getByRole("button",{name:/Ver detalle/}).getAttribute("aria-expanded"),"false");
   }
   await check("/plan/presupuesto",".s-stats-main .pf-pressable-card.is-main",/Gasolina QA[\s\S]*10\.01/);
   await check("/metas",".s-stats-main .pf-pressable-card:has-text('Ya apartado')",/Idea QA[\s\S]*5\.02/);
   await check("/plan/cheque",".s-cheque-hero.pf-pressable-card",/Reservado en la proyección/);
   await check("/balance",".balance-tower .ops-strip .pf-pressable-card",/Cuentas sin tarjeta/);
   await check("/presupuesto",".presupuesto-tower .ops-strip .pf-pressable-card",/Cobro QA[\s\S]*600\.03/);
   await check("/panorama",".resumen-tower .ops-strip .pf-pressable-card[data-pano-kpi=flow]",/Variables[\s\S]*10\.01/);
   // No writes beyond fixture initialization.
   assert.equal(await modelRaw(p),raw);assert.deepEqual(errors,[]);
   console.log("PASS six extra summary surfaces, exact cents, no writes",width);
  }finally{await cx.close();}
 }
}finally{await browser.close();}
