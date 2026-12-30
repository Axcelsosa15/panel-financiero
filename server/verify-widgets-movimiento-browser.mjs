/**
 * Widgets de Hoy y paneles de «Personalizar layout»: nitidez y movimiento.
 *  - Cada widget enseña su color de acento, no el borde gris de las tarjetas.
 *  - El punto de «Liquidez 14 días» es redondo aunque la gráfica se estire.
 *  - En computadora, las tarjetas de una fila miden lo mismo.
 *  - Al mover una tarjeta, nada salta: arranca donde estaba y llega en 200 ms o
 *    menos, moviendo solo `transform` y `opacity`. Otro toque a medio camino
 *    sigue desde donde se ve.
 *  - El foco se queda en la flecha que tocaste; si se apaga, pasa a la otra.
 *  - Quitar deja una copia que se va sola; no queda ninguna.
 *  - En el editor, la lista no se corre de su sitio cuando cambian las tarjetas.
 *  - Con «reducir movimiento» todo cambia al instante.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { TODOS_HOY_WIDGETS } from "../src/simple/hoyWidgets.js";

const base = `http://127.0.0.1:${process.env.PF_PREVIEW_PORT || "4173"}/panel-financiero/#`;
const model = seedToModel(initialData());
model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 1200, sortOrder: 1 }];
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function open(ruta, daily, [width, height], reducedMotion = "no-preference") {
  const movil = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: movil, hasTouch: movil, reducedMotion, deviceScaleFactor: 2 });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  await page.addInitScript(([datos, diseno]) => {
    localStorage.setItem("panel-financiero-model-v1", datos);
    localStorage.setItem("panel-financiero-layout-version", diseno);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily: diseno, full: "actual" }));
    localStorage.setItem("panel-financiero-hoy-widgets-v1", JSON.stringify({ hidden: [], added: ["liquidez", "deuda", "colchon", "vence-semana", "metas"], order: [] }));
    // Apunta cada animación que arranca una caja, para leerla sin depender del reloj.
    window.viajes = [];
    const animar = Element.prototype.animate;
    Element.prototype.animate = function animate(cuadros, opciones) {
      if (this.dataset.mueve || this.classList.contains("caja-sale")) {
        window.viajes.push({ caja: this.dataset.mueve || "copia", props: [...new Set(cuadros.flatMap(Object.keys))], ms: opciones.duration });
      }
      return animar.call(this, cuadros, opciones);
    };
  }, [JSON.stringify(model), daily]);
  await page.goto(`${base}${ruta}`);
  return { context, page, errores };
}

const cajas = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll("[data-mueve]")].map((nodo) => {
  const { left, top } = nodo.getBoundingClientRect();
  return [nodo.dataset.mueve, [left, top]];
})));

/** Toca el botón y mide en el mismo instante: `antes` y `alTocar` deben coincidir. */
const tocar = (page, nombre) => page.evaluate(async (texto) => {
  const boton = [...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === texto);
  const medir = () => Object.fromEntries([...document.querySelectorAll("[data-mueve]")].map((nodo) => {
    const { left, top } = nodo.getBoundingClientRect();
    return [nodo.dataset.mueve, [left, top]];
  }));
  boton.focus({ preventScroll: true });
  window.viajes = [];
  const antes = medir();
  boton.click();
  await Promise.resolve();
  return { antes, alTocar: medir(), viajes: window.viajes, foco: document.activeElement.getAttribute("aria-label"), copias: document.querySelectorAll(".caja-sale").length };
}, nombre);

function sinSalto({ antes, alTocar, viajes }, tag) {
  assert.ok(viajes.length, `${tag}: algo se desliza`);
  for (const { caja } of viajes) {
    if (!antes[caja] || !alTocar[caja]) continue;
    const lejos = Math.max(Math.abs(antes[caja][0] - alTocar[caja][0]), Math.abs(antes[caja][1] - alTocar[caja][1]));
    assert.ok(lejos <= 2, `${tag}: «${caja}» arranca donde estaba (saltó ${lejos.toFixed(1)}px)`);
  }
  for (const { caja, props, ms } of viajes) {
    assert.ok(ms <= 200, `${tag}: «${caja}» tarda ${ms} ms`);
    assert.deepEqual(props.filter((p) => p !== "transform" && p !== "opacity"), [], `${tag}: «${caja}» solo mueve transform y opacity`);
  }
}

const quieto = async (page, tag) => {
  await page.waitForTimeout(450);
  const resto = await page.evaluate(() => ({
    copias: document.querySelectorAll(".caja-sale").length,
    encima: [...document.querySelectorAll("[data-mueve]")].filter((n) => n.style.zIndex || n.getAnimations().length).length,
  }));
  assert.deepEqual(resto, { copias: 0, encima: 0 }, `${tag}: no queda rastro`);
};

try {
  const acentos = Object.fromEntries(TODOS_HOY_WIDGETS.map(({ id, accent }) => [id, accent]));
  for (const daily of ["actual", "v3"]) {
    for (const medida of [[390, 844], [1280, 900]]) {
      const tag = `${daily}-${medida[0]}`;
      const { context, page, errores } = await open("/hoy", daily, medida);
      await page.locator(".s-widget-liquidez svg[role=img]").waitFor();

      // Nitidez: el color de cada tarjeta y el punto redondo.
      const bordes = await page.locator(".s-widget-catalogo:not(.is-warn)").evaluateAll((nodos) => nodos.map((nodo) => {
        const muestra = document.createElement("i");
        muestra.style.color = getComputedStyle(nodo).getPropertyValue("--s-acc");
        nodo.append(muestra);
        const acento = getComputedStyle(muestra).color;
        muestra.remove();
        return { nombre: nodo.className, acento, borde: getComputedStyle(nodo).borderTopColor };
      }));
      assert.ok(bordes.length >= 3, `${tag}: hay tarjetas agregadas`);
      // En V3 cada tarjeta lleva su raya de color. En el diseño de siempre (30 dic) no
      // hay raya: el nombre identifica la tarjeta y el color queda para los avisos.
      for (const { nombre, acento, borde } of bordes) assert.equal(borde, daily === "v3" ? acento : "rgba(0, 0, 0, 0)", `${tag}: ${nombre} ${daily === "v3" ? "enseña su acento" : "va sin raya"}`);
      const gris = await page.locator(".s-hoy-resumen .s-card:not(.s-widget)").first().evaluate((n) => getComputedStyle(n).borderTopColor);
      for (const id of ["movimientos", "proximo", "cierre"]) {
        const borde = await page.locator(`.s-widget-${id}`).evaluate((n) => getComputedStyle(n).borderTopColor);
        if (daily === "v3") assert.notEqual(borde, gris, `${tag}: ${id} (${acentos[id]}) no se queda en gris`);
        else assert.equal(borde, "rgba(0, 0, 0, 0)", `${tag}: ${id} va sin raya`);
      }
      const punto = await page.locator(".s-widget-liquidez svg[role=img]").evaluate((svg) => {
        const aro = svg.querySelector(".s-spark-min-aro");
        const estilo = getComputedStyle(aro);
        return { fijo: aro.getAttribute("vector-effect"), punta: estilo.strokeLinecap, largo: aro.getTotalLength() };
      });
      assert.ok(punto.fijo === "non-scaling-stroke" && punto.punta === "round" && punto.largo < 0.1, `${tag}: el punto se dibuja redondo (${JSON.stringify(punto)})`);

      if (daily === "v3" && medida[0] >= 1200) {
        const filas = await page.locator(".s-v3-extra-grid .s-card").evaluateAll((nodos) => {
          const porFila = {};
          for (const nodo of nodos) {
            const { top, height } = nodo.getBoundingClientRect();
            (porFila[Math.round(top)] ||= []).push(Math.round(height));
          }
          return Object.values(porFila);
        });
        assert.ok(filas.some((fila) => fila.length === 3), `${tag}: hay filas de tres`);
        for (const fila of filas) assert.ok(Math.max(...fila) - Math.min(...fila) <= 1, `${tag}: una fila, una altura (${fila})`);
      }

      // Ordenar en pantalla.
      await page.locator(".s-widgets-ordenar").click();
      await page.locator(".s-arreglo").first().waitFor();
      await page.waitForTimeout(700);
      const lleva = page.locator('.s-arreglo[data-hoy-widget="deuda"]');
      await lleva.evaluate((nodo) => nodo.scrollIntoView({ block: "center", behavior: "instant" }));
      const baja = await tocar(page, "Bajar Avance de la deuda");
      sinSalto(baja, `${tag}: bajar`);
      assert.equal(baja.foco, "Bajar Avance de la deuda", `${tag}: el foco sigue en la flecha`);
      assert.equal(baja.copias, 0, `${tag}: mover no deja copias`);
      // Otro toque a medio camino sigue desde donde se ve. Se espera a que la
      // tarjeta ya vaya en camino: si el toque llega antes de su primer cuadro,
      // sigue en su sitio de antes y no hay nada que deslizar (eso no es un salto).
      // (Se espera dentro de la página: waitForFunction evalúa texto y el CSP del sitio lo bloquea.)
      await page.evaluate(() => new Promise((listo) => {
        const enCamino = () => [...document.querySelectorAll("[data-mueve]")]
          .flatMap((nodo) => nodo.getAnimations())
          .every((viaje) => viaje.playState !== "running" || (viaje.currentTime ?? 0) >= 20);
        const mirar = () => (enCamino() ? listo() : requestAnimationFrame(mirar));
        mirar();
      }));
      sinSalto(await tocar(page, "Subir Avance de la deuda"), `${tag}: subir a medio camino`);
      await quieto(page, `${tag}: mover`);
      const barra = await lleva.locator(".s-arreglo-bar").boundingBox();
      assert.ok(barra.y >= 0 && barra.y + barra.height <= medida[1], `${tag}: los botones de la que moviste siguen a la vista`);

      // Hasta arriba: la flecha se apaga y el foco pasa a la otra.
      for (let i = 0; i < 25 && await page.getByRole("button", { name: "Subir Avance de la deuda" }).isEnabled(); i += 1) await tocar(page, "Subir Avance de la deuda");
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Bajar Avance de la deuda", `${tag}: en el borde queda la otra flecha`);
      await quieto(page, `${tag}: hasta arriba`);

      const quitar = await tocar(page, "Quitar Avance de la deuda de Hoy");
      sinSalto(quitar, `${tag}: quitar`);
      assert.equal(quitar.copias, 1, `${tag}: la quitada se despide`);
      assert.match(quitar.foco || "", /^Quitar .+ de Hoy$/, `${tag}: el foco pasa a la que ocupó su lugar`);
      await quieto(page, `${tag}: quitar`);
      await page.getByRole("button", { name: "Deshacer", exact: true }).click();
      await lleva.waitFor();
      await quieto(page, `${tag}: deshacer`);
      await page.getByRole("button", { name: "Listo", exact: true }).click();

      // En el editor, la lista se queda bajo el dedo aunque arriba cambien las tarjetas.
      await page.locator(".s-widgets-toggle").click();
      const fila = page.locator('[data-mueve="fila-deuda"]');
      await fila.evaluate((nodo) => nodo.scrollIntoView({ block: "center", behavior: "instant" }));
      const editor = (await cajas(page)).editor;
      sinSalto(await tocar(page, "Bajar Avance de la deuda"), `${tag}: editor`);
      await quieto(page, `${tag}: editor`);
      const despues = (await cajas(page)).editor;
      assert.ok(Math.abs(editor[1] - despues[1]) <= 2, `${tag}: el editor no se corre (${editor[1]} → ${despues[1]})`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${tag}: sin desborde`);
      assert.deepEqual(errores, [], `${tag}: errores`);
      await context.close();
    }
  }

  // Paneles de «Personalizar layout».
  {
    const { context, page, errores } = await open("/panorama", "actual", [1280, 900]);
    const raiz = page.locator('[data-page-layout="panorama"]');
    await raiz.locator(".pw-panel").first().waitFor();
    const altos = await raiz.locator('[data-panel="rooms"], [data-panel="actions"]').evaluateAll((nodos) => nodos.map((n) => n.getBoundingClientRect()).map(({ top, height }) => [Math.round(top), Math.round(height)]));
    assert.deepEqual(altos[0], altos[1], "panorama: dos paneles de una fila miden lo mismo");
    await raiz.getByRole("button", { name: "Personalizar layout" }).click();
    await raiz.locator('[data-panel="actions"]').evaluate((nodo) => { nodo.marca = true; });
    const mover = await tocar(page, "Mover Próximas acciones antes");
    sinSalto(mover, "panorama: mover");
    assert.equal(mover.foco, "Mover Próximas acciones antes", "panorama: el foco sigue en la flecha");
    assert.equal(await raiz.locator('[data-panel="actions"]').evaluate((nodo) => nodo.marca), true, "panorama: el panel es el mismo, no uno nuevo");
    await quieto(page, "panorama: mover");
    const quitar = await tocar(page, "Quitar Próximas acciones de la vista");
    assert.equal(quitar.copias, 1, "panorama: el quitado se despide");
    await quieto(page, "panorama: quitar");
    assert.deepEqual(errores, [], "panorama: errores");
    await context.close();
  }

  // El desplazamiento explícito, a diferencia del CSS, también respeta
  // «reducir movimiento». Mide la llamada y la posición al instante.
  for (const [daily, width, motion, textSize] of [
    ["actual", 320, "reduce", "200%"],
    ["v3", 390, "reduce", ""],
    ["v3", 430, "no-preference", ""],
  ]) {
    const { context, page, errores } = await open("/hoy", daily, [width,844], motion);
    try {
      if(textSize) await page.evaluate(size => {document.documentElement.style.fontSize=size;},textSize);
      const button = page.locator(".s-widgets-ordenar");
      await button.waitFor();
      const result = await button.evaluate(async el => {
        el.scrollIntoView({ block:"center", behavior:"instant" });
        const before=window.scrollY;
        const calls=[];
        const native=window.scrollTo;
        window.scrollTo=function(options,...rest) {
          calls.push(options);
          return native.call(this,options,...rest);
        };
        try {
          el.click();
          await Promise.resolve();
          return {before, after:window.scrollY, calls:calls.filter(x=>x?.top===0)};
        }finally{window.scrollTo=native;}
      });
      assert.ok(result.before>100,`ordenar ${width}: parte lejos del inicio`);
      const behavior=motion==="reduce"?"instant":"smooth";
      assert.equal(result.calls.at(-1)?.behavior,behavior,`ordenar ${width}: desplazamiento ${behavior}`);
      if(motion==="reduce") assert.equal(result.after,0,`ordenar ${width}: sin desplazamiento animado`);
      await page.locator(".s-arreglo").first().waitFor();
      assert.deepEqual(errores,[]);
      console.log("PASS ordenar widgets",daily,width,motion,textSize||"100%",JSON.stringify(result));
    } finally { await context.close(); }
  }

  // Reducir movimiento: mismo resultado, sin animar nada.
  {
    const { context, page } = await open("/hoy", "v3", [390, 844], "reduce");
    await page.locator(".s-widgets-ordenar").click();
    await page.locator('.s-arreglo[data-hoy-widget="deuda"]').waitFor();
    const quitar = await tocar(page, "Bajar Avance de la deuda");
    assert.deepEqual([quitar.viajes, quitar.copias, quitar.foco], [[], 0, "Bajar Avance de la deuda"], "reducir movimiento: al instante y con el foco en su sitio");
    assert.equal((await tocar(page, "Quitar Avance de la deuda de Hoy")).copias, 0, "reducir movimiento: sin copias");
    await context.close();
  }
  console.log("PASS widgets y paneles: acento, punto redondo, filas parejas y movimiento sin saltos");
} finally {
  await browser.close();
}
