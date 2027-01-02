/** Cross-surface week flow with exact cents and end-of-month installment rules.
 * Uses only local synthetic fixture, never external network. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {partsFor} from "./installments.js";
import {pairKey} from "./reconciliationReviews.js";
import {assignToBudget,compute} from "./finance.js";
import {semanaSinLinea} from "../src/semanaSinLinea.js";
import {ledgerDayHref,shiftedLedgerDayHref,adjacentLedgerWeek} from "../src/ledgerDayRoute.js";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
const cases=[["2027-01",31],["2027-02",28],["2028-02",29],["2027-04",30]];
const cent=x=>Math.round(Number(x)*100);
try{
for(const [cycle,last] of cases)for(const width of [390,1440]){
 const date=d=>cycle+"-"+String(d).padStart(2,"0"),today=new Date(date(1)+"T12:00:00"),raw=initialData(today);
 raw.settings.householdName="Hogar QA semanal";raw.settings.windowDays=45;raw.debts.push({name:"Tarjeta QA",currentBalance:1000,originalBalance:1500,apr:.12,minPayment:100.01,dueDay:last,sortOrder:1});
 const model=seedToModel(raw);model.accounts.push({id:101,name:"Cuenta QA principal",kind:"banco",openingBalance:500,sortOrder:1},{id:102,name:"Ahorro QA",kind:"banco",openingBalance:100,sortOrder:2});
 const debt=model.debts.find(d=>d.name==="Tarjeta QA"),context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
 await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await context.newPage();p.setDefaultTimeout(12000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 if(width===390){const cdp=await context.newCDPSession(p);await cdp.send("Emulation.setCPUThrottlingRate",{rate:4});}
 await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}');}},{model,key});
 p.on("dialog",async d=>{if(d.type()==="confirm")await d.accept();else await d.dismiss()});
 const getModel=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 const go=async r=>{await p.goto(base+r);await p.locator("h1").first().waitFor();};
 await go("/deudas");
 if(width===390){await p.getByRole("button",{name:"Detalle de Tarjeta QA",exact:true}).click();await p.getByRole("complementary",{name:"Detalle seleccionado: Tarjeta QA"}).waitFor();}
 // Create the recurring plan in full-panel Patrimonial.
 await p.getByRole("button",{name:"Dividir",exact:true}).first().click();
 const dialog=p.locator("dialog.pf-plan");await dialog.waitFor();
 await dialog.getByLabel("Fecha 1",{exact:true}).fill(date(7));
 await dialog.getByRole("button",{name:"+ Fecha",exact:true}).click();
 await dialog.getByLabel("Fecha 2",{exact:true}).fill(date(14));
 await dialog.getByRole("button",{name:"+ Fecha",exact:true}).click();
 await dialog.getByLabel("Fecha 3",{exact:true}).fill(date(last));
 await dialog.getByRole("button",{name:"Repartir por igual",exact:true}).click();
 await dialog.getByLabel("Frecuencia del plan").selectOption("monthly");
 await dialog.getByRole("button",{name:"Guardar plan",exact:true}).click();await dialog.waitFor({state:"detached"});
 let saved=await getModel();const original=saved.debts.find(d=>d.id===debt.id).plan;
 assert.equal(original.repeat,true);assert.deepEqual(original.parts.map(x=>cent(x.amount)),[3334,3334,3333]);assert.equal(original.parts[2].date,date(last));
 const nextDate=new Date(today.getFullYear(),today.getMonth()+1,1),nextCycle=`${nextDate.getFullYear()}-${String(nextDate.getMonth()+1).padStart(2,"0")}`;
 const nextBefore=partsFor(original,nextCycle);
 // Record a partial payment against the first obligation.
 await p.getByRole("button",{name:"Registrar un pago de Tarjeta QA"}).click();
 const pay=p.getByRole("dialog",{name:"Pago de Tarjeta QA"});await pay.getByLabel("Monto del pago").fill("20.17");await pay.getByLabel("Cuenta",{exact:true}).selectOption("101");
 await pay.getByRole("button",{name:"Registrar pago",exact:true}).click();await pay.waitFor({state:"detached"});
 saved=await getModel();assert.equal(saved.txns.length,1);assert.equal(saved.txns[0].amount,20.17);assert.equal(saved.debts.find(d=>d.id===debt.id).currentBalance,1000);
 // Adjust only the remaining first installment. Original cents and next month stay intact.
 await go("/proximos");
 const row=p.locator("tr").filter({hasText:"Tarjeta QA"}).filter({hasText:"1/3"}).first();
 await row.locator("summary").filter({hasText:"Solo esta cuota"}).click();
 const edit=row.locator("details").filter({hasText:"Solo esta cuota"});
 await edit.getByLabel("Fecha prevista 1").fill(date(9));
 await edit.getByRole("button",{name:"Guardar solo este ciclo"}).click();
 await p.waitForFunction(({key,cycle})=>JSON.parse(localStorage.getItem(key)).debts.some(d=>d.plan?.cycles?.[cycle]),{key,cycle});
 const changed=(await getModel()).debts.find(d=>d.id===debt.id).plan;
 assert.deepEqual(changed.parts,original.parts,"contractual series remains unchanged");
 assert.deepEqual(partsFor(changed,nextCycle),nextBefore,"next cycle unchanged");
 const override=changed.cycles[cycle];assert.equal(override.reduce((n,x)=>n+cent(x.amount),0),10001);
 assert.equal(override[0].amount,20.17);assert.equal(override[1].amount,13.17);assert.equal(override[1].date,date(9));
 assert.equal((await getModel()).txns.length,1,"calendar change doesn't create payment");
 // Transfer, then verify paired ledger movements and financial values in daily V3.
 await go("/cuentas");await p.getByLabel("Cuenta origen").selectOption("101");await p.getByLabel("Cuenta destino").selectOption("102");await p.getByLabel("Monto a transferir").fill("12.34");
 await p.getByRole("button",{name:"Transferir",exact:true}).click();
 await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).txns.length===3,key);
 const after=await getModel(),legs=after.txns.filter(t=>t.transferGroupId!=null);
 assert.equal(legs.length,2);assert.equal(legs[0].transferGroupId,legs[1].transferGroupId);assert.deepEqual(legs.map(t=>cent(t.amount)),[1234,1234]);assert.equal(new Set(legs.map(t=>t.accountId)).size,2);
 await go("/plan/pasivos");assert.equal(await p.locator(".simple.s-v3-layout").count(),1);assert.equal(await p.locator(".pat-credit-inspector,.pat-credit-grid,.ph-workflow").count(),0);
 assert.equal((await getModel()).txns.length,3);assert.deepEqual(errors,[]);
 console.log("PASS",cycle,width,"exact 100.01, partial 20.17, current-only adjustment, end-month next cycle, transfer pair and cross-layout");
 await context.close();
}
// The trace reuses the engine even when signed legacy rows cancel out.
for(const count of [360,4000]){
 const lines=Array.from({length:200},(_,i)=>({id:i+1,group:"fijo",name:"Cubierto "+i,monthlyAmount:100,week:i%2?1:null,sortOrder:i}));
 const items=Array.from({length:count},(_,i)=>({id:i+1,week:1,section:["fijo","variable","ahorro","deuda"][i%4],name:i%2?"Sin línea "+(i%100):"Cubierto "+(i%200),amount:(i%3?1:-1)/100}));
 const state={budget:{fijo:{lines}}};
 const snapshot=JSON.stringify({state,items});
 const expected=assignToBudget(lines,items).budgetUnplanned.total;
 const t0=performance.now(),actual=semanaSinLinea(state,items);
 const elapsed=performance.now()-t0;
 assert.equal(actual.total,expected);
 assert.equal(actual.rows.length,count/2);
 assert.deepEqual(actual.rows.map(t=>t.id),items.filter((_,i)=>i%2).map(t=>t.id));
 assert.equal(JSON.stringify({state,items}),snapshot,"read-only at scale");
 console.log("PASS semana trace scale",count,Math.round(elapsed)+"ms");
}
{
 const items=[{id:1,name:"Cancelado",week:1,section:"variable",amount:.01},{id:2,name:"Cancelado",week:1,section:"variable",amount:-.01}];
 assert.deepEqual(semanaSinLinea({budget:{}},items),{rows:items,total:0},"dos movimientos sin línea pueden sumar cero");
}
// Budget trace: two legitimate identical expenses, a reviewed duplicate,
// a matching line in another group, and weekly-only budget outside this week.
for(const [width,route,daily] of [[320,"simple","actual"],[390,"simple","v3"],[430,"classic","actual"]]){
 const today=new Date("2026-12-20T12:00:00"),model=seedToModel(initialData(today));
 const month=model.months[0];
 model.accounts=[{id:101,name:"Cuenta de prueba",kind:"banco",openingBalance:300,sortOrder:1}];
 model.budgetLines=[
  {id:501,name:"Mensual",group:"variable",monthlyAmount:100,week:null,sortOrder:1},
  {id:502,name:"Cubierto cruzado",group:"deuda",monthlyAmount:100,week:null,sortOrder:2},
  {id:503,name:"Solo otra semana",group:"variable",monthlyAmount:100,week:2,sortOrder:3},
  {id:504,name:"Otro ingreso",group:"ingreso",monthlyAmount:100,week:null,sortOrder:4},
  {id:505,name:"Esta semana",group:"variable",monthlyAmount:10,week:1,sortOrder:5},
 ];
 const row=(id,name,amount,section="variable",week=1,extra={})=>({id,name,amount,section,week,monthId:month.id,date:week===1?"2026-12-05":"2026-12-12",accountId:101,paid:1,sortOrder:id,...extra});
 model.txns=[
  row(1,"Dos gastos legítimos",.01),row(2,"Dos gastos legítimos",.01),
  row(3,"Solo otra semana",5.07),row(4,"Solo otra semana",2.01,"variable",2),
  row(5,"Mensual",9.11),row(6,"Cubierto cruzado",2.34),row(7,"Esta semana",4.56),
  row(8,"Ingreso",100,"ingreso"),row(9,"Transferencia",99,"variable",1,{transferGroupId:900,transferLeg:"out"}),
  row(10,"Revisado",1.03),row(11,"Revisado",1.03),
  row(12,"Otro ingreso",.01),row(13,"Ahorro sin línea",.02,"ahorro"),
  row(14,"Deuda sin línea",.03,"deuda"),
 ];
 model.settings.reconciliationReviews={"00000000-0000-4000-8000-000000000001":{action:"exclude",ids:[10,11],keepId:10,excludeId:11,key:pairKey(model.txns[9],model.txns[10]),reason:"Recibo repetido",at:today.toISOString()}};
 const computed=compute(model,today);
 assert.equal(computed.reconciliationExclusions[0].status,"active");
 const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});
 await context.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await context.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(12000);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));}},{model,key,daily});
 try{
  const weekBase=route==="simple"?"/plan/mes/":"/mes/";
  await p.goto(base+weekBase+month.id+"/semana/1");
  const region=p.getByRole("region",{name:"Movimientos sin línea de presupuesto"});
  await region.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.match(await region.locator("summary").innerText(),/7 movimientos/);
  assert.match(await region.locator("summary").innerText(),/\$6\.18/);
  await region.locator("summary").click();
  const ids=await region.getByRole("link",{name:/Editar movimiento/}).evaluateAll(links=>links.map(a=>Number(a.getAttribute("href").split("#mov-")[1])));
  assert.deepEqual(ids,[1,2,3,10,12,13,14],"los dos gastos legítimos cuentan por separado; el excluido, ingreso, transferencia, otra semana y cubiertos no salen");
  const text=await region.innerText();assert.match(text,/\$0\.01/);
  const touch=await region.locator("summary,a").evaluateAll(els=>els.every(el=>el.getBoundingClientRect().height>=44));
  assert.ok(touch,"acciones de al menos 44 px");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"sin desborde horizontal");
  const budget=region.getByRole("link",{name:"Revisar límites"});
  assert.match(await budget.getAttribute("href"),/presupuesto(?:\/completo)?\/1$/);
  await budget.click();
  const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});
  await indicators.waitFor();assert.match(await indicators.innerText(),/Semana 1/);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"la revisión de límites no escribe datos");
  await p.goto(base+weekBase+month.id+"/semana/1");
  await region.locator("summary").click();
  await region.getByRole("link",{name:/Editar movimiento.*Dos gastos legítimos/}).first().click();
  await p.locator("#mov-1").waitFor();
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"traza y navegación no escriben datos");
  await p.goto(base+weekBase+month.id+"/semana/2");
  await p.getByRole("region",{name:"Totales de la semana"}).waitFor();
  assert.equal(await p.getByRole("region",{name:"Movimientos sin línea de presupuesto"}).count(),0,"no confunde línea de otra semana");
  assert.deepEqual(errors,[]);
  console.log("PASS semana sin línea",width,route,"7 registros, $6.18, revisión, enlaces y solo lectura");
 }finally{await context.close();}
}

// Calendar navigation preserves the explicit history/plan when both exist.
{
 const feb={id:11,year:2028,month:2,kind:"history"},march={id:12,year:2028,month:3,kind:"history"},plan={id:13,year:2028,month:3,kind:"plan"};
 assert.equal(shiftedLedgerDayHref([feb,march,plan],feb,"2028-02-29",1),"#/mes/12/dia/2028-03-01");
 assert.equal(ledgerDayHref([feb,march,plan],plan,"2028-03-03"),"#/mes/13/dia/2028-03-03");
 assert.equal(ledgerDayHref([feb,march,plan],feb,"2028-02-30"),null);
 assert.equal(shiftedLedgerDayHref([feb,march],march,"2028-03-31",1),null);
 assert.equal(adjacentLedgerWeek([feb,march,plan],feb,{from:"2028-02-22",to:"2028-02-29"},1).href,"#/mes/12/semana/1");
 assert.equal(adjacentLedgerWeek([feb,march,plan],march,{from:"2028-03-01",to:"2028-03-07"},-1).href,"#/mes/11/semana/4");
 assert.equal(adjacentLedgerWeek([feb,march],march,{from:"2028-03-22",to:"2028-03-31"},1),null);
}
// Crossing month boundaries must follow the calendar, not the old month id.
for(const [width,prefix] of [[320,"/plan/mes"],[390,"/plan/mes"],[430,"/plan/mes"],[1280,"/mes"]]){
 const today=new Date("2026-12-27T12:00:00"),fixture=seedToModel(initialData(today));
 const dec=fixture.months[0],jan=fixture.months[1];fixture.months=fixture.months.slice(0,2);
 fixture.txns=[{id:881,monthId:dec.id,week:4,section:"variable",name:"Fin de diciembre QA",amount:0.01,date:"2026-12-31",sortOrder:1},{id:882,monthId:jan.id,week:1,section:"variable",name:"Inicio de enero QA",amount:75.03,date:"2027-01-01",sortOrder:2}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(10000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"actual":"v3",full:"actual"}));}},{fixture,key,width});
  const route=(m,d)=>prefix+"/"+m.id+"/dia/"+d;
  await p.goto(base+route(dec,"2026-12-31"));
  const next=p.getByRole("link",{name:"Día siguiente",exact:true});await next.waitFor();
  assert.equal(await next.getAttribute("href"),"#"+route(jan,"2027-01-01"),"next day selects January ledger");
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await next.click();await p.waitForURL(url=>url.hash==="#"+route(jan,"2027-01-01"));
  const totals=prefix.startsWith("/plan")?p.getByRole("region",{name:"Totales del día"}):p.locator('.ops-strip[aria-label="Totales del día"]');await totals.waitFor();assert.match(await totals.innerText(),/\$75\.03/);
  const prev=p.getByRole("link",{name:"Día anterior",exact:true});assert.equal(await prev.getAttribute("href"),"#"+route(dec,"2026-12-31"));
  const nav=p.locator(prefix.startsWith("/plan")?".s-mes-bar":".ledger-day-nav");
  await nav.getByRole("link",{name:"Hoy",exact:true}).click();await p.waitForURL(url=>url.hash==="#"+route(dec,"2026-12-27"));
  const input=nav.locator('input[type="date"]');
  await input.fill("2027-01-01");await p.waitForURL(url=>url.hash==="#"+route(jan,"2027-01-01"));
  await input.fill("2027-02-01");await p.getByText(/No hay un mes creado para esa fecha/).waitFor();
  assert.equal(new URL(p.url()).hash,"#"+route(jan,"2027-01-01"),"missing month keeps previous ledger");
  assert.equal(await input.inputValue(),"2027-01-01");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"navigation is read-only");
  const weekly=(m,w)=>prefix+"/"+m.id+"/semana/"+w;
  await p.goto(base+weekly(dec,4));
  const nextWeek=p.getByRole("link",{name:/^Semana siguiente/});await nextWeek.waitFor();
  assert.equal(await nextWeek.getAttribute("href"),"#"+weekly(jan,1),"week 4 crosses to January week 1");
  await nextWeek.click();await p.waitForURL(url=>url.hash==="#"+weekly(jan,1));
  const weekTotals=p.getByRole("region",{name:"Totales de la semana"});await weekTotals.waitFor();
  assert.match(await weekTotals.innerText(),/\$75\.03/);
  const dateField=prefix.startsWith("/plan")?p.locator('form input[type="date"]').first():p.locator('form.add-form input[type="date"]');
  assert.equal(await dateField.inputValue(),"2027-01-01","capture date defaults to the displayed week");
  const todayWeekLink=p.getByRole("navigation",{name:"Otras semanas"}).getByRole("link",{name:/^Hoy/});
  assert.equal(await todayWeekLink.getAttribute("href"),"#"+route(dec,"2026-12-27"));
  const prevWeek=p.getByRole("link",{name:/^Semana anterior/});
  assert.equal(await prevWeek.getAttribute("href"),"#"+weekly(dec,4));
  // The previous ledger must remain read-only, including if a draft is discarded.
  const capture=prefix.startsWith("/plan")?p.getByRole("region",{name:"Agregar a la semana"}):p.locator("form.add-form");
  const amount=capture.getByRole("textbox",{name:"Monto",exact:true});
  await amount.fill("7.25");
  await Promise.all([p.waitForEvent("dialog").then(d=>{assert.match(d.message(),/cambios sin guardar/);return d.dismiss();}),prevWeek.click()]);
  await p.waitForURL(url=>url.hash==="#"+weekly(jan,1));
  assert.equal(await amount.inputValue(),"7.25");
  await Promise.all([p.waitForEvent("dialog").then(d=>{assert.match(d.message(),/cambios sin guardar/);return d.accept();}),prevWeek.click()]);
  await p.waitForURL(url=>url.hash==="#"+weekly(dec,4));
  assert.equal(await amount.inputValue(),"");
  assert.equal(await dateField.inputValue(),"2026-12-27");
  assert.match(await weekTotals.innerText(),/\$0\.01/);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await p.goto(base+weekly(jan,4));
  const absent=p.getByRole("link",{name:/^No hay semana siguiente/});
  if(await absent.count()) assert.equal(await absent.getAttribute("href"),null);
  else assert.equal(await p.getByRole("link",{name:/^Semana siguiente/}).count(),0);
  assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  console.log("PASS navegación diaria y semanal cambia mes, Hoy, selector y mes ausente",width,prefix);
 }finally{await cx.close();}
}
// Daily and weekly totals use the same numeric-cent and transfer rules as Mes.
for (const [width, daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]) {
 const today=new Date("2026-12-27T12:00:00"),fixture=seedToModel(initialData(today));
 const month=fixture.months[0],date="2026-12-27";
 const txn=(id,section,name,amount,extra={})=>({id,monthId:month.id,week:4,section,name,amount,date,sortOrder:id,paid:1,...extra});
 fixture.txns=[
   txn(901,"ingreso","Sueldo QA",100.01), txn(902,"variable","Gasto QA",5.03),
   txn(903,"variable","Importe texto QA","80.01"),
   txn(904,"ingreso","Transferencia legacy QA",25.02,{transfer_group_id:123}),
   txn(905,"variable","Subcentavo A QA",.005),txn(906,"variable","Subcentavo B QA",.005),
 ];
 fixture.budgetLines=[{id:701,group:"variable",name:"Límite texto QA",monthlyAmount:"80.01",sortOrder:1}];
 fixture.txns.push(txn(907,"fijo","Renta QA",3.02,{week:1,date:"2026-12-02"}),
    txn(908,"fijo","Monto fijo por revisar QA","80.01",{week:1,date:"2026-12-02"}),
    txn(909,"fijo","Transferencia fijo legacy QA",25.02,{week:1,date:"2026-12-02",transfer_group_id:124}));
 const state=compute(fixture,today),week=state.ledger.find(r=>r.month.id===month.id).weeks.find(w=>w.week===4);
 assert.equal(week.ingreso,100.01);assert.equal(week.spent,5.05);assert.equal(week.flow,94.96);
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try {
   await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
   const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
   await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
   await p.goto(base+"/plan/mes/"+month.id+"/dia/"+date);
   const totals=p.getByRole("region",{name:"Totales del día"});await totals.waitFor();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   assert.equal(await totals.locator(".s-hero-number").innerText(),"$94.96","Día debe coincidir con el motor de Mes");
   assert.match(await totals.innerText(),/1 importe no numérico o sin monto no incluido/);assert.match(await totals.innerText(),/2 importes legados requieren revisión/);
   assert.equal(await p.getByRole("region",{name:"Movimientos del día"}).locator(".s-mes-block.is-variable .s-mes-block-head span").innerText(),"$5.05","subtotal de filas usa los mismos centavos");
   await p.getByRole("link",{name:"Ver semana 4"}).click();
   const weekly=p.getByRole("region",{name:"Totales de la semana"});await weekly.waitFor();
   assert.equal(await weekly.locator(".s-hero-number").innerText(),"$94.96");
   assert.match(await weekly.locator(".s-eyebrow").innerText(),/provisional/i);
   assert.equal(await p.getByRole("region",{name:"Movimientos de la semana"}).locator(".s-mes-block.is-variable .s-mes-block-head span").innerText(),"$5.05");
   const weeklyList=p.getByRole("region",{name:"Movimientos de la semana"});
   await weeklyList.getByRole("button",{name:"Transferencias",exact:true}).click();
   assert.equal(await weeklyList.getByText("Transferencia legacy QA",{exact:true}).count(),1);
   assert.equal(await weeklyList.getByText("Sueldo QA",{exact:true}).count(),0);
   await p.goto(base+"/plan/mes/"+month.id);
   const monthly=p.getByRole("region",{name:"Totales del mes"});await monthly.waitFor();
   assert.equal(await monthly.locator(".s-hero-number").innerText(),"$91.94");
   assert.match(await monthly.locator(".s-eyebrow").innerText(),/provisional/i);
   assert.match(await monthly.locator(".s-mes-paid").innerText(),/2 de 2[\s\S]*\$3\.02 de \$3\.02/);
   assert.match(await monthly.innerText(),/2 importes no numéricos o sin monto no incluidos/);
   const list=p.getByRole("region",{name:"Registro de movimientos"});
   const w4=list.getByRole("region",{name:"Semana 4"});
   assert.equal(await w4.locator(".s-mes-block.is-variable .s-mes-block-head span").innerText(),"$5.05");
   const plan=p.locator(".s-mes-plan li").filter({hasText:"Límite texto QA"});
   assert.match(await plan.innerText(),/Monto por confirmar/i);
   assert.equal(await plan.locator(".s-bar").count(),0);
   await list.getByRole("button",{name:"Transferencias",exact:true}).click();
   assert.equal(await list.getByText("Transferencia legacy QA",{exact:true}).count(),1);
   assert.equal(await list.getByText("Transferencia fijo legacy QA",{exact:true}).count(),1);
   assert.equal(await list.locator(".s-mes-block.is-variable").count(),0);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS semana y día centavos, legacy y transferencias",width,daily);
 }finally{await cx.close();}
}
console.log("PASS weekly workflow 8 calendar/viewport cases");

// Literal amount entry on the new Semana/Día forms cannot invent money.
for(const [daily,width,view] of [["actual",320,"semana"],["v3",390,"dia"],["actual",430,"dia"],["v3",390,"semana"]]){
 const now=new Date("2026-12-29T12:00:00"),model=seedToModel(initialData(now));
 model.txns=[];model.debts=[];model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
 const month=model.months.find(m=>m.year===2026&&m.month===12&&m.kind==="plan");
 const origin=process.env.WEEK_RAW_ORIGIN||"http://127.0.0.1:4173",root=origin+"/panel-financiero/";
 const cx=await browser.newContext({viewport:{width,height:844},hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,model,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,model,daily});
 const path="/plan/mes/"+month.id+(view==="semana"?"/semana/4":"/dia/2026-12-29");
 await p.goto(root+"#"+path);
 const capture=p.getByRole("region",{name:view==="semana"?"Agregar a la semana":"Agregar al día",exact:true});await capture.waitFor();
 const amount=capture.getByRole("textbox",{name:"Monto",exact:true}),submit=capture.getByRole("button",{name:"Agregar",exact:true});
 await capture.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 for(const raw of ["-15","1e3","abc13","$15","1.234"]){
  await amount.fill(raw);assert.equal(await amount.inputValue(),raw,"literal input is not a new amount");
  await submit.click();const alert=capture.getByRole("alert");await alert.waitFor();
  assert.equal(await amount.getAttribute("aria-invalid"),"true");assert.equal(await amount.getAttribute("aria-describedby"),await alert.getAttribute("id"));
  assert.equal(await amount.evaluate(el=>document.activeElement===el),true);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  if(raw==="1.234"&&width===320){await p.evaluate(()=>document.documentElement.style.fontSize="200%");assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.evaluate(()=>document.documentElement.style.fontSize="");}
 }
 await amount.fill("12,34");await submit.click();await capture.getByRole("status").getByText(/Agregado:.*\$12\.34/).waitFor();
 let after=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));
 assert.equal(after.txns.length,1);assert.equal(after.txns[0].amount,12.34);assert.equal(after.txns[0].accountId,1);
 await capture.getByRole("textbox",{name:"Monto",exact:true}).fill("");await submit.click();await capture.getByRole("status").getByText(/sin monto/).waitFor();
 after=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));assert.equal(after.txns.length,2);assert.equal(after.txns[1].amount,null,"unknown amount remains null");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
 await cx.close();console.log("PASS raw Semana/Día amount, no writes on error, known cents and unknown null",daily,width,view);
}
// Classic Mes: the four week links retain both their titles and civil dates
// at 200% text, with navigation and exact model unchanged.
const zoomRaw=initialData(new Date(2027,0,15,12)),zoomFirst=zoomRaw.months[0];
const zoomPrefix=`${zoomFirst.year}-${String(zoomFirst.month).padStart(2,"0")}`,zoomToday=zoomPrefix+"-15";
const zoomModel=seedToModel(zoomRaw),zoomMonthId=zoomModel.months[0].id;
 for(const [width,font] of [[320,200],[390,200],[430,200],[320,100],[390,100],[1280,100]]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/panel-financiero/")?r.continue():r.abort());
   const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(8000);await p.clock.setFixedTime(new Date(zoomToday+"T12:00:00"));
   await p.addInitScript(({key,model,font})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font+"%",{once:true});},{key,model:zoomModel,font});
   await p.goto(base+"/mes/"+zoomMonthId);const nav=p.getByRole("navigation",{name:"Vistas del mes"});await nav.waitFor();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const links=nav.getByRole("link",{name:/^Semana /});assert.equal(await links.count(),4);
   const metrics=await links.evaluateAll(els=>els.map(el=>({text:el.innerText,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,client:el.clientWidth,scroll:el.scrollWidth,href:el.getAttribute("href")})));
   assert.ok(metrics.every(x=>x.scroll<=x.client+1&&x.height>=43.5&&x.width>=43.5),"week title and date must both fit");
   for(let i=0;i<4;i++){const link=nav.getByRole("link",{name:new RegExp("^Semana "+(i+1))});await link.click();await p.waitForURL("**/semana/"+(i+1));await p.getByRole("navigation",{name:"Otras semanas"}).waitFor();await p.goBack();await nav.waitFor();}
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS week labels",width,font);
  }finally{await c.close();}
 }

}finally{await browser.close();}
