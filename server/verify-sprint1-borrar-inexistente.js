/**
 * Sprint I (30 dic 2026) · AUD-047 (PF-AUDIT-037): en el navegador, borrar una
 * deuda, categoría, renglón, mes o pago suelto que ya no existe falla con
 * «No encontré…», como en el servidor, y no pisa el Deshacer del borrado real.
 * Datos sintéticos.
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { clientApi: api } = await import("../src/clientStore.js");

const casos = [
  ["deuda", async () => { await api.createDebt({ name: "QA Visa", currentBalance: 100, minPayment: 10 }); return api.exportModel().debts.find((d) => d.name === "QA Visa").id; },
    (id) => api.deleteDebt(id), (m) => m.debts.some((d) => d.name === "QA Visa"), /No encontré esa deuda/],
  ["categoría", async () => { await api.createCategory({ group: "variable", name: "QA Café" }); return api.exportModel().categories.find((c) => c.name === "QA Café").id; },
    (id) => api.deleteCategory(id), (m) => m.categories.some((c) => c.name === "QA Café"), /No encontré esa categoría/],
  ["renglón", async () => { await api.createBudget({ group: "variable", name: "QA Ropa", monthlyAmount: 50 }); return api.exportModel().budgetLines.find((b) => b.name === "QA Ropa").id; },
    (id) => api.deleteBudget(id), (m) => m.budgetLines.some((b) => b.name === "QA Ropa"), /No encontré esa línea/],
  ["mes", async () => { await api.createMonth({ year: 2031, month: 4 }); return api.exportModel().months.find((x) => x.year === 2031 && x.month === 4).id; },
    (id) => api.deleteMonth(id), (m) => m.months.some((x) => x.year === 2031 && x.month === 4), /No encontré ese mes/],
  ["pago suelto", async () => { await api.createDebt({ name: "QA Préstamo", currentBalance: 500, minPayment: 50 }); await api.createPayment({ debtName: "QA Préstamo", amount: 20, date: "2026-12-04" }); return api.exportModel().manualPayments.find((p) => p.debtName === "QA Préstamo").id; },
    (id) => api.deletePayment(id), (m) => m.manualPayments.some((p) => p.debtName === "QA Préstamo"), /No encontré ese pago/],
];

for (const [nombre, crear, borrar, existe, mensaje] of casos) {
  await api.resetToSeed();
  const id = await crear();
  await borrar(id);
  assert.equal(existe(api.exportModel()), false, `${nombre}: se borró`);
  await assert.rejects(() => Promise.resolve().then(() => borrar(id)), mensaje, `${nombre}: el segundo borrado avisa`);
  await api.undo();
  assert.equal(existe(api.exportModel()), true, `${nombre}: Deshacer devuelve lo que se borró de verdad`);
}
console.log(`PASS sprint1 borrar lo que ya no existe: ${casos.length} tipos avisan y el Deshacer sigue siendo el del borrado real`);
