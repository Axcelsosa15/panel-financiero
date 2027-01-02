/**
 * Fase 3 de la auditoría, PF-AUDIT-020 (Axcel eligió «Empezar de cero» el
 * 31 dic 2026): borrar una deuda dejaba vivos sus previstos pendientes, que
 * seguían restando en Futuro y Liquidez, y una deuda nueva con el mismo nombre
 * heredaba sus pagos y nacía pagada. Ahora sus previstos pendientes se van con
 * ella, los pagos se quedan como historial y una deuda nueva con ese nombre
 * empieza sin pagos; lo que se pague después sí le cuenta. Navegador y servidor.
 */
import "./test-seed-clock.js";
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

  // Renombrar la deuda nueva renombra también los pagos viejos: siguen sin contarle.
  await api.patchDebt(nueva, { name: "QA Visa Nueva" });
  m = await api.model();
  row = compute(m, today).debts.rows.find((d) => d.name === "QA Visa Nueva");
  assert.equal(row.totalPaid, 40, `${label}: renombrarla no le devuelve los pagos viejos`);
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
const server = spawn(process.execPath, ["--import", path.join(root,"server","test-seed-clock.js"), path.join(root, "server", "index.js")], { env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) }, stdio: ["ignore", "pipe", "pipe"] });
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
// Casos de la revisión, en el navegador.
{
  clientApi.applySyncedModel(structuredClone(clientApi.exportModel()));
  let m = clientApi.exportModel();
  const monthId = m.months.find((x) => x.year === today.getFullYear() && x.month === today.getMonth() + 1)?.id ?? m.months.at(-1).id;
  const row = (name) => compute(clientApi.exportModel(), today).debts.rows.find((d) => d.name === name);

  // Una transferencia nueva a la tarjeta no se toma por el pago viejo de la deuda borrada.
  await clientApi.createAccount({ name: "QA Banco", kind: "banco", openingBalance: 1000 });
  await clientApi.createAccount({ name: "QA Tarjeta", kind: "tarjeta" });
  m = clientApi.exportModel();
  const banco = m.accounts.find((a) => a.name === "QA Banco").id, tarjeta = m.accounts.find((a) => a.name === "QA Tarjeta").id;
  await clientApi.createDebt({ name: "QA Tarjeta" });
  let id = clientApi.exportModel().debts.find((d) => d.name === "QA Tarjeta").id;
  await clientApi.patchDebt(id, { accountId: tarjeta, originalBalance: 900, currentBalance: 900 });
  await clientApi.createTxn({ monthId, week: 1, section: "deuda", name: "QA Tarjeta", amount: 100, date: hoy, accountId: banco });
  await clientApi.deleteDebt(id);
  await clientApi.createDebt({ name: "QA Tarjeta" });
  id = clientApi.exportModel().debts.find((d) => d.name === "QA Tarjeta").id;
  await clientApi.patchDebt(id, { accountId: tarjeta, originalBalance: 800, currentBalance: 800 });
  await clientApi.createTransfer({ fromAccountId: banco, toAccountId: tarjeta, amount: 100, monthId, date: hoy });
  assert.equal(row("QA Tarjeta").totalPaid, 100, "la transferencia nueva de $100 a la tarjeta cuenta");

  // El ancla de saldo de la deuda nueva no toma los pagos viejos como vistos.
  const viejo = clientApi.exportModel().txns.find((t) => t.section === "deuda" && t.name === "QA Tarjeta" && t.amount === 100);
  await clientApi.patchDebt(id, { currentBalance: 700 });
  const ancla = clientApi.exportModel().debts.find((d) => d.id === id).balanceConfirmedTxnKeys || [];
  assert.ok(!ancla.some((key) => viejo.creationId && key.includes(viejo.creationId)), "el ancla de saldo no guarda el pago de la deuda borrada");

  // Un fijo con el nombre de la deuda borrada sigue pagado en Próximos.
  await clientApi.createBudget({ group: "fijo", name: "QA Gym", monthlyAmount: 50, dueDay: today.getDate() });
  await clientApi.createDebt({ name: "QA Gym" });
  const gym = clientApi.exportModel().debts.find((d) => d.name === "QA Gym").id;
  await clientApi.createTxn({ monthId, week: 1, section: "fijo", name: "QA Gym", amount: 50, date: hoy, accountId: banco });
  await clientApi.deleteDebt(gym);
  const conBorradas = clientApi.exportModel();
  const sinBorradas = structuredClone(conBorradas);
  delete sinBorradas.settings.pagosDeudasBorradas;
  const gymFijo = (model) => compute(model, today).upcoming.rows.find((r) => r.name === "QA Gym" && r.source === "fijo");
  assert.equal(gymFijo(sinBorradas)?.status, "Pagado ✓", "la prueba necesita el fijo pagado");
  assert.equal(gymFijo(conBorradas)?.status, "Pagado ✓", "borrar la deuda no deja sin pagar el fijo del mismo nombre");

  // Ida y vuelta por SQLite: los pagos sueltos excluidos siguen excluidos.
  const { openDb, replaceModel, loadModel } = await import("./db.js");
  await clientApi.createDebt({ name: "QA Suelto" });
  await clientApi.createPayment({ debtName: "QA Suelto", amount: 60, date: hoy });
  await clientApi.deleteDebt(clientApi.exportModel().debts.find((d) => d.name === "QA Suelto").id);
  await clientApi.createDebt({ name: "QA Suelto" });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-borrar-deuda-sqlite-"));
  try {
    const db = openDb(path.join(dir, "panel.db"));
    replaceModel(db, clientApi.exportModel());
    const vuelta = loadModel(db);
    db.close();
    assert.equal(compute(vuelta, today).debts.rows.find((d) => d.name === "QA Suelto").totalPaid, 0, "tras SQLite el pago suelto viejo sigue sin contar");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log("ok  navegador: transferencia nueva, ancla, fijo homónimo e ida y vuelta por SQLite");
}

// AUD-120: a recycled numeric id is not the same payment if both records
// have independent creation identities. Verify via actual local CRUD.
{
  const { deletedDebtPaymentLookup, withDeletedDebtPayments } = await import("./deletedDebtPayments.js");
  const m=clientApi.exportModel();
  const monthId=m.months.find(x=>x.year===today.getFullYear()&&x.month===today.getMonth()+1)?.id??m.months.at(-1).id;
  await clientApi.createDebt({name:"QA Carro ID"});
  const oldDebt=clientApi.exportModel().debts.find(d=>d.name==="QA Carro ID");
  await clientApi.createTxn({monthId,week:1,section:"deuda",name:oldDebt.name,amount:300,date:hoy});
  const oldRow=clientApi.exportModel().txns.find(r=>r.name===oldDebt.name);
  await clientApi.deleteDebt(oldDebt.id);
  const marked=clientApi.exportModel().settings;
  assert.equal(deletedDebtPaymentLookup(marked)({...oldRow,id:oldRow.id+1000},"txn"),true,"same creationId after remap stays historical");
  await clientApi.deleteTxn(oldRow.id);
  await clientApi.createDebt({name:"QA Moto ID"});
  const freshDebt=clientApi.exportModel().debts.find(d=>d.name==="QA Moto ID");
  await clientApi.patchDebt(freshDebt.id,{originalBalance:2000,currentBalance:2000,minPayment:100,dueDay:28});
  await clientApi.createTxn({monthId,week:1,section:"deuda",name:freshDebt.name,amount:300,date:hoy});
  const after=clientApi.exportModel(),fresh=after.txns.find(r=>r.name===freshDebt.name);
  assert.equal(fresh.id,oldRow.id,"fixture reuses numeric id offline");
  assert.match(oldRow.creationId,/^[a-f0-9]{32}$/);assert.match(fresh.creationId,/^[a-f0-9]{32}$/);
  assert.notEqual(fresh.creationId,oldRow.creationId);
  assert.equal(deletedDebtPaymentLookup(after.settings)(fresh,"txn"),false,"a distinct modern payment must never match the old numeric fingerprint");
  const row=compute(after,today).debts.rows.find(d=>d.id===freshDebt.id);
  assert.equal(row.totalPaid,300);assert.equal(row.owedAfterPayments,1700);
  const {openDb,replaceModel,loadModel}=await import("./db.js");
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"panel-identidad-pago-"));
  try{
    const db=openDb(path.join(dir,"panel.db"));replaceModel(db,after);
    const vuelta=loadModel(db);db.close();
    assert.equal(vuelta.txns.find(t=>t.id===fresh.id).creationId,fresh.creationId);
    assert.equal(compute(vuelta,today).debts.rows.find(d=>d.id===freshDebt.id).totalPaid,300);
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
  // Legacy rows (including SQLite manual payments without creation identity)
  // still match their historical fingerprint; do not infer a new identity.
  const legacy={id:71,date:hoy,amount:40,name:"QA Legacy",section:"deuda"};
  const oldKeys=withDeletedDebtPayments(null,legacy.name,{txns:[legacy]});
  assert.equal(deletedDebtPaymentLookup({pagosDeudasBorradas:oldKeys})(legacy,"txn"),true);
  assert.equal(deletedDebtPaymentLookup({pagosDeudasBorradas:oldKeys})({...legacy,amount:40.01},"txn"),false);
  console.log("ok  identidad moderna independiente de id reusado; huella histórica intacta");
}

console.log("PASS fase 3 borrar deuda: sus previstos se van, los pagos quedan y una deuda nueva con su nombre empieza de cero, en los dos almacenes");
