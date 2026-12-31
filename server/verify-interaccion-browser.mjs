/**
 * Respuesta de la interfaz en navegador real, en todas las apariencias:
 *  - Todo botón y enlace a la vista cambia al tocarlo.
 *  - «Guardado», «Deshacer» y los errores se ven aunque la página esté
 *    deslizada, y no quedan tapados por la barra de abajo.
 *  - Borrar pregunta siempre; decir que no, no borra; Deshacer se encoge
 *    pero no desaparece.
 *  - Un botón que guarda dice que está ocupado sin cambiar de ancho.
 *  - En el teléfono, lo que se toca seguido mide 40 px, y agrandar la casilla
 *    de una fila no le quita toques al nombre.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { verifyUndoLayout } from "./undo-layout-checks.mjs";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
for (let i = 0; i < 5; i += 1) {
  raw.transactions.push({ monthLabel: month.label, week: 3, section: "variable", name: `Prueba ${i}`, date: today, amount: 10 + i, sortOrder: i });
}
raw.transactions.push({ monthLabel: month.label, week: 3, section: "fijo", name: "Luz QA", date: today, amount: 60, sortOrder: 9 });
raw.budget.push({ group: "fijo", name: "Renta QA", monthlyAmount: 600, dueDay: 20, sortOrder: 1 });
const model = seedToModel(raw);
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open({ width = 390, daily = "v3", full = "actual", vidrio = true, motion = "reduce" } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: motion, hasTouch: width < 700, isMobile: width < 700 });
  const page = await context.newPage();
  await page.clock.install({ time: new Date(`${today}T12:00:00`) });
  await page.addInitScript(({ key, model, daily, full, vidrio }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full }));
    if (vidrio) localStorage.setItem("panel-financiero-vidrio", "on");
  }, { key, model, daily, full, vidrio });
  return { context, page };
}
const txns = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.length, key);
const deslizar = (page) => page.evaluate(() => scrollTo({ top: 700, behavior: "instant" }));
/** Lo que falla de un aviso: fuera de la pantalla, tapado o encima de la barra. */
const problemas = (page, selector, barra) => page.evaluate(({ selector, barra }) => {
  const nodo = document.querySelector(selector);
  if (!nodo) return ["no está"];
  const r = nodo.getBoundingClientRect();
  const out = [];
  if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) out.push(`fuera de la pantalla: ${Math.round(r.top)}–${Math.round(r.bottom)}`);
  if (!nodo.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) out.push("algo lo tapa");
  const abajo = barra && document.querySelector(barra)?.getBoundingClientRect();
  if (abajo?.height && r.bottom > abajo.top) out.push("se monta en la barra de abajo");
  return out;
}, { selector, barra });

try {
  // 1. Todo contesta al tocar.
  const PROPS = ["scale", "opacity", "backgroundColor", "transform", "color"];
  for (const [nombre, opciones, rutas] of [
    ["diario Actual", { daily: "actual" }, ["/hoy", "/plan/movimientos", "/futuro/previstos", "/mas"]],
    ["diario V3", { daily: "v3" }, ["/hoy", "/plan/movimientos", "/plan/pasivos", "/herramientas/ajustes"]],
    ["completo Actual", { full: "actual" }, ["/panorama", "/mes", "/ajustes"]],
    ["completo Patrimonial", { full: "patrimonial" }, ["/inmersiva/hoy", "/panorama", "/mes"]],
  ]) {
    for (const motion of ["reduce", "no-preference"]) {
      const { context, page } = await open({ ...opciones, motion });
      const cdp = await context.newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      let total = 0;
      const mudos = [];
      for (const ruta of rutas) {
        await page.goto(`${base}${ruta}`);
        await page.locator(".s-view, .app-main main, .app-main .tower").first().waitFor();
        const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
        const { nodeIds } = await cdp.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: "button:not(:disabled):not(.pw-drag):not(.module-drag):not(.fm-drag-handle), a[href]" });
        for (const nodeId of nodeIds.slice(0, 45)) {
          const { object } = await cdp.send("DOM.resolveNode", { nodeId });
          // Destino final, no un fotograma a medias: se lee sin transición.
          const leer = async () => (await cdp.send("Runtime.callFunctionOn", {
            objectId: object.objectId, returnByValue: true,
            functionDeclaration: `function () { this.getAnimations().forEach((a) => a.finish()); const s = getComputedStyle(this); return { ancho: this.offsetWidth, quien: this.className || this.textContent, valor: ${JSON.stringify(PROPS)}.map((p) => s[p]).join("|") }; }`,
          })).result.value;
          await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["hover"] });
          const antes = await leer();
          if (!antes.ancho) continue;
          await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: ["hover", "active"] });
          const despues = await leer();
          await cdp.send("CSS.forcePseudoState", { nodeId, forcedPseudoClasses: [] });
          total += 1;
          if (antes.valor === despues.valor) mudos.push(`${ruta} ${antes.quien}`);
        }
      }
      assert.ok(total > 20, `${nombre}: solo se midieron ${total} controles`);
      assert.deepEqual(mudos, [], `${nombre} (${motion}): botones que no contestan`);
      await context.close();
    }
  }
  console.log("ok  todo botón y enlace medido contesta al tocar, con y sin movimiento");

  // 2. Guardar un gasto con la página deslizada, en teléfono.
  for (const daily of ["actual", "v3"]) {
    const { context, page } = await open({ daily });
    await page.goto(`${base}/hoy`);
    await page.locator(".s-txn-list").first().waitFor();
    await deslizar(page);
    await page.evaluate(() => {
      window.__ocupado = [];
      new MutationObserver((cambios) => cambios.forEach(({ target }) => {
        if (target.getAttribute("aria-busy") === "true") window.__ocupado.push({ ancho: target.offsetWidth, texto: target.textContent, opacidad: getComputedStyle(target).opacity });
      })).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["aria-busy"] });
    });
    await page.getByRole("button", { name: "Gasto rápido", exact: true }).click();
    const hoja = page.getByRole("dialog", { name: "Gasto rápido" });
    for (const tecla of ["1", "2"]) await hoja.locator(".s-keypad button", { hasText: tecla }).first().click();
    const boton = hoja.locator(".s-primary.s-wide");
    const ancho = await boton.evaluate((n) => n.offsetWidth);
    await boton.click();
    await hoja.waitFor({ state: "detached" });
    const ocupado = await page.evaluate(() => window.__ocupado);
    assert.ok(ocupado.length, "el botón dijo que estaba ocupado");
    assert.deepEqual({ ...ocupado[0] }, { ancho, texto: "Guardando…", opacidad: "1" }, "ocupado: mismo ancho, texto claro y sin apagarse");
    await page.locator(".s-saved-note").waitFor();
    assert.deepEqual(await problemas(page, ".s-saved-note", ".s-flows-bottom"), [], `${daily}: «Guardado» se ve con la página deslizada`);
    await page.screenshot({ path: `qa-screenshots/62-guardado-${daily}.png` });
    await page.clock.runFor(5200);
    await page.locator(".s-saved-note").waitFor({ state: "detached" });
    await context.close();
  }
  console.log("ok  «Guardado» sale a la vista, sobre la barra, y se va solo");

  // 3. Borrar: pregunta, respeta el no, y Deshacer se queda.
  {
    const { context, page } = await open();
    const preguntas = [];
    let respuesta = false;
    page.on("dialog", (dialog) => { preguntas.push(dialog.message()); return respuesta ? dialog.accept() : dialog.dismiss(); });
    await page.goto(`${base}/hoy`);
    const fila = page.locator(".s-txn-list li").filter({ hasText: "Prueba 3" }).first();
    await fila.getByRole("button").first().click();
    const antes = await txns(page);
    const quitar = fila.getByRole("button", { name: "Quitar", exact: true });
    await quitar.click();
    assert.equal(preguntas.length, 1, "quitar pregunta antes");
    assert.match(preguntas[0], /Prueba 3.*\$13/, "la pregunta dice qué se borra");
    assert.equal(await txns(page), antes, "decir que no, no borra");
    assert.ok(await quitar.isVisible(), "la fila sigue abierta tras decir que no");
    respuesta = true;
    await quitar.click();
    await page.locator(".s-undo:not(.s-saved-note)").waitFor();
    assert.equal(await txns(page), antes - 1);
    await deslizar(page);
    assert.deepEqual(await problemas(page, ".s-undo:not(.s-saved-note)", ".s-flows-bottom"), [], "Deshacer se ve con la página deslizada");
    await page.screenshot({ path: "qa-screenshots/63-deshacer.png" });
    await page.clock.runFor(12500);
    await page.locator(".aviso-corto").waitFor();
    assert.deepEqual(await problemas(page, ".aviso-corto", ".s-flows-bottom"), [], "encogido sigue a la vista");
    await page.locator(".aviso-corto").click();
    await page.getByRole("button", { name: "Deshacer", exact: true }).click();
    await page.getByText(/^Recuperaste /).waitFor();
    assert.equal(await txns(page), antes, "Deshacer devuelve el movimiento");
    await context.close();
  }
  {
    // Las otras bajas que antes no preguntaban.
    const { context, page } = await open();
    const preguntas = [];
    page.on("dialog", (dialog) => { preguntas.push(dialog.message()); return dialog.dismiss(); });
    await page.goto(`${base}/plan/presupuesto/completo`);
    const quitar = page.getByRole("button", { name: "Quitar Renta QA" });
    await quitar.click();
    assert.match(preguntas.pop(), /Renta QA/, "quitar una línea del presupuesto pregunta");
    assert.ok(await quitar.isVisible(), "y si dices que no, sigue");
    await context.close();
  }
  console.log("ok  borrar pregunta, respeta el no y Deshacer sigue a la vista");

  // 4. Panel completo y Patrimonial: deshacer y error a la vista.
  for (const full of ["actual", "patrimonial"]) {
    for (const width of [390, 1440]) {
      const label = `${full} ${width}px`;
      const { context, page } = await open({ full, width });
      page.on("dialog", (dialog) => dialog.accept());
      await page.goto(`${base}/mes`);
      await page.locator(".txn button.danger").first().waitFor();
      await page.evaluate(() => document.querySelector(".txn button.danger").click());
      await page.locator(".undo-bar").waitFor();
      await deslizar(page);
      assert.deepEqual(await problemas(page, ".undo-bar", ".im-mobile-dock"), [], `${label}: Deshacer a la vista`);
      await page.screenshot({ path: `qa-screenshots/64-deshacer-${full}-${width}.png` });
      // Un guardado que falla: el almacén no acepta la escritura.
      await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException("lleno", "QuotaExceededError"); }; });
      await page.locator(".undo-bar").getByRole("button", { name: "Deshacer", exact: true }).click();
      await page.locator(".avisos .error").waitFor();
      assert.deepEqual(await problemas(page, ".avisos .error"), [], `${label}: el error a la vista`);
      await page.clock.runFor(30000);
      assert.ok(await page.locator(".avisos .error").isVisible(), `${label}: el error no se va solo`);
      await page.screenshot({ path: `qa-screenshots/65-error-${full}-${width}.png` });
      await page.getByRole("button", { name: "Cerrar aviso" }).click();
      await page.locator(".avisos .error").waitFor({ state: "detached" });
      await context.close();
    }
  }
  console.log("ok  panel completo (Actual y Patrimonial): Deshacer y errores a la vista");

  // 5. Tamaño de toque en el teléfono.
  for (const daily of ["actual", "v3"]) {
    const { context, page } = await open({ daily, full: "patrimonial" });
    await page.goto(`${base}/plan/mes`);
    const fila = page.locator('.s-mrow[data-section="variable"]').first();
    await fila.waitFor();
    const centrar = async () => { await fila.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" })); await page.waitForTimeout(150); };
    await centrar();
    const casilla = fila.locator(".s-mrow-check input");
    const tocar = (x, y) => page.touchscreen.tap(x, y);
    // Al seleccionar aparece la barra de acciones y la fila se mueve: se mide antes de cada toque.
    const caja = () => fila.locator(".s-mrow-check").boundingBox();
    let c = await caja();
    await tocar(c.x - 6, c.y + c.height / 2);
    assert.ok(await casilla.isChecked(), `${daily}: tocar junto a la casilla la marca`);
    await centrar();
    c = await caja();
    await tocar(c.x + c.width / 2, c.y + c.height + 5);
    assert.ok(!(await casilla.isChecked()), `${daily}: también tocando justo debajo`);
    const nombre = fila.locator(".s-mrow-name input");
    await centrar();
    const n = await nombre.boundingBox();
    await tocar(n.x + 3, n.y + n.height / 2);
    assert.ok(!(await casilla.isChecked()), `${daily}: tocar el nombre no marca la fila`);
    assert.ok(await nombre.evaluate((el) => el === document.activeElement), `${daily}: tocar el nombre lo edita`);
    const pagado = page.locator('.s-mrow[data-section="fijo"] label.s-mrow-paid').first();
    await pagado.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await page.waitForTimeout(150);
    // 40 px de alto para el dedo aunque la fila no crezca.
    const alcance = await pagado.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.top - 6, r.bottom + 6].map((y) => el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    });
    assert.deepEqual(alcance, [true, true], `${daily}: «Pagado» se puede tocar por encima y por debajo`);
    for (const [ruta, sel] of [["/mes/1/semana/1", ".chip"], ["/rutina", "a.s-tag"], ...(daily === "v3" ? [["/presupuesto", ".im-context a"]] : [])]) {
      await page.goto(`${base}${ruta}`);
      await page.locator(sel).first().waitFor();
      const chicos = await page.locator(sel).evaluateAll((els) => els.filter((e) => e.offsetHeight < 40).map((e) => `${e.innerText} ${e.offsetHeight}`));
      assert.deepEqual(chicos, [], `${daily} ${ruta}: ${sel} mide al menos 40 px`);
    }
    await context.close();
  }
  console.log("ok  teléfono: casilla, filtros y pestañas fáciles de tocar");
  await verifyUndoLayout(browser, base.slice(0,-1), key);
} finally {
  await browser.close();
}
