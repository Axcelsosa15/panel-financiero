import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",now=new Date(2026,11,24,12),key="panel-financiero-model-v1";
const model=seedToModel(initialData(now));model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:20,sortOrder:2}];
model.txns=[];model.plans=[{id:1,name:"Plan sin movimientos QA",amount:10,section:"variable",dueDate:"2026-12-26",accountId:1,saved:0,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined,args:["--no-sandbox"]});
try{for(const width of [320,390,430]){
 const cx=await b.newContext({viewport:{width,height:width===320?568:width===390?844:932},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();p.setDefaultTimeout(6000);let errors=[],dialogs=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{dialogs.push(d.message());d.dismiss();});await p.clock.setFixedTime(now);
 await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));localStorage.setItem("panel-financiero-vidrio","on");}},{model,key});
 await p.goto(root+"#/patrimonio");
 const row=p.locator("#cuenta-2"),name=row.getByRole("textbox",{name:"Nombre de Efectivo QA"});
 await name.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await name.fill(" BANCO QA ");
 const msg=row.getByRole("status").filter({hasText:"Ya tienes una cuenta con ese nombre."});await msg.waitFor();
 assert.equal(await name.getAttribute("aria-invalid"),"true");
 assert.equal(await name.getAttribute("aria-describedby"),await msg.getAttribute("id"));
 await name.press("Enter");assert.equal(await name.inputValue()," BANCO QA ");
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await p.screenshot({path:"qa-evidence/account-duplicate-"+width+".png"});
 await name.fill("Efectivo QA nuevo");assert.equal(await name.getAttribute("aria-invalid"),null);await name.press("Enter");
 await waitForPageState(p, ({key})=>JSON.parse(localStorage.getItem(key)).accounts.find(a=>a.id===2)?.name==="Efectivo QA nuevo", {key}, 6000);
 const plan=p.locator("#cuenta-1"),remove=plan.getByRole("button",{name:"Quitar Banco QA"});
 assert.equal(await remove.isDisabled(),true);
 const link=plan.getByRole("link",{name:"Ver plan en Metas →"});await link.waitFor();
 assert.match(await plan.innerText(),/1 plan vinculado/);
 const linked=await remove.getAttribute("aria-describedby");assert.equal(await p.locator("#"+linked).count(),1);
 assert.equal(await link.getAttribute("href"),"#/metas#plan-1");
 await link.scrollIntoViewIfNeeded();await p.screenshot({path:"qa-evidence/account-plan-"+width+".png"});
 await link.tap();assert.equal(new URL(p.url()).hash,"#/metas#plan-1");await p.locator("#plan-1").waitFor();
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).accounts.length,key),2);
 assert.deepEqual(dialogs,[]);assert.deepEqual(errors,[]);
 console.log("PASS",width,"duplicate rename blocked, correction saved, plan-only CTA no confirmation");await cx.close();
}
// L2-10 y L2-30: un doble toque crea una sola evaluación y una sola meta, y
// Fondeo muestra primero lo activo con las quemadas plegadas.
for(const [ruta,capital] of [["#/prop-firms","#/equity"],["#/patrimonio/fondeo","#/patrimonio/capital"]])for(const width of [320,390]){
 const label=ruta+" "+width,fondeo=structuredClone(model);
 fondeo.propEvals=[
  ...Array.from({length:10},(_,i)=>({id:i+1,firmName:"Quemada "+(i+1),label:null,cost:50,purchaseDate:`2026-10-${String(i+1).padStart(2,"0")}`,status:"quemada",payoutAmount:null,payoutDate:null,notes:null,sortOrder:i+1})),
  {id:11,firmName:"Pagada QA",cost:100,purchaseDate:"2026-09-01",status:"pagada",payoutAmount:300,payoutDate:"2026-10-01",sortOrder:11},
  {id:12,firmName:"Con pago suelto",cost:80,purchaseDate:"2026-08-01",status:"quemada",payoutAmount:120,payoutDate:null,sortOrder:12},
  {id:13,firmName:"Aprobada QA",cost:90,purchaseDate:"2026-11-01",status:"aprobada",payoutAmount:null,payoutDate:null,sortOrder:13},
  {id:14,firmName:"Activa vieja",cost:70,purchaseDate:"2026-11-02",status:"activa",payoutAmount:null,payoutDate:null,sortOrder:14},
 ];
 const cx=await b.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 const p=await cx.newPage();p.setDefaultTimeout(8000);const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());await p.clock.setFixedTime(now);
 await p.addInitScript(({model,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}},{model:fondeo,key});
 const leer=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 // Dos envíos en la misma vuelta de React: el caso más duro del doble toque.
 const dosVeces=form=>form.evaluate(node=>{node.requestSubmit();node.requestSubmit();});
 const romper=()=>p.evaluate(()=>{const real=Storage.prototype.setItem;window.__reparar=()=>{Storage.prototype.setItem=real;};Storage.prototype.setItem=function(k,v){if(k==="panel-financiero-model-v1")throw new DOMException("lleno","QuotaExceededError");return real.call(this,k,v);};});
 await p.goto(root+ruta);
 const nombres=()=>p.getByRole("textbox",{name:/^Firma /}).evaluateAll(all=>all.map(n=>n.value));
 const nombre=p.getByRole("combobox",{name:"Nombre de la prop firm"}).or(p.getByRole("textbox",{name:"Nombre de la prop firm"}));
 await nombre.waitFor();
 assert.deepEqual(await nombres(),["Activa vieja","Aprobada QA","Con pago suelto","Pagada QA"],label+": lo vivo primero, quemadas plegadas");
 const quemadas=p.getByRole("button",{name:/^Quemadas \(10\)/});
 assert.equal(await quemadas.getAttribute("aria-expanded"),"false");assert.ok((await quemadas.boundingBox()).height>=44,label+": Quemadas táctil");
 const total=await p.locator("tr.table-total").innerText();
 await quemadas.tap();assert.equal((await nombres()).length,14,label+": se abren con un toque");assert.equal((await nombres())[4],"Quemada 10",label+": la más reciente primero");
 assert.equal(await p.locator("tr.table-total").innerText(),total,label+": los totales no cambian");
 await quemadas.tap();

 const alta=p.locator("form.add-form").filter({has:nombre});
 await nombre.fill("Nueva QA");await alta.getByLabel("Costo de la compra").fill("60");
 await romper();await dosVeces(alta);await alta.locator("button[type=submit]:not([disabled])").waitFor();
 assert.equal(await nombre.inputValue(),"Nueva QA",label+": si falla se queda lo escrito");assert.equal((await leer()).propEvals.length,14);
 await p.evaluate(()=>window.__reparar());await dosVeces(alta);
 await p.getByText("Agregada: Nueva QA",{exact:true}).waitFor();
 assert.equal((await leer()).propEvals.filter(e=>e.firmName==="Nueva QA").length,1,label+": una sola evaluación");
 assert.equal((await nombres())[0],"Nueva QA",label+": la activa de hoy sale primero");
 assert.ok((await alta.locator("button[type=submit]").boundingBox()).height>=44);

 await p.getByRole("button",{name:"Marcar pagada",exact:true}).tap();
 await waitForPageState(p,({key})=>JSON.parse(localStorage.getItem(key)).propEvals.find(e=>e.id===12).status==="pagada",{key},6000);
 assert.equal((await leer()).propEvals.find(e=>e.id===12).payoutDate,"2026-12-24");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": no se sale");
 await p.screenshot({path:`qa-screenshots/70-fondeo-${width}-${ruta.includes("prop")?"completo":"simple"}.png`,fullPage:true});

 await p.goto(root+capital);
 const meta=p.getByLabel("Nombre de la meta"),metas=p.locator("form.add-form").filter({has:meta});
 await meta.fill("Meta QA");await metas.getByLabel("Monto meta").fill("1000");await dosVeces(metas);
 await p.getByText("Meta agregada: Meta QA",{exact:true}).waitFor();
 assert.equal((await leer()).investmentGoals.length,1,label+": una sola meta");
 assert.equal(await meta.inputValue(),"");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+": Capital no se sale");
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS",label,"sin duplicados y activas primero");
}
// Same partial evidence in Fondeo, filtered rows, and Balance on mobile.
for (const width of [320,390,430]) {
 const cx=await b.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 const p=await cx.newPage(),fixture=structuredClone(model);
 fixture.propEvals=[
  {id:21,firmName:"Sin monto QA",cost:null,status:"pagada",payoutAmount:null,purchaseDate:"2026-12-20",sortOrder:1},
  {id:22,firmName:"Con monto QA",cost:10.01,status:"pagada",payoutAmount:15.03,purchaseDate:"2026-12-21",sortOrder:2},
  {id:23,firmName:"Costo cero QA",cost:0,status:"activa",purchaseDate:"2026-12-22",sortOrder:3},
 ];
 await p.clock.setFixedTime(now);
 await p.addInitScript(({fixture,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}},{fixture,key});
 await p.goto(root+"#/patrimonio/fondeo");
 const headline=p.getByText("Neto parcial $5.02 · importes por confirmar",{exact:true}); await headline.waitFor();
 assert.equal(await headline.locator("..").evaluate(el=>el.classList.contains("ops-good")),false);
 assert.ok(await p.getByText("1 costo por confirmar").count());
 assert.ok(await p.getByText(" · parcial",{exact:false}).count());
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await p.goto(root+"#/patrimonio/balance");
 await p.getByRole("link",{name:"Neto parcial · importes por confirmar"}).first().waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 // Entirely unknown is displayed as an em dash, not an apparent $0 result.
 await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.propEvals=[m.propEvals[0]];localStorage.setItem(k,JSON.stringify(m));},key);
 await p.reload();
 const unknownLink=p.getByRole("link",{name:"Neto por confirmar"}).first();await unknownLink.waitFor();
 await p.goto(root+"#/patrimonio/fondeo");
 await p.getByText("Neto por confirmar",{exact:true}).waitFor();
 assert.equal(await p.locator(".ops-cell").filter({hasText:"Pagos recibidos"}).locator(".ops-value").textContent(),"—");
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await cx.close();
}
// Temporal evidence: future and malformed dates are not cash received today.
for (const width of [320,390,430]) {
 const cx=await b.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 const p=await cx.newPage(),fixture=structuredClone(model);fixture.txns=[];
 fixture.propEvals=[
  {id:31,firmName:"Real QA",cost:10.01,purchaseDate:"2026-12-20",status:"pagada",payoutAmount:15.03,payoutDate:"2026-12-24",sortOrder:1},
  {id:32,firmName:"Futuro QA",cost:100.01,purchaseDate:"2026-12-25",status:"pagada",payoutAmount:250.02,payoutDate:"2026-12-30",sortOrder:2},
  {id:33,firmName:"Inválido QA",cost:2.01,purchaseDate:"2026-02-30",status:"pagada",payoutAmount:9.03,payoutDate:"2026-12-40",sortOrder:3},
  {id:34,firmName:"Activa futura QA",cost:0,purchaseDate:"2026-12-26",status:"activa",sortOrder:4},
 ];
 await p.clock.setFixedTime(now);
 await p.addInitScript(({fixture,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}},{fixture,key});
 await p.goto(root+"#/patrimonio/fondeo");
 await p.getByText("Neto parcial $5.02 · fechas por confirmar",{exact:true}).waitFor();
 assert.equal(await p.getByText("Comprada hoy",{exact:true}).count(),0);
 assert.equal(await p.getByText("Compra futura · no cuenta hoy",{exact:true}).count(),2);
 assert.equal(await p.getByText("Pago futuro · no recibido hoy",{exact:true}).count(),1);
 assert.equal(await p.getByText("Fecha de pago por confirmar",{exact:true}).count(),1);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await p.goto(root+"#/patrimonio/balance");
 await p.getByRole("link",{name:"Neto parcial · fechas por confirmar"}).first().waitFor();
 assert.equal(await p.locator(".ops-cell").filter({hasText:"Fondeo neto"}).locator(".ops-value").textContent(),"$5.02");
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 await p.clock.setFixedTime(new Date(2026,11,30,12));
 await p.goto(root+"#/patrimonio/fondeo");await p.reload();
 await p.getByText("Neto parcial $155.03 · fechas por confirmar",{exact:true}).waitFor();
 assert.equal(await p.getByText("Pago futuro · no recibido hoy",{exact:true}).count(),0);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 await cx.close();
}
console.log("PASS Fondeo future/invalid dates, exact cents, date transition on 320/390/430");
}finally{await b.close();}
