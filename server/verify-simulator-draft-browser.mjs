/** El Simulador compara escenarios con el motor real, sin cambiar el plan hasta Aplicar. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {initialData} from "./initial.js";
import {seedToModel} from "../src/clientStore.js";
import {simulate} from "./finance.js";
import {money, cuenta} from "../src/format.js";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1",now=new Date("2026-12-22T12:00:00-05:00");
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
  for(const [full,daily,width,height,route] of [["actual","actual",1280,900,"/simulador"],["patrimonial","v3",320,568,"/plan/simulador"]]){
    const m=seedToModel(initialData(now));
    m.settings.strategy="Avalancha";m.settings.extraPayment=25;
    m.debts=[{id:1,name:"Tarjeta QA",currentBalance:1600,originalBalance:2000,apr:.24,minPayment:50,dueDay:15,sortOrder:1},
      {id:2,name:"Préstamo QA",currentBalance:700,originalBalance:1000,apr:.08,minPayment:35,dueDay:18,sortOrder:2}];
    const cx=await browser.newContext({viewport:{width,height},isMobile:width<700,hasTouch:width<700,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(now);
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(({key,m,full,daily})=>{
      if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full,daily}));}
      window.qaWrites=0;
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){if(k===key)window.qaWrites++;return set.call(this,k,v);};
    },{key,m,full,daily});
    const go=async path=>{await p.goto(root+"#"+path);await p.locator(".simulador-tower").waitFor()};
    await go(route);
    const sim=p.locator(".simulador-tower"),extra=sim.getByLabel("Pago extra mensual"),strategy=sim.getByLabel("Estrategia",{exact:true});
    const apply=sim.getByRole("button",{name:"Aplicar cambios al plan"}),cancel=sim.getByRole("button",{name:"Cancelar cambios"});
    const saved=()=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)).settings,key);
    const writes=()=>p.evaluate(()=>window.qaWrites);
    const baseline=await writes();
    const savedPlan=async (extraPayment,strategy)=>{const s=await saved();assert.equal(s.extraPayment,extraPayment);assert.equal(s.strategy,strategy);};
    assert.ok(await apply.isDisabled());
    await strategy.selectOption("Bola de nieve");
    await extra.fill("125.50");await extra.press("Tab");
    await savedPlan(25,"Avalancha");
    assert.equal(await writes(),baseline,"preview and blur don't write");
    const proposed=sim.getByRole("region",{name:"Escenario sin guardar",exact:true});
    const real=sim.getByRole("region",{name:"Plan real",exact:true});
    const calculation=simulate({debts:m.debts,strategy:"Bola de nieve",extra:125.50,start:new Date(2027,0,1)});
    assert.match(await real.innerText(),/Avalancha/);
    assert.match(await proposed.innerText(),/Bola de nieve/);
    assert.ok((await proposed.innerText()).includes(money(125.5)));
    assert.ok((await proposed.innerText()).includes(cuenta(calculation.months,"mes","meses")));
    assert.ok((await proposed.innerText()).includes(money(calculation.interest)));
    assert.match(await sim.getByText(/El extra va primero a/).innerText(),/Préstamo QA/);
    const dims=await p.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
    assert.ok(dims[1]<=dims[0]+2,route+" "+dims);
    await sim.getByRole("button",{name:/Probar \$175\.50/}).click();
    assert.ok(await sim.getByRole("region",{name:"Escenario de pago"}).evaluate(n=>document.activeElement===n),"Probar lleva foco al escenario sin abrir teclado");
    assert.equal(await extra.inputValue(),"175.5");await savedPlan(25,"Avalancha");
    assert.equal(await writes(),baseline,"probar option doesn't write");
    await cancel.click();
    assert.equal(await extra.inputValue(),"25");assert.equal(await strategy.inputValue(),"Avalancha");await savedPlan(25,"Avalancha");assert.equal(await writes(),baseline);
    await strategy.selectOption("Bola de nieve");await extra.fill("100.1234");await extra.press("Tab");
    assert.ok(await sim.getByRole("alert").isVisible());assert.ok(await apply.isDisabled());await savedPlan(25,"Avalancha");
    // Invalid extra keeps BOTH saved strategy and extra in the exit plan.
    assert.equal(await sim.locator(".debt-exit").getByRole("button",{name:"Avalancha",exact:true}).getAttribute("aria-pressed"),"true");
    assert.match(await sim.locator(".debt-exit").innerText(),/pago extra actual \(\$25\)/);
    await extra.fill("150.25");await strategy.selectOption("Bola de nieve");
    // Failure retains the draft and does not write. Retry applies both values once.
    await p.evaluate(k=>{const original=Storage.prototype.setItem;let once=true;Storage.prototype.setItem=function(key,v){if(key===k&&once&&JSON.parse(v).settings.extraPayment===150.25){once=false;throw new DOMException("QA cuota","QuotaExceededError");}return original.call(this,key,v);};},key);
    await apply.click();
    await sim.getByRole("alert").waitFor();
    await savedPlan(25,"Avalancha");assert.equal(await extra.inputValue(),"150.25");
    assert.equal(await strategy.inputValue(),"Bola de nieve");
    const beforeApply=await writes();
    await apply.evaluate(button=>{button.click();button.click();});
    await sim.getByText("Cambios aplicados a tu plan real.",{exact:true}).waitFor();
    await savedPlan(150.25,"Bola de nieve");assert.equal(await writes(),beforeApply+1,"one mutation despite duplicate clicks");
    await p.reload();await sim.waitFor();
    assert.equal(await extra.inputValue(),"150.25");assert.equal(await strategy.inputValue(),"Bola de nieve");
    await extra.fill("");await extra.press("Tab");await savedPlan(150.25,"Bola de nieve");
    const blankPlan=simulate({debts:m.debts,strategy:"Bola de nieve",extra:0,start:new Date(2027,0,1)});
    const exitPlan=sim.locator(".debt-exit");
    assert.match(await exitPlan.innerText(),/pago extra actual \(\$0\)/);
    assert.ok((await exitPlan.innerText()).includes(blankPlan.months==null?"más de 30 años":blankPlan.freeLabel),"el plan de salida sigue el extra vacío como $0");
    await cancel.click();assert.equal(await extra.inputValue(),"150.25");
    await extra.fill("200");p.once("dialog",dialog=>dialog.accept());await p.goto(root+"#/hoy");
    // Hash navigation resolves before React necessarily unmounts the prior view.
    await p.getByRole("heading",{name:"Hoy",exact:true,level:1}).waitFor();
    await sim.waitFor({state:"detached"});await go(route);
    assert.equal(await extra.inputValue(),"150.25","leaving and returning discards unapplied scenario");await savedPlan(150.25,"Bola de nieve");
    // Metas: alternative strategy is local, not the saved plan; missing APR is visible in the compact card.
    await p.goto(root+"#/metas/resumen");
    const compact=p.locator(".debt-exit.is-compact");await compact.waitFor();
    assert.equal(await compact.getByRole("link",{name:/Ver el calendario/}).getAttribute("href"),"#/plan/simulador");
    const compactWrites=await writes();await compact.getByRole("button",{name:"Híbrida",exact:true}).click();
    assert.equal(await compact.getByRole("button",{name:"Híbrida",exact:true}).getAttribute("aria-pressed"),"true");
    await savedPlan(150.25,"Bola de nieve");assert.equal(await writes(),compactWrites);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+2));
    await p.evaluate(k=>{const m=JSON.parse(localStorage.getItem(k));m.debts[0].apr=null;localStorage.setItem(k,JSON.stringify(m));},key);
    await p.reload();await compact.waitFor();assert.match(await compact.innerText(),/Resultado provisional por datos faltantes/);
    assert.deepEqual(errors,[]);await cx.close();console.log("PASS escenario provisional, cancelar, comparación exacta, reintento y guardado único",width,route);
  }
  // Long creditor names belong to the user: the timeline and table must keep
  // every character, while the compact plan stays within the mobile screen.
  for(const [daily,width,zoom] of [["actual",320,100],["v3",390,100],["v3",430,100],["actual",320,200],["v3",390,200]]){
    const m=seedToModel(initialData(now));m.settings.extraPayment=0;
    const longName="Acreedor QA — "+"CuentaConNombreExcesivamenteLargo".repeat(3);
    m.debts=[{id:1,name:longName,currentBalance:987654.32,originalBalance:987654.32,apr:.18,minPayment:35,dueDay:15,sortOrder:1}];
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(now);
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.addInitScript(({key,m,daily})=>{if(!localStorage.getItem(key)){localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({full:"patrimonial",daily}));}},{key,m,daily});
    await p.goto(root+"#/metas/resumen");
    const plan=p.locator(".debt-exit.is-compact");await plan.waitFor();
    await p.evaluate(zoom=>document.documentElement.style.fontSize=zoom+"%",zoom);
    const before=await p.evaluate(k=>localStorage.getItem(k),key);
    const bounds=await plan.evaluate(el=>{
      const root=document.documentElement,box=el.getBoundingClientRect();
      const outside=[...el.querySelectorAll("h2,h3,.hint,.debt-exit-timeline strong,.debt-exit-timeline span,.table-wrap")].filter(n=>n.getBoundingClientRect().right>box.right+2||n.scrollWidth>n.clientWidth+2).map(n=>({tag:n.tagName,text:n.textContent?.slice(0,40)}));
      return {width:root.clientWidth,scroll:root.scrollWidth,card:box.right,outside};
    });
    assert.ok(bounds.scroll<=bounds.width+2&&bounds.card<=bounds.width+2&&bounds.outside.length===0,JSON.stringify({daily,width,zoom,...bounds}));
    assert.equal(await plan.locator(".debt-exit-timeline strong").first().textContent(),longName);
    assert.equal(await plan.locator(".table-wrap td.name").first().textContent(),longName);
    await plan.getByRole("button",{name:"Híbrida",exact:true}).click();
    assert.equal(await plan.getByRole("button",{name:"Híbrida",exact:true}).getAttribute("aria-pressed"),"true");
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before,"strategy preview never writes");
    assert.deepEqual(errors,[]);
    await cx.close();console.log("PASS long creditor compact plan",daily,width,zoom);
  }
} finally { await browser.close(); }
