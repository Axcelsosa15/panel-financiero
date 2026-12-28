import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {seedToModel} from "../src/clientStore.js";
import {initialData} from "./initial.js";
// Poll from Node instead of waitForFunction's in-page string compilation:
// Pages CSP intentionally disallows unsafe-eval.
async function waitForStored(page,predicate,arg,message,timeout=30000){
 const deadline=Date.now()+timeout;
 for(;;){
  if(await page.evaluate(predicate,arg))return;
  if(Date.now()>=deadline)throw new Error(message);
  await new Promise(resolve=>setTimeout(resolve,100));
 }
}
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date(2026,11,24,12);
const m=seedToModel(initialData(now));m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1}];m.txns=[{id:1,monthId:1,week:4,section:"variable",name:"Compra QA",amount:25,date:"2026-12-24",accountId:1,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [width,height,dpr] of [[320,568,2],[390,844,3],[430,932,3],[1280,900,2]]){
 const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:dpr,isMobile:width<760,hasTouch:width<760,reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(now);const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));
 window.qaQuota=false;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key&&window.qaQuota)throw new DOMException("QA quota","QuotaExceededError");return original.call(this,k,v);};},{m,key});
 await p.goto(root+"#/hoy");const row=p.locator("#mov-1");await row.waitFor();await row.getByRole("button",{name:/Editar Compra QA/}).click();
 const field=row.getByRole("textbox",{name:"Monto",exact:true});await p.evaluate(()=>window.qaQuota=true);
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await field.fill("123.45");await field.press("Enter");
 const feedback=row.locator(".inline-edit-feedback");await feedback.waitFor();assert.match(await feedback.innerText(),/No guardado.*almacenamiento lleno.*edición sigue aquí/is);
 assert.equal(await field.inputValue(),"123.45");assert.equal(await field.getAttribute("aria-describedby"),await feedback.getAttribute("id"));
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
 let dismissed="";p.once("dialog",d=>{dismissed=d.message();return d.dismiss();});
 await row.getByRole("button",{name:"Listo",exact:true}).click();
 assert.match(dismissed,/ediciones sin guardar/);assert.equal(await field.inputValue(),"123.45");await feedback.waitFor();
 assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"Declining Listo retains both actual record and failed draft");
 await p.waitForTimeout(80);
 assert.equal(await p.locator(".avisos-error .aviso").count(),0,"inline owns the error; no duplicate global notice");
 const sizes=await p.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth}));assert.ok(sizes.s<=sizes.w+2);
 if(width<760){assert.ok((await feedback.getByRole("button",{name:"Reintentar",exact:true}).boundingBox()).height>=44);}
 if(width===390&&process.env.EDIT_FEEDBACK_SCREENSHOT){await feedback.scrollIntoViewIfNeeded();await p.screenshot({path:process.env.EDIT_FEEDBACK_SCREENSHOT,scale:"device"});}
 // Retry only once after clearing the simulated failure.
 await p.evaluate(()=>window.qaQuota=false);await feedback.getByRole("button",{name:"Reintentar",exact:true}).click();
 await waitForStored(p,k=>JSON.parse(localStorage.getItem(k)).txns[0].amount===123.45,key,"Retry did not persist the exact amount");await feedback.waitFor({state:"detached"});
 // A failed draft can instead be explicitly discarded, without a new write.
 await p.evaluate(()=>window.qaQuota=true);await field.fill("9.99");await field.press("Enter");await feedback.waitFor();await feedback.getByRole("button",{name:"Descartar",exact:true}).click();assert.equal(await field.inputValue(),"123.45");assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns[0].amount,key),123.45);await feedback.waitFor({state:"detached"});
 await p.evaluate(()=>window.qaQuota=true);
 // DateEdit uses the same explicit recovery controls and retains a valid date.
 const date=row.getByLabel("Fecha",{exact:true});await date.fill("2026-12-25");await date.press("Enter");await feedback.waitFor();assert.equal(await date.inputValue(),"2026-12-25");
 assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns[0].date,key),"2026-12-24");
 await p.evaluate(()=>window.qaQuota=false);await feedback.getByRole("button",{name:"Reintentar",exact:true}).click();
 await waitForStored(p,k=>JSON.parse(localStorage.getItem(k)).txns[0].date==="2026-12-25",key,"Retry did not persist the exact date");await feedback.waitFor({state:"detached"});
 assert.deepEqual(errors,[]);
 console.log("PASS inline retry/discard accessible",width,dpr);await cx.close();
}
// The same row editor is used by the paginated Plan list. Neither movement
// switching nor paging can erase an unconfirmed field, and a clean collapse
// returns the reader to the same visible transaction instead of BODY.
for(const [width,height,daily] of [[320,568,"v3"],[390,844,"actual"],[430,932,"v3"]]){
 const local=structuredClone(m);local.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
 local.txns=Array.from({length:45},(_,i)=>({id:i+1,monthId:1,week:4,section:"variable",name:"Compra QA",notes:`Movimiento QA ${i+1} con nombre de transacción extraordinariamente largo`,date:"2026-12-24",amount:1.25,accountId:1,sortOrder:i+1}));
 const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();await p.clock.setFixedTime(now);
 const errors=[],prompts=[];let accept=false;p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push(d.message());return accept?d.accept():d.dismiss();});
 await p.addInitScript(({local,key,daily})=>{localStorage.setItem(key,JSON.stringify(local));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));window.qaQuota=false;window.qaWrites=0;const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key){if(window.qaQuota)throw new DOMException("QA quota","QuotaExceededError");window.qaWrites++;}return original.call(this,k,v);};},{local,key,daily});
 await p.goto(root+"#/plan");const card=p.getByRole("region",{name:"Movimientos",exact:true}),list=card.getByRole("list",{name:"Movimientos del periodo"});await list.waitFor();
 const row=id=>list.locator(`#mov-${id}`),opener=id=>row(id).locator(".s-txn-row"),field=id=>row(id).getByRole("textbox",{name:"Monto",exact:true}),done=id=>row(id).getByRole("button",{name:"Listo",exact:true}),paging=card.getByRole("group",{name:"Paginación de movimientos superior"});
 const snapshot=()=>p.evaluate(k=>localStorage.getItem(k),key),before=await snapshot(),writes=()=>p.evaluate(()=>window.qaWrites),w0=await writes();
 await opener(44).tap();await p.evaluate(()=>window.qaQuota=true);await field(44).fill("7.25");await field(44).press("Enter");await row(44).locator(".inline-edit-feedback").waitFor();
 for(const act of [()=>done(44).tap(),()=>opener(43).tap(),()=>paging.getByRole("button",{name:"Siguiente"}).tap()]){
  const n=prompts.length;await act();assert.equal(prompts.length,n+1);assert.match(prompts.at(-1),/ediciones sin guardar/);assert.equal(await field(44).inputValue(),"7.25");assert.equal(await snapshot(),before);assert.equal(await writes(),w0);
 }
 assert.equal(await field(43).count(),0);assert.match(await paging.innerText(),/Página 1 de 2/);
 await p.evaluate(()=>window.qaQuota=false);await row(44).getByRole("button",{name:"Reintentar"}).tap();await row(44).locator(".inline-edit-feedback").waitFor({state:"detached"});await waitForStored(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===44).amount===7.25,key,"Retry not persisted");assert.equal(await writes(),w0+1);
 await done(44).tap();await opener(44).and(p.locator(":focus")).waitFor({state:"attached"});
 const rect=await opener(44).evaluate(n=>{const r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom,header:document.querySelector(".s-top").getBoundingClientRect().bottom,dock:document.querySelector(".s-flows-bottom").getBoundingClientRect().top};});
 assert.ok(rect.top>=rect.header-1&&rect.bottom<=rect.dock+1,`Closed editor returns to its visible row: ${JSON.stringify(rect)}`);
 // A valid field still commits on blur when Listo is the next touch; it does
 // not require discarding or leave the app on an unrelated movement.
 await opener(44).tap();await field(44).fill("8.75");const n=prompts.length;await done(44).tap();await waitForStored(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===44).amount===8.75,key,"Valid blur did not save");await field(44).waitFor({state:"detached"});assert.equal(prompts.length,n);assert.equal(await writes(),w0+2);
 // Invalid text also remains a draft, even before any attempted write.
 await opener(44).tap();await field(44).fill("0");await field(44).press("Enter");assert.equal(await field(44).getAttribute("aria-invalid"),"true");await paging.getByRole("button",{name:"Siguiente"}).tap();assert.equal(await field(44).inputValue(),"0");assert.equal(await writes(),w0+2);
 accept=true;await paging.getByRole("button",{name:"Siguiente"}).tap();assert.equal(await row(44).count(),0);assert.match(await paging.innerText(),/Página 2 de 2/);assert.equal(await writes(),w0+2);assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===44).amount,key),8.75);
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.deepEqual(errors,[]);await cx.close();console.log("PASS scoped inline draft and visible Listo return",width,daily,rect);
}
// Null and non-cent/negative imported amounts must not masquerade as
// $0 or a rounded amount in the row's visual and accessible summary.
for(const [width,daily] of [[320,"v3"],[390,"actual"],[430,"v3"]]){
 const local=structuredClone(m);
 local.txns=[
  {id:1,monthId:1,week:4,section:"variable",name:"Sin monto QA",amount:null,date:"2026-12-24",accountId:1,sortOrder:1},
  {id:2,monthId:1,week:4,section:"variable",name:"Subcentavo QA",amount:1.005,date:"2026-12-24",accountId:1,sortOrder:2},
  {id:3,monthId:1,week:4,section:"variable",name:"Negativo QA",amount:-7.25,date:"2026-12-24",accountId:1,sortOrder:3},
  {id:4,monthId:1,week:4,section:"variable",name:"Cero QA",amount:0,date:"2026-12-24",accountId:1,sortOrder:4},
  {id:5,monthId:1,week:4,section:"variable",name:"Centavo QA",amount:0.01,date:"2026-12-24",accountId:1,sortOrder:5},
 ];
 const cx=await b.newContext({viewport:{width,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block"});
 try{
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(now);p.setDefaultTimeout(5000);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({local,key,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(local));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));}},{local,key,daily});
  await p.goto(root+"#/hoy");
  const row=id=>p.locator(`#mov-${id} .s-txn-row`);
  await row(1).waitFor();await row(1).getByText("Sin monto",{exact:true}).waitFor();
  assert.match(await row(1).getAttribute("aria-label"),/Sin monto QA, Sin monto$/);
  for(const id of [2,3]){
   await row(id).getByText("Revisar monto",{exact:true}).waitFor();
   assert.match(await row(id).getAttribute("aria-label"),/Revisar monto$/);
  }
  assert.equal(await row(4).locator(".s-amount-out, .s-amount-in, .s-amount-unknown").innerText(),"$0","explicit zero distinct from missing");
  assert.match(await row(5).innerText(),/−\$0\.01/);
  const before=await p.evaluate(k=>localStorage.getItem(k),key);
  await p.goto(root+"#/plan");await row(2).getByText("Revisar monto",{exact:true}).waitFor();await row(2).tap();
  const field=p.locator("#mov-2").getByRole("textbox",{name:"Monto",exact:true});await field.waitFor();
  assert.equal(await field.inputValue(),"1.005","raw amount is available for correction, never silently rounded");
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  await field.fill("1.01");await field.press("Enter");
  await waitForStored(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===2).amount===1.01,key,"corrección explícita no se guardó");
  await row(2).getByText("−$1.01",{exact:true}).waitFor();
  const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
  assert.deepEqual(after.txns.filter(t=>t.id!==2),JSON.parse(before).txns.filter(t=>t.id!==2),"ningún otro movimiento cambia");
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  console.log("PASS importe ausente, legado inválido, cero y centavo en Movimientos",width,daily);
 }finally{await cx.close();}
}
}finally{await b.close();}
