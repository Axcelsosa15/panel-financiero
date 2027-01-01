/**
 * Modo simple (Hoy · Organizar · Futuro): gastos planeados y cierre del día.
 *
 * Lo que fija este archivo:
 *  - Planeado no es pagado: un plan no mueve ningún total del mes hasta pagarlo.
 *  - Pagar un plan crea UN movimiento, en el mes de la fecha, y lo enlaza.
 *  - Si se borra ese movimiento, el plan vuelve a estar pendiente.
 *  - El cierre del día es uno por día (guardar otra vez reemplaza).
 *  - Los dos runtimes (navegador y Node/SQLite) dan el mismo resultado.
 *  - Exportar e importar conserva planes y cierres; respaldos viejos sin ellos entran vacíos.
 */
import "./test-seed-clock.js";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildJournal, buildPlans, upsertJournal } from "./plansJournal.js";
import { normalizeImportModel } from "./importModel.js";
import { simpleSummary, pendingTxns, categoryBars, mesLegible, plansByMonth } from "../src/simple/simpleModel.js";
import { mesCorto } from "../src/format.js";

const checks = [];
function check(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(() => checks.push(`ok  ${name}`))
    .catch((error) => {
      checks.push(`FAIL ${name}: ${error.message}`);
      process.exitCode = 1;
    });
}

const fail = (message) => {
  throw new Error(message);
};

// --- reglas puras -----------------------------------------------------------

await check("buildPlans ordena por fecha, separa ideas sin fecha y calcula lo que falta", () => {
  const today = new Date(2026, 11, 17);
  const block = buildPlans([
    { id: 1, name: "Seguro", amount: 300, dueDate: "2027-01-20", saved: 100, section: "fijo", sortOrder: 1 },
    { id: 2, name: "Regalos", amount: 200, dueDate: "2026-12-22", saved: 200, section: "variable", sortOrder: 2 },
    { id: 3, name: "Viaje", amount: null, dueDate: null, saved: 0, section: "variable", sortOrder: 3 },
    { id: 4, name: "Ya pagado", amount: 50, dueDate: "2026-12-01", saved: 50, section: "variable", paidTxnId: 9, paidDate: "2026-12-01", sortOrder: 4 },
  ], today);
  assert.deepEqual(block.dated.map((row) => row.name), ["Regalos", "Seguro"]);
  assert.deepEqual(block.undated.map((row) => row.name), ["Viaje"]);
  assert.equal(block.paid.length, 1);
  assert.equal(block.totalPlanned, 500);
  assert.equal(block.totalMissing, 200);
  assert.equal(block.next.name, "Seguro", "lo primero que falta apartar es el seguro");
  assert.equal(block.dated[0].status, "listo");
  assert.equal(block.dated[1].status, "parcial");
});

await check("previstos sin monto conocido no convierten una reserva incompleta en cero", () => {
  const raw=[
    {id:1,name:"Por cotizar",amount:null,saved:null,dueDate:"2026-12-18",section:"variable"},
    {id:2,name:"Conocido",amount:100.01,saved:20.01,dueDate:"2026-12-19",section:"variable"},
    {id:3,name:"Cero comprobado",amount:0,saved:0,dueDate:"2026-12-20",section:"variable"},
    {id:4,name:"Apartado inválido",amount:15.01,saved:-5,dueDate:"2026-12-21",section:"variable"},
    {id:5,name:"Importe inválido",amount:"1e3",saved:0,dueDate:"2026-12-22",section:"variable"},
    {id:6,name:"Entrada por cotizar",amount:null,saved:null,dueDate:"2026-12-22",section:"ingreso"},
    {id:7,name:"Entrada conocida",amount:50.01,saved:null,dueDate:"2026-12-23",section:"ingreso"}
  ];
  const before=JSON.stringify(raw), block=buildPlans(raw,new Date(2026,11,17));
  assert.equal(block.totalPlanned,115.02);assert.equal(block.totalMissing,80);assert.equal(block.totalSaved,20.01);
  assert.equal(block.unknownDatedAmounts,2);assert.equal(block.unknownDatedMissing,3);assert.equal(block.unknownSaved,1);
  assert.equal(block.totalExpectedIncome,50.01);assert.equal(block.unknownExpectedIncomeAmounts,1);
  assert.equal(block.rows.find(r=>r.id===1).missing,null);
  assert.equal(block.rows.find(r=>r.id===1).status,"por_confirmar");
  assert.equal(block.rows.find(r=>r.id===3).status,"listo");
  assert.equal(block.rows.find(r=>r.id===4).saved,null);
  assert.equal(block.rows.find(r=>r.id===4).missing,null);
  const month=plansByMonth(block)[0];
  assert.equal(month.total,115.02);assert.equal(month.missing,80);
  assert.equal(month.unknownAmounts,2);assert.equal(month.unknownMissing,3);
  assert.equal(JSON.stringify(raw),before,"display evidence must not modify imported plan");
});

await check("la racha del diario no se rompe porque hoy aún no se cerró", () => {
  const today = new Date(2026, 11, 17);
  let entries = [];
  for (const date of ["2026-12-14", "2026-12-15", "2026-12-16"]) {
    entries = upsertJournal(entries, { date, mood: "planeado" }, fail);
  }
  const block = buildJournal(entries, today);
  assert.equal(block.streak, 3);
  assert.equal(block.week.length, 7);
  assert.equal(block.week[6].date, "2026-12-17");
  assert.equal(block.week[6].closed, false);
  entries = upsertJournal(entries, { date: "2026-12-16", mood: "impulsivo", note: "Antojo" }, fail);
  assert.equal(entries.length, 3, "guardar el mismo día reemplaza");
  assert.equal(buildJournal(entries, today).last30.impulsivo, 1);
});

await check("el cierre necesita al menos una marca o una nota", () => {
  assert.throws(() => upsertJournal([], { date: "2026-12-17" }, fail), /Marca/);
  assert.throws(() => upsertJournal([], { date: "2026-12-17", mood: "otro" }, fail), /planeado/);
});

await check("un respaldo viejo sin planes ni diario se importa con listas vacías", async () => {
  const { clientApi } = await import("../src/clientStore.js");
  installFakeStorage();
  const model = clientApi.exportModel();
  delete model.plans;
  delete model.journal;
  const normalized = normalizeImportModel(model);
  assert.deepEqual(normalized.plans, []);
  assert.deepEqual(normalized.journal, []);
});

// --- runtime del navegador --------------------------------------------------

function installFakeStorage() {
  if (globalThis.localStorage) return;
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
}

/** Corre el mismo guion contra cualquier runtime y devuelve lo observado. */
async function scenario(apiCall) {
  const start = await apiCall("state");
  const ledgerBefore = start.ledger.find((row) => row.month.id === start.activeMonth.id);
  const variableBefore = ledgerBefore.variable;
  const today = start.today;

  let state = await apiCall("createPlan", { name: "Llantas", amount: 240, dueDate: today, section: "variable", category: null });
  const plan = state.plans.pending.find((row) => row.name === "Llantas");
  const ledgerAfterPlan = state.ledger.find((row) => row.month.id === state.activeMonth.id);
  state = await apiCall("setAsidePlan", plan.id, 90);
  const savedAfterAside = state.plans.pending.find((row) => row.id === plan.id).saved;
  state = await apiCall("payPlan", plan.id, { date: today });
  const paid = state.plans.paid.find((row) => row.id === plan.id);
  const ledgerAfterPay = state.ledger.find((row) => row.month.id === state.activeMonth.id);
  const paidTxn = ledgerAfterPay.transactions.find((txn) => txn.id === paid.paidTxnId);
  state = await apiCall("deleteTxn", paid.paidTxnId);
  const unlinked = state.plans.pending.find((row) => row.id === plan.id);

  state = await apiCall("saveJournal", { date: today, mood: "ambos", note: "Café de más" });
  state = await apiCall("saveJournal", { date: today, mood: "planeado" });
  const journalToday = state.journal.today;

  return {
    variableBefore,
    variableAfterPlan: ledgerAfterPlan.variable,
    variableAfterPay: ledgerAfterPay.variable,
    savedAfterAside,
    paidTxn: paidTxn && { amount: paidTxn.amount, notes: paidTxn.notes, paid: Boolean(paidTxn.paid) },
    unlinked: unlinked && { paid: unlinked.paid, status: unlinked.status },
    journalToday: journalToday && { mood: journalToday.mood, note: journalToday.note },
  };
}

function assertScenario(result, label) {
  assert.equal(result.variableAfterPlan, result.variableBefore, `${label}: planear no debe sumar al mes`);
  assert.equal(result.variableAfterPay, result.variableBefore + 240, `${label}: pagar suma el monto una vez`);
  assert.equal(result.savedAfterAside, 90, `${label}: apartar suma a lo apartado`);
  assert.deepEqual(result.paidTxn, { amount: 240, notes: "Llantas", paid: true }, `${label}: el movimiento del pago`);
  assert.deepEqual(result.unlinked, { paid: false, status: "parcial" }, `${label}: borrar el movimiento devuelve el plan`);
  assert.deepEqual(result.journalToday, { mood: "planeado", note: null }, `${label}: el cierre se reemplaza`);
}

installFakeStorage();
const { clientApi } = await import("../src/clientStore.js");
let clientResult = null;
await check("navegador: planear, apartar, pagar, deshacer el pago y cerrar el día", async () => {
  clientApi.resetToSeed();
  clientResult = await scenario((method, ...args) => clientApi[method](...args));
  assertScenario(clientResult, "navegador");
});

await check("navegador: borrar un plan se puede deshacer", async () => {
  let state = await clientApi.createPlan({ name: "Borrable", amount: 10 });
  const plan = state.plans.pending.find((row) => row.name === "Borrable");
  clientApi.beginUndoGroup?.("g1");
  state = await clientApi.deletePlan(plan.id);
  assert.equal(state.undo?.label || describeFrom(state), "el gasto planeado");
  state = await clientApi.undo();
  assert.ok(state.plans.pending.some((row) => row.name === "Borrable"));
});

function describeFrom(state) {
  return state.undo?.label ?? state.undo?.description ?? "";
}

await check("simpleModel: lo que queda del mes, pendientes y barras por categoría", async () => {
  clientApi.resetToSeed();
  let state = await clientApi.state();
  const monthId = state.activeMonth.id;
  state = await clientApi.createTxn({ monthId, week: 3, section: "variable", name: null, amount: 15, date: state.today, notes: "Taxi" });
  const summary = simpleSummary(state);
  assert.equal(summary.budget, state.budgetTotal);
  assert.ok(summary.left <= summary.budget, "lo que queda no puede superar el presupuesto");
  const pending = pendingTxns(state);
  assert.ok(pending.some((txn) => txn.notes === "Taxi"), "un gasto sin categoría va a Pendientes");
  const bars = categoryBars(state);
  assert.ok(bars.every((bar) => bar.limit >= 0 && bar.spent >= 0));
});

// --- runtime Node / SQLite --------------------------------------------------

const PORT = Number(process.env.VERIFY_PORT || 8793);
const BASE = `http://127.0.0.1:${PORT}`;
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "panel-simple-"));
const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const backupsDir = path.join(root, "data", "backups");
const backupsExisted = fs.existsSync(backupsDir);
const server = spawn(process.execPath, ["--import", path.join(root, "server", "test-seed-clock.js"), path.join(root, "server", "index.js")], {
  env: { ...process.env, DB_PATH: path.join(workDir, "panel.db"), PORT: String(PORT) },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverLog = "";
server.stdout.on("data", (chunk) => { serverLog += chunk; });
server.stderr.on("data", (chunk) => { serverLog += chunk; });

async function http(method, route, body) {
  const response = await fetch(`${BASE}${route}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body == null ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error || `HTTP ${response.status}`);
  return data;
}

const ROUTES = {
  state: () => http("GET", "/api/state"),
  createPlan: (body) => http("POST", "/api/plans", body),
  setAsidePlan: (id, amount) => http("POST", `/api/plans/${id}/aside`, { amount }),
  payPlan: (id, body) => http("POST", `/api/plans/${id}/pay`, body),
  deleteTxn: (id) => http("DELETE", `/api/txns/${id}`),
  saveJournal: (body) => http("PUT", "/api/journal", body),
};

try {
  // Espera con plazo real (60 s) y aserción: en máquinas lentas el arranque
  // supera los ~9 s del bucle anterior y cada prueba de Node moría con un
  // «fetch failed» sin decir que el servidor nunca llegó a arrancar.
  let listo = false;
  const limiteArranque = Date.now() + 60000;
  while (Date.now() < limiteArranque) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) { listo = true; break; }
    } catch {
      // arrancando
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!listo) throw new Error(`el servidor de prueba no arrancó en 60 s\n--- salida del servidor ---\n${serverLog.slice(-2000)}`);

  await check("Node: mismo guion, mismo resultado que el navegador", async () => {
    const serverResult = await scenario((method, ...args) => ROUTES[method](...args));
    assertScenario(serverResult, "Node");
    assert.deepEqual(serverResult, clientResult, "los dos runtimes deben coincidir");
  });

  await check("Node: exportar e importar conserva planes y cierres", async () => {
    await http("POST", "/api/plans", { name: "Navidad", amount: 150, dueDate: "2026-12-24" });
    const exported = await http("GET", "/api/export.json");
    assert.ok(exported.plans.some((row) => row.name === "Navidad"));
    assert.ok(exported.journal.length >= 1);
    const state = await http("POST", "/api/import", { replace: true, model: exported });
    assert.ok(state.plans.pending.some((row) => row.name === "Navidad"));
    assert.ok(state.journal.today);
  });

  await check("Node: pagar en un mes que no existe se rechaza sin crear nada", async () => {
    const state = await http("GET", "/api/state");
    const plan = state.plans.pending.find((row) => row.name === "Navidad");
    await assert.rejects(() => http("POST", `/api/plans/${plan.id}/pay`, { date: "2031-05-01" }), /No hay un mes/);
    const after = await http("GET", "/api/state");
    assert.equal(after.plans.pending.find((row) => row.id === plan.id).paid, false);
  });
} catch (error) {
  checks.push(`FAIL servidor: ${error.message}\n${serverLog}`);
  process.exitCode = 1;
} finally {
  server.kill();
  fs.rmSync(workDir, { recursive: true, force: true });
  // Solo se limpia la carpeta de respaldos si la creó esta prueba.
  if (!backupsExisted) fs.rmSync(backupsDir, { recursive: true, force: true });
}

assert.equal(mesLegible("Dic-2026"), "diciembre 2026");
assert.equal(mesLegible("Hist Ene-2025"), "enero 2025");
assert.equal(mesLegible("Otro"), "Otro", "una etiqueta que no es de mes se queda igual");
assert.equal(mesLegible(undefined), "");
assert.equal(mesCorto("Dic-2026"), "dic 2026");
assert.equal(mesCorto("Hist Sep-2025"), "sep 2025");
for (const line of checks) console.log(line);
if (process.exitCode) console.error("\nFalló el modo simple.");
else console.log("\nPASS modo simple: planeado no es pagado, pagar enlaza un movimiento y el diario es uno por día");
