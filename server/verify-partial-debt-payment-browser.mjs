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
}finally{await browser.close();}
