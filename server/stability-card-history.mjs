import assert from "node:assert/strict";
import {syntheticCards,day} from "./stability-card-fixture.mjs";
import {waitForPageState,waitForHouseholdOpen} from "./browserWait.mjs";

/** Source navigation returns to the exact prior disclosure/page rather than
 * showing a collapsed card at a scroll position calculated for a larger one. */
export async function verifyDetailHistory(browser,base,key){
 const {m}=syntheticCards();
 for(let i=0;i<16;i++)m.budgetLines.push({id:100+i,name:"Cuota Interacción QA "+i,group:"fijo",monthlyAmount:1.01,dueDay:17,sortOrder:100+i});
 const failures=[];
 for(const [width,native,mode,scale] of [[320,false,"reduce",2],[390,true,"no-preference",2],[430,true,"reduce",2]]){
  for(const [route,nested] of [["/plan/presupuesto",false],["/hoy",true]]){
   const c=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:mode});
   await c.route("**/*",r=>r.request().url().startsWith(base)?r.continue():r.abort());
   const p=await c.newPage();await p.clock.setFixedTime(day);p.setDefaultTimeout(6000);
   await p.addInitScript(({m,key,native,scale})=>{
    if(scale===2)document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");
    if(!native)Object.defineProperty(window,"navigation",{value:undefined,configurable:true});
    localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));
    const orig=Element.prototype.animate;window.__detailReveals=0;Element.prototype.animate=function(frames,opts){if(this.matches(".pf-card-detail"))window.__detailReveals++;return orig.call(this,frames,opts);};
   },{m,key,native,scale});
   try {
    await p.goto(base+"#"+route);
    const getToggle=()=>p.getByRole("button",{name:/^(Ver|Ocultar) detalle de presupuesto del mes$/,exact:true});
    let toggle=getToggle();await toggle.waitFor();
    const detailFor=async()=>p.locator(`[id="${await getToggle().getAttribute("aria-controls")}"]`);
    let detail=await detailFor();
    await waitForHouseholdOpen(p,key); const raw=await p.evaluate(k=>localStorage.getItem(k),key);
    await toggle.click();await detail.waitFor({state:"visible"});
    if(mode!=="reduce")await p.waitForTimeout(220);
    let scope=nested?detail.locator(".pf-detail-sources"):detail;
    if(nested)await scope.locator("summary").click();
    const pagerName=(nested?"Registros":"Desglose")+": página siguiente";
    await scope.getByRole("button",{name:pagerName}).click();
    const link=scope.getByRole("link",{name:/Cuota Interacción QA 15/});await link.waitFor();
    const expectedRange=await scope.locator(".pf-detail-pager p").innerText();
    const href=await link.getAttribute("href");assert.equal(href,"#/plan/presupuesto/completo#budget-line-115");
    await link.scrollIntoViewIfNeeded();
    const beforeY=await p.evaluate(()=>scrollY),revealCount=await p.evaluate(()=>window.__detailReveals);
    if(process.env.HISTORY_CAPTURES)await p.screenshot({path:`${process.env.HISTORY_CAPTURES}/before-${nested?"hoy":"presupuesto"}-${width}.png`});
    await link.click();await p.waitForURL("**/"+href);await p.locator("#budget-line-115").waitFor();
    if(process.env.HISTORY_CAPTURES)await p.screenshot({path:`${process.env.HISTORY_CAPTURES}/source-${nested?"hoy":"presupuesto"}-${width}.png`});
    await p.goBack();await p.waitForURL("**/#"+route);
    await waitForPageState(p,({href,beforeY})=>document.activeElement?.getAttribute("href")===href&&Math.abs(scrollY-beforeY)<=4,{href,beforeY},8000);
    toggle=getToggle();detail=await detailFor();
    assert.equal(await toggle.getAttribute("aria-expanded"),"true","Back keeps prior detail open");
    scope=nested?detail.locator(".pf-detail-sources"):detail;
    if(nested)assert.ok(await scope.getAttribute("open")!==null,"Back keeps sources open");
    assert.equal(await scope.locator(".pf-detail-pager p").innerText(),expectedRange,"Back keeps evidence page");
    const restored=scope.getByRole("link",{name:/Cuota Interacción QA 15/});
    assert.ok(await restored.evaluate(n=>n===document.activeElement),"Back restores focus to the exact source");
    assert.ok(Math.abs(await p.evaluate(()=>scrollY)-beforeY)<=4,"Back restores reading scroll");
    assert.equal(await p.evaluate(()=>window.__detailReveals),revealCount,"Back does not replay opening motion");
    if(!nested){
     const geometry=await toggle.evaluate(n=>{const button=n.getBoundingClientRect(),card=n.closest(".s-stat").getBoundingClientRect();return {left:button.left,right:button.right,width:button.width,height:button.height,cardRight:card.right,viewport:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth};});
     assert.ok(geometry.width>=44&&geometry.height>=44,"returned disclosure has a complete touch target");
     assert.ok(geometry.left>=0&&geometry.right<=geometry.viewport+1&&geometry.cardRight<=geometry.viewport+1&&geometry.scrollWidth<=geometry.viewport+2,"returned detail and close control fit the physical viewport: "+JSON.stringify(geometry));
    }
    if(process.env.HISTORY_CAPTURES)await p.screenshot({path:`${process.env.HISTORY_CAPTURES}/returned-${nested?"hoy":"presupuesto"}-${width}.png`});
    await restored.press("Escape");await detail.waitFor({state:"hidden"});
    assert.ok(await toggle.evaluate(n=>n===document.activeElement),"Escape restores exact disclosure control");
    await toggle.click();await detail.waitFor({state:"visible"});scope=nested?detail.locator(".pf-detail-sources"):detail;
    if(nested){assert.equal(await scope.getAttribute("open"),null);await scope.locator("summary").click();}
    assert.match(await scope.locator(".pf-detail-pager p").innerText(),/^Mostrando 1–12/,"explicit close clears reading position");
    await p.goto(base+"#/metas");await p.waitForURL("**/#/metas");
    // Hash navigation can precede React committing the next route. Observe
    // that the previous disclosure actually unmounted before the fresh visit.
    await getToggle().waitFor({state:"detached"});
    await p.goto(base+"#"+route);await getToggle().waitFor();
    assert.equal(await getToggle().getAttribute("aria-expanded"),"false","a fresh visit starts collapsed");
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),raw,"only transient reading state changed");
    console.log("PASS detail history",width,native,mode,route,expectedRange,beforeY);
   }catch(error){failures.push(`${width} ${route}: ${error.message}`);console.log("FAIL detail history",failures.at(-1));}
   finally{await c.close();}
  }
 }
 assert.deepEqual(failures,[],"source history preserves disclosure, reading position and exact focus");
}

/** The underlying record can change while the detail is open. Keep the
 * bounded reading page and fall back to that card's control, never another row. */
export async function verifyDeletedDetailSource(browser,root,key){
 const {m}=syntheticCards();
 for(let i=0;i<16;i++)m.budgetLines.push({id:100+i,name:"Cuota Fuente QA "+i,group:"fijo",monthlyAmount:1.01,dueDay:17,sortOrder:100+i});
 for(const [width,native] of [[320,false],[390,true],[430,true]]){
  const c=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   const p=await c.newPage();await p.clock.setFixedTime(day);p.on("dialog",d=>d.accept());
   await p.addInitScript(({m,key,native})=>{if(!native)Object.defineProperty(window,"navigation",{value:undefined,configurable:true});localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));},{m,key,native});
   await p.goto(root+"#/plan/presupuesto");
   const toggle=()=>p.getByRole("button",{name:/^(Ver|Ocultar) detalle de presupuesto del mes$/,exact:true}),detail=async()=>p.locator(`[id="${await toggle().getAttribute("aria-controls")}"]`);
   await toggle().waitFor();await waitForHouseholdOpen(p,key);const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   await toggle().click();let d=await detail();await d.getByRole("button",{name:"Desglose: página siguiente"}).click();
   await d.getByRole("link",{name:/Cuota Fuente QA 15/}).click();const row=p.locator("#budget-line-115");await row.waitFor();
   await row.getByRole("button",{name:"Quitar Cuota Fuente QA 15",exact:true}).click();await row.waitFor({state:"detached"});
   await p.goBack();await p.waitForURL("**/#/plan/presupuesto");await waitForPageState(p,()=>document.activeElement?.getAttribute("aria-label")==="Ocultar detalle de presupuesto del mes",undefined,8000);
   assert.equal(await toggle().getAttribute("aria-expanded"),"true");d=await detail();assert.match(await d.locator(".pf-detail-pager p").innerText(),/13–17 de 17/);
   assert.equal(await d.getByRole("link",{name:/Cuota Fuente QA 15/}).count(),0);
   assert.ok(await toggle().evaluate(n=>n===document.activeElement),"missing source falls back to exact disclosure, no wrong row");
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
   assert.deepEqual(after.budgetLines,before.budgetLines.filter(x=>x.id!==115));assert.deepEqual(after.txns,before.txns);
   console.log("PASS source deleted while reviewing, correct fallback and only exact row removed",width,native);
  }finally{await c.close();}
 }
}

/** A removed source may have been many screens below its disclosure. The
 * history scroll position wins for a surviving source, but the missing-source
 * fallback must actually be reachable, including at 200% text. */
export async function verifyMissingDetailReturnFocus(browser,root,key){
 for(const [width,height,native,count] of [[320,568,false,11],[390,844,true,11],[430,900,true,16],[320,568,true,16]]){
  const {m}=syntheticCards();for(let i=0;i<count;i++)m.budgetLines.push({id:100+i,name:"Cuota Regreso QA "+i,group:"fijo",monthlyAmount:1.01,dueDay:17,sortOrder:100+i});
  const c=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await c.newPage();await p.clock.setFixedTime(day);p.on("dialog",d=>d.accept());
   await p.addInitScript(({m,key,native})=>{if(!native)Object.defineProperty(window,"navigation",{value:undefined,configurable:true});localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");},{m,key,native});
   await p.goto(root+"#/plan/presupuesto");const toggle=()=>p.getByRole("button",{name:/^(Ver|Ocultar) detalle de presupuesto del mes$/,exact:true});await toggle().waitFor();await waitForHouseholdOpen(p,key);const before=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);await toggle().click();
   let detail=p.locator(`[id="${await toggle().getAttribute("aria-controls")}"]`);await detail.getByRole("button",{name:"Desglose: página siguiente"}).click();const links=detail.locator("a.pf-detail-source-link");await links.first().waitFor();const link=links.last();const href=await link.getAttribute("href"),id=Number(href.match(/budget-line-(\d+)/)[1]),name=m.budgetLines.find(x=>x.id===id).name;
   await link.scrollIntoViewIfNeeded();await link.click();const row=p.locator(`#budget-line-${id}`);await row.waitFor();await row.getByRole("button",{name:`Quitar ${name}`,exact:true}).click();await row.waitFor({state:"detached"});await p.goBack();await p.waitForURL("**/#/plan/presupuesto");await waitForPageState(p,()=>document.activeElement?.getAttribute("aria-label")==="Ocultar detalle de presupuesto del mes",undefined,8000);
   detail=p.locator(`[id="${await toggle().getAttribute("aria-controls")}"]`);const focus=await toggle().evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {focused:el===document.activeElement,hit:hit===el||el.contains(hit),top:r.top,bottom:r.bottom};});
   assert.ok(focus.focused&&focus.hit,`missing source fallback must be visible: ${JSON.stringify(focus)}`);assert.equal(await toggle().getAttribute("aria-expanded"),"true");assert.equal(await detail.locator(`a.pf-detail-source-link[href="${href}"]`).count(),0);if(count===11)assert.equal(await detail.locator(".pf-detail-pager").count(),0);
   const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(after.budgetLines,before.budgetLines.filter(x=>x.id!==id));assert.deepEqual(after.txns,before.txns);
   if(process.env.HISTORY_CAPTURES)await p.screenshot({path:`${process.env.HISTORY_CAPTURES}/missing-${width}-${count}.png`});
   console.log("PASS missing source fallback visible at 200%",width,height,native,count,JSON.stringify(focus));
  }finally{await c.close();}
 }
}

/** Real shared-storage refresh must never transfer focus from a removed source
 * to the different record that slides into its old array slot. */
export async function verifyLiveDetailSourceIdentity(browser,root,key){
 for(const [width,removeFocused] of [[320,true],[390,true],[430,true],[390,false]]){
  const {m}=syntheticCards();for(let i=0;i<16;i++)m.budgetLines.push({id:100+i,name:"Cuota Cambio QA "+i,group:"fijo",monthlyAmount:1.01,dueDay:17,sortOrder:100+i});
  const c=await browser.newContext({viewport:{width,height:width===320?568:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
  try{
   await c.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
   await c.addInitScript(({m,key})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"actual",full:"actual"}));}document.addEventListener("DOMContentLoaded",()=>document.documentElement.style.fontSize="200%");},{m,key});
   const a=await c.newPage();await a.clock.setFixedTime(day);await a.goto(root+"#/plan/presupuesto");const toggle=a.getByRole("button",{name:/^(Ver|Ocultar) detalle de presupuesto del mes$/,exact:true});await toggle.waitFor();await toggle.click();
   const detail=a.locator(`[id="${await toggle.getAttribute("aria-controls")}"]`);await detail.getByRole("button",{name:"Desglose: página siguiente"}).click();const links=detail.locator("a.pf-detail-source-link");await links.first().waitFor();
   const source=links.nth(removeFocused?0:1);await source.scrollIntoViewIfNeeded();await source.focus();const focusedHref=await source.getAttribute("href"),removedHref=await links.first().getAttribute("href"),id=Number(removedHref.match(/budget-line-(\d+)/)[1]),name=m.budgetLines.find(x=>x.id===id).name;
   const before=await a.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);const second=await c.newPage();await second.clock.setFixedTime(day);second.on("dialog",d=>d.accept());await second.goto(root+removedHref);const row=second.locator(`#budget-line-${id}`);await row.waitFor();await row.getByRole("button",{name:`Quitar ${name}`,exact:true}).click();await row.waitFor({state:"detached"});await second.close();await a.bringToFront();
   await waitForPageState(a,href=>!document.querySelector(`.pf-card-detail a[href="${href}"]`),removedHref,8000);
   await waitForPageState(a,({focusedHref,removeFocused})=>removeFocused?document.activeElement?.getAttribute("aria-label")==="Ocultar detalle de presupuesto del mes":document.activeElement?.getAttribute("href")===focusedHref,{focusedHref,removeFocused},8000);
   if(removeFocused){const focus=await toggle.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {active:el===document.activeElement,hit:hit===el||el.contains(hit)};});assert.ok(focus.active&&focus.hit,"removed live source returns to its visible card control");}
   else{assert.equal(await a.evaluate(()=>document.activeElement?.getAttribute("href")),focusedHref,"remaining source keeps its own focus, never a different row");}
   assert.equal(await toggle.getAttribute("aria-expanded"),"true");const after=await a.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);assert.deepEqual(after.budgetLines,before.budgetLines.filter(x=>x.id!==id));assert.deepEqual(after.txns,before.txns);
   if(process.env.HISTORY_CAPTURES)await a.screenshot({path:`${process.env.HISTORY_CAPTURES}/live-source-${width}-${removeFocused}.png`});
   console.log("PASS live detail identity",width,removeFocused?"removed fallback":"surviving exact focus");
  }finally{await c.close();}
 }
}
