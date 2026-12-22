/** Two real browser tabs with shared storage. No cloud or real data. */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const key="panel-financiero-model-v1",root="http://127.0.0.1:4173/panel-financiero/",time=new Date("2026-12-22T12:00:00-05:00");
const m=seedToModel(initialData(time)),month=m.months[0];
for(let i=1;i<=3;i++)m.txns.push({id:i,monthId:month.id,week:3,section:"variable",name:"Mov QA "+i,date:"2026-12-18",amount:10*i,sortOrder:i});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{
 const cx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 await cx.addInitScript(({key,m})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));},{key,m});
 const a=await cx.newPage(),b=await cx.newPage(),errors=[];let decline=false,prompted=false;
 for(const page of [a,b]){page.setDefaultTimeout(7000);page.on("dialog",async d=>{if(decline){prompted=true;await d.dismiss();}else await d.accept();});page.on("pageerror",e=>errors.push(e.message));await page.clock.setFixedTime(time);await page.goto(root+"#/mes");await page.locator("#mov-1").waitFor();console.log("loaded",page===a?"A":"B");}
 const data=()=>a.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
 const amount=(page,id)=>page.locator("#mov-"+id).getByLabel("Monto",{exact:true});
 const remove=(page,id)=>page.locator("#mov-"+id).locator("button.danger").first().evaluate(el=>el.click());
 const set=async(page,id,val)=>{const field=amount(page,id);await field.fill(val);await field.press("Enter");};
 console.log("delete A");await remove(a,1);await a.locator(".undo-bar").waitFor();
 assert.deepEqual((await data()).txns.map(x=>x.id),[2,3]);
 console.log("edit B");await set(b,2,"22.22");
 await a.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).txns.find(x=>x.id===2)?.amount===22.22,key);
 // A stale undo photo must never overwrite the save from B.
 await a.locator(".undo-bar").waitFor({state:"detached"});
 assert.deepEqual((await data()).txns.map(x=>[x.id,x.amount]),[[2,22.22],[3,30]]);
 await amount(a,2).evaluate(el=>{if(el.value!=="22.22")throw Error("Tab A did not refresh external changes");});
 // While A drafts a number, B changes that same row. Cancel preserves B's change.
 await amount(a,2).fill("40.40");
 await set(b,2,"33.33");
 await a.waitForFunction(k=>JSON.parse(localStorage.getItem(k)).txns.find(x=>x.id===2)?.amount===33.33,key);
 await a.waitForTimeout(250);
 assert.equal(await amount(a,2).inputValue(),"40.40");
 decline=true;
 await amount(a,2).press("Enter");assert.ok(prompted,"concurrent edit must be acknowledged");
 assert.equal((await data()).txns.find(x=>x.id===2).amount,33.33);assert.equal(await amount(a,2).inputValue(),"33.33");decline=false;
 // A brand-new, locally created undo is still available and works.
 await remove(a,3);await a.locator(".undo-bar").waitFor();
 await a.locator(".undo-bar button").filter({hasText:"Deshacer"}).first().click();
 await a.locator(".undo-bar").waitFor({state:"detached"});
 assert.deepEqual((await data()).txns.map(x=>[x.id,x.amount]),[[2,33.33],[3,30]]);
 assert.deepEqual(errors,[]);await cx.close();console.log("PASS multitab: stale undo invalidated, draft retained, conflict cancel, fresh undo works");
}finally{await browser.close();}
