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
import { assertSuggestedBalance, cubreInteres, interesesDeudas, mesesDelPeriodo, saldoSugerido } from "../src/deudasStats.js";
import { openDb, replaceModel, loadModel } from "./db.js";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { mock } from "node:test";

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
  ...(extra.balanceConfirmedAt ? {balanceConfirmedTxnKeys:[],balanceConfirmedPayKeys:[],balanceAnchorEvidence:{balanceCents:Math.round((extra.currentBalance ?? 1000)*100),interestStart:extra.balanceConfirmedAt}} : {}),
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
  // El pago del 15 ocurre antes del corte del 28: reduce el interés.
  const fee1 = monthlyDebtInterest(980, 0.24);
  const afterPay = Math.round((980 + fee1) * 100) / 100;
  const fee2 = monthlyDebtInterest(afterPay, 0.24);
  assert.equal(info.months, 2);
  assert.equal(info.interest, Math.round((fee1 + fee2) * 100) / 100);
  assert.equal(info.payments, 20);
  assert.equal(info.suggested, Math.round((afterPay + fee2) * 100) / 100);
  assert.equal(state.debts.rows[0].currentBalance, 1000);
  console.log("ok  el pago previo al corte reduce los intereses de ambos meses");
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

// AUD-027: un abono excepcional no certifica el mínimo recurrente.
{
  const cases=[
    {min:10,payment:100,actual:true,minimum:false,shortfall:8},
    {min:40,payment:5,actual:false,minimum:true,shortfall:0},
    {min:20,payment:0,actual:true,minimum:true,shortfall:0},
    {min:17.99,payment:100,actual:true,minimum:false,shortfall:.01},
    {min:null,payment:0,actual:null,minimum:null,shortfall:null},
  ];
  for(const c of cases){
    const model=hogar([deuda({minPayment:c.min})],c.payment?[pago(1,c.payment,"2026-12-12")]:[]);
    const state=estado(model), before=JSON.stringify(model), row=state.debts.rows[0];
    const cover=cubreInteres(row,state), card=interesesDeudas(state).rows[0];
    assert.equal(cover.ok,c.actual,"cobertura registrada (o mínimo si todavía no hay pago)");
    assert.equal(cover.minimumOk,c.minimum,"el mínimo no hereda un pago excepcional");
    assert.equal(cover.minimumShortfall,c.shortfall);
    assert.equal(card.minimumUncovered,c.minimum===false);
    assert.equal(card.minimumCoverageUnknown,c.minimum===null);
    assert.equal(JSON.stringify(model),before,"el diagnóstico no modifica registros");
  }
  console.log("PASS AUD-027: abono excepcional y mínimo mensual independientes, centavos y mínimo desconocido");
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
  // Sin saldo confirmado solo cuentan los pagos del mes en curso, y el pago es de diciembre.
  mock.timers.enable({ apis: ["Date"], now: today });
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
  mock.timers.reset();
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

// No calendar boundary can produce a month's interest in one day.
{
  assert.equal(mesesDelPeriodo("2026-12-31", "2027-01-01"), 0);
  assert.equal(mesesDelPeriodo("2026-12-31", "2027-01-30"), 0);
  assert.equal(mesesDelPeriodo("2026-12-31", "2027-01-31"), 1);
  assert.equal(mesesDelPeriodo("2027-01-31", "2027-02-28"), 1);
  const model = hogar([deuda({ balanceConfirmedAt: "2026-12-31", balanceConfirmedTxnId: 0, balanceConfirmedPayId: 0 })]);
  const st = estado(model);
  st.today = "2027-01-01";
  const info = saldoSugerido(st.debts.rows[0], st);
  assert.equal(info.interest, 0);
  assert.equal(info.suggested, 1000);
  console.log("ok  el cambio de año no cobra interés mensual por un día");
}

// A future payment must not claim coverage; invalid civil dates don't certify.
{
  const model = hogar([deuda({ minPayment: 10 })], [], { manualPayments: [
    { id: 1, debtName: "Tarjeta QA", date: "2026-12-30", amount: 100 },
  ] });
  let st = estado(model);
  assert.equal(cubreInteres(st.debts.rows[0], st).paid, 0);
  assert.equal(cubreInteres(st.debts.rows[0], st).ok, false);
  model.manualPayments.push({ id: 2, debtName: "Tarjeta QA", date: "2026-12-32", amount: 100 });
  st = estado(model);
  assert.equal(cubreInteres(st.debts.rows[0], st).ok, null);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, null);
  console.log("ok  solo pagos efectivos de fecha válida cubren interés");
}

// Distinct immutable payment creations with identical same-day details must
// never be mistaken for the earlier payment already included in the anchor.
{
  const { stampBalanceAnchor } = await import("../src/debtBalanceAnchor.js");
  const model = hogar([deuda({ apr: 0 })], [], {manualPayments: [
    {id: 1, creationId: "10000000000000000000000000000001", debtName:"Tarjeta QA", date:"2026-12-28", amount:100},
    {id: 2, creationId: "20000000000000000000000000000001", debtName:"Otra QA", date:"2026-12-28", amount:50},
  ]});
  const d = model.debts[0];
  stampBalanceAnchor(d, model, "2026-12-28");
  let st = estado(model);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, 1000);
  assert.equal(d.balanceConfirmedPayKeys.length, 2, "solo dos claves del pago propio");
  model.manualPayments[0].id = 9;
  st = estado(model);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, 1000, "tras renumerar sigue siendo el pago ya observado");
  model.manualPayments[0].date = "2026-12-29";
  st = estado(model);st.today = "2026-12-29";
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, 1000, "cambiar fecha no crea otro pago");
  model.manualPayments[0].date = "2026-12-28";
  model.manualPayments[0] = {...model.manualPayments[0], id:1, creationId:"30000000000000000000000000000001"};
  st = estado(model);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, 900, "id reutilizado con mismo importe y fecha es un pago nuevo");
  console.log("ok  identidad de creación preserva las operaciones distintas");
}

// A duplicated ID or a payment in both channels is unresolved, not a balance
// we can safely persist. Do not subtract both routes from cash owed.
{
  const d = deuda({apr:0, balanceConfirmedAt:"2026-11-30", balanceConfirmedTxnId:0, balanceConfirmedPayId:0});
  const model = hogar([d], [pago(1,100,"2026-12-27")], {manualPayments:[
    {id:1, debtName:"Tarjeta QA", date:"2026-12-27", amount:100},
  ]});
  let st = estado(model);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, null);
  model.manualPayments = [];
  model.txns.push(pago(1,100,"2026-12-27"));
  st = estado(model);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, null);
  console.log("ok  identidad ambigua no ofrece un saldo que se podría guardar");
}

// The explicit apply action checks a fresh suggestion. Payment added after
// the screen was rendered must never be marked as already reflected in it.
{
  const store = new Map();
  globalThis.localStorage = {
    getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
  };
  const { clientApi } = await import("../src/clientStore.js");
  const initial = hogar([deuda({apr:0})]);
  await clientApi.importModel(initial, {replace:true});
  await assert.rejects(async () => clientApi.patchDebt(1, {currentBalance:1000, applySuggestedBalance:true}), /por confirmar/);
  await assert.rejects(async () => clientApi.patchDebt(1, {currentBalance:999, confirmCurrentBalance:true}), /saldo guardado cambió/i);
  await clientApi.patchDebt(1, {currentBalance:1000, confirmCurrentBalance:true});
  let st = await clientApi.state();
  assert.equal(st.debts.rows[0].balanceConfirmedAt, st.today);
  await clientApi.createPayment({debtName:"Tarjeta QA", date:st.today, amount:100});
  st = await clientApi.state();
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, 900);
  await clientApi.createPayment({debtName:"Tarjeta QA", date:st.today, amount:10});
  await assert.rejects(async () => clientApi.patchDebt(1, {currentBalance:900, applySuggestedBalance:true}), /saldo sugerido cambió/i);
  st = await clientApi.state();
  assert.equal(st.debts.rows[0].currentBalance, 1000);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, 890);
  await clientApi.patchDebt(1, {currentBalance:890, applySuggestedBalance:true});
  st = await clientApi.state();
  assert.equal(st.debts.rows[0].currentBalance, 890);
  assert.equal(saldoSugerido(st.debts.rows[0], st).suggested, 890);
  console.log("ok  confirmar saldo explícito y rechazar sugerencia desactualizada");
}


// Backup and SQLite metadata must never coerce an invalid anchor into
// certainty, but the recorded balance and payment data must survive.
{
  const { normalizeImportModel } = await import("./importModel.js");
  const normal = { balanceConfirmedAt:"2026-12-28", balanceConfirmedTxnId:0, balanceConfirmedPayId:0,
    balanceConfirmedTxnKeys:[], balanceConfirmedPayKeys:[] };
  for (const bad of [
    {balanceConfirmedAt:"2026-12-32"},
    {balanceConfirmedTxnId:"0"},
    {balanceConfirmedPayId:[]},
    {balanceConfirmedPayKeys:[{}]},
    {balanceConfirmedTxnKeys:"not-json"},
    {balanceConfirmedTxnKeys:null,balanceConfirmedTxnId:null},
  ]) {
    const model=hogar([deuda({...normal,...bad})],[pago(1,20,"2026-12-28")]);
    assert.equal(saldoSugerido(estado(model).debts.rows[0],estado(model)).suggested,null);
    const imported=normalizeImportModel(model);
    assert.equal(imported.debts[0].balanceConfirmedAt,null);
    assert.equal(imported.debts[0].currentBalance,1000);
    assert.equal(imported.txns[0].amount,20);
  }
  const dir=mkdtempSync(path.join(os.tmpdir(),"saldo-anchor-corrupt-"));
  try {
    const db=openDb(path.join(dir,"panel.db"));
    replaceModel(db,normalizeImportModel(hogar([deuda(normal)],[pago(1,20,"2026-12-28")])));
    db.prepare("UPDATE debt SET balance_confirmed_txn_keys=? WHERE id=1").run("not-json");
    const model=loadModel(db);
    assert.equal(model.debts[0].balanceConfirmedAt,null);
    assert.equal(model.debts[0].currentBalance,1000);
    assert.equal(model.txns[0].amount,20);
    db.close();
  } finally { rmSync(dir,{recursive:true,force:true}); }
  console.log("PASS malformed anchor rejected as evidence without losing balance or payment");
}

// Applying estimates within a month must not keep postponing its anniversary.
// The estimated monthly charge is on the balance immediately before the
// original statement anniversary; no full fee is charged per day.
{
  const { stampBalanceAnchor } = await import("../src/debtBalanceAnchor.js");
  const { assertSuggestedBalance } = await import("../src/deudasStats.js");
  const model=hogar([deuda({apr:.24})]);
  stampBalanceAnchor(model.debts[0],model,"2026-10-28");
  const fail=message=>{throw new Error(message);};
  const apply=(day)=>{
    const st={...compute(model,day),manualPayments:model.manualPayments};
    const info=saldoSugerido(st.debts.rows[0],st);
    const confirmed=assertSuggestedBalance(model,1,info.suggested,day,fail);
    model.debts[0].currentBalance=info.suggested;
    stampBalanceAnchor(model.debts[0],model,day,confirmed.interestStart);
    return info;
  };
  model.manualPayments.push({id:1,debtName:"Tarjeta QA",date:"2026-11-01",amount:100});
  assert.equal(apply("2026-11-15").suggested,900);
  model.manualPayments.push({id:2,debtName:"Tarjeta QA",date:"2026-11-16",amount:100});
  assert.equal(apply("2026-11-20").suggested,800);
  assert.equal(model.debts[0].balanceAnchorEvidence.interestStart,"2026-10-28");
  const fee=apply("2026-11-28");
  assert.equal(fee.interest,16);assert.equal(fee.suggested,816);
  const st={...compute(model,"2026-11-29"),manualPayments:model.manualPayments};
  assert.equal(saldoSugerido(st.debts.rows[0],st).interest,0);
  const next={...compute(model,"2026-12-28"),manualPayments:model.manualPayments};
  assert.equal(saldoSugerido(next.debts.rows[0],next).interest,16.32);
  console.log("PASS repeated estimate applications preserve the monthly accrual anniversary");
}

// SQLite payments have no creationId. A same-ID fingerprint edit is not a
// new $150 payment on top of the already observed $100.
{
  const {normalizeImportModel}=await import("./importModel.js");
  const {stampBalanceAnchor}=await import("../src/debtBalanceAnchor.js");
  const model=hogar([deuda({apr:0})],[],{manualPayments:[{id:1,debtName:"Tarjeta QA",date:"2026-12-28",amount:100}]});
  stampBalanceAnchor(model.debts[0],model,"2026-12-28");
  const dir=mkdtempSync(path.join(os.tmpdir(),"saldo-observed-sqlite-"));
  try {
    const db=openDb(path.join(dir,"panel.db"));
    replaceModel(db,normalizeImportModel(model));
    db.prepare("UPDATE manual_payment SET amount=? WHERE id=?").run(150,1);
    const edited=loadModel(db), st=estado(edited);
    assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,null);
    assert.equal(st.debts.rows[0].currentBalance,1000);
    assert.equal(edited.manualPayments[0].amount,150);
    db.close();
  } finally {rmSync(dir,{recursive:true,force:true});}
  console.log("PASS mutable legacy payment evidence invalidates the suggestion, no duplicate deduction");
}

// A full client/cloud pull and merge fast path must not certify an old
// client's newer balance with the previous bound amount.
{
  const { stampBalanceAnchor, hoyIso } = await import("../src/debtBalanceAnchor.js");
  const { mergeModels } = await import("../src/sync/merge.js");
  const store = new Map();
  globalThis.localStorage = {getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  const { clientApi } = await import("../src/clientStore.js");
  const now=new Date(),day=hoyIso(now);
  const model=hogar([deuda({apr:0})]);
  stampBalanceAnchor(model.debts[0],model,day);
  const remote=structuredClone(model);remote.debts[0].currentBalance=900;
  remote.manualPayments=[{id:1,debtName:"Tarjeta QA",date:day,amount:100,sortOrder:1}];
  const merged=mergeModels(model,structuredClone(model),remote);
  assert.equal(merged.debts[0].balanceConfirmedAt,null);
  assert.equal(merged.debts[0].balanceAnchorEvidence.unconfirmed,true);
  const pulled=clientApi.applySyncedModel(remote);
  assert.equal(pulled.debts.rows[0].currentBalance,900);
  assert.equal(saldoSugerido(pulled.debts.rows[0],pulled).suggested,null);
  await assert.rejects(async()=>clientApi.patchDebt(1,{currentBalance:800,applySuggestedBalance:true}),/por confirmar/);
  assert.equal((await clientApi.state()).debts.rows[0].currentBalance,900);
  console.log("PASS stale balance evidence rejected on fast merge and pure cloud pull");
}

// Actual client apply writes an updated balance without deducting a paid
// current-book movement from that balance a second time.
{
  const { stampBalanceAnchor, hoyIso } = await import("../src/debtBalanceAnchor.js");
  const store=new Map();
  globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  const {clientApi}=await import("../src/clientStore.js");
  const now=new Date(), day=hoyIso(now), earlier=new Date(now.getFullYear(),now.getMonth(),now.getDate()-14);
  const model=seedToModel(initialData(now));
  model.debts=[deuda({apr:0})];model.manualPayments=[];
  const month=model.months.find(row=>row.year===now.getFullYear()&&row.month===now.getMonth()+1);
  model.accounts=[{id:1,name:"Banco QA",kind:"banco",openingBalance:2000,sortOrder:1}];
  model.txns=[{...pago(1,200,day),monthId:month.id}];
  stampBalanceAnchor(model.debts[0],model,hoyIso(earlier));
  await clientApi.importModel(model,{replace:true});
  let st=await clientApi.state();
  assert.equal(st.debts.rows[0].balanceAfter,800);
  assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,800);
  await clientApi.patchDebt(1,{currentBalance:800,applySuggestedBalance:true});
  st=await clientApi.state();
  assert.equal(st.debts.rows[0].currentBalance,800);
  assert.equal(st.debts.rows[0].actualPaymentThisMonth,200);
  assert.equal(st.debts.rows[0].balanceAfter,800);
  assert.equal(st.debts.rows[0].balanceAnchorEvidence.interestStart,hoyIso(earlier));
  console.log("PASS real client apply keeps actual payment totals and does not deduct them twice");
}

// Remapping is an explicit row identity change in sync. Preserve the exact
// observed fingerprint from the device that owned that operation, never
// attach it to the unrelated operation with the colliding old ID.
{
  const { stampBalanceAnchor } = await import("../src/debtBalanceAnchor.js");
  const { mergeModels } = await import("../src/sync/merge.js");
  const store=new Map();
  globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  const {clientApi}=await import("../src/clientStore.js");
  for (const key of ["manualPayments","txns"]) for(const modern of [false,true]) {
    const base=hogar([deuda({apr:0}),deuda({id:2,name:"Otra QA",apr:0,currentBalance:500,sortOrder:2})]);
    const local=structuredClone(base),remote=structuredClone(base), day="2026-12-28";
    const own=key==="manualPayments" ? {id:1,debtName:"Tarjeta QA",date:day,amount:100,sortOrder:1}
      : pago(1,100,day);
    const other=key==="manualPayments" ? {id:1,debtName:"Otra QA",date:day,amount:50,sortOrder:1}
      : pago(1,50,day,{name:"Otra QA"});
    if(modern){own.creationId="10000000000000000000000000000001";other.creationId="20000000000000000000000000000001";}
    local[key]=[other];remote[key]=[own];
    remote.debts[0].currentBalance=900;stampBalanceAnchor(remote.debts[0],remote,day,"2026-12-01");
    for(const [l,r] of [[local,remote],[remote,local]]) {
      const merged=mergeModels(base,l,r,[]), row=merged[key].find(p=>p.amount===100);
      assert.deepEqual(merged[key].map(p=>p.amount).sort((a,b)=>a-b),[50,100]);
      const keys=merged.debts[0][key==="manualPayments"?"balanceConfirmedPayKeys":"balanceConfirmedTxnKeys"];
      assert.ok(keys.includes(`v2:${row.id}|${day}|100`),"fallback follows its actual observed row");
      if(modern)assert.ok(keys.includes("c:"+own.creationId));
      const st=estado(merged),debt=st.debts.rows.find(d=>d.id===1);
      assert.equal(saldoSugerido(debt,st).suggested,900,"rekey does not subtract the observed $100 twice");
      assert.equal(debt.balanceAfter,900);
      // The real pure-pull apply path also keeps the rekeyed evidence.
      const pulled=clientApi.applySyncedModel(merged);
      assert.equal(saldoSugerido(pulled.debts.rows.find(d=>d.id===1),pulled).suggested,900);
    }
    {
      remote[key][0].amount=150;
      const changed=mergeModels(base,local,remote,[]), st=estado(changed);
      assert.equal(saldoSugerido(st.debts.rows.find(d=>d.id===1),st).suggested,null);
      assert.equal(changed.debts[0].balanceAnchorEvidence.unconfirmed,true);
      assert.equal(changed[key].find(p=>p.amount===150).amount,150);
    }
  }
  console.log("PASS exact ledger/manual payment rekey retains observed evidence in both sync directions and actual client pull");
}

// A payment entered late inside an estimated snapshot cannot be silently
// discarded as pre-anchor, or treated as precisely retroactive APR. Require
// a fresh actual statement; older history predating that statement is safe.
{
  const {stampBalanceAnchor,hoyIso}=await import("../src/debtBalanceAnchor.js");
  const {assertSuggestedBalance}=await import("../src/deudasStats.js");
  const model=hogar([deuda({apr:0})]);
  stampBalanceAnchor(model.debts[0],model,"2026-12-01");
  model.manualPayments=[{id:1,debtName:"Tarjeta QA",date:"2026-12-20",amount:100}];
  const estimate=assertSuggestedBalance(model,1,900,"2026-12-29",message=>{throw new Error(message);});
  model.debts[0].currentBalance=estimate.suggested;
  stampBalanceAnchor(model.debts[0],model,"2026-12-29",estimate.interestStart);
  model.manualPayments.push({id:2,debtName:"Tarjeta QA",date:"2026-11-30",amount:20});
  let st={...compute(model,"2026-12-29"),manualPayments:model.manualPayments};
  assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,900,"earlier actual-statement history is not deducted again");
  model.manualPayments.push({id:3,debtName:"Tarjeta QA",date:"2026-12-28",amount:50});
  st={...compute(model,"2026-12-29"),manualPayments:model.manualPayments};
  assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,null);
  assert.equal(st.debts.rows[0].balanceAfter,null);
  assert.equal(st.debts.rows[0].currentBalance,900);
  assert.equal(model.manualPayments[2].amount,50);
  // Real client write path, independent of when CI runs.
  const store=new Map();
  globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  const {clientApi}=await import("../src/clientStore.js");
  const now=new Date(), dateAt=offset=>hoyIso(new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset));
  const actual=hogar([deuda({apr:0})]);
  stampBalanceAnchor(actual.debts[0],actual,dateAt(-28));
  actual.manualPayments=[{id:1,debtName:"Tarjeta QA",date:dateAt(-10),amount:100}];
  await clientApi.importModel(actual,{replace:true});
  await clientApi.patchDebt(1,{currentBalance:900,applySuggestedBalance:true});
  await clientApi.createPayment({debtName:"Tarjeta QA",date:dateAt(-1),amount:50});
  const after=await clientApi.state();
  assert.equal(saldoSugerido(after.debts.rows[0],after).suggested,null);
  assert.equal(after.debts.rows[0].balanceAfter,null);
  await assert.rejects(async()=>clientApi.patchDebt(1,{currentBalance:850,applySuggestedBalance:true}),/por confirmar/);
  assert.equal((await clientApi.state()).debts.rows[0].currentBalance,900);
  console.log("PASS unseen backdated payments in an estimated interval require reconfirmation");
}

// An applied estimate depends on the exact observed payment evidence, unlike
// an independent bank statement. Edits, deletion and reclassification must
// not silently preserve a stale estimated balance.
{
  const {stampBalanceAnchor}=await import("../src/debtBalanceAnchor.js");
  for(const kind of ["txn","pay"]) for(const modern of [false,true]) {
    for(const change of ["amount","date","delete","rename","reclassify"]) {
      if(kind==="pay" && change==="reclassify")continue;
      const model=hogar([deuda({apr:0})]);
      const row=kind==="txn"?pago(1,100,"2026-12-20"):{id:1,debtName:"Tarjeta QA",date:"2026-12-20",amount:100};
      if(modern)row.creationId="10000000000000000000000000000001";
      const key=kind==="txn"?"txns":"manualPayments";
      model[key]=[row];
      stampBalanceAnchor(model.debts[0],model,"2026-12-01");
      model.debts[0].currentBalance=900;
      stampBalanceAnchor(model.debts[0],model,"2026-12-27","2026-12-01");
      let st=estado(model);
      assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,900);
      if(change==="amount")row.amount=150;
      if(change==="date")row.date="2026-12-21";
      if(change==="delete")model[key]=[];
      if(change==="rename")row[kind==="txn"?"name":"debtName"]="Otra QA";
      if(change==="reclassify")row.section="ingreso";
      model[key].push(kind==="txn"?pago(2,10,"2026-12-28"):{id:2,debtName:"Tarjeta QA",date:"2026-12-28",amount:10});
      st=estado(model);
      assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,null,`${kind} modern=${modern} ${change}`);
      assert.equal(st.debts.rows[0].balanceAfter,null);
      assert.equal(st.debts.rows[0].currentBalance,900);
      assert.throws(()=>assertSuggestedBalance(model,1,890,"2026-12-28",message=>{throw new Error(message);}),/por confirmar/);
    }
  }
  console.log("PASS mutable/deleted/reclassified estimated payment evidence requires reconfirmation");
}

{
  const model=hogar([deuda({dueDay:10,minPayment:100}),deuda({id:2,dueDay:28,minPayment:10})],[pago(1,100,"2026-12-10")]);
  const st=estado(model);
  assert.deepEqual(st.debts.rows.map(d=>d.actualPaymentThisMonth),[100,0]);
  assert.notEqual(cubreInteres(st.debts.rows[1],st).ok,true,"same-name debt cannot claim the other payment");
  assert.notEqual(cubreInteres(st.debts.rows[1],st).paid,100);
  assert.deepEqual(interesesDeudas(st).rows.map(row=>row.coverageUnknown),[true,true]);
  console.log("PASS repeated creditor name does not certify another debt's coverage");
}

// Real client mutation and write guard, with same-day estimate anchoring and
// SQLite's loss of creationId. A fresh real statement establishes new proof.
{
  const {stampBalanceAnchor,hoyIso}=await import("../src/debtBalanceAnchor.js");
  const {normalizeImportModel}=await import("./importModel.js");
  const {clientApi}=await import("../src/clientStore.js");
  const store=new Map();
  globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(key,value)=>store.set(key,String(value)),removeItem:key=>store.delete(key)};
  const now=new Date(),day=hoyIso(now);
  const model=hogar([deuda({apr:0})]);
  stampBalanceAnchor(model.debts[0],model,day);
  await clientApi.importModel(model,{replace:true});
  await clientApi.createPayment({debtName:"Tarjeta QA",date:day,amount:100});
  await clientApi.patchDebt(1,{currentBalance:900,applySuggestedBalance:true});
  let st=await clientApi.state();
  assert.equal(st.debts.rows[0].balanceAnchorEvidence.estimated,true);
  assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,900);
  const dir=mkdtempSync(path.join(os.tmpdir(),"saldo-modern-sqlite-"));
  try {
    const db=openDb(path.join(dir,"panel.db"));
    const sqliteModel=hogar([deuda({apr:0,currentBalance:900})],[],{manualPayments:[{id:1,creationId:"10000000000000000000000000000001",debtName:"Tarjeta QA",date:day,amount:100}]});
    stampBalanceAnchor(sqliteModel.debts[0],sqliteModel,day,day);
    replaceModel(db,normalizeImportModel(sqliteModel));
    let loaded=loadModel(db);
    let state={...compute(loaded,day),manualPayments:loaded.manualPayments};
    assert.equal(saldoSugerido(state.debts.rows[0],state).suggested,900,"exact SQLite fallback survives creationId omission");
    db.prepare("UPDATE manual_payment SET amount=? WHERE id=?").run(150,1);
    loaded=loadModel(db);state={...compute(loaded,day),manualPayments:loaded.manualPayments};
    assert.equal(saldoSugerido(state.debts.rows[0],state).suggested,null);
    assert.equal(state.debts.rows[0].balanceAfter,null);
    assert.equal(loaded.manualPayments[0].amount,150);
    db.close();
  } finally {rmSync(dir,{recursive:true,force:true});}
  await clientApi.patchPayment(1,{amount:150});
  await clientApi.createPayment({debtName:"Tarjeta QA",date:day,amount:10});
  st=await clientApi.state();
  assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,null);
  await assert.rejects(async()=>clientApi.patchDebt(1,{currentBalance:890,applySuggestedBalance:true}),/por confirmar/);
  await assert.rejects(async()=>clientApi.patchDebt(1,{currentBalance:840,applySuggestedBalance:true}),/por confirmar/);
  st=await clientApi.state();
  assert.equal(st.debts.rows[0].currentBalance,900);
  assert.deepEqual(st.manualPayments.map(row=>row.amount),[150,10]);
  await clientApi.patchDebt(1,{currentBalance:900,confirmCurrentBalance:true});
  st=await clientApi.state();
  assert.equal(saldoSugerido(st.debts.rows[0],st).suggested,900);
  assert.notEqual(st.debts.rows[0].balanceAnchorEvidence.estimated,true);
  console.log("PASS actual same-day client estimated write, exact SQLite fallback and explicit reconfirmation");
}
