/**
 * Sprint I (30 dic 2026) · AUD-044 (PF-AUDIT-034): «Lo próximo» de Hoy muestra
 * lo que se paga ($480.00 · apartado), no lo que falta apartar ($0), y un pago
 * sin dinero reservado (deuda o fijo) va antes que un previsto ya apartado.
 * Datos sintéticos; reloj fijo.
 */
import assert from "node:assert/strict";
import fs from "node:fs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const RealDate = Date, now = new RealDate(2026, 11, 30, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };

const { clientApi: api } = await import("../src/clientStore.js");
const { nextThing, notaApartado } = await import("../src/simple/loProximo.js");
const { money } = await import("../src/simple/simpleModel.js");

await api.resetToSeed();
const m = api.exportModel();
m.debts = []; m.plans = []; m.budgetLines = []; m.txns = []; m.manualPayments = [];
api.applySyncedModel(m);

// Previsto ya apartado que vence en 3 días.
await api.createPlan({ name: "QA Seguro carro", section: "variable", amount: 480, saved: 480, dueDate: "2027-01-02" });
let item = nextThing(await api.state());
assert.equal(item.name, "QA Seguro carro");
assert.equal(item.amount, 480, "el monto es lo que se paga, no $0");
assert.equal(notaApartado(item, money), " · apartado");

// Con $300 apartados: sigue $480 y dice cuánto falta.
const plan = api.exportModel().plans[0];
await api.patchPlan(plan.id, { saved: 300 });
item = nextThing(await api.state());
assert.equal(item.amount, 480);
assert.match(notaApartado(item, money), /faltan \$180(\.00)? por apartar/);

// Un pago de la misma semana sin dinero apartado va antes que el previsto ya
// apartado, aunque venzan el mismo día.
await api.patchPlan(plan.id, { saved: 480, dueDate: "2026-12-31" });
const conLuz = api.exportModel();
conLuz.budgetLines = [{ id: 1, name: "QA Luz", group: "fijo", monthlyAmount: 60, dueDay: 31, sortOrder: 1 }];
api.applySyncedModel(conLuz);
item = nextThing(await api.state());
assert.equal(item.name, "QA Luz", `va antes el pago sin apartar, salió ${JSON.stringify(item)}`);
// Sin apartar, el previsto vuelve a competir solo por fecha.
await api.patchPlan(plan.id, { saved: 0 });
assert.equal(nextThing(await api.state()).name, "QA Seguro carro");
assert.equal(notaApartado(item, money), "");

// Hoy.jsx usa este cálculo y ya no tiene su copia.
const hoy = fs.readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
assert.match(hoy, /from "\.\/loProximo\.js"/);
assert.doesNotMatch(hoy, /function nextThing/);
console.log("PASS sprint1 Lo próximo: monto a pagar y lo no cubierto primero");
