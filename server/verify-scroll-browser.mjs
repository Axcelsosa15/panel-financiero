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

try {
  await check({ width: 1440, height: 900 }, "escritorio");
  await check({ width: 390, height: 844 }, "móvil 390px");
  console.log("PASS scroll: pintado saltado fuera de pantalla sin mentirle a la barra");
} finally {
  await browser.close();
}
