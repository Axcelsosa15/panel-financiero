/**
 * Sprint I (30 dic 2026): un id que se reutiliza no hereda vínculos viejos.
 * AUD-035: borrar el pago de un previsto lo deja pendiente aunque el siguiente
 * movimiento reciba el mismo id. AUD-064: no se borra una cuenta que usa una
 * transferencia prevista. Navegador y servidor Node.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Fecha fija (sin depender del reloj): el hogar sintético trae diciembre 2026.
const hoy = new Date(2026, 11, 30);
const iso = "2026-12-30";

async function previsto(api, label) {
  const st = await api.model();
  const month = st.months.find((m) => m.year === hoy.getFullYear() && m.month === hoy.getMonth() + 1 && m.kind === "plan") || st.months[0];
  await api.createPlan({ name: "QA Seguro", section: "fijo", amount: 300, dueDate: iso });
  let m = await api.model();
  const plan = m.plans.find((p) => p.name === "QA Seguro");
  await api.payPlan(plan.id, { date: iso });
  m = await api.model();
  const pagado = m.plans.find((p) => p.id === plan.id).paidTxnId;
  assert.ok(pagado != null, `${label}: el previsto quedó pagado`);
  await api.deleteTxn(pagado);
  m = await api.model();
  assert.equal(m.plans.find((p) => p.id === plan.id).paidTxnId ?? null, null, `${label}: borrar el pago deja el previsto pendiente en lo guardado`);
  await api.createTxn({ monthId: month.id, week: 1, section: "variable", name: "QA Alimentos", amount: 12.5 });
  m = await api.model();
  const nuevo = m.txns.find((t) => t.name === "QA Alimentos");
  assert.equal(m.plans.find((p) => p.id === plan.id).paidTxnId ?? null, null, `${label}: el movimiento nuevo (id ${nuevo.id}) no «paga» el previsto`);
  console.log(`ok  ${label}: un id reutilizado no vuelve a pagar un previsto`);
}

// --- navegador -----------------------------------------------------------------
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { clientApi, seedToModel } = await import("../src/clientStore.js");

// AUD-064 (navegador): la cuenta de una transferencia prevista no se borra.
let conPrevisto;
{
  const { initialData } = await import("./initial.js");
  const { applyAssistedBatch, blankPlannerRow, expandPlannerRows, plannerPeriod, plannerMatchProof } = await import("./assistedPlanning.js");
  const today = new Date(2026, 11, 30), fail = (m) => { throw new Error(m); };
  const base = seedToModel(initialData(today));
  base.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 500, sortOrder: 1 }, { id: 2, name: "Efectivo QA", kind: "efectivo", openingBalance: 50, sortOrder: 2 }, { id: 3, name: "Viejo QA", kind: "banco", openingBalance: 0, sortOrder: 3 }];
  base.txns = []; base.plans = [];
  const transfer = { ...blankPlannerRow("transferencia", "a".repeat(32)), name: "Traspaso QA", amount: "75", date: "2026-12-31", accountId: 1, toAccountId: 3, cadence: "monthly", future: true };
  const { entries } = expandPlannerRows([transfer], plannerPeriod({ year: 2026, month: 12 }), base.accounts);
  const templates = [{ id: transfer.id, section: "transferencia", name: transfer.name, amount: 75, date: transfer.date, cadence: "monthly", category: null, accountId: 1, toAccountId: 3 }];
  const proof = plannerMatchProof(entries, { storedPlans: [], settings: base.settings, accounts: base.accounts, ledger: [{ transactions: [] }] });
  base.plans = applyAssistedBatch(base, entries, proof, fail, templates);
  conPrevisto = structuredClone(base);
  await clientApi.importModel(base, { replace: true });
  await previsto({
    model: async () => clientApi.exportModel(),
    createPlan: (b) => clientApi.createPlan(b), payPlan: (id, b) => clientApi.payPlan(id, b),
    deleteTxn: (id) => clientApi.deleteTxn(id), createTxn: (b) => clientApi.createTxn(b),
  }, "navegador");
  await assert.rejects(() => Promise.resolve().then(() => clientApi.deleteAccount(3)), /transferencias previstas/, "no se borra la cuenta del previsto");
  assert.ok(clientApi.exportModel().accounts.some((a) => a.id === 3));
  await clientApi.deleteAccount(2);
  assert.ok(!clientApi.exportModel().accounts.some((a) => a.id === 2), "una cuenta sin previstos sí se borra");
  console.log("ok  navegador: la cuenta de una transferencia prevista no se borra");
}

// --- servidor Node ---------------------------------------------------------------
const PORT = Number(process.env.VERIFY_PORT || 8813), BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-ids-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
{
  const { openDb, replaceModel } = await import("./db.js");
  const { normalizeImportModel } = await import("./importModel.js");
  const db = openDb(path.join(workDir, "panel.db"));
  try { replaceModel(db, normalizeImportModel(conPrevisto)); } finally { db.close(); }
}
const server = spawn(process.execPath, [path.join(root, "server", "index.js")], { env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
const call = async (method, route, body) => {
  const r = await fetch(`${BASE}${route}`, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  const data = await r.json().catch(() => null);
  if (r.status >= 400) throw new Error(`${method} ${route}: ${JSON.stringify(data)}`);
  return data;
};
try {
  for (let i = 0; i < 60; i += 1) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* arrancando */ } await new Promise((r) => setTimeout(r, 150)); }
  await previsto({
    model: () => call("GET", "/api/export.json"),
    createPlan: (b) => call("POST", "/api/plans", b), payPlan: (id, b) => call("POST", `/api/plans/${id}/pay`, b),
    deleteTxn: (id) => call("DELETE", `/api/txns/${id}`), createTxn: (b) => call("POST", "/api/txns", b),
  }, "servidor");
  await assert.rejects(() => call("DELETE", "/api/accounts/3"), /transferencias previstas/, "servidor: no se borra la cuenta del previsto");
  console.log("ok  servidor: la cuenta de una transferencia prevista no se borra");
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
}
console.log("PASS sprint I ids: previsto que no se vuelve a pagar y cuenta de un previsto que no se borra");
