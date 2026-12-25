import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const raw=initialData();raw.settings.householdName="Hogar QA";raw.debts.push({name:"Acreedor QA parcial",currentBalance:1200,originalBalance:1500,apr:.12,minPayment:100,dueDay:15,sortOrder:1});const model=seedToModel(raw);
const debt=model.debts.find(d=>d.name==="Acreedor QA parcial");debt.overdueMonths=4;
const month=model.months.find(m=>m.kind==="plan")||model.months[0];
const today=`${month.year}-${String(month.month).padStart(2,"0")}-15`;
const key="panel-financiero-model-v1";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
const cx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(new Date(today+"T12:00:00"));
const errors=[];p.on("pageerror",e=>errors.push(e.message));
await p.addInitScript(({model,key,debtId})=>{
 if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"actual","full":"patrimonial"}');}
 const real=Storage.prototype.setItem;window.qaFailOverdue=false;
 Storage.prototype.setItem=function(k,v){if(window.qaFailOverdue&&k===key){const next=JSON.parse(v);const d=next.debts.find(x=>x.id===debtId);if(d&&d.overdueMonths<4)throw new DOMException("QA quota after confirmed payment","QuotaExceededError");}return real.call(this,k,v);};
},{model,key,debtId:debt.id});
const base="http://127.0.0.1:4173/panel-financiero/#";
const current=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const paymentCount=m=>m.txns.filter(t=>t.name===debt.name&&t.section==="deuda").length;
await p.goto(base+"/deudas");await p.getByRole("heading",{name:"Acreedores y pagos"}).waitFor();
const before=await current(),count=paymentCount(before);
await p.getByRole("button",{name:"Registrar un pago de "+debt.name}).click();
const dialog=p.getByRole("dialog",{name:"Pago de "+debt.name});
await dialog.getByLabel("Monto del pago").fill("100");await dialog.getByLabel("Fecha del pago").fill(today);
await p.evaluate(()=>{window.qaFailOverdue=true;});
await dialog.getByRole("button",{name:"Registrar pago"}).click();
await dialog.getByRole("alert").filter({hasText:"El pago ya se registró"}).waitFor();
assert.equal(await dialog.getByRole("button",{name:"Registrar pago"}).isDisabled(),true,"no repetir pago confirmado");
const after=await current();assert.equal(paymentCount(after),count+1);assert.equal(after.debts.find(x=>x.id===debt.id).overdueMonths,4);assert.equal(after.debts.find(x=>x.id===debt.id).currentBalance,1200);
await dialog.getByRole("button",{name:"Cerrar"}).click();
await dialog.waitFor({state:"detached"});
const paid=p.locator("tbody tr").filter({has:p.locator('input[value="'+debt.name+'"]')}).locator('td[data-col="paid"]');
assert.match(await paid.first().innerText(),/100/,"la vista ya adoptó el movimiento sin recargar");
await p.goto(base+"/mes");await p.locator(".txn").waitFor();assert.equal(paymentCount(await current()),count+1);
assert.deepEqual(errors,[]);
console.log("PASS partial payment browser: quota on overdue step; confirmed transaction visible without reload; no duplicate; balance preserved");
// L2-29: cambiar el plan dice el antes y el después, con Deshacer.
await cx.close();
for(const daily of ["actual","v3"])for(const width of [320,390]){
 const label=daily+" "+width,plan=structuredClone(model);
 plan.settings.strategy="Avalancha";plan.settings.extraPayment=null;
 plan.debts=[{id:1,name:"Tarjeta QA",currentBalance:3000,minPayment:90,apr:.28,dueDay:10,sortOrder:1},{id:2,name:"Préstamo QA",currentBalance:900,minPayment:40,apr:.08,dueDay:12,sortOrder:2}];
 const c2=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 const q=await c2.newPage();q.setDefaultTimeout(10000);const fallas=[];q.on("pageerror",e=>fallas.push(e.message));await q.clock.setFixedTime(new Date(today+"T12:00:00"));
 await q.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-version",daily);localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:plan,key,daily});
 const ajustes=()=>q.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings,key);
 await q.goto(base+"/plan/pasivos");
 const heroe=q.getByRole("region",{name:"Resumen de deudas"}),estrategia=heroe.getByLabel("Tu estrategia"),aviso=heroe.getByRole("status"),deshacer=heroe.getByRole("button",{name:"Deshacer",exact:true});
 await estrategia.waitFor();
 const libre=()=>heroe.locator(".s-deudas-num").nth(2).innerText(),antes=await libre();
 assert.equal(await aviso.count(),0,label+": sin cambios no dice nada");
 await heroe.getByText("Híbrida · solo para comparar",{exact:true}).waitFor();
 assert.deepEqual(await estrategia.locator("option").allInnerTexts(),["Avalancha","Bola de nieve"]);
 await estrategia.selectOption("Bola de nieve");await deshacer.waitFor();
 assert.equal((await ajustes()).strategy,"Bola de nieve");
 assert.equal((await aviso.innerText()).trim(),`Guardado: Bola de nieve · libre en ${await libre()} (antes ${antes})`,label);
 assert.ok((await deshacer.boundingBox()).height>=44,label+": Deshacer táctil");
 await deshacer.tap();await aviso.waitFor({state:"detached"});
 assert.equal((await ajustes()).strategy,"Avalancha",label+": Deshacer vuelve");
 const extra=heroe.getByLabel("Pago extra al mes");await extra.fill("200");await extra.press("Enter");await deshacer.waitFor();
 const despues=await libre();assert.notEqual(despues,antes);
 assert.equal((await aviso.innerText()).trim(),`Guardado: $200 de extra al mes · libre en ${despues} (antes ${antes})`,label);
 assert.ok(await q.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale");
 await heroe.screenshot({path:`qa-screenshots/72-estrategia-${daily}-${width}.png`});
 await deshacer.tap();await aviso.waitFor({state:"detached"});
 assert.equal((await ajustes()).extraPayment,null,label+": Deshacer deja el pago extra como estaba");assert.equal(await libre(),antes);
 assert.deepEqual(fallas,[]);await c2.close();console.log("PASS estrategia con antes, después y Deshacer",label);
}
}finally{await browser.close();}
