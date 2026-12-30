/* Preview-only QA: no external requests, no real ledger and no writes to it.
   Run: BASE_URL=http://127.0.0.1:4173/panel-financiero/ CHROME_BIN=... node server/verify-proximos-obligaciones-browser.mjs */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { automaticBillSummary, upcomingBills } from "../src/simple/simpleModel.js";
import { buildLiquidityTimeline } from "../src/liquidityTimeline.js";
const root = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/";
const today = new Date(2026, 11, 24, 12);
const key = "panel-financiero-model-v1";
const model = seedToModel(initialData(today));
model.settings.householdName = "QA obligaciones";
model.settings.windowDays = 45;
model.accounts = [];
model.debts = [
  { id: 1, name: "Préstamo ejemplo con un nombre bastante largo", currentBalance: 1200, minPayment: 65, apr: .16, dueDay: 16, sortOrder: 1, plan: {repeat:false, parts:[{date:"2026-12-16",amount:65}]} },
  { id: 2, name: "Tarjeta ficticia", currentBalance: 2500, minPayment: 100, apr: .24, dueDay: 26, sortOrder: 2 }
];
model.budgetLines = [
  { id:1, group:"fijo", name:"Internet de ejemplo", monthlyAmount:65, dueDay:18, sortOrder:1, plan:{repeat:false,parts:[{date:"2026-12-18",amount:65}],cycles:{"2026-12":[{date:"2026-12-25",amount:65,origin:0}]}} },
  { id:2, group:"fijo", name:"Seguro vence hoy", monthlyAmount:45, dueDay:24, sortOrder:2 },
  ...Array.from({length:6},(_,i)=>({id:3+i, group:"fijo", name:`Servicio futuro ${i+1}`, monthlyAmount:i===0?10.01:10+i, dueDay:27, sortOrder:3+i})),
];
model.txns = []; model.plans = [];
const expected = upcomingBills(compute(model,today),45);
assert.ok(expected.some(bill=>bill.name==="Internet de ejemplo" && bill.contractualLate && !bill.overdue));
const fixture = { upcoming: { rows: [
  {key:"late",name:"A",date:"2026-12-20",days:-4,remaining:65,type:"Deuda"},
  {key:"today",name:"B",date:"2026-12-24",days:0,remaining:55,type:"Gasto fijo"},
  {key:"45",name:"C",date:"2027-02-07",days:45,remaining:100,type:"Deuda"},
  {key:"46",name:"D",date:"2027-02-08",days:46,remaining:100,type:"Gasto fijo"},
  {key:"paid",name:"E",date:"2026-12-25",days:1,remaining:0,type:"Gasto fijo"},
  {key:"unknown",name:"F",date:"2026-12-31",days:null,remaining:100,type:"Deuda"},
] }};
assert.deepEqual(upcomingBills(fixture,45).map(b=>[b.key,b.overdue,b.amount,b.type]),[["late",true,65,"Deuda"],["today",false,55,"Gasto fijo"],["45",false,100,"Deuda"]]);
// Two distinct obligations with the same name and amount remain separate.
const centBills = [
  {key:"fijo:1:2026-12-03:0",name:"Renta",date:"2026-12-03",amount:179.99},
  {key:"fijo:2:2026-12-03:0",name:"Renta",date:"2026-12-03",amount:0.01},
  {key:"deuda:1:2027-01-05:0",name:"Pago",date:"2027-01-05",amount:0.02},
];
const untouched=JSON.stringify(centBills);
assert.deepEqual(automaticBillSummary(centBills),{total:180.02,provisional:false,
  months:[{key:"2026-12",label:"diciembre 2026",count:2,amount:180},{key:"2027-01",label:"enero 2027",count:1,amount:0.02}]});
assert.equal(JSON.stringify(centBills),untouched);
assert.equal(automaticBillSummary([...centBills,centBills[0]]).total,null,"duplicated canonical key is not a second obligation");
assert.equal(automaticBillSummary([{key:"fijo:bad",date:"2026-12-32",amount:1}]).provisional,true);
// The next monthly obligation is derived when the calendar advances, without
// writing a copied planned expense. A paid cycle does not reappear as pending.
const recurring=structuredClone(model);
recurring.debts=[];recurring.budgetLines=[{id:11,group:"fijo",name:"Renta",monthlyAmount:300.01,dueDay:3,sortOrder:1}];
recurring.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:1000,sortOrder:1}];
recurring.txns=[];recurring.plans=[];
const december=recurring.months.find(m=>m.year===2026&&m.month===12);
assert.equal(automaticBillSummary(upcomingBills(compute(recurring,new Date(2026,11,2)),45)).total,300.01);
recurring.txns=[{id:1,monthId:december.id,week:1,date:"2026-12-02",section:"fijo",name:"Renta",amount:300.01,accountId:1,sortOrder:1}];
const beforeRecurring=JSON.stringify(recurring);
const jan=upcomingBills(compute(recurring,new Date(2027,0,1)),45);
assert.deepEqual(jan.map(b=>[b.date,b.amount]),[["2027-01-03",300.01]]);
assert.equal(JSON.stringify(recurring),beforeRecurring);
const actualSummary=automaticBillSummary(expected);
assert.equal(Math.round(actualSummary.total*100),expected.reduce((sum,bill)=>sum+Math.round(bill.amount*100),0));
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});
const results = [];
await mkdir("evidence",{recursive:true});
await mkdir("qa-screenshots",{recursive:true});
try {
// A native select can clip its displayed label without widening the document.
for(const route of ["/proximos","/metas/proximos"]) for(const width of [320,390,430,1280]){
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
  await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));}},{model,key});
  await p.goto(root+"#"+route);
  const select=p.getByLabel("Concepto existente",{exact:true});await select.waitFor();
  const panel=p.locator('[data-panel="create"]');
  const fits=async()=>select.evaluate(s=>{const c=document.createElement("canvas").getContext("2d"),style=getComputedStyle(s);c.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;return {width:s.clientWidth,required:Math.ceil(c.measureText(s.options[s.selectedIndex].text).width+40),label:s.options[s.selectedIndex].text};});
  const check=async(tag)=>{const sizes=await fits();assert.ok(sizes.width>=sizes.required,`${tag}: selector debe mostrar el texto completo ${JSON.stringify(sizes)}`);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));};
  await check(`${width} ${route}`);
  if(width===320){await p.evaluate(()=>{document.documentElement.style.fontSize="200%";});await check(`${width} ${route} texto 200%`);await p.evaluate(()=>{document.documentElement.style.fontSize="100%";});}
  if(width<600) await panel.screenshot({path:`evidence/programar-pagos-${route.replaceAll("/","_")}-${width}.png`});
  const before=await p.evaluate(key=>localStorage.getItem(key),key);
  await select.selectOption({index:1});
  const value=await select.inputValue(), source=model.debts.find(x=>"deuda"+x.id===value)||model.budgetLines.find(x=>"fijo"+x.id===value);
  await panel.getByRole("button",{name:/^(Editar cuotas|Dividir)$/}).click();
  const dialog=p.getByRole("dialog",{name:"Programar pagos"});await dialog.waitFor();
  assert.ok(source,"The chosen concept must resolve to the exact synthetic record");
  assert.equal(await dialog.getByLabel("Concepto",{exact:true}).inputValue(),source.name);
  await dialog.getByRole("button",{name:"Cerrar",exact:true}).click();await dialog.waitFor({state:"detached"});
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),before);
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS readable concept selector",route,width);
}
for (const width of [320,390,430]) {
  const date = width === 390 ? "" : "2026-02-30";
  const february = new Date(2026, 1, 26, 12);
  const home = seedToModel(initialData(february));
  const plan = { repeat: false, parts: [{ date: "2026-02-28", amount: 80 }],
    cycles: { "2026-02": [{ date, amount: 80, origin: 0 }] } };
  home.budgetLines = [{ id: 1, group: "fijo", name: "Cuota de prueba", monthlyAmount: 80, dueDay: 28, sortOrder: 1, plan }];
  const cx = await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York"});
  try {
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p = await cx.newPage();
    await p.clock.setFixedTime(february);
    await p.addInitScript(({key,home})=>localStorage.setItem(key,JSON.stringify(home)),{key,home});
    await p.goto(root+"#/proximos");
    const row = p.locator(".proximos-tower tbody tr").filter({hasText:"Cuota de prueba"});
    await row.waitFor({timeout:6000});
    assert.match(await row.locator('[data-label="Fecha"]').innerText(), /^28\/02\/2026\b/);
    assert.match(await row.innerText(), /\$80\b/);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    const saved = await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    assert.deepEqual(saved.budgetLines[0].plan, plan, "rendering never repairs stored data silently");
    assert.deepEqual(saved.txns, []);
    console.log(`ok  fecha imposible en ajuste guardado: se conserva el vencimiento contractual (${width}px)`);
  } finally {await cx.close();}
}
// A legacy adjustment may have a perfectly valid calendar date but a
// different amount or origin. Never show only 1c of an $80 obligation.
for(const width of [320,390,430]){
 const february=new Date(2026,1,26,12),home=seedToModel(initialData(february));
 const override={date:"2026-02-27",amount:width===320?.01:width===390?80:79.99,origin:width===390?99:0};
 const plan={repeat:false,parts:[{date:"2026-02-28",amount:80}],cycles:{"2026-02":[override]}};
 home.budgetLines=[{id:1,group:"fijo",name:"Cuota íntegra QA",monthlyAmount:80,dueDay:28,sortOrder:1,plan}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(february);
  await p.addInitScript(({key,home})=>localStorage.setItem(key,JSON.stringify(home)),{key,home});await p.goto(root+"#/proximos");
  const row=p.locator(".proximos-tower tbody tr").filter({hasText:"Cuota íntegra QA"});await row.waitFor();assert.match(await row.locator('[data-label="Fecha"]').innerText(),/^28\/02\/2026\b/);assert.match(await row.innerText(),/\$80\b/);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  const saved=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);assert.deepEqual(saved.budgetLines[0].plan,plan);assert.deepEqual(saved.txns,[]);console.log("PASS ajuste legado conserva cuota íntegra",width);
 }finally{await cx.close();}
}
// A syntactically valid legacy template may be smaller than its contractual
// obligation. Both presentations must keep the correct amount, and say why.
for(const width of [320,390,430]){
 const february=new Date(2026,1,26,12),home=seedToModel(initialData(february));
 const plan={repeat:false,parts:[{date:"2026-02-28",amount:.01}]};home.budgetLines=[{id:1,group:"fijo",name:"Cuota base QA",monthlyAmount:80,dueDay:28,sortOrder:1,plan}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(february);
  await p.addInitScript(({key,home})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(home));},{key,home});
  await p.goto(root+"#/proximos");const row=p.locator(".proximos-tower tbody tr").filter({hasText:"Cuota base QA"});await row.waitFor();assert.match(await row.innerText(),/\$80\b/);assert.match(await row.innerText(),/Plan no cuadra · importe contractual/);
  await p.goto(root+"#/metas");const simple=p.locator(".s-month-group li").filter({hasText:"Cuota base QA"});await simple.first().waitFor();assert.match(await simple.first().innerText(),/\$80\.00/);assert.match(await simple.first().innerText(),/Plan no cuadra · importe contractual/);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));const saved=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);assert.deepEqual(saved.budgetLines[0].plan,plan);assert.deepEqual(saved.txns,[]);console.log("PASS total contractual de plantilla legado y aviso simple/clásico",width);
 }finally{await cx.close();}
}
for (const width of [320,390,430,1280]) {
  const cx = await browser.newContext({viewport:{width,height:width===320?568:width===390?844:width===430?932:900},isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p = await cx.newPage();
  const errors=[];p.on("pageerror",error=>errors.push(error.message));
  await p.clock.setFixedTime(today);
  await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));localStorage.setItem("panel-financiero-simple-density","original");}},{model,key});
  await p.goto(root+"#/metas");
  const section = p.getByRole("region",{name:"Obligaciones pendientes"});
  await section.waitFor();
  const late=section.getByRole("region",{name:"Vencidos",exact:true}),future=section.getByRole("region",{name:"Hoy y próximos 45 días",exact:true});
  await late.getByText("Internet de ejemplo",{exact:true}).waitFor();
  await late.getByText("Préstamo ejemplo con un nombre bastante largo",{exact:true}).waitFor();
  await future.getByText("Seguro vence hoy",{exact:true}).waitFor();
  await future.getByText("Vence hoy",{exact:true}).waitFor();
  assert.equal(await late.getByText("Vencido",{exact:true}).count(),1);
  await late.getByText("Vencido contractual",{exact:true}).waitFor();
  await late.getByText("Fecha contractual: 18 dic",{exact:true}).waitFor();
  assert.equal(await late.getByText("Gasto fijo",{exact:true}).count(),1);
  assert.equal(await late.getByText("Deuda",{exact:true}).count(),1);
  assert.equal(await future.getByText("Vencido",{exact:true}).count(),0);
  const rows=section.getByRole("listitem");
  assert.equal(await rows.count(),8);
  const auto=section.locator("[aria-label='Total de previstos automáticos por fecha']");
  await auto.getByText("Total pendiente automático",{exact:true}).waitFor();
  assert.ok((await auto.innerText()).includes(actualSummary.total.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})));
  const beforeModel=await p.evaluate(key=>localStorage.getItem(key),key);
  const expand=section.getByRole("button",{name:`Mostrar las ${expected.length} obligaciones`});
  await expand.click();
  assert.equal(await rows.count(),expected.length,"all automatic obligations visible, not only eight");
  await section.getByText("$10.01",{exact:true}).waitFor();
  await section.getByRole("button",{name:"Mostrar menos"}).click();
  assert.equal(await rows.count(),8);
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),key),beforeModel,"no model change when expanding derived forecasts");

  await section.getByText(`Mostrando 8 de ${expected.length} obligaciones pendientes.`).waitFor();
  const info = await section.evaluate(el=>({
    viewport:innerWidth,
    overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,
    rows:[...el.querySelectorAll("li")].map(row=>({text:row.textContent,overflow:row.scrollWidth-row.clientWidth})),
    linkHeight:el.querySelector("a").getBoundingClientRect().height
  }));
  assert.equal(info.overflow,0);
  assert.ok(info.rows.every(r=>r.overflow===0),"no clipped obligation rows");
  assert.ok(info.linkHeight>=44);
  await section.scrollIntoViewIfNeeded();
  await p.screenshot({path:`evidence/proximos-obligaciones-${width}.png`, fullPage:true});
  // Both actions still reach their original flows and no data is changed by navigation.
  const before=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).plans,key);
  await p.getByRole("button",{name:"+ Planear gasto para apartar",exact:true}).click();
  await p.getByRole("region",{name:"Nuevo gasto planeado",exact:true}).waitFor();
  await p.getByRole("button",{name:"Cancelar",exact:true}).click();
  await p.getByRole("link",{name:"Registrar entrada o salida prevista con cuenta →",exact:true}).click();
  assert.equal(new URL(p.url()).hash,"#/hoy/anotar");
  await p.getByRole("button",{name:"Previsto",exact:true}).waitFor();
  await p.goto(root+"#/metas");
  await p.getByRole("link",{name:"Ver calendario completo →",exact:true}).click();
  assert.equal(new URL(p.url()).hash,"#/metas/proximos");
  const after=await p.evaluate(key=>JSON.parse(localStorage.getItem(key)).plans,key);
  assert.deepEqual(after,before);
  assert.deepEqual(errors,[]);
  results.push({width,...info,errors});
  await cx.close();
}
// L2-7 y L2-13: planear con fecha pide la cuenta (y así baja Liquidez diaria);
// Apartar deja de ofrecer botones cuando ya no falta nada.
for (const daily of ["actual","v3"]) for (const width of [320,390]) {
  const label=`${daily} ${width}`;
  const conCuentas=structuredClone(model);
  conCuentas.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1},{id:2,name:"Ahorro QA",kind:"banco",openingBalance:50,sortOrder:2}];
  conCuentas.plans=[
    {id:1,name:"Plan viejo",amount:40,dueDate:"2026-12-30",dueTime:null,saved:0,section:"variable",category:null,notes:null,accountId:1,paidTxnId:null,paidDate:null,sortOrder:1},
    {id:2,name:"Regalo QA",amount:60,dueDate:"2026-12-31",dueTime:null,saved:0,section:"variable",category:null,notes:null,accountId:2,paidTxnId:null,paidDate:null,sortOrder:2},
  ];
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  const p=await cx.newPage();
  const errors=[];p.on("pageerror",error=>errors.push(error.message));
  await p.clock.setFixedTime(today);
  await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:conCuentas,key,daily});
  const planes=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)).plans,key);
  const cabe=async()=>assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`${label}: no se sale`);

  await p.goto(root+"#/metas");
  await p.getByRole("button",{name:"+ Planear gasto para apartar",exact:true}).click();
  const nuevo=p.getByRole("region",{name:"Nuevo gasto planeado",exact:true});
  const cuenta=nuevo.getByRole("combobox",{name:"Cuenta",exact:true});
  await nuevo.getByLabel("¿Qué vas a pagar?").fill("Llantas QA");
  await nuevo.getByLabel("Monto").fill("120");
  assert.equal(await cuenta.count(),0,`${label}: sin fecha no pide cuenta`);
  await nuevo.getByLabel("Fecha (opcional)").fill("2026-12-29");
  assert.equal(await cuenta.inputValue(),"2",`${label}: propone la cuenta del último plan`);
  assert.ok((await cuenta.boundingBox()).height>=44,`${label}: cuenta táctil`);
  await cabe();
  await cuenta.selectOption("1");
  await nuevo.getByRole("button",{name:"Guardar plan",exact:true}).click();
  await nuevo.waitFor({state:"detached"});
  const fila=p.getByRole("listitem").filter({hasText:"Llantas QA"});
  await fila.getByText(/Banco QA/).waitFor();
  const creado=(await planes()).find(plan=>plan.name==="Llantas QA");
  assert.equal(creado.accountId,1,`${label}: guarda la cuenta`);
  const conPlan=compute(await p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key),today);
  const linea=buildLiquidityTimeline(conPlan);
  assert.ok(linea.rows.some(row=>row.date==="2026-12-29"&&row.events===1&&row.outgoing===120),`${label}: sale en Liquidez diaria ese día`);
  assert.equal(linea.excluded.unassignedOut,0,`${label}: ningún plan queda fuera por no tener cuenta`);

  await p.goto(root+"#/metas/ideas");
  const idea=p.getByRole("region",{name:"Ideas sin fecha",exact:true});
  assert.equal(await idea.getByRole("combobox",{name:"Cuenta",exact:true}).count(),0,`${label}: una idea no pide cuenta`);
  await idea.getByLabel("¿Qué vas a pagar?").fill("Idea QA");
  await idea.getByRole("button",{name:"Guardar idea",exact:true}).click();
  await p.getByText("Idea QA",{exact:true}).waitFor();
  assert.equal((await planes()).find(plan=>plan.name==="Idea QA").accountId,null,`${label}: la idea queda sin cuenta`);

  await p.goto(root+"#/metas/apartar");
  const regalo=p.getByRole("region",{name:"Regalo QA",exact:true});
  const otra=regalo.getByLabel("Otra cantidad para Regalo QA");
  await regalo.getByRole("button",{name:"+$25",exact:true}).click();
  await regalo.getByText("+$25 apartado para Regalo QA · faltan $35",{exact:true}).waitFor();
  await regalo.getByRole("button",{name:"Todo lo que falta",exact:true}).click();
  await regalo.getByText("+$35 apartado para Regalo QA · ya no falta nada",{exact:true}).waitFor();
  assert.equal(await regalo.getByRole("button",{name:/^\+\$|Todo lo que falta|^Apartar$/}).count(),0,`${label}: ya sin botones para sumar`);
  assert.equal(await otra.count(),0,`${label}: ya sin campo para sumar`);
  for(const name of ["Listo · confirmar pago","Corregir lo apartado"])assert.ok((await regalo.getByRole("button",{name,exact:true}).boundingBox()).height>=44,`${label}: ${name} táctil`);
  await cabe();
  await p.screenshot({path:`qa-screenshots/69-apartar-${daily}-${width}.png`});
  await regalo.getByRole("button",{name:"Corregir lo apartado",exact:true}).click();
  await otra.fill("-10");
  await regalo.getByRole("button",{name:"Apartar",exact:true}).click();
  await regalo.getByText("$10 quitado de Regalo QA · faltan $10",{exact:true}).waitFor();
  assert.equal((await planes()).find(plan=>plan.id===2).saved,50,`${label}: quitar con negativo sigue funcionando`);
  await regalo.getByRole("button",{name:"Todo lo que falta",exact:true}).click();
  await regalo.getByRole("button",{name:"Listo · confirmar pago",exact:true}).click();
  await regalo.getByRole("button",{name:"Cancelar",exact:true}).click();
  await regalo.getByRole("button",{name:"Listo · confirmar pago",exact:true}).click();
  await regalo.getByRole("button",{name:"Confirmar movimiento",exact:true}).click();
  await regalo.waitFor({state:"detached"});
  const pagado=await p.evaluate(key=>{const m=JSON.parse(localStorage.getItem(key));return{plan:m.plans.find(plan=>plan.id===2),txns:m.txns};},key);
  assert.equal(pagado.txns.length,1,`${label}: confirmar crea un solo movimiento`);
  assert.equal(pagado.txns[0].accountId,2);assert.equal(pagado.plan.paidTxnId,pagado.txns[0].id);
  assert.deepEqual(errors,[]);
  await cx.close();console.log("ok  planear y apartar "+label);
}
// A missing amount is not a $0 obligation. The prompt links directly to
// its editable plan; after completing it the ordinary exact reserve returns.
for(const width of [320,390,430])for(const daily of ["actual","v3"]){
  const fixture=structuredClone(model);
  fixture.debts=[];fixture.budgetLines=[];fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
  fixture.plans=[
    {id:1,name:"Reparación sin cotizar",amount:null,saved:null,dueDate:"2026-12-25",section:"variable",accountId:1,sortOrder:1},
    {id:2,name:"Seguro conocido",amount:100.01,saved:20.01,dueDate:"2026-12-26",section:"fijo",accountId:1,sortOrder:2},
    {id:3,name:"Ingreso sin confirmar",amount:null,saved:null,dueDate:"2026-12-27",section:"ingreso",accountId:1,sortOrder:3}
  ];fixture.txns=[];
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);
  await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:fixture,key,daily});
  await p.goto(root+"#/metas");
  const stats=p.locator(".s-proximos .s-stats-main").first(),row=p.locator("#plan-1"),income=p.locator("#plan-3");
  await row.waitFor();
  assert.match(await stats.locator(".s-stat.is-main").innerText(),/Falta apartar[\s\S]*Al menos \$80[\s\S]*1 importe por confirmar/);
  assert.match(await stats.locator(".s-stat.is-main").getAttribute("class"),/is-warn/);
  assert.match(await row.innerText(),/Sin monto[\s\S]*Por confirmar/);
  assert.match(await income.innerText(),/Sin monto/);assert.doesNotMatch(await income.innerText(),/\+\$0/);
  assert.match(await p.getByRole("region",{name:"Ingresos esperados"}).locator("header strong").innerText(),/Por confirmar/);
  const initial=await p.evaluate(k=>localStorage.getItem(k),key);
  await p.goto(root+"#/metas/apartar");await p.getByText(/1 previsto necesita confirmar importes/).waitFor();
  assert.equal(await p.getByRole("region",{name:"Reparación sin cotizar",exact:true}).count(),0);
  await p.getByRole("link",{name:"Completar en Próximos →"}).click();
  await row.waitFor();
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),initial,"navigation never writes");
  await p.getByRole("link",{name:"Completar previsto →"}).click();
  const amount=row.locator(".s-txn-form").getByLabel("Monto",{exact:true});await amount.waitFor();
  await amount.fill("50.01");await amount.press("Enter");
  await stats.locator(".s-stat.is-main").getByText("$130.01",{exact:true}).waitFor();
  assert.doesNotMatch(await stats.locator(".s-stat.is-main").innerText(),/por confirmar|Al menos/);
  const edited=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  assert.equal(edited.plans.find(plan=>plan.id===1).amount,50.01);
  assert.deepEqual(edited.txns,[]);assert.deepEqual(edited.accounts,fixture.accounts);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await cx.close();console.log("PASS incomplete planned amount repaired without false zero or ledger write",daily,width);
}

// Literal user input must never be silently converted to another amount.
for (const [daily,width] of [["actual",320],["v3",390],["actual",430]]) {
  const fixture=structuredClone(model);fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:5000,sortOrder:1}];
  fixture.debts=[];fixture.budgetLines=[];fixture.plans=[];fixture.txns=[];
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  const stored=()=>p.evaluate(k=>localStorage.getItem(k),key);
  await p.goto(root+"#/metas");
  await p.getByRole("button",{name:"+ Planear gasto para apartar",exact:true}).click();
  const nuevo=p.getByRole("region",{name:"Nuevo gasto planeado",exact:true});
  const amount=nuevo.getByLabel("Monto",{exact:true}),saved=nuevo.getByLabel("Ya apartaste");
  await nuevo.getByLabel("¿Qué vas a pagar?").fill("Compra exacta QA");
  const before=await stored();
  const submit=nuevo.getByRole("button",{name:"Guardar plan",exact:true});
  for(const raw of ["-15","1e3","abc13","$15","1.234"]){
    await amount.fill(raw);
    assert.equal(await amount.inputValue(),raw,"no convertir lo escrito en otro importe");
    await submit.click();
    const alert=nuevo.getByRole("alert");await alert.waitFor();
    assert.equal(await amount.getAttribute("aria-invalid"),"true");
    assert.equal(await amount.getAttribute("aria-describedby"),await alert.getAttribute("id"));
    assert.equal(await amount.evaluate(el=>document.activeElement===el),true);
    assert.equal(await stored(),before,"importe inválido no escribe");
    if(raw==="1.234"){
      if(width===320){
        await p.evaluate(()=>{document.documentElement.style.fontSize="200%";});
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"error de monto a 200% sin desborde");
        await p.evaluate(()=>{document.documentElement.style.fontSize="";});
      }
      if(width===390&&process.env.QA_CAPTURE)await nuevo.screenshot({path:process.env.QA_CAPTURE});
    }
  }
  await amount.fill("1,234.56");
  await saved.fill("-12");
  assert.equal(await saved.inputValue(),"-12");
  await submit.click();
  await nuevo.getByRole("alert").waitFor();
  assert.equal(await saved.getAttribute("aria-invalid"),"true");
  assert.equal(await stored(),before);
  await saved.fill("12,34");
  await nuevo.getByLabel("Fecha (opcional)").fill("2026-12-29");
  await nuevo.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");
  await submit.click();await nuevo.waitFor({state:"detached"});
  const exact=JSON.parse(await stored());
  assert.equal(exact.plans.length,1);assert.equal(exact.plans[0].amount,1234.56);assert.equal(exact.plans[0].saved,12.34);
  assert.deepEqual(exact.txns,[]);

  await p.goto(root+"#/metas/apartar");
  const card=p.getByRole("region",{name:"Compra exacta QA",exact:true});
  const custom=card.getByLabel("Otra cantidad para Compra exacta QA");
  const aside=card.getByRole("button",{name:"Apartar",exact:true});
  const prior=await stored();
  for(const raw of ["1e3","abc13","$15","1.234"]){
    await custom.fill(raw);assert.equal(await custom.inputValue(),raw);
    await aside.click();const alert=card.getByRole("alert");await alert.waitFor();
    assert.equal(await custom.getAttribute("aria-invalid"),"true");
    assert.equal(await custom.getAttribute("aria-describedby"),await alert.getAttribute("id"));
    assert.equal(await custom.evaluate(el=>document.activeElement===el),true);
    assert.equal(await stored(),prior);
  }
  await custom.fill("-5,01");await aside.click();
  await card.getByText(/\$5\.01 quitado de Compra exacta QA/).waitFor();
  assert.equal(JSON.parse(await stored()).plans[0].saved,7.33,"quita exactamente 501 centavos");
  assert.equal(await custom.inputValue(),"");
  await p.goto(root+"#/metas/ideas");
  const idea=p.getByRole("region",{name:"Ideas sin fecha",exact:true});
  await idea.getByLabel("¿Qué vas a pagar?").fill("Idea sin importe QA");
  await idea.getByRole("button",{name:"Guardar idea",exact:true}).click();
  await p.getByText("Idea sin importe QA",{exact:true}).waitFor();
  const after=JSON.parse(await stored());
  assert.equal(after.plans.find(x=>x.name==="Idea sin importe QA").amount,null);
  assert.deepEqual(after.txns,[]);assert.deepEqual(after.accounts,fixture.accounts);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
  await cx.close();console.log("PASS planes y Apartar conservan texto literal, centavos y desconocido",daily,width);
}
} finally {await browser.close();await writeFile("evidence/proximos-obligaciones.json",JSON.stringify(results,null,2));}
console.log("PASS Próximos: filtros, obligaciones y CTA, 4 anchos.");
