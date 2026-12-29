/**
 * Deudas › Pagos fijos (src/simple/pagosFijos.js).
 *
 * Lo que fija este archivo:
 *  - Estados de cada pago: vence hoy, vencido, pagado, parcial y pendiente.
 *  - Una línea fija con día que se llama igual que una deuda se cuenta una
 *    sola vez (la deuda), y la línea sale en «Contado una sola vez».
 *  - Lo que no tiene día de pago va aparte; el 31 en febrero cae el 28.
 *  - Una deuda saldada no aparece; las transferencias no cuentan como pago.
 *  - «Marcar pagado» de un fijo arma el mismo cuerpo que Hoy › Anotar
 *    (quickTxnBody), por lo que falta, con fecha de hoy, sección fijo.
 *  - Leer no cambia el estado. Basura no lanza ni da NaN.
 *  - Con el estado real de finance.js también funciona.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import * as debtPayment from "../src/debtPayment.js";
import { accountBody, blankAccount } from "../src/txnCapture.js";
import { fechaDelMes, pagoFijoTxn, pagosFijos } from "../src/simple/pagosFijos.js";

const ok = (label) => console.log(`ok  ${label}`);
const TODAY = "2026-12-18";

const ledgerMonth = (txns) => ({
  month: { id: 1, label: "Dic-2026", year: 2026, month: 12, kind: "plan" },
  transactions: txns,
});

const base = {
  today: TODAY,
  activeMonth: { id: 1, year: 2026, month: 12, label: "Dic-2026" },
  months: { plan: [{ id: 1, year: 2026, month: 12, label: "Dic-2026" }], history: [] },
  debts: {
    rows: [
      { id: 1, name: "Carro", dueDay: 5, minPayment: 455, currentBalance: 15000, cycleDue: "2026-12-05", paidInCycle: 0 },
      { id: 2, name: "Tarjeta A", dueDay: 18, minPayment: 60, currentBalance: 400, cycleDue: "2026-12-18", paidInCycle: 0 },
      { id: 3, name: "Tarjeta B", dueDay: 25, minPayment: 40, currentBalance: 300, cycleDue: "2026-12-25", paidInCycle: 40 },
      { id: 4, name: "Plazos", dueDay: 28, minPayment: 50, currentBalance: 200, cycleDue: "2026-12-28", paidInCycle: 20 },
      { id: 5, name: "Saldada", dueDay: 10, minPayment: 30, currentBalance: 0, cycleDue: "2026-12-10", paidInCycle: 0 },
      { id: 6, name: "Sin día", dueDay: null, minPayment: 25, currentBalance: 100 },
    ],
  },
  budget: {
    fijo: {
      lines: [
        { id: 10, group: "fijo", name: "Internet casa", monthlyAmount: 80, dueDay: 20 },
        { id: 11, group: "fijo", name: "Teléfono", monthlyAmount: 45, dueDay: 2 },
        { id: 12, group: "fijo", name: "Carro", monthlyAmount: 455, dueDay: 5 },
        { id: 13, group: "fijo", name: "Familia", monthlyAmount: 350, dueDay: null },
        { id: 14, group: "fijo", name: "Gimnasio", monthlyAmount: 30, dueDay: 31 },
      ],
    },
  },
  ledger: [
    ledgerMonth([
      { id: 100, monthId: 1, section: "fijo", name: "Teléfono", amount: 45, date: "2026-12-02" },
      { id: 101, monthId: 1, section: "fijo", name: "internet casa", amount: 30, date: "2026-12-10" },
      // Una transferencia no es un pago del fijo.
      { id: 102, monthId: 1, section: "fijo", name: "Gimnasio", amount: 30, date: "2026-12-03", transferGroupId: 9 },
      // Un variable con el mismo nombre tampoco.
      { id: 103, monthId: 1, section: "variable", name: "Gimnasio", amount: 30, date: "2026-12-03" },
    ]),
  ],
  accounts: { rows: [] },
};

// --- 1. Estados ---------------------------------------------------------------

const before = JSON.stringify(base);
const data = pagosFijos(base);
assert.equal(JSON.stringify(base), before, "leer Pagos fijos cambió el estado");
const by = Object.fromEntries(data.items.map((item) => [item.nombre, item]));

assert.equal(by.Carro.estado, "vencido");
assert.equal(by.Carro.dias, -13);
assert.equal(by["Tarjeta A"].estado, "hoy");
assert.equal(by["Tarjeta B"].estado, "pagado");
assert.equal(by.Plazos.estado, "parcial");
assert.equal(by.Plazos.falta, 30);
assert.equal(by["Teléfono"].estado, "pagado", "el fijo pagado este mes sale pagado");
assert.equal(by["Internet casa"].estado, "parcial", "lo pagado se suma sin importar mayúsculas");
assert.equal(by["Internet casa"].pagado, 30);
assert.equal(by["Internet casa"].falta, 50);
assert.equal(by.Gimnasio.estado, "pendiente", "una transferencia o un variable no pagan el fijo");
assert.equal(by.Gimnasio.fecha, "2026-12-31");
ok("vence hoy, vencido, pagado, parcial y pendiente");

assert.ok(!by.Saldada, "una deuda saldada no sale");
assert.deepEqual(data.sinDia.map((row) => row.nombre).sort(), ["Familia", "Sin día"]);
ok("lo que no tiene día va aparte y las deudas saldadas no salen");

assert.equal(data.items.filter((item) => item.nombre === "Carro").length, 1, "Carro se contó dos veces");
assert.equal(by.Carro.tipo, "deuda");
assert.deepEqual(data.duplicados.map((row) => row.nombre), ["Carro"]);
ok("un fijo con el nombre de una deuda se cuenta una sola vez");

assert.equal(data.items[0].estado, "vencido", "lo vencido va primero");
assert.equal(data.items.at(-1).estado, "pagado", "lo pagado va al final");
const expectedTotal = 455 + 60 + 40 + 50 + 80 + 45 + 30;
assert.equal(data.total, expectedTotal);
assert.equal(data.falta, 455 + 60 + 0 + 30 + 50 + 0 + 30);
assert.equal(data.pagado, 40 + 20 + 45 + 30);
assert.equal(data.vencidos, 1);
assert.equal(data.hoyCount, 1);
ok(`totales: ${data.total} en el mes, ${data.pagado} pagado, ${data.falta} falta`);

// --- 2. Fechas ----------------------------------------------------------------

assert.equal(fechaDelMes("2027-02-10", 31), "2027-02-28");
assert.equal(fechaDelMes("2028-02-10", 30), "2028-02-29");
assert.equal(fechaDelMes("2026-12-18", 0), null);
assert.equal(fechaDelMes("no", 5), null);
ok("el día 31 cae en el último día del mes; días raros no dan fecha");

// --- 3. Marcar pagado = el camino de Anotar --------------------------------------

const entry = pagoFijoTxn(by["Internet casa"], TODAY);
assert.deepEqual(entry.category, { group: "fijo", name: "Internet casa" });
assert.equal(entry.amount, 50, "se anota lo que falta, no el total");
assert.equal(entry.date, TODAY);
assert.equal(entry.direction, "fijo");
assert.equal(entry.time, null);
// El componente usa ese objeto con el mismo camino de Anotar (sin JSX en node,
// se revisa el código): confirmar nombre, crear el mes si falta, quickTxnBody y createTxn.
const jsx = readFileSync(new URL("../src/simple/PagosFijos.jsx", import.meta.url), "utf8");
for (const needle of ["pagoFijoTxn(", "confirmLedgerName(", "ensurePlanMonths(", "quickTxnBody(", "api.createTxn(", "PagarButton"]) {
  assert.ok(jsx.includes(needle), `PagosFijos.jsx ya no usa ${needle}`);
}
// Una sola excepción (L2-19): poner el día de pago que falta, y nada más que ese campo.
const soloDia = ["api.patchDebt(row.id, { dueDay })", "api.patchBudget(row.id, { dueDay })"];
for (const llamada of soloDia) assert.equal(jsx.split(llamada).length - 1, 1, `el día de pago se guarda una vez con ${llamada}`);
const sinDia = soloDia.reduce((texto, llamada) => texto.replace(llamada, ""), jsx);
assert.ok(!/api\.(delete|remove|patch)/i.test(sinDia), "Pagos fijos no debería borrar ni cambiar nada más: solo anotar y poner el día");
assert.equal(pagoFijoTxn(by["Teléfono"], TODAY), null, "un fijo pagado no se vuelve a anotar");
assert.equal(pagoFijoTxn(by.Carro, TODAY), null, "las deudas se pagan con el botón de Pasivos, no aquí");
ok("Marcar pagado arma el mismo movimiento que Hoy › Anotar");

// L2-6: la sugerencia no mezcla secciones ni inventa un origen.
{
  assert.equal(typeof debtPayment.ultimaCuentaPago, "function");
  const { ultimaCuentaPago } = debtPayment;
  const actual = structuredClone(base);
  actual.accounts.rows = [{ id: 10 }, { id: 20 }, { id: 30 }];
  const pago = (id, date, section, name, accountId, extra = {}) => ({
    id, amount: 1.01, date, section, name, accountId, ...extra,
  });
  actual.ledger = [
    ledgerMonth([
      pago(50, TODAY, "deuda", "Carro", 20, { time: "09:30:00" }),
      pago(60, TODAY, "deuda", "Carro", 30, { time: "09:00:00" }),
      pago(40, TODAY, "deuda", "Carro", 10, { time: "09:30:00" }),
      pago(80, TODAY, "deuda", "Carro", null),
      pago(90, TODAY, "deuda", "Carro", 999, { time: "12:00:00" }),
      pago(100, TODAY, "deuda", "Carro", 30, { amount: 0 }),
      pago(101, TODAY, "deuda", "Carro", 30, { amount: -1 }),
      pago(102, TODAY, "deuda", "Carro", 30, { amount: Infinity }),
      pago(110, TODAY, "deuda", "Carro", 30, { transferGroupId: 9 }),
      pago(111, TODAY, "deuda", "Carro", 30, { transferLeg: "out" }),
      pago(120, "2026-12-19", "deuda", "Carro", 30),
      pago(130, "2026-11-31", "deuda", "Carro", 30),
      pago(140, null, "deuda", "Carro", 30),
      pago(150, TODAY, "fijo", "Carro", 30),
      pago(160, TODAY, "deuda", "carro", 30),
      pago(170, TODAY, "variable", "Internet casa", 30),
    ]),
    { month: { id: 2, kind: "history" }, transactions: [
      pago(200, "2026-11-20", "fijo", "internet casa", 10),
      pago(201, "2026-11-19", "fijo", "Internet casa", 30),
      pago(202, "2026-11-21", "deuda", "Carro", 30),
    ]},
  ];
  // Legacy malformed evidence and unresolved identity must not override a
  // confirmed historical payment. A wrong preselection risks a debit from
  // the wrong bank when this draft is saved.
  const rejected = [
    [pago(301, TODAY, "deuda", "Carro", 30, { time: "10:00", transfer_group_id: 50 })],
    [pago(302, TODAY, "deuda", "Carro", 30, { time: "10:01", transfer_leg: "out" })],
    [pago(303, TODAY, "deuda", "Carro", 30, { time: "10:02", amount: "1.01" })],
    [pago(304, TODAY, "deuda", "Carro", 30, { time: "10:03", amount: 1.005 })],
    [pago(305, TODAY, "deuda", "Carro", 30, { time: "10:04", amount: 100_000_000.01 })],
    [pago(306, TODAY, "deuda", "Carro", 30, { time: "10:05" }),
     pago(306, TODAY, "variable", "Otro", 10)],
    [pago(307, TODAY, "deuda", "Carro", "30", { time: "10:06" })],
    [pago(-1, TODAY, "deuda", "Carro", 30, { time: "10:07" })],
  ];
  for (const rows of rejected) {
    const contaminated = structuredClone(actual);
    contaminated.ledger[0].transactions.push(...rows);
    assert.equal(ultimaCuentaPago(contaminated, "Carro", "deuda"), 20, JSON.stringify(rows));
  }
  const duplicateAccount = structuredClone(actual);
  duplicateAccount.accounts.rows.push({ id: 20 });
  assert.equal(ultimaCuentaPago(duplicateAccount, "Carro", "deuda"), 10, "duplicate account identity is not evidence");
  actual.ledger[0].transactions.push(
    pago(308, TODAY, "fijo", "Internet casa", 30, { time: "11:00", transfer_group_id: 51 }),
    pago(309, TODAY, "fijo", "Internet casa", 30, { time: "11:01", amount: true }),
  );
  const snapshot = structuredClone(actual);
  assert.equal(ultimaCuentaPago(actual, "Carro", "deuda"), 20);
  assert.equal(ultimaCuentaPago(actual, "Carro", "fijo"), 30);
  assert.equal(ultimaCuentaPago(actual, "Internet casa", "fijo"), 10);
  assert.equal(ultimaCuentaPago(actual, "Internet casa", "deuda"), null);
  assert.equal(ultimaCuentaPago(actual, "Internet casa", "variable"), null);
  assert.equal(ultimaCuentaPago(actual, "Nuevo", "fijo"), null);
  assert.equal(ultimaCuentaPago({ ...actual, today: "2026-02-30" }, "Carro", "deuda"), null);
  assert.equal(ultimaCuentaPago({ ...actual, accounts: {rows: []} }, "Carro", "deuda"), null);
  assert.equal(ultimaCuentaPago({ ledger: "x", today: TODAY }, "Carro", "deuda"), null);
  assert.deepEqual(actual, snapshot);
  const suggested = pagoFijoTxn(by["Internet casa"], TODAY, actual);
  assert.deepEqual(suggested.account, {accountId:"10",newAccount:null});
  assert.deepEqual(accountBody(suggested.account), {accountId:10});
  assert.equal(suggested.amount, 50);
  assert.deepEqual(suggested.category, {group:"fijo",name:"Internet casa"});
  const unknown = pagoFijoTxn(by.Gimnasio, TODAY, actual);
  assert.deepEqual(accountBody(unknown.account ?? blankAccount()), {accountId:null});
  assert.equal(pagoFijoTxn(by["Teléfono"], TODAY, actual), null);
}
ok("L2-6: última cuenta vigente por nombre/sección, fecha/hora/id y sin historial");

// Estado del motor real: el origen sugerido sirve para el payload existente y
// solo el saldo de esa cuenta baja cuando se registra el pago una vez.
{
  const today = new Date(2026, 11, 18);
  const model = seedToModel(initialData(today));
  const monthId = model.months[0].id;
  model.accounts = [
    { id: 1, kind:"banco", name:"Banco A", openingBalance:500, sortOrder:1 },
    { id: 2, kind:"banco", name:"Banco B", openingBalance:300, sortOrder:2 },
  ];
  model.budgetLines = [{id:1, group:"fijo", name:"Internet QA", monthlyAmount:80.01, dueDay:20, sortOrder:1}];
  model.txns = [
    {id:1, monthId, week:1, section:"fijo", name:"Internet QA", amount:30, date:"2026-12-03", accountId:1, sortOrder:1},
    {id:2, monthId, week:2, section:"deuda", name:"Internet QA", amount:10, date:"2026-12-10", accountId:2, sortOrder:2},
  ];
  const before = compute(model, today);
  const item = pagosFijos(before).items.find(row => row.nombre === "Internet QA");
  assert.ok(item);
  const draft = pagoFijoTxn(item, TODAY, before);
  assert.equal(draft.amount, 50.01);
  assert.equal(debtPayment.ultimaCuentaPago(before, item.nombre, "deuda"), 2);
  const origin = accountBody(draft.account);
  assert.deepEqual(origin,{accountId:1});
  model.txns.push({id:3,monthId,week:3,section:draft.category.group,name:draft.category.name,
    amount:draft.amount,date:draft.date,...origin,sortOrder:3});
  const after = compute(model,today);
  assert.equal(after.accounts.rows.find(row=>row.id===1).balanceToday,419.99);
  assert.equal(after.accounts.rows.find(row=>row.id===2).balanceToday,290);
  assert.equal(pagosFijos(after).items.find(row=>row.nombre===item.nombre).estado,"pagado");
}
ok("L2-6: cálculo real y payload de cuenta descuentan $50.01 una vez del banco correcto");

// --- 4. Basura -----------------------------------------------------------------

const garbage = [
  null,
  {},
  { today: "mañana" },
  { today: TODAY, debts: { rows: "x" }, budget: { fijo: { lines: null } }, ledger: "x" },
  { today: TODAY, debts: { rows: [null, { name: "  " }, { name: "X", dueDay: "abc", minPayment: "NaN" }, { name: "Y", dueDay: 3, minPayment: Infinity, cycleDue: "2026-13-40" }] }, budget: { fijo: { lines: [{ name: "Z", dueDay: 99, monthlyAmount: "?" }] } }, ledger: [{ month: null, transactions: [null] }] },
];
for (const state of garbage) {
  const out = pagosFijos(state);
  const text = JSON.stringify(out);
  assert.ok(!text.includes("NaN") && !text.includes("null,\"monto\":null"), `NaN con ${JSON.stringify(state)}`);
  for (const key of ["total", "pagado", "falta"]) assert.ok(Number.isFinite(out[key]), `${key} no es un número`);
}
ok("con estados vacíos o con basura no lanza ni da NaN");

// --- 5. Estado real ---------------------------------------------------------------

const seed = JSON.parse(readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
const real = compute(seedToModel(structuredClone(seed)), TODAY);
const realOut = pagosFijos(real);
assert.ok(realOut.items.length > 0, "con los datos de ejemplo debería haber pagos");
assert.ok(!JSON.stringify(realOut).includes("NaN"));
const names = realOut.items.map((item) => item.nombre.toLowerCase());
assert.equal(names.length, new Set(names).size, "un nombre salió dos veces en el calendario");
ok(`con el estado real: ${realOut.items.length} pagos, ${realOut.sinDia.length} sin día, ninguno repetido`);

console.log("PASS pagos fijos");
