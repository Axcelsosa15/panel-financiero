/** Gráficos centrales en pantallas reales: eje Y dentro del lienzo, <desc>,
 * inspección táctil y de teclado con valores, y cero errores de consola.
 * Fija en navegador los arreglos P0/P1 de la auditoría de gráficos.
 * La matemática pura vive en server/verify-graficos.js.
 * Cubre también los dos usos que las rondas P0/P1/P2 solo midieron por
 * harness: PatrimonialOverview (Panorama en modo patrimonial, con su línea
 * de cero ≥3.5:1) y SimuladorEscenarios (con escenario sembrado y Cheque
 * completo). Ambas vistas solo aparecen con esas semillas. */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = process.env.BASE_URL || "http://127.0.0.1:4173/panel-financiero/";
const key = "panel-financiero-model-v1";
const now = new Date("2026-12-24T12:00:00-05:00");
const model = seedToModel(initialData(now));
const monthNames = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
model.months = monthNames.map((name, index) => ({
  id: index + 1, year: 2026, month: index + 1, label: `${name} 2026`, kind: "plan", sortOrder: index + 1,
}));
model.settings.monthChoice = "Dic 2026";
model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 5000, sortOrder: 1 }];
model.txns = [];
monthNames.forEach((name, index) => {
  const monthId = index + 1;
  const date = `2026-${String(index + 1).padStart(2, "0")}-05`;
  model.txns.push(
    { id: index * 3 + 1, monthId, week: 1, section: "ingreso", amount: 3200 + index * 100, date, accountId: 1, name: "Ingreso QA", sortOrder: 1 },
    { id: index * 3 + 2, monthId, week: 2, section: "variable", amount: 2100 + index * 50, date, accountId: 1, name: "Gasto QA", sortOrder: 2 },
    { id: index * 3 + 3, monthId, week: 3, section: "fijo", amount: 400, date, accountId: 1, name: "Fijo QA", sortOrder: 3 },
  );
});
model.debts = [{ id: 1, name: "Tarjeta QA", currentBalance: 8000, apr: 24, minPayment: 200, dueDay: 15, sortOrder: 1 }];

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const width of [320, 390, 430, 1280]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: "block", timezoneId: "America/New_York" });
    await context.route("**/*", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.addInitScript(({ model: payload, storageKey }) => {
      if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(payload));
    }, { model, storageKey: key });

    let chartsSeen = 0;
    for (const route of ["#/anual", "#/balance", "#/simulador"]) {
      await page.goto(base + route, { waitUntil: "domcontentloaded" });
      await page.waitForTimeout(900);
      const charts = await page.evaluate(() => [...document.querySelectorAll("svg.chart")].map((svg) => {
        const rect = svg.getBoundingClientRect();
        const viewBox = svg.viewBox.baseVal;
        const scaleX = viewBox.width / rect.width;
        const ticks = [...svg.querySelectorAll("text.tick")].slice(0, 12).map((text) => {
          const box = text.getBoundingClientRect();
          return { text: text.textContent, left: (box.left - rect.left) * scaleX };
        });
        const gridlines = [...svg.querySelectorAll("line.gridline")];
        const firstGridX = gridlines.length ? Number(gridlines[0].getAttribute("x1")) : null;
        return {
          viewBoxWidth: viewBox.width,
          renderedWidth: rect.width,
          desc: svg.querySelector("desc")?.textContent || "",
          ticks,
          padRatio: firstGridX != null ? firstGridX / viewBox.width : null,
          hitCount: svg.querySelectorAll(".chart-hit").length,
          titleCount: svg.querySelectorAll(".chart-hit title").length,
          minorTicks: svg.querySelectorAll(".chart-minor-tick").length,
        };
      }));
      chartsSeen += charts.length;
      for (const chart of charts) {
        assert.ok(chart.desc.length > 20, `${route} @${width}: el gráfico no trae <desc> con valores`);
        assert.ok(chart.padRatio != null && chart.padRatio <= 0.285, `${route} @${width}: pad.l/viewBox=${chart.padRatio} supera el 28%`);
        for (const tick of chart.ticks) {
          assert.ok(tick.left >= -1, `${route} @${width}: tick «${tick.text}» fuera del lienzo (x=${tick.left})`);
        }
        assert.ok(chart.hitCount > 0, `${route} @${width}: sin áreas de acierto para inspección`);
        assert.equal(chart.titleCount, chart.hitCount, `${route} @${width}: hay puntos de acierto sin <title>`);
        assert.ok(Math.abs(chart.viewBoxWidth - chart.renderedWidth) <= 24, `${route} @${width}: viewBox ${chart.viewBoxWidth} no coincide con el ancho renderizado ${chart.renderedWidth} (salto de primer render)`);
      }
      const sparks = await page.evaluate(() => [...document.querySelectorAll("svg.sparkline")].map((svg) => svg.querySelector("desc")?.textContent || ""));
      for (const desc of sparks) assert.ok(desc.length > 10, `${route} @${width}: sparkline sin <desc>`);
      if (route === "#/balance") {
        // P2-9: punto final en toda sparkline y color por significado en los
        // KPI de Balance (flujo = primario, deuda = negativo de la paleta).
        const kpiSparks = await page.evaluate(() => [...document.querySelectorAll("svg.sparkline")].map((svg) => ({
          label: svg.getAttribute("aria-label") || "",
          stroke: svg.querySelector("polyline")?.getAttribute("stroke") || "",
          endR: svg.querySelector(".spark-end")?.getAttribute("r") || null,
        })));
        assert.ok(kpiSparks.length >= 2, `@${width}: Balance sin las sparklines de KPI`);
        for (const spark of kpiSparks) {
          assert.equal(spark.endR, "3", `@${width}: sparkline «${spark.label}» sin punto final r=3`);
        }
        const flow = kpiSparks.find((spark) => spark.label === "Flujo neto por mes");
        const debt = kpiSparks.find((spark) => spark.label === "Tendencia de deuda (estrategia)");
        assert.ok(flow && debt, `@${width}: faltan las sparklines de flujo o de deuda en Balance`);
        assert.equal(flow.stroke.toLowerCase(), "#213b32", `@${width}: el flujo no usa el primario (${flow.stroke})`);
        assert.equal(debt.stroke.toLowerCase(), "#b3261e", `@${width}: la deuda no usa el token negativo (${debt.stroke})`);
      }
    }
    assert.ok(chartsSeen >= 2, `muy pocos gráficos LineChart en pantallas reales @${width}: ${chartsSeen}`);

    // Inspección táctil y de teclado sobre el primer gráfico de Anual.
    await page.goto(base + "#/anual", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(900);
    const chart = page.locator("svg.chart").first();
    await chart.waitFor();
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.5);
    await page.waitForTimeout(250);
    const tapText = await chart.evaluate((svg) => svg.querySelector(".chart-inspect-text")?.textContent || "");
    assert.match(tapText, /\$[\d.,]+/, `la inspección al tocar no muestra un valor: «${tapText}»`);
    const tapBounds = await chart.evaluate((svg) => {
      const rect = svg.querySelector(".chart-inspect-box")?.getBoundingClientRect();
      const own = svg.getBoundingClientRect();
      return rect ? { left: rect.left - own.left, right: rect.right - own.left, width: own.width } : null;
    });
    assert.ok(tapBounds && tapBounds.left >= -1 && tapBounds.right <= tapBounds.width + 1, "la etiqueta de inspección se sale del gráfico");
    await chart.focus();
    await page.keyboard.press("End");
    await page.waitForTimeout(150);
    const keyText = await chart.evaluate((svg) => svg.querySelector(".chart-inspect-text")?.textContent || "");
    assert.match(keyText, /\$[\d.,]+/, `la inspección con teclado no muestra un valor: «${keyText}»`);
    assert.deepEqual(errors, [], `errores de consola @${width}: ${errors.join(" | ")}`);
    await context.close();
  }

  // Los dos usos nunca medidos en pantalla real por las rondas anteriores.
  // Semillas de aparato: vista patrimonial activa, Cheque completo en los
  // ajustes del modelo y un escenario guardado del Simulador. Un mes con
  // flujo negativo para que la línea de cero exista en Panorama.
  const modelVistas = JSON.parse(JSON.stringify(model));
  modelVistas.settings.paycheck = { net: "3200", hourlyNet: "0", essentials: "900", weekly: "450", floor: "100" };
  for (const txn of modelVistas.txns) if (txn.monthId === 12 && txn.section === "variable") txn.amount = 4400;
  const ratioDe = (stroke, bg) => {
    const parse = (value) => {
      const nums = String(value).match(/[\d.]+/g).map(Number);
      return String(value).startsWith("color(srgb") ? nums.slice(0, 3).map((n) => n * 255) : nums.slice(0, 3);
    };
    const lum = (rgb) => {
      const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [l1, l2] = [lum(parse(stroke)), lum(parse(bg))].sort((a, b) => b - a);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  for (const width of [320, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 1000 }, serviceWorkers: "block", timezoneId: "America/New_York" });
    await context.route("**/*", (route) => (route.request().url().startsWith(base) ? route.continue() : route.abort()));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    await page.addInitScript(({ model: payload, storageKey }) => {
      if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(payload));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily: "actual", full: "patrimonial" }));
      localStorage.setItem("panel-financiero-simulador-escenarios-v2", JSON.stringify([{ cambios: [{ tipo: "deuda", monto: "250", estrategia: "Avalancha" }] }]));
    }, { model: modelVistas, storageKey: key });

    const salud = () => [...document.querySelectorAll("svg.chart")].map((svg) => {
      const rect = svg.getBoundingClientRect();
      const viewBox = svg.viewBox.baseVal;
      const scaleX = viewBox.width / rect.width;
      return {
        aria: svg.getAttribute("aria-label") || "",
        desc: svg.querySelector("desc")?.textContent || "",
        ticksFuera: [...svg.querySelectorAll("text.tick")].filter((text) => (text.getBoundingClientRect().left - rect.left) * scaleX < -1).length,
        hitCount: svg.querySelectorAll(".chart-hit").length,
        titleCount: svg.querySelectorAll(".chart-hit title").length,
        zeroStroke: svg.querySelector(".zero-line") ? getComputedStyle(svg.querySelector(".zero-line")).stroke : null,
        fondo: (() => { let el = svg; while (el) { const bg = getComputedStyle(el).backgroundColor; if (bg && !/rgba\(0, 0, 0, 0\)|transparent/.test(bg)) return bg; el = el.parentElement; } return "rgb(255, 255, 255)"; })(),
      };
    });

    await page.goto(base + "#/panorama", { waitUntil: "domcontentloaded" });
    await page.locator('svg.chart[aria-label="Flujo por meses con registros"]').waitFor({timeout:15000});
    const panorama = await page.evaluate(salud);
    const flujo = panorama.find((chart) => chart.aria === "Flujo por meses con registros");
    assert.ok(flujo, `@${width}: Panorama patrimonial sin el gráfico de flujo por meses`);
    assert.ok(flujo.desc.length > 20, `@${width}: el gráfico patrimonial no trae <desc> con valores`);
    assert.equal(flujo.ticksFuera, 0, `@${width}: ticks fuera del lienzo en Panorama patrimonial`);
    assert.ok(flujo.hitCount > 0 && flujo.titleCount === flujo.hitCount, `@${width}: puntos sin <title> en Panorama patrimonial`);
    assert.ok(flujo.zeroStroke, `@${width}: Panorama patrimonial sin línea de cero (la semilla cruza cero)`);
    const ratioCero = ratioDe(flujo.zeroStroke, flujo.fondo);
    assert.ok(ratioCero >= 3.5, `@${width}: línea de cero patrimonial a ${ratioCero.toFixed(2)}:1 (< 3.5:1)`);

    await page.goto(base + "#/simulador", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1100);
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 700) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); });
    await page.waitForTimeout(300);
    const simulador = await page.evaluate(salud);
    const escenarios = simulador.find((chart) => chart.aria.startsWith("Saldo de los próximos 12 meses"));
    assert.ok(escenarios, `@${width}: Simulador sin el gráfico de Escenarios lado a lado`);
    assert.ok(escenarios.desc.length > 20, `@${width}: el gráfico de Escenarios no trae <desc> con valores`);
    assert.equal(escenarios.ticksFuera, 0, `@${width}: ticks fuera del lienzo en Escenarios`);
    assert.ok(escenarios.hitCount > 0 && escenarios.titleCount === escenarios.hitCount, `@${width}: puntos sin <title> en Escenarios`);
    assert.deepEqual(errors, [], `errores de consola en las vistas nuevas @${width}: ${errors.join(" | ")}`);
    await context.close();
  }
  console.log("verify-graficos-browser: OK");
} finally {
  await browser.close();
}
