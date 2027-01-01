/** End-to-end feature parity across all four surfaces.
 * Synthetic reconciliation, category rename, future payments, portfolio & funding.
 */
import "./browserFailureAnnotation.mjs";
import {waitForPageState} from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {addPlan} from "./plansJournal.js";
import {compute} from "./finance.js";
const today=new Date("2026-12-15T12:00:00"),date="2026-12-15",raw=initialData(today);
raw.settings.householdName="QA cross-product";
raw.categories.push({group:"variable",name:"Compartida QA",sortOrder:20},{group:"fijo",name:"Compartida QA",sortOrder:20});
raw.transactions.push(
 {monthLabel:raw.months[0].label,week:3,section:"variable",name:"Compartida QA",date,amount:19.95,sortOrder:1},
 {monthLabel:raw.months[0].label,week:3,section:"variable",name:"Compartida QA",date,amount:19.95,sortOrder:2},
 {monthLabel:raw.months[0].label,week:3,section:"fijo",name:"Compartida QA",date,amount:33.20,sortOrder:1},
 {monthLabel:raw.months[0].label,week:3,section:"variable",name:"Sin cuenta QA",date,amount:7.35,sortOrder:3}
);
raw.budget.push({group:"variable",name:"Compartida QA",monthlyAmount:100,sortOrder:1},{group:"fijo",name:"Compartida QA",monthlyAmount:33.2,dueDay:15,sortOrder:1});
const initial=seedToModel(raw);initial.accounts.push({id:101,name:"Banco QA",kind:"banco",openingBalance:800,sortOrder:1});
initial.txns.forEach((t,i)=>{if(i<3)t.accountId=101;});
const fail=x=>{throw Error(x)};
initial.plans=addPlan(initial.plans,{name:"Ingreso QA previsto",section:"ingreso",dueDate:date,amount:100.01,accountId:101},fail);
initial.plans=addPlan(initial.plans,{name:"Salida QA prevista",section:"variable",dueDate:date,amount:40.01,accountId:101},fail);
initial.investmentAccounts.push({id:401,name:"Cuenta inv QA",notes:null,sortOrder:1});initial.investments.push({id:402,name:"Activo QA",assetClass:"otro",currentValue:300.50,costBasis:200,investmentAccountId:401,sortOrder:1,notes:null});
initial.investmentGoals.push({id:403,name:"Meta inv QA",targetAmount:1000,targetDate:date,investmentAccountId:401,sortOrder:1,notes:null});
initial.propEvals.push({id:404,firmName:"Firma QA",label:"QA prueba",cost:30.01,purchaseDate:date,status:"aprobada",payoutAmount:150.25,payoutDate:null,notes:null,sortOrder:1});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
const key="panel-financiero-model-v1",base="http://127.0.0.1:4173/panel-financiero/#";
const modes=[{name:"actual-full",daily:"actual",full:"actual",simple:false},{name:"patrimonial",daily:"v3",full:"patrimonial",simple:false},{name:"actual-daily",daily:"actual",full:"patrimonial",simple:true},{name:"v3",daily:"v3",full:"patrimonial",simple:true}];
const results=[];
try{
for(const mode of modes)for(const width of [390,1440]){
 const cx=await browser.newContext({viewport:{width,height:900},serviceWorkers:"block",reducedMotion:"reduce"});await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(15000);const dialogs=[];p.on("dialog",async d=>{dialogs.push({type:d.type(),message:d.message()});if(d.type()==="confirm")await d.accept();else await d.dismiss()});const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(today);
 if(width===390){const cdp=await cx.newCDPSession(p);await cdp.send("Emulation.setCPUThrottlingRate",{rate:3});}
 await p.addInitScript(({model,mode,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:mode.daily,full:mode.full}));}},{model:initial,mode,key});
 const model=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),go=async route=>{await p.goto(base+route);await p.locator("h1").first().waitFor();},paths=mode.simple?{detail:"/plan/movimientos",cat:"/herramientas/categorias",equity:"/patrimonio/capital",fund:"/patrimonio/fondeo"}:{detail:"/detalle",cat:"/categorias",equity:"/equity",fund:"/prop-firms"};
 const start=await (async()=>{await go(paths.detail);return model();})();
 // Name equality in two sections is intentional; #214 must rename only one group.
 await go(paths.cat);const cat=start.categories.find(c=>c.group==="variable"&&c.name==="Compartida QA");
 const edit=p.locator("#cat-item-"+cat.id+" input");await edit.fill("Variable renombrada QA");await edit.press("Enter");
 await p.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key)).categories.some(c=>c.id===id&&c.name==="Variable renombrada QA"),{key,id:cat.id});
 const renamed=await model();
 assert.equal(renamed.txns.filter(t=>t.section==="variable"&&t.name==="Variable renombrada QA").length,2);
 assert.equal(renamed.txns.filter(t=>t.section==="fijo"&&t.name==="Compartida QA").length,1);
 assert.equal(renamed.budgetLines.find(b=>b.group==="fijo").name,"Compartida QA");
 // Reconciliation must preserve raw records and correct account reference.
 await go(paths.detail+"#duplicados");
 const one=renamed.txns[0].id,two=renamed.txns[1].id;
 await p.getByRole("button",{name:"Son distintos",exact:true}).first().click();
 await go(paths.detail+"#revisados");await p.getByRole("button",{name:"Reabrir revisión",exact:true}).first().waitFor();
 assert.deepEqual((await model()).txns,renamed.txns);
 await p.getByRole("button",{name:"Reabrir revisión",exact:true}).first().click();
 await go(paths.detail+"#duplicados");await p.getByRole("button",{name:"Conservar #"+one+" y excluir #"+two,exact:true}).click();
 const confirm=p.getByRole("button",{name:"Confirmar exclusión",exact:true});assert.ok(await confirm.isDisabled());
 await p.getByLabel("Motivo de la exclusión").fill("Solo fixture QA");await confirm.click();
 await go(paths.detail+"#excluidos");await p.getByText("Excluido de los totales · #"+two,{exact:true}).waitFor();assert.deepEqual((await model()).txns,renamed.txns);
 await p.getByRole("button",{name:"Restaurar movimiento",exact:true}).click();
 await go(paths.detail+"#sin-cuenta");const missing=renamed.txns.find(t=>t.accountId==null).id;
 await p.getByLabel("Asignar cuenta a "+missing).selectOption("101");
 await p.waitForFunction(({key,id})=>JSON.parse(localStorage.getItem(key)).txns.some(t=>t.id===id&&t.accountId===101),{key,id:missing});
 assert.equal((await model()).txns.length,renamed.txns.length);
 // Planned income/expense create exactly one linked record each. Same shared data across surfaces.
 for(const [name,label,amount] of [["Ingreso QA previsto","Recibido",97.43],["Salida QA prevista","Pagado",39.19]]){
  await go("/metas");const before=await model(),plan=before.plans.find(x=>x.name===name);const row=p.locator("#plan-"+plan.id);await row.getByRole("button",{name:label,exact:true}).click();
  const form=p.getByRole("region",{name:"Confirmar movimiento previsto"});await form.getByLabel("Monto real").fill(String(amount));await form.getByLabel("Cuenta",{exact:true}).selectOption("101");
  await form.getByRole("button",{name:"Confirmar movimiento",exact:true}).click();await form.waitFor({state:"detached"});
  const after=await model();assert.equal(after.txns.length,before.txns.length+1);
  const link=after.plans.find(x=>x.id===plan.id).paidTxnId,txn=after.txns.find(t=>t.id===link);assert.equal(txn.amount,amount);assert.equal(txn.accountId,101);
 }
 await go(paths.equity);const prior=await model(),valueBefore=compute(prior,today).balance.netWorth;
 const accountRow=p.locator("tr").filter({has:p.getByLabel("Nombre de Cuenta inv QA",{exact:true})});
 // On mobile the account is a compact disclosure; open it before editing.
 const toggle=p.getByRole("button",{name:"Cuenta de inversión Cuenta inv QA",exact:true});
 await accountRow.waitFor({state:"attached"});
 if(await toggle.isVisible() && await toggle.getAttribute("aria-expanded")==="false")await toggle.click();
 const deleteAccount=accountRow.getByRole("button",{name:"Quitar",exact:true});
 // PF-AUDIT-016: an attached goal cannot silently become portfolio-wide.
 const beforeBlocked=await model(),dialogCount=dialogs.length;
 await deleteAccount.click();
 assert.equal(dialogs.length,dialogCount+1);
 assert.equal(dialogs.at(-1).type,"alert");
 assert.match(dialogs.at(-1).message,/La meta «Meta inv QA» mide esta cuenta/);
 assert.deepEqual(await model(),beforeBlocked,"blocked removal cannot change the record");
 await p.getByLabel("Alcance de Meta inv QA",{exact:true}).selectOption("");
 await waitForPageState(p,key=>JSON.parse(localStorage.getItem(key)).investmentGoals.find(g=>g.id===403)?.investmentAccountId===null,key,15000);
 assert.ok((await model()).investmentAccounts.some(a=>a.id===401));
 if(await toggle.isVisible() && await toggle.getAttribute("aria-expanded")==="false")await toggle.click();
 await deleteAccount.click();
 await waitForPageState(p,key=>!JSON.parse(localStorage.getItem(key)).investmentAccounts.some(a=>a.id===401),key,15000);
 const unlinked=await model();assert.equal(unlinked.investments.find(x=>x.id===402).investmentAccountId,null);assert.equal(unlinked.investmentGoals.find(x=>x.id===403).investmentAccountId,null);assert.equal(compute(unlinked,today).balance.netWorth,valueBefore,"unlink doesn't lose wealth");
 await go(paths.fund);const fundBefore=await model(),fundValBefore=compute(fundBefore,today).balance.netWorth;
 await p.getByRole("button",{name:"Marcar pagada"}).click();await p.waitForFunction(key=>JSON.parse(localStorage.getItem(key)).propEvals.some(x=>x.id===404&&x.status==="pagada"),key);
 const fundAfter=await model();assert.ok(fundAfter.propEvals[0].payoutDate);assert.deepEqual(fundAfter.txns,fundBefore.txns,"a payout mark must not duplicate ledger income");
 assert.equal(compute(fundAfter,today).balance.netWorth,fundValBefore,"payout mark is not double-counted in net worth");
 assert.deepEqual(errors,[]);results.push({mode:mode.name,width,ok:true});console.log("PASS",mode.name,width,"scoped rename, reconciliation, planned shifts, portfolio unlink, payout");await cx.close();
}
console.log("SUMMARY",JSON.stringify(results));
}finally{await browser.close();}
