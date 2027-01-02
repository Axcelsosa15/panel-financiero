import "./browserFailureAnnotation.mjs";
import { waitForHouseholdOpen } from "./browserWait.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const today=new Date("2026-12-22T12:00:00");
const raw=initialData(today);raw.settings.householdName="QA presupuesto";
raw.budget.push({group:"variable",name:"Comida",monthlyAmount:10,week:1,sortOrder:1});
raw.transactions.push({monthLabel:raw.months[0].label,week:1,section:"variable",name:"Comida",date:"2026-12-03",amount:90,sortOrder:1});
const model=seedToModel(raw),worstId=model.budgetLines.find(line=>line.name==="Comida"&&line.week===1).id,key="panel-financiero-model-v1",origin=`http://127.0.0.1:${process.env.BUDGET_LINKS_PORT||"4173"}/`,base=origin+"panel-financiero/#";
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
for(const mode of [{daily:"actual",full:"actual",embedded:false},{daily:"v3",full:"patrimonial",embedded:true}]){
 const cx=await browser.newContext({viewport:{width:768,height:900},serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({model,key,mode})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:mode.daily,full:mode.full}));}},{model,key,mode});
 const path=mode.embedded?"/plan/presupuesto/completo":"/presupuesto";
 await p.goto(base+path);
 if(mode.embedded){
   await p.locator(".s-budget-full").waitFor();
   await p.getByRole("navigation",{name:"Semanas del presupuesto"}).getByRole("link",{name:/Semana 1/}).click();
   await p.waitForURL(url=>url.hash==="#"+path+"/1",{timeout:10000});
   assert.equal(await p.locator(".simple").count(),1,"remains in daily frame");
   assert.equal(await p.locator("#s-budget-variable").count(),1);
   assert.ok(await p.locator('input[list="s-budget-variable"]').first().evaluate(e=>e.list?.tagName==="DATALIST"));
 } else {
   await p.locator(".presupuesto-tower").waitFor();
   await p.getByRole("button",{name:/Semana 1/}).first().click();
   await p.waitForURL(url=>url.hash==="#"+path+"/1",{timeout:10000});
   const worst=p.locator(".ops-cell").filter({hasText:"Lo que más se pasó"}).getByRole("link");
   await worst.waitFor();assert.equal(await worst.getAttribute("href"),"#"+path+"/1#budget-line-"+worstId);
   await worst.click();await p.waitForURL(url=>url.hash==="#"+path+"/1#budget-line-"+worstId,{timeout:10000});
   assert.equal(await p.locator(".presupuesto-tower").count(),1,"retains budget page after anchor");
   assert.equal(await p.locator("#budget-variable").count(),1);
   assert.equal(await p.locator("#budget-options-variable").count(),1);
   assert.ok(await p.locator('input[list="budget-options-variable"]').first().evaluate(e=>e.list?.tagName==="DATALIST"),"autocomplete connects to its own datalist");
 }
 await p.goto(base+(mode.embedded?"/herramientas/categorias":"/categorias"));await p.locator(".categorias-tower").waitFor();
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),"tablet categories fits viewport");
 assert.deepEqual(errors,[]);await cx.close();
}
// Límites por semana: avisos de la vista clásica, y agregar no pierde lo escrito.
for(const daily of ["actual","v3"]){
 const conAvisos=structuredClone(model);
 conAvisos.budgetLines.push({id:9001,group:"fijo",name:"Renta QA",monthlyAmount:600,dueDay:null,week:null,sortOrder:9},{id:9002,group:"variable",name:"Sin monto QA",monthlyAmount:null,dueDay:null,week:null,sortOrder:9});
 const cx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
 await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{model:conAvisos,key,daily});
 const nombres=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).budgetLines.map(l=>l.name).filter(n=>/^Nueva QA/.test(n)),key);
 await p.goto(base+"/plan/presupuesto/completo");
 const grupo=nombre=>p.getByRole("region",{name:nombre,exact:true});
 await grupo("Gastos fijos").getByText("«Renta QA» no tiene día de pago").waitFor();
 assert.equal(await grupo("Gastos fijos").getByRole("link",{name:"Próximos"}).getAttribute("href"),"#/metas/proximos","el aviso no saca del diseño diario");
 await grupo("Gastos variables").getByText(/no tiene.* monto planeado/).waitFor();
 const semana=grupo("Gastos variables").getByRole("link",{name:"semana 1"});
 assert.equal(await semana.getAttribute("href"),"#/plan/presupuesto/completo/1");
 assert.ok((await semana.boundingBox()).height>=44,"el enlace del aviso se toca bien");
 await p.getByRole("region",{name:"Indicadores de presupuesto"}).getByText(/Planea tu ingreso|más de lo que entra/).waitFor();
 const semanas=p.getByRole("navigation",{name:"Semanas del presupuesto"});
 assert.match(await semanas.getByRole("link",{name:/Semana 1/}).innerText(),/pasada/);
 assert.doesNotMatch(await semanas.getByRole("link",{name:/Semana 2/}).innerText(),/pasada/);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2),`${daily}: sin desborde`);
 const form=grupo("Gastos variables").locator("form"),campo=form.getByRole("textbox").or(form.getByRole("combobox")),agregar=form.getByRole("button");
 await p.evaluate(k=>{const original=Storage.prototype.setItem;window.__restaurar=()=>{Storage.prototype.setItem=original;};Storage.prototype.setItem=function(a,v){if(a===k)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,a,v);};},key);
 await campo.fill("Nueva QA");await agregar.click();
 await p.getByText(/El almacenamiento del navegador está lleno/).first().waitFor();
 assert.equal(await campo.inputValue(),"Nueva QA","si falla, el nombre sigue en el campo");
 assert.deepEqual(await nombres(),[]);
 await p.evaluate(()=>window.__restaurar());
 await form.evaluate(f=>{f.requestSubmit();f.requestSubmit();});
 await grupo("Gastos variables").getByRole("button",{name:"Quitar Nueva QA"}).waitFor();
 assert.deepEqual(await nombres(),["Nueva QA"],"dos envíos seguidos crean una sola línea");
 assert.equal(await campo.inputValue(),"","al guardarse se vacía");
 await cx.close();
}
console.log("PASS budget anchors, weekly route preservation, unique datalists, category tablet overflow");
// A category with only pending/automation references is not unused. The
// actual delete action preserves the references and exposes a repair path.
for(const width of [320,390,430]){
 const fixture=structuredClone(model),name="Mantenimiento QA referencias";
 fixture.categories.push({id:9901,name,group:"variable",sortOrder:100});
 fixture.plans.push({id:9902,name:"Filtro futuro QA",section:"variable",category:name,amount:15.25,saved:0,dueDate:"2026-12-26",sortOrder:100});
 fixture.settings.topes=[{categoria:name,seccion:"variable",dia:10,semana:20}];
 fixture.settings.reglas=[{texto:"Taller especial QA",seccion:"variable",categoria:name}];
 fixture.settings.retos={retos:[{id:9903,tipo:"categoria",categoria:name,seccion:"variable",inicio:"2026-12-22",dias:7,limite:5}],espera:[]};
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);const errors=[],messages=[];
  p.on("pageerror",error=>errors.push(error.message));p.on("dialog",async dialog=>{messages.push(dialog.message());await dialog.accept();});
  await p.addInitScript(({fixture,key,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"actual":"v3",full:"patrimonial"}));}},{fixture,key,width});
  await p.goto(base+"/herramientas/categorias");
  const row=p.locator("#cat-item-9901");await row.waitFor();
  const use=await row.locator(".cat-use").innerText();
  for(const text of ["1 movimiento previsto","1 límite o cuenta vinculada","1 regla","1 reto"])assert.ok(use.includes(text),`${width}: ${use}`);
  const remove=row.getByRole("button",{name:`Borrar ${name}`});assert.ok((await remove.boundingBox()).height>=44);await remove.tap();await row.waitFor({state:"detached"});
  assert.match(messages[0],/movimiento previsto.*regla.*reto/);assert.match(messages[0],/volver a agregarla/);
  const missing=p.getByRole("region",{name:"Nombres usados fuera de la lista"}).locator("li").filter({hasText:name});await missing.waitFor();
  const read=()=>p.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
  const deleted=await read();assert.equal(deleted.categories.some(category=>category.id===9901),false);
  assert.equal(deleted.plans.find(plan=>plan.id===9902).category,name);assert.equal(deleted.settings.topes[0].categoria,name);assert.equal(deleted.settings.reglas[0].categoria,name);assert.equal(deleted.settings.retos.retos[0].categoria,name);
  const add=missing.getByRole("button",{name:"Agregar",exact:true});assert.ok((await add.boundingBox()).height>=44);await add.tap();await missing.waitFor({state:"detached"});
  assert.equal((await read()).categories.filter(category=>category.name===name&&category.group==="variable").length,1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS category dependency evidence, delete warning, repair and unchanged references",width);
 }finally{await cx.close();}
}

// Ingreso recibido no equivale a ingreso asignado a líneas. El mismo total
// aparece en Mes y Límites; las semanas no ocultan el ingreso fuera del plan.
for(const width of [320,390,430,1280]){
 const fixture=structuredClone(model),month=fixture.months[0].id;
 fixture.budgetLines=[{id:9100,group:"ingreso",name:"Sueldo QA",monthlyAmount:500,sortOrder:1,week:null}];
 fixture.txns=[
  {id:9101,monthId:month,week:1,section:"ingreso",name:"Sueldo QA",amount:300.01,date:"2026-12-01",sortOrder:1},
  {id:9102,monthId:month,week:1,section:"ingreso",name:"Bono QA",amount:75.03,date:"2026-12-02",sortOrder:2},
  {id:9103,monthId:month,week:2,section:"ingreso",name:"Extra QA",amount:0.01,date:"2026-12-09",sortOrder:3},
 ];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"actual":"v3",full:"patrimonial"}));}},{fixture,key,width});
  for(const path of ["/plan/presupuesto/completo","/presupuesto"]){
   await p.goto(base+path);
   const content=p.locator(path.startsWith("/plan")?".s-budget-full":".presupuesto-tower");
   await content.getByText("Ingreso sin línea de presupuesto: $75.04. Ya cuenta en Recibido.",{exact:true}).waitFor();
   await content.getByText(/Ingreso real \$375.05|Ingreso recibido \$375.05/).waitFor();
   await p.goto(base+path+"/1");
   await content.getByText("Ingreso fuera de las líneas de semana 1: $375.04. Ya cuenta en Recibido.",{exact:true}).waitFor();
   await content.getByText(/Ingreso real \$375.04|Ingreso recibido \$375.04/).waitFor();
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`sin desborde ${width} ${path}`);
  }
  assert.deepEqual(errors,[]);
  console.log("PASS ingreso recibido vs asignado, mes y semana, ambos diseños",width);
 }finally{await cx.close();}
}
// Un gasto real fuera de las líneas semanales no desaparece: los límites
// conservan su propio margen y Cheque es la fuente de liquidez.
for(const width of [320,390,430,1280]){
 const fixture=structuredClone(model),month=fixture.months[0].id;
 fixture.budgetLines=[
  {id:9200,group:"variable",name:"Comida QA",monthlyAmount:100,sortOrder:1,week:1},
  {id:9201,group:"fijo",name:"Renta QA",monthlyAmount:200,sortOrder:2,week:null}
 ];
 fixture.txns=[
  {id:9202,monthId:month,week:1,section:"variable",name:"Comida QA",amount:20.01,date:"2026-12-01",sortOrder:1},
  {id:9203,monthId:month,week:1,section:"variable",name:"",amount:5.02,date:"2026-12-02",sortOrder:2},
  {id:9204,monthId:month,week:1,section:"fijo",name:"Renta QA",amount:3.03,date:"2026-12-03",sortOrder:3},
  {id:9205,monthId:month,week:1,section:"ahorro",name:"Meta QA",amount:0.01,date:"2026-12-04",sortOrder:4},
  {id:9206,monthId:month,week:2,section:"variable",name:"Otro QA",amount:10.05,date:"2026-12-09",sortOrder:5}
 ];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(4500);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,width})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:width===390?"actual":"v3",full:"patrimonial"}));}},{fixture,key,width});
  await p.goto(base+"/plan/presupuesto/completo/1");await waitForHouseholdOpen(p,key);
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  for(const path of ["/plan/presupuesto/completo/1","/presupuesto/1"]){
   await p.goto(base+path);
   const content=p.locator(path.startsWith("/plan")?".s-budget-full":".presupuesto-tower");
   await content.getByText("Gasto real semana 1: $28.07. Fuera de sus límites: $8.06.",{exact:true}).waitFor();
   assert.ok((await content.getByRole("region",{name:"Indicadores de presupuesto"}).innerText()).includes("$79.99"));
   const link=content.getByRole("link",{name:"Ver dinero disponible hasta el cobro",exact:true});
   assert.equal(await link.getAttribute("href"),path.startsWith("/plan")?"#/plan/cheque":"#/cheque");
   assert.ok((await link.boundingBox()).height>=44);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`sin desborde ${width} ${path}`);
   await p.goto(base+path.replace(/\/1$/,""));
   await content.getByText(/Margen del plan/).first().waitFor();
   assert.equal(await content.getByText(/Fuera de sus límites/).count(),0);
  }
  for(const path of ["/plan","/plan/presupuesto"]){
   await p.goto(base+path);
   const stats=p.locator(".s-stats-main");
   await stats.getByText("Margen del plan",{exact:true}).waitFor();
   const link=stats.getByRole("link",{name:"Ver dinero disponible hasta el cobro",exact:true});
   assert.equal(await link.getAttribute("href"),"#/plan/cheque");
   assert.ok((await link.boundingBox()).height>=44);
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),`sin desborde ${width} ${path}`);
  }
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"consultar no modifica el registro");
  assert.deepEqual(errors,[]);
  console.log("PASS gasto real y margen de límites vs liquidez",width);
 }finally{await cx.close();}
}
// No configured limit is not 0% used; an overrun must not look like 100%.
for(const [width,daily,limit] of [[320,"actual",0],[390,"v3",100],[430,"actual",100]]){
 const fixture=structuredClone(model),month=fixture.months[0].id;
 fixture.budgetLines=limit?[{id:9300,group:"variable",name:"Comida QA",monthlyAmount:limit,sortOrder:1}]:[];
 const amount=limit?150.01:12.01;
 fixture.txns=[{id:9301,monthId:month,week:1,section:"variable",name:"Comida QA",amount,date:"2026-12-01",sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(6000);
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  let before;
  for(const path of ["/plan","/plan/presupuesto"]){
   await p.goto(base+path);const stats=p.locator(".s-stats-main");await stats.waitFor();
   before??=await p.evaluate(k=>localStorage.getItem(k),key);
   if(limit){
    assert.match(await stats.innerText(),/150%/,"uso informado sin recortar al 100%");
    assert.match(await stats.innerText(),/\$150\.01/);
   }else{
    assert.match(await stats.innerText(),/Sin límites/,"sin plan no hay margen cuantificado");
    assert.match(await stats.innerText(),/\$12\.01/);
    assert.doesNotMatch(await stats.innerText(),/0%/);
   }
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  }
  if(limit){
   await p.goto(base+"/hoy");const bar=p.getByRole("img",{name:"Usaste 150% del presupuesto"});await bar.waitFor();
   assert.equal(await bar.locator("span").evaluate(e=>e.style.getPropertyValue("--llena")),"100%","el gráfico no desborda aunque el valor supere 100");
  }
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  console.log("PASS resumen de uso real sin falso cero ni techo",width,daily,limit);
 }finally{await cx.close();}
}
// Legacy text cannot create a confirmed budget or certify account coverage.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const fixture=structuredClone(model),month=fixture.months[0].id;
 fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
 fixture.settings.topes=[{categoria:"Comida QA",seccion:"variable",cuentaId:1,dia:10,semana:30}];
 fixture.budgetLines=[
  {id:9400,group:"variable",name:"Comida QA",monthlyAmount:"80.01",sortOrder:1,week:null},
  {id:9401,group:"variable",name:"Comida QA",monthlyAmount:100.01,sortOrder:2,week:2}
 ];
 fixture.txns=[{id:9402,monthId:month,week:1,section:"variable",name:"Comida QA",amount:5.03,date:"2026-12-01",accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(7000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  await p.goto(base+"/plan/presupuesto");
  const budget=p.locator(".s-budget-simple");await budget.waitFor();
  const saved=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const before=await saved();
  await budget.getByText("Monto del límite por confirmar. Edítalo para verificarlo.",{exact:true}).waitFor();
  const account=budget.getByRole("region",{name:"Presupuesto por cuenta"});await account.waitFor();
  assert.match(await account.innerText(),/\$100\.01/);assert.match(await account.innerText(),/cobertura por confirmar/);
  assert.deepEqual(await saved(),before);
  await p.goto(base+"/hoy");
  const monthCard=p.locator("section[aria-labelledby='s-topes-mes']");await monthCard.waitFor();
  assert.match(await monthCard.innerText(),/Total provisional/);assert.match(await monthCard.innerText(),/\$94\.98/);
  await p.goto(base+"/plan");
  const review=p.locator(".s-revision");await review.getByRole("button",{name:"Empezar la revisión"}).click();
  await review.getByRole("button",{name:"Siguiente"}).click();
  assert.match(await review.innerText(),/Hay límites por confirmar/);
  await p.goto(base+"/plan/presupuesto");
  await budget.getByRole("button",{name:"Editar límites"}).click();
  await budget.getByRole("textbox",{name:/Límite de Comida QA/}).fill("80.01");
  await budget.getByRole("button",{name:"Guardar límites"}).click();
  await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).budgetLines.find(x=>x.id===9400)?.monthlyAmount===80.01,key);
  assert.equal((await saved()).budgetLines.find(x=>x.id===9401).monthlyAmount,100.01);
  assert.deepEqual((await saved()).txns,before.txns);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS límite legado visible y reparable, cobertura provisional",width,daily);
 }finally{await cx.close();}
}
// Provisional-only category is visible alongside an unrelated confirmed
// limit. Repair navigation must reach the unconfirmed week, not week 1.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const fixture=structuredClone(model),month=fixture.months[0].id;
 fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
 fixture.settings.topes=[];
 fixture.budgetLines=[
  {id:9410,group:"variable",name:"Comida QA",monthlyAmount:"80.01",sortOrder:1,week:2},
  {id:9411,group:"variable",name:"Transporte QA",monthlyAmount:100.01,sortOrder:2,week:1}
 ];
 fixture.txns=[{id:9412,monthId:month,week:2,section:"variable",name:"Comida QA",amount:5.03,date:"2026-12-08",accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(7000);
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  await p.goto(base+"/hoy");const card=p.locator("section[aria-labelledby='s-topes-mes']");await card.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.match(await card.innerText(),/Total provisional/);assert.match(await card.innerText(),/\$94\.98/);
  const category=card.locator("li").filter({hasText:"Comida QA"});
  assert.match(await category.innerText(),/Gastado \$5\.03[\s\S]*Límite por confirmar/);
  assert.equal(await category.locator('[role="img"]').count(),0);
  await p.goto(base+"/plan");const review=p.locator(".s-revision");
  await review.getByRole("button",{name:"Empezar la revisión"}).click();await review.getByRole("button",{name:"Siguiente"}).click();
  await review.getByRole("link",{name:"Abrir Límites →"}).click();
  await p.waitForURL(url=>url.hash==="#/plan/presupuesto/completo/2");
  await p.locator("#budget-line-9410").waitFor();
  assert.equal(await p.locator("#budget-line-9411").count(),0);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  console.log("PASS provisional-only category and direct repair week 2",width,daily);
 }finally{await cx.close();}
}

// A daily budget alias must not become an editable row; a separate undated
// debit must withhold the account coverage verdict without altering cents.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const fixture=structuredClone(model),month=fixture.months[0].id;
 fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:100,sortOrder:2}];
 fixture.settings.topes=[{categoria:"Comida QA",seccion:"variable",cuentaId:1},{categoria:"Gas QA",seccion:"variable",cuentaId:2}];
 fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:100.01,sortOrder:1},{id:"01",group:"variable",name:"Ropa QA",monthlyAmount:20.02,sortOrder:2},{id:2,group:"variable",name:"Gas QA",monthlyAmount:30.03,sortOrder:3}];
 fixture.txns=[{id:95,monthId:month,week:1,section:"variable",name:"Comida QA",amount:.01,date:null,accountId:1,sortOrder:1}];
 const cx=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(7000);await p.clock.setFixedTime(today);
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  await p.goto(base+"/plan/presupuesto");const budget=p.locator(".s-budget-simple");await budget.waitFor();
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  const category=budget.getByRole("region",{name:"Presupuesto por categoría"});
  const ambiguous=category.locator("[data-budget-category-identity]");
  assert.equal(await ambiguous.count(),2);
  assert.match(await ambiguous.first().innerText(),/Identidad del límite por confirmar/);
  const accounts=budget.getByRole("region",{name:"Presupuesto por cuenta"});
  const bank=accounts.locator("li").filter({hasText:"Banco QA"}),cash=accounts.locator("li").filter({hasText:"Efectivo QA"});
  assert.match(await bank.innerText(),/\$99\.99[\s\S]*cobertura por confirmar/);
  assert.doesNotMatch(await cash.innerText(),/provisional|por confirmar/);
  await category.getByRole("button",{name:"Editar límites"}).click();
  assert.equal(await ambiguous.locator("input,select,button").count(),0);
  const clean=category.locator("li").filter({hasText:"Gas QA"});
  assert.equal(await clean.getByRole("textbox",{name:/Límite de Gas QA/}).isEnabled(),true);
  await category.getByRole("button",{name:"Cancelar"}).click();
  await p.goto(base+"/hoy");const card=p.locator("section[aria-labelledby='s-topes-mes']");await card.waitFor();
  assert.match(await card.innerText(),/Total provisional/);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS daily category identity and provisional account coverage",width,daily);
 }finally{await cx.close();}
}


// A malformed category cannot crash the daily budget or steal a real
// category's account association. A valid line ID remains repairable.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const fixture=structuredClone(model);
 fixture.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];
 fixture.settings.topes=[{categoria:"Categoría por identificar",seccion:"variable",dia:10,semana:20,cuentaId:1}];
 fixture.budgetLines=[
  {id:91,group:"variable",name:null,monthlyAmount:10.01,sortOrder:1},
  {id:92,group:"variable",name:{text:"Ropa"},monthlyAmount:20.02,sortOrder:2},
  {id:93,group:"variable",name:"Categoría por identificar",monthlyAmount:30.03,sortOrder:3}
 ];fixture.txns=[];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(6000);await p.clock.setFixedTime(today);
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  await p.goto(base+"/plan/presupuesto");const category=p.getByRole("region",{name:"Presupuesto por categoría"});await category.waitFor();
  const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  const unknown=category.locator("[data-budget-category-name]");assert.equal(await unknown.count(),2);
  assert.match(await unknown.first().innerText(),/Falta una categoría válida/);
  const accounts=p.getByRole("region",{name:"Presupuesto por cuenta"});
  assert.match(await accounts.locator("li").filter({hasText:"Banco QA"}).innerText(),/\$30\.03/);
  assert.match(await accounts.locator("li").filter({hasText:"Sin cuenta"}).innerText(),/\$30\.03/);
  await p.goto(base+"/hoy");const cap=p.locator("section[aria-labelledby='s-topes-mes']");await cap.waitFor();
  assert.match(await cap.innerText(),/Total provisional/);assert.equal(await cap.locator("li").filter({hasText:"Categoría por identificar"}).count(),2);
  await p.goto(base+"/plan/presupuesto");await category.waitFor();
  const repair=category.locator('[data-budget-category-name] a[href$="#budget-line-91"]');await repair.click();
  const row=p.locator("#budget-line-91");await row.waitFor();const indicators=p.getByRole("region",{name:"Indicadores de presupuesto"});
  assert.match(await indicators.innerText(),/Margen provisional · hay categorías por identificar/);
  assert.equal(await row.locator("input[aria-label=\"Categoría\"]").inputValue(),"");
  assert.deepEqual(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before);
  await row.locator("input[aria-label=\"Categoría\"]").fill("Comida recuperada QA");
  await row.locator("input[aria-label=\"Categoría\"]").press("Enter");
  await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).budgetLines.find(x=>x.id===91)?.name==="Comida recuperada QA",key);
  const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  assert.deepEqual(after.budgetLines.find(x=>x.id===92),before.budgetLines.find(x=>x.id===92));
  assert.deepEqual(after.budgetLines.find(x=>x.id===93),before.budgetLines.find(x=>x.id===93));
  assert.deepEqual(after.txns,before.txns);assert.deepEqual(after.settings.topes,before.settings.topes);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS malformed category safe recovery preserving separate real category",width,daily);
 }finally{await cx.close();}
}

// AUD-058: coincident names in the same group are ambiguous. Do not rename
// their references until the user explicitly removes one redundant row.
for(const width of [320,390,430]){
 const duplicateModel=seedToModel(initialData(today));
 duplicateModel.categories.push({id:801,group:"variable",name:"Cine QA",sortOrder:80},{id:802,group:"variable",name:"Cine QA",sortOrder:81},{id:803,group:"fijo",name:"Cine QA",sortOrder:82});
 duplicateModel.txns=[{id:1,monthId:duplicateModel.months[0].id,week:4,name:"Cine QA",section:"variable",amount:12.34,date:"2026-12-22",sortOrder:1},{id:2,monthId:duplicateModel.months[0].id,week:4,name:"Cine QA",section:"variable",amount:56.78,date:"2026-12-22",sortOrder:2},{id:3,monthId:duplicateModel.months[0].id,week:4,name:"Cine QA",section:"fijo",amount:9.99,date:"2026-12-22",sortOrder:3}];
 const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(origin)?r.continue():r.abort());
  const p=await cx.newPage(),errors=[],dialogs=[];let accept=false;p.setDefaultTimeout(12000);p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{dialogs.push(d.message());return accept?d.accept():d.dismiss()});await p.clock.setFixedTime(today);
  await p.addInitScript(({key,duplicateModel})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(duplicateModel));localStorage.setItem("panel-financiero-layout-prefs-v1",'{"full":"actual","daily":"actual"}');}addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");},{key,duplicateModel});
  await p.goto(base+"/categorias");const a=p.locator("#cat-item-801"),b=p.locator("#cat-item-802"),other=p.locator("#cat-item-803");await a.waitFor();await p.evaluate(()=>document.documentElement.style.fontSize="200%");
  assert.equal(await a.locator("input").getAttribute("readonly"),"");assert.equal(await b.locator("input").getAttribute("readonly"),"");assert.equal(await other.locator("input").getAttribute("readonly"),null);
  assert.match(await a.innerText(),/Duplicada.*2 movimientos/);assert.doesNotMatch(await other.innerText(),/Duplicada/);
  const get=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=await get();const btn=a.getByRole("button",{name:"Quitar una copia de Cine QA"});
  await btn.scrollIntoViewIfNeeded();const box=await btn.boundingBox();assert.ok(box.width>=44&&box.height>=44);
  if(width===390&&process.env.CATEGORY_DUP_SCREENSHOT)await p.screenshot({path:process.env.CATEGORY_DUP_SCREENSHOT});
  await btn.click();assert.match(dialogs.at(-1),/El nombre seguirá disponible y no cambia ningún movimiento ni referencia/);assert.deepEqual(await get(),before);
  accept=true;await btn.click();await a.waitFor({state:"detached"});await p.waitForFunction(()=>document.querySelector("#cat-item-802 input")?.readOnly===false);
  const mid=await get();for(const k of ["txns","budgetLines","accounts","debts","plans","settings"])assert.deepEqual(mid[k],before[k],k);
  assert.equal(mid.categories.filter(c=>c.name==="Cine QA"&&c.group==="variable").length,1);assert.doesNotMatch(await b.innerText(),/Duplicada/);
  assert.equal(await p.evaluate(()=>document.activeElement?.closest(".cat-row")?.id),"cat-item-802","focus returns to the surviving category");
  const edit=b.locator("input");await edit.fill("Cine QA corregida");await edit.press("Enter");
  await p.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).categories.some(c=>c.id===802&&c.name==="Cine QA corregida"),key);
  const after=await get();assert.deepEqual(after.txns.map(t=>[t.id,t.section,t.name,t.amount]),[[1,"variable","Cine QA corregida",12.34],[2,"variable","Cine QA corregida",56.78],[3,"fijo","Cine QA",9.99]]);
  assert.equal(after.categories.find(c=>c.id===803).name,"Cine QA");assert.deepEqual(errors,[]);
  assert.deepEqual(await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,visualViewport.width,visualViewport.scale]),[width,width,width,1]);
  console.log("PASS AUD-058 duplicate category confirm/cancel, exact amounts, restored focus and scoped rename",width,"200%");
 }finally{await cx.close();}
}

}finally{await browser.close();}
