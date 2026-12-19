/**
 * Abrir el panel sin conexión con Supabase (problema 1 de la revisión del user flow).
 *
 * La sesión de Supabase dura una hora. Al abrir la app con la sesión vencida y
 * sin internet (o con el proyecto pausado), renovarla falla y antes el panel
 * se quedaba en «Entra a tu cuenta» aunque el hogar estuviera en el aparato.
 * Ahora, si alguien ya había entrado aquí, abre con lo local en estado
 * «offline». Un aparato sin nadie que haya entrado, o una sesión rechazada por
 * Supabase (no un fallo de red), siguen pidiendo la cuenta.
 *
 * Usa la librería real de Supabase con un `fetch` falso: no habla con ningún
 * proyecto.
 */
import assert from "node:assert/strict";
import { canOpenOffline } from "../src/sync/authMessages.js";

// La librería de Supabase escribe en consola cada renovación fallida: es lo esperado aquí.
const say = (line) => process.stdout.write(`${line}\n`);
console.error = () => {};
console.warn = () => {};
console.log = () => {};
// Sus reintentos esperan hasta 30 s por caso; aquí las esperas pasan al instante.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, _ms, ...args) => realSetTimeout(fn, 0, ...args);

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
  key: (index) => [...store.keys()][index] ?? null,
  get length() { return store.size; },
};
const noop = () => {};
globalThis.window = { addEventListener: noop, removeEventListener: noop, dispatchEvent: noop, location: { search: "", pathname: "/", hash: "", origin: "http://localhost" }, history: { replaceState: noop }, matchMedia: () => ({ matches: false }) };
globalThis.document = { addEventListener: noop, visibilityState: "hidden" };
if (typeof globalThis.CustomEvent === "undefined") globalThis.CustomEvent = class { constructor(type) { this.type = type; } };

const { STORAGE_KEY } = await import("../src/storageSafety.js");
const cloud = await import("../src/sync/cloud.js");

const USER = "11111111-2222-3333-4444-555555555555";
let mode = "offline";
globalThis.fetch = async () => {
  if (mode === "offline") throw new TypeError("fetch failed");
  if (mode === "paused") return new Response("<html>paused</html>", { status: 503, headers: { "content-type": "text/html" } });
  return new Response(JSON.stringify({ code: "refresh_token_not_found", error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" }), { status: 400, headers: { "content-type": "application/json" } });
};

let project = 0;
function seed({ withMeta }) {
  store.clear();
  // Un proyecto distinto por caso: la librería recuerda el último fallo al renovar.
  project += 1;
  store.set(`${STORAGE_KEY}.supabase`, JSON.stringify({ url: `https://ejemplo${project}.supabase.co`, key: "sb_publishable_ejemplo_de_prueba_123456" }));
  const past = Math.floor(Date.now() / 1000) - 3600;
  store.set("panel-financiero-auth", JSON.stringify({
    access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: past,
    user: { id: USER, email: "persona@ejemplo.com", aud: "authenticated", role: "authenticated" },
  }));
  if (withMeta) store.set(`${STORAGE_KEY}.sync`, JSON.stringify({ userId: USER, baseRev: 3, base: null, dirty: false }));
}

const failures = [];
async function check(name, fn) {
  try {
    await fn();
    say(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

await check("canOpenOffline: red y 5xx sí, sesión rechazada no", () => {
  assert.equal(canOpenOffline(new TypeError("fetch failed")), true);
  assert.equal(canOpenOffline({ name: "AuthRetryableFetchError", message: "{}", status: 0 }), true);
  assert.equal(canOpenOffline({ name: "AuthApiError", message: "x", status: 503 }), true);
  assert.equal(canOpenOffline({ name: "AuthApiError", message: "Invalid Refresh Token", status: 400 }), false);
  assert.equal(canOpenOffline(null), false);
});

await check("sin internet y con hogar de quien entró: abre con lo local", async () => {
  seed({ withMeta: true });
  mode = "offline";
  await cloud.start();
  assert.equal(cloud.getStatus().state, "offline", cloud.getStatus().message);
});

await check("proyecto pausado (503): abre con lo local", async () => {
  seed({ withMeta: true });
  mode = "paused";
  await cloud.start();
  assert.equal(cloud.getStatus().state, "offline", cloud.getStatus().message);
});

await check("sin internet en un aparato donde nadie entró: pide la cuenta", async () => {
  seed({ withMeta: false });
  mode = "offline";
  await cloud.start();
  assert.equal(cloud.getStatus().state, "signed-out");
});

await check("sesión rechazada por Supabase: pide la cuenta", async () => {
  seed({ withMeta: true });
  mode = "rejected";
  await cloud.start();
  assert.notEqual(cloud.getStatus().state, "offline");
});

cloud.stopForTests();
if (failures.length) {
  process.stderr.write(`${failures.join("\n")}\n`);
  process.exit(1);
}
say("verify-sync-offline: ok");
process.exit(0);
