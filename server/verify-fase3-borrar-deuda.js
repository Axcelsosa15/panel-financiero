/**
 * Fase 3 de la auditoría, PF-AUDIT-020 (Axcel eligió «Empezar de cero» el
 * 31 dic 2026): borrar una deuda dejaba vivos sus previstos pendientes, que
 * seguían restando en Futuro y Liquidez, y una deuda nueva con el mismo nombre
 * heredaba sus pagos y nacía pagada. Ahora sus previstos pendientes se van con
 * ella, los pagos se quedan como historial y una deuda nueva con ese nombre
 * empieza sin pagos; lo que se pague después sí le cuenta. Navegador y servidor.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute, isoDate } from "./finance.js";

const today = new Date();
const hoy = isoDate(today);
const futuro = isoDate(new Date(today.getFullYear(), today.getMonth() + 1, 10));

async function historia(api, label) {
  let m = await api.model();
  const monthId = m.months.find((x) => x.year === today.getFullYear() && x.month === today.getMonth() + 1)?.id ?? m.months.at(-1).id;
  await api.createDebt({ name: "QA Visa" });
  m = await api.model();
  const visa = m.debts.find((d) => d.name === "QA Visa").id;
  await api.patchDebt(visa, { originalBalance: 500, currentBalance: 500, minPayment: 50, dueDay: 28 });
  await api.createTxn({ monthId, week: 1, section: "deuda", name: "QA Visa", amount: 200, date: hoy });
  await api.createPayment({ debtName: "QA Visa", amount: 100, date: hoy });
  await api.createPlan({ name: "QA Abono Visa", amount: 150, dueDate: futuro, section: "deuda", category: "QA Visa" });
  await api.createPlan({ name: "QA Luz", amount: 60, dueDate: futuro, section: "fijo", category: "QA Luz" });
  m = await api.model();
  const pagadoAntes = compute(m, today).debts.rows.find((d) => d.name === "QA Visa").totalPaid;
  assert.equal(pagadoAntes, 300, `${label}: la deuda cuenta sus pagos`);

  await api.deleteDebt(visa);
  m = await api.model();
  assert.ok(!m.debts.some((d) => d.name === "QA Visa"), `${label}: la deuda se borra`);
  assert.deepEqual(m.plans.filter((p) => p.name.startsWith("QA ")).map((p) => p.name), ["QA Luz"], `${label}: el previsto pendiente de la deuda se va con ella; los demás se quedan`);
  assert.ok(m.txns.some((t) => t.name === "QA Visa" && t.amount === 200), `${label}: el pago anotado se queda como historial`);
  assert.ok(m.manualPayments.some((p) => p.debtName === "QA Visa" && p.amount === 100), `${label}: el pago suelto se queda`);

  await api.createDebt({ name: "QA Visa" });
  m = await api.model();
  const nueva = m.debts.find((d) => d.name === "QA Visa").id;
  await api.patchDebt(nueva, { originalBalance: 300, currentBalance: 300, minPayment: 30, dueDay: 28 });
  m = await api.model();
  let row = compute(m, today).debts.rows.find((d) => d.name === "QA Visa");
  assert.equal(row.totalPaid, 0, `${label}: la deuda nueva con el mismo nombre empieza sin pagos`);
  assert.ok(!(row.percentPaid > 0), `${label}: y no nace pagada`);

  await api.createTxn({ monthId, week: 2, section: "deuda", name: "QA Visa", amount: 40, date: hoy });
  m = await api.model();
  row = compute(m, today).debts.rows.find((d) => d.name === "QA Visa");
  assert.equal(row.totalPaid, 40, `${label}: lo que se paga después sí le cuenta`);
  console.log(`ok  ${label}: borrar una deuda quita sus previstos y una nueva con su nombre empieza de cero`);
}

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { clientApi } = await import("../src/clientStore.js");
const cli = (name) => (...args) => clientApi[name](...args);
await historia({ model: async () => clientApi.exportModel(), createDebt: cli("createDebt"), patchDebt: cli("patchDebt"), deleteDebt: cli("deleteDebt"),
  createTxn: cli("createTxn"), createPayment: cli("createPayment"), createPlan: cli("createPlan") }, "navegador");

const PORT = Number(process.env.VERIFY_PORT || 8833), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-borrar-deuda-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const server = spawn(process.execPath, [path.join(root, "server", "index.js")], { env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
const call = async (method, route, body) => {
  const r = await fetch(`${BASE}${route}`, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (r.status >= 400) throw new Error(`${method} ${route}: ${JSON.stringify(data)}`);
  return data;
};
try {
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 150)); }
  await historia({ model: () => call("GET", "/api/export.json"), createDebt: (b) => call("POST", "/api/debts", b), patchDebt: (id, b) => call("PATCH", `/api/debts/${id}`, b),
    deleteDebt: (id) => call("DELETE", `/api/debts/${id}`), createTxn: (b) => call("POST", "/api/txns", b), createPayment: (b) => call("POST", "/api/payments", b),
    createPlan: (b) => call("POST", "/api/plans", b) }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS fase 3 borrar deuda: sus previstos se van, los pagos quedan y una deuda nueva con su nombre empieza de cero, en los dos almacenes");
