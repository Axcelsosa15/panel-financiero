/**
 * Fondo Relieve en navegador real: dibuja, se mueve, se detiene, se apaga y,
 * si el dispositivo no puede, queda el fondo de siempre. Y lo que más importa:
 * ningún texto del modo diario queda sobre las curvas sin veladura, y con ella
 * conserva 4.5:1 contra el píxel más oscuro que el fondo llegó a pintar.
 *
 * CI no tiene GPU y Relieve se niega a dibujar por software, así que aquí se
 * le quita esa condición (`forzar`). No mide batería ni la GPU de un teléfono.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { FLOWS, FULL_VIEWS } from "../src/simple/routes.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
for (let i = 0; i < 5; i += 1) {
  raw.transactions.push({ monthLabel: month.label, week: 3, section: "variable", name: `Prueba ${i}`, date: today, amount: 10 + i, sortOrder: i });
}
raw.budget.push({ group: "fijo", name: "Renta QA", monthlyAmount: 600, dueDay: 20, sortOrder: 1 });
const model = seedToModel(raw);
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_BIN || undefined,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
await mkdir("qa-screenshots", { recursive: true });

// Relieve viene apagado de inicio (un solo aspecto, 25 dic): las pruebas del dibujo lo encienden; `relieve: null` deja el de inicio.
async function open({ width = 390, daily = "actual", vidrio = true, motion = "reduce", contrast = "no-preference", webgl = "forzar", horaFija = true, relieve = "relieve" } = {}) {
  const movil = width < 700;
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: motion, contrast, isMobile: movil, hasTouch: movil });
  const page = await context.newPage();
  page.on("pageerror", (error) => { throw error; });
  // La hora fija también controla los temporizadores; quien mide pausas en tiempo real la apaga.
  if (horaFija) await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.addInitScript(({ key, model, daily, vidrio, webgl, relieve }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    if (relieve && !localStorage.getItem("panel-financiero-fondo")) localStorage.setItem("panel-financiero-fondo", relieve);
    localStorage.setItem("panel-financiero-layout-version", daily);
    localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    if (vidrio) localStorage.setItem("panel-financiero-vidrio", "on");
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (tipo, opciones) {
      if (tipo !== "webgl2") return original.call(this, tipo, opciones);
      if (webgl === "no") return null;
      const gl = original.call(this, tipo, { ...opciones, preserveDrawingBuffer: true, failIfMajorPerformanceCaveat: false });
      if (webgl === "forzar") {
        const leer = gl.getParameter.bind(gl);
        const nombre = gl.getExtension("WEBGL_debug_renderer_info")?.UNMASKED_RENDERER_WEBGL;
        gl.getParameter = (que) => (que === nombre || que === gl.RENDERER ? "GPU de prueba" : leer(que));
      }
      window.__cuadros = 0;
      const pintar = gl.drawArrays.bind(gl);
      gl.drawArrays = (...args) => { window.__cuadros += 1; pintar(...args); };
      window.__perder = gl.getExtension("WEBGL_lose_context");
      return gl;
    };
  }, { key, model, daily, vidrio, webgl, relieve });
  return { context, page };
}
const listo = (page) => page.locator("html[data-relieve]").waitFor({ timeout: 15000 });
const fondo = (page) => page.locator(".simple").evaluate((n) => getComputedStyle(n).backgroundColor);
const cuadros = (page) => page.evaluate(() => window.__cuadros);
/** Espera a que se dibujen más de `n` cuadros. Sin waitForFunction: la CSP de la app no deja evaluar texto. */
async function dibuja(page, n) {
  for (let i = 0; i < 150; i += 1) {
    if (await cuadros(page) > n) return;
    await page.waitForTimeout(100);
  }
  assert.fail(`el fondo no pasó de ${n} cuadros`);
}
const luz = (rgb) => rgb.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contraste = (a, b) => { const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

/** Texto a la vista sin nada opaco detrás, y veladuras puestas dentro de una tarjeta. */
const revisarTexto = (page) => page.evaluate(() => {
  const numeros = (color) => (color.match(/[\d.]+/g) || []).map(Number);
  const alfa = (color) => numeros(color)[3] ?? 1;
  const desnudos = [];
  const velados = [];
  const paseo = document.createTreeWalker(document.querySelector(".simple"), NodeFilter.SHOW_TEXT);
  while (paseo.nextNode()) {
    const nodo = paseo.currentNode;
    const padre = nodo.parentElement;
    if (!nodo.data.trim() || padre.closest(".s-top") || !padre.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const rango = document.createRange();
    rango.selectNode(nodo);
    const caja = rango.getBoundingClientRect();
    if (caja.width < 2 || caja.height < 2) continue;
    let velo = null;
    let tapado = false;
    for (let n = padre; n && !n.matches(".simple"); n = n.parentElement) {
      const s = getComputedStyle(n);
      if (!velo && s.getPropertyValue("--velo") && s.backgroundColor === "rgba(243, 244, 239, 0.82)") { velo = numeros(s.backgroundColor); continue; }
      if (alfa(s.backgroundColor) >= 0.85 || s.backgroundImage !== "none") { tapado = true; break; }
    }
    const texto = `«${nodo.data.trim().slice(0, 40)}» (${padre.tagName.toLowerCase()}.${padre.className})`;
    if (!tapado && !velo) desnudos.push(texto);
    if (!tapado && velo) velados.push({ texto, color: numeros(getComputedStyle(padre).color), velo });
  }
  // El velo sobre una tarjeta blanca se vería como una mancha.
  const manchas = [...document.querySelectorAll(".s-card *")].filter((n) => getComputedStyle(n).backgroundColor === "rgba(243, 244, 239, 0.82)").map((n) => n.className);
  return { desnudos, velados, manchas, ancho: document.documentElement.scrollWidth - innerWidth };
});

/** Color del píxel con menos luz del lienzo. */
const masOscuro = (page) => page.evaluate(() => {
  const lienzo = document.querySelector(".s-relieve");
  const copia = document.createElement("canvas");
  copia.width = lienzo.width;
  copia.height = lienzo.height;
  const ctx = copia.getContext("2d");
  ctx.drawImage(lienzo, 0, 0);
  const { data } = ctx.getImageData(0, 0, copia.width, copia.height);
  let peor = [255, 255, 255];
  const colores = new Set();
  for (let i = 0; i < data.length; i += 4) {
    colores.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
    if (data[i] + 2 * data[i + 1] + data[i + 2] < peor[0] + 2 * peor[1] + peor[2]) peor = [data[i], data[i + 1], data[i + 2]];
  }
  return { peor, colores: colores.size };
});

async function interruptor() {
  const { context, page } = await open({ relieve: null });
  await page.goto(`${base}/herramientas/ajustes`);
  const grupo = page.getByRole("group", { name: "Fondo Relieve" });
  // Vive en la sección «Clásico» de Ajustes.
  assert.equal(await page.locator(".s-clasico").getByRole("group", { name: "Fondo Relieve" }).count(), 1, "Relieve está en Clásico");
  await grupo.waitFor();
  const hogar = await page.evaluate((k) => localStorage.getItem(k), key);
  assert.equal(await page.locator("html[data-relieve]").count(), 0, "apagado de inicio: un solo aspecto");
  assert.equal(await fondo(page), "rgb(243, 244, 239)", "apagado de inicio: el fondo de siempre");
  assert.equal(await grupo.getByRole("button", { name: "Apagado" }).getAttribute("aria-pressed"), "true", "apagado de inicio en el interruptor");
  await grupo.getByRole("button", { name: "Encendido" }).click();
  await listo(page);
  assert.equal(await fondo(page), "rgba(0, 0, 0, 0)", "encendido: deja ver el lienzo");
  await grupo.getByRole("button", { name: "Apagado" }).click();
  assert.equal(await page.locator(".s-relieve").count(), 0, "apagado: sin lienzo");
  assert.equal(await fondo(page), "rgb(243, 244, 239)", "apagado: el fondo de siempre");
  await page.reload();
  await grupo.waitFor();
  assert.equal(await grupo.getByRole("button", { name: "Apagado" }).getAttribute("aria-pressed"), "true", "se recuerda al recargar");
  await grupo.getByRole("button", { name: "Encendido" }).click();
  await listo(page);
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), hogar, "no escribe el hogar");
  // El panel completo no lo lleva: al salir no queda marca.
  await page.goto(`${base}/panorama`);
  await page.locator(".wrap").waitFor();
  assert.equal(await page.locator("html[data-relieve]").count(), 0, "el panel completo sigue igual");
  await context.close();
}

async function movimiento() {
  const { context, page } = await open({ motion: "no-preference" });
  await page.goto(`${base}/hoy`);
  await listo(page);
  const antes = await cuadros(page);
  await dibuja(page, antes + 3);
  const tapar = (oculto) => page.evaluate((valor) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => valor });
    document.dispatchEvent(new Event("visibilitychange"));
  }, oculto);
  await tapar(true);
  const pausa = await cuadros(page);
  await page.waitForTimeout(500);
  assert.equal(await cuadros(page), pausa, "con la app oculta no dibuja");
  await tapar(false);
  await dibuja(page, pausa + 1);
  // El sistema puede quitar la GPU (memoria, volver de otra app).
  await page.evaluate(() => window.__perder.loseContext());
  await page.locator("html:not([data-relieve])").waitFor();
  assert.equal(await fondo(page), "rgb(243, 244, 239)", "sin GPU: el fondo de siempre, no un hueco");
  await page.evaluate(() => window.__perder.restoreContext());
  await listo(page);
  await context.close();
}

/** Mientras deslizas no se redibuja: la GPU queda libre para el desplazamiento; al soltar sigue. */
async function alDeslizar() {
  const { context, page } = await open({ motion: "no-preference", horaFija: false });
  await page.goto(`${base}/hoy`);
  await listo(page);
  await dibuja(page, (await cuadros(page)) + 3);
  // Lo que dibuja sin tocar nada en el mismo rato: la vara contra la que se mide.
  let antes = await cuadros(page);
  let desde = Date.now();
  await page.waitForTimeout(800);
  const sinTocar = (await cuadros(page) - antes) / (Date.now() - desde);
  await page.mouse.move(195, 500);
  await page.mouse.wheel(0, 60);
  await page.waitForTimeout(60);
  antes = await cuadros(page);
  desde = Date.now();
  for (let i = 0; i < 10; i += 1) {
    await page.mouse.wheel(0, i % 2 ? -60 : 60);
    await page.waitForTimeout(60);
  }
  const deslizando = await cuadros(page) - antes;
  const esperados = sinTocar * (Date.now() - desde);
  assert.ok(esperados >= 4, `sin tocar dibuja muy poco para medir (${esperados.toFixed(1)} cuadros)`);
  // Un cuadro de margen: con la GPU por software, CI a veces tarda más que la pausa entre dos giros de rueda.
  assert.ok(deslizando <= 1, `mientras deslizas el fondo no se redibuja: ${deslizando} cuadros (sin tocar, ${esperados.toFixed(0)})`);
  await dibuja(page, antes + deslizando + 2);
  await context.close();
}

async function quieto() {
  for (const opciones of [{ motion: "reduce" }, { motion: "no-preference", contrast: "more" }]) {
    const { context, page } = await open(opciones);
    await page.goto(`${base}/hoy`);
    await listo(page);
    await page.waitForTimeout(300);
    const antes = await cuadros(page);
    await page.waitForTimeout(500);
    assert.equal(await cuadros(page), antes, `${JSON.stringify(opciones)}: no se anima`);
    if (opciones.contrast) assert.equal(await fondo(page), "rgb(243, 244, 239)", "más contraste: fondo liso");
    await context.close();
  }
}

/** Sin WebGL, y con WebGL pero dibujado por la CPU (como en CI). */
async function sinSoporte(webgl) {
  const { context, page } = await open({ webgl });
  await page.goto(`${base}/herramientas/ajustes`);
  await page.getByText("Este dispositivo no puede dibujarlo").waitFor();
  assert.equal(await page.locator("html[data-relieve]").count(), 0);
  assert.equal(await fondo(page), "rgb(243, 244, 239)", `${webgl}: queda el fondo de siempre`);
  await context.close();
}

/**
 * El lienzo se va justo cuando vence su espera de arranque. React suelta el ref
 * al quitarlo y limpia los efectos un poco después; en ese hueco el arranque
 * todavía corre. Aquí se retienen las esperas de 200 ms y se disparan en el hueco.
 */
async function seVaAlEmpezar() {
  const { context, page } = await open();
  await page.addInitScript(() => {
    const retenidas = new Map();
    const poner = window.setTimeout;
    const quitar = window.clearTimeout;
    let ultima = 1e9;
    window.setTimeout = (fn, ms, ...args) => {
      if (ms !== 200) return poner(fn, ms, ...args);
      retenidas.set(ultima += 1, () => fn(...args));
      return ultima;
    };
    window.clearTimeout = (id) => { if (!retenidas.delete(id)) quitar(id); };
    window.__retenidas = () => retenidas.size;
    window.__disparadas = 0;
    window.__fallos = [];
    let estaba = false;
    new MutationObserver(() => {
      const esta = Boolean(document.querySelector(".s-relieve"));
      if (estaba && !esta) {
        for (const [id, fn] of [...retenidas]) {
          retenidas.delete(id);
          window.__disparadas += 1;
          try { fn(); } catch (error) { window.__fallos.push(String(error)); }
        }
      }
      estaba = esta;
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto(`${base}/hoy`);
  await page.locator(".s-relieve").waitFor({ state: "attached" });
  for (let i = 0; i < 100 && !(await page.evaluate(() => window.__retenidas())); i += 1) await page.waitForTimeout(50);
  // El borde de errores quita toda la pantalla, como en verify-errores-browser.mjs.
  await page.evaluate(() => window.dispatchEvent(new Event("panel-financiero:probar-error")));
  await page.getByRole("heading", { name: "Esta pantalla tuvo un error" }).waitFor();
  const { disparadas, fallos } = await page.evaluate(() => ({ disparadas: window.__disparadas, fallos: window.__fallos }));
  assert.ok(disparadas > 0, "la espera de arranque venció con el lienzo ya fuera");
  assert.deepEqual(fallos, [], "sin lienzo no arranca ni falla");
  assert.equal(await page.locator("html[data-relieve]").count(), 0, "sin lienzo no queda marca");
  await context.close();
}

async function texto(daily, width, vidrio) {
  const { context, page } = await open({ daily, width, vidrio });
  const rutas = [...new Set([...FLOWS.flatMap((flow) => flow.tabs.map((tab) => tab.path)), ...FULL_VIEWS.map((view) => view.path), "/mas"])];
  let peor = null;
  let medidos = 0;
  for (const ruta of rutas) {
    const label = `${daily} ${width}px ${ruta}`;
    await page.goto(`${base}${ruta}`);
    const vista = page.locator(".s-view");
    await vista.waitFor();
    // El marco puede estar listo mientras la página diferida aún muestra su
    // esqueleto. La auditoría de contraste mide contenido real, no el
    // anuncio sr-only de carga. No reduce ninguna comprobación de texto.
    await vista.locator(".loading-skeleton").waitFor({state:"detached",timeout:15000});
    assert.ok((await vista.innerText()).trim(), `${label}: contenido real montado`);
    await listo(page);
    if (!peor) {
      const lienzo = await masOscuro(page);
      assert.ok(lienzo.colores > 200, `${label}: el lienzo tiene dibujo (${lienzo.colores} colores)`);
      peor = lienzo.peor;
    }
    const { desnudos, velados, manchas, ancho } = await revisarTexto(page);
    assert.deepEqual(desnudos, [], `${label}: texto sobre las curvas sin veladura (agrégalo en relieve.css)`);
    assert.deepEqual(manchas, [], `${label}: veladura dentro de una tarjeta`);
    assert.ok(ancho <= 2, `${label}: se sale ${ancho} px`);
    for (const { texto: que, color, velo } of velados) {
      const detras = peor.map((v, i) => velo[i] * velo[3] + v * (1 - velo[3]));
      const razon = contraste(color, detras);
      assert.ok(razon >= 4.5, `${label}: ${que} queda en ${razon.toFixed(2)}:1`);
      medidos += 1;
    }
    if (ruta === "/hoy") await page.screenshot({ path: `qa-screenshots/70-relieve-${daily}-${width}.png` });
  }
  assert.ok(medidos > rutas.length, `${daily} ${width}px: solo se midieron ${medidos} textos`);
  await context.close();
}

try {
  await Promise.all([interruptor(), movimiento(), quieto(), sinSoporte("no"), sinSoporte("software"), seVaAlEmpezar()]);
  console.log("ok  relieve: interruptor, movimiento, pausa, GPU perdida, quieto, sin WebGL y lienzo que se va al empezar");
  // Sola: con otras páginas dibujando a la vez, los tiempos de la pausa no se miden bien.
  await alDeslizar();
  console.log("ok  relieve: mientras deslizas no se redibuja, y al soltar sigue");
  await Promise.all([["actual", 390, true], ["v3", 390, true], ["actual", 1280, false], ["v3", 1280, false]].map((caso) => texto(...caso)));
  console.log("ok  relieve: todo texto suelto del modo diario lleva veladura y conserva 4.5:1");
} finally {
  await browser.close();
}
