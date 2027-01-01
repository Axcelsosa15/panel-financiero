import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {compute} from "./finance.js";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const key="panel-financiero-model-v1",origin=process.env.CAPTURE_PREVIEW_ORIGIN||"http://127.0.0.1:4173",base=origin+"/panel-financiero/#";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const wait=async(p,predicate)=>{for(let i=0;i<50;i++){if(await predicate())return;await p.waitForTimeout(80);}throw Error("Expected state did not arrive");};
try{
for(const [full,daily,width] of [["actual","actual",1440],["patrimonial","v3",390],["actual","actual",320],["patrimonial","v3",430]]){
 const today=new Date(2026,11,16),m=seedToModel(initialData(today));m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Ahorro QA",kind:"banco",openingBalance:500,sortOrder:2}];
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin+"/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({key,m,full,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}},{key,m,full,daily});
 const model=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 const go=async path=>{await p.goto(base+path);await p.locator("h1").first().waitFor()};
 const submitTwice=async form=>form.evaluate(e=>{e.dispatchEvent(new SubmitEvent("submit",{bubbles:true,cancelable:true}));e.dispatchEvent(new SubmitEvent("submit",{bubbles:true,cancelable:true}));});
 await go("/hoy/anotar");const quick=p.locator("form.s-quick");await quick.waitFor();await quick.locator("#s-quick-amount").fill("7.25");await submitTwice(quick);
 await wait(p,async()=> (await model()).txns.length>=1);await p.waitForTimeout(300);
 assert.equal((await model()).txns.length,1,"double submission of quick expense cannot create two transactions");
 await go("/cuentas");await p.getByLabel("Cuenta origen").selectOption("1");await p.getByLabel("Cuenta destino").selectOption("2");await p.getByLabel("Monto a transferir").fill("12.34");
 const transfer=p.getByLabel("Monto a transferir").locator("xpath=ancestor::form");await submitTwice(transfer);
 await wait(p,async()=> (await model()).txns.length>=3);await p.waitForTimeout(300);
 const legs=(await model()).txns.filter(t=>t.transferGroupId!=null);assert.equal(legs.length,2);assert.equal(new Set(legs.map(t=>t.transferGroupId)).size,1);
 await go("/plan");const batch=p.getByRole("form",{name:"Registrar varios gastos"});await batch.waitFor();
 // Every row owns real cells (not display:contents or a role on the input).
 // Compact cards hide visual headers but preserve the same AX table structure.
 const table=batch.getByRole("table",{name:"Gastos por registrar"});
 await p.evaluate(()=>{document.documentElement.style.fontSize="200%";});
 const ax=await p.accessibility.snapshot({root:await table.elementHandle(),interestingOnly:false});
 const flatten=node=>[node,...(node.children||[]).flatMap(flatten)];
 const nodes=flatten(ax);
 assert.deepEqual(nodes.filter(n=>n.role==="columnheader").map(n=>n.name.toLowerCase()),["concepto","monto","categoría","fecha","cuenta","quitar"]);
 assert.equal(nodes.filter(n=>n.role==="cell").length,18);
 assert.equal(await table.getByRole("row").count(),4);
 for(const i of [1,2,3])for(const [j,name] of ["Concepto","Monto","Categoría","Fecha","Cuenta","Quitar"].entries()){
  const label=j===5?`Quitar fila ${i}`:`${name}, fila ${i}`;
  const control=table.getByRole("row").nth(i).getByRole("cell").nth(j).getByLabel(label,{exact:true});
  assert.equal(await control.count(),1,label);
  assert.ok((await control.boundingBox()).height>=44,label+": target at 200% text");
 }
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"batch table remains responsive at 200% text");
 await table.getByLabel("Concepto, fila 1",{exact:true}).focus();
 const tabOrder=[];
 for(let i=0;i<40;i++){
  const label=await p.evaluate(()=>document.activeElement?.getAttribute("aria-label"));
  if(label&&label!==tabOrder.at(-1))tabOrder.push(label);
  if(label==="Concepto, fila 2")break;
  await p.keyboard.press("Tab");
 }
 assert.deepEqual(tabOrder,["Concepto, fila 1","Monto, fila 1","Categoría, fila 1","Fecha, fila 1","Cuenta, fila 1","Quitar fila 1","Concepto, fila 2"]);
 await p.evaluate(()=>{document.documentElement.style.fontSize="";});
 await batch.getByLabel("Concepto, fila 1").fill("QA lote uno");await batch.getByLabel("Monto, fila 1").fill("11.20");
 await batch.getByLabel("Concepto, fila 2").fill("QA lote dos");await batch.getByLabel("Monto, fila 2").fill("12.35");
 await batch.getByLabel("Cuenta, fila 1").selectOption("1");
 await batch.getByLabel("Cuenta, fila 2").selectOption("2");
 // A malformed second amount must not change meaning or commit the first valid row.
 const rawSecond=batch.getByLabel("Monto, fila 2"),beforeInvalid=await p.evaluate(k=>localStorage.getItem(k),key);
 for(const raw of ["-15","1e3","abc13","$15","1.234"]){
  await rawSecond.fill(raw);assert.equal(await rawSecond.inputValue(),raw,"preserve literal input");
  await batch.getByRole("button",{name:"Guardar 2 gastos"}).click();
  const alert=batch.getByRole("alert");await alert.getByText(/Fila 2:/).waitFor();
  assert.equal(await rawSecond.getAttribute("aria-invalid"),"true");
  assert.equal(await rawSecond.getAttribute("aria-describedby"),await alert.getAttribute("id"));
  assert.equal(await rawSecond.evaluate(el=>document.activeElement===el),true);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),beforeInvalid,"invalid row aborts whole batch, including earlier valid row");
  assert.equal(await batch.getByLabel("Monto, fila 1").inputValue(),"11.20");
  assert.equal(await rawSecond.inputValue(),raw);
 }
 await batch.getByRole("button",{name:"Quitar fila 2",exact:true}).click();
 assert.equal(await batch.getByRole("alert").count(),0,"removed error must not point at another row");
 await batch.getByRole("button",{name:"+ Añadir fila",exact:true}).click();
 await batch.getByLabel("Concepto, fila 2").fill("QA lote dos");
 await batch.getByLabel("Monto, fila 2").fill("12,35");
 await batch.getByLabel("Cuenta, fila 2").selectOption("2");
 // A selected account without an amount is not a disposable empty row.
 await batch.getByLabel("Cuenta, fila 3").selectOption("1");
 const beforeModel=await model();
 const before=beforeModel.txns.length;
 await batch.getByRole("button",{name:"Guardar 2 gastos"}).click();
 await batch.getByRole("alert").getByText(/Fila 3: falta el monto/).waitFor();
 assert.equal((await model()).txns.length,before);
 await batch.getByLabel("Cuenta, fila 3").selectOption("");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
 // Inject storage-full failure on precisely the second batch write; first
 // write remains confirmed. Retry must submit only the still-visible row.
 await p.evaluate(({key,before})=>{const original=Storage.prototype.setItem;let failed=false;Storage.prototype.setItem=function(k,v){if(k===key&&!failed&&JSON.parse(v).txns.length===before+2){failed=true;throw new DOMException("QA quota","QuotaExceededError");}return original.call(this,k,v);};},{key,before});
 await submitTwice(batch);await batch.getByText(/Se guardaron 1 de 2/).waitFor();
 assert.equal((await model()).txns.length,before+1);
 assert.equal(await batch.getByLabel("Concepto, fila 1").inputValue(),"QA lote dos");
 assert.equal(await batch.getByLabel("Monto, fila 1").inputValue(),"12,35");
 assert.equal(await batch.getByLabel("Cuenta, fila 1").inputValue(),"2");
 // The visible weekly totals and list refresh from the confirmed first write.
 assert.ok(await p.getByText(/QA lote uno/).count()>0);
 await batch.getByRole("button",{name:"Guardar 1 gasto"}).click();
 await wait(p,async()=> (await model()).txns.length===before+2);
 assert.equal((await model()).txns.filter(t=>t.notes==="QA lote uno").length,1);assert.equal((await model()).txns.filter(t=>t.notes==="QA lote dos").length,1);
 assert.equal((await model()).txns.find(t=>t.notes==="QA lote uno").accountId,1);
 assert.equal((await model()).txns.find(t=>t.notes==="QA lote dos").accountId,2);
 const saldo=(state,id)=>Math.round(compute(state,today).accounts.rows.find(a=>a.id===id).balanceToday*100);
 const afterModel=await model();
 assert.equal(saldo(beforeModel,1)-saldo(afterModel,1),1120,"cuenta 1: exactitud en centavos");
 assert.equal(saldo(beforeModel,2)-saldo(afterModel,2),1235,"cuenta 2: exactitud en centavos");
 // Account create storage failure leaves the exact draft ready to retry.
 await go("/cuentas");const accountBefore=(await model()).accounts.length;
 await p.getByLabel("Nombre de la cuenta").fill("Cuenta nueva QA");await p.getByLabel("Saldo inicial",{exact:true}).fill("45.67");
 await p.evaluate(({key,accountBefore})=>{const original=Storage.prototype.setItem;let failed=false;Storage.prototype.setItem=function(k,v){if(k===key&&!failed&&JSON.parse(v).accounts.length===accountBefore+1){failed=true;throw new DOMException("QA quota","QuotaExceededError");}return original.call(this,k,v);};},{key,accountBefore});
 await p.getByRole("button",{name:"Agregar cuenta",exact:true}).click();await p.getByText(/almacenamiento del navegador está lleno/).first().waitFor();
 assert.equal(await p.getByLabel("Nombre de la cuenta").inputValue(),"Cuenta nueva QA");assert.equal(await p.getByLabel("Saldo inicial",{exact:true}).inputValue(),"45.67");
 assert.equal((await model()).accounts.length,accountBefore);
 await p.getByRole("button",{name:"Agregar cuenta",exact:true}).click();await wait(p,async()=>(await model()).accounts.length===accountBefore+1);
 assert.equal((await model()).accounts.find(a=>a.name==="Cuenta nueva QA").openingBalance,45.67);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS rapid submits and partial batch/account recovery",full,daily,width);
}
}finally{await browser.close();}
