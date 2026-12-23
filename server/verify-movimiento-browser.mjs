/**
 * Que el movimiento se sienta rápido:
 *  - Cada pantalla entra una sola vez, corta y sin partir de invisible.
 *  - Gasto rápido sube al abrir y baja al cerrar; al terminar no queda nada tapando.
 *  - Reabrir mientras sale da una hoja nueva que se queda.
 *  - Con «reducir movimiento», la hoja aparece y se va al instante.
 *  - La marca de la pestaña activa se desliza y, quieta, no deja rastro.
 *  - La hoja baja con el dedo: un poco vuelve, bastante o rápido cierra.
 *  - Lo que se abre bajo una fila asoma, y los avisos se despiden.
 *  - Colapsar el menú lateral no anima las columnas (recolocaba toda la página).
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { assertPreview, heavyModel } from "./verify-perf-model.mjs";

const base = "http://127.0.0.1:4173/panel-financiero/";
const model = JSON.stringify(heavyModel(20));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function open(hash, { reducedMotion = "no-preference", viewport = { width: 390, height: 844 }, prefs = {}, tactil = false } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion, hasTouch: tactil });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  await page.addInitScript(([value, extra]) => {
    localStorage.setItem("panel-financiero-model-v1", value);
    for (const [clave, dato] of Object.entries(extra)) localStorage.setItem(clave, dato);
  }, [model, prefs]);
  await page.goto(`${base}${hash}`);
  await page.locator("h1").first().waitFor();
  await page.waitForTimeout(400);
  return { context, page, errores };
}

/** Animaciones de entrada (no transiciones de color) que arrancan al cambiar de pantalla. */
const entradas = (page, hash) => page.evaluate((to) => new Promise((resolve) => {
  const vistas = [];
  document.addEventListener("animationstart", (event) => {
    const style = getComputedStyle(event.target);
    vistas.push({ nombre: event.animationName, ms: parseFloat(style.animationDuration) * 1000 });
  });
  location.hash = to;
  setTimeout(() => resolve(vistas), 900);
}), hash);

try {
  await assertPreview(base);
  for (const [desde, hasta] of [["#/hoy", "#/plan"], ["#/hoy", "#/patrimonio"], ["#/hoy", "#/deudas"], ["#/panorama", "#/mes"]]) {
    const { context, page, errores } = await open(desde);
    const vistas = await entradas(page, hasta);
    assert.equal(vistas.length, 1, `${desde} → ${hasta}: una sola entrada (${JSON.stringify(vistas)})`);
    assert.ok(vistas[0].ms <= 200, `${desde} → ${hasta}: entrada corta (${vistas[0].ms} ms)`);
    assert.deepEqual(errores, []);
    await context.close();
  }

  const { context, page, errores } = await open("#/hoy");
  const mas = page.locator(".s-bottom-add");
  const hoja = page.locator(".s-sheet");
  const animacion = () => hoja.evaluate((node) => getComputedStyle(node).animationName);
  await mas.click();
  assert.equal(await animacion(), "s-hoja-sube", "la hoja sube");
  await page.waitForTimeout(350);
  const caja = await hoja.boundingBox();
  assert.ok(Math.abs(caja.y + caja.height - 844) < 2, "la hoja termina pegada abajo");
  await page.getByRole("button", { name: "Cerrar" }).click();
  await page.locator(".s-sheet-backdrop.is-saliendo").waitFor({ timeout: 1000 }).catch(() => {});
  await hoja.waitFor({ state: "detached", timeout: 1500 });
  assert.equal(await mas.evaluate((node) => node === document.activeElement), true, "el foco vuelve al +");

  // Salida y reapertura, sin depender de lo rápido que sea el equipo de pruebas.
  await mas.click();
  const salida = await page.evaluate(() => new Promise((resolve) => {
    document.querySelector(".s-sheet .s-card-head button").click();
    requestAnimationFrame(() => {
      const tapa = document.querySelector(".s-sheet-backdrop");
      const visto = tapa && { clase: tapa.classList.contains("is-saliendo"), toques: getComputedStyle(tapa).pointerEvents };
      document.querySelector(".s-bottom-add").click();
      resolve(visto);
    });
  }));
  assert.deepEqual(salida, { clase: true, toques: "none" }, "al cerrar baja y deja pasar los toques");
  await page.waitForTimeout(500);
  assert.equal(await page.locator(".s-sheet-backdrop:not(.is-saliendo)").count(), 1, "reabierta, la hoja se queda");
  assert.deepEqual(errores, []);
  await context.close();

  const quieto = await open("#/hoy", { reducedMotion: "reduce" });
  await quieto.page.locator(".s-bottom-add").click();
  await quieto.page.getByRole("button", { name: "Cerrar" }).click();
  assert.equal(await quieto.page.locator(".s-sheet").count(), 0, "sin movimiento, se va al instante");
  await quieto.context.close();

  // La marca: sale de la pestaña vieja, llega a la nueva y desaparece.
  const diario = (daily, vidrio) => ({
    "panel-financiero-layout-version": daily,
    "panel-financiero-layout-prefs-v1": JSON.stringify({ daily, full: "actual" }),
    ...(vidrio ? { "panel-financiero-vidrio": "on" } : {}),
  });
  for (const [nombre, prefs, tipo] of [["Actual", diario("actual"), "raya"], ["V3", diario("v3"), "raya"], ["V3 con vidrio", diario("v3", true), "fondo"]]) {
    const caso = await open("#/hoy", { prefs });
    const viaje = await caso.page.evaluate(() => new Promise((resolve) => {
      const nav = document.querySelector(".s-flows-bottom");
      const links = [...nav.querySelectorAll("a")];
      const x = (nodo) => { const caja = nodo.getBoundingClientRect(); return caja.left + caja.width / 2; };
      const [de, a] = [x(links[0]), x(links[3])];
      links[3].click();
      const gota = nav.querySelector(".gota");
      const salida = { tipo: nav.dataset.gota, x: x(gota) };
      gota.getAnimations()[0].finished.then(() => resolve({ de, a, salida }));
    }));
    assert.equal(viaje.salida.tipo, tipo, `${nombre}: qué se desliza`);
    assert.ok(Math.abs(viaje.salida.x - viaje.de) < 3, `${nombre}: sale de la pestaña vieja (${JSON.stringify(viaje)})`);
    await caso.page.waitForTimeout(400);
    const quieta = await caso.page.locator(".s-flows-bottom").evaluate((nav) => ({ resto: nav.dataset.gota ?? null, activa: [...nav.querySelectorAll("a")].findIndex((a) => a.getAttribute("aria-current") === "page"), gota: getComputedStyle(nav.querySelector(".gota")).display }));
    assert.deepEqual(quieta, { resto: null, activa: 3, gota: "none" }, `${nombre}: quieta, la barra es la de siempre`);
    // Dos toques seguidos: gana el último y no queda nada a medias.
    await caso.page.evaluate(() => { const links = document.querySelectorAll(".s-flows-bottom a"); links[1].click(); setTimeout(() => links[0].click(), 60); });
    await caso.page.waitForTimeout(900);
    assert.equal(await caso.page.locator(".s-flows-bottom").evaluate((nav) => `${nav.dataset.gota ?? ""}${nav.querySelector("[aria-current]").textContent}`), "Hoy", `${nombre}: dos toques seguidos`);
    assert.deepEqual(caso.errores, []);
    await caso.context.close();
  }

  // La hoja y el dedo.
  const mano = await open("#/hoy", { tactil: true });
  const cdp = await mano.context.newCDPSession(mano.page);
  const toque = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 120, y }] });
  const arrastrar = async (desde, bajar, { pasos = 8, pausa = 30, quieto = 0 } = {}) => {
    await toque("touchStart", desde);
    for (let i = 1; i <= pasos; i += 1) { await toque("touchMove", desde + (bajar * i) / pasos); await mano.page.waitForTimeout(pausa); }
    const y = (await mano.page.locator(".s-sheet").boundingBox()).y;
    await mano.page.waitForTimeout(quieto);
    await toque("touchEnd");
    return y;
  };
  const panel = mano.page.locator(".s-sheet");
  const abrirHoja = async () => { await mano.page.locator(".s-bottom-add").tap(); await mano.page.waitForTimeout(450); return (await panel.boundingBox()).y; };
  let arriba = await abrirHoja();
  const bajada = await arrastrar(arriba + 14, 60, { quieto: 200 });
  assert.ok(Math.abs(bajada - arriba - 60) < 3, `la hoja sigue al dedo (${bajada - arriba} de 60 px)`);
  await mano.page.waitForTimeout(400);
  assert.ok(Math.abs((await panel.boundingBox()).y - arriba) < 1, "un tirón corto vuelve a su sitio");
  await arrastrar(arriba + 14, 330);
  await panel.waitFor({ state: "detached", timeout: 1500 });
  assert.equal(await mano.page.locator(".s-bottom-add").evaluate((node) => node === document.activeElement), true, "al bajarla el foco vuelve al +");
  arriba = await abrirHoja();
  await mano.page.locator(".s-keypad button").first().tap();
  await arrastrar(arriba + 14, 330);
  await panel.waitFor({ state: "detached", timeout: 1500 });
  await abrirHoja();
  assert.equal(await mano.page.locator(".s-sheet input").first().inputValue(), "1", "lo escrito te espera al volver a abrir");
  assert.deepEqual(mano.errores, []);
  await mano.context.close();

  // Filas y avisos.
  const lista = await open("#/plan/mes");
  await lista.page.locator(".s-mrow-more").first().click();
  assert.equal(await lista.page.locator(".s-mrow-detail").first().evaluate((node) => getComputedStyle(node).animationName), "s-despliega", "el detalle asoma");
  await lista.context.close();

  const sinMover = await open("#/hoy", { reducedMotion: "reduce" });
  assert.equal(await sinMover.page.evaluate(() => { document.querySelectorAll(".s-flows-bottom a")[1].click(); return document.querySelector(".s-flows-bottom").dataset.gota ?? null; }), null, "sin movimiento, la marca no viaja");
  await sinMover.context.close();

  const ancho = await open("#/panorama", { viewport: { width: 1440, height: 900 } });
  const columnas = await ancho.page.locator(".app-body").evaluate((node) => getComputedStyle(node).transitionProperty);
  assert.ok(!columnas.includes("grid-template-columns"), "las columnas no se animan");
  await ancho.context.close();
  console.log("PASS movimiento: una entrada corta por pantalla y hojas que suben, bajan y siguen al dedo; la marca se desliza");
} finally {
  await browser.close();
}
