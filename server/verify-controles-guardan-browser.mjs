/**
 * Lo que se elige en una casilla, un selector o una fecha es lo que se guarda.
 * La cola de guardado corre la acción después del gesto; si el valor se lee
 * ahí, React ya devolvió el control al anterior y el cambio se pierde.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const day = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
raw.transactions.push({ monthLabel: month.label, week: 3, section: "fijo", name: "Luz QA", date: day, amount: 60, sortOrder: 1 });
raw.debts.push({ name: "Deuda QA", currentBalance: 1500, originalBalance: 2000, apr: 0.16, minPayment: 80, dueDay: 16, sortOrder: 1 });
const model = seedToModel(raw);
model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 900, sortOrder: 1 });
const monthId = model.months[0].id;

await mkdir("qa-screenshots", { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  await page.clock.install({ time: new Date(`${day}T12:00:00`) });
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily: "actual", full: "actual" }));
  }, { key, model });
  const saved = () => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
  /** Espera a que lo guardado sea lo elegido (a mano: el CSP bloquea waitForFunction). */
  const queda = async (leer, valor, label) => {
    for (let i = 0; i < 60 && leer(await saved()) !== valor; i += 1) await page.waitForTimeout(50);
    assert.equal(leer(await saved()), valor, label);
  };
  const luz = (m) => m.txns.find((row) => row.name === "Luz QA");

  for (const [ruta, selector] of [
    ["/plan/mes", '.s-mes .s-mrow[data-section="fijo"] .s-mrow-paid input'],
    [`/mes/${monthId}/semana/3`, '.semana-tower .check:has-text("Pagado") input'],
    [`/mes/${monthId}/dia/${day}`, '.dia-tower .check:has-text("Pagado") input'],
  ]) {
    await page.goto(base + ruta);
    // A hash change can keep the previous lazy page alive until the new
    // chunk commits. Both Semana and Día have a Pagado checkbox; waiting on
    // an unscoped selector can click Semana while the URL already says Día.
    const casilla = page.locator(selector).first();
    await casilla.waitFor({ state: "visible" });
    for (const pagado of [1, null]) {
      await casilla.click();
      await queda((m) => luz(m).paid, pagado, `${ruta}: «Pagado» queda ${pagado ? "marcado" : "sin marcar"}`);
      await page.waitForTimeout(80);
      assert.equal(await casilla.isChecked(), pagado === 1, `${ruta}: la casilla enseña lo guardado`);
    }
  }
  console.log("ok  «Pagado» se marca y se quita en Mes, Semana y Día");

  await page.goto(`${base}/cuentas`);
  await page.getByLabel("Tipo de Banco QA").selectOption("efectivo");
  await queda((m) => m.accounts[0].kind, "efectivo", "tipo de cuenta");
  await page.goto(`${base}/deudas`);
  await page.locator("button.credit-toggle").first().click();
  const limite = page.getByLabel("Fecha límite de oferta de Deuda QA");
  const plazo = (m) => m.debts.find((d) => d.name === "Deuda QA").settlementDeadline;
  const plazoAnterior = plazo(await saved());
  await limite.fill(day);
  assert.equal(await limite.getAttribute("data-inline-draft"), "dirty", "la fecha queda en borrador");
  assert.equal(plazo(await saved()), plazoAnterior, "escribir no cambia la fecha guardada");
  await limite.blur();
  await queda((m) => m.debts.find((d) => d.name === "Deuda QA").settlementDeadline, day, "fecha límite de la oferta");
  await page.goto(`${base}/simulador`);
  const estrategia = page.getByLabel("Estrategia", { exact: true }).first();
  await estrategia.waitFor();
  const antes = (await saved()).settings.strategy;
  const otra = await estrategia.evaluate((el, a) => [...el.options].map((o) => o.value).find((v) => v !== a), antes);
  await estrategia.selectOption(otra);
  assert.equal((await saved()).settings.strategy, antes, "seleccionar en Simulador solo cambia el escenario");
  await page.getByRole("button", { name: "Aplicar cambios al plan" }).click();
  await queda((m) => m.settings.strategy, otra, "estrategia de deudas");
  console.log("ok  tipo de cuenta, fecha límite y estrategia guardan lo elegido");
  await context.close();

  // La emoción después de guardar (L2-16): se marca y se quita con un toque en
  // Editar movimiento, solo en gastos variables.
  for (const daily of ["actual", "v3"]) for (const width of [320, 390]) {
    const label = `emoción ${daily} ${width}`;
    const conGasto = structuredClone(model);
    const base0 = conGasto.txns.find((row) => row.name === "Luz QA");
    conGasto.txns.push({ ...base0, id: 9001, section: "variable", name: null, notes: "Cena QA", amount: 25, mood: null, paid: null });
    const cx = await browser.newContext({ viewport: { width, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: "reduce" });
    const p = await cx.newPage();
    const errores = [];
    p.on("pageerror", (error) => errores.push(String(error)));
    await p.clock.setFixedTime(new Date(`${day}T12:00:00`));
    await p.addInitScript(({ key, model, daily }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-version", daily);
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { key, model: conGasto, daily });
    const animo = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.find((row) => row.id === 9001).mood, key);
    await p.goto(`${base}/hoy`);
    const fila = p.locator("#mov-9001");
    await fila.locator(".s-txn-row").click();
    const grupo = fila.getByRole("group", { name: /¿Cómo te sentías\?/ });
    const aburrido = grupo.getByRole("button", { name: "Aburrido", exact: true });
    assert.ok(await grupo.getByRole("button").evaluateAll((all) => all.length === 5 && all.every((n) => n.getBoundingClientRect().height >= 44)), `${label}: 5 emociones táctiles`);
    await aburrido.click();
    await fila.locator(".s-txn-row small").getByText(/Aburrido/).waitFor();
    assert.equal(await animo(), "aburrido", `${label}: se guarda al tocar`);
    assert.equal(await aburrido.getAttribute("aria-pressed"), "true");
    await grupo.getByRole("button", { name: "Estresado", exact: true }).click();
    await fila.locator(".s-txn-row small").getByText(/Estresado/).waitFor();
    assert.equal(await animo(), "estresado", `${label}: se cambia`);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${label}: no se sale`);
    await fila.screenshot({ path: `qa-screenshots/71-emocion-editar-${daily}-${width}.png` });
    await p.goto(`${base}/hoy/patrones`);
    // Con pocos días Patrones solo cuenta el día: antes de marcarla eran 0.
    await p.getByRole("img", { name: /^1 de \d+ días registrados$/ }).waitFor();
    await p.goto(`${base}/hoy#mov-9001`);
    await grupo.getByRole("button", { name: "Estresado", exact: true }).click();
    await fila.locator(".s-txn-row small").getByText(/Estresado/).waitFor({ state: "detached" });
    assert.equal(await animo(), null, `${label}: otro toque la quita`);
    // Un gasto fijo no la pregunta.
    const luzId = base0.id;
    await p.locator(`#mov-${luzId} .s-txn-row`).click();
    await p.locator(`#mov-${luzId} .s-txn-form`).waitFor();
    assert.equal(await p.locator(`#mov-${luzId} .s-mood`).count(), 0, `${label}: un gasto fijo no la pregunta`);
    assert.deepEqual(errores, []);
    await cx.close();
    console.log(`ok  ${label}`);
  }

  // Real Patrones/Retos end-to-end: bad legacy spending does not create
  // a false pattern or a suggested challenge from unverified evidence.
  const fixed=new Date("2026-12-18T12:00:00-05:00");
  const patternBase=seedToModel(initialData(fixed));
  const patternMonth=patternBase.months.find(m=>m.kind==="plan"&&m.year===2026&&m.month===12);
  patternBase.journal=Array.from({length:14},(_,i)=>({id:i+1,date:`2026-12-${String(i+5).padStart(2,"0")}`,mood:i===9?"impulsivo":"planeado",note:null}));
  const tx=(id,amount,date,time="22:15:30")=>({id,monthId:patternMonth.id,week:2,section:"variable",name:"Delivery QA",amount,date,time,sortOrder:id,mood:id===1?"aburrido":null});
  patternBase.txns=[tx(1,90,"2026-12-14"),tx(2,30,"2026-12-01")];
  for(const [daily,width,damaged] of [["v3",320,true],["actual",390,true],["v3",430,true],["actual",430,false]]){
    const fixture=structuredClone(patternBase);
    if(damaged)fixture.txns.push(tx(3,100,"2026-12-00"),tx(4,0.005,"2026-12-14"));
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith("http://127.0.0.1:4173/")?r.continue():r.abort());
    try{
      const p=await cx.newPage();await p.clock.setFixedTime(fixed);p.setDefaultTimeout(8000);
      const errors=[];p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(({fixture,key,daily})=>{if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(fixture));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"patrimonial"}));},{fixture,key,daily});
      await p.goto(base+"/hoy/patrones");
      const cats=p.getByRole("region",{name:"En qué se va los días impulsivos"});await cats.waitFor();
      const before=await p.evaluate(k=>localStorage.getItem(k),key);
      assert.match(await cats.innerText(),/Delivery QA/);
      assert.match(await cats.innerText(),/\$90(?:\s|$)/);
      if(damaged){
        const warning=p.getByRole("region",{name:"Gastos por confirmar"});await warning.waitFor();
        assert.match(await warning.innerText(),/2 gastos por confirmar/);
        assert.equal(await cats.getByText(/Un día impulsivo gastas en promedio/).count(),0);
        assert.ok(await warning.getByRole("link",{name:"Revisar movimientos →"}).evaluate(n=>n.getBoundingClientRect().height>=44));
        if(width===390){await warning.scrollIntoViewIfNeeded();await p.screenshot({path:"qa-screenshots/patrones-evidence-390.png"});}
      }else{
        assert.equal(await p.getByRole("region",{name:"Gastos por confirmar"}).count(),0);
        assert.ok(await cats.getByText(/Un día impulsivo gastas en promedio/).isVisible());
      }
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      if(width===320){await p.evaluate(()=>document.documentElement.style.fontSize="200%");assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));await p.evaluate(()=>document.documentElement.style.fontSize="");}
      await p.goto(base+"/hoy/retos");await p.getByRole("heading",{name:"Tus retos"}).waitFor();
      const suggestion=p.getByRole("heading",{name:"Reto sugerido",exact:true});
      if(damaged)assert.equal(await suggestion.count(),0);
      else{await suggestion.waitFor();assert.match(await p.locator(".s-reto-sugerido").innerText(),/\$90.*\$10/s);}
      assert.equal(await p.evaluate(k=>localStorage.getItem(k),key),before);
      assert.deepEqual(errors,[]);console.log("PASS Patrones y Retos sin sugerencias de evidencia falsa",daily,width,damaged);
    }finally{await cx.close();}
  }
} finally {
  await browser.close();
}
