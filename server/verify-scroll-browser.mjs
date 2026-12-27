/**
 * Desplazamiento de un mes cargado, contra la build de Pages. Solo en CI.
 *
 * Por qué existe: con 360 movimientos el libro es un documento de ~60.000px en
 * escritorio y ~173.000px en un móvil de 390px. `content-visibility: auto` en
 * `.txn` deja que el navegador se salte estilo, layout y pintado de las filas
 * fuera de pantalla, y eso baja los objetos de layout de ~27.000 a ~2.000.
 *
 * El riesgo de ese arreglo es la altura estimada (`contain-intrinsic-size`): si
 * no coincide con la real, la barra de desplazamiento miente y pega saltos
 * mientras bajas, que es peor que el problema original. La estimación está
 * ajustada por medición, así que un cambio en el alto de la fila la deja atrás
 * en silencio. Este archivo es el que grita cuando eso pasa.
 *
 * Lo que fija:
 *  - `content-visibility` está activo de verdad en las filas.
 *  - El alto del documento con filas saltadas queda a <1,5% del alto real.
 *  - Bajar hasta el final y volver deja el documento del mismo alto: la barra
 *    no se mueve bajo el dedo.
 *  - Una fila muy abajo sigue siendo legible y editable (saltar el pintado no
 *    puede sacar la fila del DOM ni del foco).
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const ROWS = 360;

const model = seedToModel(initialData());
const month = model.months.find((entry) => entry.kind === "plan") || model.months[0];
let nextId = 1 + model.txns.reduce((top, txn) => Math.max(top, txn.id), 0);
for (let i = 0; i < ROWS; i += 1) {
  model.txns.push({
    id: nextId++,
    monthId: month.id,
    week: (i % 4) + 1,
    section: i % 3 === 0 ? "fijo" : "variable",
    name: `Carga ${i}`,
    date: `${month.year}-${String(month.month).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
    amount: 10 + (i % 90),
    notes: null,
    paid: null,
    method: null,
    sortOrder: i,
    accountId: null,
    transferGroupId: null,
    transferLeg: null,
  });
}

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

/** Alto del documento con TODAS las filas pintadas, que es la verdad a comparar. */
const realHeight = (page) => page.evaluate(() => {
  const rows = [...document.querySelectorAll(".txn")];
  for (const row of rows) row.style.contentVisibility = "visible";
  void document.documentElement.offsetHeight;
  const height = document.documentElement.scrollHeight;
  for (const row of rows) row.style.contentVisibility = "";
  void document.documentElement.offsetHeight;
  return height;
});

async function check(viewport, label) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  if(process.env.QA_FULL_LAYOUT==="patrimonial")await page.addInitScript(()=>localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"patrimonial"}'));
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  await page.addInitScript(({ storageKey, payload }) => {
    localStorage.setItem(storageKey, JSON.stringify(payload));
  }, { storageKey: key, payload: model });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");

  try {
    await page.goto(`${base}#/mes`);
    await page.waitForSelector(".txn");
    await page.waitForTimeout(1200);

    const rows = await page.locator(".txn").count();
    assert.equal(rows, ROWS, `${label}: esperaba ${ROWS} filas, hay ${rows}`);

    // 1) El ahorro solo existe si content-visibility está realmente puesto.
    const applied = await page.evaluate(() => {
      const style = getComputedStyle(document.querySelector(".txn"));
      return { visibility: style.contentVisibility, intrinsic: style.containIntrinsicSize };
    });
    assert.equal(applied.visibility, "auto", `${label}: content-visibility no está activo`);
    assert.match(applied.intrinsic, /^auto \d+px$/, `${label}: falta contain-intrinsic-size con auto`);

    const metrics = Object.fromEntries(
      (await cdp.send("Performance.getMetrics")).metrics.map((entry) => [entry.name, entry.value]),
    );
    // Sin saltar el pintado son ~27.000. El margen es ancho a propósito: lo que
    // se vigila es el orden de magnitud, no un número exacto.
    assert.ok(
      metrics.LayoutObjects < 8000,
      `${label}: ${metrics.LayoutObjects} objetos de layout; el pintado no se está saltando`,
    );

    // 2) La barra de desplazamiento no puede mentir.
    const skipped = await page.evaluate(() => document.documentElement.scrollHeight);
    const real = await realHeight(page);
    const error = Math.abs(skipped - real) / real;
    assert.ok(
      error < 0.015,
      `${label}: el documento mide ${skipped}px con filas saltadas y ${real}px de verdad `
      + `(${(error * 100).toFixed(1)}% de error). Ajusta contain-intrinsic-size: vale el alto real de la fila menos ~22px.`,
    );

    // 3) Ir al final y volver no debe cambiar el alto bajo el dedo.
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }));
    await page.waitForTimeout(500);
    const atBottom = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(500);
    const backUp = await page.evaluate(() => document.documentElement.scrollHeight);
    const drift = Math.abs(atBottom - backUp) / backUp;
    assert.ok(drift < 0.02, `${label}: el alto cambió ${atBottom}px → ${backUp}px al recorrer la página`);

    // 4) Saltar el pintado no saca la fila del DOM ni del foco.
    const far = await page.evaluate(() => {
      const row = document.querySelectorAll(".txn")[300];
      if (!row) return null;
      row.scrollIntoView({ block: "center", behavior: "instant" });
      const field = row.querySelector("input");
      field?.focus();
      return {
        valor: field?.value ?? null,
        enfocado: document.activeElement === field,
        alto: Math.round(row.getBoundingClientRect().height),
      };
    });
    assert.ok(far, `${label}: no encontré la fila 300`);
    assert.ok(far.valor, `${label}: la fila 300 no tiene valor legible`);
    assert.ok(far.enfocado, `${label}: no se pudo enfocar un campo de la fila 300`);
    assert.ok(far.alto > 20, `${label}: la fila 300 se quedó sin alto (${far.alto}px)`);

    assert.deepEqual(pageErrors, [], `${label}: la página lanzó errores`);
    console.log(`ok  ${label}: ${metrics.LayoutObjects} objetos de layout, error de alto ${(error * 100).toFixed(2)}%`);
  } finally {
    await context.close();
  }
}

/** Returning to a month at y=0 must not synchronously mount its whole ledger.
 * A real deep history target still needs all rows before scroll restoration. */
async function checkReturn(width, simple) {
  const context = await browser.newContext({viewport:{width,height:844},isMobile:true,hasTouch:true,reducedMotion:"reduce",serviceWorkers:"block",timezoneId:"America/New_York"});
  await context.route("**/*",route=>route.request().url().startsWith(base)?route.continue():route.abort());
  const page=await context.newPage(), errors=[];page.on("pageerror",e=>errors.push(String(e)));page.setDefaultTimeout(10000);
  await page.addInitScript(({key,model})=>{
    if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-prefs-v1",'{"daily":"v3","full":"actual"}');
    window.__watchRows=null;window.__firstRows=null;
    new MutationObserver(()=>{if(!window.__watchRows)return;const n=document.querySelectorAll(window.__watchRows).length;if(n){window.__firstRows=n;window.__watchRows=null;}}).observe(document,{subtree:true,childList:true});
  },{key,model});
  const path=simple?`/plan/mes/${month.id}`:`/mes/${month.id}`,selector=simple?".s-mrow":".txn";
  const go=route=>page.evaluate(route=>{location.hash=route;},route);
  const hoy=()=>page.getByRole("heading",{name:"Hoy",exact:true,level:1}).waitFor();
  const all=()=>page.locator(selector).nth(ROWS-1).waitFor({state:"attached"});
  const capture=()=>page.evaluate(selector=>{window.__firstRows=null;window.__watchRows=selector;},selector);
  const first=async()=>{await page.locator(selector).first().waitFor({state:"attached"});return page.evaluate(()=>window.__firstRows);};
  const scroll=()=>page.evaluate(()=>window.scrollY);
  try {
    await page.goto(`${base}#/mas`);await page.getByRole("heading",{name:"Más",exact:true,level:1}).waitFor();await go(path);await all();
    const before=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).txns,key);
    await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));assert.equal(await scroll(),0);
    await go("/hoy");await hoy();await capture();await go(path);
    const top=await first();assert.ok(top>0&&top<=80,`${width} ${simple?"simple":"clásico"}: volver arriba montó ${top} filas de golpe`);await all();
    // Move by actual history entries. A zero position is an explicit target.
    await page.goBack();await hoy();await capture();await page.goForward();
    const forwardTop=await first();assert.ok(forwardTop>0&&forwardTop<=80,`Forward arriba montó ${forwardTop}`);await all();
    await page.evaluate(()=>window.scrollTo({top:6000,behavior:"instant"}));await page.waitForTimeout(100);const y=await scroll();assert.ok(y>5900);
    await page.goBack();await hoy();await capture();await page.goForward();
    assert.equal(await first(),ROWS,"Forward con posición profunda debe montar todas las filas");await all();
    for(let i=0;i<30&&Math.abs((await scroll())-y)>5;i++)await page.waitForTimeout(30);
    assert.ok(Math.abs((await scroll())-y)<=5,`Forward profundo perdió punto ${y} → ${await scroll()}`);
    const saved=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).txns,key);assert.deepEqual(saved,before,"volver no altera ningún movimiento");assert.deepEqual(errors,[]);
    console.log(`PASS retorno mes ${width} ${simple?"simple":"clásico"}: primera tanda ${top}/${forwardTop}, profundo ${ROWS}, restauró ${y}px`);
  } finally {await context.close();}
}

try {
  await check({ width: 1440, height: 900 }, "escritorio");
  await check({ width: 390, height: 844 }, "móvil 390px");
  console.log("PASS scroll: pintado saltado fuera de pantalla sin mentirle a la barra");
  for(const [width,simple] of [[390,false],[320,true],[430,true],[430,false]])await checkReturn(width,simple);
} finally {
  await browser.close();
}
