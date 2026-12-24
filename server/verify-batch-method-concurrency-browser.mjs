import "./browserFailureAnnotation.mjs";
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {initialData} from './initial.js';
import {seedToModel} from '../src/clientStore.js';
import {pairKey} from './reconciliationReviews.js';
const today=new Date("2026-12-24T12:00:00-05:00"),key="panel-financiero-model-v1",url=process.env.QA_BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const m=seedToModel(initialData(today));
m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1}];
m.categories=["Gasto QA","Otro QA"].map((name,id)=>({id:id+1,name,group:"variable",sortOrder:id}));
m.txns=[1,2,3,4].map(id=>({id,monthId:1,week:4,name:"Gasto QA",notes:"Compra QA "+id,section:"variable",amount:id===4?2.25:id+0.25,date:"2026-12-22",accountId:1,sortOrder:id,method:null}));
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
const cx=await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York"});
await cx.route("**/*",r=>r.request().url().startsWith(url)?r.continue():r.abort());
await cx.addInitScript(({m,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily:"v3"}));}},{m,key});
const p=await cx.newPage(),q=await cx.newPage();for(const page of [p,q]) {await page.clock.setFixedTime(today);page.setDefaultTimeout(7000);}
await p.goto(url+"#/plan");await q.goto(url+"#/hoy");await p.bringToFront();
const panel=p.getByRole("region",{name:"Editar movimientos en grupo"});
const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
// Independently persisted model edits simulate a second tab between preview and apply.
const mutate=async change=>{
 await q.bringToFront();
 await q.evaluate(({k,change})=>{
 const model=JSON.parse(localStorage.getItem(k));
 if(change.kind==="txn") Object.assign(model.txns.find(t=>t.id===change.id),change.patch);
 else if(change.kind==="debt") model.debts.push(change.debt);
 else if(change.kind==="review") model.settings.reconciliationReviews=change.reviews;
 else throw Error("Unknown test mutation");
 localStorage.setItem(k,JSON.stringify(model));
 },{k:key,change});
 await p.bringToFront();
};
// Completion restores keyboard focus to the editor toggle, which may scroll
// the document. Await that focus transition before starting a new gesture.
const editorFocused=()=>panel.getByRole("button",{name:"Cerrar edición en grupo"}).and(p.locator(":focus")).waitFor({state:"attached"});
const checkVisible=async name=>{
 const checkbox=panel.getByRole("checkbox",{name});
 // A tall, scrollable list may lie below the mobile viewport after focus
 // restoration. Center the actual control without competing smooth scrolling,
 // then require a real actionable checkbox check (never force it).
 await checkbox.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"}));
 await checkbox.check();
 assert.ok(await checkbox.isChecked());
};
const select=async()=>{await checkVisible(/Compra QA 1/);await checkVisible(/Compra QA 2/);};
const open=()=>panel.getByRole("button",{name:"Editar movimientos en grupo",exact:true}).click();
const close=async()=>{p.once("dialog",d=>d.accept());await panel.getByRole("button",{name:"Cerrar edición en grupo"}).click();};
const reviewMethod=async()=>{await select();await panel.getByLabel("Nuevo método de pago").fill("ACH");await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();};
await open();await reviewMethod();
await mutate({kind:"txn",id:2,patch:{amount:3.25}});
const stale=await get();await panel.getByRole("button",{name:"Aplicar métodos"}).click();
await panel.getByRole("alert").waitFor();assert.match(await panel.getByRole("alert").innerText(),/cambió/);assert.deepEqual(await get(),stale);console.log("PASS stale preview after another tab changes selected amount: entire batch rejected");
await close();await open();await reviewMethod();
await panel.getByRole("button",{name:"Aplicar métodos"}).click();await panel.getByText("Método actualizado en 2 movimientos.").waitFor();await editorFocused();
await mutate({kind:"txn",id:3,patch:{notes:"Conservar edición ajena"}});await panel.getByRole("button",{name:"Deshacer métodos (2)"}).click();await panel.getByText("Métodos restaurados.").waitFor();await editorFocused();
assert.equal((await get()).txns.find(t=>t.id===3).notes,"Conservar edición ajena");console.log("PASS second-tab unrelated edit retained during scoped undo");
await reviewMethod();await panel.getByRole("button",{name:"Aplicar métodos"}).click();await panel.getByText("Método actualizado en 2 movimientos.").waitFor();await editorFocused();
await mutate({kind:"txn",id:2,patch:{notes:"Cambio a seleccionado"}});const undoStale=await get();
await panel.getByRole("button",{name:"Deshacer métodos (2)"}).click();await panel.getByRole("alert").waitFor();assert.deepEqual(await get(),undoStale);console.log("PASS selected row updated elsewhere: all-or-nothing stale undo rejected");
await p.reload();await open();assert.equal(await panel.getByRole("button",{name:/Deshacer métodos/}).count(),0);assert.equal((await get()).txns.find(t=>t.id===1).method,"ACH");console.log("PASS reload keeps edits without exposing stale inverse");
await panel.getByRole("button",{name:"Clasificar categoría"}).click();await checkVisible(/Compra QA 1/);await checkVisible(/Cambio a seleccionado/);await panel.getByLabel("Categoría de destino").selectOption("Otro QA");
await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
await mutate({kind:"debt",debt:{id:91,name:"Otro QA",currentBalance:100,minPayment:5,apr:.1,sortOrder:1}});const debtNew=await get();
await panel.getByRole("button",{name:"Aplicar categorías"}).click();await panel.getByRole("alert").waitFor();assert.match(await panel.getByRole("alert").innerText(),/categoría cambió/);assert.deepEqual(await get(),debtNew);console.log("PASS destination becomes creditor in another tab: atomic classification refused");
await close();await open();await panel.getByRole("button",{name:"Añadir nota"}).click();await checkVisible(/Compra QA 4/);
await checkVisible(/Cambio a seleccionado/);await panel.getByLabel("Texto para añadir").fill("Nota QA");await panel.getByRole("button",{name:"Revisar 2 cambios"}).click();
const beforeReview=await get(),t2=beforeReview.txns.find(t=>t.id===2),t4=beforeReview.txns.find(t=>t.id===4);
await mutate({kind:"review",reviews:{"aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa":{action:"distinct",ids:[2,4],key:pairKey(t2,t4),at:today.toISOString()}}});
const protectedNew=await get();await panel.getByRole("button",{name:"Añadir notas"}).click();await panel.getByRole("alert").waitFor();assert.match(await panel.getByRole("alert").innerText(),/protegido/);assert.deepEqual(await get(),protectedNew);
console.log("PASS another tab adds reconciliation evidence after preview: whole note group rejected");
await cx.close();
}finally{await b.close();}
