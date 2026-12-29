/**
 * Meses de atraso por deuda.
 *
 * El ciclo de pago solo mira el mes en curso, así que por sí solo nunca puede
 * decir que una deuda lleva cuatro meses sin pagarse: como mucho marca «vencido
 * hace 11 días» y cobra UN mínimo. Eso subestimaba el atraso real. Este archivo
 * fija el dato manual que lo arregla y sus bordes:
 *
 *  - `overdueMonths = N` multiplica el mínimo por N (menos lo ya pagado).
 *  - Vale aunque la deuda NO tenga día de pago: antes esas nunca se atrasaban.
 *  - `overdueMonths = 0` es «al día» sin tener que registrar el pago.
 *  - Saldada (balance ≤ 0) gana: no se cobra atraso de algo que ya no existe.
 *  - `overdueOverride` sigue mandando sobre el cálculo por meses.
 *  - El dato viaja a SQLite y vuelve.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { openDb, loadModel } from "./db.js";
import { optionalMonths } from "./fieldParsers.js";

const dbFile = path.join(os.tmpdir(), `panel-overdue-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
process.env.DB_PATH = dbFile;

const failures = [];
const pending = [];
function check(name, fn) {
  const done = Promise.resolve()
    .then(fn)
    .then(() => console.log(`ok  ${name}`))
    .catch((error) => failures.push(`${name}: ${error.message}`));
  pending.push(done);
  return done;
}

const db = openDb(dbFile);
const base = loadModel(db);
const today = new Date(2026, 11, 16);

/** Recalcula con una deuda retocada, sin tocar el modelo base. */
function withDebt(name, patch) {
  const model = {
    ...base,
    debts: base.debts.map((debt) => (debt.name === name ? { ...debt, ...patch } : debt)),
  };
  return compute(model, today);
}
const row = (state, name) => state.debts.rows.find((debt) => debt.name === name);

const seed = compute(base, today);
const atrasada = seed.debts.rows.find((debt) => debt.overdue && debt.minPayment > 0);
const sinDia = seed.debts.rows.find((debt) => debt.dueDay == null && debt.minPayment > 0);
assert.ok(atrasada, "el seed necesita una deuda atrasada con mínimo");
assert.ok(sinDia, "el seed necesita una deuda sin día de pago");

// --- el dato manual manda sobre el ciclo ------------------------------------

check("un mes de atraso deja el monto del ciclo igual", () => {
  const antes = row(seed, atrasada.name);
  const ahora = row(withDebt(atrasada.name, { overdueMonths: 1 }), atrasada.name);
  assert.equal(ahora.overdueAmount, antes.overdueAmount);
  assert.equal(ahora.monthsOverdue, 1);
});

check("tres meses cobran el mínimo por tres", () => {
  const debt = row(withDebt(atrasada.name, { overdueMonths: 3 }), atrasada.name);
  assert.equal(debt.monthsOverdue, 3);
  assert.equal(debt.overdueMonths, 3);
  assert.equal(
    debt.overdueAmount,
    Math.max(0, atrasada.minPayment * 3 - atrasada.paidInCycle),
  );
  assert.ok(debt.overdueAmount > atrasada.overdueAmount, "tres meses tienen que pesar más que uno");
});

check("sin meses apuntados el ciclo sigue mandando", () => {
  const debt = row(withDebt(atrasada.name, { overdueMonths: null }), atrasada.name);
  assert.equal(debt.overdue, true);
  assert.equal(debt.monthsOverdue, 1);
  assert.equal(debt.overdueMonths, null);
});

// --- bordes -----------------------------------------------------------------

check("una deuda sin día de pago sí puede estar atrasada", () => {
  assert.equal(row(seed, sinDia.name).overdue, false);
  const debt = row(withDebt(sinDia.name, { overdueMonths: 2 }), sinDia.name);
  assert.equal(debt.overdue, true);
  assert.equal(debt.monthsOverdue, 2);
  assert.equal(debt.daysOverdue, null);
  assert.equal(debt.overdueAmount, sinDia.minPayment * 2);
});

check("cero meses es al día aunque el ciclo esté vencido", () => {
  const state = withDebt(atrasada.name, { overdueMonths: 0 });
  const debt = row(state, atrasada.name);
  assert.equal(debt.overdue, false);
  assert.equal(debt.monthsOverdue, 0);
  assert.equal(debt.overdueAmount, null);
  assert.equal(state.debts.overdueCount, seed.debts.overdueCount - 1);
});

check("saldada no cobra atraso aunque queden meses apuntados", () => {
  const debt = row(withDebt(atrasada.name, { overdueMonths: 6, currentBalance: 0 }), atrasada.name);
  assert.equal(debt.overdue, false);
  assert.equal(debt.monthsOverdue, 0);
});

check("el ajuste manual del monto gana a los meses", () => {
  const debt = row(withDebt(atrasada.name, { overdueMonths: 4, overdueOverride: 50 }), atrasada.name);
  assert.equal(debt.monthsOverdue, 4);
  assert.equal(debt.overdueAmount, 50);
});

check("el total apunta el peor atraso", () => {
  const state = withDebt(atrasada.name, { overdueMonths: 7 });
  assert.equal(state.debts.overdueMonthsMax, 7);
  assert.equal(seed.debts.overdueMonthsMax, 1);
});

check("el monto atrasado nunca baja de cero", () => {
  const debt = row(
    withDebt(atrasada.name, { overdueMonths: 1, minPayment: 1 }),
    atrasada.name,
  );
  assert.ok(debt.overdueAmount >= 0);
});

// --- parseo -----------------------------------------------------------------

check("optionalMonths acepta enteros y vacío", () => {
  const fail = (message) => { throw new Error(message); };
  assert.equal(optionalMonths("", fail), null);
  assert.equal(optionalMonths(null, fail), null);
  assert.equal(optionalMonths(0, fail), 0);
  assert.equal(optionalMonths("12", fail), 12);
});

check("optionalMonths rechaza decimales, negativos y absurdos", () => {
  const fail = (message) => { throw new Error(message); };
  for (const bad of [2.5, -1, 601, "dos"]) {
    assert.throws(() => optionalMonths(bad, fail), /entero entre 0 y 600/, `aceptó ${bad}`);
  }
});

// --- persistencia -----------------------------------------------------------

check("los meses viajan a SQLite y vuelven", () => {
  const id = base.debts.find((debt) => debt.name === atrasada.name).id;
  db.prepare("UPDATE debt SET overdue_months = ? WHERE id = ?").run(5, id);
  const reloaded = loadModel(db);
  assert.equal(reloaded.debts.find((debt) => debt.name === atrasada.name).overdueMonths, 5);
  assert.equal(row(compute(reloaded, today), atrasada.name).monthsOverdue, 5);
  db.prepare("UPDATE debt SET overdue_months = NULL WHERE id = ?").run(id);
});

// --- el runtime de Pages acepta y guarda lo mismo ---------------------------

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
  removeItem: (key) => store.delete(key),
};
const { clientApi } = await import("../src/clientStore.js");

const creada = await clientApi.createDebt({ name: "Atrasada de prueba" });
const nuevaId = creada.debts.rows.find((debt) => debt.name === "Atrasada de prueba").id;
await clientApi.patchDebt(nuevaId, { currentBalance: 1000, minPayment: 100, dueDay: 1 });

await check("Pages guarda los meses y los cobra igual", async () => {
  const state = await clientApi.patchDebt(nuevaId, { overdueMonths: 3 });
  const debt = state.debts.rows.find((row) => row.id === nuevaId);
  assert.equal(debt.overdueMonths, 3);
  assert.equal(debt.monthsOverdue, 3);
  assert.equal(debt.overdueAmount, 300);
});

await check("Pages rechaza meses con decimales", async () => {
  await assert.rejects(
    async () => clientApi.patchDebt(nuevaId, { overdueMonths: 1.5 }),
    /entero entre 0 y 600/,
  );
});

await check("Pages borra los meses con el campo vacío", async () => {
  const state = await clientApi.patchDebt(nuevaId, { overdueMonths: "" });
  assert.equal(state.debts.rows.find((row) => row.id === nuevaId).overdueMonths, null);
});

await Promise.all(pending);
db.close();
fs.rmSync(dbFile, { force: true });

if (failures.length) {
  console.error("\nFAIL meses de atraso");
  for (const line of failures) console.error(" - " + line);
  process.exit(1);
}
console.log("\nPASS meses de atraso");

// R04: the calendar transition cannot silently certify an unrecorded old cycle.
// The stored model has no opening date per debt, so absence of payment is
// provisional rather than inventing a historical obligation or due amount.
{
  const debt={id:1,name:"Deuda QA",currentBalance:1000,originalBalance:1000,apr:12,minPayment:100,dueDay:10,overdueMonths:null};
  const model={...base,debts:[debt],manualPayments:[],txns:[],budgetLines:[],months:[
    {id:1,year:2026,month:12,label:"Dic-2026",kind:"plan"},
    {id:2,year:2027,month:1,label:"Ene-2027",kind:"plan"},
  ]};
  const at=(changes={})=>compute({...model,...changes},"2027-01-01").debts;
  assert.equal(at().previousCycleUnconfirmedCount,1);
  assert.equal(at().rows[0].previousCycleUnconfirmed,true);
  assert.equal(at().rows[0].overdueAmount,null,"no invented historical minimum");
  const manual=at({debts:[{...debt,overdueMonths:1}]});
  assert.equal(manual.rows[0].overdue,true);
  assert.equal(manual.rows[0].arrearsDue,"2026-12-10");
  assert.equal(manual.rows[0].cycleDue,"2027-01-10","new-cycle ledger scope stays unchanged");
  assert.equal(manual.rows[0].daysOverdue,22);
  assert.equal(manual.rows[0].overdueAmount,100);
  assert.equal(at({debts:[{...debt,overdueMonths:0}]}).previousCycleUnconfirmedCount,0);
  const paid={id:1,name:debt.name,section:"deuda",amount:100,date:"2026-12-10",monthId:1,week:2,sortOrder:1};
  assert.equal(at({txns:[paid]}).previousCycleUnconfirmedCount,0);
  assert.equal(at({txns:[{...paid,amount:99.99}]}).previousCycleUnconfirmedCount,1);
  assert.equal(at({txns:[{...paid,date:"2027-01-02",monthId:2}]}).previousCycleUnconfirmedCount,1);
}
