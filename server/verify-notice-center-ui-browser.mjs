/** Central notice presentation controls, safe mobile/classic routes. */
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const {chromium}=await import(process.env.PW_MODULE||"playwright");
const base=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/";
const evidence=process.env.EVIDENCE_DIR,baseline=process.env.BASELINE==="1";
const key="panel-financiero-model-v1",today=new Date("2026-12-24T12:00:00-05:00");
const m=seedToModel(initialData(today));m.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
m.accounts=[{id:1,name:"Cuenta bancaria de prueba con nombre largo",kind:"banco",openingBalance:null,sortOrder:1},{id:2,name:"Efectivo QA",kind:"efectivo",openingBalance:5,sortOrder:2}];
m.settings.syncConflicts=[{id:"qa",lista:"accounts",fila:2,ruta:["name"],queda:"Efectivo QA",descartado:"Efectivo anterior"}];
m.debts=[{id:1,name:"Acreedor QA con deuda vencida",currentBalance:1000,minPayment:100,apr:.14,dueDay:5,sortOrder:1}];
m.budgetLines=[{id:1,group:"fijo",name:"Pago fijo QA",monthlyAmount:40,dueDay:5,sortOrder:1},{id:2,group:"variable",name:"Gastos QA",monthlyAmount:25,week:4,sortOrder:2}];
m.txns=[{id:1,monthId:1,week:4,date:"2026-12-24",name:"Gasto QA sin cuenta",section:"variable",amount:100,accountId:null,sortOrder:1},{id:2,monthId:1,week:4,date:"2026-12-24",name:"Gastos QA",section:"variable",amount:30,accountId:2,sortOrder:2}];
if(evidence)await mkdir(evidence,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [width,daily,full,route,glass] of [[320,"v3","patrimonial","/herramientas/avisos",true],[390,"actual","actual","/herramientas/avisos",false],[430,"v3","patrimonial","/herramientas/avisos",false],[1280,"v3","patrimonial","/avisos",false]]){
 const cx=await browser.newContext({viewport:{width,height:900},deviceScaleFactor:width<760?3:1,isMobile:width<760,hasTouch:width<760,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
 await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({m,key,daily,full,glass})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full}));if(glass)localStorage.setItem("panel-financiero-vidrio","on");}},{m,key,daily,full,glass});
 await p.goto(base+"#"+(baseline?"/herramientas/ajustes":route));
 const center=p.locator(".notice-center");
 if(baseline){const settings=p.getByText("Experiencia de uso",{exact:true}).first();await settings.waitFor();console.log("BASELINE",width,{center:await center.count(),entry:await p.getByText("Avisos internos",{exact:false}).count()});if(evidence&&width===390){await settings.scrollIntoViewIfNeeded();await p.screenshot({path:`${evidence}/before-ajustes-390.png`});}await cx.close();continue;}
 await center.getByRole("heading",{name:"Centro de avisos",exact:true}).waitFor();
 const read=()=>p.evaluate(k=>localStorage.getItem(k),key),before=await read();
 const activeTab=center.getByRole("button",{name:/^Activos/}),hiddenTab=center.getByRole("button",{name:/^Temporales/});
 const rows=center.locator(".nc-notice");
 const byId=id=>center.locator(`[data-notice-id="${id}"]`);
 const protect=rows.filter({hasText:"Protegido · permanece visible"});
 const eligible=rows.locator("button[aria-label^='Ocultar temporalmente'],button[aria-label^='Reducir temporalmente']");
 await p.evaluate(()=>document.fonts.ready);
 const all=await rows.evaluateAll(nodes=>nodes.map(n=>({id:n.dataset.noticeId,policy:n.dataset.policy,text:n.innerText.slice(0,160)})));
 console.log("CENTER",width,all);
 assert.ok(await protect.count()>0,"fixture supplies a protected notice");
 assert.equal(await protect.locator("button").count(),0,"protected notices have no hide action");
 assert.ok(await eligible.count()>0,"fixture supplies eligible notices");
 const rowCount=await rows.count();
 const initialEligible=await eligible.count();
 assert.equal(await center.locator('[data-notice-group]').first().getAttribute('data-notice-group'),'protected');
 const source=center.getByLabel('Origen',{exact:true}),priority=center.getByLabel('Prioridad / estado');
 await source.selectOption("Cuentas");
 assert.equal(await rows.count(),1);
 assert.equal(await rows.first().getAttribute("data-notice-id"),"accounts:unassigned");
 // Filtered bulk actions must act only on the visible match, never the
 // unrelated notices in other sections or protected notices.
 const bulk=center.getByRole("button",{name:"Ocultar o reducir resultados (1)"});
 await bulk.focus();
 // Force a frame delayed by a slow phone: the user reaches the search
 // field immediately after hiding an alert, before the list restores focus.
 await p.evaluate(()=>{
   const original=window.requestAnimationFrame,cancel=window.cancelAnimationFrame;
   const queue=new Map();let next=-1;
   window.requestAnimationFrame=fn=>{const id=next--;queue.set(id,fn);return id;};
   window.cancelAnimationFrame=id=>{if(!queue.delete(id))cancel.call(window,id);};
   window.qaReleaseCenterFrames=()=>{window.requestAnimationFrame=original;window.cancelAnimationFrame=cancel;for(const callback of queue.values())callback(performance.now());queue.clear();};
 });
 await bulk.evaluate(el=>el.click());
 await center.getByText("No hay coincidencias",{exact:true}).waitFor();
 const nextControl=center.getByLabel("Buscar avisos");
 await nextControl.focus();
 assert.ok(await nextControl.evaluate(el=>document.activeElement===el));
 await p.evaluate(()=>window.qaReleaseCenterFrames());
 assert.ok(await nextControl.evaluate(el=>document.activeElement===el),"a list action must not steal focus from the new search field");

 await center.getByRole("button",{name:"Quitar filtros"}).click();
 assert.equal(await eligible.count(),initialEligible-1);
 assert.ok(await protect.count()>0);
 // With a second temporarily hidden result, filtered restoration must leave
 // the other preference intact.
 const second=eligible.first().locator("xpath=ancestor::li[1]");
 const secondId=await second.getAttribute("data-notice-id");
 await second.locator("button[aria-label^='Ocultar temporalmente'],button[aria-label^='Reducir temporalmente']").click();
 await center.locator("#nc-list-title").and(p.locator(":focus")).waitFor();
 await hiddenTab.click();
 assert.equal(await rows.count(),2);
 await source.selectOption("Cuentas");
 await center.getByRole("button",{name:"Restaurar resultados (1)"}).click();
 await center.getByText("No hay coincidencias",{exact:true}).waitFor();
 await center.getByRole("button",{name:"Quitar filtros"}).click();
 assert.equal(await rows.count(),1);
 assert.equal(await byId(secondId).count(),1);
 await byId(secondId).getByRole("button",{name:/Restaurar/}).click();
 await activeTab.click();
 assert.equal(await eligible.count(),initialEligible);
 assert.equal(await rows.count(),rowCount);
 await source.selectOption("Cuentas");
 await priority.selectOption("protected");
 assert.ok(await center.getByText("No hay coincidencias",{exact:true}).isVisible());
 await center.getByRole("button",{name:"Quitar filtros"}).click();assert.equal(await rows.count(),rowCount);
 await priority.selectOption("protected");assert.equal(await rows.count(),await protect.count());
 assert.equal(await eligible.count(),0);
 await priority.selectOption("");assert.equal(await rows.count(),rowCount);
 if(evidence){await p.evaluate(()=>{document.activeElement?.blur();const h=document.querySelector(".notice-center .nc-overview");window.scrollBy(0,h.getBoundingClientRect().top-84);});await p.screenshot({path:`${evidence}/center-active-${width}.png`,fullPage:false});await center.locator(".nc-list-head").scrollIntoViewIfNeeded();await p.screenshot({path:`${evidence}/center-active-rows-${width}.png`,fullPage:false});}
 const session=center.getByLabel("Duración al ocultar o reducir");
 await session.selectOption("session");
 const candidate=eligible.first().locator("xpath=ancestor::li[1]"),id=await candidate.getAttribute("data-notice-id");
 await candidate.locator("button[aria-label^='Ocultar temporalmente'],button[aria-label^='Reducir temporalmente']").click();
 await byId(id).waitFor({state:"detached"});
 await hiddenTab.click();await byId(id).waitFor();
 assert.match(await byId(id).innerText(),/Hasta cerrar esta sesión/);
 if(evidence){await center.locator(".nc-preferences").scrollIntoViewIfNeeded();await p.screenshot({path:`${evidence}/center-temporal-${width}.png`,fullPage:false});await byId(id).scrollIntoViewIfNeeded();await p.screenshot({path:`${evidence}/center-temporal-row-${width}.png`,fullPage:false});}
 await p.reload();await center.waitFor();assert.equal(await byId(id).count(),0,"session preference survives reload");
 await hiddenTab.click();await byId(id).getByRole("button",{name:/Restaurar/}).click();
 await byId(id).waitFor({state:"detached"});
 await activeTab.click();await byId(id).waitFor();
 const search=center.getByLabel("Buscar avisos");
 await search.fill("sin coincidencia qa 123456");assert.ok(await center.getByText("No hay coincidencias",{exact:true}).isVisible());
 await center.getByRole("button",{name:"Limpiar",exact:true}).click();assert.ok(await byId(id).isVisible());
 await session.selectOption("24h");
 const eligibleBefore=await eligible.count(),protectedBefore=await protect.count();
 await center.getByRole("button",{name:/Ocultar o reducir disponibles/}).click();
 await eligible.first().waitFor({state:"detached"});assert.equal(await protect.count(),protectedBefore);
 await hiddenTab.click();assert.equal(await rows.count(),eligibleBefore);
 assert.equal(await center.getByText(/Hasta /).count()>=1,true);
 assert.ok(await center.locator(".nc-next-expiry").isVisible());
 assert.match(await center.locator(".nc-next-expiry").innerText(),/12:00\s+PM/,"next recovery uses AM/PM at noon");
 for(const line of await center.locator(".nc-hidden-line").allInnerTexts())assert.match(line,/12:00\s+PM/,"timed rows use the same AM/PM label");
 assert.match(await center.locator(".nc-remaining").first().innerText(),/Quedan 24 h/);
 assert.ok(await center.locator('[data-notice-group="reduced"]').isVisible());
 if(evidence){await center.locator('.nc-list-head').scrollIntoViewIfNeeded();await p.screenshot({path:`${evidence}/center-timed-${width}.png`});}
 await center.getByRole("button",{name:/Restaurar todos/}).click();await center.getByText("No tienes avisos temporales",{exact:true}).waitFor();
 await activeTab.click();assert.equal(await eligible.count(),eligibleBefore);
 const geometry=await center.evaluate(el=>({doc:document.documentElement.scrollWidth,view:innerWidth,short:[...el.querySelectorAll("button,a,input,select")].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.height&&r.height<43.9}).map(e=>e.textContent),over:[...el.querySelectorAll(".nc-card,.nc-notice,.nc-tools,.nc-notice-copy")].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)}));
 assert.equal(geometry.doc,geometry.view);assert.deepEqual(geometry.short,[]);assert.deepEqual(geometry.over,[]);
 const link=center.locator(".nc-origin").first();assert.ok(await link.count()>0);
 const href=await link.getAttribute("href");await link.click();await p.waitForURL(url=>url.hash===href,{timeout:8000});
 assert.deepEqual(await read(),before);assert.deepEqual(errors,[]);
 console.log("PASS notice center UI",width,daily,full,route,geometry);
 await cx.close();
}
if(!baseline){
 const cx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:3,isMobile:true,hasTouch:true,timezoneId:"America/New_York",serviceWorkers:"block",reducedMotion:"reduce"});
 await cx.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
 const p=await cx.newPage();p.setDefaultTimeout(8000);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(({m,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}},{m,key});
 await p.clock.install({time:new Date("2026-12-24T23:59:40-05:00")});
 await p.goto(base+"#/herramientas/avisos");
 const center=p.locator(".notice-center");await center.waitFor();
 const notice=p.locator(".day-notice"),row=center.locator('[data-notice-id="day:rollover"]');
 await p.clock.runFor(30000);
 await notice.waitFor();await row.waitFor();
 assert.equal(await row.getAttribute("data-policy"),"hide");
 const before=await p.evaluate(k=>localStorage.getItem(k),key);
 await row.getByRole("button",{name:/Ocultar temporalmente/}).click();
 await notice.waitFor({state:"detached"});await row.waitFor({state:"detached"});
 await center.getByRole("button",{name:/^Temporales/}).click();await row.waitFor();
 assert.match(await row.innerText(),/Oculto/);
 assert.match(await row.locator(".nc-hidden-line").innerText(),/12:00\s+AM/,"until tomorrow means local midnight in AM/PM");
 assert.match(await center.locator(".nc-next-expiry").innerText(),/12:00\s+AM/,"next recovery matches midnight deadline");assert.equal(await row.locator("xpath=ancestor::section[@data-notice-group][1]").getAttribute("data-notice-group"),"hidden");
 if(evidence){await row.scrollIntoViewIfNeeded();await p.screenshot({path:evidence+"/rollover-hidden-390.png"});}
 await row.getByRole("button",{name:/Restaurar/}).click();await notice.waitFor();
 await center.getByRole("button",{name:/^Activos/}).click();await row.waitFor();
 assert.deepEqual(await p.evaluate(k=>localStorage.getItem(k),key),before);assert.deepEqual(errors,[]);
 console.log("PASS completed rollover hide and restore; source notice removed and returned; financial raw unchanged");
 await cx.close();
}
}finally{await browser.close();}
