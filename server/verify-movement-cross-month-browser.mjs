/** PF-AUDIT-089: a seven-day ledger window keeps the previous plan month. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {waitForHouseholdOpen,waitForPageState} from "./browserWait.mjs";
const key="panel-financiero-model-v1",root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",now=new Date("2027-01-03T12:00:00-05:00");
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 for(const [width,daily,selected,zoom] of [[320,"v3","jan",200],[390,"actual","jan",100],[430,"v3","dec",100]]){
  const m=seedToModel(initialData(new Date("2026-12-01T12:00:00-05:00"))),[dec,jan]=m.months;
  m.settings.monthChoice=selected==="dec"?dec.label:jan.label;
  m.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:500,sortOrder:1}];
  m.categories=[{id:1,name:"Comida QA",group:"variable",sortOrder:1}];
  m.months.push({id:99,year:2026,month:12,kind:"history",label:"Hist Dic QA",sortOrder:99});
  const txn=(id,monthId,date,amount,extra={})=>({id,monthId,week:1,section:"variable",name:"Comida QA",notes:"Compra QA "+id,date,amount,accountId:1,sortOrder:id,...extra});
  m.txns=[txn(1,dec.id,"2026-12-29",12.34),txn(2,jan.id,"2027-01-02",5.67),txn(3,jan.id,"2027-01-03",1.01),txn(4,dec.id,"2026-12-26",10),txn(5,jan.id,"2027-01-04",20),txn(6,99,"2026-12-29",12.34),txn(7,jan.id,"2027-01-02",25,{transfer_group_id:99}),txn(8,dec.id,"2026-12-00",4.03)];
  const cx=await b.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
  try{
   await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await cx.newPage(),errors=[];p.on("pageerror",e=>errors.push(e.message));await p.clock.setFixedTime(now);p.setDefaultTimeout(8000);
   await p.addInitScript(({m,key,daily,zoom})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));addEventListener("DOMContentLoaded",()=>{document.documentElement.style.fontSize=zoom+"%";});},{m,key,daily,zoom});
   await p.goto(root+"#/plan");await waitForHouseholdOpen(p,key);
   const card=p.getByRole("region",{name:"Movimientos",exact:true}),list=card.getByRole("list",{name:"Movimientos del periodo"});await list.waitFor();
   const ids=()=>list.locator("li.s-txn").evaluateAll(nodes=>nodes.map(n=>Number(n.id.slice(4))));
   const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   assert.deepEqual(await ids(),[3,2,1],"week across both civil months, excluding history/future/transfer aliases");
   await card.getByRole("button",{name:"Hoy",exact:true}).click();assert.deepEqual(await ids(),[3],"today does not depend on selected ledger");
   await card.getByRole("button",{name:"Todo el mes",exact:true}).click();
   assert.deepEqual(await ids(),selected==="dec"?[1,4,8]:[5,3,2],"month filter still uses selected book, excluding legacy transfers");
   // Mobile date bounds and save belong to the previous-month row, not
   // whichever book the user has selected now.
   await card.getByRole("button",{name:"Últimos 7 días",exact:true}).click();
   const row=list.locator("#mov-1");await row.locator("button.s-txn-row").click();
   const field=row.getByLabel("Fecha",{exact:true});
   assert.equal(await field.getAttribute("min"),"2026-12-01");assert.equal(await field.getAttribute("max"),"2026-12-31");
   await field.fill("2027-01-01");await field.press("Enter");await row.getByText(/No guardado/).waitFor();
   assert.deepEqual((await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key)).txns,before.txns,"outside original book rejected");
   await field.press("Escape");await field.fill("2026-12-30");await field.press("Enter");
   await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).txns.find(t=>t.id===1).date==="2026-12-30",key);
   await row.getByRole("button",{name:"Listo"}).click();
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   assert.equal(after.txns.find(t=>t.id===1).monthId,dec.id);assert.equal(after.txns.find(t=>t.id===1).amount,12.34);
   assert.deepEqual(after.txns.filter(t=>t.id!==1),before.txns.filter(t=>t.id!==1),"all other source records intact");
   assert.deepEqual(await ids(),[3,2,1]);assert.equal(await card.getByRole("button",{name:"Últimos 7 días",exact:true}).getAttribute("aria-pressed"),"true");
   if(width===390&&process.env.WEEK_SCREENSHOT){await card.scrollIntoViewIfNeeded();await card.screenshot({path:process.env.WEEK_SCREENSHOT});}
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
   console.log("PASS cross-month movement scope and original book edit",width,daily,selected,zoom);
  }finally{await cx.close();}
 }
}finally{await b.close();}
