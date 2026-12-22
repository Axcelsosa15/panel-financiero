/** Server-mode regression: a delayed first response must not overwrite edits
 * acknowledged later. Uses a completely synthetic API in the browser test. */
import "./browserFailureAnnotation.mjs";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {compute} from "./finance.js";
const now=new Date("2026-12-22T12:00:00"),raw=initialData(now);raw.settings.householdName="QA concurrent";
for(const [i,name] of ["Deuda QA A","Deuda QA B"].entries())raw.debts.push({name,currentBalance:1000+i*100,originalBalance:2000,apr:.1,minPayment:100,dueDay:14,sortOrder:i+1});
const model=seedToModel(raw),base="http://127.0.0.1:4175/panel-financiero/#";
const state=()=>({...compute(model,now),household:model.household,settings:model.settings,manualPayments:model.manualPayments,undo:null});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
const cx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"}),p=await cx.newPage();
let issued=0,finished=0,groups=[];const errors=[];p.on("pageerror",e=>errors.push(e.message));
await cx.route("**/*",async r=>{
 const url=new URL(r.request().url());if(url.origin!=="http://127.0.0.1:4175")return r.abort();
 if(url.pathname==="/api/state")return r.fulfill({json:state()});
 if(/^\/api\/debts\/\d+$/.test(url.pathname)&&r.request().method()==="PATCH"){
  const id=Number(url.pathname.split("/").at(-1)),body=r.request().postDataJSON(),row=model.debts.find(d=>d.id===id);
  row.currentBalance=Number(body.currentBalance);const snapshot=state(),seq=++issued;groups.push(r.request().headers()["x-undo-group"]);
  if(seq===1)await new Promise(resolve=>setTimeout(resolve,1600));else await new Promise(resolve=>setTimeout(resolve,100));
  finished++;return r.fulfill({json:snapshot});
 }
 if(url.pathname.startsWith("/api/"))return r.fulfill({status:404,json:{error:"QA no-route"}});
 return r.continue();
});
await p.clock.setFixedTime(now);await p.goto(base+"/deudas");await p.getByRole("heading",{name:"Pasivos"}).waitFor();
const a=p.getByLabel("Balance de Deuda QA A"),b=p.getByLabel("Balance de Deuda QA B");
await a.fill("1234");await a.press("Enter");await b.fill("2345");await b.press("Enter");
for(let i=0;i<80&&finished<2;i++)await new Promise(r=>setTimeout(r,100));
assert.equal(finished,2);await p.waitForTimeout(200);
assert.equal(model.debts[0].currentBalance,1234);assert.equal(model.debts[1].currentBalance,2345);
console.log("UI",await a.inputValue(),await b.inputValue(),"requests",issued,"undo groups",groups.length);
assert.equal(await a.inputValue(),"1234");
assert.equal(await b.inputValue(),"2345","late response cannot visually revert another already saved edit");
assert.equal(new Set(groups).size,2,"separate user gestures have separate undo groups");
assert.deepEqual(errors,[]);
console.log("PASS delayed API saves: stable presentation, distinct undo groups");
}finally{await browser.close();}
