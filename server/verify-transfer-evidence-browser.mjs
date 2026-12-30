/** Legacy malformed transfer remains visible but not certified in every
 * daily surface. Synthetic fixture, no writes or external services. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.EVIDENCE_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const today=new Date(2026,11,24,12),m=seedToModel(initialData(today));
m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:100,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:50,sortOrder:2}];
m.txns=[{id:1,monthId:m.months[0].id,week:4,section:"transferencia",date:"2026-12-24",amount:-7.25,accountId:1,transferGroupId:1,transferLeg:"out",sortOrder:1},{id:2,monthId:m.months[0].id,week:4,section:"transferencia",date:"2026-12-24",amount:-7.25,accountId:2,transferGroupId:1,transferLeg:"in",sortOrder:2}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,layout,path] of [[320,"v3","/patrimonio/cuentas"],[390,"actual","/patrimonio/cuentas"],[430,"v3","/patrimonio/cuentas"],[1280,"actual","/cuentas"]]){
  const cx=await b.newContext({viewport:{width,height:900},hasTouch:width<760,isMobile:width<760,serviceWorkers:"block",reducedMotion:"reduce"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const p=await cx.newPage();await p.clock.setFixedTime(today);p.setDefaultTimeout(8000);
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,m,layout})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:layout,full:"actual"}));},{key,m,layout});
  await p.goto(root+"#"+path);
  const cash=p.locator('[data-panel="cash-today"]'),quality=p.locator('[data-panel="account-quality"]'),detail=p.locator('[data-panel="account-activity-details"]');
  await cash.waitFor();await quality.waitFor();await detail.waitFor();const before=await p.evaluate(k=>localStorage.getItem(k),key);
  assert.match(await cash.innerText(),/Provisional/i);assert.match(await cash.innerText(),/\$150\.00/);
  assert.match(await quality.innerText(),/Transferencias por revisar/);
  assert.match(await detail.innerText(),/Transferencia incompleta/);
  assert.match(await detail.innerText(),/Por confirmar/);
  assert.ok(!(await detail.innerText()).includes("-$7.25"));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await p.goto(root+"#/plan/cheque");
  const notice=p.locator(".s-cheque-warn-list");await notice.waitFor();
  assert.match(await notice.locator("summary").innerText(),/Estimación incompleta/);
  await notice.locator("summary").click();
  assert.match(await notice.innerText(),/1 transferencia por revisar/);
  const link=notice.getByRole("link",{name:"Revisar transferencias →",exact:true});assert.equal(await link.getAttribute("href"),"#/patrimonio#transferencia");
  const box=await link.boundingBox();assert.ok(box&&box.height>=44&&box.x>=-1&&box.x+box.width<=width+1);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
  await link.click();await p.waitForURL("**/#/patrimonio#transferencia");await p.locator("#transferencia:focus").waitFor();
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
  assert.deepEqual(errors,[]);await cx.close();console.log("PASS malformed transfer: widget, detail and Cheque warning",width,layout);
 }
}finally{await b.close();}
