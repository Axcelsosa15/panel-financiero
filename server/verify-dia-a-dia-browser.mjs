/**
 * Tres días seguidos usando el panel como se usa de verdad, en un mismo
 * teléfono que nunca se borra: abrir Hoy, mirar «Para gastar», anotar gastos
 * con el +, cerrar el día y volver al día siguiente.
 *
 * Las otras pruebas miran una pantalla con datos recién puestos. Esta mira que
 * los pasos encajen: cada centavo anotado baja «Para gastar» una sola vez y
 * nada se pierde al cerrar la app, al cambiar de día ni sin internet.
 * Hogar inventado; no sale nada a la red.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium as chromiumEngine, webkit as webkitEngine } from "playwright";
// Solo en la rama de revisión de iPhone: PF_BROWSER=webkit corre la misma prueba con el motor de Safari.
const chromium = process.env.PF_BROWSER === "webkit" ? webkitEngine : chromiumEngine;
import { mkdir } from "node:fs/promises";
import { waitForPageState } from "./browserWait.mjs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const KEY = "panel-financiero-model-v1";
const BASE = "http://127.0.0.1:4173/panel-financiero/";

function hogar() {
  const model = seedToModel(initialData(new Date(2026, 11, 16)));
  model.months = [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic 2026", sortOrder: 1 }];
  model.settings.monthChoice = "Dic 2026";
  model.settings.paycheck = { net: 900, hourlyNet: 0, essentials: 120, weekly: 200, floor: 100 };
  model.accounts = [{ id: 1, kind: "banco", name: "Banco Demo", openingBalance: 1400, sortOrder: 1 }];
  model.budgetLines = [{ id: 1, group: "variable", name: "Comida", monthlyAmount: 600, dueDay: null, week: null, sortOrder: 1 }];
  model.categories = [{ id: 1, name: "Comida", group: "variable", sortOrder: 1 }];
  model.txns = [];
  model.plans = [];
  return model;
}

// Lunes a miércoles: el cobro (viernes 18) no cae en medio y no cambia la cuenta.
const DIAS = [
  { fecha: "2026-12-14", gastos: [["12.35", 1235], ["0.10", 10]], animo: "planeado" },
  { fecha: "2026-12-15", gastos: [["7.99", 799]], animo: "planeado", sinRed: true },
  { fecha: "2026-12-16", gastos: [["20.01", 2001], ["0.20", 20]], animo: "planeado", cierreA: "2026-12-17T01:30:00-05:00" },
];
const centavos = (texto) => {
  const limpio = texto.replace(/[\u2060\s,$]/g, "").replace("−", "-");
  assert.match(limpio, /^-?\d+\.\d{2}$/, `importe legible: ${texto}`);
  return Math.round(Number(limpio) * 100);
};

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  await mkdir("qa-screenshots",{recursive:true});
  // When the daily budget-settings disclosure is open, the native option
  // must remain readable; scrollWidth alone does not detect clipped labels.
  for(const daily of ["actual","v3"])for(const width of [320,390,430])for(const glass of daily==="v3"?[false,true]:[false]){
    const cx=await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,serviceWorkers:"block",reducedMotion:"reduce",timezoneId:"America/New_York"});
    await cx.route("**/*",r=>r.request().url().startsWith(BASE)?r.continue():r.abort());
    await cx.addInitScript(({KEY,model,daily,glass})=>{localStorage.setItem(KEY,JSON.stringify(model));localStorage.setItem("panel-financiero-layout-prefs-v1",JSON.stringify({daily,full:"actual"}));if(glass)localStorage.setItem("panel-financiero-vidrio","on");},{KEY,model:hogar(),daily,glass});
    const p=await cx.newPage();await p.clock.setFixedTime(new Date("2026-12-16T12:00:00-05:00"));await p.goto(BASE+"#/hoy");
    if(glass)await p.locator("html[data-vidrio]").waitFor();
    const details=p.locator(".s-control-ajustes");await details.locator("summary").click();
    const control=details.locator("select").first();await control.waitFor();
    const before=await p.evaluate(KEY=>localStorage.getItem(KEY),KEY),measure=()=>control.evaluate(s=>{const c=document.createElement("canvas").getContext("2d"),st=getComputedStyle(s);c.font=st.fontWeight+" "+st.fontSize+" "+st.fontFamily;const labels=Array.from(s.options,o=>o.text), widths=[st.fontFamily,"Arial","DejaVu Sans","system-ui"].flatMap(family=>{c.font=st.fontWeight+" "+st.fontSize+" "+family;return labels.map(label=>c.measureText(label).width);});return {width:s.clientWidth,required:Math.ceil(Math.max(...widths)+40),labels};});
    for(const zoom of width===320?[100,200]:[100]){
      await p.evaluate(z=>document.documentElement.style.fontSize=z+"%",zoom);
      const m=await measure();assert.ok(m.width>=m.required,`${daily} ${width} texto ${zoom}: opciones del sobrante deben caber ${JSON.stringify(m)}`);
      const contrasts=await details.locator("select").evaluateAll(controls=>controls.map(s=>{
        const style=getComputedStyle(s),luminance=color=>color.match(/[\d.]+/g).slice(0,3).map(Number).map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
        const fg=luminance(style.color),bg=luminance(style.backgroundColor);return {fg:style.color,bg:style.backgroundColor,ratio:(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05)};
      }));
      assert.ok(contrasts.every(c=>c.ratio>=4.5),`${daily} ${width} texto ${zoom}: texto de los tres selectores visible ${JSON.stringify(contrasts)}`);
      await control.selectOption("meta");assert.equal(await control.inputValue(),"meta");await control.selectOption("repartir");assert.equal(await control.inputValue(),"repartir");
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));
      await details.screenshot({path:`qa-screenshots/ritmo-ajustes-${daily}-${width}-${zoom}${glass?"-vidrio":""}.png`});
    }
    assert.equal(await p.evaluate(KEY=>localStorage.getItem(KEY),KEY),before);
    await cx.close();console.log("PASS readable daily-budget settings",daily,width,glass);
  }

  await Promise.all(["actual", "v3"].map(async (daily) => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", timezoneId: "America/New_York" });
    // Sin context.route: interceptar la red se salta el service worker y sin internet la app no abriría.
    const afuera = [];
    context.on("request", (request) => { if (/^https?:/.test(request.url()) && !request.url().startsWith("http://127.0.0.1:4173/")) afuera.push(request.url()); });
    await context.addInitScript(({ KEY, model, daily }) => {
      if (localStorage.getItem(KEY)) return;
      localStorage.setItem(KEY, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ full: "actual", daily }));
    }, { KEY, model: hogar(), daily });

    const errores = [];
    let ultimoSaldo = null;
    let anotados = 0;
    let suma = 0;

    /** Cada apertura es una pestaña nueva, como abrir la app otra vez. */
    const abrir = async (hora) => {
      const page = await context.newPage();
      page.setDefaultTimeout(12000);
      page.on("pageerror", (error) => errores.push(String(error)));
      await page.clock.setFixedTime(new Date(hora));
      await page.goto(`${BASE}#/hoy`);
      await page.locator(".disp").waitFor();
      return page;
    };
    const modelo = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), KEY);
    const hastaCobro = async (page) => centavos((await page.locator("[data-disp]").allInnerTexts())[1]);

    for (const dia of DIAS) {
      const paso = `${daily} ${dia.fecha}`;
      let page = await abrir(`${dia.fecha}T18:00:00-05:00`);
      if (ultimoSaldo !== null) assert.equal(await hastaCobro(page), ultimoSaldo, `${paso}: «Para gastar» amanece como quedó anoche`);

      if (dia.sinRed) {
        await waitForPageState(page, () => navigator.serviceWorker.ready.then(() => Boolean(navigator.serviceWorker.controller)));
        await context.setOffline(true);
        await page.reload();
        await page.locator(".disp").waitFor();
      }

      for (const [monto, valor] of dia.gastos) {
        const antes = await hastaCobro(page);
        await page.locator(".s-bottom-add").click();
        const hoja = page.getByRole("dialog", { name: "Gasto rápido" });
        await hoja.waitFor();
        for (const tecla of monto) await hoja.locator(".s-keypad").getByRole("button", { name: tecla === "." ? "Punto decimal" : tecla, exact: true }).click();
        await hoja.getByRole("group", { name: "Categoría" }).getByRole("button", { name: "Comida", exact: true }).click();
        await hoja.getByRole("combobox", { name: "Cuenta", exact: true }).selectOption("1");
        await hoja.getByRole("button", { name: /^Guardar gasto/ }).click();
        anotados += 1;
        suma += valor;
        await waitForPageState(page, ({ KEY, n }) => JSON.parse(localStorage.getItem(KEY)).txns.length === n, { KEY, n: anotados }, 8000);
        const ultimo = (await modelo(page)).txns.at(-1);
        assert.deepEqual([Math.round(ultimo.amount * 100), ultimo.date, ultimo.accountId], [valor, dia.fecha, 1], `${paso}: se guardó $${monto} hoy y en su cuenta`);
        await page.reload();
        await page.locator(".disp").waitFor();
        assert.equal(await hastaCobro(page), antes - valor, `${paso}: $${monto} baja «Para gastar» una sola vez`);
      }
      ultimoSaldo = await hastaCobro(page);

      if (dia.cierreA) { await page.close(); page = await abrir(dia.cierreA); }
      await page.goto(`${BASE}#/hoy/cierre`);
      const form = page.locator(".s-cierre");
      await form.waitFor();
      assert.equal(await form.getByLabel("Día del cierre").inputValue(), dia.fecha, `${paso}: el Cierre propone la noche que toca`);
      await form.getByRole("group", { name: "Cómo fueron tus gastos" }).getByRole("button").first().click();
      await form.getByRole("button", { name: "Guardar cierre", exact: true }).click();
      await form.getByRole("button", { name: "Quitar cierre", exact: true }).waitFor();
      await page.reload();
      await form.getByRole("button", { name: "Quitar cierre", exact: true }).waitFor();
      const guardado = await modelo(page);
      assert.equal(guardado.txns.length, anotados, `${paso}: cerrar el día no toca los movimientos`);
      if (dia.sinRed) await context.setOffline(false);
      await page.close();
    }

    const page = await abrir("2026-12-17T08:00:00-05:00");
    const final = await modelo(page);
    assert.equal(final.txns.length, 5, `${daily}: los 5 gastos siguen ahí`);
    assert.equal(new Set(final.txns.map((txn) => txn.id)).size, 5, `${daily}: ninguno repetido`);
    assert.equal(final.txns.reduce((total, txn) => total + Math.round(txn.amount * 100), 0), suma, `${daily}: suman lo mismo al centavo`);
    assert.equal(await hastaCobro(page), ultimoSaldo, `${daily}: la mañana siguiente cuadra con la noche anterior`);
    await page.goto(`${BASE}#/hoy/cierre`);
    const dias = await page.locator(".s-cierre").getByLabel("Día del cierre").locator("option").allInnerTexts();
    assert.equal(dias.filter((texto) => texto.endsWith("· cerrado")).length, 3, `${daily}: los 3 días quedaron cerrados`);
    // Un recorrido diario no termina al capturar. Desde Herramientas,
    // encuentra la cuenta, sigue la cifra exacta, encuentra el mismo ID por
    // monto, vuelve a la lectura anterior y abre Simulador sin editar nada.
    const ultimo = final.txns.at(-1);
    await page.goto(`${BASE}#/herramientas/todas`);
    const herramientas = page.locator(".s-herr");
    await herramientas.waitFor();
    const buscar = herramientas.getByRole("searchbox", { name: "Buscar herramienta" });
    await buscar.fill("saldo bancos");
    await herramientas.getByRole("link", { name: /Cuentas/ }).click();
    await page.waitForURL(url => url.hash === "#/patrimonio");
    const saldo = page.locator("#cuenta-1 .cifra-traza");
    await saldo.waitFor();
    assert.equal(centavos(await saldo.innerText()), 140000 - suma, `${daily}: saldo de cuenta al centavo`);
    await saldo.click();
    const traza = page.getByRole("dialog");
    await traza.waitFor();
    assert.ok((await traza.innerText()).includes((1400 - suma / 100).toLocaleString("en-US", {minimumFractionDigits:2,maximumFractionDigits:2})), `${daily}: la misma cifra en traza`);
    await page.keyboard.press("Escape");
    await traza.waitFor({state:"detached"});
    await page.keyboard.press("Control+k");
    const global = page.getByRole("dialog", { name: "Buscar en el panel" });
    await global.getByLabel("Buscar una pantalla").fill(ultimo.amount.toFixed(2));
    const resultado = global.getByRole("link", { name: /0\.20/ });
    await resultado.click();
    await global.waitFor({state:"detached"});
    await page.waitForURL(url=>url.hash.endsWith(`#mov-${ultimo.id}`));
    await page.goBack();
    await page.waitForURL(url=>url.hash==="#/patrimonio");
    await saldo.waitFor();
    assert.equal(centavos(await saldo.innerText()), 140000-suma);
    await page.goto(`${BASE}#/herramientas/todas`);
    await buscar.fill("avalancha");
    await herramientas.getByRole("link", { name: /Simulador/ }).click();
    await page.waitForURL(url=>url.hash==="#/plan/simulador");
    await page.locator(".sim-esc").waitFor();
    assert.deepEqual((await modelo(page)).txns, final.txns, `${daily}: buscar, volver, trazar y simular no escriben movimientos`);
    assert.deepEqual((await modelo(page)).accounts, final.accounts, `${daily}: mismas cuentas y saldo inicial`);
    console.log(`PASS ${daily}: herramientas → cuenta exacta → mismo movimiento → atrás → simulador, sin escrituras`);
    assert.deepEqual(errores, [], `${daily}: sin errores de JavaScript`);
    assert.deepEqual(afuera, [], `${daily}: nada sale a otro sitio`);
    await context.close();
    console.log(`PASS ${daily}: 3 días, 5 gastos (${(suma / 100).toFixed(2)}), un día sin internet y un cierre a la 1:30 AM`);
  }));
} finally {
  await browser.close();
}
