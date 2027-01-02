import {waitForPageState} from "./browserWait.mjs";
/** The Pages bulk reconciliation is explicit, atomic and reversible. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import {applyDuplicateReview,pairKey} from "./reconciliationReviews.js";
const key="panel-financiero-model-v1",root=process.env.QA_BASE_URL||"http://127.0.0.1:4173/panel-financiero/",today=new Date("2026-12-22T12:00:00-05:00");
const m=seedToModel(initialData(today)),month=m.months[0];
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:1000,sortOrder:1},{id:2,name:"Tarjeta QA",kind:"tarjeta",openingBalance:0,sortOrder:2}];
const row=(id,name,amount,accountId=null,extra={})=>({id,monthId:month.id,week:3,section:"variable",name,date:"2026-12-18",amount,accountId,transferGroupId:null,sortOrder:id,...extra});
m.txns=[row(1,"Compra QA",10.25),row(2,"Ingreso QA",20.10,null,{section:"ingreso"}),row(3,"Similar QA",7.25),row(4,"Similar QA",7.25,1),row(5,"Sin cuenta QA",30.30),row(6,"Sin importe",null),row(7,"Con cuenta",50,2)];
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [full,daily,width,height,route] of [["actual","actual",1280,900,"/detalle"],["patrimonial","v3",320,568,"/plan/movimientos"]]){
  const cx=await browser.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({key,m,full,daily})=>{
   if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}
   window.qaWrites=0;const orig=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return orig.call(this,k,v);};
  },{key,m,full,daily});
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(9000);
  const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
  await p.goto(root+"#"+route+"#sin-cuenta");const bulk=p.getByRole("region",{name:"Asignar cuenta en grupo"});
  await bulk.waitFor();
  const get=(page=p)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
  // Renderer processes may see a localStorage write on different frames.
  // Compare with the writer's committed snapshot, never the reader's first (possibly stale) read.
  const seen=async(page,expected)=>{
   for(let i=0;i<60;i++){
    const actual=await get(page);
    if(JSON.stringify(actual)===JSON.stringify(expected))return;
    await page.waitForTimeout(25);
   }
   assert.deepEqual(await get(page),expected,"cross-tab snapshot did not propagate");
  };
  const writes=()=>p.evaluate(()=>window.qaWrites);
  const start=await get(),w0=await writes();
  const open=async()=>{await bulk.getByLabel("Cuenta para todos").selectOption("1");await bulk.getByRole("button",{name:/Revisar grupo/}).click();};
  await open();
  await bulk.getByText("3 de 4",{exact:true}).waitFor();
  assert.ok((await bulk.innerText()).includes("$60.65"));
  assert.ok(!await bulk.getByLabel("Seleccionar #3").isChecked(),"duplicate unchecked by default");
  assert.equal(await bulk.getByLabel("Seleccionar #6").count(),0,"amount absent excluded");
  assert.equal(await bulk.getByLabel("Seleccionar #7").count(),0,"already assigned excluded");
  await bulk.getByLabel("Seleccionar #3").check();
  assert.ok(await bulk.getByRole("button",{name:/Aplicar asignación/}).isDisabled(),"explicit duplicate acknowledgement required");
  await bulk.getByText(/Confirmo que revisé las coincidencias/).click();
  assert.ok(await bulk.getByRole("button",{name:/Aplicar asignación/}).isEnabled());
  await bulk.getByRole("button",{name:"Cancelar asignación"}).click();
  assert.deepEqual(await get(),start);assert.equal(await writes(),w0);
  await open();
  // Concurrent notes edit affects duplicate evidence even for a matched candidate.
  await bulk.getByLabel("Seleccionar #3").check();await bulk.getByText(/Confirmo que revisé/).click();
  const other=await cx.newPage();await other.clock.setFixedTime(today);await other.goto(root+"#/hoy");await other.locator("h1").first().waitFor();
  const changeInOther=async(id,field,value)=>{
   // Don't let the synthetic writer accidentally overwrite the main tab's last confirmed edit.
   await seen(other,await get());
   const committed=await other.evaluate(({key,id,field,value})=>{
    const v=JSON.parse(localStorage.getItem(key));v.txns.find(t=>t.id===id)[field]=value;
    localStorage.setItem(key,JSON.stringify(v));
    return JSON.parse(localStorage.getItem(key)).txns;
   },{key,id,field,value});
   assert.deepEqual(committed.find(t=>t.id===id)[field],value,"other tab committed its edit");
   await seen(p,committed);
   return committed;
  };
  const changed=await changeInOther(4,"notes","Cambio concurrente de evidencia");
  const beforeBlocked=await writes();
  await bulk.getByRole("button",{name:/Aplicar asignación/}).click();
  await bulk.getByRole("alert").waitFor();assert.match(await bulk.getByRole("alert").innerText(),/coincidencias cambiaron/);
  assert.deepEqual(await get(),changed,"stale evidence blocks entire group");
  assert.equal(await writes(),beforeBlocked,"stale preview does not write any row");
  await bulk.getByRole("button",{name:"Cancelar asignación"}).click();
  await open();await bulk.getByLabel("Seleccionar #5").uncheck();
  const beforeFailure=await get();
  await p.evaluate(k=>{const orig=Storage.prototype.setItem;let once=true;Storage.prototype.setItem=function(key,v){if(key===k&&once&&JSON.parse(v).txns.find(t=>t.id===1).accountId===1){once=false;throw new DOMException("QA cuota","QuotaExceededError");}return orig.call(this,key,v);};},key);
  await bulk.getByRole("button",{name:/Aplicar asignación/}).click();
  await bulk.getByRole("alert").waitFor();
  assert.deepEqual(await get(),beforeFailure,"quota leaves every row unchanged");
  assert.ok(await bulk.getByLabel("Seleccionar #1").isChecked());
  const wApply=await writes();
  await bulk.getByRole("button",{name:/Aplicar asignación/}).evaluate(e=>{e.click();e.click();});
  await bulk.getByText("Cuenta asignada a 2 movimientos.",{exact:true}).waitFor();
  const after=await get();assert.equal(await writes(),wApply+1);
  assert.deepEqual(after.map(t=>[t.id,t.accountId]),[[1,1],[2,1],[3,null],[4,1],[5,null],[6,null],[7,2]]);
  assert.equal(after.length,start.length);
  // Undo reverses only the two assignments and keeps unrelated edits.
  const edited=await changeInOther(7,"notes","Conservar edición ajena");
  await bulk.getByRole("button",{name:/Deshacer asignación del grupo/}).click();
  await bulk.getByText(/Asignación deshecha/).waitFor();
  const undone=await get();
  assert.equal(undone.find(t=>t.id===1).accountId,null);assert.equal(undone.find(t=>t.id===2).accountId,null);
  assert.equal(undone.find(t=>t.id===7).notes,"Conservar edición ajena");
  assert.deepEqual(undone,edited.map(t=>[1,2].includes(t.id)?{...t,accountId:null}:t),"undo only resets the assigned account fields");
  // Stale inverse must reject the entire undo.
  await open();await bulk.getByRole("button",{name:/Aplicar asignación/}).click();
  await bulk.getByText("Cuenta asignada a 3 movimientos.",{exact:true}).waitFor();
  const beforeUndo=await changeInOther(2,"amount",27);
  const beforeStaleUndo=await writes();
  await bulk.getByRole("button",{name:/Deshacer asignación del grupo/}).click();
  await bulk.getByRole("alert").waitFor();assert.match(await bulk.getByRole("alert").innerText(),/El grupo cambió/);
  assert.deepEqual(await get(),beforeUndo);
  assert.equal(await writes(),beforeStaleUndo,"stale inverse does not write any row");
  const dims=await p.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
  assert.ok(dims[1]<=dims[0]+2);
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS asignación masiva",width,route,"preview/cancel/duplicate/stale/atomic/quota/undo");
 }
 // Mes, Semana and Día use the same review as Conciliación, but only the
 // current selection. Even a candidate outside that selection is evidence.
 for(const [width,daily,route] of [[320,"v3","/plan/mes/1"],[390,"actual","/plan/mes/1/semana/3"],[430,"v3","/plan/mes/1/dia/2026-12-18"],[1280,"actual","/mes/1"]]){
  const scoped=structuredClone(m);scoped.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1}];scoped.txns=scoped.txns.map(t=>({...t,monthId:1}));
  const cx=await browser.newContext({viewport:{width,height:844},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await cx.addInitScript(({key,m,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"actual",daily}));}
   window.qaWrites=0;const orig=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return orig.call(this,k,v);};},{key,m:scoped,daily});
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(9000);const errors=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>d.accept());
  await p.goto(root+"#"+route);
  const rowCheck=id=>p.locator("#mov-"+id).getByRole("checkbox",{name:/Seleccionar/});
  const panel=p.getByRole("region",{name:"Asignar cuenta en grupo"}),clear=p.getByRole("button",{name:"Limpiar",exact:true});
  const get=(page=p)=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns,key);
  const writes=()=>p.evaluate(()=>window.qaWrites);
  await rowCheck(1).waitFor();assert.equal(await panel.count(),0,"no wrapper before a selection");
  const start=await get(),w0=await writes();
  await rowCheck(1).check();await rowCheck(3).check();
  const open=async()=>{const details=panel.locator("details");if(!await details.evaluate(el=>el.open))await details.locator("summary").click();await panel.getByLabel("Cuenta del grupo").selectOption("1");await panel.getByRole("button",{name:/Revisar grupo/}).click();await panel.getByRole("heading",{name:"Revisar asignación a Banco QA"}).waitFor();};
  await open();
  await panel.getByText("1 de 2",{exact:true}).waitFor();
  assert.equal(await panel.getByLabel("Seleccionar #2").count(),0,"unselected movement not offered");
  assert.equal(await panel.getByLabel("Seleccionar #3").isChecked(),false,"duplicate outside selection requires explicit review");
  await panel.getByLabel("Seleccionar #3").check();
  const apply=panel.getByRole("button",{name:/Aplicar asignación/});
  assert.ok(await apply.isDisabled());await panel.getByText(/Confirmo que revisé las coincidencias/).click();assert.ok(await apply.isEnabled());
  await clear.click();assert.ok(await apply.isDisabled());assert.match(await panel.getByRole("alert").innerText(),/selección de movimientos cambió/);
  await panel.getByRole("button",{name:"Cancelar asignación"}).click();assert.equal(await panel.count(),0,"cancel empty selection removes wrapper");
  assert.deepEqual(await get(),start);assert.equal(await writes(),w0);
  await rowCheck(1).check();await rowCheck(3).check();await open();await panel.getByLabel("Seleccionar #3").check();await panel.getByText(/Confirmo que revisé/).click();
  const other=await cx.newPage();await other.clock.setFixedTime(today);await other.goto(root+"#/hoy");await other.locator("h1").first().waitFor();
  const change=async(id,field,value)=>{
   for(let i=0;i<60;i++){if(JSON.stringify(await get(other))===JSON.stringify(await get()))break;await other.waitForTimeout(25);}
   const changed=await other.evaluate(({key,id,field,value})=>{const current=JSON.parse(localStorage.getItem(key));current.txns.find(t=>t.id===id)[field]=value;localStorage.setItem(key,JSON.stringify(current));return current.txns;},{key,id,field,value});
   for(let i=0;i<60;i++){if(JSON.stringify(await get())===JSON.stringify(changed))break;await p.waitForTimeout(25);}
   return changed;
  };
  const changed=await change(4,"notes","Nueva evidencia QA"),wBlocked=await writes();
  await apply.click();await panel.getByRole("alert").waitFor();assert.match(await panel.getByRole("alert").innerText(),/coincidencias cambiaron/);assert.deepEqual(await get(),changed);assert.equal(await writes(),wBlocked);
  await panel.getByRole("button",{name:"Cancelar asignación"}).click();await open();
  const beforeApply=await writes();
  await apply.evaluate(btn=>{btn.click();btn.click()});await panel.getByText("Cuenta asignada a 1 movimiento.",{exact:true}).waitFor();
  assert.equal(await writes(),beforeApply+1);assert.equal((await get()).find(t=>t.id===1).accountId,1);assert.equal((await get()).find(t=>t.id===3).accountId,null);
  await clear.click();const undo=panel.getByRole("button",{name:/Deshacer asignación del grupo/});
  await undo.waitFor();await undo.click();await panel.getByText(/Asignación deshecha/).waitFor();assert.deepEqual(await get(),changed,"undo survives clearing selection");
  await rowCheck(1).check();await open();await apply.click();await panel.getByText("Cuenta asignada a 1 movimiento.",{exact:true}).waitFor();
  const stale=await change(1,"amount",11),wStale=await writes();await undo.click();await panel.getByRole("alert").waitFor();
  assert.match(await panel.getByRole("alert").innerText(),/grupo cambió/);assert.deepEqual(await get(),stale);assert.equal(await writes(),wStale);
  await p.reload();await rowCheck(1).waitFor();assert.deepEqual(await get(),stale);assert.equal(await panel.count(),0,"reload preserves assignment without inventing an inverse");
  await rowCheck(3).check();await open();const targets=await panel.locator("button,select,summary,label.rev-batch-item").evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>({tag:n.tagName,h:n.getBoundingClientRect().height})));
  if(width<700)assert.ok(targets.every(t=>t.h>=43),JSON.stringify(targets));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS asignación selección",width,route,"same duplicate preview, scope change, concurrency, double tap, empty selection undo, reload");
 }
 // Una transferencia legada no puede entrar en acciones de facturas, ni ocultarse del filtro de transferencias.
 for(const [width,full] of [[320,"actual"],[390,"patrimonial"],[430,"actual"],[1280,"actual"]]){
  const model=seedToModel(initialData(today));const month=model.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12);
  const txn=(id,section,name,amount,extra={})=>({id,monthId:month.id,week:3,section,name,amount,date:"2026-12-18",sortOrder:id,...extra});
  model.txns=[txn(701,"ingreso","Sueldo QA",100.01),txn(702,"variable","Gasto QA",5.03),txn(703,"variable","Importe texto QA","80.01"),txn(704,"fijo","Transferencia legado QA",25.02,{transfer_group_id:123}),txn(705,"variable","Subcentavo A QA",.005),txn(706,"variable","Subcentavo B QA",.005),txn(707,"variable","Antes QA",2.01,{week:2,date:"2026-12-10"})];
  const cx=await browser.newContext({viewport:{width,height:844},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
   await p.addInitScript(({model,key,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full}));}},{model,key,full});
   await p.goto(root+`#/mes/${month.id}/semana/3`);const totals=p.locator('.ops-strip[aria-label="Totales de la semana"]');await totals.waitFor();
   assert.deepEqual(await totals.locator(".ops-value").allTextContents(),["$100.01","$5.05","$0","$94.96"]);
   const buttons=p.getByRole("group",{name:"Filtrar por sección"});
   const transfer=p.getByRole("checkbox",{name:"Seleccionar Transferencia legado QA",exact:true});await transfer.waitFor();
   const before=await p.evaluate(k=>localStorage.getItem(k),key);
   await transfer.check();assert.equal(await p.getByRole("button",{name:"Marcar pagado",exact:true}).count(),0,"una transferencia jamás se puede marcar como factura");
   assert.equal(await p.getByRole("textbox",{name:"Fijo",exact:true}).count(),0);
   await buttons.getByRole("button",{name:"Transferencias",exact:true}).click();await transfer.waitFor();
   assert.equal(await p.getByRole("checkbox",{name:"Seleccionar Sueldo QA",exact:true}).count(),0);
   await buttons.getByRole("button",{name:"Todas",exact:true}).click();
   assert.match(await totals.innerText(),/Comparación provisional/);
   const status=p.locator('.traffic-board[aria-label="Estado de la semana"]');assert.match(await status.innerText(),/Provisional/i);assert.doesNotMatch(await status.innerText(),/Sobra dinero/);
   assert.match(await p.locator('[data-panel="metrics"]').innerText(),/1 importe no numérico o sin monto no incluido/);assert.match(await p.locator('[data-panel="metrics"]').innerText(),/2 importes legados requieren revisión/);
   assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
   console.log("PASS Semana clásica evidencia y protección de transferencia",width,full);
  }finally{await cx.close();}
 }
 // En la vista diaria, una selección mixta conserva la transferencia y paga solo la factura real.
for(const [width,daily] of [[320,'actual'],[390,'v3'],[430,'actual']]){
 const model=seedToModel(initialData(today)),month=model.months.find(m=>m.kind==='plan'&&m.year===2026&&m.month===12);
 const row=(id,section,name,amount,extra={})=>({id,monthId:month.id,week:3,section,name,amount,date:'2026-12-18',sortOrder:id,...extra});
 model.txns=[row(901,'fijo','Transferencia legado QA',25.02,{transfer_group_id:123}),row(902,'fijo','Factura real QA',20.01)];
 const c=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block',reducedMotion:'reduce'});try{
 await c.route('**/*',r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);await p.addInitScript(({model,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem('panel-financiero-layout-prefs-v1',JSON.stringify({daily,full:'actual'}));}},{model,key,daily});
 await p.goto(root+`#/plan/mes/${month.id}/semana/3`);const ledger=p.getByRole('region',{name:'Movimientos de la semana'}),tr=ledger.getByRole('checkbox',{name:'Seleccionar Transferencia legado QA',exact:true}),bill=ledger.getByRole('checkbox',{name:'Seleccionar Factura real QA',exact:true});await tr.waitFor();await tr.check();assert.equal(await ledger.getByRole('button',{name:'Marcar pagado',exact:true}).count(),0,'no se puede marcar como factura');await bill.check();const before=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));await ledger.getByRole('button',{name:'Marcar pagado',exact:true}).click();await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===902).paid===1,key,10000);const after=JSON.parse(await p.evaluate(k=>localStorage.getItem(k),key));assert.deepEqual(after.txns.find(t=>t.id===901),before.txns.find(t=>t.id===901),'transferencia intacta');assert.equal(after.txns.length,before.txns.length);assert.equal(after.txns.find(t=>t.id===902).paid,1);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));console.log('PASS Semana diaria no paga transferencia; factura real sí',width,daily);
 }finally{await c.close();}
}
// A numeric-alias row cannot inherit an individual edit, account, date or
// reconciliation decision. The unaffected unique row remains available.
for(const [width,daily] of [[320,"actual"],[390,"v3"],[430,"actual"]]){
 const fixture=structuredClone(m);fixture.txns=[row(1,"Coincidencia QA",7.25,1),row(2,"Coincidencia QA",7.25,1),row(3,"Independiente QA",.02,null)];
 applyDuplicateReview(fixture,{action:"distinct",ids:[1,2],key:pairKey(...fixture.txns.slice(0,2))},message=>{throw Error(message);});
 fixture.txns.push(row("01","Alias QA",.01,null,{date:null}));
 const c=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce"});
 try{
  await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(today);
  await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{fixture,key,daily});
  await p.goto(root+"#/detalle#duplicados");const rev=p.locator(".rev-box");await rev.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await rev.getByRole("button",{name:"Son distintos",exact:true}).waitFor();
  assert.equal(await rev.getByRole("button",{name:"Son distintos",exact:true}).isEnabled(),false);
  assert.ok((await rev.getByRole("button",{name:/Conservar #.*excluir #/}).all()).length>=2);
  for(const btn of await rev.getByRole("button",{name:/Conservar #.*excluir #/}).all())assert.equal(await btn.isEnabled(),false);
  assert.equal(await rev.getByRole("link",{name:"Editar #1",exact:true}).count(),0);
  assert.equal(await rev.getByRole("link",{name:"Editar #2",exact:true}).count(),1);
  await p.goto(root+"#/detalle#sin-cuenta");await rev.getByText(/Alias QA/).waitFor();
  assert.equal(await rev.getByLabel("Asignar cuenta a 01").count(),0);
  assert.equal(await rev.getByLabel("Asignar cuenta a 3").count(),1);
  await p.goto(root+"#/detalle#sin-fecha");await rev.getByText(/Alias QA/).waitFor();
  assert.equal(await rev.getByLabel("Fecha para 01").count(),0);
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  console.log("PASS reconciliation alias individual actions and reviewed pair blocked",width,daily);
 }finally{await c.close();}
}
}finally{await browser.close();}
