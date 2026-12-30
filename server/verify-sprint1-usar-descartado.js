/**
 * Sprint I (30 dic 2026) · AUD-056 (PF-AUDIT-052): «Usar lo descartado» ya no
 * pisa un valor que cambiaste después del aviso de choque. Si el dato ya no
 * vale lo que el aviso dice que quedó, no se aplica y se avisa; el aviso
 * sigue para revisarlo. Datos sintéticos.
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), key: (i) => [...store.keys()][i] ?? null, get length() { return store.size; } };
const sesion = new Map();
globalThis.sessionStorage = { getItem: (k) => sesion.get(k) ?? null, setItem: (k, v) => sesion.set(k, v), removeItem: (k) => sesion.delete(k) };
const noop = () => {};
globalThis.window = { addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, location: { search: "", pathname: "/", hash: "", origin: "http://localhost" }, history: { replaceState: noop }, matchMedia: () => ({ matches: false }) };
globalThis.document = { addEventListener: noop, visibilityState: "hidden" };

const { clientApi } = await import("../src/clientStore.js");
const { mergeModels } = await import("../src/sync/merge.js");
const { guardarChoques, leerChoques } = await import("../src/sync/choques.js");

const clone = (v) => structuredClone(v);
await clientApi.resetToSeed();
const base = clientApi.exportModel();
const mes = base.months[0];
base.txns = [{ id: 1, monthId: mes.id, week: 2, section: "variable", name: "QA Comida", date: `${mes.year}-${String(mes.month).padStart(2, "0")}-10`, time: null, mood: null, amount: 10, notes: null, paid: null, method: null, sortOrder: 1, accountId: null, transferGroupId: null, transferLeg: null }];
const cambiar = (fn) => { const m = clone(base); fn(m); return m; };
function unir(local, nube) {
  const choques = [];
  clientApi.applySyncedModel(guardarChoques(mergeModels(base, local, nube, choques), choques, "2026-12-24T10:00:00.000Z"));
  return leerChoques(clientApi.exportModel().settings);
}

// Chocan 10 (queda) y 20 (descartado); después la persona corrige a 30.
{
  const [choque] = unir(cambiar((m) => { m.txns[0].amount = 10.5; }), cambiar((m) => { m.txns[0].amount = 20; }));
  assert.deepEqual([choque.queda, choque.descartado], [10.5, 20]);
  await clientApi.patchTxn(1, { amount: 30 });
  await assert.rejects(clientApi.resolveSyncConflict(choque.id, { usar: true }), /cambió desde este aviso/);
  assert.equal(clientApi.exportModel().txns[0].amount, 30, "el 30 no se pierde");
  assert.equal(leerChoques(clientApi.exportModel().settings).length, 1, "el aviso sigue para revisarlo");
  await clientApi.resolveSyncConflict(choque.id);
  assert.equal(clientApi.exportModel().txns[0].amount, 30, "«Dejar como está» tampoco toca el dato");
}
// Sin cambios después del aviso, «Usar» sigue funcionando.
{
  const [choque] = unir(cambiar((m) => { m.txns[0].amount = 50; }), cambiar((m) => { m.txns[0].amount = 45; }));
  await clientApi.resolveSyncConflict(choque.id, { usar: true });
  assert.equal(clientApi.exportModel().txns[0].amount, 45);
}
console.log("PASS sprint1 usar lo descartado: no pisa un valor cambiado después del aviso");
