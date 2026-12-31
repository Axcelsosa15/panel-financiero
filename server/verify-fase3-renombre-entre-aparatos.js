/**
 * Fase 3 de la auditoría, PF-AUDIT-033 (30 dic 2026): renombrar una categoría
 * en un aparato y anotar con el nombre viejo en otro, sin conexión, dejaba el
 * gasto en una categoría que ya no existe: no contaba contra el presupuesto ni
 * el tope, y no había aviso. Al unir, el renombre ahora alcanza lo que el otro
 * aparato anotó con el nombre viejo, en las dos direcciones. Sin renombre, o si
 * el nombre viejo sigue siendo de otra categoría, la unión no cambia nada.
 */
import assert from "node:assert/strict";
const storage = new Map();
globalThis.localStorage = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) };
const { clientApi, seedToModel } = await import("../src/clientStore.js");
const { initialData } = await import("./initial.js");
const { mergeModels } = await import("../src/sync/merge.js");

const seed = seedToModel(initialData(new Date(2026, 11, 24)));
clientApi.applySyncedModel(seed);
await clientApi.createCategory({ group: "variable", name: "QA Comida" });
await clientApi.createCategory({ group: "variable", name: "QA Transporte" });
await clientApi.createBudget({ group: "variable", name: "QA Comida", monthlyAmount: 200 });
await clientApi.patchSettings({ topes: [{ categoria: "QA Comida", seccion: "variable", dia: 20, semana: 80 }] });
const base = clientApi.exportModel();
const monthId = base.months.at(-1).id;
const comidaId = base.categories.find((c) => c.group === "variable" && c.name === "QA Comida").id;

async function rama(pasos) {
  clientApi.applySyncedModel(structuredClone(base));
  await pasos();
  return clientApi.exportModel();
}
const renombra = () => rama(async () => {
  await clientApi.patchCategory(comidaId, { name: "QA Super" });
  await clientApi.createTxn({ monthId, week: 1, section: "variable", name: "QA Super", amount: 10 });
});
const anotaViejo = () => rama(async () => {
  await clientApi.createTxn({ monthId, week: 1, section: "variable", name: "QA Comida", amount: 42 });
  await clientApi.createTxn({ monthId, week: 1, section: "fijo", name: "QA Comida", amount: 7 });
});
const qa = (m) => m.txns.filter((t) => t.name.startsWith("QA ")).map((t) => `${t.section}:${t.name}:${t.amount}`).sort();
const cats = (m) => m.categories.filter((c) => c.group === "variable" && c.name.startsWith("QA ")).map((c) => c.name).sort();
const topes = (m) => (m.settings.topes || []).map((t) => t.categoria).sort();
const lineas = (m) => m.budgetLines.filter((b) => b.name.startsWith("QA ")).map((b) => b.name).sort();

const d1 = await renombra(), d2 = await anotaViejo();
for (const [local, remote, label] of [[d1, d2, "renombre aquí, anotado allá"], [d2, d1, "anotado aquí, renombre allá"]]) {
  const m = mergeModels(base, local, remote);
  assert.deepEqual(cats(m), ["QA Super", "QA Transporte"], `${label}: queda una sola categoría renombrada`);
  assert.deepEqual(qa(m), ["fijo:QA Super:7", "variable:QA Super:10", "variable:QA Super:42"], `${label}: el gasto con el nombre viejo sigue a la categoría`);
  assert.deepEqual(topes(m), ["QA Super"], `${label}: el tope sigue a la categoría`);
  assert.deepEqual(lineas(m), ["QA Super"], `${label}: el renglón sigue a la categoría`);
}
console.log("ok  el renombre alcanza lo anotado sin conexión con el nombre viejo, en las dos direcciones");

// Sin renombre, la unión no cambia nombres.
const d3 = await rama(async () => { await clientApi.createTxn({ monthId, week: 2, section: "variable", name: "QA Comida", amount: 5 }); });
const sin = mergeModels(base, d3, d2);
assert.deepEqual(qa(sin), ["fijo:QA Comida:7", "variable:QA Comida:42", "variable:QA Comida:5"], "sin renombre no cambia nada");
console.log("ok  sin renombre la unión no toca nombres");

// Si el aparato que renombró vuelve a crear una categoría con el nombre viejo,
// el gasto anotado con ese nombre es de la categoría nueva y no se mueve.
const d4 = await rama(async () => {
  await clientApi.patchCategory(comidaId, { name: "QA Super" });
  await clientApi.createCategory({ group: "variable", name: "QA Comida" });
});
for (const [local, remote, label] of [[d4, d2, "aquí"], [d2, d4, "allá"]]) {
  const m = mergeModels(base, local, remote);
  assert.deepEqual(cats(m), ["QA Comida", "QA Super", "QA Transporte"], `${label}: las dos categorías siguen`);
  assert.ok(m.txns.some((t) => t.section === "variable" && t.name === "QA Comida" && t.amount === 42), `${label}: el gasto queda en la categoría nueva con ese nombre`);
}
console.log("ok  si el nombre viejo vuelve a existir, el gasto se queda con él");
// Borrar la categoría y crear otra en el mismo aparato reusa su id: no es un
// renombre, y el gasto anotado en el otro aparato no se mueve a la nueva.
const ultima = base.categories.reduce((max, c) => Math.max(max, c.id), 0);
const ultimaCat = base.categories.find((c) => c.id === ultima);
const d5 = await rama(async () => {
  await clientApi.deleteCategory(ultima);
  await clientApi.createCategory({ group: ultimaCat.group, name: "QA Mascotas" });
});
const reusa = clientApi.exportModel().categories.find((c) => c.name === "QA Mascotas");
assert.equal(reusa.id, ultima, "la prueba necesita que la categoría nueva reuse el id");
const d6 = await rama(async () => { await clientApi.createTxn({ monthId, week: 1, section: ultimaCat.group, name: ultimaCat.name, amount: 42 }); });
for (const [local, remote, label] of [[d5, d6, "aquí"], [d6, d5, "allá"]]) {
  const m = mergeModels(base, local, remote);
  assert.ok(m.txns.some((t) => t.section === ultimaCat.group && t.name === ultimaCat.name && t.amount === 42), `${label}: borrar y crear otra categoría no mueve el gasto a la nueva`);
  assert.ok(!m.txns.some((t) => t.name === "QA Mascotas"), `${label}: nada pasa a la categoría nueva`);
}
console.log("ok  borrar y crear otra categoría con el mismo id no cuenta como renombre");

// Dos secciones con el mismo nombre, renombradas cada una a uno distinto:
// cada gasto sigue a la categoría de su sección.
clientApi.applySyncedModel(structuredClone(base));
await clientApi.createCategory({ group: "variable", name: "QA Compartida" });
await clientApi.createCategory({ group: "fijo", name: "QA Compartida" });
await clientApi.createTxn({ monthId, week: 1, section: "variable", name: "QA Compartida", amount: 3 });
await clientApi.createTxn({ monthId, week: 1, section: "fijo", name: "QA Compartida", amount: 4 });
const base2 = clientApi.exportModel();
const rama2 = async (pasos) => { clientApi.applySyncedModel(structuredClone(base2)); await pasos(); return clientApi.exportModel(); };
const idDe = (group) => base2.categories.find((c) => c.group === group && c.name === "QA Compartida").id;
const d7 = await rama2(async () => {
  await clientApi.patchCategory(idDe("variable"), { name: "QA Super" });
  await clientApi.patchCategory(idDe("fijo"), { name: "QA Renta" });
});
const d8 = await rama2(async () => {
  await clientApi.createTxn({ monthId, week: 2, section: "variable", name: "QA Compartida", amount: 30 });
  await clientApi.createTxn({ monthId, week: 2, section: "fijo", name: "QA Compartida", amount: 40 });
});
for (const [local, remote, label] of [[d7, d8, "aquí"], [d8, d7, "allá"]]) {
  const m = mergeModels(base2, local, remote);
  const nuevos = m.txns.filter((t) => [30, 40].includes(t.amount) && t.name.startsWith("QA ")).map((t) => `${t.section}:${t.name}`).sort();
  assert.deepEqual(nuevos, ["fijo:QA Renta", "variable:QA Super"], `${label}: cada gasto sigue a la categoría de su sección`);
}
console.log("ok  dos secciones con el mismo nombre: cada una se lleva lo suyo");
console.log("PASS fase 3 renombre entre aparatos: lo anotado con el nombre viejo sigue a la categoría renombrada");
