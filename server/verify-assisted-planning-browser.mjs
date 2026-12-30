import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root=process.env.PF_QA_ROOT||"http://127.0.0.1:4173/panel-financiero/";
const key="panel-financiero-model-v1";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const now=new Date("2027-01-01T14:00:00Z");
const fixture=()=>{const model=seedToModel(initialData(now));model.household.name="Hogar ficticio planner QA";const m=model.months[0];model.txns=[{id:1,monthId:m.id,week:1,section:"fijo",name:"renta",amount:900,date:"2027-01-01",paid:1,sortOrder:1,accountId:null}];return model;};
const open=async(width,daily,model=fixture())=>{
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<600,hasTouch:width<600,timezoneId:"America/New_York",reducedMotion:"reduce",serviceWorkers:"block"});
 const page=await cx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));await page.clock.setFixedTime(now);
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 await page.addInitScript(({key,model,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));},{key,model,daily});
 await page.goto(root+"#/plan/mes/"+model.months[0].id);const region=page.getByRole("region",{name:"Planificación asistida"});
 await region.waitFor(); await region.getByRole("button",{name:"Planificar",exact:true}).click();
 return {page,cx,region,errors,model};
};
const read=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
const rowBy=(region,name)=>region.locator(`.s-ap-row:has(input[value="${name}"])`);
async function noOverflow(page,label){assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),label);}
await mkdir("qa-screenshots",{recursive:true});
try{
 for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"],[1280,"actual"]]){
   const {page,cx,region,errors}=await open(width,daily);
   try{
    const before=await read(page);
    const input=region.getByRole("textbox",{name:"Prepara un borrador"});
    await input.fill("Cobro 600 cada viernes, renta 900 el día 1 y gasolina 40 por semana");
    await region.getByRole("button",{name:"Interpretar texto local"}).click();
    const gas=rowBy(region,"gasolina");await gas.getByRole("textbox",{name:"Monto",exact:true}).waitFor();
    assert.match(await region.innerText(),/Falta una fecha válida/);
    await gas.locator('input[type="date"]').fill("2027-01-07");
    await region.getByRole("button",{name:"Tipo, categoría y repetición",exact:true}).first().click();
    const summary=region.getByLabel("Resumen del borrador");
    assert.match(await summary.innerText(),/\$3,000\.00/);assert.match(await summary.innerText(),/\$1,060\.00/);
    const storedBefore=await read(page);
    assert.deepEqual(storedBefore.txns,before.txns);assert.deepEqual(storedBefore.plans,before.plans);
    await page.reload();await page.getByRole("region",{name:"Planificación asistida"}).getByRole("button",{name:"Continuar borrador"}).click();
    const reopened=page.getByRole("region",{name:"Planificación asistida"});assert.match(await reopened.getByLabel("Resumen del borrador").innerText(),/\$3,000\.00/);
    assert.match(await reopened.getByLabel("Resumen del borrador").innerText(),/\$1,060\.00/);
    assert.match(await reopened.getByLabel("Coincidencias por revisar").innerText(),/movimientos/);
    const save=reopened.getByRole("button",{name:"Guardar 10 previstos",exact:true});
    assert.equal(await save.isDisabled(),true);
    await reopened.getByRole("checkbox",{name:/Revisé las coincidencias/}).check();
    assert.equal(await save.isDisabled(),false);
    await noOverflow(page,`normal ${width}`);
    const box=await save.boundingBox();assert.ok(box&&box.height>=44);
    await reopened.getByLabel("Resumen del borrador").scrollIntoViewIfNeeded();
    await page.screenshot({path:`qa-screenshots/assisted-planning-draft-${width}.png`});
    // Two presses in the same synchronous task, only one commit.
    await save.evaluate(button=>{button.click();button.click();});
    await reopened.getByRole("status").filter({hasText:"10 previstos guardados"}).waitFor();
    const saved=await read(page);assert.deepEqual(saved.txns,before.txns);
    assert.equal(saved.plans.length,10);assert.equal(new Set(saved.plans.map(p=>p.creationId)).size,10);
    assert.ok(saved.plans.every(p=>p.paidTxnId==null));
    const existing=reopened.locator(".s-ap-existing");
    await existing.getByRole("button",{name:/Vincular movimiento #1/}).waitFor();
    page.once("dialog",dialog=>dialog.accept());await existing.getByRole("button",{name:/Vincular movimiento #1/}).click();
    await reopened.getByRole("status").filter({hasText:"Vínculo confirmado"}).waitFor();
    const linked=await read(page);assert.deepEqual(linked.txns,before.txns);
    assert.equal(linked.plans.find(p=>p.name==="renta").paidTxnId,1);
    assert.equal(linked.plans.length,10);
    assert.deepEqual(errors,[]);await noOverflow(page,`linked ${width}`);
    console.log("PASS",width,daily,"five Fridays, draft recovery, independent confirmation, no real records created, explicit link");
   }finally{await cx.close();}
 }
 {
   const model=fixture();model.txns=[];
   const {page,cx,region,errors}=await open(320,"actual",model);
   try{
    const before=await read(page);
    await region.getByRole("textbox",{name:"Prepara un borrador"}).fill("Cobro 380 el día 8; comida 180 el día 7");
    await region.getByRole("button",{name:"Interpretar texto local"}).click();
    // The global daily capsule reopens the existing profile/month draft,
    // never seeds a second draft or mutates the ledger.
    await region.getByRole("button",{name:"Cerrar planificador"}).click();
    await page.locator(".pf-island-trigger").click();
    const popup=page.getByRole("region",{name:"Avisos del panel"});
    const continueDraft=popup.getByRole("link",{name:/Continuar borrador del presupuesto/});
    await continueDraft.waitFor();
    await continueDraft.click();
    await region.getByRole("button",{name:"Cerrar planificador"}).waitFor();
    assert.deepEqual((await read(page)).txns,before.txns);
    const f=region.getByLabel("Escenario de saldo proyectado");
    await f.getByRole("textbox",{name:"Saldo inicial antes de las partidas pendientes"}).fill("100");
    assert.match(await f.innerText(),/2027-01-07 · \$80\.00/);assert.match(await f.innerText(),/\$300\.00/);
    await f.getByRole("combobox",{name:"Compra flexible"}).selectOption({label:"comida · $180.00 · 2027-01-07"});
    await f.locator('input[type=date]').fill("2027-01-08");
    assert.match(await f.getByLabel("Comparación de escenarios").innerText(),/\$80\.00/);
    await f.getByRole("checkbox",{name:/después del cobro/}).check();
    assert.match(await f.getByLabel("Comparación de escenarios").innerText(),/\$100\.00/);
    assert.match(await f.getByLabel("Comparación de escenarios").innerText(),/\$300\.00/);
    assert.deepEqual((await read(page)).plans,before.plans);assert.deepEqual((await read(page)).txns,before.txns);
    await f.scrollIntoViewIfNeeded();await page.screenshot({path:"qa-screenshots/assisted-planning-scenario-320.png"});
    await page.evaluate(()=>document.documentElement.style.fontSize="200%");await noOverflow(page,"200% typography");
    assert.deepEqual(errors,[]);console.log("PASS 320: Thursday shortage, payday ordering, temporary scenario, no money writes, 200% type");
   }finally{await cx.close();}
 }
 {
   const model=fixture();model.txns=[];
   const {page,cx,region,errors}=await open(390,"actual",model);
   try{
    await region.getByRole("textbox",{name:"Prepara un borrador"}).fill("Cobro 50 el día 1; gasolina 40 por semana");
    await region.getByRole("button",{name:"Interpretar texto local"}).click();
    const before=await read(page);
    // Simulate losing the draft-cleanup acknowledgement after the financial
    // commit; local storage refuses only removal of completed rows.
    await page.evaluate(()=>{const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k.startsWith("panel-financiero-assistant-plan-v1:")&&JSON.parse(v).rows?.length===1&&JSON.parse(v).rows[0].name==="gasolina")throw new Error("QA cleanup lost");return set.call(this,k,v);};});
    await cx.setOffline(true);
    await region.getByRole("button",{name:"Guardar 1 previsto válido"}).click();
    await region.getByRole("status").filter({hasText:"Previstos guardados"}).waitFor();
    assert.equal((await read(page)).plans.length,1);
    assert.deepEqual((await read(page)).txns,before.txns);
    await cx.setOffline(false);
    await page.reload();const planner=page.getByRole("region",{name:"Planificación asistida"});await planner.getByRole("button",{name:"Continuar borrador"}).click();
    assert.match(await planner.innerText(),/Falta una fecha válida/);
    await planner.getByRole("button",{name:"Guardar 1 previsto válido"}).click();
    await planner.getByRole("status").filter({hasText:"1 previsto guardado"}).waitFor();
    const retry=await read(page);assert.equal(retry.plans.length,1);assert.deepEqual(retry.txns,before.txns);
    // Another local household must not inherit this unfinished row.
    await page.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.household.name="Otro hogar ficticio";localStorage.setItem(k,JSON.stringify(m));},key);
    await page.reload();await planner.getByRole("button",{name:"Planificar",exact:true}).click();
    assert.equal(await rowBy(planner,"gasolina").count(),0);
    assert.deepEqual(errors,[]);
    console.log("PASS 390: offline partial confirmation, interrupted cleanup retry idempotent, profile-isolated draft");
   }finally{await cx.close();}
 }
 {
   const model=fixture();model.accounts=[
     {id:1,name:"Banco QA origen",kind:"banco",openingBalance:100,sortOrder:1,notes:null},
     {id:2,name:"Banco QA destino",kind:"banco",openingBalance:0,sortOrder:2,notes:null}
   ];
   const monthId=model.months[0].id;
   model.txns=[
     {id:11,creationId:"a".repeat(32),monthId,week:1,section:"transferencia",name:"Transferencia QA",amount:50.01,date:"2027-01-01",accountId:1,transferGroupId:10,transferLeg:"out",sortOrder:1,notes:null,paid:null},
     {id:12,creationId:"b".repeat(32),monthId,week:1,section:"transferencia",name:"Transferencia QA",amount:50.01,date:"2027-01-01",accountId:2,transferGroupId:10,transferLeg:"in",sortOrder:2,notes:null,paid:null}
   ];
   const {page,cx,region,errors}=await open(390,"v3",model);
   try{
     const before=await read(page);
     const period=region.getByRole("combobox",{name:/Periodo de planificación/});
     await period.selectOption("pay:2027-01-29");
     assert.match(await region.innerText(),/2027-01-29 a 2027-02-04/);
     await period.selectOption("pay:2027-01-01");
     const transfer=region.getByRole("region",{name:"Transferencias del borrador"}).locator(".s-ap-row").first();
     await transfer.getByLabel("Concepto").fill("Transferencia QA");
     const row=rowBy(region,"Transferencia QA");
     await row.getByLabel("Monto").fill("50.01");
     await row.getByLabel("Fecha").fill("2027-01-01");
     await row.getByLabel("Cuenta de origen").selectOption("1");
     await row.getByLabel("Cuenta de destino").selectOption("2");
     await row.getByLabel("Repetición").selectOption("weekly");
     await row.getByLabel("Aplicación").selectOption("future");
     await page.reload();
     await region.getByRole("button",{name:"Continuar borrador"}).click();
     const recovered=rowBy(region,"Transferencia QA");
     assert.equal(await recovered.getByLabel("Monto").inputValue(),"50.01");
     assert.equal(await recovered.getByLabel("Cuenta de origen").inputValue(),"1");
     assert.equal(await recovered.getByLabel("Cuenta de destino").inputValue(),"2");
     assert.equal(await recovered.getByLabel("Aplicación").inputValue(),"future");
     assert.match(await region.innerText(),/2027-01-01 a 2027-01-07/);
     const summary=region.getByLabel("Resumen del borrador");assert.match(await summary.innerText(),/Salidas previstas\s*\$0\.00/);
     await region.getByRole("checkbox",{name:/Revisé las coincidencias/}).check();
     await region.getByRole("button",{name:"Guardar 1 previsto",exact:true}).click();
     await region.getByRole("status").filter({hasText:"1 previsto guardado"}).waitFor();
     const saved=await read(page);
     assert.deepEqual(saved.txns,before.txns);assert.deepEqual(saved.plans,before.plans);
     assert.equal(Object.keys(saved.settings.assistedPlanning.templates).length,1);
     assert.equal(Object.keys(saved.settings.assistedPlanning.transfers).length,1);
     const transfers=region.getByRole("region",{name:"Transferencias previstas guardadas"});
     page.once("dialog",dialog=>dialog.accept());
     await transfers.getByRole("button",{name:/Vincular transferencia #11\/#12/}).click();
     await transfers.getByText("Vinculada a transferencia real").waitFor();
     assert.deepEqual((await read(page)).txns,before.txns);
     await transfers.scrollIntoViewIfNeeded();await page.screenshot({path:"qa-screenshots/assisted-planning-transfer-390.png"});
     page.once("dialog",dialog=>dialog.accept());
     await transfers.getByRole("button",{name:"Quitar vínculo de transferencia"}).click();
     await transfers.getByText("Prevista · no afecta el presupuesto").waitFor();
     assert.deepEqual((await read(page)).txns,before.txns);
     await period.selectOption("pay:2027-01-29");
     await region.getByRole("button",{name:"Preparar borrador de recurrentes"}).click();
     await rowBy(region,"Transferencia QA").waitFor();
     assert.match(await rowBy(region,"Transferencia QA").innerText(),/Plantilla del hogar/);
     assert.deepEqual((await read(page)).txns,before.txns);
     await noOverflow(page,"390 transfer/template");
     await page.screenshot({path:"qa-screenshots/assisted-planning-template-390.png"});
     assert.deepEqual(errors,[]);
     console.log("PASS 390: explicit Friday–Thursday period, household template, paired transfer link and revocation without ledger writes");
   }finally{await cx.close();}
 }
}finally{await browser.close();}
