/**
 * Sprint I (30 dic 2026) · AUD-052 (PF-AUDIT-013): «Reemplazar todo» con la
 * nube activa y este aparato atrasado. Antes, la importación se subía como un
 * cambio normal y se unía con lo que otro aparato había subido: la deuda y el
 * gasto que la persona quería quitar volvían. Ahora se trae la nube primero
 * (`prepareReplace`) y el reemplazo se sube contra su versión actual. Sin
 * internet, no se reemplaza y no se cambia nada. Usa la librería real de
 * Supabase con un `fetch` falso.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

const USER = "11111111-2222-3333-4444-555555555555";
const clone = (v) => structuredClone(v);
const versiones = new Map();
let fila = null, sinRed = false;
const responder = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input, init = {}) => {
  if (sinRed) throw new TypeError("fetch failed");
  const url = new URL(typeof input === "string" ? input : input.url);
  const cuerpo = init.body ? JSON.parse(init.body) : {};
  if (url.pathname.endsWith("/panel_state")) {
    const campos = url.searchParams.get("select").split(",").map((c) => c.trim());
    return responder([Object.fromEntries(campos.map((c) => [c, c === "model" ? clone(fila.model) : fila[c]]))]);
  }
  if (url.pathname.endsWith("/panel_revisions")) {
    const rev = Number(url.searchParams.get("revision")?.replace("eq.", ""));
    return responder(versiones.has(rev) ? [{ model: clone(versiones.get(rev)) }] : []);
  }
  if (url.pathname.endsWith("/rpc/panel_commit")) {
    if (cuerpo.p_expected_rev !== fila.rev) return responder({ applied: false, revision: fila.rev });
    fila = { rev: fila.rev + 1, model: clone(cuerpo.p_model), updated_at: "", device: "x" };
    versiones.set(fila.rev, clone(cuerpo.p_model));
    return responder({ applied: true, revision: fila.rev });
  }
  return responder([]);
};

const nombres = (m) => ({
  deudas: m.debts.map((d) => [d.name, d.currentBalance]).sort(),
  gastos: m.txns.map((t) => [t.name, t.amount]).sort(),
});

// El respaldo que la persona va a restaurar: un hogar con un solo gasto.
store.clear();
{
  const semilla = await clientApi.resetToSeed();
  // El hogar vacío arranca en el mes real: el gasto va en ese mes, no en uno fijo.
  const mes = semilla.months.plan[0];
  await clientApi.createTxn({ monthId: mes.id, week: 1, section: "variable", name: "QA Comida", amount: 10, date: `${mes.year}-${String(mes.month).padStart(2, "0")}-02` });
}
const respaldo = JSON.parse(JSON.stringify(clientApi.exportModel()));

async function entrarAtrasado() {
  store.clear();
  await clientApi.resetToSeed();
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
  // El móvil sube algo que este aparato todavía no vio.
  const otro = clone(fila.model);
  otro.debts.push({ id: 9001, name: "QA Visa", currentBalance: 850, minPayment: 25, apr: 0, dueDay: 5 });
  fila = { rev: 6, model: otro, updated_at: "", device: "móvil" };
  versiones.set(6, clone(otro));
}

// 1. Con internet: el reemplazo queda tal cual, en la nube y en el aparato.
await entrarAtrasado();
assert.equal(await cloud.prepareReplace(), null, "con internet se puede reemplazar");
await clientApi.importModel(clone(respaldo), { replace: true });
await cloud.syncNow();
assert.equal(cloud.getStatus().state, "ok", cloud.getStatus().message);
for (const [donde, m] of [["nube", fila.model], ["aparato", clientApi.exportModel()]]) {
  assert.deepEqual(nombres(m), nombres(respaldo), `${donde}: queda exactamente el respaldo, sin la deuda del otro aparato`);
}
say("ok  aparato atrasado + «Reemplazar todo»: la nube y el aparato quedan iguales al respaldo");

// 2. Sin internet: no se reemplaza y no se cambia nada.
await entrarAtrasado();
const antes = JSON.stringify(clientApi.exportModel());
sinRed = true;
try {
  const motivo = await cloud.prepareReplace();
  assert.match(String(motivo), /internet/i, "dice por qué no");
} finally { sinRed = false; }
assert.equal(JSON.stringify(clientApi.exportModel()), antes, "el aparato no cambió");
say("ok  sin internet: «Reemplazar todo» se detiene con un mensaje y no cambia nada");

// 3. Sin cuenta (solo este aparato): no hay nube que traer.
await cloud.signOut();
assert.notEqual(cloud.getStatus().state, "ok", "salió de la cuenta");
assert.equal(await cloud.prepareReplace(), null, "sin cuenta no bloquea");
say("ok  sin cuenta: no bloquea");

// 4. «Importar» trae la nube antes de reemplazar; «Empezar de cero» ya sincronizaba antes.
{
  const fuente = readFileSync(new URL("../src/TusDatos.jsx", import.meta.url), "utf8");
  const pre = fuente.indexOf("await prepareReplace()");
  assert.ok(pre > 0 && fuente.indexOf("api.importModel(parsed") > pre, "Tus datos: prepareReplace antes de importar");
  const reinicio = readFileSync(new URL("../src/pages/ResetHousehold.jsx", import.meta.url), "utf8");
  const sync = reinicio.indexOf("if (cloud) await syncNow()");
  assert.ok(sync > 0 && reinicio.indexOf("api.resetToSeed()") > sync, "Empezar de cero: sincroniza antes de reiniciar");
}
say("ok  «Importar» y «Empezar de cero» traen la nube antes de reemplazar");
say("PASS sprint I reemplazar con la nube: el reemplazo no se une con cambios de otro aparato");
process.exit(0);
