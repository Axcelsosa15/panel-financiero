/**
 * PF-AUDIT-087: con el reloj del aparato atrasado, la nube contesta 401
 * «JWT expired» aunque la librería cree que el token sigue vigente. Antes la
 * tarjeta pedía «Sal y vuelve a entrar» sin intentar renovar. Ahora renueva la
 * sesión una vez y repite la subida; si la renovación falla, sale el mensaje de
 * siempre. Librería real de Supabase con un `fetch` falso. Datos inventados.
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

const USER = "11111111-2222-3333-4444-555555555555";
const clone = (v) => structuredClone(v);
let fila = null, rechazos = 0, rechazo = null, renovarOk = true, llamadas = [];
const responder = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const sesionNueva = () => ({ access_token: "a.b.c", refresh_token: "r2", token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
  user: { id: USER, email: "persona@ejemplo.com", aud: "authenticated", role: "authenticated" } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  llamadas.push(url.pathname);
  const cuerpo = init.body ? JSON.parse(init.body) : {};
  if (url.pathname.endsWith("/auth/v1/token")) {
    return renovarOk ? responder(sesionNueva()) : responder({ error: "invalid_grant", error_description: "Invalid Refresh Token" }, 400);
  }
  if (url.pathname.endsWith("/panel_state")) {
    const campos = url.searchParams.get("select").split(",").map((c) => c.trim());
    return responder([Object.fromEntries(campos.map((c) => [c, fila[c]]))]);
  }
  if (url.pathname.endsWith("/rpc/panel_commit")) {
    if (rechazos > 0) { rechazos -= 1; return responder(rechazo.body, rechazo.status); }
    if (cuerpo.p_expected_rev !== fila.rev) return responder({ applied: false, revision: fila.rev });
    fila = { rev: fila.rev + 1, model: clone(cuerpo.p_model), updated_at: "", device: "x" };
    return responder({ applied: true, revision: fila.rev });
  }
  return responder([]);
};

async function entrar() {
  store.clear();
  const model = clientApi.exportModel();
  fila = { rev: 5, model: clone(model), updated_at: "", device: "x" };
  store.set(STORAGE_KEY, JSON.stringify(model));
  store.set(`${STORAGE_KEY}.supabase`, JSON.stringify({ url: "https://ejemplo.supabase.co", key: "sb_publishable_ejemplo_de_prueba_123456" }));
  store.set("panel-financiero-auth", JSON.stringify({ access_token: "x.y.z", refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: 4102444800,
    user: { id: USER, email: "persona@ejemplo.com", aud: "authenticated", role: "authenticated" } }));
  store.set(`${STORAGE_KEY}.sync`, JSON.stringify({ userId: USER, baseRev: 5, base: model, dirty: false }));
  await cloud.start();
  assert.equal(cloud.getStatus().state, "ok", cloud.getStatus().message);
}
async function subir({ veces = 1, con, renovar = true }) {
  await entrar();
  await clientApi.createDebt({ name: "QA Visa", currentBalance: 500, minPayment: 25 });
  rechazos = veces; rechazo = con; renovarOk = renovar; llamadas = [];
  await cloud.syncNow();
  return { estado: cloud.getStatus(), tokens: llamadas.filter((p) => p.endsWith("/auth/v1/token")).length, commits: llamadas.filter((p) => p.endsWith("/rpc/panel_commit")).length };
}
const vencido = { status: 401, body: { code: "PGRST301", details: null, hint: null, message: "JWT expired" } };

{
  const r = await subir({ con: vencido });
  assert.equal(r.tokens, 1, "renueva la sesión una vez");
  assert.equal(r.commits, 2, "repite la subida tras renovar");
  assert.equal(r.estado.state, "ok", r.estado.message);
  assert.ok(fila.model.debts.some((d) => d.name === "QA Visa"), "la deuda llegó a la nube");
  say("ok  401 JWT expired: renueva una vez y la subida entra");
}
{
  const r = await subir({ veces: 2, con: vencido });
  assert.equal(r.tokens, 1, "una sola renovación aunque vuelva a fallar");
  assert.match(r.estado.message, /Tu sesión venció/);
  say("ok  un segundo 401 tras renovar no entra en bucle");
}
{
  const r = await subir({ con: { status: 403, body: { code: "42501", details: null, hint: null, message: "new row violates row-level security policy" } } });
  assert.equal(r.tokens, 0, "un 403 de reglas no renueva");
  assert.match(r.estado.message, /Supabase no dejó guardar/);
  say("ok  403/42501 sin cambios");
}
// Al final: si la renovación falla, la librería cierra la sesión del cliente.
{
  const r = await subir({ con: vencido, renovar: false });
  assert.equal(r.tokens, 1, "intenta renovar");
  assert.equal(r.estado.state, "error");
  assert.match(r.estado.message, /Tu sesión venció\. Sal y vuelve a entrar\./, "si no se renueva, el mensaje de siempre");
  assert.equal(r.estado.pending, true, "lo local queda pendiente");
  say("ok  si la renovación falla, pide volver a entrar y no pierde nada");
}
say("PASS fase4 sesión vencida: un 401 JWT expired renueva la sesión una vez antes de pedir salir");
process.exit(0);
