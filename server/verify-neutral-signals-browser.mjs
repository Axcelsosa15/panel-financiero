/** Information is neither a warning nor proof of financial success. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { mkdir } from "node:fs/promises";
const root=process.env.BASE_URL||"http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const today=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(today));
m.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:0,sortOrder:1}];
// Un pago que la cuenta no cubre: la única diferencia es que hay algo urgente.
const urgente=structuredClone(m);urgente.budgetLines=[...(urgente.budgetLines||[]),{id:9001,name:"Renta QA",group:"fijo",monthlyAmount:950,dueDay:26,sortOrder:99}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
  for(const [daily,width,height,hogar,esperados] of [["actual",320,568,m,0],["actual",320,568,urgente,1],["v3",390,844,urgente,1],["v3",1280,900,urgente,1],["actual",1280,900,m,0]]){
    const cx=await b.newContext({viewport:{width,height},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({m,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{m:hogar,key,daily});
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.goto(root+"#/metas/resumen");
    const list=p.getByRole("region",{name:"Cómo vas"});
    const racha=list.getByRole("listitem").filter({hasText:"Racha de flujo"});
    const fondeo=list.getByRole("listitem").filter({hasText:"Pagos de fondeo"});
    await racha.waitFor();
    for(const row of [racha,fondeo]){
      assert.match(await row.getAttribute("class"),/is-neutral/);
      assert.equal(await row.locator(".s-senal-dot").evaluate(el=>getComputedStyle(el).borderTopStyle),"solid");
      assert.match(await row.innerText(),/Sin .*registrad/);
    }
    await mkdir("qa-screenshots",{recursive:true});
    await p.screenshot({path:`qa-screenshots/neutral-signals-${daily}-${width}.png`,fullPage:true});
    await p.goto(root+"#/hoy");
    const needs=p.getByRole("region",{name:"Necesita atención"});
    await needs.getByText("Deuda atrasada",{exact:true}).waitFor();
    assert.equal(await needs.locator(".s-senal.is-neutral").count(),0);
    // Cierra la página, dice la urgencia en palabras y ocultar el aviso no pesa más que la alerta
    // (el menú «…» de opciones, si la alerta lo tiene, mide lo de un toque y no más).
    assert.equal(await p.locator(".s-hoy-resumen > *:not(.s-widgets)").last().getAttribute("aria-label"),"Necesita atención");
    for(const fila of await needs.locator(".s-alerta").all()){
      assert.match(await fila.locator(".s-urgencia").innerText(),/^(Urgente|Por revisar)$/);
      const m=await fila.evaluate(el=>{const c=el.querySelector(".pf-notice-trigger")?.getBoundingClientRect(),a=el.querySelector(".s-alerta-pie a").getBoundingClientRect();return {fila:el.clientWidth,select:c?.width??0,altos:c?[c.height,a.height]:[a.height],cifra:el.querySelector(".s-senal-value")?.textContent};});
      assert.ok(m.select<=Math.max(200,m.fila*.7)&&m.altos.every(h=>h>=44)&&m.cifra!=="—",JSON.stringify(m));
    }
    assert.match(await needs.locator(".s-alerta-pie a").first().getAttribute("aria-label"),/^Ver .+: .+/);
    // La línea de arriba sale solo si algo es urgente, y abre ahí mismo.
    const linea=p.locator(".s-aviso-urgente"),urgentes=await needs.locator(".s-alerta.is-warn").count();
    assert.equal(urgentes,esperados);
    assert.equal(await linea.count(),urgentes?1:0);
    if(urgentes){
      assert.ok((await linea.boundingBox()).height>=44);
      const scroll=await p.evaluate(()=>scrollY);
      await linea.click();
      const panel=p.getByRole("region",{name:"Avisos de Hoy"});
      assert.equal(await linea.getAttribute("aria-expanded"),"true");
      await panel.getByRole("region",{name:"Urgentes"}).waitFor();
      assert.equal(await p.evaluate(()=>scrollY),scroll,"abrir no baja a la tarjeta");
      assert.ok(await linea.evaluate(e=>document.activeElement===e),"el foco queda en Ver/Ocultar");
      await linea.click();
      assert.equal(await p.evaluate(()=>scrollY),scroll,"cerrar recupera el espacio sin salto");
    }
    const more=p.locator("details[aria-label='De otras pestañas']");
    await more.waitFor();
    assert.match(await more.locator("summary").innerText(),/informativa/);
    await more.locator("summary").click();
    await more.getByText("Etapa actual",{exact:true}).waitFor();
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.deepEqual(errors,[]);
    await cx.close();console.log("PASS neutral signals",daily,width);
  }

  // Metas and Patrones share Anual's observed, closed-month evidence.
  const rachaDay=new Date("2027-03-05T12:00:00-05:00");
  const base=seedToModel(initialData(new Date(2026,11,1)));
  const months=base.months.filter(m=>m.kind==="plan");
  const txns=[
    [0,"2026-12-05"],[1,"2027-01-05"],[2,"2027-02-05"],[3,"2027-03-04"],[4,"2027-04-05"]
  ].map(([i,date])=>({id:i+1,monthId:months[i].id,week:1,section:"ingreso",name:"Sueldo QA",amount:1000,date,sortOrder:i+1}));
  for(const [daily,width,variant,wanted,value] of [
    ["actual",320,"clean","ok","3 meses"],["v3",390,"invalid","caution","—"],
    ["actual",430,"gap","neutral","—"],["v3",430,"clean","ok","3 meses"]]){
    const fixture=structuredClone(base);
    fixture.txns=structuredClone(txns);
    if(variant==="invalid")fixture.txns.push({id:99,monthId:months[1].id,week:2,section:"ingreso",name:"Plan QA",amount:10000,date:"2027-04-12",sortOrder:99});
    if(variant==="gap")fixture.txns=fixture.txns.filter(t=>t.id!==3);
    const cx=await b.newContext({viewport:{width,height:844},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(rachaDay);
    await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{fixture,key,daily});
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    try {
      for(const [path,region] of [["/metas/resumen","Cómo vas"],["/hoy/patrones","Conexiones"]]){
        await p.goto(root+"#"+path);
        const row=p.getByRole("region",{name:region}).getByRole("listitem").filter({hasText:"Racha de flujo"});await row.waitFor();
        const before=await p.evaluate(k=>localStorage.getItem(k),key);
        assert.match(await row.getAttribute("class"),new RegExp("is-"+wanted));
        assert.equal(await row.locator(".s-senal-value").innerText(),value);
        if(variant==="invalid")assert.match(await row.innerText(),/Historial por confirmar/);
        if(variant==="clean")assert.match(await row.innerText(),/meses cerrados consecutivos/);
        const link=row.getByRole("link",{name:"Abrir Racha de flujo"});
        assert.equal(await link.getAttribute("href"),"#/metas/anual");
        assert.ok(await link.evaluate(e=>e.getBoundingClientRect().height>=44));
        assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
        assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
        if(width===320){await p.evaluate(()=>document.documentElement.style.fontSize="200%");assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));await p.evaluate(()=>document.documentElement.style.fontSize="");}
        if(width===390&&path==="/metas/resumen"){await row.scrollIntoViewIfNeeded();await p.screenshot({path:"qa-screenshots/racha-observed-390.png"});}
      }
      assert.deepEqual(errors,[]);console.log("PASS racha observada en Metas y Patrones",daily,width,variant);
    }finally{await cx.close();}
  }

  // The daily hero and Panorama signal must agree on a provisional budget.
  for(const [daily,width,malformed] of [["actual",320,"date"],["v3",390,"amount"],["actual",430,"limit"]]){
    const fixture=seedToModel(initialData(today));
    fixture.months=[{id:1,year:2026,month:12,kind:"plan",label:"Dic 2026",sortOrder:1}];
    fixture.settings.monthChoice="Dic 2026";fixture.debts=[];
    fixture.budgetLines=[{id:1,group:"variable",name:"Comida QA",monthlyAmount:malformed==="limit"?"100":100,sortOrder:1}];
    fixture.txns=[{id:1,monthId:1,week:2,section:"variable",name:"Comida QA",amount:10.01,date:"2026-12-08",sortOrder:1}];
    if(malformed==="date")fixture.txns.push({id:2,monthId:1,week:2,section:"variable",name:"Comida QA",amount:5,date:"2026-12-00",sortOrder:2});
    if(malformed==="amount")fixture.txns.push({id:2,monthId:1,week:2,section:"variable",name:"Comida QA",amount:0.005,date:"2026-12-09",sortOrder:2});
    const cx=await b.newContext({viewport:{width,height:844},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{fixture,key,daily});
    const errors=[];p.on("pageerror",e=>errors.push(e.message));
    try{
      await p.goto(root+"#/hoy");
      await p.getByRole("region",{name:"Presupuesto que te queda este mes"}).getByText(/Presupuesto por confirmar:/).waitFor();
      // The hero intentionally suppresses the duplicate signal. Hide only
      // the synthetic device's card to exercise the linked signal itself.
      await p.evaluate(()=>localStorage.setItem("panel-financiero-hoy-widgets-v1",JSON.stringify({hidden:["mes"],version:2})));
      await p.reload();
      const row=p.getByRole("region",{name:"Necesita atención"}).locator(".s-senal").filter({hasText:"Ritmo del presupuesto"});await row.waitFor();
      assert.match(await row.getAttribute("class"),/is-caution/);
      assert.match(await row.innerText(),/Revisa límites, fechas, importes e identidades/);
      const before=await p.evaluate(k=>localStorage.getItem(k),key);
      assert.ok(await row.getByRole("link",{name:/Ritmo del presupuesto/}).evaluate(n=>n.getBoundingClientRect().height>=44));
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      if(width===390){await row.scrollIntoViewIfNeeded();await p.screenshot({path:"qa-screenshots/budget-signal-evidence-390.png"});}
      await p.goto(root+"#/panorama");
      const kpi=p.locator(".ops-cell").filter({has:p.getByText("Vs plan",{exact:true})});await kpi.waitFor();
      assert.equal(await kpi.locator(".ops-value").innerText(),"—");
      assert.match(await kpi.innerText(),/Presupuesto por confirmar/);
      assert.match(await kpi.getAttribute("class"),/ops-caution/);
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      assert.deepEqual(errors,[]);console.log("PASS ritmo de presupuesto provisional, Hoy y Panorama",daily,width,malformed);
    }finally{await cx.close();}
  }
}finally{await b.close();}
