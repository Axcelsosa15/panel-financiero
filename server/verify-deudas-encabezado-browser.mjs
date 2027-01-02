// Encabezado de Deudas vivo (26 dic 2026), en el navegador: Modo diario y
// diseño nuevo, en 320, 390 y 1280 px. Tocar una tarjeta cambia la estrategia
// y Deshacer vuelve; un atajo cambia el pago extra; nada se sale de la
// pantalla; todo se toca con 44 px; las tarjetas van una por fila en el
// teléfono; con «reducir movimiento» no se anima nada.
import "./browserFailureAnnotation.mjs";
import {waitForHouseholdOpen,waitForPageState} from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";

const raw=initialData();raw.settings.householdName="Hogar QA";
raw.debts=[["Carro QA",18500,.24,520],["Tarjeta QA",484,.29,35],["Tienda QA",82,.36,12],["Préstamo QA",7900,.06,90]].map(([name,b,apr,min],i)=>({name,currentBalance:b,originalBalance:b,apr,minPayment:min,dueDay:5+i,sortOrder:i+1}));
raw.settings.strategy="Bola de nieve";raw.settings.extraPayment=null;
const model=seedToModel(raw);
const month=model.months.find(m=>m.kind==="plan")||model.months[0];
const today=`${month.year}-${String(month.month).padStart(2,"0")}-15`;
const key="panel-financiero-model-v1";
const origin=process.env.DEBT_BROWSER_ORIGIN || "http://127.0.0.1:4173/";
const base=origin+"panel-financiero/#";
mkdirSync("qa-screenshots",{recursive:true});

const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const daily of ["v3","actual"])for(const [width,height,reducedMotion] of [[320,700,"no-preference"],[390,844,"no-preference"],[1280,900,"no-preference"],[390,844,"reduce"]]){
 const label=`${daily} ${width} ${reducedMotion}`;
 const movil=width<700;
 const cx=await browser.newContext({viewport:{width,height},isMobile:movil,hasTouch:movil,serviceWorkers:"block",reducedMotion});
 await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date(today+"T12:00:00"));
 const errores=[];p.on("pageerror",e=>errores.push(e.message));
 await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model,key,daily});
 const ajustes=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings,key);
 await p.goto(base+"/plan/pasivos");
 const heroe=p.getByRole("region",{name:"Resumen de deudas"});
 const avalancha=heroe.getByRole("button",{name:/^Avalancha/});
 await avalancha.waitFor();
 assert.equal(await heroe.getByRole("button",{name:/^Bola de nieve · la tuya/}).getAttribute("aria-pressed"),"true",label);
 assert.equal(await heroe.getByRole("button",{name:/^Híbrida/}).getAttribute("aria-pressed"),"false",label+": Híbrida seleccionable");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale");

 // Lo que se toca mide al menos 44 px de alto.
 const bajos=await heroe.evaluate(h=>[...h.querySelectorAll("button, select, input, a")].filter(e=>e.offsetParent).map(e=>({t:(e.innerText||e.getAttribute("aria-label")||"").trim().slice(0,30),h:e.getBoundingClientRect().height})).filter(x=>x.h<43.5));
 assert.deepEqual(bajos,[],label+": todo se toca con 44 px");

 // En el teléfono las tarjetas van una por fila; en computadora, las tres en una.
 const filas=await heroe.locator(".s-deudas-estrategias > li").evaluateAll(li=>new Set(li.map(e=>Math.round(e.getBoundingClientRect().top))).size);
 assert.equal(filas,movil?3:1,label+": acomodo de las tarjetas");

 // Las barras usan transform y la de la tuya es la más corta o igual.
 const barras=await heroe.locator(".s-deudas-barra").evaluateAll(b=>b.map(e=>getComputedStyle(e,"::after").transform));
 assert.equal(barras.length,3,label);assert.ok(barras.every(t=>t.startsWith("matrix")),label+": barras con transform");

 const transicion=await avalancha.evaluate(e=>getComputedStyle(e.closest("li")).transitionProperty);
 if(reducedMotion==="reduce")assert.equal(transicion,"none",label+": quieto con reducir movimiento");else assert.match(transicion,/background-color/,label);

 // P19-7: Híbrida es elegible, no solo una vista comparativa. Persistir
 // cambia únicamente estrategia, nunca los movimientos ni las deudas.
 const datos=()=>p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));return {txns:m.txns,debts:m.debts};},key);
 const beforeHybrid=await datos();
 const hybrid=heroe.getByRole("button",{name:/^Híbrida/});
 await (movil?hybrid.tap():hybrid.click());
 await heroe.getByRole("button",{name:/^Híbrida · la tuya/}).waitFor();
 assert.equal((await ajustes()).strategy,"Híbrida",label);
 assert.equal(await heroe.getByLabel("Tu estrategia").inputValue(),"Híbrida");
 assert.equal(await hybrid.getAttribute("aria-pressed"),"true");
 assert.match(await p.getByRole("region",{name:"Qué pagar primero"}).innerText(),/Híbrida[\s\S]*primero el saldo más chico; luego, el APR más alto/);
 assert.doesNotMatch(await heroe.innerText(), /Híbrida empieza por la deuda más pequeña/, label+": regla Híbrida solo junto a su orden, no repetida en el héroe");
 assert.match(await p.getByRole("region",{name:"Qué pagar primero"}).innerText(), /Se recalcula si cambian los saldos/);
 assert.deepEqual(await datos(),beforeHybrid);
 await p.reload();await hybrid.waitFor();
 assert.equal(await hybrid.getAttribute("aria-pressed"),"true");
 await p.goto(base+"/plan/simulador");
 const sim=p.locator(".simulador-tower");await sim.waitFor();
 assert.equal(await sim.getByLabel("Estrategia",{exact:true}).inputValue(),"Híbrida");
 assert.equal(await sim.locator(".debt-exit").getByRole("button",{name:"Híbrida",exact:true}).getAttribute("aria-pressed"),"true");
 assert.deepEqual(await datos(),beforeHybrid);
 await p.goto(base+"/plan/pasivos");await hybrid.waitFor();
 assert.equal(await hybrid.getAttribute("aria-pressed"),"true");
 if(width===390||width===1280)await heroe.screenshot({path:`qa-screenshots/p19-hibrida-${daily}-${width}-${reducedMotion}.png`});
 const nieve=heroe.getByRole("button",{name:/^Bola de nieve/});await (movil?nieve.tap():nieve.click());
 await heroe.getByRole("button",{name:/^Bola de nieve · la tuya/}).waitFor();
 assert.deepEqual(await datos(),beforeHybrid);

 // Tocar Avalancha la elige, dice el antes y el después, y Deshacer vuelve.
 const libre=()=>heroe.locator(".s-deudas-num").nth(2).innerText(),antes=await libre();
 await (movil?avalancha.tap():avalancha.click());
 const deshacer=heroe.getByRole("button",{name:"Deshacer",exact:true});await deshacer.waitFor();
 if(movil)await waitForPageState(p,()=>{const e=document.querySelector(".s-deudas-cambio button"),r=e?.getBoundingClientRect(),nav=document.querySelector(".s-flows-bottom")?.getBoundingClientRect(),header=document.querySelector(".s-top")?.getBoundingClientRect();return r&&r.top>=(header?.bottom||0)&&r.bottom<=(nav?.top||innerHeight);},undefined,10000);
 assert.equal((await ajustes()).strategy,"Avalancha",label);
 assert.equal(await heroe.getByRole("button",{name:/^Avalancha · la tuya/}).getAttribute("aria-pressed"),"true",label);
 assert.equal((await heroe.getByRole("status").innerText()).trim(),`Guardado: Avalancha · libre en ${await libre()} (antes ${antes})`,label);
 const animacion=await heroe.locator(".s-deudas-num").nth(2).evaluate(e=>getComputedStyle(e).animationName);
 if(reducedMotion==="reduce")assert.equal(animacion,"none",label);
 await (movil?deshacer.tap():deshacer.click());await heroe.getByRole("status").waitFor({state:"detached"});
 assert.equal((await ajustes()).strategy,"Bola de nieve",label+": Deshacer vuelve");

 // Un atajo cambia el pago extra y la línea de impacto lo cuenta.
 assert.match(await heroe.locator(".s-deudas-impacto").innerText(),/Con \$50 de extra al mes quedarías libre/,label);
 const cien=heroe.getByRole("button",{name:"+$100",exact:true});
 await (movil?cien.tap():cien.click());
 await heroe.getByRole("button",{name:"Deshacer",exact:true}).waitFor();
 assert.equal(Number((await ajustes()).extraPayment),100,label);
 assert.equal(await cien.getAttribute("aria-pressed"),"true",label);
 assert.equal(await heroe.getByLabel("Pago extra al mes").inputValue(),"100",label+": el campo muestra el atajo");
 assert.match(await heroe.locator(".s-deudas-impacto").innerText(),/Con tus \$100 de extra quedas libre .* que sin pago extra\./,label);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale con el aviso");
 await heroe.screenshot({path:`qa-screenshots/deudas-encabezado-${daily}-${width}-${reducedMotion}.png`});
 assert.deepEqual(errores,[],label);
 await cx.close();
 console.log("PASS encabezado de Deudas vivo",label);
}
// Both Pasivos experiences must use the same next pending installment and
// preserve a cent. Earlier fully paid creditor and future recorded payment
// are not candidates; navigating to the full view leaves the model untouched.
for(const [daily,width] of [["actual",320],["v3",390],["actual",430]]) {
 const testDate="2026-12-16", data=seedToModel(initialData(new Date(2026,11,16)));
 const mid=data.months.find(row=>row.year===2026&&row.month===12).id;
 data.debts=[
  {id:1,name:"Cubierta QA",currentBalance:500,minPayment:35,apr:.1,dueDay:17,sortOrder:1},
  {id:2,name:"Dividida QA",currentBalance:1000,minPayment:100.05,apr:.2,dueDay:21,sortOrder:2,
   plan:{repeat:false,parts:[{date:"2026-12-18",amount:40.02},{date:"2026-12-21",amount:60.03}]}},
  {id:3,name:"Posterior QA",currentBalance:400,minPayment:25,apr:.1,dueDay:20,sortOrder:3},
  {id:4,name:"Liquidada QA",currentBalance:0,minPayment:10,apr:.1,dueDay:19,sortOrder:4},
 ];
 data.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];data.budgetLines=[];
 data.txns=[["Cubierta QA","2026-12-10",35],["Dividida QA","2026-12-11",40.01],["Dividida QA","2026-12-21",60.03]].map(([name,date,amount],i)=>({id:i+1,monthId:mid,week:2,section:"deuda",name,date,amount,accountId:1,sortOrder:i+1}));
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date(testDate+"T12:00:00-05:00"));
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({data,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(data));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{data,key,daily});
 await p.goto(base+"/plan/pasivos");
 const tile=p.locator(".s-stat").filter({hasText:"Próximo pago pendiente"});await tile.waitFor();
 assert.match(await tile.innerText(),/Dividida QA · \$0\.01/);assert.doesNotMatch(await tile.innerText(),/Cubierta QA|100\.05/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const read=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key), before=await read();
 await p.goto(base+"/deudas");
 const metric=p.locator(".liability-stats > div").filter({hasText:"Próximo pago pendiente"});await metric.waitFor();
 assert.match(await metric.innerText(),/Dividida QA · \$0\.01/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 // Patrimonial uses a separate selected-creditor inspector. Keep the
 // contractual date under its original label, but the pending date must be
 // the same split installment used by the header, even with a future payment.
 await p.evaluate(()=>{const k="panel-financiero-layout-prefs-v1";const prefs=JSON.parse(localStorage.getItem(k));localStorage.setItem(k,JSON.stringify({...prefs,full:"patrimonial"}));});
 await p.reload();
 await p.getByRole("button",{name:"Detalle de Dividida QA",exact:true}).click();
 const inspector=p.getByRole("complementary",{name:"Detalle seleccionado: Dividida QA"});await inspector.waitFor();
 const pending=inspector.locator(".pat-inspector-summary > div").filter({hasText:"Próximo pago pendiente"});
 assert.equal(await pending.locator("b").innerText(),"18/12/2026", "El inspector no confunde la próxima cuota con el vencimiento contractual");
 await p.getByRole("button",{name:"Detalle de Posterior QA",exact:true}).click();
 const later=p.getByRole("complementary",{name:"Detalle seleccionado: Posterior QA"});await later.waitFor();
 assert.equal(await later.locator(".pat-inspector-summary > div").filter({hasText:"Próximo pago pendiente"}).locator("b").innerText(),"20/12/2026","El inspector se limita al acreedor seleccionado");
 await p.getByRole("button",{name:"Detalle de Liquidada QA",exact:true}).click();
 const settled=p.getByRole("complementary",{name:"Detalle seleccionado: Liquidada QA"});await settled.waitFor();
 assert.equal(await settled.locator(".pat-inspector-summary > div").filter({hasText:"Próximo pago pendiente"}).locator("b").innerText(),"—","No inventa un pago pendiente de una deuda liquidada");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(await read(),before);assert.deepEqual(errors,[]);
 await cx.close();console.log("PASS próximo pago pendiente en ambas vistas e inspector patrimonial",daily,width);
}
// A missing APR is not a recorded zero in either Pasivos or Movimientos.
for(const [daily,width] of [["actual",320],["v3",390],["actual",430]]) {
 const data=seedToModel(initialData(new Date(2026,11,16)));
 data.debts=[
  {id:1,name:"APR sin dato QA",currentBalance:100,minPayment:10,apr:null,dueDay:18,sortOrder:1},
  {id:2,name:"APR conocido QA",currentBalance:1,minPayment:1,apr:.06,dueDay:19,sortOrder:2},
  {id:3,name:"APR cero QA",currentBalance:100,minPayment:10,apr:0,dueDay:20,sortOrder:3},
 ];
 data.txns=[];data.budgetLines=[];data.manualPayments=[];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({data,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(data));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{data,key,daily});
 await p.goto(base+"/plan/pasivos");
 const simpleMetric=p.locator(".s-stats").getByText(/Interés al mes \$0\.01 conocidos · por confirmar/);await simpleMetric.waitFor();
 await p.getByRole("button",{name:"Detalle de APR sin dato QA"}).tap();
 const missing=p.getByRole("group",{name:"Detalle de APR sin dato QA"});await missing.getByText("Plazo por confirmar",{exact:true}).waitFor();
 assert.equal(await missing.locator(".s-pas-datos>div").filter({hasText:"Interés al mes"}).locator("dd").innerText(),"Por confirmar");
 await p.getByRole("button",{name:"Detalle de APR cero QA"}).tap();
 const zero=p.getByRole("group",{name:"Detalle de APR cero QA"});
 assert.equal(await zero.locator(".s-pas-datos>div").filter({hasText:"Interés al mes"}).locator("dd").innerText(),"$0.00");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.goto(base+"/deudas");
 await p.locator(".liability-stats>div").filter({hasText:"Interés al mes"}).getByText("$0.01 conocidos · por confirmar",{exact:true}).waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.goto(base+"/detalle");
 await p.locator(".ops-cell").filter({hasText:"Interés / mes"}).getByText("$0.01 conocidos · por confirmar",{exact:true}).waitFor();
 await p.getByText(/Al ritmo de pago actual terminas tus deudas en:/).getByText("Por confirmar",{exact:true}).waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);
 await cx.close();console.log("PASS APR desconocido distinto de cero en Pasivos y Movimientos",daily,width);
}
// The real early payment's attribution is visible and reaches the source row.
for (const [daily,width] of [["actual",320],["v3",390],["actual",430]]) {
 const data=seedToModel(initialData(new Date(2026,11,24)));
 const dec=data.months.find(m=>m.year===2026&&m.month===12);
 data.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
 data.debts=[{id:1,name:"Anticipada QA",currentBalance:500,minPayment:50,apr:.1,dueDay:1,sortOrder:1},{id:2,name:"Futura QA",currentBalance:400,minPayment:50,apr:.1,dueDay:1,sortOrder:2}];
 data.txns=[{id:1,monthId:dec.id,week:1,section:"deuda",name:"Anticipada QA",date:"2026-12-01",amount:50,paid:1,accountId:1,sortOrder:1},{id:2,monthId:dec.id,week:4,section:"deuda",name:"Anticipada QA",date:"2026-12-29",amount:49.99,paid:1,accountId:1,sortOrder:2},{id:3,monthId:dec.id,week:4,section:"deuda",name:"Futura QA",date:"2026-12-31",amount:50,paid:1,accountId:1,sortOrder:3}];
 data.budgetLines=[];data.manualPayments=[];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await cx.newPage();await p.clock.setFixedTime(new Date("2026-12-30T12:00:00-05:00"));
 await p.addInitScript(({data,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(data));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{data,key,daily});
 await p.goto(base+"/plan/pasivos");await p.getByRole("button",{name:"Detalle de Futura QA"}).click();
 assert.equal(await p.getByRole("group",{name:"Detalle de Futura QA"}).getByRole("link",{name:"Ver movimiento →"}).count(),0,"el pago futuro sigue sin confirmar");
 await p.getByRole("button",{name:"Detalle de Anticipada QA"}).click();
 const detail=p.getByRole("group",{name:"Detalle de Anticipada QA"});
 const link=detail.getByRole("link",{name:"Ver movimiento →"});
 await link.waitFor();assert.match(await detail.innerText(),/Pago del 29 dic: \$49\.99 aplicado al vencimiento del 1 ene/);
 assert.equal(await link.getAttribute("href"),`#/plan/mes/${dec.id}#mov-2`);
 assert.ok(await link.evaluate(e=>e.getBoundingClientRect().height>=43.5));
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const stored=await p.evaluate(k=>localStorage.getItem(k),key);
 await link.click();await p.locator("#mov-2").waitFor();
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),stored,"la evidencia es solo lectura");
 await cx.close();console.log("PASS evidencia de pago anticipado",daily,width);
}
// Saldo sugerido: confirmación real explícita, sin aplicar estimaciones de
// deuda legada; el saldo de otra deuda no cambia.
for (const daily of ["actual","v3"]) for (const width of [320,390,430]) {
 const data=seedToModel(initialData(new Date(2026,11,28,12)));
 const dec=data.months.find(m=>m.year===2026&&m.month===12);
 data.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
 data.debts=[
   {id:1,name:"Sin ancla QA",currentBalance:1000,apr:0,minPayment:100,dueDay:28,sortOrder:1},
   {id:2,name:"Con ancla QA",currentBalance:1000,apr:0,minPayment:100,dueDay:28,sortOrder:2,balanceConfirmedAt:"2026-11-30",balanceConfirmedTxnKeys:[],balanceConfirmedPayKeys:[],balanceAnchorEvidence:{balanceCents:100000,interestStart:"2026-11-30"}},
   {id:5,name:"Compartida QA",currentBalance:1000,apr:.24,minPayment:100,dueDay:10,sortOrder:5},
   {id:6,name:"Compartida QA",currentBalance:1000,apr:.24,minPayment:10,dueDay:28,sortOrder:6},
   {id:4,name:"Editada QA",currentBalance:900,apr:0,minPayment:100,dueDay:28,sortOrder:4,balanceConfirmedAt:"2026-12-25",balanceConfirmedTxnKeys:["v2:5|2026-12-20|100","c:10000000000000000000000000000001","c3:10000000000000000000000000000001|2026-12-20|100"],balanceConfirmedPayKeys:[],balanceAnchorEvidence:{balanceCents:90000,interestStart:"2026-11-30",estimated:true}},
   {id:3,name:"Retroactiva QA",currentBalance:900,apr:0,minPayment:100,dueDay:28,sortOrder:3,balanceConfirmedAt:"2026-12-25",balanceConfirmedTxnKeys:["v2:3|2026-12-20|100"],balanceConfirmedPayKeys:[],balanceAnchorEvidence:{balanceCents:90000,interestStart:"2026-11-30"}},
 ];
 data.txns=[
   {id:1,monthId:dec.id,week:3,section:"deuda",name:"Sin ancla QA",date:"2026-12-20",amount:100,accountId:1,sortOrder:1},
   {id:2,monthId:dec.id,week:3,section:"deuda",name:"Con ancla QA",date:"2026-12-20",amount:150,accountId:1,sortOrder:2},
   {id:3,monthId:dec.id,week:3,section:"deuda",name:"Retroactiva QA",date:"2026-12-20",amount:100,accountId:1,sortOrder:3},
   {id:4,monthId:dec.id,week:4,section:"deuda",name:"Retroactiva QA",date:"2026-12-24",amount:50,accountId:1,sortOrder:4},
   {id:5,creationId:"10000000000000000000000000000001",monthId:dec.id,week:3,section:"deuda",name:"Editada QA",date:"2026-12-20",amount:150,accountId:1,sortOrder:5},
   {id:6,monthId:dec.id,week:2,section:"deuda",name:"Compartida QA",date:"2026-12-10",amount:100,accountId:1,sortOrder:6},
 ];
 data.manualPayments=[];data.budgetLines=[];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 try {
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(10000);
  await p.clock.setFixedTime(new Date("2026-12-28T12:00:00-05:00"));
  await p.addInitScript(({data,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(data));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{data,key,daily});
  await p.goto(base+"/plan/pasivos");await waitForHouseholdOpen(p,key);
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const raw=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  await p.getByRole("button",{name:"Detalle de Sin ancla QA"}).tap();
  const old=p.getByRole("group",{name:"Saldo sugerido de Sin ancla QA"});
  await old.waitFor();
  assert.match(await old.innerText(),/sin fecha confirmada/);
  assert.match(await old.getByText("Ajuste sugerido",{exact:true}).locator("..").innerText(),/[-−]\$100\.00/);
  await old.getByText("El saldo guardado no cambia al consultar.",{exact:true}).waitFor();
  assert.equal(await old.getByRole("button",{name:"Usar este saldo"}).count(),0);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"visualizar nunca guarda");
  const confirm=old.getByRole("button",{name:"Confirmar saldo del estado de cuenta"});
  assert.ok((await confirm.boundingBox()).height>=43.5);
  await confirm.tap();
  await confirm.waitFor({state:"detached"});
  assert.equal((await raw()).debts[0].currentBalance,1000);
  assert.equal((await raw()).debts[0].balanceConfirmedAt,"2026-12-28");
  await p.getByRole("button",{name:"Detalle de Con ancla QA"}).tap();
  const checked=p.getByRole("group",{name:"Saldo sugerido de Con ancla QA"});
  await checked.waitFor();assert.match(await checked.innerText(),/Saldo sugerido[\s\S]*\$850\.00/);
  const apply=checked.getByRole("button",{name:"Usar este saldo"});assert.ok((await apply.boundingBox()).height>=43.5);
  assert.equal((await raw()).debts[1].currentBalance,1000);
  await apply.tap();await apply.waitFor({state:"detached"});
  assert.equal((await raw()).debts[1].currentBalance,850);
  const saldoTrasPago=p.getByRole("group",{name:"Detalle de Con ancla QA"}).locator("dl > div").filter({hasText:"Saldo tras pagos"});
  assert.match(await saldoTrasPago.innerText(),/Saldo tras pagos[\s\S]*\$850/);
  assert.doesNotMatch(await saldoTrasPago.innerText(),/\$700/);
  assert.equal((await raw()).debts[0].currentBalance,1000);
  assert.equal((await raw()).txns.length,6);
  const beforeRetro=await p.evaluate(k=>localStorage.getItem(k),key);
  await p.getByRole("button",{name:"Detalle de Retroactiva QA"}).tap();
  const retro=p.getByRole("group",{name:"Detalle de Retroactiva QA"});
  await retro.getByText(/No se puede confirmar el cálculo/).waitFor();
  assert.equal(await retro.getByRole("button",{name:"Usar este saldo"}).count(),0);
  const reconfirm=retro.getByRole("button",{name:"Confirmar saldo del estado de cuenta"});
  assert.ok((await reconfirm.boundingBox()).height>=43.5);
  const retroSaldo=retro.locator("dl > div").filter({hasText:"Saldo tras pagos"});
  assert.match(await retroSaldo.innerText(),/Saldo tras pagos[\s\S]*—/);
  assert.equal((await raw()).debts.find(d=>d.id===3).currentBalance,900);
  assert.equal((await raw()).txns[3].amount,50);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),beforeRetro,"visitar el caso retroactivo no modifica datos");
  await p.getByRole("button",{name:"Detalle de Editada QA"}).tap();
  const edited=p.getByRole("group",{name:"Detalle de Editada QA"});
  await edited.getByText(/No se puede confirmar el cálculo/).waitFor();
  assert.equal(await edited.getByRole("button",{name:"Usar este saldo"}).count(),0);
  assert.match(await edited.locator("dl > div").filter({hasText:"Saldo tras pagos"}).innerText(),/Saldo tras pagos[\s\S]*—/);
  assert.equal((await raw()).debts.find(d=>d.id===4).currentBalance,900);
  assert.equal((await raw()).txns.find(t=>t.id===5).amount,150);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),beforeRetro);
  const shared=p.getByRole("region",{name:"Intereses estimados"}).getByRole("listitem").filter({hasText:"Compartida QA"});
  assert.equal(await shared.count(),2);
  assert.equal(await shared.getByText("Cobertura del interés por confirmar",{exact:true}).count(),2);
  assert.equal(await shared.getByText("No cubre el interés",{exact:true}).count(),0);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),daily+" "+width);
  assert.deepEqual(errors,[]);
 } finally { await cx.close(); }
 console.log("PASS saldo sugerido explícito y al centavo",daily,width);
}
// AUD-001: the native header and a hypothetical extra payment use the
// already-computed effective balance, not the statement's stored balance.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const date=new Date("2026-12-22T12:00:00-05:00"),fixture=seedToModel(initialData(date));
 const m=fixture.months.find(row=>row.year===2026&&row.month===12);
 fixture.settings={...fixture.settings,monthChoice:m.label,strategy:"Avalancha",extraPayment:0};
 fixture.debts=[{id:1,name:"Visa QA",currentBalance:1000,apr:.2,minPayment:50,dueDay:20,sortOrder:1}];
 fixture.txns=[{id:1,monthId:m.id,week:3,section:"deuda",name:"Visa QA",amount:900,date:"2026-12-20",accountId:null,sortOrder:1}];
 const key="panel-financiero-model-v1";
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try {
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(date);p.setDefaultTimeout(10000);
  await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));},{key,fixture,daily});
  await p.goto(base+"/plan/pasivos");const hero=p.locator(".s-deudas-hero");await hero.waitFor();
  assert.match(await hero.locator(".s-deudas-sub").filter({hasText:/meses/}).innerText(),/3 meses/);
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await p.goto(base+"/simulador");const plazo=p.locator('[data-sim-metric="plazo"] .ops-value');await plazo.waitFor();
  assert.equal(await plazo.innerText(),"3 meses");
  await p.getByLabel("Pago extra mensual",{exact:true}).fill("25");
  await plazo.filter({hasText:"2 meses"}).waitFor();
  assert.equal(await plazo.innerText(),"2 meses","draft extra starts at $100, not the stored $1000");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"draft projection never rewrites debt");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS actual header and draft projection after recorded debt payment",width,daily);
 }finally{await cx.close();}
}
// The same dated statement remains $100 after midnight on a new month even
// when another ledger is selected. A legacy balance is explicitly provisional.
{
 const {stampBalanceAnchor}=await import("../src/debtBalanceAnchor.js");
 for(const [width,daily,selected] of [[320,"v3","dec"],[390,"actual","jan"],[430,"v3","auto"]])for(const anchored of [true,false]){
  const date=new Date("2027-01-05T12:00:00-05:00"),fixture=seedToModel(initialData(new Date("2026-12-01T12:00:00-05:00")));
  const [dec,jan]=fixture.months;
  fixture.settings={...fixture.settings,monthChoice:selected==="dec"?dec.label:selected==="jan"?jan.label:"AUTO",strategy:"Avalancha",extraPayment:0};
  fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:2000,sortOrder:1}];
  fixture.debts=[{id:1,name:"Visa QA",currentBalance:1000,apr:.2,minPayment:50,dueDay:20,sortOrder:1}];
  if(anchored)stampBalanceAnchor(fixture.debts[0],fixture,"2026-12-01");
  fixture.txns=[{id:1,creationId:"a".repeat(32),monthId:dec.id,week:3,section:"deuda",name:"Visa QA",amount:900,date:"2026-12-20",accountId:1,sortOrder:1}];
  if(!anchored)fixture.txns.push({id:2,creationId:"b".repeat(32),monthId:jan.id,week:1,section:"deuda",name:"Visa QA",amount:50,date:"2027-01-05",accountId:1,sortOrder:2});
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(date);p.setDefaultTimeout(10000);
   await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));},{key,fixture,daily});
   await p.goto(base+"/plan/pasivos");const hero=p.locator(".s-deudas-hero");await hero.waitFor();await waitForHouseholdOpen(p,key);
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   assert.match(await hero.locator(".is-total").innerText(),anchored?/\$100(?:\.00)?\b/:/\$950(?:\.00)?\b/);
   assert.equal(await hero.getByText(anchored?"Plazo estimado":"Plazo provisional",{exact:true}).count(),1);
   await p.getByRole("button",{name:"Detalle de Visa QA"}).tap();
   const detail=p.getByRole("group",{name:"Detalle de Visa QA"}).locator("dl > div").filter({hasText:"Saldo tras pagos"});
   assert.match(await detail.innerText(),anchored?/\$100\b/:/\$950\b[\s\S]*Por confirmar/);
   await p.goto(base+"/simulador");const plazo=p.locator('[data-sim-metric="plazo"]');await plazo.waitFor();
   if(anchored)assert.equal(await plazo.locator(".ops-value").innerText(),"3 meses");
   else assert.match(await plazo.innerText(),/Provisional/);
   await p.goto(base+"/balance");
   const debt=p.locator(".balance-tower .ops-cell").filter({has:p.locator(".ops-label",{hasText:"Pasivos"})});await debt.waitFor();
   assert.equal(await debt.locator(".ops-value").innerText(),anchored?"$100":"$950");
   if(!anchored)assert.match(await p.locator(".balance-data-quality").innerText(),/saldos de deuda por confirmar/);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   if(width===390&&anchored&&process.env.P0_CROSS_SCREENSHOT)await debt.screenshot({path:process.env.P0_CROSS_SCREENSHOT});
   console.log("PASS cross-month debt evidence",width,selected,anchored?"statement":"legacy provisional");
  }finally{await cx.close();}
 }
}

// AUD-027: an extraordinary payment can cover this month without the saved
// minimum covering the recurring estimated interest. No financial write.
for(const [width,daily,font] of [[320,"actual",100],[390,"v3",100],[430,"actual",100],[1280,"actual",100],[320,"actual",200],[390,"v3",200],[430,"actual",200]]){
 const date=new Date("2026-12-28T12:00:00-05:00"),data=seedToModel(initialData(date));
 const dec=data.months.find(m=>m.year===2026&&m.month===12);
 data.settings={...data.settings,monthChoice:dec.label};
 data.debts=[{id:1,name:"Abono excepcional QA",currentBalance:1000,originalBalance:1000,apr:.24,minPayment:10,dueDay:20,sortOrder:1}];
 data.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:1000,sortOrder:1}];
 data.txns=[{id:1,monthId:dec.id,week:3,section:"deuda",name:"Abono excepcional QA",date:"2026-12-20",amount:100,accountId:1,sortOrder:1}];data.manualPayments=[];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(date);p.setDefaultTimeout(8000);
  await p.addInitScript(({data,key,daily,font})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(data));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font+"%",{once:true});},{data,key,daily,font});
  await p.goto(base+"/plan/pasivos");await waitForHouseholdOpen(p,key);const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await p.getByRole("button",{name:"Detalle de Abono excepcional QA"}).click();
  const detail=p.getByRole("group",{name:"Saldo sugerido de Abono excepcional QA"});
  await detail.getByText(/Mínimo mensual insuficiente: faltan \$8\.00/).waitFor();
  assert.equal(await detail.getByText(/El pago registrado.*no cubre/).count(),0);
  // At 200% the native debt details, suggestion and editable fields must
  // reflow as a single useful column; keep the normal two-column reading.
  const grids=await p.locator(".s-pas-detalle .s-pas-datos,.s-pas-detalle .s-pas-sugerido dl,.s-pas-detalle .s-pas-campos").evaluateAll(els=>els.map(el=>getComputedStyle(el).gridTemplateColumns.split(/\s+/).filter(x=>parseFloat(x)>1).length));
  assert.deepEqual(grids,font===200||width===320?[1,1,1]:width<700?[2,2,2]:[5,6,6]);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));

  await p.goto(base+"/deudas");
  const card=p.getByRole("region",{name:"Intereses estimados"});
  await card.getByText("Mínimo insuficiente",{exact:true}).waitFor();
  assert.equal(await card.getByText("No cubre el interés",{exact:true}).count(),0);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS AUD-027",width,daily,font+"%","abono y mínimo separados, rejilla legible, no escrituras");
 }finally{await cx.close();}
}

// Extra-payment shortcuts reflow without clipping at 200% text.
for(const [width,daily,font] of [[390,"v3",200],[320,"actual",200],[430,"actual",200],[390,"v3",100],[430,"actual",100]]){
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(new Date(today+"T12:00:00"));p.setDefaultTimeout(8000);
  await p.addInitScript(({model,key,daily,font})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font+"%",{once:true});},{model,key,daily,font});
  await p.goto(base+"/plan/pasivos");await waitForHouseholdOpen(p,key);
  const group=p.getByRole("group",{name:"Probar un pago extra"});await group.waitFor();
  const box=await group.evaluate(el=>({cols:getComputedStyle(el).gridTemplateColumns,buttons:[...el.querySelectorAll("button")].map(b=>({text:b.innerText,client:b.clientWidth,scroll:b.scrollWidth,width:b.getBoundingClientRect().width,height:b.getBoundingClientRect().height}))}));
  assert.ok(box.buttons.every(b=>b.scroll<=b.client+1&&b.width>=43.5&&b.height>=43.5),"all extra-payment controls fit and are at least 44px");
  assert.equal(box.cols.split(/\s+/).length,font===200?2:4,"two rows at enlarged text; keep normal four shortcuts");
  const before=await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));return {txns:m.txns,debts:m.debts};},key);
  const extra=group.getByRole("button",{name:"+$100",exact:true});await extra.tap();
  await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).settings.extraPayment===100,key);
  assert.equal(await extra.getAttribute("aria-pressed"),"true");
  await group.getByRole("button",{name:"Sin extra",exact:true}).tap();
  await p.waitForFunction(k=>!JSON.parse(localStorage.getItem(k)).settings.extraPayment,key);
  assert.deepEqual(await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));return {txns:m.txns,debts:m.debts};},key),before);assert.deepEqual(errors,[]);
  console.log("PASS extras",width,font,"sin desborde, toques y datos intactos");
 }finally{await cx.close();}
}

// Classic shell labels and creditor tools must remain legible at 200%,
 // including the compact 320px viewport where Columnas used to squeeze Filtros.
 const rawClassic=initialData(new Date(2027,0,15,12)),classicFirst=rawClassic.months[0];
 const classicPrefix=`${classicFirst.year}-${String(classicFirst.month).padStart(2,"0")}`,classicDate=classicPrefix+"-03",classicToday=classicPrefix+"-15";
 rawClassic.debts.push({name:"Deuda QA con nombre largo",currentBalance:1500,originalBalance:2000,apr:.16,minPayment:80,dueDay:16,sortOrder:1});
 rawClassic.transactions.push({monthLabel:classicFirst.label,week:1,section:"ingreso",name:"Salario QA",date:classicDate,amount:540,sortOrder:1});
 rawClassic.transactions.push({monthLabel:classicFirst.label,week:1,section:"variable",name:"Comida en el supermercado QA",date:classicDate,amount:25,sortOrder:2});
 rawClassic.budget.push({group:"ingreso",name:"Salario QA",monthlyAmount:2000,sortOrder:1},{group:"fijo",name:"Renta QA",monthlyAmount:600,dueDay:5,sortOrder:2});
 const classicModel=seedToModel(rawClassic);classicModel.accounts.push({id:101,name:"Banco QA",kind:"banco",openingBalance:900,sortOrder:1});
 for(const [width,font] of [[320,200],[390,200],[430,200],[320,100],[390,100],[1280,100]]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
   const p=await c.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(8000);await p.clock.setFixedTime(new Date(classicToday+"T12:00:00"));
   await p.addInitScript(({key,model,font})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font+"%",{once:true});},{key,model:classicModel,font});
   await p.goto(base+"/deudas");
   const label=p.locator(".shell-stat-label").filter({hasText:"Libre de deudas"});await label.waitFor();
   const metric=await label.evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,text:el.innerText}));
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   const scope=p.getByRole("region",{name:"Listado de acreedores",exact:true});await scope.waitFor();
   const filter=scope.getByRole("button",{name:/^Filtros/});
   const config=scope.getByRole("button",{name:/Columnas/});
   let buttons=null;
   if(width<700){
    await filter.waitFor();await filter.evaluate(el=>el.scrollIntoView({block:"center"}));
    buttons=await scope.locator(".credit-filters,.tw-configure").evaluateAll(els=>els.map(el=>({text:el.innerText,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,client:el.clientWidth,scroll:el.scrollWidth})));
   }
   assert.ok(metric.scroll<=metric.client+1,"label must not clip");
   if(buttons){
    assert.ok(buttons.every(x=>x.width>=43.5&&x.height>=43.5&&x.scroll<=x.client+1),"both classic toolbar controls fit and are at least 44px");
    await filter.click();const filterSelect=scope.getByLabel("Filtrar acreedores");await filterSelect.waitFor();await filterSelect.selectOption("overdue");await filterSelect.selectOption("all");await filter.click();await filterSelect.waitFor({state:"hidden"});
    await config.click();await scope.getByText("Personalizar columnas",{exact:true}).waitFor();await scope.getByRole("button",{name:/Cerrar columnas/}).click();
   }
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS classic",width,font);
  }finally{await c.close();}
 }

}finally{await browser.close();}
