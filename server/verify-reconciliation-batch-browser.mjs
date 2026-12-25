/** The Pages bulk reconciliation is explicit, atomic and reversible. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/",today=new Date("2026-12-22T12:00:00-05:00");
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
}finally{await browser.close();}
