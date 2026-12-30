/**
 * Que la pantalla no se congele ni pierda el sitio, con un mes de 360 filas:
 *  - Abrir el mes pinta primero lo que se ve; el resto llega solo y completo.
 *  - Recargar (también lo hace la actualización automática) vuelve al mismo punto.
 *  - Una visita nueva empieza arriba; volver atrás vuelve donde estabas.
 *  - Un enlace a un movimiento del final lo encuentra, aunque sea de otro mes.
 *  - Marcar y buscar siguen funcionando con filas que solo se repintan si cambian.
 *  - Cambiar de pestaña no borra la página: con la app ya abierta, la primera
 *    visita a cada una sale directa, sin el esqueleto gris de por medio.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { assertPreview, heavyModel } from "./verify-perf-model.mjs";

const base = "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const ROWS = 360;
const model = heavyModel(ROWS);
const ultimo = model.txns.at(-1);

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function open(hash, { viewport = { width: 390, height: 844 } } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    navigator.serviceWorker?.addEventListener("controllerchange", () => {
      window.antesDeLaCopia ??= performance.getEntriesByType("resource").map((item) => item.name);
    });
  }, { key, model });
  await page.goto(`${base}${hash}`);
  return { context, page, errores };
}
const y = (page) => page.evaluate(() => Math.round(scrollY));
/** Con locators y no waitForFunction: el CSP de la página no deja evaluar texto. */
async function filas(page, fila, listo, que) {
  let n = -1;
  for (let i = 0; i < 100; i += 1) {
    n = await page.locator(fila).count();
    if (listo(n)) return;
    await page.waitForTimeout(100);
  }
  assert.fail(`${que}: quedaron ${n} filas`);
}
const todas = (page, fila) => filas(page, fila, (n) => n >= ROWS, "llegan las 360");
const ninguna = (page, fila) => filas(page, fila, (n) => n === 0, "no queda ninguna");
/** El punto se da por bueno cuando deja de moverse. */
async function quieto(page) {
  let antes = -1;
  for (let i = 0; i < 40; i += 1) {
    const ahora = await y(page);
    if (ahora === antes) return ahora;
    antes = ahora;
    await page.waitForTimeout(250);
  }
  return antes;
}

try {
  await assertPreview(base);
  for (const [nombre, inicio, mes, fila, buscar] of [
    ["diario", "#/hoy", "#/plan/mes", ".s-mrow", ".s-mes-tools input[type=search]"],
    ["completo", "#/panorama", "#/mes", ".txn", "input[type=search]"],
  ]) {
    const { context, page, errores } = await open(inicio);
    await page.locator("h1").first().waitFor();

    // Primero lo visible: el primer grupo de filas no trae las 360.
    const primeras = await page.evaluate(({ mes, fila }) => new Promise((resolve) => {
      const observer = new MutationObserver(() => {
        const n = document.querySelectorAll(fila).length;
        if (n) { observer.disconnect(); resolve(n); }
      });
      observer.observe(document.body, { childList: true, subtree: true });
      location.hash = mes;
    }), { mes, fila });
    assert.ok(primeras < 100, `${nombre}: abre con lo que se ve (${primeras} filas), no con todo`);
    await todas(page, fila);

    // Marcar y buscar.
    await page.locator(`${fila} input[type=checkbox]`).first().check();
    await page.getByText(/^1 seleccionado/).first().waitFor();
    await page.locator(buscar).first().fill("zzz-nada");
    await ninguna(page, fila);
    await page.locator(buscar).first().fill("");
    await todas(page, fila);

    // Recargar vuelve al mismo punto.
    await page.evaluate(() => scrollTo({ top: 4000, behavior: "instant" }));
    const antes = await quieto(page);
    assert.ok(antes > 3000, `${nombre}: la prueba bajó de verdad (${antes})`);
    await page.reload();
    await todas(page, fila);
    const despues = await quieto(page);
    assert.ok(Math.abs(despues - antes) < 120, `${nombre}: recargar vuelve al mismo punto (${antes} → ${despues})`);

    // Otra pantalla empieza arriba; volver atrás regresa al punto.
    await page.evaluate((h) => { location.hash = h; }, inicio);
    await ninguna(page, fila);
    assert.equal(await quieto(page), 0, `${nombre}: una pantalla nueva empieza arriba`);
    await page.goBack();
    await todas(page, fila);
    const vuelta = await quieto(page);
    assert.ok(Math.abs(vuelta - antes) < 120, `${nombre}: volver atrás regresa al punto (${antes} → ${vuelta})`);
    assert.deepEqual(errores, [], `${nombre}: sin errores`);
    await context.close();

    // Las filas fuera de pantalla no se construyen: su alto estimado tiene que
    // ser el real, o la barra de desplazamiento da saltos.
    const alto = await open(mes);
    await todas(alto.page, fila);
    await quieto(alto.page);
    const [estimado, real] = await alto.page.evaluate(async (fila) => {
      const raiz = document.documentElement;
      const antes = raiz.scrollHeight;
      document.querySelectorAll(fila).forEach((n) => { n.style.contentVisibility = "visible"; });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return [antes, raiz.scrollHeight];
    }, fila);
    assert.ok(Math.abs(estimado - real) / real < 0.015, `${nombre}: alto estimado ${estimado}, real ${real}`);
    await alto.context.close();

    // Enlace directo a un movimiento del final.
    const directo = await open(`${mes}#mov-${ultimo.id}`);
    const destino = directo.page.locator(`#mov-${ultimo.id}`);
    await destino.waitFor();
    await quieto(directo.page);
    const caja = await destino.boundingBox();
    assert.ok(caja && caja.y > -10 && caja.y < 844, `${nombre}: el enlace a un movimiento lo deja a la vista (${caja?.y})`);

    // El mismo enlace con una búsqueda que lo escondía, ya dentro del mes.
    await directo.page.evaluate((h) => { location.hash = h; }, mes);
    await directo.page.locator(buscar).first().fill("zzz-nada");
    await ninguna(directo.page, fila);
    await directo.page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await directo.page.evaluate((h) => { location.hash = h; }, `${mes}#mov-${ultimo.id}`);
    await destino.waitFor();
    await quieto(directo.page);
    const otra = await destino.boundingBox();
    assert.ok(otra && otra.y > -10 && otra.y < 844, `${nombre}: con una búsqueda puesta, el enlace también llega (${otra?.y})`);
    await directo.context.close();
    console.log(`ok  ${nombre}: primeras ${primeras} filas, luego ${ROWS}; recarga ${antes} → ${despues}`);
  }
  console.log("PASS fluidez: el mes abre por partes y nada pierde su sitio");

  // La primera visita a una pestaña no parpadea. Sin precarga, cada página
  // enseñaba el esqueleto unos cuadros y el pie saltaba al centro de la pantalla.
  for (const [nombre, inicio, rutas] of [
    ["diario", "#/hoy", ["#/plan/mes", "#/plan/cheque", "#/metas/anual", "#/patrimonio/balance", "#/herramientas/ajustes", "#/plan/simulador"]],
    ["completo", "#/panorama", ["#/mes", "#/deudas", "#/cuentas", "#/anual", "#/simulador", "#/ajustes"]],
  ]) {
    const { context, page, errores } = await open(inicio, { viewport: { width: 1440, height: 900 } });
    await page.locator("h1").first().waitFor();
    const paginas = ["Mes", "Deudas", "Paycheck", "Anual", "Balance", "Ajustes", "Simulador", "Cuentas", "CentroAvisos"];
    let faltan = paginas;
    for (let i = 0; i < 100 && faltan.length; i += 1) {
      const traidos = await page.evaluate(() => performance.getEntriesByType("resource").map((item) => item.name));
      faltan = paginas.filter((pagina) => !traidos.some((url) => url.includes(`/assets/${pagina}-`) && url.endsWith(".js")));
      if (faltan.length) await page.waitForTimeout(100);
    }
    assert.deepEqual(faltan, [], `${nombre}: con la app en reposo se precargan las páginas`);
    // Adelantarlas antes le quitaría red a la copia que abre sin internet.
    if (nombre === "diario") {
      const antes = await page.evaluate(() => window.antesDeLaCopia);
      assert.ok(antes, "la copia para abrir sin internet llegó a tomar el control");
      assert.deepEqual(antes.filter((url) => paginas.some((pagina) => url.includes(`/assets/${pagina}-`))), [], "ninguna página se adelanta a la copia sin internet");
    }
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      window.esqueletos = [];
      new MutationObserver((cambios) => {
        for (const { addedNodes } of cambios) for (const nodo of addedNodes) {
          if (nodo.nodeType === 1 && (nodo.matches(".loading-skeleton") || nodo.querySelector(".loading-skeleton"))) window.esqueletos.push(location.hash);
        }
      }).observe(document.body, { childList: true, subtree: true });
    });
    for (const ruta of rutas) {
      await page.evaluate((h) => { location.hash = h; }, ruta);
      await page.waitForTimeout(300);
    }
    assert.deepEqual(await page.evaluate(() => window.esqueletos), [], `${nombre}: la primera visita no enseña el esqueleto`);
    assert.deepEqual(errores, []);
    await context.close();
    console.log(`ok  ${nombre}: ${rutas.length} pestañas nuevas sin parpadeo`);
  }

  // Filtrar no mueve ni los filtros ni el comienzo de la lista.
  // Un píxel de margen: el desplazamiento puede quedar en medio píxel.
  const igual = (a, b, que) => assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 1), `${que} (${b} → ${a})`);
  const plan = model.months.find((month) => month.kind === "plan") || model.months[0];
  const dia = `${plan.year}-${String(plan.month).padStart(2, "0")}-10`;
  const lugares = [
    ["Mes", "#/plan/mes", ROWS, ".s-mes-week"],
    ["Semana", `#/plan/mes/${plan.id}/semana/2`, ROWS / 4, ".s-mes-block"],
    ["Día", `#/plan/mes/${plan.id}/dia/${dia}`, model.txns.filter((txn) => txn.date === dia).length, ".s-mes-block"],
  ];
  for (const [lugar, ruta, cuantas, comienzo] of lugares) for (const width of [320, 390, 1440]) {
    const { context, page, errores } = await open(ruta, { viewport: { width, height: 844 } });
    await filas(page, ".s-mrow", (n) => n >= cuantas, `${lugar}: llegan las ${cuantas}`);
    await page.locator(".s-mes-tools").evaluate((node) => { node.scrollIntoView({ block: "start", behavior: "instant" }); scrollBy({ top: -120, behavior: "instant" }); });
    await quieto(page);
    // Contra el documento: Chrome compensa el scroll y escondería el salto.
    const alturas = () => page.evaluate((lista) => [".s-mes-filters", ".s-mes-select", `${lista}, .s-mes-ledger > p.s-muted`]
      .map((sel) => Math.round(document.querySelector(sel).getBoundingClientRect().top + scrollY)), comienzo);
    const antes = await alturas();
    const quitar = page.locator(".s-mes-ledger").getByRole("button", { name: "Quitar filtros" });
    const filtros = page.locator(".s-mes-filters button");
    for (let i = 1; i < await filtros.count(); i += 1) {
      await filtros.nth(i).click();
      await quitar.waitFor();
      igual(await alturas(), antes, `${lugar} ${width}px: «${await filtros.nth(i).textContent()}» no mueve la lista`);
    }
    assert.ok((await quitar.boundingBox()).height >= 44, `${lugar} ${width}px: «Quitar filtros» se toca bien`);
    await page.locator(".s-mes-ledger [role=status]").getByText(/^\d+ de \d+$/).waitFor();
    await quitar.click();
    await quitar.waitFor({ state: "detached" });
    igual(await alturas(), antes, `${lugar} ${width}px: quitar los filtros tampoco`);
    assert.deepEqual(errores, []);
    await context.close();
  }
} finally {
  await browser.close();
}
