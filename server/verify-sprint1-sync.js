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
// AUD-040: with a confirmed cached base, the next CRUD write can reclaim only
// that derived copy; the financial model, owner and lost-ACK proof stay intact.
await entrar();
const metaKey = `${STORAGE_KEY}.sync`;
const originMeta = JSON.parse(store.get(metaKey));
const before = store.get(STORAGE_KEY);
const pendingPush = {rev:originMeta.baseRev+1,fingerprint:"qa-proof"};
store.set(metaKey,JSON.stringify({...originMeta,pendingPush,dirty:true,extra:"preserve"}));
const originalSet = localStorage.setItem;
let writes = 0;
localStorage.setItem = (key,value) => {
  if (key===STORAGE_KEY) {
    writes++;
    if(JSON.parse(store.get(metaKey)).base) throw Object.assign(new Error("full"),{name:"QuotaExceededError"});
  }
  originalSet(key,value);
};
try {
  await clientApi.createDebt({name:"Cuota QA"});
  assert.equal(writes,2);
  assert.equal(clientApi.exportModel().debts.filter(d=>d.name==="Cuota QA").length,1);
  assert.notEqual(store.get(STORAGE_KEY),before);
  assert.deepEqual(JSON.parse(store.get(metaKey)),{...originMeta,base:null,pendingPush,dirty:true,extra:"preserve"});
} finally {localStorage.setItem=originalSet;}
say("ok AUD-040: CRUD retry after confirmed base compaction preserves ACK metadata");
// No other account, unverifiable revision, absent base or unconfirmed write
// may authorize reclaim. A second failure must not change the financial model.
for (const [label, change, mode, expectedWrites, clears] of [
  ["foreign owner",m=>({...m,userId:"other"}),"all",1,false],
  ["no confirmed revision",m=>({...m,baseRev:null}),"all",1,false],
  ["already compact",m=>({...m,base:null}),"all",1,false],
  ["meta rejected",m=>m,"meta-reject",1,false],
  ["meta ignored",m=>m,"meta-ignore",1,false],
  ["second model write fails",m=>m,"all",2,true],
]) {
  await entrar();
  const meta = {...change(JSON.parse(store.get(metaKey))),pendingPush,dirty:true};
  store.set(metaKey,JSON.stringify(meta));
  const old = store.get(STORAGE_KEY);
  let count = 0;
  localStorage.setItem = (key,value) => {
    if(key===STORAGE_KEY){count++;throw Object.assign(new Error("quota"),{name:"QuotaExceededError"});}
    if(key===metaKey && mode==="meta-reject") throw Object.assign(new Error("quota"),{name:"QuotaExceededError"});
    if(key===metaKey && mode==="meta-ignore") return;
    originalSet(key,value);
  };
  try {
    await assert.rejects(async()=>clientApi.createDebt({name:"No debe guardarse"}),e=>e.kind==="cuota"&&!e.message.includes("borra movimientos"));
    assert.equal(count,expectedWrites,label);
    assert.equal(store.get(STORAGE_KEY),old,label);
    assert.deepEqual(JSON.parse(store.get(metaKey)),clears?{...meta,base:null}:meta,label);
  }finally{localStorage.setItem=originalSet;}
}
say("ok AUD-040: foreign owner, revision absent, base absent, rejected/ignored meta and second failure");
// Observed concurrent household change between compaction and retry is never overwritten.
await entrar();
const concurrent = {...JSON.parse(store.get(STORAGE_KEY)),household:{...clientApi.exportModel().household,name:"Otra pestaña QA"}};
let concurrentWrites=0;
localStorage.setItem=(key,value)=>{
  if(key===STORAGE_KEY){concurrentWrites++;throw Object.assign(new Error("quota"),{name:"QuotaExceededError"});}
  originalSet(key,value);
  if(key===metaKey) originalSet(STORAGE_KEY,JSON.stringify(concurrent));
};
try{
  await assert.rejects(async()=>clientApi.createDebt({name:"No debe guardarse"}),e=>e.kind==="cuota");
  assert.equal(concurrentWrites,1);
  assert.equal(store.get(STORAGE_KEY),JSON.stringify(concurrent));
}finally{localStorage.setItem=originalSet;}
say("ok AUD-040: an observed concurrent model update is not overwritten");


// Real recovery path: a confirmed revision is recoverable after compaction;
// an independent remote edit still merges with the successful offline CRUD.
await entrar();
const oldRev=fila.rev;
let modelWrites=0;
localStorage.setItem=(key,value)=>{
  if(key===STORAGE_KEY && ++modelWrites===1) throw Object.assign(new Error("quota"),{name:"QuotaExceededError"});
  originalSet(key,value);
};
try{await clientApi.createDebt({name:"Persistencia QA"});}finally{localStorage.setItem=originalSet;}
assert.equal(JSON.parse(store.get(metaKey)).base,null);
fila={rev:oldRev+1,model:{...clone(fila.model),household:{...fila.model.household,name:"Remoto QA"}},updated_at:"",device:"otro"};
versiones.set(fila.rev,clone(fila.model));
await cloud.syncNow();
assert.equal(cloud.getStatus().state,"ok",cloud.getStatus().message);
assert.equal(fila.model.debts.filter(d=>d.name==="Persistencia QA").length,1);
assert.equal(fila.model.household.name,"Remoto QA");
assert.equal(clientApi.exportModel().household.name,"Remoto QA");
say("ok AUD-040: durable confirmed revision recovered and competing remote edit preserved");
// Refusing both full and compact ACK metadata must still prevent a cloud push.
await entrar();
await clientApi.createDebt({name:"Prueba ACK QA"});
const durableLocal=store.get(STORAGE_KEY), revokedRev=fila.rev;
localStorage.setItem=(key,value)=>{
  if(key===metaKey && JSON.parse(value).pendingPush) throw Object.assign(new Error("quota"),{name:"QuotaExceededError"});
  originalSet(key,value);
};
try{await cloud.syncNow();}finally{localStorage.setItem=originalSet;}
assert.equal(fila.rev,revokedRev,"no cloud revision without durable proof");
assert.equal(store.get(STORAGE_KEY),durableLocal,"retain local mutation exactly");
say("ok AUD-040: refusal of full and compact ACK proof blocks push");

// AUD-066: oversized compact payload is never sent or marked pending ACK.
await entrar();
const capacityBase=fila.rev;
const large=clientApi.exportModel();
large.settings.qaCapacity="ñ".repeat(2100000);
const largeRaw=JSON.stringify(large);
assert.ok(new TextEncoder().encode(largeRaw).length>4000000);
store.set(STORAGE_KEY,largeRaw);
store.set(metaKey,JSON.stringify({...JSON.parse(store.get(metaKey)),dirty:true}));
const durableMeta=JSON.parse(store.get(metaKey));
await cloud.syncNow();
assert.equal(cloud.getStatus().state,"error");
assert.match(cloud.getStatus().message,/4 MB/);
assert.equal(fila.rev,capacityBase,"no envío de un hogar que no cabe");
assert.equal(store.get(STORAGE_KEY),largeRaw,"el hogar local se conserva íntegro");
assert.deepEqual(JSON.parse(store.get(metaKey)).pendingPush,durableMeta.pendingPush,"no inventa comprobante de subida");
await cloud.syncNow();
assert.equal(fila.rev,capacityBase,"otro intento tampoco envía");
delete large.settings.qaCapacity;
large.settings.qaCapacity="x".repeat(1000000);
store.set(STORAGE_KEY,JSON.stringify(large));
await cloud.syncNow();
assert.equal(cloud.getStatus().state,"ok",cloud.getStatus().message);
assert.equal(fila.rev,capacityBase+1,"payload de 1 MB conserva sincronización normal");
assert.equal(fila.model.settings.qaCapacity.length,1000000);
say("PASS AUD-066: preflight UTF-8 >4MB sin envío; 1MB sube normal");

say("PASS sprint I sync: una subida con la respuesta perdida no duplica al editar después");
process.exit(0);
