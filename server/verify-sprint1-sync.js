/**
 * Sprint I (30 dic 2026) · AUD-048: la subida llega a la nube pero su respuesta
 * se pierde; después se edita lo recién creado. Antes, la siguiente
 * sincronización unía con una base atrasada y duplicaba la deuda (900 en vez
 * de 400). Usa la librería real de Supabase con un `fetch` falso.
 */
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  key: (index) => [...store.keys()][index] ?? null,
  get length() { return store.size; },
};
const sesion = new Map();
globalThis.sessionStorage = { getItem: (k) => sesion.get(k) ?? null, setItem: (k, v) => sesion.set(k, v), removeItem: (k) => sesion.delete(k) };
const noop = () => {};
globalThis.window = { addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, location: { search: "", pathname: "/", hash: "", origin: "http://localhost" }, history: { replaceState: noop }, matchMedia: () => ({ matches: false }) };
globalThis.document = { addEventListener: noop, visibilityState: "hidden" };
if (typeof globalThis.CustomEvent === "undefined") globalThis.CustomEvent = class { constructor(type) { this.type = type; } };
const say = (line) => process.stdout.write(`${line}\n`);
console.log = noop; console.warn = noop; console.error = noop;

const { STORAGE_KEY } = await import("../src/storageSafety.js");
const { clientApi } = await import("../src/clientStore.js");
const cloud = await import("../src/sync/cloud.js");
const { leerChoques } = await import("../src/sync/choques.js");

const USER = "11111111-2222-3333-4444-555555555555";
const clone = (v) => structuredClone(v);
const versiones = new Map();
let fila = null, perderRespuesta = false, otroAparato = null;
const responder = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
// La nube devuelve las claves en otro orden (JSONB): la huella no debe depender del orden.
const reordenar = (value) => Array.isArray(value) ? value.map(reordenar) : value && typeof value === "object"
  ? Object.fromEntries(Object.keys(value).reverse().map((k) => [k, reordenar(value[k])])) : value;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const cuerpo = init.body ? JSON.parse(init.body) : {};
  if (url.pathname.endsWith("/panel_state")) {
    const campos = url.searchParams.get("select").split(",").map((c) => c.trim());
    return responder([Object.fromEntries(campos.map((c) => [c, c === "model" ? reordenar(fila.model) : fila[c]]))]);
  }
  if (url.pathname.endsWith("/panel_revisions")) {
    const rev = Number(url.searchParams.get("revision")?.replace("eq.", ""));
    return responder(versiones.has(rev) ? [{ model: reordenar(versiones.get(rev)) }] : []);
  }
  if (url.pathname.endsWith("/rpc/panel_commit")) {
    if (cuerpo.p_expected_rev !== fila.rev) return responder({ applied: false, revision: fila.rev });
    fila = { rev: fila.rev + 1, model: clone(cuerpo.p_model), updated_at: "", device: "x" };
    versiones.set(fila.rev, clone(cuerpo.p_model));
    if (otroAparato) { const cambio = otroAparato; otroAparato = null; const m = clone(fila.model); cambio(m); fila = { rev: fila.rev + 1, model: m, updated_at: "", device: "y" }; versiones.set(fila.rev, clone(m)); }
    if (perderRespuesta) throw new TypeError("fetch failed");
    return responder({ applied: true, revision: fila.rev });
  }
  return responder([]);
};

async function entrar() {
  store.clear();
  const model = clientApi.exportModel();
  fila = { rev: 5, model: clone(model), updated_at: "", device: "x" };
  versiones.clear(); versiones.set(5, clone(model));
  store.set(STORAGE_KEY, JSON.stringify(model));
  store.set(`${STORAGE_KEY}.supabase`, JSON.stringify({ url: "https://ejemplo.supabase.co", key: "sb_publishable_ejemplo_de_prueba_123456" }));
  store.set("panel-financiero-auth", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
    user: { id: USER, email: "persona@ejemplo.com", aud: "authenticated", role: "authenticated" } }));
  store.set(`${STORAGE_KEY}.sync`, JSON.stringify({ userId: USER, baseRev: 5, base: model, dirty: false }));
  await cloud.start();
  assert.equal(cloud.getStatus().state, "ok", cloud.getStatus().message);
}
const visas = (m) => m.debts.filter((d) => d.name === "QA Visa");

async function respuestaPerdida(label, { otro } = {}) {
  await entrar();
  await clientApi.createDebt({ name: "QA Visa", currentBalance: 500, minPayment: 25 });
  await clientApi.createBudget({ group: "fijo", name: "QA Renta", monthlyAmount: 800 });
  perderRespuesta = true; otroAparato = otro || null;
  try { await cloud.syncNow(); } finally { perderRespuesta = false; }
  assert.equal(cloud.getStatus().state, "offline", "la red cayó tras confirmar");
  assert.equal(visas(fila.model).length, 1, "la nube sí recibió la deuda");
  const m0 = clientApi.exportModel();
  await clientApi.patchDebt(visas(m0)[0].id, { currentBalance: 400 });
  await clientApi.patchBudget(m0.budgetLines.find((b) => b.name === "QA Renta").id, { monthlyAmount: 850 });
  await cloud.syncNow();
  assert.equal(cloud.getStatus().state, "ok", cloud.getStatus().message);
  for (const [donde, m] of [["nube", fila.model], ["aparato", clientApi.exportModel()]]) {
    assert.deepEqual(visas(m).map((d) => d.currentBalance), [400], `${label} · ${donde}: una sola deuda con la edición`);
    assert.deepEqual(m.budgetLines.filter((b) => b.name === "QA Renta").map((b) => b.monthlyAmount), [850], `${label} · ${donde}: un solo renglón`);
  }
  assert.equal(leerChoques().length, 0, "sin choques inventados");
  return fila.model;
}

await respuestaPerdida("respuesta perdida");
say("ok  respuesta perdida + edición: una sola deuda (400) y un solo renglón (850)");
const conOtro = await respuestaPerdida("otro aparato encima", { otro: (m) => { m.household.name = "Casa QA"; } });
assert.equal(conOtro.household.name, "Casa QA", "el cambio del otro aparato se conserva");
say("ok  respuesta perdida y otro aparato encima: base = mi subida, sin duplicar y con el cambio ajeno");
say("PASS sprint I sync: una subida con la respuesta perdida no duplica al editar después");
process.exit(0);
