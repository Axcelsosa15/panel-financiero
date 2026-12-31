/**
 * PF-AUDIT-101: «Borrar todos los datos» decía que conservaba «las categorías
 * iniciales» y solo nombraba datos financieros, pero el reinicio también
 * vuelve el nombre del hogar a «Mi hogar», quita las categorías propias y
 * reinicia los ajustes. Esta prueba fija lo que de verdad pasa y exige que el
 * aviso lo diga. Datos inventados ("QA").
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const almacen = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k), key: (i) => [...d.keys()][i] ?? null, get length() { return d.size; } }; };
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const { clientApi: api } = await import("../src/clientStore.js");

await api.resetToSeed();
const inicial = api.exportModel();
await api.createCategory({ group: "variable", name: "QA Propia" });
await api.patchSettings({ windowDays: 60, householdName: "Casa QA" });
const antes = api.exportModel();
assert.equal(antes.settings.windowDays, 60, "el ajuste se guardó");
assert.equal(antes.household.name, "Casa QA", "el nombre se guardó");
assert.ok(antes.categories.some((c) => c.name === "QA Propia"), "la categoría propia existe");

await api.resetToSeed();
const despues = api.exportModel();
assert.equal(despues.household.name, inicial.household.name, "el nombre del hogar vuelve al inicial");
assert.ok(!despues.categories.some((c) => c.name === "QA Propia"), "la categoría propia se borra");
assert.equal(despues.settings.windowDays, inicial.settings.windowDays, "los ajustes vuelven a los iniciales");
assert.deepEqual(despues.categories.map((c) => c.name).sort(), inicial.categories.map((c) => c.name).sort(), "vuelven las categorías iniciales");

const texto = readFileSync(new URL("../src/pages/ResetHousehold.jsx", import.meta.url), "utf8");
assert.doesNotMatch(texto, /Conserva las categorías iniciales/, "ya no promete conservar las categorías");
for (const parte of ["nombre del hogar", "categorías que agregaste", "reglas del banco", "topes", "retos", "vistas guardadas", "horario de avisos", "Vuelven las categorías iniciales"]) {
  assert.ok(texto.includes(parte), `el aviso nombra: ${parte}`);
}
console.log("PASS fase4 aviso borrar todo: el reinicio vuelve hogar, categorías y ajustes, y el aviso lo dice");
