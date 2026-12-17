/** Browser QA for the shared page layouts. Only synthetic data, independent contexts. */
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { PANEL_LAYOUT_PREFIX } from "../src/panelLayout.js";
const base = "http://127.0.0.1:4173/panel-financiero/#";
const raw = initialData();
const first = raw.months[0];
const date = `${first.year}-${String(first.month).padStart(2,"0")}-01`;
raw.debts.push({name:"Deuda QA",currentBalance:1500,originalBalance:2000,apr:.16,minPayment:80,dueDay:16,sortOrder:1});
raw.transactions.push({monthLabel:first.label,week:1,section:"ingreso",name:"Salario QA",date,amount:540,sortOrder:1});
raw.budget.push({group:"ingreso",name:"Salario QA",monthlyAmount:2000,sortOrder:1});
const model=seedToModel(raw);
model.accounts.push({id:101,name:"Banco QA",kind:"banco",openingBalance:900,sortOrder:1});
const dataKey="panel-financiero-model-v1";
const routes=[
  ["/panorama","panorama"],["/detalle","movimientos"],["/mes","mes"],["/mes/1/semana/1","semana"],[`/mes/1/dia/${date}`,"dia"],
  ["/presupuesto","presupuesto"],["/proximos","proximos"],["/anual","anual"],["/cheque","cheque"],["/cuentas","cuentas"],
  ["/deudas","pasivos"],["/balance","balance"],["/equity","capital"],["/prop-firms","fondeo"],["/etapas","etapas"],["/simulador","simulador"]
];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
await mkdir("qa-screenshots",{recursive:true});
async function open(width,height,legacy=false){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce"});
  const page=await context.newPage();
  page.setDefaultTimeout(12000);
  const errors=[];
  page.on("pageerror", error=>errors.push(String(error)));
  await page.addInitScript(({dataKey,model,legacy})=>{
    if(!localStorage.getItem(dataKey))localStorage.setItem(dataKey,JSON.stringify(model));
    if(legacy&&!localStorage.getItem("panel-financiero-dashboard-layout-v1"))localStorage.setItem("panel-financiero-dashboard-layout-v1",JSON.stringify([{id:"signals",width:"third"},{id:"kpis",width:"half"},{id:"rooms",width:"half"},{id:"actions",width:"full"}]));
  },{dataKey,model,legacy});
  return {context,page,errors};
}
async function go(page,route,id){
  await page.goto(base+route);
  const root=page.locator(`[data-page-layout="${id}"]`);
  await root.locator(".pw-panel").first().waitFor();
  return root;
}
const order=root=>root.locator(".pw-panel").evaluateAll(nodes=>nodes.map(node=>node.dataset.panel));
async function assertGeometry(page,root,tag,mobile=false) {
  const state=await root.evaluate(el=>{
    const grid=el.querySelector(".pw-grid"),r=grid.getBoundingClientRect();
    const boxes=[...grid.querySelectorAll(":scope>.pw-panel")].map(node=>{
      const p=node.getBoundingClientRect();
      return {id:node.dataset.panel,l:p.left,r:p.right,t:p.top,b:p.bottom,w:p.width,scroll:node.scrollWidth,client:node.clientWidth};
    });
    return {viewport:innerWidth,document:document.documentElement.scrollWidth,l:r.left,r:r.right,w:r.width,boxes};
  });
  assert.ok(state.document<=state.viewport+2,`${tag}: document overflow ${state.document}/${state.viewport}`);
  for(const p of state.boxes){
    assert.ok(p.w>0&&p.l>=state.l-2&&p.r<=state.r+2,`${tag} ${p.id} out of grid: ${JSON.stringify(p)}`);
    if(mobile)assert.ok(Math.abs(p.w-state.w)<3,`${tag} ${p.id} not stacked`);
    // Ignore outlines, but reject clipped/overflowing panel content; table scrolling stays within wrappers.
    assert.ok(p.scroll<=p.client+3,`${tag} ${p.id} content overflow: ${p.scroll}/${p.client}`);
    for(const q of state.boxes)if(q!==p)assert.ok(Math.min(p.r,q.r)-Math.max(p.l,q.l)<=1||Math.min(p.b,q.b)-Math.max(p.t,q.t)<=1,`${tag}: overlapping ${p.id}, ${q.id}`);
  }
}
try{
  const desktop=await open(1440,900,true);
  const p=desktop.page;
  let root=await go(p,"/panorama","panorama");
  const original=await p.evaluate(k=>localStorage.getItem(k),dataKey);
  assert.deepEqual(await order(root),["signals","kpis","rooms","actions"]);
  assert.equal(await root.locator('[data-panel="signals"]').getAttribute("data-span"),"4");
  await root.getByRole("button",{name:"Personalizar layout"}).click();
  await root.getByRole("button",{name:"Restaurar layout"}).click();
  assert.deepEqual(await order(root),["kpis","rooms","actions","signals"]);
  const rooms=root.locator('[data-panel="rooms"]');
  await rooms.getByLabel("Ancho de Estado general",{exact:true}).selectOption("5");
  await rooms.getByLabel("Columna inicial de Estado general").selectOption("8");
  await rooms.getByLabel("Alto mínimo de Estado general").selectOption("400");
  assert.equal(await rooms.getAttribute("data-start"),"8");
  assert.equal(await rooms.evaluate(node=>getComputedStyle(node).gridColumnStart),"8");
  assert.ok((await rooms.boundingBox()).height>=399);
  await assertGeometry(p,root,"Panorama explicit placement");
  const handle=rooms.getByRole("button",{name:"Redimensionar Estado general"});
  await handle.scrollIntoViewIfNeeded();
  const h=await handle.boundingBox();
  await p.mouse.move(h.x+h.width/2,h.y+h.height/2);
  await p.mouse.down();
  await p.mouse.move(h.x+h.width/2-95,h.y+h.height/2+45,{steps:5});
  await p.mouse.up();
  assert.equal(await rooms.getAttribute("data-span"),"4");
  assert.ok(Number(await rooms.getAttribute("data-min-height"))>=400);
  await handle.focus();
  await handle.press("ArrowRight");
  assert.equal(await rooms.getAttribute("data-span"),"5");
  await root.getByRole("button",{name:"Listo",exact:true}).click();
  await p.reload();
  await root.locator('[data-panel="rooms"]').waitFor();
  assert.equal(await rooms.getAttribute("data-start"),"8");
  assert.equal(await rooms.getAttribute("data-span"),"5");
  await assertGeometry(p,root,"Panorama persisted");
  await p.evaluate(()=>window.scrollTo(0,0));
  await p.screenshot({path:"qa-screenshots/11-panel-panorama-custom.png",fullPage:true});

  // Every supported route: enter edit, reorder, resize to the schema minimum and validate the real DOM.
  for(const [route,id] of routes){
    root=await go(p,route,id);
    const before=await order(root);
    assert.ok(before.length>=2,`${id}: expected at least two panels`);
    await assertGeometry(p,root,id+" default");
    await root.getByRole("button",{name:"Personalizar layout"}).click();
    const second=root.locator(".pw-panel").nth(1);
    await second.locator(".pw-control-top button").first().click();
    assert.equal((await order(root))[0],before[1]);
    const firstPanel=root.locator(".pw-panel").first();
    const width=firstPanel.locator(".pw-control-fields select").nth(0);
    const min=await width.locator("option").first().getAttribute("value");
    await width.selectOption(min);
    const start=firstPanel.locator(".pw-control-fields select").nth(1);
    await start.selectOption(await start.locator("option").last().getAttribute("value"));
    await assertGeometry(p,root,id+" customized");
    if(id==="presupuesto"){
      const draft=root.getByLabel("Nueva línea de ingreso");
      await draft.fill("Borrador QA");
      const ingreso=root.locator('[data-panel="ingreso"]');
      const after=ingreso.locator(".pw-control-top button").last();
      if(await after.isEnabled())await after.click();else await ingreso.locator(".pw-control-top button").first().click();
      assert.equal(await draft.inputValue(),"Borrador QA","Layout must not discard unsaved editor state");
    }
    if(["pasivos","balance","presupuesto","cheque"].includes(id)){
      await p.evaluate(()=>window.scrollTo(0,0));
      await p.screenshot({path:`qa-screenshots/12-panel-${id}-desktop.png`,fullPage:true});
    }
    await root.getByRole("button",{name:"Listo",exact:true}).click();
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),dataKey),original,`${id}: customization mutated finance model`);
    console.log("PASS desktop panel route",id);
  }
  assert.deepEqual(desktop.errors,[]);
  await desktop.context.close();

  const mobile=await open(390,844);
  const m=mobile.page;
  for(const [route,id] of routes){
    root=await go(m,route,id);
    const before=await order(root);
    await assertGeometry(m,root,id+" mobile",true);
    await root.getByRole("button",{name:"Personalizar layout"}).click();
    await root.locator(".pw-panel").nth(1).locator(".pw-control-top button").first().click();
    assert.equal((await order(root))[0],before[1]);
    await assertGeometry(m,root,id+" mobile edit",true);
    if(["etapas","presupuesto","mes"].includes(id)){
      await m.evaluate(()=>window.scrollTo(0,0));
      await m.screenshot({path:`qa-screenshots/13-panel-${id}-mobile.png`,fullPage:true});
    }
    await root.getByRole("button",{name:"Listo",exact:true}).click();
    console.log("PASS mobile panel route",id);
  }
  assert.deepEqual(mobile.errors,[]);
  await mobile.context.close();
  console.log("PASS 16 page workspaces: placement, resizing, legacy migration, persistent isolated prefs, draft state, no collisions, desktop/mobile geometry");
}finally{await browser.close()}
