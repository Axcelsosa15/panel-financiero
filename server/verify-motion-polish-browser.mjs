import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
const root=process.env.MOTION_TEST_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",today=new Date(2026,11,24,12),model=seedToModel(initialData(today));
model.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:1000,sortOrder:1}];model.txns=[{id:1,monthId:model.months[0].id,week:3,section:"variable",name:"QA",amount:15,date:"2026-12-24",accountId:1,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
await mkdir("qa-screenshots",{recursive:true});
try{
 for(const [width,height,reducedMotion] of [[320,568,"no-preference"],[390,844,"no-preference"],[430,932,"no-preference"],[390,844,"reduce"]]){
  const cx=await b.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion,timezoneId:"America/New_York"});
  await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());const p=await cx.newPage();p.setDefaultTimeout(8000);await p.clock.setFixedTime(today);const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.addInitScript(({key,model})=>{localStorage.setItem(key,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily:"v3",full:"patrimonial"}));},{key,model});
  await p.goto(root+"#/hoy");
  if(process.env.MOTION_TEST_FONT_FALLBACK==="1")await p.evaluate(()=>document.documentElement.style.setProperty("--font-sans","DejaVu Sans"));
  const noViewportOverflow=async label=>{
    const dims=await p.evaluate(()=>({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,inner:innerWidth,visual:visualViewport.width}));
    assert.ok(dims.scroll<=dims.client+1&&dims.inner<=dims.client+1,`${label}: viewport expanded ${JSON.stringify(dims)}`);
  };
  const period=p.getByRole("group",{name:"Período de movimientos"});await period.waitFor();await period.scrollIntoViewIfNeeded();
  const button=period.getByRole("button",{name:"Semana",exact:true});
  await p.evaluate(()=>document.fonts.ready);
  const geometry=()=>button.evaluate(e=>{
    const r=e.getBoundingClientRect(),s=getComputedStyle(e);
    return {width:r.width,height:r.height,layout:[...e.parentElement.querySelectorAll("button")].map(b=>({width:b.offsetWidth,height:b.offsetHeight,left:b.offsetLeft,top:b.offsetTop})),scale:s.scale};
  });
  const before=await geometry();await button.tap();assert.equal(await button.getAttribute("aria-pressed"),"true");
  const styles=await button.evaluate(e=>{const s=getComputedStyle(e);return {property:s.transitionProperty,duration:s.transitionDuration};});
  if(reducedMotion==="reduce")assert.equal(styles.property,"none");else {assert.match(styles.property,/background-color/);assert.match(styles.duration,/0.15s/);}
  // The release feedback intentionally scales the visual box briefly. Measure
  // untransformed layout now, then wait for actual compositor completion (not
  // a wall-clock delay that can expire before a slow CI frame is presented).
  const immediate=await geometry();assert.deepEqual(immediate.layout,before.layout,"Selection must not reflow any segment");
  await button.evaluate(async e=>{
    const limit=performance.now()+2500;
    while(performance.now()<limit){
      const scale=getComputedStyle(e).scale;
      const resting=scale==="none"||scale.trim().split(/\s+/).every(v=>Math.abs(Number(v)-1)<0.0001);
      const animating=e.getAnimations().some(a=>a.transitionProperty==="scale"&&a.playState==="running");
      if(resting&&!animating&&!e.matches(":active"))return;
      await new Promise(resolve=>setTimeout(resolve,16));
    }
    throw new Error("Selection press feedback did not settle");
  });
  await noViewportOverflow("After period selection");
  const after=await geometry();assert.deepEqual(after.layout,before.layout,"Selection keeps every segment's layout after release");
  assert.ok(Math.abs(before.width-after.width)<=1&&Math.abs(before.height-after.height)<=1,`Selection retains hit area after release: ${JSON.stringify({before,after})}`);
  const details=p.locator(".s-senales.is-plegada");await details.waitFor();const summary=details.locator("summary");await summary.scrollIntoViewIfNeeded();
  const cue=()=>summary.locator(".s-muted").evaluate(e=>{const s=getComputedStyle(e,"::after");return {content:s.content,transform:s.transform,width:s.width,height:s.height,transition:s.transitionProperty};});
  const closed=await cue();await summary.tap();assert.equal(await details.evaluate(e=>e.open),true);await p.waitForTimeout(180);const opened=await cue();
  assert.notEqual(closed.transform,opened.transform,"Disclosure cue rotates");assert.equal(closed.width,opened.width);assert.equal(closed.height,opened.height);assert.equal(closed.transition,reducedMotion==="reduce"?"none":"transform");
  await summary.tap();assert.equal(await details.evaluate(e=>e.open),false);
  const add=p.locator(".s-bottom-add");await add.tap();const dialog=p.getByRole("dialog",{name:"Gasto rápido"});await dialog.waitFor();
  const amount=dialog.locator("#s-quick-amount");await amount.fill("8.75");
  // A reversible disclosure/choice must not erase the in-progress draft.
  const direction=dialog.getByRole("button",{name:"Salida",exact:true});assert.equal(await direction.getAttribute("aria-pressed"),"true");
  const chip=await direction.evaluate(e=>getComputedStyle(e).transitionProperty);assert.equal(reducedMotion==="reduce"?chip==="none":chip.includes("background-color"),true);
  await dialog.getByRole("button",{name:"Cerrar",exact:true}).tap();await dialog.waitFor({state:"detached"});await add.tap();await dialog.waitFor();assert.equal(await amount.inputValue(),"8.75");
  await dialog.getByLabel("Cuenta",{exact:true}).selectOption("1");await noViewportOverflow("Before saving capture");
  // Observe the first committed success announcement, not just the final
  // screenshot. An announcement mounted under the exiting modal is already
  // spending its animation before the person can see it.
  await p.evaluate(()=>{
    window.__motionSuccessFrame=null;
    const observer=new MutationObserver(()=>{
      const toast=[...document.querySelectorAll(".avisos .motion-feedback")].find(e=>e.textContent.includes("Guardado: $8.75"));
      if(!toast)return;
      const sheet=document.querySelector(".s-sheet-backdrop");
      window.__motionSuccessFrame={sheetMounted:!!sheet,sheetExiting:!!sheet?.classList.contains("is-saliendo"),time:performance.now()};
      observer.disconnect();
    });
    observer.observe(document.body,{childList:true,subtree:true});
  });
  await dialog.getByRole("button",{name:/Guardar gasto/}).tap();
  const toast=p.locator(".avisos .motion-feedback").filter({hasText:"Guardado: $8.75"});await toast.waitFor();
  const first=await p.evaluate(()=>window.__motionSuccessFrame);
  console.log("success first committed frame",width,reducedMotion,first);
  await p.screenshot({path:`qa-screenshots/motion-success-first-${width}-${reducedMotion}.png`});
  assert.ok(first&&!first.sheetMounted,"success feedback must begin after the modal has left, not underneath it");
  const effect=await toast.evaluate(e=>{
    const icon=e.querySelector(".aviso-motion-icon"),styles=getComputedStyle(e),mark=getComputedStyle(icon);
    const animations=[...e.getAnimations(),...icon.getAnimations()].map(a=>({name:a.animationName,keys:a.effect.getKeyframes().map(({transform,opacity})=>({transform,opacity}))}));
    return {container:styles.animationName,mark:mark.animationName,transform:styles.transform,icon:icon.getBoundingClientRect().width,animations,aria:icon.getAttribute("aria-hidden"),overflow:document.documentElement.scrollWidth-innerWidth};
  });
  assert.equal(effect.transform,"none","Feedback text remains stationary");assert.equal(effect.aria,"true");assert.equal(effect.overflow,0);
  if(reducedMotion==="reduce"){assert.equal(effect.container,"none");assert.equal(effect.mark,"none");}
  else{assert.equal(effect.container,"motion-feedback-in");assert.equal(effect.mark,"motion-feedback-icon");}
  assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.filter(t=>t.amount===8.75).length,key),1);
  // This expense creates a real new budget notice. While the primary
  // confirmation is still on screen, a second floating preview competes
  // with it and covers a line of the page. The bell/tray must retain it.
  await p.waitForTimeout(250);
  const competing=await p.locator(".pf-island-preview").count();
  console.log("competing save preview",width,reducedMotion,competing);
  await p.screenshot({path:`qa-screenshots/motion-notice-priority-${width}-${reducedMotion}.png`});
  assert.equal(competing,0,"noncritical header preview must not compete with quick-save confirmation");
  const bell=p.locator(".pf-island-trigger");
  const savedBytes=await p.evaluate(k=>localStorage.getItem(k),key);
  await bell.tap();const tray=p.locator(".pf-island-popup");await tray.waitFor();
  assert.ok(await tray.getByText("Ritmo del presupuesto",{exact:true}).count(),"new budget notice is still in the tray");
  await p.keyboard.press("Escape");await tray.waitFor({state:"detached"});
  assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),savedBytes);
  assert.deepEqual(errors,[]);await p.screenshot({path:`qa-screenshots/motion-polish-${width}-${reducedMotion}.png`});
  if(width===320){
    await toast.getByRole("button",{name:"Cerrar",exact:true}).tap();
    await toast.waitFor({state:"detached"});
    await p.waitForTimeout(250);
    assert.equal(await p.locator(".pf-island-preview").count(),0,"suppressed arrival must not reappear when confirmation closes");
    // A protected conflict from a peer retains priority even while capturing.
    await p.waitForTimeout(450);await add.tap();await dialog.waitFor();await amount.fill("2.25");
    const peer=await cx.newPage();await peer.goto(root+"#/hoy");await peer.locator(".s-hoy-resumen").waitFor();
    await peer.evaluate(k=>{
      const m=JSON.parse(localStorage.getItem(k));
      m.settings.syncConflicts=[{id:"qa-critical-motion",lista:"txns",fila:1,ruta:["amount"],queda:15,descartado:16,at:"2026-12-24T12:00:00Z"}];
      localStorage.setItem(k,JSON.stringify(m));
    },key);
    await p.locator(".pf-island-preview").filter({hasText:"Cambios que chocaron"}).waitFor();
    assert.equal(await amount.inputValue(),"2.25","priority notice does not erase capture draft");
    await dialog.getByRole("button",{name:"Cerrar",exact:true}).tap();await dialog.waitFor({state:"detached"});
    await bell.tap();await tray.waitFor();const protectedRow=tray.locator('[data-notice-id="sync:conflicts"]');
    await protectedRow.waitFor();assert.equal(await protectedRow.getByRole("button",{name:/Ocultar/}).count(),0);
    assert.ok(await protectedRow.getByText("Este aviso protege datos y permanece visible.").count());
    await p.keyboard.press("Escape");await tray.waitFor({state:"detached"});await peer.close();
    console.log("PASS protected conflict remains announced and the capture draft survives",width);
  }
  if(width===390){
    // An actual save failure (only in this synthetic store) uses the same
    // stationary feedback motion; the unsaved amount and prior row survive.
    await p.evaluate(k=>{const original=Storage.prototype.setItem;window.__restoreMotionStore=()=>{Storage.prototype.setItem=original;};Storage.prototype.setItem=function(name,value){if(name===k)throw new DOMException("QA store full","QuotaExceededError");return original.call(this,name,value);};},key);
    // El + ignora el toque pegado al guardado anterior (mismo gesto, 400 ms).
    await p.waitForTimeout(450);
    await add.tap();await dialog.waitFor();await toast.waitFor({state:"detached"});await amount.fill("4.25");await dialog.getByLabel("Cuenta",{exact:true}).selectOption("1");await dialog.getByRole("button",{name:/Guardar gasto/}).tap();
    const alert=p.locator(".avisos-error .motion-feedback[role=alert]");await alert.waitFor();
    const feedback=await alert.evaluate(e=>{const s=getComputedStyle(e),icon=e.querySelector(".aviso-motion-icon");return {transform:s.transform,animation:s.animationName,icon:icon.getAttribute("aria-hidden")};});
    assert.equal(feedback.transform,"none");assert.equal(feedback.animation,reducedMotion==="reduce"?"none":"motion-feedback-in");assert.equal(feedback.icon,"true");
    assert.equal(await amount.inputValue(),"4.25");assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).txns.filter(t=>t.amount===4.25).length,key),0);
    await p.evaluate(()=>window.__restoreMotionStore());await alert.getByRole("button",{name:"Cerrar aviso"}).tap();
    await dialog.getByRole("button",{name:"Cerrar",exact:true}).tap();await dialog.waitFor({state:"detached"});
    assert.equal(await toast.count(),0,"a prior confirmation must not reappear after a new capture");
    console.log("PASS stationary error with intact draft",width,reducedMotion,feedback);
  }
  console.log("PASS motion polish",width,reducedMotion,JSON.stringify({styles,closed,opened,effect}));await cx.close();
 }
}finally{await b.close();}
