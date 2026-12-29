/** Ensure there is one global notice-center entry, shared across every layout. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
const root=process.env.NOTICE_NAV_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00");
const model=seedToModel(initialData(today));
model.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:500,sortOrder:1}];
model.txns=[{id:1,monthId:model.months[0].id,week:3,section:"variable",name:"Gasto QA sin cuenta",amount:12.34,date:"2026-12-24",accountId:null,sortOrder:1}];
await mkdir("evidence",{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {for(const [width,height,daily,full,path,center,motion] of [[320,568,"v3","actual","/herramientas/ajustes","/herramientas/avisos","no-preference"],[390,844,"actual","actual","/ajustes","/avisos","reduce"],[1280,900,"v3","patrimonial","/ajustes","/avisos","no-preference"]]){
 const cx=await b.newContext({viewport:{width,height},isMobile:width<760,hasTouch:width<760,serviceWorkers:"block",reducedMotion:motion,timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);const errors=[],prompts=[];p.on("pageerror",e=>errors.push(e.message));p.on("dialog",d=>{prompts.push(d.message());return d.dismiss();});
 await p.addInitScript(({key,model,daily,full})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));}},{key,model,daily,full});
 await p.goto(root+"#"+path);const entry=p.getByRole("link",{name:/Avisos internos/});await entry.waitFor();
 assert.equal(await entry.count(),1,"Only one global entry in Ajustes");await entry.getByText("0 temporales",{exact:true}).waitFor();assert.match(await entry.getAttribute("aria-label"),/0 avisos ocultos o reducidos temporalmente/);
 assert.equal(await entry.getAttribute("href"),"#"+center);
 await entry.scrollIntoViewIfNeeded();await p.waitForTimeout(250);const y=await p.evaluate(()=>scrollY),bounds=await entry.boundingBox();await entry.evaluate(e=>e.addEventListener("click",()=>{window.__noticeDeparture={y:scrollY,top:e.getBoundingClientRect().top};},{once:true,capture:true}));assert.ok(bounds.height>=44&&bounds.width<=width,"Entry remains touchable and fits");
 const financial=()=>p.evaluate(k=>{const s=JSON.parse(localStorage.getItem(k));return {txns:s.txns,accounts:s.accounts,debt:s.debts};},key),original=await financial();
 if(width<760)await entry.tap();else await entry.click();await p.waitForURL("**/#"+center);
 const heading=p.locator("[data-notice-center-heading]");await heading.waitFor();await p.waitForTimeout(300);assert.equal(await heading.evaluate(e=>document.activeElement===e),true,"Center receives route focus");
 // The requested lateral logo switches mode to the equivalent page; it
 // is not a dedicated notification menu entry. Keep the old no-duplicate
 // rule for every other navigation link and verify the logo's distinct action.
 const navEntries=p.locator('nav a[href="#/avisos"],nav a[href="#/herramientas/avisos"]');
 const logo=navEntries.filter({hasText:"Panel completo"});
 const count=await navEntries.count();
 assert.equal(count,await logo.count(),"No separate dock/sidebar entry");
 if(count){assert.equal(count,1);assert.equal(await logo.getAttribute("aria-label"),"P. Finance: abrir Panel completo");assert.equal(await logo.getAttribute("data-salir-del-marco"),"");}
 const eligible=p.locator('.nc-notice[data-notice-id="accounts:unassigned"]');await eligible.waitFor();assert.equal(await eligible.getAttribute("data-policy"),"compact");
 await eligible.getByRole("button",{name:/Ocultar temporalmente|Reducir temporalmente/}).click();
 await p.getByRole("button",{name:/Temporales 1/}).waitFor();
 await p.goBack();await p.waitForURL("**/#"+path);await entry.getByText("1 temporal",{exact:true}).waitFor();assert.match(await entry.getAttribute("aria-label"),/1 aviso oculto o reducido temporalmente/);await p.waitForTimeout(300);
 const backY=await p.evaluate(()=>scrollY),departure=await p.evaluate(()=>window.__noticeDeparture),backRect=await entry.boundingBox();
 // Counter text can change the flex line by a small spacing; verify both
 // actual departure scroll and the returned entry's visual location.
 console.log("BACK_GEOMETRY",width,{before:y,departure,backY,backRect});assert.ok(Math.abs(backY-departure.y)<=12&&Math.abs(backRect.y-departure.top)<=12,`Back keeps actual reading context: ${JSON.stringify({departure,backY,backRect})}`);assert.ok(backRect.y>=0&&backRect.y+backRect.height<=height,"Restored entry remains visible");
 await entry.screenshot({path:`evidence/notice-nav-temporal-${width}.png`});
 if(width===320){
   // A change from the wrapped daily frame to the classic frame must not
   // lose the visibility preference or create a second entry.
   await p.goto(root+"#/ajustes");await entry.getByText("1 temporal",{exact:true}).waitFor();assert.equal(await entry.count(),1);assert.equal(await entry.getAttribute("href"),"#/avisos");
   await p.goBack();await p.waitForURL("**/#"+path);await entry.getByText("1 temporal",{exact:true}).waitFor();await entry.tap();await p.waitForURL("**/#"+center);
 }else {await p.goForward();await p.waitForURL("**/#"+center);}await p.getByRole("button",{name:/Temporales 1/}).click();await p.getByRole("button",{name:/Restaurar todos \(1\)/}).click();
 await p.getByRole("button",{name:/Temporales 0/}).waitFor();await p.goBack();await p.waitForURL("**/#"+path);await entry.getByText("0 temporales",{exact:true}).waitFor();await entry.screenshot({path:`evidence/notice-nav-restored-${width}.png`});
 assert.deepEqual(await financial(),original,"Notice visibility does not change financial data");
 await p.goto(root+"#/mas");await p.locator(".s-mas").waitFor();assert.equal(await p.locator('a[href="#/avisos"],a[href="#/herramientas/avisos"]').count(),0,"Más does not add another global entry");
 assert.deepEqual(errors,[]);assert.deepEqual(prompts,[]);console.log("PASS notice center navigation",width,full,path,motion);await cx.close();
}}finally{await b.close();}
