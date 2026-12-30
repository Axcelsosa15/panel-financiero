/**
 * Sprint I (30 dic 2026) · AUD-055 (parte de PF-AUDIT-050): Importar JSON ya no
 * guarda nombres, notas o métodos de movimiento de cualquier tipo, ni lee
 * `paid:"0"` como pagado. Un número se guarda como texto (así el Calendario ya
 * no se cae con `name:123`); un objeto o un «pagado» raro se rechaza diciendo
 * qué fila es. Datos sintéticos.
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const { normalizeImportModel } = await import("./importModel.js");
const { initialData } = await import("./initial.js");
const { seedToModel, clientApi } = await import("../src/clientStore.js");
const { buildCalendarEvents } = await import("../src/financialMap.js");

const model = seedToModel(initialData(new Date(2026, 11, 18)));
const month = model.months.find((m) => m.year === 2026 && m.month === 12);
model.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 100, sortOrder: 1 }];
const txn = (over) => ({ id: 1, monthId: month.id, week: 3, section: "variable", name: "QA Comida", amount: 30, date: "2026-12-15", accountId: 1, ...over });
const con = (...txns) => ({ ...structuredClone(model), txns });

const ok = normalizeImportModel(con(txn({ id: 1, name: 123, notes: 7, method: 4 }), txn({ id: 2, name: 456 })));
assert.deepEqual(ok.txns.map((t) => [t.name, t.notes, t.method]), [["123", "7", "4"], ["456", null, null]]);
// Por la app real: importar con «Reemplazar todo» y pintar el Calendario.
await clientApi.importModel(con(txn({ id: 1, name: 123 }), txn({ id: 2, name: 456 })), { replace: true });
const estado = await clientApi.state();
assert.doesNotThrow(() => buildCalendarEvents(estado), "el Calendario no se cae con nombres numéricos");

assert.throws(() => normalizeImportModel(con(txn({ name: { x: 1 } }))), /Movimiento «1»: el nombre no es texto/);
assert.throws(() => normalizeImportModel(con(txn({ method: { x: 1 } }))), /el método no es texto/);
assert.throws(() => normalizeImportModel(con(txn({ paid: "sí" }))), /«pagado» no es sí ni no/);
assert.throws(() => normalizeImportModel(con(txn({ paid: { x: 1 } }))), /«pagado» no es sí ni no/);
assert.deepEqual(normalizeImportModel(con(txn({ id: 1, paid: "0" }), txn({ id: 2, paid: "1" }))).txns.map((t) => t.paid), [0, 1], "«0» en texto es no pagado");
const pagos = normalizeImportModel(con(txn({ id: 1, paid: 1 }), txn({ id: 2, paid: false }), txn({ id: 3, paid: null }), txn({ id: 4, paid: true })));
assert.deepEqual(pagos.txns.map((t) => t.paid), [1, 0, null, 1]);
// Un JSON sano entra igual que antes.
assert.deepEqual(normalizeImportModel(con(txn({ notes: "hola", method: "débito" }))).txns.map((t) => [t.name, t.notes, t.method]), [["QA Comida", "hola", "débito"]]);
console.log("PASS sprint1 importar: textos y «pagado» de movimientos con tipo correcto");
