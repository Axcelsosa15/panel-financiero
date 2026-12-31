/**
 * PF-AUDIT-105: Captura rápida y Gasto rápido buscaban el mes solo entre los
 * meses del plan. Con «Hist Oct-2026» en el libro, un gasto del 20 oct 2026
 * creaba un «Oct-2026» nuevo y el mes quedaba partido en dos libros; desde ahí
 * Pagar deuda también se iba al mes nuevo. Ahora las tres capturas usan la
 * misma regla (plan; si no hay, Historial) y no se crea un segundo mes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const almacen = () => { const d = new Map(); return { getItem: (k) => d.get(k) ?? null, setItem: (k, v) => d.set(k, String(v)), removeItem: (k) => d.delete(k), key: (i) => [...d.keys()][i] ?? null, get length() { return d.size; } }; };
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 30, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [AHORA])); } static now() { return AHORA; } };
const { clientApi: api } = await import("../src/clientStore.js");
const { mesDelLibro } = await import("../src/planMonths.js");
const { mesDeFecha } = await import("../src/debtPayment.js");
let n = 0;

await api.resetToSeed();
for (const m of api.exportModel().months.filter((x) => x.year === 2026 && x.month === 10)) await api.deleteMonth(m.id);
const state = await api.createMonth({ year: 2026, month: 10, kind: "history" });
const oct = state.months.history.find((m) => m.year === 2026 && m.month === 10);
assert.ok(oct, "el hogar trae «Hist Oct-2026»");
assert.ok(!state.months.plan.some((m) => m.year === 2026 && m.month === 10), "y no tiene Oct-2026 en el plan");

// Las tres capturas caen en el mismo mes.
assert.equal(mesDelLibro(state, "2026-10-20")?.id, oct.id, "Captura y Gasto rápido van al Hist");
assert.equal(mesDeFecha(state, "2026-10-20")?.id, oct.id, "Pagar deuda, igual");
n++;

// Con plan y Hist del mismo mes, manda el del plan (como antes en Pagar deuda).
const dic = state.months.plan.find((m) => m.year === 2026 && m.month === 12);
assert.equal(mesDelLibro(state, "2026-12-05")?.id, dic.id);
assert.equal(mesDelLibro({ months: { plan: [dic], history: [{ ...oct, id: 999, year: 2026, month: 12 }] } }, "2026-12-05")?.id, dic.id, "plan antes que Historial");
n++;

// Un mes que no existe en ninguno sigue sin mes (lo crea la captura al guardar).
assert.equal(mesDelLibro(state, "2029-02-10"), null);
assert.equal(mesDelLibro(state, ""), null);
assert.equal(mesDelLibro(state, "abc"), null);
n++;

// Guardar el gasto en el mes que devuelve deja un solo octubre.
await api.createTxn({ monthId: mesDelLibro(state, "2026-10-20").id, week: 3, section: "variable", name: "QA Atrasado", amount: 25, date: "2026-10-20" });
const meses = api.exportModel().months.filter((m) => m.year === 2026 && m.month === 10);
assert.equal(meses.length, 1, "un solo mes de oct 2026");
n++;

// Las capturas usan esa regla.
const fab = readFileSync(new URL("../src/QuickAddFab.jsx", import.meta.url), "utf8");
assert.doesNotMatch(fab, /m\.kind === "plan" &&\s*m\.year/, "Captura rápida ya no busca solo en el plan");
assert.match(fab, /monthForDate\(state, date\)/);
const gasto = readFileSync(new URL("../src/simple/GastoRapido.jsx", import.meta.url), "utf8");
assert.match(gasto, /export const monthForDate = mesDelLibro;/, "Gasto rápido usa la misma regla");
n++;

console.log(`PASS fase4 mes hist: ${n} casos (las tres capturas al Hist, plan primero, sin mes, un solo octubre, pantallas)`);
