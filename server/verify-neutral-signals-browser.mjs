/** Information is neither a warning nor proof of financial success. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { mkdir } from "node:fs/promises";
const root="http://127.0.0.1:4173/panel-financiero/",key="panel-financiero-model-v1";
const today=new Date("2026-12-24T12:00:00-05:00"),m=seedToModel(initialData(today));
m.accounts=[{id:1,name:"Cuenta QA",kind:"banco",openingBalance:0,sortOrder:1}];
const b=await chromium.launch({headless:true,executablePath:process.env.CHROME_BIN||undefined});
try {
  for(const [daily,width,height] of [["actual",320,568],["v3",390,844],["actual",1280,900]]){
    const cx=await b.newContext({viewport:{width,height},serviceWorkers:"block",timezoneId:"America/New_York",reducedMotion:"reduce"});
    await cx.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(today);
    await p.addInitScript(({m,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(m));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{m,key,daily});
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
    // Cierra la página, dice la urgencia en palabras y ocultar el aviso no pesa más que la alerta.
    assert.equal(await p.locator(".s-hoy-resumen > *:not(.s-widgets)").last().getAttribute("aria-label"),"Necesita atención");
    for(const fila of await needs.locator(".s-alerta").all()){
      assert.match(await fila.locator(".s-urgencia").innerText(),/^(Urgente|Por revisar)$/);
      const m=await fila.evaluate(el=>{const s=el.querySelector("select").getBoundingClientRect(),a=el.querySelector(".s-alerta-pie a").getBoundingClientRect();return {fila:el.clientWidth,select:s.width,altos:[s.height,a.height],cifra:el.querySelector(".s-senal-value")?.textContent};});
      assert.ok(m.select<=Math.max(200,m.fila*.7)&&m.altos.every(h=>h>=44)&&m.cifra!=="—",JSON.stringify(m));
    }
    assert.match(await needs.locator(".s-alerta-pie a").first().getAttribute("aria-label"),/^Ver .+: .+/);
    const more=p.locator("details[aria-label='De otras pestañas']");
    await more.waitFor();
    assert.match(await more.locator("summary").innerText(),/informativa/);
    await more.locator("summary").click();
    await more.getByText("Etapa actual",{exact:true}).waitFor();
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
    assert.deepEqual(errors,[]);
    await cx.close();console.log("PASS neutral signals",daily,width);
  }
}finally{await b.close();}
