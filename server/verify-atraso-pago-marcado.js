/**
 * PF-AUDIT-106: un pago desde «Pagar» no puede bajar el atraso dos veces.
 *
 * La hoja baja los meses atrasados por cada mínimo completo y el motor resta
 * lo pagado en el ciclo. Antes, con 4 meses × $150 y un pago de $300, los
 * meses bajaban a 2 y además se restaban los $300: el atraso quedaba en $0
 * cuando lo real es $300. Ahora la deuda guarda qué pago bajó los meses
 * (`overdueApplied`) y el motor solo descuenta lo que no bajó meses.
 *
 * Cubre los dos almacenes: el del navegador (con creationId) y SQLite (sin él).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";

const RealDate = Date;
const NOW = new RealDate(2026, 11, 30, 12, 0, 0).getTime();
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [NOW])); }
  static now() { return NOW; }
};
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi, seedToModel } = await import("../src/clientStore.js");
const { compute } = await import("./finance.js");
const { initialData } = await import("./initial.js");
const { openDb, loadModel, replaceModel } = await import("./db.js");
const { mesDeFecha, mesesTrasPago, montoSugerido } = await import("../src/debtPayment.js");
const { submitDebtPayment, newPaymentRow } = await import("../src/debtPaymentSubmission.js");
const { normalizeOverdueApplied, appliedCentsIn, overdueKey } = await import("../src/overdueApplied.js");
const { mergeModels } = await import("../src/sync/merge.js");
const { planPaycheck } = await import("../src/paycheck.js");

/** Lo que Cheque aparta para el atraso de cada deuda (cobro el viernes 1 ene). */
function chequeArrears(state) {
  const plan = planPaycheck(state, { payday: "2027-01-01", cash: "0", net: "800", essentials: "0", weekly: "0", floor: "0", extra: "0", hours: "0", hourlyNet: "0" });
  assert.equal(plan.error, undefined, plan.error);
  const found = [];
  JSON.stringify(plan, (key, value) => { if (value?.ref?.atraso && value.ref.tipo === "deuda") found.push(value.amount); return value; });
  return found;
}

const failures = [];
async function check(name, fn) {
  try { await fn(); console.log(`ok  ${name}`); }
  catch (error) { failures.push(`${name}: ${error.message}`); }
}

const NAME = "Tarjeta atraso QA";
const MIN = 150;
const DATE = "2026-12-30";
const findDebt = (state) => state.debts.rows.find((row) => row.name === NAME);

/** Lo que hace la hoja «Pagar» al guardar (PagoDeuda.jsx). */
async function pagarDesdeHoja(api, state, amount, date = DATE, accountId = null) {
  const debt = findDebt(state);
  const quedan = mesesTrasPago(debt, amount);
  const month = mesDeFecha(state, date);
  return submitDebtPayment(api, {
    txn: { monthId: month.id, week: 5, section: "deuda", name: debt.name, amount, date, accountId },
    debtId: debt.id, overdueMonths: quedan,
    before: state, debt, appliedAmount: quedan == null ? null : (Number(debt.overdueMonths) - quedan) * MIN,
  });
}

async function freshDebt() {
  store.clear();
  await clientApi.state();
  const state = await clientApi.createDebt({ name: NAME });
  const id = findDebt(state).id;
  return clientApi.patchDebt(id, { currentBalance: 4800, minPayment: MIN, dueDay: 20, overdueMonths: 4, apr: 0.2 });
}

await check("arranque: 4 meses × $150 = $600 atrasados", async () => {
  const debt = findDebt(await freshDebt());
  assert.equal(debt.overdueMonths, 4);
  assert.equal(debt.overdueAmount, 600);
  assert.equal(montoSugerido(debt), "600");
});

await check("pagar $300 desde la hoja deja 2 meses y $300 atrasados (antes $0)", async () => {
  const outcome = await pagarDesdeHoja(clientApi, await freshDebt(), 300);
  assert.equal(outcome.overdueError, null);
  const debt = findDebt(outcome.state);
  assert.equal(debt.overdueMonths, 2);
  assert.equal(debt.overdueAmount, 300, "2 meses × $150; el pago no se resta otra vez");
  assert.equal(montoSugerido(debt), "300");
  assert.equal(debt.overdueApplied.length, 1);
  assert.match(debt.overdueApplied[0].key, /^c:[a-f0-9]{32}$/);
  assert.equal(debt.overdueApplied[0].amount, 300);
});

await check("pagar $200 baja 1 mes y los $50 de más siguen restando: $400", async () => {
  const debt = findDebt((await pagarDesdeHoja(clientApi, await freshDebt(), 200)).state);
  assert.equal(debt.overdueMonths, 3);
  assert.equal(debt.overdueAmount, 400);
  assert.equal(debt.overdueApplied[0].amount, 150);
});

/** Deuda atrasada y una cuenta de banco con saldo, para que Cheque abone los pagos. */
async function freshDebtWithBank() {
  await freshDebt();
  const state = await clientApi.createAccount({ name: "Banco QA", kind: "banco", openingBalance: 2000 });
  return { state, bank: state.accounts.rows.find((row) => row.name === "Banco QA").id };
}

await check("Cheque aparta lo que sigue atrasado: $300 tras pagar $300, $400 tras $200", async () => {
  assert.deepEqual(chequeArrears(await freshDebt()), [600]);
  let { state, bank } = await freshDebtWithBank();
  assert.deepEqual(chequeArrears((await pagarDesdeHoja(clientApi, state, 300, DATE, bank)).state), [300], "antes no apartaba nada");
  ({ state, bank } = await freshDebtWithBank());
  assert.deepEqual(chequeArrears((await pagarDesdeHoja(clientApi, state, 200, DATE, bank)).state), [400]);
  ({ state } = await freshDebtWithBank());
  assert.deepEqual(chequeArrears((await pagarDesdeHoja(clientApi, state, 300)).state), [300], "sin cuenta, igual");
});

await check("Cheque con «Anotar» desde el banco sigue igual: $300 apartados", async () => {
  const { state, bank } = await freshDebtWithBank();
  const after = await clientApi.createTxn({ monthId: mesDeFecha(state, DATE).id, week: 5, section: "deuda", name: NAME, amount: 300, date: DATE, accountId: bank });
  assert.deepEqual(chequeArrears(after), [300]);
});

await check("pagar los $600 completos deja la deuda al día", async () => {
  const debt = findDebt((await pagarDesdeHoja(clientApi, await freshDebt(), 600)).state);
  assert.equal(debt.overdueMonths, 0);
  assert.equal(debt.overdue, false);
  assert.equal(montoSugerido(debt), "");
});

await check("un pago menor que el mínimo no marca nada y resta como siempre", async () => {
  const debt = findDebt((await pagarDesdeHoja(clientApi, await freshDebt(), 100)).state);
  assert.equal(debt.overdueMonths, 4);
  assert.equal(debt.overdueAmount, 500);
  assert.equal(debt.overdueApplied ?? null, null);
});

await check("dos pagos seguidos desde la hoja: $300 y luego $150 dejan $150", async () => {
  const first = await pagarDesdeHoja(clientApi, await freshDebt(), 300);
  const debt = findDebt((await pagarDesdeHoja(clientApi, first.state, 150)).state);
  assert.equal(debt.overdueMonths, 1);
  assert.equal(debt.overdueAmount, 150);
  assert.equal(debt.overdueApplied.length, 2);
});

await check("«Anotar» (sin bajar meses) sigue igual: $300 restan del atraso", async () => {
  const state = await freshDebt();
  const debt = findDebt(state);
  const after = findDebt(await clientApi.createTxn({ monthId: mesDeFecha(state, DATE).id, week: 5, section: "deuda", name: NAME, amount: 300, date: DATE, accountId: null }));
  assert.equal(after.overdueMonths, 4);
  assert.equal(after.overdueAmount, 300);
  assert.equal(debt.overdueApplied ?? null, null);
});

await check("editar los meses a mano borra la marca: el número escrito manda", async () => {
  const paid = await pagarDesdeHoja(clientApi, await freshDebt(), 300);
  const debt = findDebt(await clientApi.patchDebt(findDebt(paid.state).id, { overdueMonths: 2 }));
  assert.equal(debt.overdueApplied ?? null, null);
  assert.equal(debt.overdueAmount, 0, "sin marca, el pago del ciclo vuelve a restar: es lo que hacía antes una edición a mano");
});

await check("si el pago nuevo no se puede señalar, los meses no se tocan y el atraso sale bien", async () => {
  const state = await freshDebt();
  const debt = findDebt(state);
  const month = mesDeFecha(state, DATE);
  const outcome = await submitDebtPayment(clientApi, {
    txn: { monthId: month.id, week: 5, section: "deuda", name: NAME, amount: 300, date: DATE, accountId: null },
    debtId: debt.id, overdueMonths: 2, before: null, debt, appliedAmount: 300,
  });
  const after = findDebt(outcome.state);
  assert.equal(after.overdueMonths, 4);
  assert.equal(after.overdueAmount, 300);
});

await check("la marca solo cuenta pagos del ciclo actual y nunca más que el pago", async () => {
  const debt = { overdueMonths: 2, overdueApplied: [{ key: "c:" + "a".repeat(32), amount: 300 }] };
  assert.equal(appliedCentsIn(debt, [{ creationId: "a".repeat(32), amount: 120 }]), 12000);
  assert.equal(appliedCentsIn(debt, [{ creationId: "b".repeat(32), amount: 300 }]), 0);
  assert.equal(appliedCentsIn(debt, []), 0);
  assert.equal(normalizeOverdueApplied("no es json"), null);
  assert.equal(normalizeOverdueApplied([{ key: "otra cosa", amount: 5 }]), null);
  assert.equal(normalizeOverdueApplied([{ key: "i:7|2026-12-30", amount: -1 }]), null);
  assert.deepEqual(normalizeOverdueApplied('[{"key":"i:7|2026-12-30","amount":150}]'), [{ key: "i:7|2026-12-30", amount: 150 }]);
  assert.equal(overdueKey({ id: 7, date: "2026-12-30" }), "i:7|2026-12-30");
  assert.equal(overdueKey({ id: 7, date: "2026-12-30", creationId: "c".repeat(32) }), "c:" + "c".repeat(32));
});

await check("AUD-106: las marcas cubren los 600 meses aceptados sin perder pagos desde el 51", () => {
  // 51 abonos completos de $1 sobre 100 meses: quedan 49, no 48.
  const model = seedToModel(initialData(new Date(2026, 11, 1)));
  const month = model.months.find(m => m.year === 2026 && m.month === 12);
  assert.ok(month);
  const txns = Array.from({ length: 51 }, (_, i) => ({
    id: i + 1, creationId: (i + 1).toString(16).padStart(32, "0"),
    monthId: month.id, date: DATE, week: 5, section: "deuda", name: NAME,
    amount: 1, sortOrder: i + 1, accountId: null,
  }));
  const marks = txns.map(row => ({ key: overdueKey(row), amount: 1 }));
  const debt = { id: 1, name: NAME, minPayment: 1, currentBalance: 4800, apr: 0.2, dueDay: 20,
    overdueMonths: 49, overdueApplied: marks, sortOrder: 1 };
  const state = compute({ ...model, txns, debts: [debt] }, new Date(2026, 11, 30));
  assert.equal(findDebt(state).overdueAmount, 49);
  assert.equal(appliedCentsIn(debt, txns), 5100);
  assert.equal(normalizeOverdueApplied(marks).length, 51);
  assert.deepEqual(chequeArrears(state), [49]);
  const exhaustive = Array.from({ length: 601 }, (_, i) => ({ key: "i:" + (i + 1) + "|" + DATE, amount: 1 }));
  assert.equal(normalizeOverdueApplied(exhaustive.slice(0, 600)).length, 600);
  assert.deepEqual(normalizeOverdueApplied(exhaustive), exhaustive.slice(1));
});

await check("dos pagos iguales nuevos a la vez no se pueden distinguir: sin marca", () => {
  const txn = { monthId: 1, section: "deuda", name: NAME, date: DATE, amount: 300, accountId: null };
  const before = { ledger: [{ transactions: [] }] };
  const created = { ledger: [{ transactions: [{ ...txn, id: 8, creationId: "d".repeat(32) }, { ...txn, id: 9, creationId: "e".repeat(32) }] }] };
  assert.equal(newPaymentRow(before, created, txn), null);
  const one = { ledger: [{ transactions: [{ ...txn, id: 8, creationId: "d".repeat(32) }] }] };
  assert.equal(newPaymentRow(before, one, txn).id, 8);
  assert.equal(newPaymentRow({ ledger: one.ledger }, one, txn), null, "ya existía antes");
});

await check("dos aparatos pagan sin conexión: meses y marca quedan del mismo lado, sin aviso extra", () => {
  const model = seedToModel(initialData(new Date(2026, 11, 1)));
  const debt = { id: 1, name: NAME, minPayment: MIN, currentBalance: 4800, dueDay: 20, overdueMonths: 4, sortOrder: 1 };
  const base = { ...model, debts: [debt] };
  const local = { ...model, debts: [{ ...debt, overdueMonths: 2, overdueApplied: [{ key: "c:" + "a".repeat(32), amount: 300 }] }] };
  const remote = { ...model, debts: [{ ...debt, overdueMonths: 3, overdueApplied: [{ key: "c:" + "b".repeat(32), amount: 150 }] }] };
  const choques = [];
  const merged = mergeModels(base, local, remote, choques);
  assert.equal(merged.debts[0].overdueMonths, 2);
  assert.deepEqual(merged.debts[0].overdueApplied, local.debts[0].overdueApplied);
  assert.ok(choques.some((c) => c.ruta.at(-1) === "overdueMonths"), "el choque de meses sí se avisa");
  assert.ok(!choques.some((c) => c.ruta.includes("overdueApplied")), "la marca interna no genera un aviso propio");
});

// --- SQLite (modo servidor): sin creationId, la clave es id y fecha --------------

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pf-atraso-")), file = path.join(dir, "test.db");
const port = Number(process.env.PF_ATRASO_PORT || 8843), base = "http://127.0.0.1:" + port;
let server, log = "";
async function call(route, body, method = body == null ? "GET" : "POST") {
  const response = await fetch(base + route, { method, headers: { "Content-Type": "application/json" }, body: body == null ? undefined : JSON.stringify(body) });
  const data = await response.json();
  if (!response.ok) throw new Error(`${route} ${response.status}: ${data?.error || ""}`);
  return data;
}
const sqliteApi = {
  createTxn: (body) => call("/api/txns", body),
  patchDebt: (id, body) => call(`/api/debts/${id}`, body, "PATCH"),
  state: () => call("/api/state"),
};
try {
  const seed = seedToModel(initialData(new Date(2026, 11, 1)));
  seed.debts = [{ id: 1, name: NAME, debtType: null, originalBalance: null, currentBalance: 4800, apr: 0.2, minPayment: MIN, dueDay: 20, status: null, notes: null, inCollection: null, collector: null, collectionDate: null, settlementOffer: null, settlementDeadline: null, decision: null, overdueOverride: null, overdueMonths: 4, sourceRow: 1, sortOrder: 1 }];
  const db = openDb(file); replaceModel(db, seed); db.close();
  server = spawn(process.execPath, [new URL("./index.js", import.meta.url).pathname], { env: { ...process.env, DB_PATH: file, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (v) => (log += v)); server.stderr.on("data", (v) => (log += v));
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    try { up = (await fetch(base + "/api/health")).ok; } catch { /* arrancando */ }
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  if (!up) throw new Error("No arrancó el servidor: " + log);

  await check("SQLite guarda la marca con id y fecha, y el motor no resta dos veces", async () => {
    const state = await sqliteApi.state();
    const monthId = state.months.plan.concat(state.months.history).find((m) => m.year === 2026 && m.month === 12).id;
    const debt = findDebt(state);
    const outcome = await submitDebtPayment(sqliteApi, {
      txn: { monthId, week: 5, section: "deuda", name: NAME, amount: 300, date: DATE, accountId: null },
      debtId: debt.id, overdueMonths: 2, before: state, debt, appliedAmount: 300,
    });
    assert.equal(outcome.overdueError, null);
    const after = findDebt(outcome.state);
    assert.equal(after.overdueMonths, 2);
    assert.equal(after.overdueApplied.length, 1);
    assert.match(after.overdueApplied[0].key, /^i:\d+\|2026-12-30$/);
    // El cálculo con la fecha fija de la prueba, sobre lo que quedó guardado.
    const reopened = openDb(file);
    const model = loadModel(reopened); reopened.close();
    const computed = compute(model, new Date(2026, 11, 30, 12)).debts.rows.find((row) => row.name === NAME);
    assert.equal(computed.overdueAmount, 300);
  });

  await check("SQLite: editar los meses a mano borra la marca", async () => {
    const state = await sqliteApi.patchDebt(1, { overdueMonths: 3 });
    assert.equal(findDebt(state).overdueApplied ?? null, null);
  });
} finally {
  if (server && server.exitCode == null) { server.kill(); await once(server, "exit"); }
  fs.rmSync(dir, { recursive: true, force: true });
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("PASS PF-AUDIT-106: el pago que bajó meses no se resta otra vez del atraso");
