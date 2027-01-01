/**
 * Sprint I (30 dic 2026): renombrar no despega pagos ni gastos de otra sección.
 * AUD-031 (categoría ≠ pagos de deuda), AUD-033 (deuda solo su sección y sus
 * pagos sueltos), AUD-034 (renglón arrastra sus gastos y su categoría).
 * La misma historia corre contra el almacén del navegador y el servidor Node.
 */
import "./test-seed-clock.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

async function historia(api, label) {
  const st0 = await api.state();
  const monthId = st0.months?.[0]?.id ?? st0.activeMonth?.id;
  await api.createDebt({ name: "QA Carro", currentBalance: 1000, minPayment: 100 });
  await api.createDebt({ name: "QA Gym", currentBalance: 300, minPayment: 30 });
  for (const name of ["QA Carro", "QA Gym", "QA Comida"]) await api.createCategory({ group: "variable", name });
  await api.createBudget({ group: "variable", name: "QA Carro", monthlyAmount: 150 });
  await api.createBudget({ group: "variable", name: "QA Comida", monthlyAmount: 300 });
  await api.createBudget({ group: "variable", name: "QA Ropa", monthlyAmount: 50, week: 1 });
  await api.createBudget({ group: "variable", name: "QA Ropa", monthlyAmount: 50, week: 2, allowDuplicate: true });
  for (const [section, name, amount] of [["variable", "QA Carro", 40], ["deuda", "QA Carro", 100], ["deuda", "QA Gym", 30], ["variable", "QA Comida", 30], ["variable", "QA Ropa", 12]])
    await api.createTxn({ monthId, week: 1, section, name, amount });
  await api.createPayment({ debtName: "QA Carro", amount: 20, date: "2026-11-04" });

  // AUD-033: renombrar la deuda solo toca su sección y sus pagos sueltos.
  let m = await api.model();
  await api.patchDebt(m.debts.find((d) => d.name === "QA Carro").id, { name: "QA Préstamo" });
  m = await api.model();
  const nombres = (section) => m.txns.filter((t) => t.section === section).map((t) => t.name).sort();
  assert.ok(["QA Gym", "QA Préstamo"].every((n) => nombres("deuda").includes(n)) && !nombres("deuda").includes("QA Carro"), `${label}: el pago de la deuda sigue a la deuda`);
  assert.ok(nombres("variable").includes("QA Carro"), `${label}: el gasto variable «QA Carro» no es la deuda`);
  assert.ok(m.categories.some((c) => c.group === "variable" && c.name === "QA Carro"), `${label}: la categoría variable no cambia`);
  assert.ok(m.budgetLines.some((b) => b.group === "variable" && b.name === "QA Carro"), `${label}: el renglón variable no cambia`);
  assert.ok(m.manualPayments.some((p) => p.debtName === "QA Préstamo") && !m.manualPayments.some((p) => p.debtName === "QA Carro"), `${label}: el pago suelto sigue a la deuda`);

  // AUD-031: renombrar la categoría variable «Gym» no renombra el pago de la deuda «Gym».
  await api.patchCategory(m.categories.find((c) => c.group === "variable" && c.name === "QA Gym").id, { name: "QA Gimnasio" });
  m = await api.model();
  assert.ok(m.txns.some((t) => t.section === "deuda" && t.name === "QA Gym"), `${label}: el pago de la deuda Gym queda ligado`);

  // AUD-034: renombrar un renglón único arrastra sus gastos y su categoría.
  await api.patchBudget(m.budgetLines.find((b) => b.name === "QA Comida").id, { name: "QA Super" });
  m = await api.model();
  assert.ok(m.txns.some((t) => t.section === "variable" && t.name === "QA Super"), `${label}: el gasto sigue al renglón`);
  assert.ok(!m.txns.some((t) => t.name === "QA Comida"), `${label}: sin gastos huérfanos`);
  assert.ok(m.categories.some((c) => c.group === "variable" && c.name === "QA Super"), `${label}: la categoría sigue al renglón`);

  // Ambiguo (dos renglones «Ropa» en semanas distintas): solo cambia el renglón.
  await api.patchBudget(m.budgetLines.find((b) => b.name === "QA Ropa" && b.week === 1).id, { name: "QA Moda" });
  m = await api.model();
  assert.ok(m.txns.some((t) => t.name === "QA Ropa"), `${label}: con otro renglón del mismo nombre no se arrastra nada`);
  console.log(`ok  ${label}: renombrar deuda, categoría y renglón sin despegar nada`);
}

// --- navegador -----------------------------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { clientApi } = await import("../src/clientStore.js");
await historia({
  state: () => clientApi.getState ? clientApi.getState() : clientApi.exportModel(),
  model: async () => clientApi.exportModel(),
  createDebt: (b) => clientApi.createDebt(b), patchDebt: (id, b) => clientApi.patchDebt(id, b),
  createCategory: (b) => clientApi.createCategory(b), patchCategory: (id, b) => clientApi.patchCategory(id, b),
  createBudget: (b) => clientApi.createBudget(b), patchBudget: (id, b) => clientApi.patchBudget(id, b),
  createTxn: (b) => clientApi.createTxn(b), createPayment: (b) => clientApi.createPayment(b),
}, "navegador");

// --- servidor Node ---------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8811), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-renombrar-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const server = spawn(process.execPath, ["--import", path.join(root, "server", "test-seed-clock.js"), path.join(root, "server", "index.js")], { env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
const call = async (method, route, body) => {
  const r = await fetch(`${BASE}${route}`, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (r.status >= 400) throw new Error(`${method} ${route}: ${JSON.stringify(data)}`);
  return data;
};
try {
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 150)); }
  await historia({
    state: () => call("GET", "/api/state"),
    model: () => call("GET", "/api/export.json"),
    createDebt: (b) => call("POST", "/api/debts", b), patchDebt: (id, b) => call("PATCH", `/api/debts/${id}`, b),
    createCategory: (b) => call("POST", "/api/categories", b), patchCategory: (id, b) => call("PATCH", `/api/categories/${id}`, b),
    createBudget: (b) => call("POST", "/api/budget", b), patchBudget: (id, b) => call("PATCH", `/api/budget/${id}`, b),
    createTxn: (b) => call("POST", "/api/txns", b), createPayment: (b) => call("POST", "/api/payments", b),
  }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS sprint I renombrar: deuda, categoría y renglón en los dos almacenes");
