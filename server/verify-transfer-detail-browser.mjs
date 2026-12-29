import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
const base=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",mode=process.argv[2]||"after",key="panel-financiero-model-v1",now=new Date(2026,11,24,12);
const m=seedToModel(initialData(now));
m.months=[{id:1,year:2026,month:12,label:"Dic 2026",kind:"plan",sortOrder:1},{id:2,year:2027,month:1,label:"Ene 2027",kind:"plan",sortOrder:2}];m.settings.monthChoice="Dic 2026";m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:3000,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:100,sortOrder:2}];m.txns=[];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const width of mode==="before"?[390]:[320,390,430,1280]){
 const c=await b.newContext({viewport:{width,height:width===320?568:844},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{m,key});
 await p.goto(base+"#/patrimonio");const panel=p.locator('[data-panel="transfer"]');await panel.waitFor();
 await p.getByRole("button",{name:"Ir a transferencia",exact:true}).click();
 const from=panel.getByLabel("Cuenta origen"),to=panel.getByLabel("Cuenta destino"),amt=panel.getByLabel("Monto a transferir"),date=panel.getByLabel("Fecha de transferencia"),month=panel.getByLabel("Mes de la transferencia"),submit=panel.getByRole("button",{name:"Transferir",exact:true});
 const model=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),before=JSON.stringify(await model());
 await from.selectOption("1");await to.selectOption("2");await amt.fill("1.250");
 console.log(mode,width,"ambiguous enabled",await submit.isEnabled());
 if(mode==="after"){assert.equal(await submit.isEnabled(),false);assert.match(await panel.locator('[role="status"]').innerText(),/no queda claro|ambiguo/i);}
 if(mode==="after"){
  const selected=panel.getByLabel("Saldos registrados de las cuentas seleccionadas");
  assert.match(await selected.innerText(),/Banco QA.*\$3,000\.00/);
  assert.match(await selected.innerText(),/Efectivo QA.*\$100\.00/);
 }

 await amt.fill("20");await date.fill("2027-01-07");console.log(mode,width,"month after date",await month.inputValue(),"enabled",await submit.isEnabled());
 if(mode==="before"){assert.equal(await month.inputValue(),"1");assert.equal(await submit.isEnabled(),true);await submit.click();await p.waitForTimeout(180);assert.equal(JSON.stringify(await model()),before);console.log("baseline mismatched month UI allowed submit, backend preserved data");await c.close();continue;}
 assert.equal(await month.inputValue(),"2","date selects existing matching month");assert.equal(await submit.isEnabled(),true);
 await month.selectOption("1");assert.equal(await submit.isEnabled(),false);assert.match(await panel.locator('[role="status"]').innerText(),/fecha|mes/i);
 await date.fill("2027-03-01");assert.equal(await submit.isEnabled(),false);assert.match(await panel.locator('[role="status"]').innerText(),/mes/i);
 await date.fill("2027-01-07");assert.equal(await month.inputValue(),"2");
 await amt.fill("0x10");assert.equal(await submit.isEnabled(),false);
 await amt.fill("2.345");assert.equal(await submit.isEnabled(),false);
 for(const pasted of ["$1 2.34","12 34","1, 234"]){
  await amt.fill(pasted);assert.equal(await submit.isEnabled(),false);
  assert.equal(await amt.getAttribute("aria-invalid"),"true");
  assert.match(await panel.locator('[role="status"]').innerText(),/espacios del monto/);
 }
 const name=p.getByLabel("Nombre de la cuenta",{exact:true}),opening=p.getByLabel("Saldo inicial",{exact:true}),add=p.getByRole("button",{name:"Agregar cuenta",exact:true});
 await name.fill("Cuenta QA sin guardar");await opening.fill("1 2.34");
 assert.equal(await add.isEnabled(),false);assert.equal(await opening.getAttribute("aria-invalid"),"true");
 await name.fill("");await opening.fill("");
 await amt.fill("1 250.50");assert.equal(await submit.isEnabled(),true);
 await amt.fill("$1,250.50");assert.equal(await submit.isEnabled(),true);
 assert.equal(JSON.stringify(await model()),before,"all invalid and corrected drafts are read-only until submit");
 await p.evaluate(()=>{const s=document.querySelector('[data-panel="transfer"] button[type="submit"]');s.click();s.click();});await waitForPageState(p, k=>JSON.parse(localStorage.getItem(k)).txns.filter(t=>t.section==="transferencia").length===2, key, 30000);
 const after=await model(),trans=after.txns.filter(t=>t.section==="transferencia");assert.equal(trans.length,2);assert.equal(trans[0].transferGroupId,trans[1].transferGroupId);assert.deepEqual(trans.map(t=>t.amount),[1250.5,1250.5]);assert.deepEqual(trans.map(t=>t.monthId),[2,2]);assert.deepEqual(trans.map(t=>t.date),["2027-01-07","2027-01-07"]);assert.deepEqual(trans.map(t=>t.transferLeg),["out","in"]);assert.ok(trans.every(t=>/^[a-f0-9]{32}$/.test(t.creationId)));assert.notEqual(trans[0].creationId,trans[1].creationId);
 assert.deepEqual(errors,[]);console.log("PASS transfer detail",width,"correct month, exact cents, no duplicate","date",trans[0].date);await c.close();
}
if(mode==="after")for(const [width,full,daily] of [[320,"actual","actual"],[390,"patrimonial","v3"],[430,"actual","v3"]]){
 const fixture=structuredClone(m);
 fixture.accounts.push({id:"01",name:"Banco identidad ambigua QA",kind:"banco",openingBalance:20,sortOrder:3},
  {id:2,name:"Efectivo identidad ambigua QA",kind:"efectivo",openingBalance:5,sortOrder:4},
  {id:3,name:"Banco válido QA",kind:"banco",openingBalance:100,sortOrder:5},
  {id:4,name:"Efectivo válido QA",kind:"efectivo",openingBalance:25,sortOrder:6});
 const c=await b.newContext({viewport:{width,height:width===320?568:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,full,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));},{fixture,key,full,daily});
  await p.goto(base+"#/patrimonio");const panel=p.locator('[data-panel="transfer"]');await panel.waitFor();
  const from=panel.getByLabel("Cuenta origen"),to=panel.getByLabel("Cuenta destino"),amt=panel.getByLabel("Monto a transferir"),submit=panel.getByRole("button",{name:"Transferir",exact:true});
  const snapshot=()=>p.evaluate(k=>localStorage.getItem(k),key),before=await snapshot();
  await from.selectOption("1");await to.selectOption("3");await amt.fill("7.25");
  assert.equal(await submit.isEnabled(),false,"ambiguous source cannot move money from coerced ID");
  assert.equal(await from.getAttribute("aria-invalid"),"true");assert.match(await panel.locator('[role="status"]').innerText(),/identidad.*origen/i);
  await submit.evaluate(el=>el.form.requestSubmit());assert.equal(await snapshot(),before);
  await from.selectOption("3");await to.selectOption("2");
  assert.equal(await submit.isEnabled(),false);assert.equal(await to.getAttribute("aria-invalid"),"true");assert.match(await panel.locator('[role="status"]').innerText(),/identidad.*destino/i);
  await submit.evaluate(el=>el.form.requestSubmit());assert.equal(await snapshot(),before);
  await to.selectOption("4");assert.equal(await submit.isEnabled(),true,"unrelated valid pair remains usable");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await submit.click();await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.length===2,key,30000);
  const legs=JSON.parse(await snapshot()).txns;
  assert.deepEqual(legs.map(t=>[t.accountId,t.amount,t.transferLeg]),[[3,7.25,"out"],[4,7.25,"in"]]);
  assert.deepEqual(errors,[]);console.log("PASS transfer identity guard",width,full,daily,"only unique valid accounts can transfer");
 }finally{await c.close();}
}
if(mode==="after")for(const [width,full,daily] of [[320,"actual","actual"],[390,"patrimonial","v3"],[430,"actual","v3"]]){
 const fixture=structuredClone(m);
 const leg=(id,groupId,side,accountId,amount=7.25,extra={})=>({id,monthId:1,week:4,section:"transferencia",name:"Transferencia QA",date:"2026-12-24",amount,accountId,transferGroupId:groupId,transferLeg:side,...extra});
 fixture.txns=[leg(11,1,"out",1),leg(12,1,"in",2),leg(13,1,"out",1,0.01,{monthId:999}),
  leg(21,2,"out",1,8.25),leg(22,2,"in",2,8.25),leg(23,null,"out",1,0.01,{transfer_group_id:"02"}),
  leg(31,3,"out",1,9.25),leg(32,3,"in",2,9.25),
  leg(41,4,"out",1,10.25,{date:null}),leg(42,4,"in",2,10.25,{date:null})];
 const c=await b.newContext({viewport:{width,height:width===320?568:844},hasTouch:true,isMobile:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 try{
  await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(now);let dialogs=[],acceptDelete=false;p.on("dialog",d=>{dialogs.push(d.message());if(acceptDelete)d.accept();else d.dismiss();});
  await p.addInitScript(({fixture,key,full,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));},{fixture,key,full,daily});
  await p.goto(base+"#/patrimonio");const history=p.locator('[data-panel="history"]');await history.waitFor();
  const snapshot=()=>p.evaluate(k=>localStorage.getItem(k),key),before=await snapshot();
  assert.equal(await history.getByRole("button",{name:"Quitar",exact:true}).count(),2,"do not offer destructive action on colliding transfer identities");
  assert.equal(await history.getByText("Identidad por confirmar",{exact:true}).count(),2);
  assert.equal(await history.getByRole("link",{name:"Revisar en mapa bancario"}).count(),2);
  assert.equal(await history.getByText("Monto por confirmar",{exact:true}).count(),3);
  assert.match(await history.locator("tr.table-total").innerText(),/\$9\.25/);
  assert.match(await history.locator("tr.table-total").innerText(),/subtotal confirmado/i);
  const validRow=history.locator("tbody tr").filter({hasText:"$9.25"});
  const remove=validRow.getByRole("button",{name:"Quitar",exact:true});
  await remove.click();assert.equal(dialogs.length,1);assert.equal(await snapshot(),before,"cancel keeps every original leg");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  acceptDelete=true;await remove.click();
  await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.length===8,key,30000);
  assert.deepEqual(JSON.parse(await snapshot()).txns.map(t=>t.id),[11,12,13,21,22,23,41,42],"only the verified pair is removed");
  await history.getByText("Sin importes confirmados",{exact:true}).waitFor();
  assert.match(await history.locator("tr.table-total").innerText(),/—/);
  console.log("PASS transfer history",width,full,daily,"2 ambiguous groups blocked, $9.25 confirmed only");
 }finally{await c.close();}
}
}finally{await b.close();}
