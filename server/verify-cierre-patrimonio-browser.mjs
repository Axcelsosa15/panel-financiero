/**
 * Patrimonio › Cuentas: abrir la app en enero cierra diciembre, el cierre se
 * puede corregir y todo cabe en un iPhone, en los dos diseños.
 */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

mkdirSync("qa-screenshots", { recursive: true });
const diciembre = new Date("2026-12-26T12:00:00");
const raw = initialData(diciembre);
raw.settings.householdName = "QA cierre";
const model = seedToModel(raw);
model.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 12500, sortOrder: 1 }];
model.savings = [{ id: 1, name: "Fondo", balance: 3000, apr: null, sortOrder: 1 }];
const key = "panel-financiero-model-v1";
const origin = process.env.CLOSING_PREVIEW_ORIGIN || "http://127.0.0.1:4173";
const base = origin + "/panel-financiero/#";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const daily of ["actual", "v3"]) {
    const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, serviceWorkers: "block" });
    await cx.route("**/*", (r) => (r.request().url().startsWith(origin + "/") ? r.continue() : r.abort()));
    const p = await cx.newPage();
    p.setDefaultTimeout(10000);
    await p.clock.setFixedTime(diciembre);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(({ model, key, daily }) => {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { model, key, daily });
    const tarjeta = p.getByRole("region", { name: "Patrimonio al cierre de cada mes" });
    await p.goto(`${base}/patrimonio`);
    await tarjeta.getByText(/El cierre de diciembre se guarda solo cuando abras la app en enero/).waitFor();
    assert.equal(await tarjeta.locator("li").count(), 0, "sin cierres inventados");

    // Solo abrir, sin cambiar nada.
    await p.clock.setFixedTime(new Date("2027-01-03T09:00:00"));
    await p.reload();
    await tarjeta.getByText("diciembre 2026").waitFor();
    assert.match(await tarjeta.innerText(), /\$15,500/);
    const corregir = tarjeta.getByRole("button", { name: "Corregir diciembre 2026" });
    assert.ok((await corregir.boundingBox()).height >= 44, "se toca con el dedo (44px)");
    await corregir.click();
    await tarjeta.getByText(/El efectivo \(\$12,500\) sale de tus movimientos/).waitFor();
    const guardar = tarjeta.getByRole("button", { name: "Guardar cierre" });
    assert.equal(await guardar.isDisabled(), true, "sin cambios no hay nada que guardar");
    const beforeInvalid=await p.evaluate(k=>localStorage.getItem(k),key);
    await tarjeta.getByLabel("Ahorro").fill("3,000.00");
    for(const raw of ["-2,000.50","1e3","abc12","1.234"]){
      const deuda=tarjeta.getByLabel("Deudas");await deuda.fill(raw);
      assert.equal(await deuda.inputValue(),raw,"no transformar importe histórico inválido");
      await guardar.click();await tarjeta.getByRole("alert").waitFor();
      assert.equal(await deuda.getAttribute("aria-invalid"),"true");assert.equal(await deuda.evaluate(n=>document.activeElement===n),true);
      assert.equal(await deuda.inputValue(),raw);assert.equal(await tarjeta.getByLabel("Ahorro").inputValue(),"3,000.00");
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),beforeInvalid,"no guardar una corrección parcial");
    }
    await tarjeta.getByLabel("Deudas").fill("2,000.50");await tarjeta.getByRole("alert").waitFor({state:"detached"});
    for (const width of [320, 390]) {
      await p.setViewportSize({ width, height: 844 });
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `sin desborde a ${width}px`);
      const fuera = await tarjeta.evaluate((el) => { const caja = el.getBoundingClientRect(); return [...el.querySelectorAll("*")].filter((n) => n.getBoundingClientRect().right > caja.right + 1).length; });
      assert.equal(fuera, 0, `nada se sale de la tarjeta a ${width}px`);
    }
    await p.setViewportSize({ width: 390, height: 2400 });
    await tarjeta.screenshot({ path: `qa-screenshots/cierre-patrimonio-${daily}.png` });
    await guardar.click();
    await tarjeta.getByText("Corregido por ti").waitFor();
    assert.match(await tarjeta.innerText(), /\$13,499\.50/);
    await p.reload();
    await tarjeta.getByText("$13,499.50").waitFor();
    // A later synchronized legacy cash row lacks a date. Its recorded cent
    // still changes the reconstructed balance, but the historical correction
    // can no longer be presented as certain.
    await p.evaluate(k=>{
      const m=JSON.parse(localStorage.getItem(k));
      const month=m.months.find(r=>r.year===2026&&r.month===12);
      m.txns.push({id:9999,monthId:month.id,week:4,section:"variable",name:"Cargo QA sin fecha",amount:.01,date:null,accountId:1,sortOrder:99});
      localStorage.setItem(k,JSON.stringify(m));
    },key);
    await p.reload();
    await tarjeta.getByText("$13,499.49").waitFor();
    await tarjeta.getByText("Provisional: revisa los saldos · Corregido por ti",{exact:true}).waitFor();
    const snapshot=await p.evaluate(k=>localStorage.getItem(k),key);
    for(const width of [320,390,430]){
      await p.setViewportSize({width,height:844});
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),`no overflow provisional close ${daily} ${width}`);
      assert.equal(await tarjeta.evaluate(el=>{const r=el.getBoundingClientRect();return [...el.querySelectorAll("*")].filter(n=>n.getBoundingClientRect().right>r.right+1).length;}),0);
      console.log("PASS corrected historical cash remains provisional",daily,width);
    }
    assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),snapshot);
    assert.deepEqual(errors, []);
    await cx.close();
  }
  // El plan de un hogar real que terminaba en diciembre se extiende al mes
  // actual al abrir (no al leer ni copiando las reglas de dinero).
  const finPlan=structuredClone(model);
  finPlan.months=finPlan.months.filter(m=>m.year===2026&&m.month===12);
  finPlan.budgetLines=[{id:1,group:"fijo",name:"Renta",monthlyAmount:300.01,dueDay:3,sortOrder:1,week:null}];
  finPlan.settings.monthChoice="AUTO";
  for(const width of [320,390,430]){
    const cx=await browser.newContext({viewport:{width,height:844},hasTouch:true,isMobile:true,reducedMotion:"reduce",serviceWorkers:"block"});
    await cx.route("**/*",r=>r.request().url().startsWith(origin + "/")?r.continue():r.abort());
    const p=await cx.newPage(), errors=[];p.on("pageerror",e=>errors.push(e.message));
    await p.clock.setFixedTime(new Date("2027-01-01T09:00:00"));
    await p.addInitScript(({finPlan,key})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(finPlan));},{finPlan,key});
    await p.goto(base+"/hoy");
    await waitForPageState(p,k=>JSON.parse(localStorage.getItem(k)).months.filter(m=>m.year===2027&&m.month===1).length===1,key);
    const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.deepEqual(after.budgetLines,finPlan.budgetLines);
    assert.deepEqual(after.txns,finPlan.txns);
    assert.equal(after.settings.automaticPlanMonth,"2027-01");
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
    await p.reload();await p.locator(".s-main").first().waitFor();
    assert.equal(await p.evaluate(k=>JSON.parse(localStorage.getItem(k)).months.filter(m=>m.year===2027&&m.month===1).length,key),1);
    assert.deepEqual(errors,[]);
    await cx.close();
    console.log("PASS mes automático",width);
  }
  // Si la nube aún no confirmó quién es el dueño del hogar, no se autoanota.
  {
    const cx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});
    await cx.route("**/*",r=>r.request().url().startsWith(origin + "/")?r.continue():r.abort());
    const p=await cx.newPage();await p.clock.setFixedTime(new Date("2027-01-01T09:00:00"));
    await p.addInitScript(({finPlan,key})=>{
      if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(finPlan));
      localStorage.setItem(key+".supabase",JSON.stringify({url:"https://fake-proyecto.supabase.co",key:"clave-prueba-no-real-0123456789"}));
    },{finPlan,key});
    await p.goto(base+"/hoy");
    await p.getByRole("form",{name:"Entrar"}).waitFor();
    const after=await p.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    assert.equal(after.months.filter(m=>m.year===2027&&m.month===1).length,0,"no hay escritura automática antes de autenticar");
    await cx.close();
  }
  console.log("PASS cierre del patrimonio: cierra al abrir, se corrige y cabe en iPhone");
} finally {
  await browser.close();
}
