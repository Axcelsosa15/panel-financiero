/**
 * La pestaña Anotar (ruta #/hoy/anotar) ya no pinta el formulario en
 * línea: abre la hoja «Gasto rápido» sobre Hoy (decisión de producto,
 * 26 dic 2026). Esta suite fija ese comportamiento nuevo con la misma
 * exigencia que antes fijaba el inline:
 *  - Al llegar por la ruta hay un único formulario y vive dentro de un
 *    role="dialog" aria-modal; el foco arranca en el monto y la ruta no
 *    cambia mientras la hoja está abierta.
 *  - Guardar se ve entero y recibe el toque: el dock no lo tapa.
 *  - Tab recorre los campos sin salir de la hoja (trampa de foco) y
 *    cada campo enfocado se ve; el orden del formulario no cambia.
 *  - Escape cierra, la ruta vuelve a #/hoy y el foco queda en la página.
 *  - Lo escrito sin guardar espera al reabrir por la ruta (borrador), y
 *    guardar desde la hoja anota el movimiento y vuelve a Hoy.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {waitForPageState} from "./browserWait.mjs";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const origin=process.env.QUICK_PREVIEW_ORIGIN||"http://127.0.0.1:4173",root=origin+"/panel-financiero/",today=new Date("2026-12-22T12:00:00-05:00");
const m=seedToModel(initialData(today));
m.categories.push(...["Gasolina","Comida fuera","Suscripciones","Farmacia"].map((name,i)=>({id:901+i,name,group:"variable",sortOrder:901+i})));
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const [width,height] of [[320,568],[390,844],[430,932]])for(const daily of ["actual","v3"])for(const glass of [false,true]){
 const cx=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 const p=await cx.newPage();await p.clock.setFixedTime(today);await p.addInitScript(({m,daily,glass})=>{
 localStorage.setItem("panel-financiero-model-v1",JSON.stringify(m));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));
 if(glass)localStorage.setItem("panel-financiero-vidrio","on");else localStorage.removeItem("panel-financiero-vidrio");
 },{m,daily,glass});await p.goto(root+"#/hoy/anotar");
 const label=daily+" "+width+" "+(glass?"glass":"normal");
 const hoja=p.getByRole("dialog",{name:"Gasto rápido"});await hoja.waitFor();
 assert.equal(await hoja.getAttribute("aria-modal"),"true",label+": la hoja es modal");
 assert.equal(await p.locator("form.s-quick").count(),1,label+": un solo formulario, el de la hoja");
 const f=hoja.locator("form.s-quick"),amount=f.locator("#s-quick-amount");
 assert.equal(new URL(p.url()).hash,"#/hoy/anotar",label+": la ruta no cambia con la hoja abierta");
 assert.ok(await amount.evaluate(n=>document.activeElement===n),label+": el foco arranca en el monto");
 const save=f.locator(".s-primary");
 assert.ok(await save.isDisabled(),label+": sin monto, Guardar está deshabilitado");
 await amount.fill("125.50");
 assert.ok(await save.isEnabled(),label+": con monto, Guardar se habilita");
 const checkCTA=async()=>assert.ok(await save.evaluate(node=>{
  const r=node.getBoundingClientRect();
  const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
  return r.top>=0&&r.bottom<=innerHeight&&node.contains(hit)&&node.scrollWidth<=node.clientWidth+1;
 }),label+": CTA visible y tocable dentro de la hoja");
 await checkCTA();
 await f.getByRole("button",{name:/Añadir detalles/}).click();
 await f.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("new");
 await amount.focus();
 const nodes=await hoja.locator("button:not([disabled]):not([tabindex='-1']),input:not([disabled]),select:not([disabled]),a[href]").count();
 for(let i=0;i<nodes;i++){
  await p.keyboard.press("Tab");
  const focus=await hoja.evaluate(node=>{
   const a=document.activeElement,r=a.getBoundingClientRect();
   return {inside:node.contains(a),text:a.getAttribute("aria-label")||a.placeholder||a.textContent.trim()||a.type,
    visible:r.top>=-1&&r.bottom<=innerHeight+1&&r.width>0};
  });
  assert.ok(focus.inside&&focus.visible,label+" Tab no sale de la hoja y muestra "+focus.text+" "+JSON.stringify(focus));
 }
 await checkCTA();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+" no overflow");
 await p.keyboard.press("Escape");
 await waitForPageState(p,()=>!document.querySelector('[role="dialog"]'),null,30000);
 assert.equal(new URL(p.url()).hash,"#/hoy",label+": Escape vuelve a #/hoy");
 assert.ok(await p.evaluate(()=>{const a=document.activeElement;return a&&a.isConnected&&!a.closest('[role="dialog"]');}),label+": el foco queda en la página, no en la hoja cerrada");
 await cx.close();console.log("PASS",label);
}
// Borrador y guardado desde la ruta con la animación de salida activa.
{
 const cx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"no-preference"});
 const p=await cx.newPage();await p.clock.setFixedTime(today);
 const dialogs=[];
 p.on("dialog",dialog=>{dialogs.push(dialog.message());void dialog.dismiss();});
 await p.addInitScript(({m})=>{
 localStorage.setItem("panel-financiero-model-v1",JSON.stringify(m));localStorage.setItem("panel-financiero-layout-version","actual");localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily:"actual"}));
 },{m});await p.goto(root+"#/hoy/anotar");
 const hoja=p.getByRole("dialog",{name:"Gasto rápido"});await hoja.waitFor();
 // El foco en el monto prueba que la hoja ya montó sus efectos (entre
 // ellos el Escape).
 await waitForPageState(p,()=>document.activeElement===document.querySelector("#s-quick-amount"),null,30000);
 await hoja.locator("#s-quick-amount").fill("18.75");
 // Latido de teclado: con el reloj de la página congelado, el primer
 // evento real de teclado tras abrir la hoja puede perderse contra el
 // montaje (medido: ~40% en frío; la app sí escucha el Escape — lo
 // prueban el evento sintético y la matriz de arriba, donde el Escape
 // llega tras interactuar). Un Tab que mueve el foco dentro de la hoja
 // sincroniza el teclado con la página antes del Escape bueno.
 let latido=false;
 for(let i=0;i<5&&!latido;i++){
  await p.keyboard.press("Tab");
  latido=await p.evaluate(()=>{const a=document.activeElement;return Boolean(a&&a.id!=="s-quick-amount"&&a.closest('[role="dialog"]'));}).catch(()=>false);
  if(!latido)await p.waitForTimeout(300);
 }
 assert.ok(latido,"latido: Tab mueve el foco dentro de la hoja antes del Escape");
 await p.keyboard.press("Escape");
 await waitForPageState(p,()=>location.hash==="#/hoy"&&!document.querySelector('[role="dialog"]'),null,60000);
 assert.deepEqual(dialogs,[],"Cerrar con animación retiene el borrador sin preguntar si se descarta");
 await p.goto(root+"#/hoy/anotar");
 await hoja.waitFor();
 await waitForPageState(p,()=>document.activeElement===document.querySelector("#s-quick-amount"),null,30000);
 assert.equal(await hoja.locator("#s-quick-amount").inputValue(),"18.75","borrador: lo escrito espera al reabrir por la ruta");
 const antes=await p.evaluate(()=>JSON.parse(localStorage.getItem("panel-financiero-model-v1")).txns.length);
 await hoja.locator("form.s-quick .s-primary").click();
 await waitForPageState(p,()=>location.hash==="#/hoy"&&!document.querySelector('[role="dialog"]'),null,60000);
 const ultimo=await p.evaluate(()=>JSON.parse(localStorage.getItem("panel-financiero-model-v1")).txns.at(-1));
 const despues=await p.evaluate(()=>JSON.parse(localStorage.getItem("panel-financiero-model-v1")).txns.length);
 assert.equal(despues,antes+1,"guardar desde la hoja anota un movimiento");
 assert.equal(ultimo.amount,18.75,"guardar desde la hoja anota el monto escrito");
 assert.ok((await p.locator("body").innerText()).includes("Guardado"),"la nota «Guardado» se ve ya en Hoy");
 await cx.close();console.log("PASS","borrador y guardado desde la ruta");
}
// Near the visible 80% boundary and a daily amount that rounds to $0:
// Hoy and Gasto rápido must tell one story, without "null%" or a fake
// monthly overspend. Only hypothetical drafts; no ledger write occurs.
for(const width of [320,390,430])for(const daily of ["actual","v3"]){
 const date=new Date("2026-12-01T12:00:00-05:00");
 const m=seedToModel(initialData(date));
 m.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 m.settings.monthChoice="Dic 2026";m.txns=[];m.debts=[];
 m.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:6200,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();await p.clock.setFixedTime(date);
 const key="panel-financiero-model-v1";
 await p.addInitScript(({m,daily,key})=>{
  if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));
  localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));
 },{m,daily,key});
 await p.goto(root+"#/hoy/anotar");
 const hoja=p.getByRole("dialog",{name:"Gasto rápido"});await hoja.waitFor();
 const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
 const monto=hoja.locator("#s-quick-amount");
 await monto.fill("158.99");await hoja.locator(".s-veredicto.is-bien").waitFor();
 await monto.fill("159");await hoja.locator(".s-veredicto.is-apretado").waitFor();
 assert.match(await hoja.locator(".s-veredicto-titulo").innerText(),/Presupuesto de hoy ajustado/);
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key),before);
 // New synthetic model loaded from storage. Clear the hypothetical draft;
 // only the fixture writer changes the budget for this second case.
 await p.keyboard.press("Escape");await waitForPageState(p,()=>location.hash==="#/hoy"&&!document.querySelector('[role="dialog"]'),null,30000);
 await p.evaluate(k=>{const v=JSON.parse(localStorage.getItem(k));v.budgetLines[0].monthlyAmount=.01;localStorage.setItem(k,JSON.stringify(v));},key);
 await p.reload();
 await p.getByText(/Sin margen hoy/).waitFor();
 assert.equal(await p.getByText(/Pasado este mes|Sin margen variable/).count(),0);
 await p.goto(root+"#/hoy/anotar");await hoja.waitFor();
 await monto.fill("0.01");await hoja.locator(".s-veredicto.is-pasado").waitFor();
 await hoja.locator(".s-veredicto-titulo").click();
 assert.ok(await hoja.getByRole("img",{name:"Hoy: sin presupuesto asignado"}).isVisible());
 assert.doesNotMatch(await hoja.locator(".s-veredicto-barras").innerText(),/null%|NaN%/);
 assert.doesNotMatch(await hoja.locator(".s-veredicto-barras").innerText(),/undefined%/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key),before);
 await cx.close();console.log("PASS same visible threshold and honest zero daily margin",daily,width);
}
// The cash warning remains visible even with the budget details collapsed;
// selecting a different account or card must not inherit that cash risk.
for(const width of [320,390,430])for(const daily of ["actual","v3"]){
 const key="panel-financiero-model-v1",m=seedToModel(initialData(today));
 m.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];m.settings.monthChoice="Dic 2026";
 m.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:3100,sortOrder:1}];m.debts=[];
 m.accounts=[{id:1,name:"Débito QA",kind:"banco",openingBalance:100.01,sortOrder:1},{id:2,name:"Reserva QA",kind:"banco",openingBalance:200,sortOrder:2},{id:3,name:"Crédito QA",kind:"tarjeta",openingBalance:0,sortOrder:3},{id:4,name:"Sin saldo QA",kind:"efectivo",openingBalance:null,sortOrder:4}];
 m.txns=[{id:1,monthId:1,date:"2026-12-24",week:4,section:"variable",name:"Pago QA",amount:40.02,accountId:1,sortOrder:1,time:null,mood:null,transferGroupId:null,transferLeg:null},{id:2,monthId:1,date:"2026-12-23",week:4,section:"ingreso",name:"Entrada QA",amount:100,accountId:1,sortOrder:2,time:null,mood:null,transferGroupId:null,transferLeg:null}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();await p.clock.setFixedTime(today);
 await p.addInitScript(({m,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));},{m,key,daily});
 await p.goto(root+"#/hoy/anotar");const hoja=p.getByRole("dialog",{name:"Gasto rápido"});await hoja.waitFor();
 const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 await hoja.locator("#s-quick-amount").fill("60");
 const cuenta=hoja.getByRole("combobox",{name:"Cuenta",exact:true}),warn=hoja.locator("[data-gasto-cash-warning]");
 await cuenta.selectOption("1");await warn.waitFor();
 assert.match(await warn.innerText(),/Débito QA: faltarían \$0\.01 el 24 dic sin entradas futuras/);
 assert.ok(await hoja.locator(".s-veredicto.is-apretado").isVisible());
 assert.equal(await hoja.locator(".s-veredicto").getAttribute("open"),null);
 await hoja.locator(".s-veredicto-titulo").click();
 assert.match(await hoja.locator(".s-veredicto").innerText(),/14 días[\s\S]*solo salidas fechadas registradas[\s\S]*No es una garantía/);
 await hoja.locator("#s-quick-amount").fill("59.99");await warn.waitFor({state:"hidden"});
 await hoja.locator("#s-quick-amount").fill("60");await warn.waitFor();
 for(const id of ["2","3",""]){await cuenta.selectOption(id);await warn.waitFor({state:"hidden"});}
 await cuenta.selectOption("4");await warn.waitFor();assert.equal(await warn.innerText(),"Sin saldo QA: saldo sin confirmar");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(after.accounts,before.accounts);assert.deepEqual(after.txns,before.txns);
 await cx.close();console.log("PASS selected cash-account 14-day debit stress, visible and exact",width,daily);
}
// The current budget is incomplete: neither Hoy nor Gasto rápido may declare
// that money is safe to spend, even if its known subtotal remains positive.
for(const width of [320,390,430])for(const daily of ["actual","v3"])for(const uncertain of ["importe","fecha","identidad"]){
 const key="panel-financiero-model-v1",m=seedToModel(initialData(today));
 m.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];m.settings.monthChoice="Dic 2026";
 m.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:100.02,sortOrder:1},
   {id:2,group:"fijo",name:"Renta QA",monthlyAmount:uncertain==="importe"?"80.01":0,sortOrder:2}];
 m.txns=[{id:1,monthId:1,date:uncertain==="fecha"?"2026-12-00":"2026-12-21",week:3,section:"variable",name:"Comida QA",amount:5.04,sortOrder:1}];m.debts=[];m.accounts=[];
 if(uncertain==="identidad"){
  m.txns[0].creationId="000000000000000000000000000000a1";m.txns[0].amount=5.03;
  m.txns.push({...m.txns[0],id:2,amount:.01,sortOrder:2});
 }
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();await p.clock.setFixedTime(today);
 await p.addInitScript(({m,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));},{m,key,daily});
 await p.goto(root+"#/hoy");
 await p.locator("[data-ritmo-por-confirmar]").waitFor();
 if(uncertain==="fecha") assert.match(await p.locator("[data-ritmo-por-confirmar]").innerText(),/Revisa las fechas/);
 if(uncertain==="identidad") assert.match(await p.locator("[data-ritmo-por-confirmar]").innerText(),/Revisa las identidades/);
 assert.equal(await p.locator(".s-hero-ritmo").count(),0);
 assert.match(await p.locator(".s-hoy-hero").innerText(),/94\.98/);
 const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 await p.goto(root+"#/hoy/anotar");const hoja=p.getByRole("dialog",{name:"Gasto rápido"});await hoja.waitFor();
 await hoja.locator("#s-quick-amount").fill("0.01");
 await hoja.locator(".s-veredicto-titulo").getByText("Presupuesto por confirmar").waitFor();
 await hoja.locator(".s-veredicto-titulo").click();
 assert.equal(await hoja.locator(".s-veredicto-barras").count(),0);
 assert.match(await hoja.locator(".s-veredicto").innerText(),uncertain==="fecha"?/Revisa las fechas/:uncertain==="identidad"?/Revisa las identidades/:/Revisa los importes/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(after.budgetLines,before.budgetLines);assert.deepEqual(after.txns,before.txns);
 await cx.close();console.log("PASS incomplete budget no affirmative recommendation",width,daily,uncertain);
}
// Quick Fondeo must preserve what was typed instead of laundering an invalid
// amount into a different positive purchase or payout before validation.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const key="panel-financiero-model-v1",m=seedToModel(initialData(today));m.propEvals=[];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
  await p.addInitScript(({m,key,daily})=>{
   if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));
   localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));
   window.qaWrites=0;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return set.call(this,k,v);};
  },{m,key,daily});
  const hoja=p.getByRole("dialog",{name:"Gasto rápido"}),openFondeo=async()=>{
   await p.goto(root+"#/hoy/anotar");await hoja.waitFor();
   await hoja.getByRole("button",{name:/Añadir detalles/}).click();
   await hoja.getByRole("button",{name:/¿Es de fondeo\?/}).click();
   await hoja.getByRole("form",{name:"Fondeo"}).waitFor();
  };
  await openFondeo();
  await hoja.getByRole("group",{name:"Tipo de fondeo"}).getByRole("button",{name:"Compra de cuenta",exact:true}).click();
  await hoja.getByLabel("Prop firm").fill("Firma QA");
  const stored=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),writes=()=>p.evaluate(()=>window.qaWrites);
  const rejects=async(input,save)=>{
   const before=await stored(),baseline=await writes();
   assert.equal(await input.getAttribute("inputmode"),"decimal","preserva teclado decimal");
   for(const text of ["-15","1e3","abc13","$15","1.234"]){
    await input.fill(text);
    assert.equal(await input.inputValue(),text,"conserva borrador inválido, no lo convierte en monto distinto");
    await save.click();await hoja.getByRole("alert").waitFor();
    assert.equal(await input.inputValue(),text);assert.deepEqual(await stored(),before);assert.equal(await writes(),baseline);
   }
  };
  const txns=(await stored()).txns;
  const compra=hoja.getByLabel("Costo de la cuenta"),guardarCompra=hoja.getByRole("button",{name:"Guardar compra",exact:true});
  await rejects(compra,guardarCompra);
  await compra.fill("1,234.56");await guardarCompra.click();await hoja.waitFor({state:"detached"});
  const comprado=(await stored()).propEvals.find(r=>r.firmName==="Firma QA");assert.equal(comprado.cost,1234.56);assert.equal(comprado.status,"activa");
  await openFondeo();
  await hoja.getByRole("group",{name:"Tipo de fondeo"}).getByRole("button",{name:"Payout",exact:true}).click();
  await hoja.getByLabel("Evaluación").selectOption(String(comprado.id));
  const payout=hoja.getByLabel("Monto del payout"),guardarPayout=hoja.getByRole("button",{name:"Guardar payout",exact:true});
  await rejects(payout,guardarPayout);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await payout.fill("12,34");await guardarPayout.click();await hoja.waitFor({state:"detached"});
  const after=await stored();assert.equal(after.propEvals.length,1);assert.equal(after.propEvals[0].payoutAmount,12.34);assert.equal(after.propEvals[0].status,"pagada");assert.deepEqual(after.txns,txns);assert.deepEqual(errors,[]);
  console.log("PASS Fondeo raw amount rejects malformed purchase/payout, valid localized writes only",width,daily);
 }finally{await cx.close();}
}

// The Monday-Sunday bar may straddle a month. An uncertain earlier expense
// is not a verified percentage, and must not debit the current month twice.
for(const [width,daily,uncertain] of [[320,"actual",true],[390,"v3",true],[430,"actual",true],[430,"v3",false]]){
 const date=new Date("2026-12-01T12:00:00-05:00"),key="panel-financiero-model-v1",fixture=seedToModel(initialData(date));
 fixture.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1},{id:2,year:2026,month:11,kind:"plan",label:"Nov 2026",sortOrder:2}];
 fixture.settings.monthChoice="Dic 2026";fixture.debts=[];fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:310,sortOrder:1}];
 fixture.txns=[{id:1,monthId:1,week:1,section:"variable",name:"Comida QA",amount:2,date:"2026-12-01",sortOrder:1},
 {id:2,monthId:2,week:4,section:"variable",name:"Comida QA",amount:10,date:"2026-11-30",sortOrder:2}];
 if(uncertain)fixture.txns.push({id:3,monthId:2,week:4,section:"variable",name:"Comida QA",amount:100,date:"2026-11-31",sortOrder:3});
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(date);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));localStorage.setItem("panel-control-diario",JSON.stringify({semana:"lunes-domingo"}));},{key,fixture,daily});
  await p.goto(root+"#/hoy/anotar");const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await sheet.locator("#s-quick-amount").fill("1");await sheet.locator(".s-veredicto-titulo").click();
  await sheet.getByText(/Tras este gasto:/).waitFor();
  assert.match(await sheet.locator(".s-veredicto").innerText(),/quedan \$57 hasta el domingo/);
  assert.match(await sheet.locator(".s-veredicto").innerText(),/quedan \$307 en el mes/);
  if(uncertain){
    await sheet.getByRole("img",{name:"Semana (lun–dom): movimientos por confirmar"}).waitFor();
    assert.match(await sheet.locator(".s-veredicto").innerText(),/Porcentaje semanal por confirmar/);
  }else{
    await sheet.getByRole("img",{name:"Semana (lun–dom): 19% tras este gasto"}).waitFor();
    assert.equal(await sheet.getByText(/Porcentaje semanal por confirmar/).count(),0);
  }
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  if(width===320){await p.evaluate(()=>document.documentElement.style.fontSize="200%");assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await p.evaluate(()=>document.documentElement.style.fontSize="");}
  if(width===390&&process.env.WEEK_SCREENSHOT){await sheet.locator(".s-veredicto").scrollIntoViewIfNeeded();await p.screenshot({path:process.env.WEEK_SCREENSHOT});}
  assert.deepEqual(errors,[]);
  console.log("PASS semana cruza mes, porcentaje verificable y saldo intacto",width,daily,uncertain);
 }finally{await cx.close();}
}
// A healthy aggregate budget is not permission to exceed the selected
// category. The preview is read-only; even an over-limit real expense saves.
for(const [width,daily,font] of [[320,"v3","200%"],[390,"actual",null],[430,"v3",null]]){
 const date=new Date("2026-12-16T12:00:00-05:00"),key="panel-financiero-model-v1",fixture=seedToModel(initialData(date));
 const dec=fixture.months.find(m=>m.year===2026&&m.month===12);
 fixture.settings.monthChoice=dec.label;fixture.settings.topes=null;fixture.debts=[];fixture.plans=[];
 fixture.accounts=[{id:1,kind:"banco",name:"Banco QA",openingBalance:3000,sortOrder:1}];
 fixture.categories=[{id:101,name:"Comida QA",group:"variable",sortOrder:1},{id:102,name:"Otros QA",group:"variable",sortOrder:2}];
 fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:240,sortOrder:1},{id:2,group:"variable",name:"Otros QA",monthlyAmount:3000,sortOrder:2}];
 fixture.txns=[{id:1,monthId:dec.id,week:3,section:"variable",name:"Comida QA",amount:184,date:"2026-12-15",accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(date);
  await p.addInitScript(({key,fixture,daily,font})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));if(font)addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize=font);},{key,fixture,daily,font});
  await p.goto(root+"#/hoy/anotar");const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();const amount=sheet.locator("#s-quick-amount");
  const before=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));
  await amount.fill("75");await sheet.getByRole("group",{name:"Categoría"}).getByRole("button",{name:"Comida QA",exact:true}).click();
  const verdict=sheet.locator(".s-veredicto");await verdict.waitFor();
  assert.match(await verdict.locator("[data-gasto-cap-warning]").innerText(),/Comida QA · \$19\.00 sobre el tope del mes/);
  assert.match(await verdict.getAttribute("class"),/is-pasado/);
  await verdict.locator("summary").click();
  assert.match(await verdict.locator("[data-gasto-category-preview]").innerText(),/Mes.*límite \$240\.00.*\$184\.00 registrado \+ \$75\.00.*Excede \$19\.00/s);
  assert.match(await verdict.innerText(),/Presupuesto: quedan/);
  await amount.fill("32");
  assert.equal(await verdict.locator("[data-gasto-cap-warning]").count(),0);
  assert.match(await verdict.locator("[data-gasto-category-preview]").innerText(),/Mes.*Quedan \$24\.00/s);
  assert.match(await verdict.locator("summary").innerText(),/presupuesto/i);
  assert.deepEqual(JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key)),before);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await amount.fill("75");await sheet.getByRole("combobox",{name:"Cuenta",exact:true}).selectOption("1");
  assert.match(await verdict.locator("[data-gasto-cap-warning]").innerText(),/\$19\.00 sobre el tope del mes/);
  if(width===390&&process.env.CATEGORY_SCREENSHOT){await verdict.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.CATEGORY_SCREENSHOT});}
  await sheet.locator("form > .s-primary").click();await sheet.waitFor({state:"detached"});
  const after=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));
  assert.equal(after.txns.length,before.txns.length+1);assert.equal(after.txns.find(t=>t.id!==1).amount,75);
  assert.equal(after.txns.find(t=>t.id!==1).name,"Comida QA");assert.deepEqual(errors,[]);
  console.log("PASS selected category cap, truthful budget, no write before save, real save once",width,daily);
 }finally{await cx.close();}
}
// AUD-031: a missing previous plan is not evidence of zero spending.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const date=new Date("2027-01-01T12:00:00-05:00"),key="panel-financiero-model-v1",fixture=seedToModel(initialData(date));
 fixture.months=[{id:1,year:2027,month:1,kind:"plan",label:"Ene 2027",sortOrder:1}];
 fixture.settings.monthChoice="Ene 2027";fixture.debts=[];fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:310,sortOrder:1}];
 fixture.txns=[{id:1,monthId:1,week:1,section:"variable",name:"Comida QA",amount:2,date:"2027-01-01",sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(date);
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));localStorage.setItem("panel-control-diario",JSON.stringify({semana:"lunes-domingo"}));},{key,fixture,daily});
  await p.goto(root+"#/hoy");
  const hero=p.locator(".s-hero-ritmo");await hero.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await p.evaluate(()=>document.documentElement.style.fontSize="200%");
  await hero.locator("[data-semana-alcance]").waitFor();
  assert.match(await hero.innerText(),/Presupuesto lun–dom[\s\S]*Por confirmar/i);
  assert.equal(await hero.locator("[data-semana-alcance]").innerText(),"Semana local · widget: próximos 7 días.");
  assert.match(await hero.innerText(),/Solo gastos variables\. Fijo, deuda y ahorro reservados\./i);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await hero.locator("summary").click();
  const choice=hero.getByLabel("Semana en este dispositivo",{exact:true});await choice.waitFor();
  await choice.selectOption("proximos7");
  assert.equal(await hero.locator("[data-semana-alcance]").count(),0);
  assert.match(await hero.innerText(),/Presupuesto · 7 días/i);
  await choice.selectOption("lunes-domingo");
  assert.match(await hero.innerText(),/Por confirmar/);
  if(width===390&&process.env.WEEK_SCOPE_SCREENSHOT){await hero.locator("summary").click();await hero.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.WEEK_SCOPE_SCREENSHOT});}
  await p.goto(root+"#/hoy/anotar");const sheet=p.getByRole("dialog",{name:"Gasto rápido"});await sheet.waitFor();
  await sheet.locator("#s-quick-amount").fill("1");await sheet.locator(".s-veredicto-titulo").click();
  await sheet.getByRole("img",{name:"Semana (lun–dom): movimientos por confirmar"}).waitFor();
  const result=await sheet.locator(".s-veredicto").innerText();
  assert.match(result,/quedan \$27 hasta el domingo/);
  assert.match(result,/quedan \$307 en el mes/);
  assert.match(result,/Semana local · widget: próximos 7 días/);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.deepEqual(errors,[]);
  console.log("PASS AUD031 missing previous plan, local preference & fixed widget window",width,daily);
 }finally{await cx.close();}
}
// Income and total budget can look positive while commitments reserve the
// entire remaining balance. Label the shortfall as variable margin, not a
// fictitious monthly overspend, and retain exact cents and unchanged books.
for(const [width,daily,zoom] of [[320,"actual",100],[390,"v3",200],[430,"actual",100]]){
 const date=new Date("2027-01-15T12:00:00-05:00"),key="panel-financiero-model-v1",fixture=seedToModel(initialData(date));
 fixture.months=[{id:1,year:2027,month:1,kind:"plan",label:"Ene 2027",sortOrder:1}];fixture.settings.monthChoice="Ene 2027";
 fixture.budgetLines=[{id:1,group:"fijo",name:"Renta QA",monthlyAmount:600,sortOrder:1}];
 fixture.txns=[{id:1,creationId:"ab".repeat(16),monthId:1,week:1,section:"variable",name:"Comida QA",amount:25.01,date:"2027-01-03",sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(date);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,fixture,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{key,fixture,daily});
  await p.goto(root+"#/hoy");const hero=p.locator(".s-hoy-hero");await hero.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  if(zoom===200)await p.evaluate(()=>document.documentElement.style.fontSize="200%");
  const text=await hero.innerText();assert.match(text,/\$574\.99 de \$600/);
  assert.match(text,/Sin margen variable · ritmo \$0/);
  assert.match(text,/Exceso tras reservas: \$25\.01\./);
  assert.match(text,/Presupuesto por día\s+\$0/i);
  assert.ok(!/Ya te pasaste del mes|Pasado este mes/.test(text));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
  console.log("PASS total budget and variable margin distinct",width,daily,zoom);
 }finally{await cx.close();}
}
}finally{await browser.close();}
