/** Browser QA for the shared page layouts. Only synthetic data, independent contexts. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { PANEL_LAYOUT_PREFIX } from "../src/panelLayout.js";
const base = process.env.BASE_URL ? process.env.BASE_URL.replace(/#?$/, "#") : "http://127.0.0.1:4173/panel-financiero/#";
// Layout geometry is independent of the live clock. The dedicated day
// rollover suite exercises the intentional page remount at midnight.
const fixedToday = new Date(2026, 11, 26, 12);
const raw = initialData(fixedToday);
const first = raw.months[0];
const date = `${first.year}-${String(first.month).padStart(2,"0")}-01`;
raw.debts.push({name:"Deuda QA",currentBalance:1500,originalBalance:2000,apr:.16,minPayment:80,dueDay:16,sortOrder:1});
raw.transactions.push({monthLabel:first.label,week:1,section:"ingreso",name:"Salario QA",date,amount:540,sortOrder:1});
raw.budget.push({group:"ingreso",name:"Salario QA",monthlyAmount:2000,sortOrder:1});
const model=seedToModel(raw);
model.accounts.push({id:101,name:"Banco QA",kind:"banco",openingBalance:900,sortOrder:1});
model.accounts.push({id:102,name:"Tarjeta QA",kind:"tarjeta",openingBalance:250,sortOrder:2});
model.txns.push({id:9001,monthId:model.months[0].id,week:1,section:"transferencia",name:"Transferencia QA",date,time:"09:30:00",amount:40,accountId:101,transferGroupId:9001,transferLeg:"out",sortOrder:2},
  {id:9002,monthId:model.months[0].id,week:1,section:"transferencia",name:"Transferencia QA",date,time:"09:30:00",amount:40,accountId:102,transferGroupId:9001,transferLeg:"in",sortOrder:3});
const dataKey="panel-financiero-model-v1";
const routes=[
  ["/panorama","panorama"],["/detalle","movimientos"],["/mes","mes"],["/mes/1/semana/1","semana"],[`/mes/1/dia/${date}`,"dia"],
  ["/presupuesto","presupuesto"],["/proximos","proximos"],["/mapa-financiero","mapa-financiero"],["/anual","anual"],["/cheque","cheque"],["/cuentas","cuentas"],
  ["/deudas","pasivos"],["/balance","balance"],["/equity","capital"],["/prop-firms","fondeo"],["/etapas","etapas"],["/simulador","simulador"]
];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
await mkdir("qa-screenshots",{recursive:true});
async function open(width,height,legacy=false){
  const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,reducedMotion:"reduce"});
  const page=await context.newPage();
  await page.clock.setFixedTime(fixedToday);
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
      // A subsequent route must not silently discard the preserved draft.
      // Explicitly dismiss the guard, confirm the URL and draft survive,
      // then clear our synthetic draft before continuing the route sweep.
      const guarded = p.waitForEvent("dialog", {timeout:5000}).then(async dialog => {
        const message = dialog.message();
        await dialog.dismiss();
        return message;
      });
      await p.evaluate(() => { location.hash = "#/proximos"; });
      assert.match(await guarded, /Hay cambios sin guardar/);
      await p.waitForURL(url => url.hash === "#/presupuesto", {timeout:12000});
      assert.equal(await draft.inputValue(),"Borrador QA");
      await draft.fill("");
      assert.equal(await draft.inputValue(),"");
    }
    if(["pasivos","balance","presupuesto","cheque"].includes(id)){
      await p.evaluate(()=>window.scrollTo(0,0));
      await p.screenshot({path:`qa-screenshots/12-panel-${id}-desktop.png`,fullPage:true});
    }
    await root.getByRole("button",{name:"Listo",exact:true}).click();
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),dataKey),original,`${id}: customization mutated finance model`);
    console.log("PASS desktop panel route",id);
  }
  root=await go(p,"/mapa-financiero","mapa-financiero");
  assert.equal(await root.locator(".fm-account-node").count(),2);
  assert.equal(await root.locator(".fm-flow-row").count(),1);
  await root.locator(".fm-account-node").filter({hasText:"Banco QA"}).click();
  assert.equal(await p.getByLabel("Filtrar por cuenta").inputValue(),"101");
  await root.getByRole("button",{name:"Matriz",exact:true}).click();
  assert.equal(await root.locator(".fm-matrix-linked").count(),1);
  await root.getByRole("button",{name:"Flujos",exact:true}).click();
  await p.getByRole("button",{name:"Semana",exact:true}).click();
  assert.equal(await root.locator(".fm-day").count(),7);
  await p.getByRole("button",{name:"Mes",exact:true}).click();
  assert.equal(await root.locator(".fm-day").count(),42);
  await root.locator(`.fm-day[data-date="${date}"]`).click();
  await root.getByRole("button",{name:"+ Previsto",exact:true}).click();
  const form=root.getByRole("form",{name:"Nuevo movimiento previsto"});
  await form.getByLabel("Concepto").fill("Futuro mapa QA");
  await form.getByLabel("Monto (USD)").fill("1.250");
  await form.getByRole("button",{name:"Guardar previsto"}).click();
  await form.getByRole("alert").filter({hasText:"sin punto de miles: 1250"}).waitFor();
  await form.getByLabel("Monto (USD)").fill("$1,250");
  await form.getByLabel("Hora prevista").fill("15:30");
  await form.getByLabel("Tipo",{exact:true}).selectOption("ingreso");
  assert.equal(await form.getByLabel("Cuenta prevista").inputValue(),"101");
  await form.getByRole("button",{name:"Guardar previsto"}).click();
  const event=root.locator(".fm-agenda-event").filter({hasText:"Futuro mapa QA"});
  await event.waitFor();
  assert.equal(await event.locator(".fm-event-time").innerText(),"3:30 PM");
  const saved=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),dataKey);
  assert.equal(saved.txns.length,model.txns.length,"plan must not post a ledger transaction");
  const plan=saved.plans.find(x=>x.name==="Futuro mapa QA");
  assert.equal(plan.accountId,101);
  assert.equal(plan.amount,1250,"«1,250» son mil doscientos cincuenta, no 1.25");
  await event.getByRole("button",{name:"Mover",exact:true}).click();
  const newDate=date.slice(0,8)+"02";
  await event.getByLabel("Nueva fecha de Futuro mapa QA").fill(newDate);
  await event.getByRole("button",{name:"Guardar fecha",exact:true}).click();
  await root.locator(`.fm-day[data-date="${newDate}"][aria-pressed="true"]`).waitFor();
  await p.reload();
  await root.locator(`.fm-day[data-date="${newDate}"]`).click();
  await root.locator(".fm-agenda-event").filter({hasText:"Futuro mapa QA"}).waitFor();
  await assertGeometry(p,root,"map interaction");
  await p.screenshot({path:"qa-screenshots/12-panel-mapa-financiero-interactive.png",fullPage:true});
  console.log("PASS financial map interaction: transfer, matrix, filters, week/month, planned capture with time, reschedule, persistence");
  // Create a synthetic same-day shortfall, inspect daily forecast, and verify
  // that changing scenario controls does not write to the finance model.
  await p.getByRole("button",{name:"Hoy",exact:true}).click();
  const todayDate=await root.locator(".fm-today").getAttribute("data-date");
  await root.getByRole("button",{name:"+ Previsto",exact:true}).click();
  const cashForm=root.getByRole("form",{name:"Nuevo movimiento previsto"});
  await cashForm.getByLabel("Concepto").fill("Déficit QA");
  await cashForm.getByLabel("Monto (USD)").fill("5000");
  await cashForm.getByLabel("Hora prevista").fill("06:00");
  await cashForm.getByLabel("Cuenta prevista").selectOption("101");
  await cashForm.getByRole("button",{name:"Guardar previsto"}).click();
  await root.locator(".fm-agenda-event").filter({hasText:"Déficit QA"}).waitFor();
  const liquidity=root.locator('[data-panel="liquidity"]');
  await liquidity.locator(".lt-risk-banner").filter({hasText:"Banco QA"}).waitFor();
  const storedBefore=await p.evaluate(k=>localStorage.getItem(k),dataKey);
  assert.equal(await liquidity.locator(".lt-day-row").count(),14);
  await liquidity.getByLabel("Horizonte de liquidez").selectOption("7");
  assert.equal(await liquidity.locator(".lt-day-row").count(),7);
  await liquidity.getByLabel("Cuenta de liquidez").selectOption("101");
  await liquidity.getByLabel("Solo riesgos").check();
  await liquidity.locator(`[data-liquidity-date="${todayDate}"]`).click();
  assert.match(await liquidity.locator(".lt-inspector").innerText(),/Cuentas en riesgo/);
  await liquidity.getByRole("button",{name:"Ver agenda",exact:true}).click();
  assert.equal(await p.getByLabel("Filtrar por cuenta").inputValue(),"101");
  await root.locator(".fm-agenda-event").filter({hasText:"Déficit QA"}).waitFor();
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),dataKey),storedBefore);
  await assertGeometry(p,root,"liquidity controls");
  await liquidity.screenshot({path:"qa-screenshots/14-liquidity-timeline-desktop.png"});
  console.log("PASS liquidity interaction: horizon, account, risk filter, agenda navigation, unchanged model");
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
    if(["etapas","presupuesto","mes","mapa-financiero"].includes(id)){
      await m.evaluate(()=>window.scrollTo(0,0));
      await m.screenshot({path:`qa-screenshots/13-panel-${id}-mobile.png`,fullPage:true});
    }
    await root.getByRole("button",{name:"Listo",exact:true}).click();
    console.log("PASS mobile panel route",id);
  }
  assert.deepEqual(mobile.errors,[]);
  await mobile.context.close();
  console.log("PASS 17 page workspaces: placement, resizing, legacy migration, persistent isolated prefs, draft state, no collisions, desktop/mobile geometry");
  // Annual plan: selected month and civil month are different concepts, and
  // recorded future deficits are not closed results. Nothing recorded is not green.
  for(const width of [320,390,430]){
    const context=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,reducedMotion:"reduce"});
    const page=await context.newPage();await page.clock.setFixedTime(fixedToday);
    const annualModel=seedToModel(initialData(fixedToday));
    const current=annualModel.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12);
    const future=annualModel.months.find(m=>m.kind==="plan"&&m.year===2027&&m.month===1);
    assert.ok(current&&future);
    annualModel.settings.monthChoice=future.label;annualModel.txns=[{id:50001,monthId:future.id,week:1,section:"fijo",name:"Previsto QA",date:"2027-01-02",amount:80,sortOrder:0},{id:50002,monthId:current.id,week:1,section:"ingreso",name:"Ingreso diciembre QA",date:"2026-12-01",amount:100.01,sortOrder:1}];
    await page.addInitScript(({dataKey,annualModel})=>{if(!localStorage.getItem(dataKey))localStorage.setItem(dataKey,JSON.stringify(annualModel));},{dataKey,annualModel});
    const root=await go(page,"/anual","anual");
    const currentRow=root.locator('a[href="#/mes/'+current.id+'"]').first().locator('../..');
    const futureRow=root.locator('a[href="#/mes/'+future.id+'"]').first().locator('../..');
    await currentRow.getByText("Este mes",{exact:true}).waitFor();
    await futureRow.getByText("Seleccionado",{exact:true}).waitFor();
    await futureRow.getByText("Previsto",{exact:true}).waitFor();
    assert.ok(await futureRow.getByText("-$80",{exact:true}).count());
    const ytdIncome=root.locator(".ops-cell").filter({hasText:"Ingreso acumulado del año"});
    assert.equal(await ytdIncome.locator(".ops-value").textContent(),"$0","December income excluded from January YTD");
    const ytdFlow=root.locator(".ops-cell").filter({hasText:"Faltante del plan hasta el mes"});
    assert.equal(await ytdFlow.locator(".ops-value").textContent(),"-$80");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const before=await page.evaluate(k=>localStorage.getItem(k),dataKey);
    assert.equal(JSON.parse(before).txns.length,2);
    await page.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.txns=[];localStorage.setItem(k,JSON.stringify(m));},dataKey);
    await page.reload();
    await page.getByText("Sin registros para evaluar faltantes",{exact:true}).waitFor();
    const income=page.locator(".ops-cell").filter({hasText:"Ingreso acumulado del año"});
    assert.equal(await income.locator(".ops-value").textContent(),"—");
    const flow=page.locator(".ops-cell").filter({hasText:"Sobrante del plan hasta el mes"});
    assert.equal(await flow.locator(".ops-value").textContent(),"—");
    assert.equal(await flow.evaluate(e=>e.classList.contains("ops-good")),false);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.length,dataKey),0);
    await context.close();
  }
  console.log("PASS annual current/selected/anticipated and no-data evidence, 320/390/430");
  // Día clásico y diseño diario: el mismo motor de centavos y transferencias.
  for(const width of [320,390,430,1280]){
    const model=seedToModel(initialData(fixedToday));const month=model.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12),day="2026-12-03";
    const txn=(id,section,name,amount,extra={})=>({id,monthId:month.id,week:1,section,name,amount,date:day,sortOrder:id,...extra});
    model.txns=[txn(801,"ingreso","Sueldo QA",100.01),txn(802,"variable","Gasto QA",5.03),txn(803,"variable","Importe texto QA","80.01"),txn(804,"ingreso","Transferencia legado QA",25.02,{transfer_group_id:123}),txn(805,"variable","Subcentavo A QA",.005),txn(806,"variable","Subcentavo B QA",.005),txn(807,"ahorro","Ahorro QA",.01),txn(808,"fijo","Antes QA",3.02,{date:"2026-12-01"}),txn(809,"fijo","Fecha imposible QA",33.33,{date:"2026-12-00"}),txn(810,"variable","Transferencia legado salida QA",15.02,{transfer_group_id:123}),txn(811,"variable","Futuro QA",12.04,{date:"2026-12-04"})];
    const cx=await browser.newContext({viewport:{width,height:844},hasTouch:width<760,isMobile:width<760,reducedMotion:"reduce",serviceWorkers:"block"});
    try{
      await cx.route("**/*",r=>r.request().url().startsWith(base.split("#")[0])?r.continue():r.abort());
      const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(fixedToday);const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({model,dataKey})=>{if(!localStorage.getItem(dataKey)){localStorage.setItem(dataKey,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}},{model,dataKey});
      await p.goto(base+`/mes/${month.id}/dia/${day}`);const totals=p.locator('.ops-strip[aria-label="Totales del día"]');await totals.waitFor();
      const got=await totals.locator(".ops-value").allTextContents();assert.deepEqual(got,["$100.01","$5.05","$0.01","$8.07"],`Día clásico ${width}`);
      assert.match(await p.locator('.traffic-board[aria-label="Estado del día"]').innerText(),/provisional/i);
      assert.match(await p.locator('[data-panel="metrics"]').innerText(),/1 importe no numérico o sin monto no incluido/);
      assert.match(await p.locator('[data-panel="metrics"]').innerText(),/2 importes legados requieren revisión/);
      assert.match(await p.locator('[data-panel="metrics"]').innerText(),/1 movimiento sin fecha válida/);
      assert.equal(await p.getByRole('checkbox',{name:/Seleccionar Transferencia legado/}).count(),0);
      const before=await p.evaluate(k=>localStorage.getItem(k),dataKey);
      await p.goto(base+`/plan/mes/${month.id}/dia/${day}`);const simple=p.getByRole("region",{name:"Totales del día"});await simple.waitFor();assert.equal(await simple.locator(".s-hero-number").innerText(),"$94.95");
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),dataKey),before);
      assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      console.log("PASS Día clásico/daily centavos, fechas, transferencias",width);
    }finally{await cx.close();}
  }
}finally{await browser.close()}
