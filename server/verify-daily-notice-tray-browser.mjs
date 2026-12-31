/** In-app tray and capsule: synthetic data, no push permission, no network. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir} from "node:fs/promises";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {verifyPreviewContrast} from "./notice-preview-contrast-checks.mjs";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",date=new Date("2026-12-24T12:00:00-05:00"),key="panel-financiero-model-v1",fixture=seedToModel(initialData(date));
fixture.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:0,sortOrder:1}];
fixture.debts=[{id:1,name:"Deuda atrasada QA",currentBalance:1000,minPayment:100,apr:.14,dueDay:5,sortOrder:1}];
fixture.budgetLines=[...(fixture.budgetLines||[]),{id:9001,name:"Renta QA",group:"fijo",monthlyAmount:950,dueDay:26,sortOrder:99}];
const out=process.env.EVIDENCE_DIR;
if(out)await mkdir(out,{recursive:true});
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try{for(const [daily,width,height,glass=false,wideClock=false,wideDesktop=false] of [["actual",320,650],["v3",320,650],["v3",320,650,false,true],["v3",390,844],["v3",390,844,true],["v3",430,900],["v3",844,300],["v3",1280,900],["v3",1280,900,false,false,true]]){
  const cx=await b.newContext({viewport:{width,height},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce",hasTouch:width<760});await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  const landscape=width>height&&height<=420;
  if(glass||wideDesktop||landscape)await cx.route("**/*.css",async route=>{if(!route.request().url().startsWith(root))return route.abort();const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace(/-apple-system,\s*BlinkMacSystemFont/g,landscape?'"DejaVu Sans Mono", Menlo, monospace, $&':'"DejaVu Sans", $&')});});
  const suffix=glass?"-glass":wideClock?"-wide-clock":wideDesktop?"-wide-desktop":"";
  const p=await cx.newPage();p.setDefaultTimeout(10000);await p.clock.setFixedTime(date);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({fixture,key,daily,glass})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));if(glass)localStorage.setItem("panel-financiero-vidrio","on");window.qaWrites=0;const set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return set.call(this,k,v);};},{fixture,key,daily,glass});
  await p.goto(root+"#/hoy");const tray=p.getByRole("region",{name:"Avisos de Hoy"});const trigger=tray.locator(".pf-hoy-notice-trigger"),island=p.locator(".pf-island-trigger");
  await trigger.waitFor();const read=()=>p.evaluate(k=>localStorage.getItem(k),key),before=await read(),writes=await p.evaluate(()=>window.qaWrites);
  const y=await p.evaluate(()=>scrollY);await trigger.click();assert.equal(await p.evaluate(()=>scrollY),y);assert.equal(await trigger.getAttribute("aria-expanded"),"true");assert.ok(await trigger.evaluate(e=>document.activeElement===e));
  await trigger.press("Escape");
  assert.equal(await trigger.getAttribute("aria-expanded"),"false");
  await trigger.press("Enter");
  const urg=tray.getByRole("region",{name:"Urgentes"}),rows=urg.locator(".pf-daily-notice");
  assert.ok(await rows.count()>=2,"fixture must include two urgent notices");const ids=await rows.evaluateAll(els=>els.map(e=>e.dataset.noticeId));console.log("urgentes",width,ids);
  if(out)await p.screenshot({path:`${out}/after-inline-${width}${suffix}.png`});
  const first=rows.first(),firstId=ids[0];await first.getByRole("button",{name:"Marcar leído"}).click();assert.match(await tray.locator(`[data-notice-id="${firstId}"]`).innerText(),/Leído/);
  await first.getByRole("button",{name:/^Ocultar /}).click();await tray.locator(`[data-notice-id="${firstId}"]`).waitFor({state:"detached"});assert.match(await tray.locator(".pf-daily-feedback").innerText(),/se ocultó temporalmente/);
  await tray.getByRole("button",{name:"Deshacer",exact:true}).click();await tray.locator(`[data-notice-id="${firstId}"]`).waitFor();
  // Hide each urgent, then open the global capsule to recover them.
  for(const id of ids){const row=tray.locator(`[data-notice-id="${id}"]`);await row.getByRole("button",{name:/^Ocultar /}).click();}
  assert.equal(await rows.count(),0);
  // Clicking lower notice controls intentionally scrolls the phone. Bring the
  // toggle back into view before measuring the collapse itself, rather than
  // requiring the page to jump back to the initial opening position.
  await trigger.scrollIntoViewIfNeeded();
  // A sticky header can cover the toggle on short screens. Measure from
  // the actual click, after the browser has positioned it for interaction.
  await trigger.evaluate(el=>el.addEventListener("click",()=>{
    el.dataset.scrollBeforeClose=String(scrollY);
  },{capture:true,once:true}));
  await trigger.click();assert.equal(await trigger.getAttribute("aria-expanded"),"false");
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  assert.equal(await p.evaluate(()=>scrollY),Number(await trigger.getAttribute("data-scroll-before-close")),"closing must not jump the page");
  assert.ok(await trigger.evaluate(e=>document.activeElement===e),"closing keeps toggle focus");
  assert.equal(await read(),before);assert.equal(await p.evaluate(()=>window.qaWrites),writes);
  await p.reload();await trigger.waitFor();await trigger.click();await tray.getByRole("button",{name:/^Ocultas/}).click();
  for(const id of ids)await tray.locator(`[data-notice-id="${id}"]`).waitFor();
  const box=await island.boundingBox();assert.ok(box.height>=44);
  const badge=island.locator(".pf-island-badge");if(await badge.count())assert.ok(await badge.evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=11),"Readable notice count");
  if(width<760){
    // Reproduce the broader DejaVu system fallback that made the default
    // 320px V3 header 78.21875px in the GitHub Chrome runner.
    if(wideClock)await p.locator(".day-clock").evaluate(e=>e.style.fontFamily='"DejaVu Sans", sans-serif');
    await p.evaluate(()=>document.fonts.ready);
    const header=await p.locator(".s-top").boundingBox();assert.ok(header.height<=64,JSON.stringify({width,glass,wideClock,header}));
    if(wideClock) {
      const clock=p.locator(".day-clock");
      assert.ok(await clock.evaluate(e=>{const time=e.querySelector(".day-clock-time");return time.getBoundingClientRect().height<=Math.ceil(parseFloat(getComputedStyle(time).lineHeight))+1&&e.scrollWidth<=e.clientWidth+1;}),"full clock stays within its column");
      if(out)await p.locator(".s-top").screenshot({path:`${out}/header-wide-clock-320.png`});
    }
    const bad=await p.locator(".s-top-inner").evaluate(e=>[...e.children].filter(n=>{const r=n.getBoundingClientRect();return r.width&&r.height&&n.scrollWidth>n.clientWidth+3}).map(n=>n.className));assert.deepEqual(bad,[]);
    }
  // Capsule shares state: restore first here, then verify inline changed too.
  await island.click();const popup=p.getByRole("region",{name:"Avisos del panel"});await popup.waitFor();await popup.getByRole("button",{name:/^Ocultas/}).click();const item=popup.locator(`[data-notice-id="${firstId}"]`);await item.getByRole("button",{name:/^Restaurar/}).click();
  assert.equal(await tray.locator(`[data-notice-id="${firstId}"]`).count(),0);await tray.getByRole("button",{name:/^Activas/}).evaluate(e=>e.click());assert.match(await tray.locator(`[data-notice-id="${firstId}"]`).innerText(),/Leído/);
  await popup.getByRole("button",{name:/^Activas/}).click();assert.ok(await popup.locator(`[data-notice-id="${firstId}"]`).isVisible());
  if(out)await p.screenshot({path:`${out}/after-island-${width}${suffix}.png`});
  assert.ok(await popup.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1;}));
  await p.keyboard.press("Escape");await popup.waitFor({state:"detached"});assert.ok(await island.evaluate(e=>document.activeElement===e));
  await island.click();await popup.waitFor();await p.locator(".day-clock.is-simple").click();await popup.waitFor({state:"detached"});
  await island.click();await popup.waitFor();
  await p.evaluate(()=>{location.hash="#/mas";});
  await popup.waitFor({state:"detached"});
  assert.equal(await island.getAttribute("aria-expanded"),"false");
  await p.evaluate(()=>{location.hash="#/hoy";});
  await trigger.waitFor();
  assert.equal(await island.getAttribute("aria-expanded"),"false");
  await p.goto(root+"#/mas");const settings=p.getByRole("region",{name:"Notificaciones y widget"});await settings.waitFor();
  await settings.getByRole("button",{name:"Revisar estado",exact:true}).click();assert.ok(await settings.locator(".pf-device-status").isVisible());
  await settings.getByRole("button",{name:/Solo lo urgente/}).click();assert.equal(await settings.getByRole("button",{name:/Solo lo urgente/}).getAttribute("aria-pressed"),"true");
  await settings.getByRole("button",{name:/Resumen diario/}).click();assert.equal(await settings.getByRole("button",{name:/Resumen diario/}).getAttribute("aria-pressed"),"true");
  const privacy=settings.getByRole("checkbox",{name:"Ocultar importes"});assert.equal(await privacy.isChecked(),true);await privacy.uncheck();assert.match(await settings.locator(".pf-device-widget-example").innerText(),/\$42\.70/);
  await p.reload();await settings.waitFor();await settings.getByRole("button",{name:/Resumen diario/,pressed:true}).waitFor();assert.equal(await privacy.isChecked(),false);
  await settings.getByRole("button",{name:/Personalizar/}).click();
  const morning=settings.getByRole("combobox",{name:"Hora del resumen",exact:true});
  const closure=settings.getByRole("combobox",{name:"Hora del cierre",exact:true});
  await morning.selectOption("7");await closure.selectOption("23");
  assert.equal(await morning.inputValue(),"7");assert.equal(await closure.inputValue(),"23");
  await p.reload();await settings.waitFor();await settings.getByRole("button",{name:/Personalizar/}).click();
  assert.equal(await morning.inputValue(),"7");assert.equal(await closure.inputValue(),"23");
  await morning.scrollIntoViewIfNeeded();
  if(out)await p.screenshot({path:`${out}/device-clock-${width}${suffix}.png`});
  for(const control of [morning,closure]){const r=await control.boundingBox();assert.ok(r.height>=44&&r.x>=0&&r.x+r.width<=width+1);}
  if(out){await closure.scrollIntoViewIfNeeded();await p.screenshot({path:`${out}/device-close-${width}${suffix}.png`});}
  await p.evaluate(()=>document.documentElement.style.fontSize="200%");
  const settingWidth=await p.evaluate(()=>({width:innerWidth,content:document.documentElement.scrollWidth}));
  assert.ok(settingWidth.content<=settingWidth.width+2,JSON.stringify({width,height,...settingWidth}));
  for(const control of [morning,closure]){const r=await control.boundingBox();assert.ok(r.height>=44&&r.x>=0&&r.x+r.width<=width+1);}
  await p.evaluate(()=>document.documentElement.style.fontSize="");
  await closure.selectOption("");assert.equal(await closure.inputValue(),"");
  await privacy.check();assert.doesNotMatch(await settings.locator(".pf-device-widget-example").innerText(),/\$42/);assert.equal(await settings.getByText("Llaves VAPID",{exact:true}).isVisible(),false);
  if(out){await settings.getByRole("heading",{name:"Notificaciones y widget"}).scrollIntoViewIfNeeded();await p.screenshot({path:`${out}/after-settings-${width}${suffix}.png`});await settings.locator(".pf-device-preview").scrollIntoViewIfNeeded();await p.screenshot({path:`${out}/after-widget-${width}${suffix}.png`});}
  assert.equal(await read(),before);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));assert.deepEqual(errors,[]);
  await p.goto(root+"#/hoy");await island.waitFor();
  // A second isolated tab changes synthetic evidence. The capsule announces
  // the new revision once, without moving focus, sibling controls or scroll.
  if(width===390&&!glass){
    const clockBefore=await p.locator(".day-clock.is-simple").boundingBox();
    await p.getByRole("heading",{name:"Hoy",exact:true}).focus();
    const beforeY=await p.evaluate(()=>scrollY);
    const other=await cx.newPage();await other.goto(root+"#/hoy");await other.locator(".s-hoy-resumen").waitFor();
    await other.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.debts.push({id:2,name:"Nueva deuda QA",currentBalance:500,minPayment:20,apr:.1,dueDay:2,sortOrder:2});localStorage.setItem(k,JSON.stringify(m));},key);
    await p.locator(".pf-island-trigger.is-pulse").waitFor();
    assert.ok((await p.locator(".pf-island-wrap [aria-live='polite']").innerText()).length>0);
    assert.deepEqual(await p.locator(".day-clock.is-simple").boundingBox(),clockBefore);
    assert.equal(await p.evaluate(()=>scrollY),beforeY);
    if(out)await p.screenshot({path:`${out}/after-arrival-${width}${suffix}.png`});
    const preview=p.locator(".pf-island-preview");
    assert.ok((await preview.boundingBox()).height>=44);
    await preview.focus();
    await p.waitForTimeout(5200);
    assert.ok(await preview.evaluate(el=>el===document.activeElement),"Focused preview remains available");
    await preview.click();
    await popup.waitFor();
    await p.keyboard.press("Escape");
    await popup.waitFor({state:"detached"});
    assert.equal(await preview.count(),0);
    await other.close();await p.locator(".pf-island-trigger.is-pulse").waitFor({state:"detached",timeout:6000});
  }
  await p.evaluate(()=>document.documentElement.style.fontSize="200%");
  await p.evaluate(()=>document.fonts.ready);
  await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const zoomGeometry=await p.evaluate(()=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth}));
  assert.ok(zoomGeometry.documentWidth<=zoomGeometry.width+2,JSON.stringify({width,wideDesktop,...zoomGeometry}));
  if(wideDesktop){
    const backup=p.getByRole("status",{name:"Recordatorio de respaldo"});
    await backup.waitFor();
    const actions=await backup.locator(".s-actions-inline > :is(button,a)").evaluateAll(items=>items.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,height:r.height,width:r.width,scroll:e.scrollWidth-e.clientWidth};}));
    assert.equal(actions.length,3);
    assert.ok(actions.every(r=>r.left>=0&&r.right<=width+1&&r.width>=44&&r.height>=44&&r.scroll<=1),JSON.stringify(actions));
    if(out)await backup.screenshot({path:`${out}/desktop-zoom-backup.png`});
  }
  await island.click();await popup.waitFor();assert.ok(await popup.evaluate(e=>{const r=e.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+2;}));
  await cx.close();console.log("PASS daily tray, shared capsule and preferences",daily,width,suffix);
} await verifyPreviewContrast(b,root,key);
}finally{await b.close();}
