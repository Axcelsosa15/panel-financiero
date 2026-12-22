/**
 * Vidrio flotante en navegador real: apagado por defecto, sobrevive a la
 * recarga, no escribe el hogar, no se sale de la pantalla ni corta nombres
 * (320–1440 px, sobre Actual y V3), y con «Reducir transparencia» es sólido.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const raw = initialData();
const month = raw.months[0];
const today = `${month.year}-${String(month.month).padStart(2, "0")}-15`;
const model = seedToModel(raw);
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(width, layout, vidrio) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.addInitScript(({ key, model, layout, vidrio }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    localStorage.setItem("panel-financiero-layout-version", layout);
    if (vidrio) localStorage.setItem("panel-financiero-vidrio", "on");
  }, { key, model, layout, vidrio });
  return { context, page };
}
const estilo = (page, selector) => page.locator(selector).evaluate((n) => {
  const s = getComputedStyle(n);
  return { filtro: s.backdropFilter, fondo: s.backgroundColor, imagen: s.backgroundImage, izquierda: Math.round(n.getBoundingClientRect().left) };
});

try {
  // Interruptor
  const { context, page } = await open(390, "actual", false);
  await page.goto(`${base}/herramientas/ajustes`);
  const grupo = page.getByRole("group", { name: "Vidrio flotante" });
  await grupo.waitFor();
  assert.equal((await estilo(page, ".s-flows-bottom")).izquierda, 0, "apagado por defecto: la barra sigue pegada");
  const hogar = await page.evaluate((k) => localStorage.getItem(k), key);
  await grupo.getByRole("button", { name: "Encendido" }).click();
  assert.equal((await estilo(page, ".s-flows-bottom")).izquierda, 10, "encendido: la barra flota");
  await page.reload();
  await grupo.waitFor();
  assert.equal(await grupo.getByRole("button", { name: "Encendido" }).getAttribute("aria-pressed"), "true", "se recuerda al recargar");
  assert.match((await estilo(page, ".s-flows-bottom")).filtro, /blur/, "la barra desenfoca lo de atrás");
  await grupo.getByRole("button", { name: "Apagado" }).click();
  assert.equal((await estilo(page, ".s-flows-bottom")).izquierda, 0, "se apaga con un toque");
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), hogar, "el vidrio no escribe el hogar");
  await context.close();

  for (const layout of ["actual", "v3"]) {
    for (const width of [320, 360, 390, 430, 768, 1440]) {
      const label = `${layout} ${width}px`;
      const { context, page } = await open(width, layout, true);
      for (const route of ["/hoy", "/plan/movimientos", "/plan/pasivos", "/mas"]) {
        await page.goto(`${base}${route}`);
        await page.locator(".s-view").waitFor();
        const fallos = await page.evaluate(() => {
          const out = [];
          if (document.documentElement.scrollWidth > innerWidth + 2) out.push("se sale de la pantalla");
          for (const n of document.querySelectorAll(".s-flows-bottom .s-flow-label"))
            if (n.offsetWidth && n.scrollWidth > n.clientWidth + 1) out.push(`nombre cortado: ${n.textContent}`);
          const barra = document.querySelector(".s-top-inner");
          const piezas = [...barra.children].map((n) => n.getBoundingClientRect()).filter((r) => r.width).sort((a, b) => a.left - b.left);
          piezas.forEach((r, i) => {
            if (r.right > innerWidth + 1) out.push("cabecera fuera del borde");
            if (i && r.left < piezas[i - 1].right - 1) out.push("cabecera encimada");
          });
          return out;
        });
        assert.deepEqual(fallos, [], `${label} ${route}`);
      }
      if (width <= 760) {
        // Al fondo de la página, la barra flotante no tapa el pie.
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        const tapado = await page.evaluate(() => {
          const pie = document.querySelector(".s-foot").getBoundingClientRect();
          return pie.bottom > document.querySelector(".s-flows-bottom").getBoundingClientRect().top;
        });
        assert.equal(tapado, false, `${label}: la barra no tapa el pie`);
        await page.goto(`${base}/hoy`);
        await page.getByRole("button", { name: "Gasto rápido", exact: true }).click();
        await page.getByRole("dialog", { name: "Gasto rápido" }).waitFor();
        assert.match((await estilo(page, ".s-sheet")).filtro, /blur/, `${label}: la hoja es de vidrio`);
        await page.keyboard.press("Escape");
      }
      if (width === 1440 && layout === "v3") {
        assert.equal((await estilo(page, ".s-flows-top")).izquierda, 0, "el rail de V3 sigue pegado a la izquierda");
      }
      if (width === 390 || width === 1440) {
        await page.goto(`${base}/hoy`);
        await page.locator(".s-hoy-resumen, .s-stack").first().waitFor();
        await page.evaluate(() => scrollTo(0, 230));
        await page.screenshot({ path: `qa-screenshots/60-vidrio-${layout}-${width}.png` });
      }
      await context.close();
    }
  }

  // Accesibilidad: el sistema pide menos transparencia
  const solido = await open(390, "v3", true);
  const cdp = await solido.context.newCDPSession(solido.page);
  await cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-transparency", value: "reduce" }] });
  await solido.page.goto(`${base}/hoy`);
  await solido.page.locator(".s-view").waitFor();
  const barra = await estilo(solido.page, ".s-flows-bottom");
  assert.equal(barra.filtro, "none", "Reducir transparencia quita el desenfoque");
  assert.equal(barra.fondo, "rgb(251, 252, 248)", "Reducir transparencia deja fondo sólido");
  console.log("ok  vidrio flotante: interruptor, 6 anchos × 2 diseños, hojas y Reducir transparencia");
} finally {
  await browser.close();
}
