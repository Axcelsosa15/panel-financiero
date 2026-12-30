/**
 * Contrato de save(): toda acción de escritura devuelve un estado completo.
 *
 * save() adopta lo que devuelve la acción en vez de pedir el estado otra vez
 * (antes cada edición hacía el trabajo dos veces; en Node, una petición HTTP
 * entera de más). Eso solo es correcto mientras cada método del almacén
 * devuelva un payload que isStatePayload reconozca. Este archivo lo fija:
 * si alguien añade un método que devuelve otra cosa, se entera aquí y no
 * dejando el panel con medio estado.
 */
import "./relojFijo.js";
import assert from "node:assert/strict";
import { isStatePayload } from "../src/statePayload.js";
import { clientApi, seedToModel, setPersistListener } from "../src/clientStore.js";
import { STORAGE_KEY } from "../src/storageSafety.js";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";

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

// --- isStatePayload rechaza lo que no es un estado -------------------------

await check("isStatePayload acepta la salida de compute()", () => {
  const state = compute(seedToModel(initialData(new Date(2026, 11, 16))), new Date(2026, 11, 16));
  assert.equal(isStatePayload({ ...state, household: {}, settings: {} }), true);
});

await check("isStatePayload rechaza lo que no es estado", () => {
  for (const value of [
    null,
    undefined,
    "ok",
    42,
    [],
    {},
    { today: "2026-12-16" },
    { today: "2026-12-16" }, // sin el resto
    { today: "2026-12-16", dashboard: {}, debts: { rows: [] }, budget: {}, simulator: {}, ledger: [], months: [] }, // months array, no objeto
    { today: "2026-12-16", dashboard: {}, debts: {}, budget: {}, simulator: {}, ledger: [], months: { plan: [] } }, // debts sin rows
    { dashboard: {}, debts: { rows: [] }, budget: {}, simulator: {}, ledger: [], months: { plan: [] } }, // sin today
  ]) {
    assert.equal(isStatePayload(value), false, `debería rechazar ${JSON.stringify(value)}`);
  }
});

await check("isStatePayload acepta un estado con claves extra (backupPath)", () => {
  const state = compute(seedToModel(initialData(new Date(2026, 11, 16))), new Date(2026, 11, 16));
  assert.equal(isStatePayload({ ...state, backupPath: "data/backups/x.json" }), true);
});

// --- el almacén de navegador cumple el contrato ----------------------------

/** localStorage de mentira para poder ejercitar clientApi en Node. */
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};

const seedState = await clientApi.state();
assert.ok(isStatePayload(seedState), "el estado inicial tiene que ser un estado válido");

const monthId = seedState.activeMonth.id;

/** Cada entrada: nombre, llamada. Todas tienen que devolver un estado completo. */
const mutations = [
  ["patchSettings", () => clientApi.patchSettings({ windowDays: 45 })],
  ["createDebt", () => clientApi.createDebt({ name: "Deuda prueba" })],
  ["createCategory", () => clientApi.createCategory({ group: "variable", name: "Cat prueba" })],
  ["createBudget", () => clientApi.createBudget({ group: "variable", name: "Linea prueba", monthlyAmount: 10 })],
  ["createMonth", () => clientApi.createMonth({ year: 2028, month: 3, kind: "plan" })],
  ["createAccount", () => clientApi.createAccount({ name: "Cuenta A", kind: "banco", openingBalance: 100 })],
  ["createAccount (2)", () => clientApi.createAccount({ name: "Cuenta B", kind: "efectivo", openingBalance: 50 })],
  ["createTxn", () => clientApi.createTxn({ monthId, week: 1, section: "variable", name: "Mov prueba", amount: 12 })],
  ["createPropEval", () => clientApi.createPropEval({ firmName: "FTMO", cost: 100 })],
  ["createInvestmentAccount", () => clientApi.createInvestmentAccount({ name: "Broker" })],
  ["createInvestment", () => clientApi.createInvestment({ name: "ETF", assetClass: "fondos", currentValue: 10 })],
  ["createInvestmentGoal", () => clientApi.createInvestmentGoal({ name: "Meta", targetAmount: 1000 })],
  ["createSaving", () => clientApi.createSaving({ name: "Ahorro", balance: 20 })],
  ["createPayment", () => clientApi.createPayment({ debtName: "Deuda prueba", amount: 5, date: "2026-12-01" })],
  ["createPlan", () => clientApi.createPlan({ name: "Plan prueba", amount: 100, dueDate: "2026-12-28" })],
  ["saveJournal", () => clientApi.saveJournal({ date: "2026-12-16", mood: "planeado" })],
];

for (const [name, run] of mutations) {
  await check(`${name} devuelve un estado completo`, async () => {
    const result = await run();
    assert.ok(isStatePayload(result), `${name} devolvió algo que save() no reconoce`);
  });
}

await check("guardar, editar y borrar Cheque devuelve estado adoptable", async () => {
  const before = await clientApi.state();
  for (const paycheck of [
    { net: 543.21, hourlyNet: 0, essentials: 0, weekly: 222.22, floor: 100 },
    { net: 600.01, hourlyNet: 0, essentials: 0, weekly: 222.22, floor: 100 },
    null,
  ]) {
    const result = await clientApi.patchSettings({ paycheck });
    assert.ok(isStatePayload(result));
    assert.deepEqual(result.settings.paycheck, paycheck);
    assert.equal(result.settings.windowDays, before.settings.windowDays);
  }
});

// Transferencia necesita las dos cuentas ya creadas.
await check("createTransfer devuelve un estado completo", async () => {
  const state = await clientApi.state();
  const accounts = state.accounts.rows;
  const result = await clientApi.createTransfer({
    fromAccountId: accounts[0].id, toAccountId: accounts[1].id, amount: 10, monthId, week: 1,
  });
  assert.ok(isStatePayload(result));
});

// Los patch / delete sobre lo recién creado.
await check("los patch y delete devuelven un estado completo", async () => {
  const state = await clientApi.state();
  const debt = state.debts.rows.find((row) => row.name === "Deuda prueba");
  assert.ok(debt, "falta la deuda de prueba");
  assert.ok(isStatePayload(await clientApi.patchDebt(debt.id, { notes: "x" })));
  assert.ok(isStatePayload(await clientApi.deleteDebt(debt.id)));

  const saving = (await clientApi.state()).savings.rows[0];
  assert.ok(isStatePayload(await clientApi.patchSaving(saving.id, { balance: 30 })));
  assert.ok(isStatePayload(await clientApi.deleteSaving(saving.id)));

  const plan = (await clientApi.state()).plans.pending.find((row) => row.name === "Plan prueba");
  assert.ok(plan, "falta el gasto planeado de prueba");
  assert.ok(isStatePayload(await clientApi.patchPlan(plan.id, { notes: "x" })));
  assert.ok(isStatePayload(await clientApi.setAsidePlan(plan.id, 20)));
  assert.ok(isStatePayload(await clientApi.payPlan(plan.id, { date: "2026-12-16" })));
  assert.ok(isStatePayload(await clientApi.deletePlan(plan.id)));
  assert.ok(isStatePayload(await clientApi.deleteJournal("2026-12-16")));
});

// Respaldo / deshacer también pasan por save().
await check("resetToSeed, restoreBackup y discardBackup devuelven estado", async () => {
  assert.ok(isStatePayload(await clientApi.resetToSeed()));
  assert.ok(clientApi.backupInfo(), "resetToSeed tiene que dejar respaldo");
  assert.ok(isStatePayload(await clientApi.restoreBackup()));
  assert.equal(clientApi.backupInfo(), null, "restaurar consume el respaldo");
  assert.ok(isStatePayload(await clientApi.discardBackup()));
});

await check("importModel devuelve un estado completo", async () => {
  const model = clientApi.exportModel();
  assert.ok(isStatePayload(await clientApi.importModel(model, { replace: true })));
});

// A successful localStorage call alone cannot prove that the movement was saved.
await check("un guardado ignorado silenciosamente no devuelve éxito, ni publica un guardado inexistente", async () => {
  const before = store.get(STORAGE_KEY);
  const originalSet = localStorage.setItem;
  let notified = 0;
  setPersistListener(() => { notified += 1; });
  try {
    localStorage.setItem = (key, value) => { if (key !== STORAGE_KEY) originalSet(key, value); };
    const input = { monthId, week: 1, section: "variable", name: "Guardado ignorado QA", amount: 7.25 };
    await assert.rejects(async () => clientApi.createTxn(input), /No se confirmó.*guardado/i);
    assert.equal(store.get(STORAGE_KEY), before);
    assert.equal(notified, 0);
    localStorage.setItem = originalSet;
    assert.ok(isStatePayload(await clientApi.createTxn(input)));
    assert.equal(JSON.parse(store.get(STORAGE_KEY)).txns.filter(t => t.name === input.name).length, 1);
    assert.equal(notified, 1);
  } finally {
    localStorage.setItem = originalSet;
    setPersistListener(null);
  }
});

await check("una lectura de confirmación rechazada no invita a repetir un movimiento ya escrito", async () => {
  const originalSet = localStorage.setItem;
  const originalGet = localStorage.getItem;
  let failConfirmation = false, notified = 0;
  const input = { monthId, week: 1, section: "variable", name: "Confirmación incierta QA", amount: 0.01 };
  setPersistListener(() => { notified += 1; });
  try {
    localStorage.setItem = (key, value) => {
      originalSet(key, value);
      if (key === STORAGE_KEY) failConfirmation = true;
    };
    localStorage.getItem = (key) => {
      if (key === STORAGE_KEY && failConfirmation) { failConfirmation = false; throw new Error("lectura temporalmente bloqueada"); }
      return originalGet(key);
    };
    await assert.rejects(async () => clientApi.createTxn(input), /No se confirmó.*antes de repetir/i);
    assert.equal(notified, 0, "un éxito incierto no se anuncia como confirmado");
    assert.equal(JSON.parse(store.get(STORAGE_KEY)).txns.filter(t => t.name === input.name).length, 1,
      "no se destruye una escritura que sí llegó");
    localStorage.setItem = originalSet;
    localStorage.getItem = originalGet;
    assert.equal(clientApi.exportModel().txns.filter(t => t.name === input.name).length, 1, "el movimiento es recuperable");
  } finally {
    localStorage.setItem = originalSet;
    localStorage.getItem = originalGet;
    setPersistListener(null);
  }
});

await check("si otra pestaña cambia el hogar al confirmar, el guardado no lo pisa de nuevo", async () => {
  const originalSet = localStorage.setItem;
  const other = clientApi.exportModel();
  other.household.name = "Otra pestaña QA";
  const otherText = JSON.stringify(other);
  let notified = 0;
  setPersistListener(() => { notified += 1; });
  try {
    localStorage.setItem = (key, value) => originalSet(key, key === STORAGE_KEY ? otherText : value);
    await assert.rejects(async () => clientApi.createTxn({monthId,week:1,section:"variable",name:"Conflicto QA",amount:7.25}), /No se confirmó.*guardado/i);
    assert.equal(store.get(STORAGE_KEY), otherText, "no se rebobina ni se reemplaza el hogar ajeno");
    assert.equal(notified, 0);
  } finally {
    localStorage.setItem = originalSet;
    setPersistListener(null);
  }
});

for (const line of checks) console.log(line);
if (process.exitCode) console.error("\nFalló el contrato de save().");
else console.log("\nPASS save contract: cada acción devuelve un estado que save() puede adoptar");
