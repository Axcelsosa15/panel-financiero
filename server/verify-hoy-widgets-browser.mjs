/**
 * Editar widgets de Hoy en navegador real (diseño de siempre y V3, teléfono
 * y computadora):
 *  - Sin preferencias, Hoy se ve como siempre y no hay catálogo agregado.
 *  - «+ Agregar» trae «Avance de la deuda» a Hoy, con su enlace a Deudas.
 *  - ↑ mueve el widget en el editor y en la pantalla, y se guarda al recargar.
 *  - «Ordenar en pantalla» (botón o mantener presionado): ↓ mueve la tarjeta,
 *    Quitar la saca y Deshacer la trae de vuelta.
 *  - «Volver al diseño de siempre» quita el catálogo y el orden.
 *  - Las tarjetas sin datos van en una línea que se abre; al ordenar se ven
 *    todas y, si pones el dato, la tarjeta vuelve a su sitio.
 *  - «Lo que toca ahora» enseña la deuda atrasada con su cifra y su enlace.
 *  - Ningún error de la página en todo el recorrido.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import seed from "./seed-data.json" with { type: "json" };
import { seedToModel } from "../src/clientStore.js";

const url = "http://127.0.0.1:4173/panel-financiero/#/hoy";
const key = "panel-financiero-model-v1";
const widgetsKey = "panel-financiero-hoy-widgets-v1";
const model = seedToModel(seed);

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, height, daily, hogar = model, added = null) {
  const movil = width < 700;
  const context = await browser.newContext({ viewport: { width, height }, isMobile: movil, hasTouch: movil, reducedMotion: "reduce" });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  await page.addInitScript(({ key, model, daily, added, widgetsKey }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    if (added) localStorage.setItem(widgetsKey, JSON.stringify({ hidden: [], added, order: [] }));
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
  }, { key, model: hogar, daily, added, widgetsKey });
  await page.goto(url);
  await page.locator(".s-widgets-toggle").waitFor();
  return { context, page, errores };
}

async function ordenEditor(page) {
  return page.locator('ul[aria-label="Tus widgets, en el orden de la pantalla"] .s-widget-row-label').allTextContents();
}

try {
  for (const daily of ["actual", "v3"]) {
    for (const [width, height] of [[390, 844], [1280, 900]]) {
      const tag = `${daily}-${width}`;
      const { context, page, errores } = await open(width, height, daily);

      assert.equal(await page.locator(".s-widget-catalogo").count(), 0, `${tag}: sin catálogo de entrada`);

      // Una sola cosa arriba, con la misma cifra que «Necesita atención».
      const toca = page.getByRole("region", { name: "Lo que toca ahora" });
      const cifraAlerta = await page.locator(".s-alerta.is-warn .s-senal-value").first().innerText();
      assert.equal(await toca.locator(".s-toca-cifra").innerText(), cifraAlerta, `${tag}: la cifra es la de la alerta`);
      assert.match(await toca.getByRole("link").getAttribute("href"), /#\/plan\/pasivos$/);
      assert.equal(await page.locator(".s-hoy-resumen > *").first().getAttribute("aria-labelledby"), "s-toca-title", `${tag}: abre la página`);

      // Las tarjetas vacías: una línea, y dentro qué falta con su enlace.
      const vacias = page.locator("details.s-vacias");
      assert.match(await vacias.locator("summary").innerText(), /^(Falta 1 dato|Faltan \d+ datos|Sin novedades)/, tag);
      assert.equal(await page.locator(".s-topes-vacios").count(), 0, `${tag}: sin tarjeta de topes vacía`);
      await vacias.locator("summary").click();
      for (const fila of await vacias.getByRole("listitem").all()) {
        const box = await fila.getByRole("link").boundingBox();
        assert.ok(box.height >= 44, `${tag}: enlace de ${box.height}px`);
      }
      const antesVacias = await vacias.getByRole("listitem").count();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag}: abierta no se desborda`);
      await vacias.locator("summary").click();

      await page.locator(".s-widgets-toggle").click();
      const panel = page.locator("#s-widgets-panel");
      await panel.waitFor();

      // Los dos widgets de hábitos se ofrecen en «Agregar widget».
      for (const name of ["En qué se va el mes", "A qué hora gastas"]) {
        assert.equal(await panel.getByRole("button", { name: `Agregar ${name} a Hoy` }).count(), 1, `${tag}: falta ${name} en el catálogo`);
      }

      // Agregar «Avance de la deuda».
      await panel.getByRole("button", { name: "Agregar Avance de la deuda a Hoy" }).click();
      const tarjeta = page.locator(".s-widget-catalogo.s-widget-deuda");
      await tarjeta.waitFor();
      // El título va en versalitas por CSS (s-eyebrow): innerText lo trae en mayúsculas.
      assert.match(await tarjeta.innerText(), /Avance de la deuda/i);
      assert.match(await tarjeta.innerText(), /\$21,235\.50/, `${tag}: mismo total que Deudas`);
      assert.ok(await tarjeta.getByRole("link", { name: "Ver tus deudas →" }).count(), `${tag}: falta el enlace a Deudas`);
      // Mini gráfica: barra de lo pagado, con su texto.
      assert.equal(await tarjeta.getByRole("img", { name: /Llevas pagado \d+% de lo que debías/ }).count(), 1, `${tag}: falta la gráfica de lo pagado`);
      assert.match(await tarjeta.locator(".s-cat-chart-cap").innerText(), /Pagado \$[\d,.]+ de \$22,350/);
      assert.equal(await panel.getByRole("button", { name: "Agregar Avance de la deuda a Hoy" }).count(), 0, `${tag}: ya no se ofrece`);

      // Subirlo un lugar en el editor.
      const antes = await ordenEditor(page);
      const i = antes.indexOf("Avance de la deuda");
      assert.ok(i > 0, `${tag}: el agregado sale en Tus widgets`);
      // Toques de 44px o más (AGENTS.md): flechas y filas del editor.
      for (const name of ["Subir Avance de la deuda", "Bajar Avance de la deuda"]) {
        const box = await panel.getByRole("button", { name }).boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, `${tag}: ${name} mide ${box.width}×${box.height}`);
      }
      await panel.getByRole("button", { name: "Subir Avance de la deuda" }).click();
      const despues = await ordenEditor(page);
      assert.equal(despues.indexOf("Avance de la deuda"), i - 1, `${tag}: ↑ lo sube un lugar`);

      // Una tarjeta agregada sin datos entra en la línea, no como tarjeta en blanco.
      await panel.getByRole("button", { name: "Agregar Colchón de emergencia a Hoy" }).click();
      assert.equal(await page.locator(".s-widget-colchon").count(), 0, `${tag}: sin fondo no hay tarjeta en blanco`);
      assert.equal(await vacias.locator("li").count(), antesVacias + 1, `${tag}: entra en la línea`);
      assert.equal(await vacias.locator("a", { hasText: "Ver en Metas" }).count(), 1);
      await panel.getByRole("button", { name: /^Colchón de emergencia: agregado/ }).click();
      assert.equal(await vacias.locator("li").count(), antesVacias, `${tag}: al quitarla sale de la línea`);

      // Se guarda en este aparato.
      const saved = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), widgetsKey));
      assert.deepEqual(saved.added, ["deuda"]);
      assert.ok(saved.order.length > 0);
      await page.screenshot({ path: `qa-screenshots/hoy-widgets-${tag}.png`, fullPage: true });
      // Se recarga desde arriba: si no, el panel vuelve al punto guardado hasta
      // 120 ms después (scrollRecarga.js) y el mouse presionaba fuera de la tarjeta.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.reload();
      await page.locator(".s-widget-catalogo.s-widget-deuda").waitFor();
      await page.evaluate(() => new Promise((listo) => requestAnimationFrame(() => requestAnimationFrame(listo))));

      // Ordenar en pantalla: Quitar deja Deshacer, y Deshacer la trae de vuelta.
      if (width >= 700) {
        // Mantener presionada la tarjeta entra al modo de ordenar.
        // La tarjeta queda abajo de la primera pantalla: el mouse solo llega a lo que se ve.
        const valor = page.locator(".s-widget-catalogo.s-widget-deuda .s-cat-value");
        await valor.scrollIntoViewIfNeeded();
        const box = await valor.boundingBox();
        const enTarjeta = await page.evaluate(({ x, y, width, height }) => Boolean(document.elementFromPoint(x + width / 2, y + height / 2)?.closest(".s-widget-deuda")), box);
        assert.ok(enTarjeta, `${tag}: el mouse no queda sobre la tarjeta: ${JSON.stringify(box)}`);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(800);
        await page.mouse.up();
      } else {
        await page.getByRole("button", { name: "Ordenar en pantalla" }).click();
      }
      const ordenando = page.getByRole("region", { name: "Ordenando Hoy" });
      await ordenando.waitFor();
      // Al ordenar se ven todas: también las que estaban en la línea.
      assert.equal(await vacias.count(), 0, `${tag}: ordenando no hay línea`);
      assert.equal(await page.locator('.s-arreglo[data-hoy-widget="proximo"]').count(), 1, `${tag}: Lo próximo se puede mover`);
      assert.equal(await toca.count(), 0, `${tag}: ordenando, sin «Lo que toca ahora»`);
      await page.getByRole("button", { name: "Quitar Avance de la deuda de Hoy" }).click();
      assert.equal(await page.locator(".s-widget-catalogo.s-widget-deuda").count(), 0, `${tag}: Quitar la saca de Hoy`);
      await page.locator(".s-widgets-undo").getByRole("button", { name: "Deshacer" }).click();
      await page.locator(".s-widget-catalogo.s-widget-deuda").waitFor();
      // ↓ en pantalla la baja un lugar entre lo que se ve.
      const enPantalla = () => page.locator(".s-arreglo").evaluateAll((nodes) => nodes.map((node) => node.dataset.hoyWidget));
      const antesBajar = await enPantalla();
      const iDeuda = antesBajar.indexOf("deuda");
      assert.ok(iDeuda >= 0 && iDeuda < antesBajar.length - 1, `${tag}: la deuda sale en el modo de ordenar`);
      await page.getByRole("button", { name: "Bajar Avance de la deuda" }).click();
      assert.equal((await enPantalla()).indexOf("deuda"), iDeuda + 1, `${tag}: ↓ en pantalla la baja`);
      await ordenando.getByRole("button", { name: "Listo" }).click();
      assert.equal(await page.locator(".s-arreglo").count(), 0, `${tag}: Listo sale del modo de ordenar`);
      assert.equal(await vacias.count(), 1, `${tag}: la línea vuelve`);

      // Con el dato puesto, la tarjeta vuelve sola.
      if (daily === "v3" && width < 700) {
        const conFondo = await open(width, height, daily, { ...model, settings: { ...model.settings, emergencyFund: 500 } }, ["colchon"]);
        await conFondo.page.locator(".s-widget-colchon .s-cat-value").waitFor();
        assert.match(await conFondo.page.locator(".s-widget-colchon .s-cat-value").innerText(), /\$500/);
        assert.equal(await conFondo.page.locator(".s-vacias li a", { hasText: "Ver en Metas" }).count(), 0);
        await conFondo.context.close();
      }

      // Volver al diseño de siempre.
      await page.locator(".s-widgets-toggle").click();
      await page.getByRole("button", { name: "Volver al diseño de siempre" }).click();
      assert.equal(await page.locator(".s-widget-catalogo").count(), 0, `${tag}: restablecer quita el catálogo`);
      const limpio = JSON.parse(await page.evaluate((k) => localStorage.getItem(k), widgetsKey));
      assert.deepEqual(limpio, { hidden: [], added: [], order: [] });

      assert.deepEqual(errores, [], `${tag}: errores de la página`);
      await context.close();
      console.log(`ok  editar widgets de Hoy (${tag})`);
    }
  }
} finally {
  await browser.close();
}
