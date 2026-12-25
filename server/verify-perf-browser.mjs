/**
 * Presupuesto de rendimiento de la build de Pages.
 *
 * Tres cosas, con techos fijos (no porcentajes que se muevan solos):
 *  - Apertura inicial: de la navegación a que Hoy ya se puede leer.
 *  - Guardado: editar el monto de un movimiento en un mes de 360 filas,
 *    hasta que el valor queda en localStorage y el campo lo muestra.
 *  - Layout: objetos de layout de ese mes al abrir, y lo que suma un
 *    recorrido de 8 000 px (estilo + layout). Al abrir, content-visibility
 *    deja las filas de fuera sin construir. Si después se recorre el
 *    documento entero, el navegador ya vio cada fila y el recuento sube:
 *    eso es el comportamiento de `contain-intrinsic-size: auto`, no el
 *    costo de abrir. El costo que se vigila es el de abrir y el de un
 *    recorrido corto, que es el que midió el arreglo.
 *
 * Calibrado en main (dic 2026), en esta máquina y con la CPU a 1/8 para
 * parecerse a un runner lento. El techo queda por encima de ese peor caso
 * y muy por debajo del rendimiento de antes de `content-visibility`
 * (~27.000 objetos y ~0,5 s de estilo solo en el mes clásico).
 *
 * | | medido | a 1/8 de CPU | techo |
 * |---|---|---|---|
 * | Apertura de Hoy | ~180 ms | ~1,1 s | 4 000 ms |
 * | Guardado (mes clásico, 360) | ~80 ms | ~1,0 s | 2 500 ms |
 * | Objetos, mes clásico escritorio | 2 235 al abrir, 5 485 tras 8 000 px | igual | 11 000 |
 * | Objetos, mes clásico móvil | 1 692 al abrir, 2 835 tras 8 000 px | igual | 6 000 |
 * | Objetos, mes del modo simple | ~15 500 | igual | 32 000 |
 * | Estilo + layout al abrir el mes | ~70–140 ms | ~620 ms | 2 500 ms |
 * | Estilo + layout que suma el recorrido | ~25 ms | ~50 ms | 800 ms |
 * | Recálculos forzados: abrir Gasto rápido y teclear 4 cifras | 9 (eran 17) | igual | 13 |
 *
 * Recálculos forzados: estilo o layout que el código pide a mitad de un
 * cuadro (leer offsetWidth después de escribir un estilo, por ejemplo). Cada
 * uno bloquea el hilo y, en el iPhone, se come cuadros de la hoja que sube.
 * BotonAccion leía su ancho en cada render; ahora lo mide un ResizeObserver
 * (dic 2026: 17 → 9). Tampoco depende de la CPU.
 *
 * Los objetos no dependen de la CPU: son el detector fino. El tiempo sí,
 * y por eso su margen es ancho. Si esto falla, el arreglo es el
 * rendimiento. Subir un techo para poner el verde esconde la regresión.
 *
 * Corre contra la preview de Pages (la suite de CI ya la deja en el puerto):
 *   VITE_BASE=/panel-financiero/ npx vite preview --host 127.0.0.1 --port 4173
 *   npm run test:perf
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import {
  assertPreview,
  heavyModel,
  measureSave,
  median,
  metricsOf,
  paintMs,
  scrollDocument,
} from "./verify-perf-model.mjs";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const ROWS = 360;
const SAMPLES = 3;

/** Techos fijos. La tabla del encabezado dice de dónde sale cada uno. */
const LIMITS = {
  openMs: 4000,
  saveMs: 2500,
  classicObjects: 11000,
  classicObjectsMobile: 6000,
  simpleObjects: 32000,
  paintMs: 2500,
  scrollPaintMs: 800,
  quickAddForced: 13,
};

const light = seedToModel(initialData());

const heavy = heavyModel(ROWS);

const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_BIN || undefined,
});

async function withPage(model, viewport, run) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  const cdp = await context.newCDPSession(page);
  await cdp.send("Performance.enable");
  await page.addInitScript(({ storageKey, payload }) => {
    localStorage.setItem(storageKey, JSON.stringify(payload));
  }, { storageKey: key, payload: model });
  try {
    await run(page, cdp);
    assert.deepEqual(pageErrors, [], `la página lanzó errores: ${pageErrors.join(" | ")}`);
  } finally {
    await context.close();
  }
}

async function openHoy() {
  let elapsed = 0;
  await withPage(light, { width: 1440, height: 900 }, async (page) => {
    const started = Date.now();
    await page.goto(`${base}#/hoy`);
    await page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor({
      timeout: LIMITS.openMs + 1500,
    });
    elapsed = Date.now() - started;
  });
  return elapsed;
}

async function checkMonth(hash, rowSelector, viewport, objectLimit, { save = false } = {}) {
  const label = `${hash} ${viewport.width}px`;
  let report = null;
  await withPage(heavy, viewport, async (page, cdp) => {
    await page.goto(`${base}${hash}`);
    // Las filas llegan por tandas (src/porPartes.js): se espera a la última. Con
    // locator porque waitForFunction reintenta con eval y el CSP lo bloquea.
    await page.locator(rowSelector).nth(ROWS - 1).waitFor({
      state: "attached",
      timeout: LIMITS.paintMs + 1500,
    });
    await page.evaluate(() => new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    }));
    const opened = await metricsOf(cdp);
    const objects = opened.LayoutObjects;
    const paint = paintMs(opened);
    assert.ok(
      objects < objectLimit,
      `${label}: ${objects} objetos de layout al abrir (techo ${objectLimit}). `
      + "Si se quitó content-visibility, el mes clásico abre con ~27.000.",
    );
    assert.ok(
      paint < LIMITS.paintMs,
      `${label}: estilo + layout al abrir ${Math.round(paint)} ms (techo ${LIMITS.paintMs} ms)`,
    );

    const scrollMs = await scrollDocument(page);
    const after = await metricsOf(cdp);
    const scrollPaint = paintMs(after) - paint;
    assert.ok(
      after.LayoutObjects < objectLimit,
      `${label}: ${after.LayoutObjects} objetos de layout después de recorrer 8 000 px (techo ${objectLimit})`,
    );
    assert.ok(
      scrollPaint < LIMITS.scrollPaintMs,
      `${label}: el recorrido sumó ${Math.round(scrollPaint)} ms de estilo + layout `
      + `(techo ${LIMITS.scrollPaintMs} ms, pared ${Math.round(scrollMs)} ms)`,
    );

    const saves = [];
    if (save) {
      for (let i = 0; i < SAMPLES; i += 1) saves.push(await measureSave(page, { storageKey: key, saveMs: LIMITS.saveMs }));
      const saveMedian = median(saves);
      assert.ok(
        saveMedian <= LIMITS.saveMs,
        `${label}: guardado mediano ${Math.round(saveMedian)} ms ${JSON.stringify(saves.map((ms) => Math.round(ms)))} `
        + `(techo ${LIMITS.saveMs} ms)`,
      );
    }
    report = {
      label,
      objects,
      objectsAfter: after.LayoutObjects,
      paint: Math.round(paint),
      scrollPaint: Math.round(scrollPaint),
      scrollMs: Math.round(scrollMs),
      saves: saves.map((ms) => Math.round(ms)),
    };
  });
  const saveNote = report.saves.length ? `, guardado mediano ${median(report.saves)} ms` : "";
  console.log(
    `ok  ${report.label}: ${report.objects} objetos (${report.objectsAfter} tras recorrer), `
    + `pintado ${report.paint} ms, recorrido +${report.scrollPaint} ms${saveNote}`,
  );
  return report;
}

/** Abre Gasto rápido con el + y teclea 4 cifras en su teclado: cuenta los recálculos forzados. */
async function quickAddForced() {
  let forced = -1;
  await withPage(light, { width: 390, height: 844 }, async (page) => {
    await page.goto(`${base}#/hoy`);
    await page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor({ timeout: LIMITS.openMs + 1500 });
    await page.waitForTimeout(600);
    await browser.startTracing(page, {
      categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "disabled-by-default-devtools.timeline.stack"],
    });
    try {
      await page.locator(".simple .s-bottom-add").click();
      const keypad = page.locator(".s-keypad");
      await keypad.waitFor();
      await page.waitForTimeout(300);
      for (const digit of ["1", "2", "5", "0"]) {
        await keypad.getByRole("button", { name: digit, exact: true }).click();
        await page.waitForTimeout(120);
      }
      await page.waitForTimeout(300);
    } finally {
      const events = JSON.parse((await browser.stopTracing()).toString()).traceEvents;
      // Con pila de JS = lo pidió el código, no el cuadro normal del navegador.
      // Solo los del documento de la app: los clics de Playwright también miden.
      forced = events.filter((event) => (event.name === "Layout" || event.name === "UpdateLayoutTree")
        && event.args?.beginData?.stackTrace?.some((frame) => frame.url.includes("/panel-financiero/assets/"))).length;
    }
  });
  return forced;
}

try {
  await assertPreview(base);

  const opens = [];
  for (let i = 0; i < SAMPLES; i += 1) opens.push(await openHoy());
  const openMedian = median(opens);
  assert.ok(
    openMedian <= LIMITS.openMs,
    `apertura de Hoy mediana ${Math.round(openMedian)} ms ${JSON.stringify(opens.map((ms) => Math.round(ms)))} `
    + `(techo ${LIMITS.openMs} ms)`,
  );
  console.log(`ok  apertura Hoy: mediana ${Math.round(openMedian)} ms ${JSON.stringify(opens.map((ms) => Math.round(ms)))}`);

  await checkMonth("#/mes", ".txn", { width: 1440, height: 900 }, LIMITS.classicObjects, { save: true });
  await checkMonth("#/mes", ".txn", { width: 390, height: 844 }, LIMITS.classicObjectsMobile);
  await checkMonth("#/plan/mes", ".s-mrow", { width: 1440, height: 900 }, LIMITS.simpleObjects);

  const forced = await quickAddForced();
  assert.ok(forced >= 0 && forced <= LIMITS.quickAddForced,
    `Gasto rápido: ${forced} recálculos forzados al abrir y teclear (techo ${LIMITS.quickAddForced}). `
    + "Busca lecturas de tamaño (offsetWidth, getBoundingClientRect) justo después de escribir estilos.");
  console.log(`ok  Gasto rápido: ${forced} recálculos forzados al abrir y teclear 4 cifras`);

  console.log("PASS perf: apertura, guardado de 360 movimientos y layout dentro del techo");
} finally {
  await browser.close();
}
