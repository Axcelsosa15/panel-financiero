/* Preview-only QA: no external requests, no real ledger and no writes to it.
   Run: BASE_URL=http://127.0.0.1:4173/panel-financiero/ CHROME_BIN=... node server/verify-proximos-obligaciones-browser.mjs */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { upcomingBills } from "../src/simple/simpleModel.js";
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
  ...Array.from({length:6},(_,i)=>({id:3+i, group:"fijo", name:`Servicio futuro ${i+1}`, monthlyAmount:10+i, dueDay:27, sortOrder:3+i})),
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
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});
const results = [];
await mkdir("evidence",{recursive:true});
try {for (const width of [320,390,430,1280]) {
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
}} finally {await browser.close();await writeFile("evidence/proximos-obligaciones.json",JSON.stringify(results,null,2));}
console.log("PASS Próximos: filtros, obligaciones y CTA, 4 anchos.");
