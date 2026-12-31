/**
 * Fase 3 de la auditoría, PF-AUDIT-016 (30 dic 2026): quitar una cuenta de
 * inversión que mide una meta dejaba la meta con `investmentAccountId = null`,
 * que para el cálculo significa «todo el portafolio». Una meta de $7,000.00
 * sobre «Roth IRA» ($1,000.00) pasaba de 14 % a 143 % y contaba como cumplida.
 * Ahora la cuenta no se deja quitar mientras una meta la mida, como ya pasa con
 * una cuenta ligada a categorías. Navegador y servidor Node.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildInvestments, buildEquity, buildSavings } from "./financeBalances.js";

function metas(model) {
  const inv = buildInvestments(model);
  const equity = buildEquity(inv, buildSavings(model, []), 0);
  return { inv, onTrack: equity.goalsOnTrack };
}

async function historia(api, label) {
  await api.createInvestmentAccount({ name: "QA Roth IRA" });
  await api.createInvestmentAccount({ name: "QA Brokerage" });
  let m = await api.model();
  const roth = m.investmentAccounts.find((a) => a.name === "QA Roth IRA").id;
  const broker = m.investmentAccounts.find((a) => a.name === "QA Brokerage").id;
  await api.createInvestment({ name: "QA VTI", assetClass: "otro", currentValue: 1000, investmentAccountId: roth });
  await api.createInvestment({ name: "QA QQQ", assetClass: "otro", currentValue: 9000, investmentAccountId: broker });
  await api.createInvestmentGoal({ name: "QA Llenar Roth 2027", targetAmount: 7000, investmentAccountId: roth });
  m = await api.model();
  const antes = metas(m);
  const meta = () => metas(m).inv.goals.rows.find((g) => g.name === "QA Llenar Roth 2027");
  assert.equal(meta().progressPct.toFixed(4), "0.1429", `${label}: la meta mide solo Roth IRA`);
  assert.equal(antes.onTrack, 0, `${label}: la meta no está cumplida`);

  await assert.rejects(async () => api.deleteInvestmentAccount(roth), /QA Llenar Roth 2027/, `${label}: no se quita la cuenta que mide una meta, y el aviso la nombra`);
  m = await api.model();
  assert.ok(m.investmentAccounts.some((a) => a.id === roth), `${label}: la cuenta sigue`);
  assert.equal(meta().investmentAccountId, roth, `${label}: la meta conserva su cuenta`);
  assert.equal(meta().progressPct.toFixed(4), "0.1429", `${label}: el avance no salta a todo el portafolio`);
  assert.equal(metas(m).onTrack, 0, `${label}: «Metas cumplidas» no sube`);

  // Con la meta pasada a otra cuenta (o a todo el portafolio, elegido a mano), ya se puede quitar.
  await api.patchInvestmentGoal(m.investmentGoals.find((g) => g.name === "QA Llenar Roth 2027").id, { investmentAccountId: broker });
  await api.deleteInvestmentAccount(roth);
  m = await api.model();
  assert.ok(!m.investmentAccounts.some((a) => a.id === roth), `${label}: sin metas ligadas, la cuenta se quita`);
  assert.equal(m.investments.find((r) => r.name === "QA VTI").investmentAccountId ?? null, null, `${label}: su posición queda sin cuenta, como antes`);
  assert.equal(meta().investmentAccountId, broker, `${label}: la meta movida no cambia`);
  console.log(`ok  ${label}: una cuenta que mide una meta no se quita sin cambiar antes la meta`);
}

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { clientApi } = await import("../src/clientStore.js");
const cli = (name) => (...args) => clientApi[name](...args);
await historia({ model: async () => clientApi.exportModel(), createInvestmentAccount: cli("createInvestmentAccount"), createInvestment: cli("createInvestment"),
  createInvestmentGoal: cli("createInvestmentGoal"), patchInvestmentGoal: cli("patchInvestmentGoal"), deleteInvestmentAccount: cli("deleteInvestmentAccount") }, "navegador");

const PORT = Number(process.env.VERIFY_PORT || 8831), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-metas-cuenta-"));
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
  await historia({ model: () => call("GET", "/api/export.json"), createInvestmentAccount: (b) => call("POST", "/api/investment-accounts", b),
    createInvestment: (b) => call("POST", "/api/investments", b), createInvestmentGoal: (b) => call("POST", "/api/investment-goals", b),
    patchInvestmentGoal: (id, b) => call("PATCH", `/api/investment-goals/${id}`, b), deleteInvestmentAccount: (id) => call("DELETE", `/api/investment-accounts/${id}`) }, "servidor");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS fase 3 metas de inversión: quitar la cuenta no pasa la meta a todo el portafolio, en los dos almacenes");
