/**
 * Saldo sugerido e intereses: pagos parciales, meses de atraso y APR 0.
 * El saldo guardado no cambia al calcular; solo al aplicar la sugerencia.
 * Los goldens de la semilla ($745 / Jul-2029) no se tocan.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import seed from "./seed-data.json" with { type: "json" };
import { monthlyDebtInterest } from "./financeSimulator.js";
import { cubreInteres, interesesDeudas, mesesDelPeriodo, saldoSugerido } from "../src/deudasStats.js";
import { openDb, replaceModel, loadModel } from "./db.js";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const today = new Date(2026, 11, 28, 12);

function hogar(debts, txns = [], extra = {}) {
  const model = seedToModel(initialData(today));
  model.accounts = [{ id: 1, name: "Banco QA", kind: "banco", openingBalance: 2000, sortOrder: 1 }];
  model.debts = debts;
  model.txns = txns;
  model.manualPayments = extra.manualPayments || [];
  return model;
}

const deuda = (extra = {}) => ({
  id: 1, name: "Tarjeta QA", debtType: "Tarjeta", originalBalance: 1200, currentBalance: 1000,
  apr: 0.24, minPayment: 40, dueDay: 15, status: null, notes: null, inCollection: null,
  collector: null, collectionDate: null, settlementOffer: null, settlementDeadline: null,
  decision: null, overdueOverride: null, overdueMonths: null, plan: null, sortOrder: 1, sourceRow: 18,
  ...extra,
});

const pago = (id, amount, date, extra = {}) => ({
  id, monthId: 1, week: 2, section: "deuda", name: "Tarjeta QA", date, amount,
  accountId: 1, sortOrder: id, ...extra,
});

function estado(model) {
  return { ...compute(model, today), manualPayments: model.manualPayments || [] };
}

// --- APR 0 y pago parcial ---------------------------------------------------
{
  const model = hogar(
    [deuda({ apr: 0, currentBalance: 1000, balanceConfirmedAt: "2026-11-30", balanceConfirmedTxnId: 0, balanceConfirmedPayId: 0 })],
    [pago(1, 150, "2026-12-10")],
  );
  const state = estado(model);
  const row = state.debts.rows[0];
  const info = saldoSugerido(row, state);
  assert.equal(info.interest, 0, "APR 0 no genera interés");
  assert.equal(info.payments, 150);
  assert.equal(info.suggested, 850);
  assert.equal(info.current, 1000);
  assert.equal(row.currentBalance, 1000, "calcular no cambia el saldo guardado");
  assert.equal(model.debts[0].currentBalance, 1000);
  console.log("ok  APR 0 y pago parcial: sugiere 850 y deja el saldo en 1000");
}

// --- meses de atraso: dos meses de interés compuesto ------------------------
{
  assert.equal(mesesDelPeriodo("2026-10-28", "2026-12-28"), 2);
  const model = hogar(
    [deuda({
      apr: 0.24, currentBalance: 1000, minPayment: 10, overdueMonths: 2,
      balanceConfirmedAt: "2026-10-28", balanceConfirmedTxnId: 0, balanceConfirmedPayId: 0,
    })],
    [pago(1, 20, "2026-11-15")],
  );
  const state = estado(model);
  const info = saldoSugerido(state.debts.rows[0], state);
  const fee1 = monthlyDebtInterest(1000, 0.24);
  const afterPay = Math.round((1000 + fee1 - 20) * 100) / 100;
  const fee2 = monthlyDebtInterest(afterPay, 0.24);
  assert.equal(info.months, 2);
  assert.equal(info.interest, Math.round((fee1 + fee2) * 100) / 100);
  assert.equal(info.payments, 20);
  assert.equal(info.suggested, Math.round((afterPay + fee2) * 100) / 100);
  assert.equal(state.debts.rows[0].currentBalance, 1000);
  console.log("ok  dos meses de atraso suman interés y restan el pago parcial");
}

// --- confirmar ayer no cobra otro mes entero --------------------------------
{
  assert.equal(mesesDelPeriodo("2026-12-27", "2026-12-28"), 0);
  const model = hogar(
    [deuda({
      apr: 0.24, currentBalance: 1000,
      balanceConfirmedAt: "2026-12-27", balanceConfirmedTxnId: 0, balanceConfirmedPayId: 0,
    })],
  );
  const info = saldoSugerido(estado(model).debts.rows[0], estado(model));
  assert.equal(info.months, 0);
  assert.equal(info.interest, 0);
  assert.equal(info.suggested, 1000);
  console.log("ok  un día después de confirmar no suma un mes de interés");
}

// --- un pago que liquida el mes corta el interés siguiente ------------------
{
  const model = hogar(
    [deuda({
      apr: 0.24, currentBalance: 1000,
      balanceConfirmedAt: "2026-10-28", balanceConfirmedTxnId: 0, balanceConfirmedPayId: 0,
    })],
    [pago(1, 1020, "2026-11-28")],
  );
  const info = saldoSugerido(estado(model).debts.rows[0], estado(model));
  assert.equal(info.suggested, 0);
  assert.equal(info.interest, monthlyDebtInterest(1000, 0.24));
  console.log("ok  el pago del primer mes evita interés sobre un saldo ya cubierto");
}

// --- el pago suelto cubre el interés del mes --------------------------------
{
  const model = hogar(
    [deuda({ apr: 0.24, currentBalance: 1000, minPayment: 10 })],
    [],
    { manualPayments: [{ id: 1, debtName: "Tarjeta QA", date: "2026-12-12", amount: 100 }] },
  );
  const state = estado(model);
  const cover = cubreInteres(state.debts.rows[0], state);
  assert.equal(cover.ok, true);
  assert.equal(cover.paid, 100);
  console.log("ok  el pago suelto del mes cuenta para cubrir el interés");
}

// --- el pago no cubre el interés -------------------------------------------
{
  const model = hogar(
    [deuda({ apr: 0.36, currentBalance: 2000, minPayment: 20 })],
    [pago(1, 20, "2026-12-12")],
  );
  const state = estado(model);
  const cover = cubreInteres(state.debts.rows[0], state);
  assert.equal(cover.ok, false);
  assert.ok(cover.shortfall > 0);
  const card = interesesDeudas(state);
  assert.equal(card.uncovered.length, 1);
  assert.equal(card.rows[0].unpaidInterest, true);
  console.log("ok  avisa cuando el pago no cubre el interés del periodo");
}

// --- el saldo guardado solo cambia al aplicar la sugerencia -----------------
{
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const { clientApi } = await import("../src/clientStore.js");
  await clientApi.importModel(hogar(
    [deuda({ apr: 0, currentBalance: 1000 })],
    [pago(1, 80, "2026-12-08")],
  ), { replace: true });
  const before = await clientApi.state();
  const suggested = saldoSugerido(before.debts.rows[0], before);
  assert.equal(before.debts.rows[0].currentBalance, 1000);
  assert.equal(suggested.suggested, 920);
  await clientApi.patchDebt(before.debts.rows[0].id, { notes: "sigue igual" });
  const mid = await clientApi.state();
  assert.equal(mid.debts.rows[0].currentBalance, 1000, "un PATCH ajeno no mueve el saldo");
  await clientApi.patchDebt(before.debts.rows[0].id, { currentBalance: suggested.suggested });
  const after = await clientApi.state();
  assert.equal(after.debts.rows[0].currentBalance, 920);
  assert.equal(after.debts.rows[0].balanceConfirmedAt, after.today);
  const again = saldoSugerido(after.debts.rows[0], after);
  assert.equal(again.suggested, 920, "tras confirmar, no se vuelven a restar los mismos pagos");
  console.log("ok  el saldo guardado solo cambia al usar la sugerencia");
}

// --- reutilizar un id borrado no oculta el pago nuevo -----------------------
{
  const store = new Map();
  globalThis.localStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  const { clientApi } = await import("../src/clientStore.js");
  await clientApi.importModel(hogar(
    [
      deuda({ id: 1, name: "Tarjeta QA", apr: 0, currentBalance: 1000 }),
      deuda({ id: 2, name: "Otra QA", apr: 0, currentBalance: 500, sortOrder: 2 }),
    ],
    [],
    { manualPayments: [{ id: 1, debtName: "Otra QA", date: "2026-12-08", amount: 10 }] },
  ), { replace: true });
  const before = await clientApi.state();
  const tarjeta = before.debts.rows.find((row) => row.name === "Tarjeta QA");
  await clientApi.patchDebt(tarjeta.id, { currentBalance: 1000 });
  await clientApi.deletePayment(1);
  await clientApi.createPayment({ debtName: "Tarjeta QA", date: before.today, amount: 100 });
  const after = await clientApi.state();
  const row = after.debts.rows.find((item) => item.name === "Tarjeta QA");
  const suggested = saldoSugerido(row, after);
  assert.equal(suggested.payments, 100);
  assert.equal(suggested.suggested, 900);
  console.log("ok  un id reutilizado después de confirmar sí baja el saldo sugerido");
}

// --- SQLite conserva el ancla ----------------------------------------------
{
  const dir = mkdtempSync(path.join(os.tmpdir(), "saldo-sugerido-"));
  const file = path.join(dir, "panel.db");
  try {
    const db = openDb(file);
    const model = hogar(
      [deuda({
        currentBalance: 640, balanceConfirmedAt: "2026-12-01", balanceConfirmedTxnId: 4, balanceConfirmedPayId: 2,
        balanceConfirmedTxnKeys: ["4|2026-12-01|10|Tarjeta QA"], balanceConfirmedPayKeys: ["2|2026-12-01|5|Tarjeta QA"],
      })],
    );
    replaceModel(db, model);
    const loaded = loadModel(db);
    assert.equal(loaded.debts[0].balanceConfirmedAt, "2026-12-01");
    assert.equal(loaded.debts[0].balanceConfirmedTxnId, 4);
    assert.equal(loaded.debts[0].balanceConfirmedPayId, 2);
    assert.deepEqual(loaded.debts[0].balanceConfirmedTxnKeys, ["4|2026-12-01|10|Tarjeta QA"]);
    assert.deepEqual(loaded.debts[0].balanceConfirmedPayKeys, ["2|2026-12-01|5|Tarjeta QA"]);
    db.close();
    console.log("ok  SQLite guarda y lee el ancla del saldo confirmado");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const golden = compute(seedToModel(seed), new Date(2026, 11, 16));
assert.equal(golden.debts.totalPaid, 745);
assert.equal(golden.simulator.freeLabel, "Jul-2029");
console.log("ok  la semilla sigue en $745 y Jul-2029");
console.log("PASS saldo-sugerido");
