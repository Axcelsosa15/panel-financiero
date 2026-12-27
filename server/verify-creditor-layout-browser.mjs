import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import assert from "node:assert/strict";

const today=new Date(2026,11,24,12),raw=initialData(today),key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/";
const m=seedToModel(raw);m.settings.householdName="Auditoría · datos sintéticos";m.accounts=[{id:1,name:"Cuenta de ejemplo",kind:"banco",openingBalance:125,sortOrder:1},{id:2,name:"Tarjeta ejemplo",kind:"tarjeta",openingBalance:0,sortOrder:2}];
m.debts=[{id:1,name:"Préstamo de ejemplo con nombre bastante largo y referencia de acreedor internacional",currentBalance:12345678.90,minPayment:1234567.89,apr:.16,dueDay:16,sortOrder:1},{id:2,name:"Tarjeta ficticia",currentBalance:2500,minPayment:100,apr:.24,dueDay:26,sortOrder:2}];
m.budgetLines=[{id:1,group:"fijo",name:"Servicio de Internet con descripción muy larga para pruebas de responsive",monthlyAmount:987654.32,dueDay:18,sortOrder:1},{id:2,group:"variable",name:"Supermercado con descripción larga",monthlyAmount:200,week:1,sortOrder:2}];
m.txns=[{id:1,monthId:m.months[0].id,week:3,section:"variable",name:"Supermercado con descripción larga",date:"2026-12-24",amount:19.25,accountId:1,sortOrder:1},{id:2,monthId:m.months[0].id,week:3,section:"variable",name:"Movimiento sin cuenta (QA)",date:"2026-12-23",amount:30,accountId:null,sortOrder:2}];
m.plans=[];
m.budgetLines.push({id:3,group:"fijo",name:"Seguro pagado",monthlyAmount:25,dueDay:15,sortOrder:3});
m.txns.push({id:3,monthId:m.months.find(x=>x.year===2026&&x.month===12)?.id||m.months[0].id,week:3,section:"fijo",name:"Seguro pagado",date:"2026-12-15",amount:25,accountId:1,sortOrder:3});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN});const results=[];
try{for(const [width,height] of [[320,568],[390,844],[430,932],[1280,900]])for(const glass of [false,true]){
const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:width<600,hasTouch:width<600,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(today);await p.addInitScript(({m,key,glass})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));localStorage.setItem("panel-financiero-simple-density","original");localStorage.setItem("panel-financiero-vidrio",glass?"on":"off");}},{m,key,glass});
const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.goto(root+"#/plan/pagos-fijos");const rows=p.locator(".s-pf-list > li");await rows.first().waitFor();await p.evaluate(()=>document.fonts.ready);
const info=await rows.evaluateAll(nodes=>{const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),overflow:e.scrollWidth-e.clientWidth,text:e.textContent.trim()}};return nodes.map(row=>({row:rect(row),date:rect(row.querySelector(".s-date-chip")),name:rect(row.querySelector(".s-list-main strong")),detail:rect(row.querySelector(".s-list-main small")),status:rect(row.querySelector(".s-pill")),amount:rect(row.querySelector(".s-amount-out")),action:rect(row.querySelector("button"))}));});
const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
const totals=await p.locator(".s-pagos-fijos > .s-stats strong").evaluateAll(nodes=>nodes.map(e=>({text:e.textContent,font:getComputedStyle(e).fontSize,height:Math.round(e.getBoundingClientRect().height),lineHeight:parseFloat(getComputedStyle(e).lineHeight),overflow:e.scrollWidth-e.clientWidth})));
results.push({width,glass,overflow,errors,info,totals});if(!glass && (width===320||width===390||width===430||width===1280)){await p.goto(root+"#/plan/pasivos");const credit=p.locator(".credit-toggle").first();await credit.waitFor();await p.evaluate(()=>document.fonts.ready);await credit.scrollIntoViewIfNeeded();const detail=await credit.evaluate(e=>[...e.children].map(n=>({text:n.textContent,width:Math.round(n.getBoundingClientRect().width),height:Math.round(n.getBoundingClientRect().height),overflow:n.scrollWidth-n.clientWidth})));console.log("Pasivos",width,JSON.stringify(detail));
const bounds=await credit.boundingBox();assert.ok(bounds.height>=44 && bounds.width>=44);const expandedBefore=await credit.getAttribute("aria-expanded");assert.equal(expandedBefore,"false");await credit.click();assert.equal(await credit.getAttribute("aria-expanded"),"true");await credit.click();assert.equal(await credit.getAttribute("aria-expanded"),"false");}
await cx.close();
}
// L2-19: el día de pago se pone aquí mismo, en la línea o en la deuda.
for(const daily of ["actual","v3"])for(const width of [320,390]){
 const label=daily+" "+width,sin=structuredClone(m);
 sin.debts.push({id:50,name:"Deuda sin día QA",currentBalance:300,minPayment:30,apr:.1,dueDay:null,sortOrder:50});
 sin.budgetLines.push({id:51,group:"fijo",name:"Gimnasio sin día QA",monthlyAmount:40,dueDay:null,sortOrder:51});
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 const p=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
 await p.addInitScript(({m,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{m:sin,key,daily});
 await p.goto(root+"#/plan/pagos-fijos");
 const leer=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),calendario=p.locator(".s-pf-list");
 for(const [nombre,dia,guardado] of [["Gimnasio sin día QA",15,x=>x.budgetLines.find(l=>l.id===51).dueDay],["Deuda sin día QA",28,x=>x.debts.find(d=>d.id===50).dueDay]]){
  const campo=p.getByLabel("Día de pago de "+nombre,{exact:true}),boton=p.getByRole("button",{name:"Guardar día de "+nombre,exact:true});
  await campo.fill("32");for(const caja of [await campo.boundingBox(),await boton.boundingBox()])assert.ok(caja.height>=44,label+": táctil");
  await boton.tap();await p.getByText("Pon un día entre 1 y 31.",{exact:true}).waitFor();
  assert.equal(await campo.getAttribute("aria-invalid"),"true");assert.equal(guardado(await leer()),null,label+": fuera de 1-31 no guarda");
  await campo.fill(String(dia));await boton.tap();
  await p.getByText(`${nombre}: se paga el día ${dia}. Ya está en el calendario.`,{exact:true}).waitFor();
  assert.equal(guardado(await leer()),dia,label+": guarda el día");
  await calendario.getByText(nombre,{exact:true}).waitFor();
 }
 // Ningún enlace manda a Límites, que no tiene ese campo.
 assert.equal(await p.locator(".s-pagos-fijos a[href='#/plan/presupuesto']").count(),0);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale");
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS día de pago en Pagos fijos",label);
}
// L2-6: Pagar y Marcar pagado proponen la cuenta del último pago, y se ve antes de guardar.
for(const daily of ["actual","v3"])for(const width of [320,390]){
 const label=daily+" "+width,con=structuredClone(m),mes=con.months.find(x=>x.year===2026&&x.month===12).id;
 con.accounts=[{id:1,name:"Banco A",kind:"banco",openingBalance:900,sortOrder:1},{id:2,name:"Banco B",kind:"banco",openingBalance:900,sortOrder:2}];
 con.debts=[{id:60,name:"Deuda QA",currentBalance:500,minPayment:50,apr:.1,dueDay:28,sortOrder:1}];
 con.budgetLines=[{id:61,group:"fijo",name:"Renta QA",monthlyAmount:300,dueDay:26,sortOrder:1},{id:62,group:"fijo",name:"Sin historial QA",monthlyAmount:20,dueDay:27,sortOrder:2}];
 // Un pago parcial de este mes deja evidencia: la renta y la deuda salieron de B.
 con.txns=[{id:1,monthId:mes,week:1,section:"fijo",name:"Renta QA",date:"2026-12-02",amount:100,accountId:2,sortOrder:1},{id:2,monthId:mes,week:1,section:"deuda",name:"Deuda QA",date:"2026-12-02",amount:10,accountId:2,sortOrder:2}];
 const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 const p=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
 await p.addInitScript(({m,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{m:con,key,daily});
 const txns=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
 await p.goto(root+"#/plan/pagos-fijos");
 const renta=p.getByRole("button",{name:/^Marcar pagado Renta QA/}),hoja=p.getByRole("form",{name:"Pago de Renta QA",exact:true}),cuenta=hoja.getByLabel("Cuenta para Renta QA");
 await renta.tap();assert.equal(await cuenta.inputValue(),"2",label+": propone la del último pago");
 assert.equal((await txns()).length,2,label+": abrir no guarda");
 for(const nodo of [cuenta,hoja.getByRole("button",{name:"Confirmar $200",exact:true}),hoja.getByRole("button",{name:"Cancelar",exact:true})])assert.ok((await nodo.boundingBox()).height>=44,label+": táctil");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale");
 await p.screenshot({path:`qa-screenshots/74-cuenta-${daily}-${width}.png`});
 await hoja.getByRole("button",{name:"Cancelar",exact:true}).tap();await hoja.waitFor({state:"detached"});assert.equal((await txns()).length,2,label+": cancelar no guarda");
 await renta.tap();await hoja.evaluate(n=>{n.requestSubmit();});await hoja.waitFor({state:"detached"});
 let ultimo=(await txns()).at(-1);assert.deepEqual([ultimo.name,ultimo.amount,ultimo.accountId],["Renta QA",200,2],label+": sale de B");
 // Sin historial empieza en «Sin cuenta» y se puede elegir otra.
 await p.getByRole("button",{name:/^Marcar pagado Sin historial QA/}).tap();
 const otra=p.getByRole("form",{name:"Pago de Sin historial QA",exact:true});assert.equal(await otra.getByLabel("Cuenta para Sin historial QA").inputValue(),"");
 await otra.getByLabel("Cuenta para Sin historial QA").selectOption("1");await otra.getByRole("button",{name:"Confirmar $20",exact:true}).tap();await otra.waitFor({state:"detached"});
 ultimo=(await txns()).at(-1);assert.deepEqual([ultimo.name,ultimo.accountId],["Sin historial QA",1]);
 // Pagar una deuda: la misma regla en su hoja.
 await p.getByRole("button",{name:"Registrar un pago de Deuda QA"}).tap();
 const pago=p.getByRole("dialog",{name:"Pago de Deuda QA"});assert.equal(await pago.getByLabel("Cuenta",{exact:true}).inputValue(),"2",label+": Pagar propone B");
 assert.equal(await pago.getByLabel("Monto del pago").inputValue(),"40",label+": solo propone el mínimo restante, no $50 otra vez");
 await pago.getByText("La de tu último pago",{exact:true}).waitFor();
 await pago.getByLabel("Cuenta",{exact:true}).selectOption("1");assert.equal(await pago.getByText("La de tu último pago",{exact:true}).count(),0);
 await pago.getByRole("button",{name:"Registrar pago",exact:true}).tap();await pago.waitFor({state:"detached"});
 ultimo=(await txns()).at(-1);assert.deepEqual([ultimo.name,ultimo.amount,ultimo.accountId],["Deuda QA",40,1],label+": manda la cuenta elegida y solo el saldo pendiente");
 // Pagos fijos removes a covered entry from the pending list. Open the
 // shared editor from Pasivos to verify a voluntary second payment is blank.
 await p.goto(root+"#/plan/pasivos");
 await p.getByRole("button",{name:"Detalle de Deuda QA"}).tap();
 await p.getByRole("button",{name:"Registrar un pago de Deuda QA"}).tap();
 await pago.getByText(/Mínimo del ciclo cubierto/).waitFor();
 assert.equal(await pago.getByLabel("Monto del pago").inputValue(),"",label+": un mínimo cubierto no se sugiere otra vez");
 assert.equal(await pago.getByRole("button",{name:"Registrar pago",exact:true}).isDisabled(),true);
 await pago.getByRole("button",{name:"Cerrar",exact:true}).tap();await pago.waitFor({state:"detached"});
 assert.equal((await txns()).length,5);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS cuenta sugerida",label);
}
}finally{await b.close();}

assert.equal(results.length,8);
for(const current of results){
 assert.equal(current.overflow,0);assert.deepEqual(current.errors,[]);
 assert.ok(current.info.some(row=>row.amount?.text.includes("1,234,567.89")));
 for(const row of current.info){
  for(const field of ["date","name","detail","status","amount","action"])if(row[field])assert.ok(row[field].overflow<=1,field+" overflow");
  if(row.action){assert.ok(row.action.w>=44);assert.ok(row.action.h>=44);}
  if(current.width<600){assert.equal(row.name.w,row.row.w);assert.ok(row.amount.h<=25);}
 }
 assert.ok(current.totals.every(total=>total.height<=Math.ceil(total.lineHeight)+1&&total.overflow===0));
}
console.log("PASS 8/8 creditor layout: no overflow, intact amounts, full-width name, 44px controls");
