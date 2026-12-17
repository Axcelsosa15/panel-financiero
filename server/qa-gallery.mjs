/** Galería de capturas del modo simple (escritorio y móvil) con el modelo de ejemplo. Solo para revisar el diseño. */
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
const routes = process.env.QA_ROUTES.split(",");
const out = process.env.QA_OUT || "qa";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
for (const [label, width, height] of [["d", 1440, 900], ["m", 390, 844]]) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.addInitScript(({ key, model }) => { if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model)); }, { key, model });
  for (const route of routes) {
    await page.goto(`${base}${route}`);
    await page.locator("h1").first().waitFor();
    await page.waitForTimeout(250);
    const name = route.replace(/^\//, "").replace(/\//g, "-") || "root";
    await page.screenshot({ path: `${out}/${label}-${name}.jpg`, type: "jpeg", quality: 70, fullPage: true });
  }
  await context.close();
}
await browser.close();
console.log("gallery done");
