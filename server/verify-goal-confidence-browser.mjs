/** Metas: no ocultar criterios ni presentar estimaciones con datos incompletos como certezas. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { mkdir } from "node:fs/promises";

const root = (process.env.GOAL_PREVIEW_ORIGIN || "http://127.0.0.1:4173") + "/panel-financiero/";
const key = "panel-financiero-model-v1";
const today = new Date("2026-12-24T12:00:00-05:00");
const m = seedToModel(initialData(today));
m.investmentAccounts = [{id:1,name:"Cuenta parcial QA",sortOrder:1},{id:2,name:"Cuenta conocida QA",sortOrder:2}];
m.investments = [
  {id:1,name:"Activo sin valor",investmentAccountId:1,assetClass:"otro",currentValue:null,sortOrder:1},
  {id:2,name:"Activo conocido",investmentAccountId:2,assetClass:"otro",currentValue:40,sortOrder:2}
];
m.investmentGoals = [
  {id:1,name:"Meta parcial QA",investmentAccountId:1,targetAmount:100,targetDate:"2027-01-01",sortOrder:1},
  {id:2,name:"Meta conocida QA",investmentAccountId:2,targetAmount:100,targetDate:"2027-01-01",sortOrder:2},
  {id:3,name:"Meta portafolio QA",investmentAccountId:null,targetAmount:100,targetDate:"2027-01-01",sortOrder:3}
];
const browser = await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
  for (const [width,height] of [[320,568],[390,844],[430,932],[1280,900]]) for(const daily of ["actual","v3"]) {
    const cx = await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({m,key,daily})=>{localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{m,key,daily});
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.goto(root+"#/metas/resumen");
    const missing=p.getByRole("list",{name:"Te falta cumplir: 4 criterios por resolver",exact:true});
    await missing.waitFor();
    assert.equal(await missing.getByRole("listitem").count(),4);
    assert.equal(await missing.getByText("Sin datos",{exact:true}).count(),4);
    assert.ok(await missing.getByText("Saldo para vencimientos de 7 días").isVisible());
    const goals=p.locator("section[aria-labelledby='s-rm-metas']");
    assert.equal(await goals.getByText("Provisional · inversión sin valorar",{exact:true}).count(),2);
    assert.equal(await goals.getByText(/Faltan \$60/).count(),1);
    assert.equal(await goals.getByText(/Aparta .*por semana/).count(),1);
    assert.match(await p.locator(".s-stats-main").innerText(),/comparten inversiones.*2 metas sin saldo confirmado/s);
    assert.doesNotMatch(await p.locator(".s-stats-main").innerText(),/Aparta .*por semana|Faltan al menos/);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.deepEqual(errors,[]);
    await mkdir("qa-screenshots",{recursive:true});
    await p.screenshot({path:`qa-screenshots/metas-confianza-${daily}-${width}.png`,fullPage:true});
    // L2-24: cada meta abre Capital en esa meta y cada criterio, su página.
    const enlaces=p.locator(".s-rm-ir");
    assert.equal(await enlaces.count(),7,"4 criterios y 3 metas con enlace");
    assert.ok(await enlaces.evaluateAll(all=>all.every(a=>{const r=a.getBoundingClientRect();return r.height>=44&&r.width>=44;})),"enlaces táctiles");
    const criterio=missing.getByRole("link",{name:/Presupuesto registrado/});
    if(await criterio.count()){
      assert.equal(await criterio.getAttribute("href"),"#/plan/presupuesto/completo");
    }
    const inventario=missing.getByRole("link",{name:/Inventario de pasivos completo/});
    await inventario.click();
    await p.waitForURL(url=>url.hash==="#/plan/pasivos");
    await p.goBack();await missing.waitFor();
    await goals.getByRole("link",{name:/Meta portafolio QA/}).click();
    await p.waitForURL(url=>url.hash==="#/patrimonio/capital#goal-3");
    await p.locator("#goal-3").waitFor();
    await p.waitForTimeout(400);
    assert.ok(await p.locator("#goal-3").evaluate(n=>{const r=n.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight;}),"la meta queda a la vista");
    assert.deepEqual(errors,[]);
    await cx.close();
    console.log("PASS goals confidence",daily,width);
  }
  // Two otherwise known goals share identical capital. Their individual
  // recommendations are shown, but they cannot be displayed as a combined
  // cash requirement. No mutation takes place in either daily layout.
  for(const width of [320,390,430])for(const daily of ["actual","v3"]){
    const overlap=structuredClone(m);
    overlap.investments[0].currentValue=40;overlap.investments[1].currentValue=0;
    overlap.investmentGoals=[
      {id:1,name:"Meta cuenta QA",investmentAccountId:1,targetAmount:100,targetDate:"2027-01-07",sortOrder:1},
      {id:2,name:"Meta portafolio QA",investmentAccountId:null,targetAmount:100,targetDate:"2027-01-07",sortOrder:2}
    ];
    const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{model:overlap,key,daily});
    await p.goto(root+"#/metas/resumen");
    const stats=p.locator(".s-stats-main"),goals=p.locator("section[aria-labelledby='s-rm-metas']");
    await goals.waitFor();
    const snapshot=await p.evaluate(k=>localStorage.getItem(k),key);
    assert.match(await stats.innerText(),/comparten inversiones/);
    assert.doesNotMatch(await stats.innerText(),/Faltan \$120|aparta \$60/);
    assert.equal(await goals.getByText(/^Faltan \$60$/).count(),2);
    assert.equal(await goals.getByText(/^Aparta \$30 por semana/).count(),2);
    assert.equal(await goals.getByText("Objetivos individuales",{exact:true}).count(),1);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),snapshot);
    await p.evaluate(k=>{const model=JSON.parse(localStorage.getItem(k));model.investmentGoals[1].investmentAccountId=2;localStorage.setItem(k,JSON.stringify(model));},key);
    await p.reload();await goals.waitFor();
    assert.match(await stats.innerText(),/Faltan \$160.*aparta \$80 por semana/s);
    assert.doesNotMatch(await stats.innerText(),/comparten inversiones/);
    await cx.close();console.log("PASS shared goal scope vs distinct account scope",daily,width);
  }
  // An impossible civil paycheck date must not create weekly reserve evidence
  // in either goal layout or the complete Etapas panel.
  const evidence = seedToModel(initialData(new Date(2026,11,16)));
  evidence.months=[
    {id:1,year:2026,month:11,label:"Nov 2026",kind:"history",sortOrder:1},
    {id:2,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:2}
  ];
  evidence.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:1000,sortOrder:1}];
  evidence.settings.emergencyFund=100.01;
  evidence.txns=[
    ...["2026-11-13","2026-11-20","2026-11-31","2026-12-04"].map(date=>({date,section:"ingreso",amount:200.03})),
    ...["2026-11-19","2026-11-26","2026-12-03","2026-12-10"].map(date=>({date,section:"variable",amount:100.01})),
    {date:"2026-11-30x",section:"variable",amount:100.07}
  ].map((t,i)=>({...t,id:i+1,monthId:t.date.startsWith("2026-11")?1:2,week:3,name:"QA",accountId:1,sortOrder:i+1}));
  for(const width of [320,390,430])for(const daily of ["actual","v3"]){
    const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));
    await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{model:evidence,key,daily});
    await p.goto(root+"#/metas/resumen");
    await p.getByText("Faltan semanas de gasto para medirlo",{exact:true}).waitFor();
    const manualFund=p.locator("section[aria-labelledby='s-rm-fondo']");
    assert.equal(await manualFund.locator("[data-reserve-state=recorded] strong").innerText(),"$100.01");
    assert.match(await manualFund.innerText(),/Registro manual · sin bloqueo bancario/);
    assert.equal(await manualFund.locator(".s-reserve-icon[aria-hidden=true]").count(),1);
    const snapshot=await p.evaluate(k=>localStorage.getItem(k),key);
    const edit=manualFund.getByLabel("Fondo de emergencia",{exact:true});
    assert.equal(await edit.isVisible(),false,"el importe es la entrada de edición");
    await manualFund.locator("summary.s-reserve-hero").click();
    assert.equal(await edit.inputValue(),"100.01");
    await edit.fill("123.45");
    await edit.press("Escape");
    assert.equal(await edit.inputValue(),"100.01","Escape conserva el importe registrado");
    await manualFund.locator("summary.s-reserve-hero").click();
    assert.equal(await edit.isVisible(),false);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),snapshot);
    assert.doesNotMatch(await manualFund.innerText(),/Cobertura estimada/);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await p.goto(root+"#/etapas");
    await p.getByText("3 de 4 con ingreso anotado",{exact:true}).waitFor();
    const week=p.locator(".etapas-week-card").nth(2);
    assert.match(await week.innerText(),/Sin ingreso registrado/);
    assert.match(await week.innerText(),/Salidas \$100\.01/);
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),snapshot);
    await cx.close();console.log("PASS civil weekly evidence in goals and stages",daily,width);
  }
  // A real dated expense is not canceled by a malformed legacy negative or
  // rounded from a fractional cent, even when all four paychecks exist.
  const badAmounts=structuredClone(evidence);
  badAmounts.txns=badAmounts.txns.filter(t=>t.date!=="2026-11-30x");
  const income=badAmounts.txns.find(t=>t.date==="2026-11-31");
  income.date="2026-11-27";
  badAmounts.txns.push({id:991,monthId:1,week:4,section:"variable",amount:-100.01,date:"2026-11-30",name:"Importe legado QA",accountId:1,sortOrder:991});
  badAmounts.txns.push({id:992,monthId:1,week:4,section:"variable",amount:1.005,date:"2026-11-30",name:"Subcentavo QA",accountId:1,sortOrder:992});
  for(const width of [320,390,430])for(const daily of ["actual","v3"]){
    const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));
    await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{model:badAmounts,key,daily});
    await p.goto(root+"#/metas/resumen");
    await p.getByText("Importes de semanas cerradas por revisar",{exact:true}).waitFor();
    const fund=p.locator("section[aria-labelledby='s-rm-fondo']");
    assert.match(await fund.innerText(),/Revisa 2 movimientos con importe sin confirmar antes de estimar la cobertura/);
    assert.doesNotMatch(await fund.innerText(),/Hoy cubre|La meta de 13 semanas/);
    const snapshot=await p.evaluate(k=>localStorage.getItem(k),key);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    await p.goto(root+"#/etapas");
    const week=p.locator(".etapas-week-card").nth(2);
    await week.getByText("Flujo parcial · 2 importes por revisar",{exact:true}).waitFor();
    assert.match(await week.innerText(),/Salidas \$100\.01/);
    assert.match(await week.innerText(),/\$100\.02/);
    assert.equal(await week.locator("strong").getAttribute("class"),"");
    assert.match(await p.locator(".etapas-week-total").innerText(),/Flujo registrado parcial/);
    assert.doesNotMatch(await p.locator(".etapas-week-total").innerText(),/por semana/);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),snapshot);
    await cx.close();
    console.log("PASS incomplete monetary weekly evidence in goals and stages",daily,width);
  }
  // A recorded balance inflated by an unmatched transfer is provisional.
  // A legacy raw emergency-fund string is not a confirmed amount even though
  // the KPI aggregate was coerced to a number. Both layouts must disclose it.
  const readiness=seedToModel(initialData(new Date(2026,11,16)));
  const active=readiness.months.find(row=>row.year===2026&&row.month===12);
  readiness.accounts=[{id:1,name:"Débito QA",kind:"banco",openingBalance:300,sortOrder:1}];
  readiness.debts=[{id:1,name:"Deuda saldada QA",currentBalance:0,minPayment:0,apr:0,dueDay:5,sortOrder:1}];
  readiness.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:100,dueDay:20,sortOrder:1}];
  readiness.txns=[{id:1,monthId:active.id,week:2,section:"transferencia",name:"Abono sin pareja",amount:250,date:"2026-12-14",accountId:1,transferGroupId:42,transferLeg:"in",sortOrder:1}];
  readiness.settings.emergencyFund="2600.00";
  for(const width of [320,390,430])for(const daily of ["actual","v3"]){
    const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));
    await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{model:readiness,key,daily});
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.goto(root+"#/metas/resumen");
    const criterion=p.locator(".s-rm-missing li").filter({hasText:"Saldo para vencimientos de 7 días"});
    await criterion.waitFor();
    assert.match(await criterion.innerText(),/Sin datos.*Confirma los saldos/s);
    const reserve=p.locator(".s-stats-main .s-stat").filter({hasText:"Fondo de emergencia"});
    assert.match(await reserve.innerText(),/Por confirmar.*Revisa el importe registrado/s);
    const uncertainFund=p.locator("section[aria-labelledby='s-rm-fondo']");
    assert.equal(await uncertainFund.locator("[data-reserve-state=uncertain] strong").innerText(),"Por confirmar");
    assert.equal(await uncertainFund.locator(".s-reserve-icon").count(),0,"no representar un importe dudoso como reserva");
    assert.doesNotMatch(await uncertainFund.innerText(),/Cobertura estimada|Registro manual · sin bloqueo bancario/);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    const snapshot=await p.evaluate(k=>localStorage.getItem(k),key);
    await p.goto(root+"#/etapas");
    const cash=p.locator(".etapas-criteria li").filter({hasText:"Saldo para vencimientos de 7 días"});
    await cash.waitFor();
    assert.match(await cash.innerText(),/Sin datos.*Confirma los saldos/s);
    assert.match(await p.locator(".etapas-criteria li").filter({hasText:"Fondo equivalente a 13 semanas de gasto"}).innerText(),/Sin datos.*Importe del fondo por confirmar/s);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),snapshot);
    assert.deepEqual(errors,[]);
    await cx.close();
    console.log("PASS provisional bank cash and raw reserve readiness gate",daily,width);
  }
  // Legacy fractional-cent valuations and targets cannot certify success.
  // The adjacent exact $99.99 investment remains one cent short of $100.
  const precise=structuredClone(m);
  precise.investmentAccounts.push({id:3,name:"Cuenta objetivo QA",sortOrder:3});
  precise.investments=[
    {id:1,investmentAccountId:1,currentValue:99.995,name:"Valor legado QA",assetClass:"otro",sortOrder:1},
    {id:2,investmentAccountId:2,currentValue:99.99,name:"Valor exacto QA",assetClass:"otro",sortOrder:2},
    {id:3,investmentAccountId:3,currentValue:100,name:"Valor objetivo QA",assetClass:"otro",sortOrder:3},
  ];
  precise.investmentGoals=[
    {id:1,name:"Meta valor QA",investmentAccountId:1,targetAmount:100,targetDate:"2027-01-07",sortOrder:1},
    {id:2,name:"Meta centavo QA",investmentAccountId:2,targetAmount:100,targetDate:"2027-01-07",sortOrder:2},
    {id:3,name:"Meta objetivo QA",investmentAccountId:3,targetAmount:99.995,targetDate:"2027-01-07",sortOrder:3},
  ];
  for(const width of [320,390,430])for(const daily of ["actual","v3"]){
    const cx=await browser.newContext({viewport:{width,height:844},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    try {
      await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
      const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
      await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{model:precise,key,daily});
      await p.goto(root+"#/metas/resumen");
      const goals=p.locator("section[aria-labelledby='s-rm-metas']");await goals.waitFor();
      const valor=goals.getByRole("listitem").filter({hasText:"Meta valor QA"});
      const objetivo=goals.getByRole("listitem").filter({hasText:"Meta objetivo QA"});
      const exacta=goals.getByRole("listitem").filter({hasText:"Meta centavo QA"});
      assert.match(await valor.innerText(),/Provisional · inversión sin valorar/);
      assert.match(await objetivo.innerText(),/Provisional · objetivo por confirmar/);
      assert.doesNotMatch(await valor.innerText(),/Cumplida|Aparta/);
      assert.doesNotMatch(await objetivo.innerText(),/Cumplida|Aparta/);
      assert.equal(await valor.getByRole("img").count(),0);
      assert.equal(await objetivo.getByRole("img").count(),0);
      assert.match(await exacta.innerText(),/Faltan \$0\.01[\s\S]*Aparta \$0\.01 por semana/);
      assert.equal(await exacta.getByRole("img").getAttribute("aria-label"),"Progreso de Meta centavo QA: 99.99%");
      const stats=p.locator(".s-stats-main .s-stat").filter({hasText:"Metas de inversión"});
      assert.match(await stats.innerText(),/0 de 3.*Faltan al menos \$0\.01.*2 metas sin saldo confirmado/s);
      const model=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
      assert.equal(model.investments[0].currentValue,99.995);
      assert.equal(model.investments[1].currentValue,99.99);
      assert.equal(model.investmentGoals[2].targetAmount,99.995);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      assert.deepEqual(errors,[]);
      await mkdir("qa-screenshots",{recursive:true});
      await p.screenshot({path:`qa-screenshots/metas-centavos-confirmacion-${daily}-${width}.png`,fullPage:true});
    } finally {await cx.close();}
    console.log("PASS exact-cent goal evidence",daily,width);
  }
} finally {await browser.close();}
