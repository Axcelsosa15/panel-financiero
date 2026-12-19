/**
 * Una sola regla de montos en los dos almacenes: sin negativos (salvo el saldo
 * inicial de una cuenta y mover lo apartado), máximo 2 decimales y un tope.
 * Antes cada formulario decidía y el almacén aceptaba -50, 1e9 y 12.345.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { optionalAmount } from "./fieldParsers.js";

const fail = (message) => { throw new Error(message); };

// --- la regla ------------------------------------------------------------------
assert.equal(optionalAmount("1,234.50", fail), 1234.5);
assert.equal(optionalAmount("0", fail), 0);
assert.equal(optionalAmount("", fail), null);
assert.equal(optionalAmount(0.1 + 0.2, fail), 0.3, "redondea el ruido de los decimales");
assert.throws(() => optionalAmount("-50", fail), /negativo/);
assert.throws(() => optionalAmount("12.345", fail), /2 decimales/);
assert.throws(() => optionalAmount("1e9", fail), /demasiado grande/);
assert.equal(optionalAmount("-200", fail, { allowNegative: true }), -200);
console.log("ok  la regla: sin negativos, 2 decimales, tope");

// --- Pages ---------------------------------------------------------------------
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");
const monthId = clientApi.exportModel().months[0].id;
const txn = (amount) => clientApi.createTxn({ monthId, week: 1, section: "variable", name: "X", amount });
const rejectsP = async (label, fn, pattern) => {
  await assert.rejects(async () => fn(), pattern, label);
};
await rejectsP("movimiento negativo", () => txn("-50"), /negativo/);
await rejectsP("movimiento con 3 decimales", () => txn("12.345"), /2 decimales/);
await rejectsP("movimiento enorme", () => txn("1e9"), /demasiado grande/);
await txn("19.99");
assert.equal(clientApi.exportModel().txns.at(-1).amount, 19.99);
await clientApi.createDebt({ name: "Tarjeta" });
const debtId = clientApi.exportModel().debts.at(-1).id;
await rejectsP("pago mínimo negativo", () => clientApi.patchDebt(debtId, { minPayment: "-30" }), /negativo/);
await rejectsP("saldo de deuda negativo", () => clientApi.patchDebt(debtId, { currentBalance: "-1" }), /negativo/);
await rejectsP("pago suelto negativo", () => clientApi.createPayment({ debtName: "Tarjeta", amount: "-5" }), /negativo/);
await rejectsP("presupuesto negativo", () => clientApi.createBudget({ group: "variable", name: "Comida", monthlyAmount: "-1" }), /negativo/);
await rejectsP("gasto planeado negativo", () => clientApi.createPlan({ name: "Renta", amount: "-1" }), /negativo/);
await clientApi.createAccount({ name: "Banco", kind: "banco", openingBalance: "-200" });
assert.equal(clientApi.exportModel().accounts.at(-1).openingBalance, -200, "una cuenta puede empezar en rojo");
await rejectsP("saldo inicial enorme", () => clientApi.createAccount({ name: "B2", kind: "banco", openingBalance: "-1e12" }), /demasiado grande/);
const txnId = clientApi.exportModel().txns.at(-1).id;
await rejectsP("editar a negativo", () => clientApi.patchTxn(txnId, { amount: "-1" }), /negativo/);
console.log("ok  Pages: la misma regla en movimientos, deudas, pagos, presupuesto, planes y cuentas");

// --- Importar usa la misma regla ----------------------------------------------
{
  const { normalizeImportModel } = await import("./importModel.js");
  const base = clientApi.exportModel();
  const withAmount = (amount) => ({ ...structuredClone(base), txns: [{ id: 1, monthId, week: 1, section: "variable", name: "X", amount }] });
  assert.throws(() => normalizeImportModel(withAmount(-5)), /negativo/);
  assert.throws(() => normalizeImportModel(withAmount(12.345)), /2 decimales/);
  assert.equal(normalizeImportModel(withAmount("19.99")).txns[0].amount, 19.99);
  const redAccount = { ...structuredClone(base), txns: [], accounts: [{ id: 1, name: "B", kind: "banco", openingBalance: -200 }] };
  assert.equal(normalizeImportModel(redAccount).accounts[0].openingBalance, -200);
  console.log("ok  Importar: la misma regla de montos");
}

// --- Node ----------------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8798);
const BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-regla-montos-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const server = spawn(process.execPath, [path.join(root, "server", "index.js")], {
  env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
const call = async (method, route, body) => {
  const response = await fetch(`${BASE}${route}`, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  return { status: response.status, data: await response.json().catch(() => null) };
};
try {
  for (let i = 0; i < 60; i += 1) {
    try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* arrancando */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  const st = (await call("GET", "/api/state")).data;
  const month = st.months?.[0]?.id ?? st.activeMonth?.id;
  const post = (amount) => call("POST", "/api/txns", { monthId: month, week: 1, section: "variable", name: "X", amount });
  assert.equal((await post(-50)).status, 400);
  assert.equal((await post("12.345")).status, 400);
  assert.equal((await post(1e9)).status, 400);
  assert.ok((await post("19.99")).status < 400);
  assert.equal((await call("POST", "/api/accounts", { name: "Banco", kind: "banco", openingBalance: -200 })).status < 400, true);
  const debt = await call("POST", "/api/debts", { name: "T" });
  assert.ok(debt.status < 400, JSON.stringify(debt.data));
  const debtId = debt.data.debts?.rows?.at?.(-1)?.id ?? debt.data.debts?.at?.(-1)?.id ?? (debt.data.debtRows || []).at(-1)?.id;
  assert.ok(debtId, "no encontré la deuda creada");
  assert.equal((await call("PATCH", `/api/debts/${debtId}`, { minPayment: -30 })).status, 400);
  console.log("ok  Node: la misma regla");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
