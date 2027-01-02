// PF-AUDIT-115 y PF-AUDIT-117 (1 ene 2027). Desde #797 pagan una deuda los
// movimientos de «Deuda» y de «Fijo» con su nombre (decisión de Axcel del
// 31 dic). Dos renombres dejaban atrás los pagos «Fijo»:
//  - renombrar la deuda solo arrastraba la sección «Deuda» (#715);
//  - renombrar el renglón «Fijo» que se llama como la deuda arrastraba sus
//    gastos y se los quitaba a la deuda.
// Aquí, en el almacén del navegador y en SQLite: la cuota fija de $300 sigue
// contando tras renombrar la deuda (y su recurrente fijo nace con el nombre
// nuevo), y renombrar el renglón fijo no le quita el pago a la deuda.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { weekOf } from "./finance.js";

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi, seedToModel } = await import("../src/clientStore.js");
const { initialData } = await import("./initial.js");
const { openDb, replaceModel } = await import("./db.js");

const failures = [];
async function check(name, fn) {
  try { await fn(); console.log(`ok  ${name}`); }
  catch (error) { failures.push(`${name}: ${error.message}`); }
}

const today = new Date();
const mesActual = (state) => state.months.plan.concat(state.months.history).find((m) => m.year === today.getFullYear() && m.month === today.getMonth() + 1);
// The balance is anchored today by patchDebt. A payment dated the first of
// the month would predate that anchor on all later days and cannot reduce it.
const hoy = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
const deuda = (state, name) => state.debts.rows.find((row) => row.name === name);

/** Arma el hogar con la API real del navegador y devuelve el modelo guardado. */
async function modeloBase() {
  store.clear();
  store.set("panel-financiero-model-v1", JSON.stringify(seedToModel(initialData(today))));
  await clientApi.state();
  let state = await clientApi.createDebt({ name: "Carro" });
  const id = deuda(state, "Carro").id;
  await clientApi.patchDebt(id, { currentBalance: 5000, originalBalance: 5000, minPayment: 300, dueDay: 15, apr: 0.07 });
  state = await clientApi.createBudget({ group: "fijo", name: "Carro", monthlyAmount: 300, dueDay: 15 });
  await clientApi.createTxn({ monthId: mesActual(state).id, week: weekOf(today, today.getFullYear(), today.getMonth()+1), section: "fijo", name: "Carro", amount: 300, date: hoy, accountId: null });
  await clientApi.createRecurring({ kind: "recurring", cadence: "monthly", name: "Carro", amount: 300, section: "fijo", category: "Carro", startDate: hoy });
  return JSON.parse(store.get("panel-financiero-model-v1"));
}

async function casos(api, etiqueta, idDeuda) {
  await check(`${etiqueta}: la cuota fija cuenta antes de renombrar`, async () => {
    const state = await api.state();
    assert.equal(deuda(state, "Carro").totalPaid, 300);
  });
  await check(`${etiqueta}: renombrar la deuda arrastra la cuota fija (PF-AUDIT-115)`, async () => {
    const state = await api.patchDebt(idDeuda, { name: "Carro Honda" });
    const d = deuda(state, "Carro Honda");
    assert.ok(d, "la deuda tiene el nombre nuevo");
    assert.equal(d.totalPaid, 300, "la cuota fija sigue contando como pago");
    assert.equal(d.balanceAfter, 4700);
  });
  await check(`${etiqueta}: el recurrente fijo toma el nombre nuevo`, async () => {
    const state = await api.state();
    const rec = (state.recurring || []).find((r) => r.section === "fijo");
    if (rec) assert.equal(rec.name, "Carro Honda");
  });
  await check(`${etiqueta}: renombrar el renglón fijo no le quita el pago a la deuda (PF-AUDIT-117)`, async () => {
    const state = await api.state();
    const linea = (state.budget?.fijo?.lines || []).find((l) => l.name === "Carro Honda");
    assert.ok(linea, "el renglón fijo siguió a la deuda");
    const after = await api.patchBudget(linea.id, { name: "Cuota del carro", monthlyAmount: 300 });
    assert.equal(deuda(after, "Carro Honda").totalPaid, 300, "la deuda conserva su pago");
  });
}

// --- Almacén del navegador ---------------------------------------------------
const modelo = await modeloBase();
const idDeuda = modelo.debts.find((d) => d.name === "Carro").id;
store.set("panel-financiero-model-v1", JSON.stringify(modelo));
await casos(clientApi, "navegador", idDeuda);

// --- SQLite (modo servidor) ----------------------------------------------------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-renombrar-")), file = path.join(dir, "test.db");
const port = Number(process.env.PF_RENOMBRAR_PORT || 8861), base = "http://127.0.0.1:" + port;
let server, log = "";
async function call(route, body, method = body == null ? "GET" : "POST") {
  const response = await fetch(base + route, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(`${route} ${response.status}: ${data?.error || ""}`);
  return data;
}
const sqliteApi = {
  state: () => call("/api/state"),
  patchDebt: (id, body) => call(`/api/debts/${id}`, body, "PATCH"),
  patchBudget: (id, body) => call(`/api/budget/${id}`, body, "PATCH"),
};
try {
  const db = openDb(file); replaceModel(db, modelo); db.close();
  server = spawn(process.execPath, [new URL("./index.js", import.meta.url).pathname], { env: { ...process.env, DB_PATH: file, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (v) => (log += v)); server.stderr.on("data", (v) => (log += v));
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    try { up = (await fetch(base + "/api/health")).ok; } catch { /* arrancando */ }
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  if (!up) throw new Error("No arrancó el servidor: " + log);
  await casos(sqliteApi, "SQLite", idDeuda);
} finally {
  server?.kill();
  fs.rmSync(dir, { recursive: true, force: true });
}

if (failures.length) { console.error(failures.join("\n")); process.exit(1); }
console.log("PASS renombrar deuda y renglón fijo sin perder pagos (PF-AUDIT-115, PF-AUDIT-117)");
