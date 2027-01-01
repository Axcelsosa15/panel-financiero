/**
 * Que el movimiento se sienta rápido:
 *  - Cada pantalla entra una sola vez, corta y sin partir de invisible.
 *  - Gasto rápido sube al abrir y baja al cerrar; al terminar no queda nada tapando.
 *  - Reabrir mientras sale da una hoja nueva que se queda.
 *  - Con «reducir movimiento», la hoja aparece y se va al instante.
 *  - La marca de la pestaña activa se desliza y, quieta, no deja rastro.
 *  - La hoja baja con el dedo: un poco vuelve, bastante o rápido cierra.
 *  - Lo que se abre bajo una fila asoma, y los avisos se despiden.
 *  - Al quitar una fila, lo de abajo sube sin saltar y no queda ninguna copia.
 *  - El mes entra desde el lado hacia el que vas; «Pagado» confirma al marcar.
 *  - Las barras enseñan su porcentaje exacto y se mueven sin cambiar de ancho.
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
      const dialogo = tapa?.querySelector(".s-sheet-quick");
      // Even though the exiting sheet is still painted, keyboard and AT must
      // treat it as closed. A focus attempt must not re-enter a stale editor.
      dialogo?.querySelector(".s-card-head button")?.focus();
      const visto = tapa && { clase: tapa.classList.contains("is-saliendo"), toques: getComputedStyle(tapa).pointerEvents,
        inerte: dialogo?.inert, modal: dialogo?.getAttribute("aria-modal"), focoDentro: dialogo?.contains(document.activeElement) };
      document.querySelector(".s-bottom-add").click();
      resolve(visto);
    });
  }));
  assert.deepEqual(salida, { clase: true, toques: "none", inerte: true, modal: null, focoDentro: false }, "al cerrar baja sin interceptar toques, teclado ni tecnologías de asistencia");
  await page.waitForTimeout(500);
  assert.equal(await page.locator(".s-sheet-backdrop:not(.is-saliendo)").count(), 1, "reabierta, la hoja se queda");
  assert.equal(await hoja.evaluate(node => node.inert), false, "la hoja reabierta vuelve a recibir foco");
  assert.equal(await hoja.getAttribute("aria-modal"), "true", "la hoja reabierta vuelve a ser modal");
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

  /** Quita la segunda fila y sigue, cuadro a cuadro, a la que estaba debajo. */
  const quitarFila = async (reducedMotion, interpolar = false) => {
    const caso = await open("#/plan/mes", { reducedMotion });
    caso.page.on("dialog", (dialog) => dialog.accept());
    await caso.page.locator(".s-mrow-more").nth(1).click();
    await caso.page.locator(".s-mrow-detail").scrollIntoViewIfNeeded();
    await caso.page.waitForTimeout(350);
    const visto = await caso.page.evaluate(async (interpolar) => {
      const fila = document.querySelector(".s-mrow-detail").closest("li");
      const debajo = fila.nextElementSibling || fila.closest(".s-mes-block").nextElementSibling;
      const lugar = () => Math.round(debajo.getBoundingClientRect().top);
      const antes = lugar();
      const total = document.querySelectorAll(".s-mrow").length;
      const camino = [], pasos = [], copias = [], cuadros = [];
      const inicio = performance.now();
      // The natural run only observes native WAAPI and rAF timestamps. A
      // separate fresh context verifies interpolation at fixed local times;
      // seeking in that context never substitutes for observed smoothness.
      const animate = Element.prototype.animate;
      const movimientos = [], creadas = [];
      Element.prototype.animate = function (...args) {
        const animacion = animate.apply(this, args);
        if (this.contains(debajo) && animacion.effect.getTiming().duration === 180
          && animacion.effect.getKeyframes()[0].transform?.startsWith("translateY(")) {
          movimientos.push(animacion);
          creadas.push({ t: performance.now() - inicio, duration: animacion.effect.getTiming().duration });
          if (interpolar && movimientos.length === 1) queueMicrotask(() => {
            const tiempos = movimientos.map((a) => a.currentTime);
            movimientos.forEach((a) => a.pause());
            try {
              for (const t of [0, 45, 90, 135, 180]) {
                movimientos.forEach((a) => { a.currentTime = t; });
                camino.push(lugar());
              }
            } finally {
              movimientos.forEach((a, i) => { a.currentTime = tiempos[i] ?? 0; a.play(); });
            }
          });
        }
        // Capture the real exit copy even when all its frames are skipped.
        copias.push(document.querySelectorAll(".s-fila-sale").length);
        return animacion;
      };
      try {
        [...fila.querySelectorAll("button")].find((boton) => boton.textContent.trim() === "Quitar").click();
        for (let t = performance.now(); performance.now() - t < 700;) {
          await new Promise(requestAnimationFrame);
          pasos.push(lugar());
          cuadros.push({ t: performance.now() - inicio, y: pasos.at(-1), tiempos: movimientos.map((a) => a.currentTime), estados: movimientos.map((a) => a.playState) });
          copias.push(document.querySelectorAll(".s-fila-sale").length);
        }
      } finally { Element.prototype.animate = animate; }
      return { antes, pasos, camino, cuadros, creadas, copias: Math.max(...copias), quedan: document.querySelectorAll(".s-fila-sale").length, total, ahora: document.querySelectorAll(".s-mrow").length };
    }, interpolar);
    assert.deepEqual(caso.errores, []);
    await caso.context.close();
    return visto;
  };
  const baja = await quitarFila("no-preference");
  const fin = baja.pasos.at(-1);
  assert.ok(baja.antes - fin > 40, `lo de abajo sube (${baja.antes} → ${fin})`);
  assert.equal(baja.camino.length, 0, "la prueba natural no altera el tiempo de reproducción");
  assert.ok(baja.creadas.length > 0, "se observa la animación nativa de 180 ms");
  const intermedios = new Set(baja.pasos.filter((y) => y < baja.antes && y > fin)).size;
  // Only a measured, full-duration rAF gap across the actual animation can
  // explain missing frames. A jump with regularly delivered frames is RED.
  const hueco = baja.cuadros.find((despues, i) => {
    if (!i) return false;
    const antes = baja.cuadros[i - 1];
    return despues.t - antes.t >= 180 && despues.y < antes.y && baja.creadas.some(({ t, duration }, j) =>
      duration === 180 && despues.tiempos[j] >= duration && despues.estados[j] === "finished" && (
        (antes.tiempos[j] != null && antes.tiempos[j] < duration && antes.estados[j] === "running") ||
        (antes.tiempos[j] == null && t >= antes.t && despues.t - t >= duration)
      ));
  });
  assert.ok(intermedios >= 3 || hueco, `pasa por el camino, no salta (${JSON.stringify({ cuadros: baja.cuadros, creadas: baja.creadas })})`);
  if (intermedios < 3) console.log("Geometría natural no observable: hueco rAF de una duración completa", JSON.stringify({ cuadros: baja.cuadros, creadas: baja.creadas }));
  assert.ok(baja.pasos.every((y, i) => i === 0 || y <= baja.pasos[i - 1] + 1), `sube sin retroceder (${[...new Set(baja.pasos)]})`);
  assert.equal(baja.copias, 1, "la fila se despide");
  assert.equal(baja.quedan, 0, "no queda ninguna copia");
  assert.equal(baja.ahora, baja.total - 1);

  // Fresh context: prove the browser's actual interpolation without changing
  // the natural run, its frame requirements, or any product duration.
  const interpolada = await quitarFila("no-preference", true);
  const finInterpolado = interpolada.pasos.at(-1);
  assert.ok(interpolada.antes - finInterpolado > 40);
  assert.equal(interpolada.camino.length, 5, "se observa la interpolación nativa de 180 ms");
  assert.ok(Math.abs(interpolada.camino[0] - interpolada.antes) <= 1 && Math.abs(interpolada.camino.at(-1) - finInterpolado) <= 1, "la animación enlaza las posiciones reales de inicio y fin");
  assert.ok(new Set(interpolada.camino.filter((y) => y < interpolada.antes && y > finInterpolado)).size >= 3, `trayectoria interpolada pasa por el camino (${[...new Set(interpolada.camino)]})`);
  assert.ok(interpolada.camino.every((y, i) => i === 0 || y <= interpolada.camino[i - 1] + 1), `trayectoria interpolada sube sin retroceder (${[...new Set(interpolada.camino)]})`);
  assert.equal(interpolada.copias, 1);
  assert.equal(interpolada.quedan, 0);
  assert.equal(interpolada.ahora, interpolada.total - 1);
  const quieta = await quitarFila("reduce");
  assert.equal(quieta.creadas.length, 0, "sin movimiento, no hay animación de subida");
  assert.equal(quieta.copias, 0);
  assert.equal(new Set(quieta.pasos.filter((y) => y !== quieta.antes)).size, 1, "sin movimiento, va directo a su sitio");

  // Las demás pantallas con filas: Semana, Día y Pendientes (quitar y asignar).
  const plan = JSON.parse(model).months.find((mes) => mes.kind === "plan");
  const dia = (n) => `${plan.year}-${String(plan.month).padStart(2, "0")}-${String(n).padStart(2, "0")}`;
  const conPendientes = JSON.parse(model);
  conPendientes.txns.slice(-6).forEach((txn, i) => Object.assign(txn, { name: null, section: "variable", notes: `Pendiente ${i}` }));
  const deUnaPantalla = async (hash, boton, preparar) => {
    const caso = await open(hash, { prefs: { "panel-financiero-model-v1": JSON.stringify(conPendientes) } });
    caso.page.on("dialog", (dialog) => dialog.accept());
    await preparar(caso.page);
    await caso.page.waitForTimeout(300);
    const visto = await caso.page.evaluate(async (nombre) => {
      // En Pendientes, elegir la categoría ya guarda (L2-5): no hay botón.
      const elegir = nombre === "Asignar" ? document.querySelector(".s-pending select") : null;
      const pulsar = elegir || [...document.querySelectorAll(".s-stack li button")].find((b) => !b.disabled && nombre === (b.getAttribute("aria-label")?.split(" ")[0] || b.textContent.trim()));
      const fila = pulsar.closest("li");
      if (elegir) {
        elegir.selectedIndex = 1;
        elegir.dispatchEvent(new Event("change", { bubbles: true }));
      } else pulsar.click();
      let sube = 0;
      let copias = 0;
      for (let t = performance.now(); performance.now() - t < 500;) {
        await new Promise(requestAnimationFrame);
        copias = Math.max(copias, document.querySelectorAll(".s-fila-sale").length);
        sube = Math.max(sube, document.getAnimations().filter((a) => a.effect.getKeyframes()[0].transform?.startsWith("translateY(") && a.effect.getTiming().duration === 180).length);
      }
      return { fuera: !fila.isConnected, copias, sube: sube > 0, quedan: document.querySelectorAll(".s-fila-sale").length };
    }, boton);
    assert.deepEqual(visto, { fuera: true, copias: 1, sube: true, quedan: 0 }, `${hash} · ${boton}`);
    assert.deepEqual(caso.errores, []);
    await caso.context.close();
  };
  const abrirFila = async (page) => {
    await page.locator(".s-mrow-more").first().click();
    await page.locator(".s-mrow-detail").scrollIntoViewIfNeeded();
  };
  await deUnaPantalla(`#/plan/mes/${plan.id}/semana/1`, "Quitar", abrirFila);
  await deUnaPantalla(`#/plan/mes/${plan.id}/dia/${dia(1)}`, "Quitar", abrirFila);
  await deUnaPantalla("#/plan/pendientes", "Quitar", (page) => page.locator(".s-pending li").first().scrollIntoViewIfNeeded());
  await deUnaPantalla("#/plan/pendientes", "Asignar", (page) => page.locator(".s-pending li").first().scrollIntoViewIfNeeded());

  // Semana y Día también entran del lado hacia el que vas.
  for (const [hash, siguiente] of [[`#/plan/mes/${plan.id}/semana/1`, "Semana siguiente"], [`#/plan/mes/${plan.id}/dia/${dia(5)}`, "Día siguiente"]]) {
    const caso = await open(hash);
    const desde = await caso.page.evaluate(async (nombre) => {
      document.querySelector(`.s-mes-bar a[aria-label^="${nombre}"]`).click();
      for (let i = 0; i < 20; i += 1) {
        await new Promise(requestAnimationFrame);
        const una = document.querySelector(".s-mes").getAnimations({ subtree: true }).find((a) => a.effect.getKeyframes()[0].transform?.startsWith("translateX"));
        if (una) return una.effect.getKeyframes()[0].transform;
      }
      return null;
    }, siguiente);
    assert.equal(desde, "translateX(14px)", `${hash} · ${siguiente}`);
    await caso.context.close();
  }

  const meses = await open("#/plan/mes");
  const cambiarMes = (flecha) => meses.page.evaluate(async (nombre) => {
    document.querySelector(`.s-mes-bar a[aria-label^="${nombre}"]`).click();
    for (let i = 0; i < 20; i += 1) {
      await new Promise(requestAnimationFrame);
      const una = document.querySelector(".s-mes").getAnimations({ subtree: true }).find((a) => a.effect.getKeyframes()[0].transform?.startsWith("translateX"));
      if (una) return { desde: una.effect.getKeyframes()[0].transform, ms: una.effect.getTiming().duration };
    }
    return null;
  }, flecha);
  const adelante = await cambiarMes("Mes siguiente");
  await meses.page.waitForTimeout(250);
  const atras = await cambiarMes("Mes anterior");
  assert.deepEqual([adelante?.desde, atras?.desde], ["translateX(14px)", "translateX(-14px)"], "entra del lado hacia el que vas");
  assert.ok(adelante.ms <= 200);
  await meses.page.waitForTimeout(250);
  assert.equal(await meses.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "sin desborde");

  const pagado = meses.page.locator(".s-mrow-paid input").first();
  if (await pagado.count()) {
    await pagado.setChecked(false);
    const anima = (valor) => pagado.evaluate((node, marcar) => { if (node.checked !== marcar) node.click(); return node.getAnimations().length; }, valor);
    assert.equal(await anima(true), 1, "marcar confirma");
    await meses.page.waitForTimeout(300);
    assert.equal(await anima(false), 0, "desmarcar no celebra");
  } else assert.fail("el mes de prueba no trae pagos fijos");
  assert.deepEqual(meses.errores, []);
  await meses.context.close();

  const barras = await open("#/hoy");
  const medidas = await barras.page.evaluate(async () => {
    const pista = document.createElement("div");
    pista.className = "s-bar";
    pista.style.width = "200px";
    const llena = document.createElement("span");
    pista.append(llena);
    document.querySelector(".simple").append(pista);
    llena.style.transition = "none";
    const ver = ["0%", "25%", "100%", "140%"].map((valor) => {
      llena.style.setProperty("--llena", valor);
      return Math.round(llena.getBoundingClientRect().right - pista.getBoundingClientRect().left);
    });
    llena.style.transition = "";
    const propiedad = getComputedStyle(llena).transitionProperty;
    pista.remove();
    return { ver, propiedad };
  });
  assert.deepEqual(medidas, { ver: [0, 50, 200, 200], propiedad: "transform" });
  await barras.context.close();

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
