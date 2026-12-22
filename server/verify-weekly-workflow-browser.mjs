/** Cross-surface week flow with exact cents and end-of-month installment rules.
 * Uses only local synthetic fixture, never external network. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {partsFor} from "./installments.js";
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
console.log("PASS weekly workflow 8 calendar/viewport cases");
}finally{await browser.close();}
