/**
 * Herramientas › Reglas y «Siempre así» en Importar del banco, en iPhone y en
 * los dos diseños: crear y quitar una regla, avisar lo que falta, crear una
 * desde una fila del banco y que la siguiente vez el banco proponga solo la
 * categoría (sin guardar nada hasta aprobar). Datos inventados.
 */
import "./browserFailureAnnotation.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

mkdirSync("qa-screenshots", { recursive: true });
const today = new Date("2026-12-24T12:00:00");
const raw = initialData(today);
raw.settings.householdName = "QA reglas";
const model = seedToModel(raw);
model.accounts = [{ id: 1, name: "Cheques QA", kind: "banco", openingBalance: 100, sortOrder: 1 }];
const categoria = model.categories.find((c) => c.group === "variable").name;
const archivo = (texto) => ({ name: "movimientos.csv", mimeType: "text/csv", buffer: Buffer.from(texto) });
const key = "panel-financiero-model-v1";
const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
try {
  for (const daily of ["actual", "v3"]) {
    const tag = daily;
    const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
    await cx.route("**/*", (r) => (r.request().url().startsWith(BASE_URL + "/") ? r.continue() : r.abort()));
    const p = await cx.newPage();
    p.setDefaultTimeout(10000);
    await p.clock.setFixedTime(today);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.addInitScript(({ model, key, daily }) => {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem("panel-financiero-layout-prefs-v1", JSON.stringify({ daily, full: "actual" }));
    }, { model, key, daily });
    const reglasGuardadas = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).settings.reglas ?? null, key);

    // 1. Herramientas › Reglas: lo que falta se dice, y una regla entra y sale.
    await p.goto(`${BASE_URL}/panel-financiero/#/herramientas/reglas`);
    const agregar = p.getByRole("button", { name: "Agregar regla" });
    await agregar.click();
    assert.equal(await p.getByRole("alert").innerText(), "Escribe las palabras que aparecen en el banco", `${tag}: sin palabras avisa`);
    await p.getByLabel("Si el banco dice").fill("Netflix");
    await agregar.click();
    assert.equal(await p.getByRole("alert").innerText(), "Elige a qué categoría va", `${tag}: sin categoría avisa`);
    await p.getByLabel("va a").selectOption({ label: `${categoria} · Variable` });
    await agregar.click();
    await p.getByRole("status").filter({ hasText: "Regla guardada" }).waitFor();
    assert.deepEqual(await reglasGuardadas(), [{ texto: "Netflix", seccion: "variable", categoria }], `${tag}: la regla se guardó`);
    assert.equal(await p.getByLabel("Si el banco dice").inputValue(), "", `${tag}: el campo queda limpio`);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, `${tag}: nada se sale a lo ancho`);
    await p.screenshot({ path: `qa-screenshots/reglas-${daily}-390.png`, fullPage: true });
    await p.getByRole("button", { name: "Quitar la regla «Netflix»" }).click();
    await p.getByRole("status").filter({ hasText: "Quitaste la regla" }).waitFor();
    assert.equal(await reglasGuardadas(), null, `${tag}: sin reglas no queda una lista vacía`);

    // 2. Importar del banco: «Siempre así» crea la regla desde la fila.
    await p.goto(`${BASE_URL}/panel-financiero/#/plan`);
    await p.getByRole("button", { name: "Importar del banco" }).click();
    await p.getByRole("combobox", { name: "Cuenta", exact: true }).selectOption({ label: "Cheques QA" });
    await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/16/2026,GASOLINERA 77 CENTRO,-30.00\n"));
    const nuevos = p.getByRole("region", { name: "Nuevos" });
    const gas = nuevos.getByRole("combobox", { name: /GASOLINERA/ });
    await gas.selectOption({ label: categoria });
    await nuevos.getByRole("button", { name: `Siempre así: GASOLINERA 77 CENTRO va a ${categoria}` }).click();
    await nuevos.getByText("Regla: «gasolinera centro»").waitFor();
    assert.deepEqual(await reglasGuardadas(), [{ texto: "gasolinera centro", seccion: "variable", categoria }], `${tag}: la regla nace de la fila`);
    assert.equal(await nuevos.getByRole("button", { name: /^Siempre así/ }).count(), 0, `${tag}: con regla ya no se ofrece otra`);
    const txns = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)).txns.filter((t) => t.bank).length, key);
    assert.equal(txns, 0, `${tag}: crear la regla no importa nada`);

    // 3. La próxima vez el banco propone solo.
    await p.getByLabel("Archivo CSV").setInputFiles(archivo("Date,Description,Amount\n12/21/2026,GASOLINERA 90 CENTRO,-28.00\n"));
    const otra = p.getByRole("region", { name: "Nuevos" }).getByRole("combobox", { name: /GASOLINERA/ });
    assert.equal(await otra.inputValue(), `nuevo:variable:${categoria}`, `${tag}: la regla eligió la categoría`);
    assert.deepEqual(errors, [], `${tag}: sin errores`);
    await cx.close();
  }
  console.log("PASS reglas en el navegador: crear, quitar, «Siempre así» y la propuesta al importar");
} finally {
  await browser.close();
}
