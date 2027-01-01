/**
 * PF-AUDIT-106: un pago desde «Pagar» no puede bajar el atraso dos veces.
 *
 * La hoja baja los meses atrasados por cada mínimo completo y el motor resta
 * lo pagado en el ciclo. Antes, con 4 meses × $150 y un pago de $300, los
 * meses bajaban a 2 y además se restaban los $300: el atraso quedaba en $0
 * cuando lo real es $300. Ahora la deuda guarda qué pago bajó los meses
 * (`overdueApplied`) y el motor solo descuenta lo que no bajó meses.
 *
 * Cubre las identidades nuevas de ambos almacenes y las filas históricas sin creationId.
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
let writes = 0;
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => { writes++; store.set(key, String(value)); },
  removeItem: (key) => { writes++; store.delete(key); },
};
const { clientApi, seedToModel } = await import("../src/clientStore.js");
const { compute } = await import("./finance.js");
const { initialData } = await import("./initial.js");
const { openDb, loadModel, replaceModel } = await import("./db.js");
const { mesDeFecha, mesesTrasPago, montoSugerido } = await import("../src/debtPayment.js");
const { submitDebtPayment, newPaymentRow } = await import("../src/debtPaymentSubmission.js");
const { normalizeOverdueApplied, appliedCentsIn, overdueKey } = await import("../src/overdueApplied.js");
const { mergeModels } = await import("../src/sync/merge.js");
const { guardarChoques, leerChoques } = await import("../src/sync/choques.js");
const { planPaycheck } = await import("../src/paycheck.js");
const { paycheckCashConfidence } = await import("../src/paycheckConfidence.js");
const { overdueDisplay } = await import("../src/debtPaymentDisplay.js");
const { occurrenceIdentity } = await import("./recurring.js");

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

// AUD106 residual: evidence diagnosis only; existing arrears math is not rewritten.
await check("diagnóstico moderno tras borrar, disminuir, renombrar o mover a futuro", async () => {
  for (const [reason, edit] of [
    ["missing", (id) => clientApi.deleteTxn(id)],
    ["amount-short", (id) => clientApi.patchTxn(id, { amount: 149.99 })],
    ["unconfirmed-payment", (id) => clientApi.patchTxn(id, { name: "Otra deuda" })],
    ["unconfirmed-payment", (id) => clientApi.patchTxn(id, { date: "2026-12-31" })],
  ]) {
    const outcome = await pagarDesdeHoja(clientApi, await freshDebt(), 300);
    const before = findDebt(outcome.state);
    assert.equal(before.overdueProvisional, false);
    assert.deepEqual(before.overdueEvidenceIssues, []);
    const row = clientApi.exportModel().txns.find(t => t.name === NAME);
    assert.ok(row);
    const affectedState = await edit(row.id);
    const after = findDebt(affectedState);
    const confidence=paycheckCashConfidence(affectedState);
    assert.ok(confidence.projectionReasons.some(text=>text.includes("Atrasos con pagos")));
    assert.ok(overdueDisplay(affectedState.debts).unknown>0);
    const withoutFlag=structuredClone(affectedState);
    findDebt(withoutFlag).overdueProvisional=false;
    assert.deepEqual(chequeArrears(affectedState),chequeArrears(withoutFlag),"diagnóstico no inventa un monto reservado");
    const cheque=planPaycheck(affectedState,{payday:"2027-01-01",cash:"0",net:"800",essentials:"0",weekly:"0",floor:"0",extra:"0",hours:"0",hourlyNet:"0"});
    assert.ok(cheque.warnings.some(text=>text.includes("atraso por confirmar")));
    assert.deepEqual(after.overdueApplied, before.overdueApplied);
    assert.equal(after.overdueMonths, 2);
    assert.equal(after.overdueProvisional, true);
    assert.ok(after.overdueEvidenceIssues.some(issue => issue.reason === reason && issue.key === before.overdueApplied[0].key));
  }
});

await check("diagnóstico legacy: fecha exacta, ambigüedad y sustitución por identidad moderna", () => {
  const model = seedToModel(initialData(new Date(2026,11,1)));
  const month = model.months.find(m => m.year === 2026 && m.month === 12);
  const row = {id:1, monthId:month.id, date:DATE, week:5, section:"deuda", name:NAME, amount:300, sortOrder:1};
  const debt = {id:1,name:NAME, minPayment:MIN,currentBalance:4800,dueDay:20,overdueMonths:2, overdueApplied:[{key:overdueKey(row),amount:300}],sortOrder:1};
  const result = (txns) => findDebt(compute({...model,txns,debts:[debt]},new Date(2026,11,30)));
  assert.equal(result([row]).overdueProvisional,false);
  for (const [txns,reason] of [
    [[{...row,date:"2026-12-29"}],"missing"],
    [[row,{...row}],"ambiguous-identity"],
    [[{...row,creationId:"a".repeat(32)}],"legacy-identity-unconfirmed"],
  ]) {
    const after=result(txns);
    assert.equal(after.overdueProvisional,true);
    assert.equal(after.overdueEvidenceIssues[0].reason,reason);
  }
});

await check("diagnostica un choque de meses hasta que se decide; conservar el valor no edita marcas", async () => {
  const outcome=await pagarDesdeHoja(clientApi,await freshDebt(),300);
  const model=clientApi.exportModel();
  const debt=findDebt(outcome.state);
  const conflict={lista:"debts",fila:debt.id,nombre:NAME,ruta:["overdueMonths"],queda:2,descartado:1};
  const marked=guardarChoques(model,[conflict]);
  // Same snapshot goes through the actual conflict resolution path.
  await clientApi.applySyncedModel(marked);
  const pending=findDebt(await clientApi.state());
  assert.equal(pending.overdueProvisional,true);
  assert.equal(pending.overdueEvidenceIssues[0].reason,"unresolved-months-conflict");
  const id=leerChoques(marked.settings)[0].id;
  const kept=findDebt(await clientApi.resolveSyncConflict(id,{usar:false}));
  assert.deepEqual(kept.overdueApplied,debt.overdueApplied);
  assert.equal(kept.overdueProvisional,false);
});

await check("AUD106: elegir meses descartados no puede borrar marcas ni el choque", async () => {
  const original = await freshDebt();
  const common = clientApi.exportModel();
  const localOutcome = await pagarDesdeHoja(clientApi, original, 300);
  const local = clientApi.exportModel();
  const remoteDebt = { ...common.debts[0], overdueMonths: 1, overdueApplied: [{ key: "c:" + "e".repeat(32), amount: 450 }] };
  const remote = { ...common, debts: [remoteDebt] };
  const conflicts = [];
  const merged = guardarChoques(mergeModels(common, local, remote, conflicts), conflicts);
  await clientApi.applySyncedModel(merged);
  const before = clientApi.exportModel(), exactStorage = [...store];
  const notice = leerChoques(before.settings).find(c => c.lista === "debts" && c.ruta[0] === "overdueMonths");
  assert.ok(notice);
  assert.equal(notice.queda, 2);
  assert.equal(notice.descartado, 1);
  assert.deepEqual(before.debts[0].overdueApplied, findDebt(localOutcome.state).overdueApplied);
  const count = writes;
  await assert.rejects(clientApi.resolveSyncConflict(notice.id, { usar: true }), /Revisa los meses en Pasivos; se conservaron ambas versiones/);
  assert.equal(writes, count, "rechazo no escribe modelo, respaldo, meta ni deshacer");
  assert.deepEqual([...store], exactStorage);
  assert.deepEqual(clientApi.exportModel(), before);
  assert.deepEqual(leerChoques(clientApi.exportModel().settings).find(c => c.id === notice.id), notice);
  assert.equal(findDebt(await clientApi.state()).overdueProvisional, true);
  // The user's explicit edit still behaves as before and can be followed by
  // accepting the current value to dismiss the old notice.
  const explicit = findDebt(await clientApi.patchDebt(notice.fila, { overdueMonths: 1 }));
  assert.equal(explicit.overdueMonths, 1);
  assert.equal(explicit.overdueApplied ?? null, null);
  assert.ok(leerChoques(clientApi.exportModel().settings).some(c => c.id === notice.id));
  const dismissed = findDebt(await clientApi.resolveSyncConflict(notice.id, { usar: false }));
  assert.equal(dismissed.overdueMonths, 1);
  assert.equal(dismissed.overdueProvisional, false);
});

await check("AUD106: sin marca el choque de meses se resuelve, y con marca otro campo también", async () => {
  await freshDebt();
  let model = clientApi.exportModel(), debt = model.debts[0];
  let notice = guardarChoques(model, [{lista:"debts",fila:debt.id,nombre:NAME,ruta:["overdueMonths"],queda:4,descartado:1}]);
  await clientApi.applySyncedModel(notice);
  let resolved = findDebt(await clientApi.resolveSyncConflict(leerChoques(notice.settings)[0].id, {usar:true}));
  assert.equal(resolved.overdueMonths,1);
  assert.equal(leerChoques(clientApi.exportModel().settings).length,0);

  const outcome = await pagarDesdeHoja(clientApi, await freshDebt(),300);
  model = clientApi.exportModel(); debt = model.debts[0];
  notice = guardarChoques(model,[{lista:"debts",fila:debt.id,nombre:NAME,ruta:["minPayment"],queda:MIN,descartado:125}]);
  await clientApi.applySyncedModel(notice);
  resolved = findDebt(await clientApi.resolveSyncConflict(leerChoques(notice.settings)[0].id,{usar:true}));
  assert.equal(resolved.minPayment,125);
  assert.deepEqual(resolved.overdueApplied,findDebt(outcome.state).overdueApplied);
  assert.equal(leerChoques(clientApi.exportModel().settings).length,0);
});

await check("una anulación manual de importe tiene prioridad, sin esconder evidencia", async () => {
  const paid=await pagarDesdeHoja(clientApi,await freshDebt(),300);
  const row=clientApi.exportModel().txns.find(t=>t.name===NAME);
  await clientApi.deleteTxn(row.id);
  const changed=findDebt(await clientApi.patchDebt(findDebt(paid.state).id,{overdueOverride:123.45}));
  assert.equal(changed.overdueAmount,123.45);
  assert.equal(changed.overdueProvisional,false);
  assert.equal(changed.overdueEvidenceIssues[0].reason,"missing");
  assert.equal(changed.overdueApplied.length,1);
});

await check("historia moderna: un pago anterior intacto no es huérfano", async () => {
  await pagarDesdeHoja(clientApi,await freshDebt(),300);
  const model=clientApi.exportModel();
  const january=findDebt(compute(model,new Date(2027,0,30)));
  assert.equal(january.overdueProvisional,false);
  assert.deepEqual(january.overdueEvidenceIssues,[]);
  // The original total/date is not stored; do not infer an upward edit or
  // an earlier past date from the remaining applied portion.
  const row=model.txns.find(t=>t.name===NAME);
  const modernEdited=compute({...model,txns:model.txns.map(t=>t.id===row.id?{...t,date:"2026-12-29",amount:301}:t)},new Date(2026,11,30));
  assert.deepEqual(findDebt(modernEdited).overdueEvidenceIssues,[]);
});

await check("una edición manual explícita elimina las marcas; no inventar historial", async () => {
  await pagarDesdeHoja(clientApi,await freshDebt(),300);
  const row=clientApi.exportModel().txns.find(t=>t.name===NAME);
  const damaged=findDebt(await clientApi.deleteTxn(row.id));
  assert.equal(damaged.overdueProvisional,true);
  const reset=findDebt(await clientApi.patchDebt(damaged.id,{overdueMonths:2}));
  assert.equal(reset.overdueApplied??null,null);
  assert.equal(reset.overdueProvisional,false);
  assert.deepEqual(reset.overdueEvidenceIssues,[]);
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

// --- SQLite: creación moderna, historial legado sin inferir identidad ------------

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
  const monthId = seed.months.find(m => m.year === 2026 && m.month === 12).id;
  const legacyId = Math.max(0, ...seed.txns.map(t => t.id)) + 1;
  const legacy = { id: legacyId, monthId, week: 1, section: "variable", name: "Legado QA",
    date: "2026-12-01", amount: 1.23, notes: null, paid: null, method: null, sortOrder: 1,
    accountId: null, transferGroupId: null, transferLeg: null, time: null, mood: null };
  seed.txns.push(legacy);
  seed.recurring = [{ id: 1, kind: "recurring", cadence: "monthly", name: "Regla legado QA",
    category: "Regla legado QA", amount: 3.21, section: "variable", startDate: "2026-12-12",
    dayOfMonth: 12, active: true, sortOrder: 1 }];
  const db = openDb(file); replaceModel(db, seed); db.close();
  // Inyección determinista de RNG sólo en este proceso temporal de prueba.
  const collisionToken = path.join(dir, "rng-collision.txt");
  const preload = path.join(dir, "rng-fixture.mjs");
  fs.writeFileSync(preload, `import fs from "node:fs";
const original=globalThis.crypto.getRandomValues.bind(globalThis.crypto);
globalThis.crypto.getRandomValues=function(array){
  if(array instanceof Uint8Array && array.length===16 && fs.existsSync(${JSON.stringify(collisionToken)})){
    array.set(Buffer.from(fs.readFileSync(${JSON.stringify(collisionToken)}, "utf8"), "hex"));
    return array;
  }
  return original(array);
};`);
  server = spawn(process.execPath, ["--import", preload, new URL("./index.js", import.meta.url).pathname], { env: { ...process.env, DB_PATH: file, PANEL_BACKUPS_DIR: path.join(dir, "backups"), PANEL_HOST: "127.0.0.1", PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"] });
  server.stdout.on("data", (v) => (log += v)); server.stderr.on("data", (v) => (log += v));
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    try { up = (await fetch(base + "/api/health")).ok; } catch { /* arrancando */ }
    if (!up) await new Promise((r) => setTimeout(r, 100));
  }
  if (!up) throw new Error("No arrancó el servidor: " + log);

  await check("SQLite guarda la marca con identidad de creación, y el motor no resta dos veces", async () => {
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
    assert.match(after.overdueApplied[0].key, /^c:[a-f0-9]{32}$/);
    // El cálculo con la fecha fija de la prueba, sobre lo que quedó guardado.
    const reopened = openDb(file);
    const model = loadModel(reopened); reopened.close();
    const payment = model.txns.find(t => t.name === NAME && t.date === DATE && t.amount === 300);
    assert.equal(after.overdueApplied[0].key, "c:" + payment.creationId);
    const old = model.txns.find(t => t.id === legacyId);
    assert.equal(old.creationId, undefined);
    assert.equal(overdueKey(old), "i:" + legacyId + "|2026-12-01");
    const computed = compute(model, new Date(2026, 11, 30, 12)).debts.rows.find((row) => row.name === NAME);
    assert.equal(computed.overdueAmount, 300);
  });

  await check("SQLite: editar los meses a mano borra la marca", async () => {
    const state = await sqliteApi.patchDebt(1, { overdueMonths: 3 });
    assert.equal(findDebt(state).overdueApplied ?? null, null);
  });
  const snapshot = () => call("/api/export.json");
  const newRow = async (name) => (await snapshot()).txns.find(t => t.name === name);
  const checkIdentity = row => { assert.ok(row); assert.match(row.creationId, /^[a-f0-9]{32}$/); };

  await check("SQLite: altas/edición, deshacer y reutilización de id numérico sin identidad repetida", async () => {
    const body = { monthId, date: DATE, section: "variable", name: "Alta identidad QA", amount: 12.34 };
    await call("/api/txns", body);
    const a = await newRow(body.name);
    await call("/api/txns/" + a.id, { amount: 23.45 }, "PATCH");
    const edited = await newRow(body.name);
    assert.equal(edited.amount, 23.45);
    assert.equal(edited.creationId, a.creationId);
    await call("/api/txns/" + a.id, null, "DELETE");
    await call("/api/undo", {});
    assert.equal((await newRow(body.name)).creationId, a.creationId);
    await call("/api/txns/" + a.id, null, "DELETE");
    await call("/api/txns", body);
    const b = await newRow(body.name);
    assert.equal(b.id, a.id, "SQLite reutiliza el último id eliminado");
    assert.equal(b.amount, 12.34);
    checkIdentity(a); checkIdentity(b);
    assert.notEqual(b.creationId, a.creationId, "no asociar un alta nueva a un pago anterior");
  });

  await check("SQLite: transferencia y pago previsto tienen identidades y céntimos independientes", async () => {
    await call("/api/accounts", { name: "Origen identidad QA", kind: "banco", openingBalance: 100 });
    await call("/api/accounts", { name: "Destino identidad QA", kind: "banco", openingBalance: 0 });
    const { accounts } = await snapshot();
    const from = accounts.find(a => a.name === "Origen identidad QA");
    const to = accounts.find(a => a.name === "Destino identidad QA");
    await call("/api/transfers", { monthId, date: DATE, fromAccountId: from.id, toAccountId: to.id, amount: 7.25, notes: "Par identidad QA" });
    const pair = (await snapshot()).txns.filter(t => t.notes === "Par identidad QA");
    assert.equal(pair.length, 2);
    assert.deepEqual(pair.map(t => t.amount), [7.25, 7.25]);
    assert.deepEqual(pair.map(t => t.transferLeg).sort(), ["in", "out"]);
    assert.equal(pair[0].transferGroupId, pair[1].transferGroupId);
    await call("/api/plans", { name: "Previsto identidad QA", section: "variable", amount: 12.34, dueDate: DATE, accountId: from.id });
    const plan = (await snapshot()).plans.find(p => p.name === "Previsto identidad QA");
    await call("/api/plans/" + plan.id + "/pay", { amount: 12.34, date: DATE, accountId: from.id });
    const paidModel = await snapshot();
    const paidPlan = paidModel.plans.find(p => p.id === plan.id);
    const paid = paidModel.txns.find(t => t.id === paidPlan.paidTxnId);
    assert.equal(paid.amount, 12.34);
    [...pair, paid].forEach(checkIdentity);
    assert.equal(new Set([...pair, paid].map(t => t.creationId)).size, 3);
  });

  await check("SQLite: una colisión de identidad no escribe ni deja una transferencia partida", async () => {
    const before = await snapshot();
    const existing = before.txns.find(t => t.creationId);
    assert.ok(existing);
    const body = { monthId, date: DATE, section: "variable", name: "Colisión QA", amount: 1.01 };
    fs.writeFileSync(collisionToken, existing.creationId);
    try {
      await assert.rejects(() => call("/api/txns", body), /identidad única/);
      assert.deepEqual(await snapshot(), before);
      const ids = new Set(before.txns.map(t => t.creationId));
      const fresh = ["f", "e", "d"].map(c => c.repeat(32)).find(id => !ids.has(id));
      assert.ok(fresh);
      fs.writeFileSync(collisionToken, fresh);
      const from = before.accounts.find(a => a.name === "Origen identidad QA");
      const to = before.accounts.find(a => a.name === "Destino identidad QA");
      // En la primera pata no existe; en la segunda sí. Debe revertir ambas.
      await assert.rejects(() => call("/api/transfers", {
        monthId, date: DATE, fromAccountId: from.id, toAccountId: to.id, amount: 1.01,
      }), /identidad única/);
      assert.deepEqual(await snapshot(), before);
    } finally { fs.rmSync(collisionToken, { force: true }); }
  });

  await check("SQLite: confirmación recurrente legada asigna identidad y conserva la moderna determinista", async () => {
    await call("/api/recurring", { name: "Regla moderna QA", category: "Regla moderna QA",
      kind: "recurring", cadence: "monthly", section: "variable", amount: 4.56, startDate: "2026-12-13" });
    await call("/api/recurring/propose", { monthId });
    const proposed = await snapshot();
    const rules = proposed.recurring.filter(r => r.name === "Regla legado QA" || r.name === "Regla moderna QA");
    assert.equal(rules.length, 2);
    for (const rule of rules) {
      const draft = proposed.recurringDrafts.find(d => d.recurringId === rule.id && d.status === "pending");
      assert.ok(draft);
      await call("/api/recurring/drafts/" + draft.id + "/confirm", {});
    }
    const confirmed = await snapshot();
    for (const rule of rules) {
      const saved = confirmed.recurring.find(r => r.id === rule.id);
      const draft = confirmed.recurringDrafts.find(d => d.recurringId === rule.id && d.status === "confirmed");
      const payment = confirmed.txns.find(t => t.id === draft.txnId);
      assert.equal(payment.amount, rule.amount);
      assert.equal(saved.creationId, rule.creationId, "no backfill de regla");
      checkIdentity(payment);
      if (rule.creationId) assert.equal(payment.creationId, occurrenceIdentity(rule, draft.date, "txn"));
    }
  });

  await check("SQLite: captura repetida y exportación/importación conservan todas las identidades exactas", async () => {
    await call("/api/txns", { monthId, date: DATE, section: "variable", amount: 6.78, name: "Captura repetida QA", repeatMode: "monthly" });
    const before = await snapshot(), record = before.txns.find(t => t.name === "Captura repetida QA");
    const rule = before.recurring.find(r => r.name === record.name);
    assert.equal(before.recurringDrafts.find(d => d.recurringId === rule.id).txnId, record.id);
    const tuples = model => model.txns.map(t => [t.id, t.creationId, t.amount]).sort((a,b) => a[0] - b[0]);
    await call("/api/import", { replace: true, model: before });
    const restored = await snapshot();
    assert.deepEqual(tuples(restored), tuples(before));
    assert.deepEqual(restored.recurringDrafts, before.recurringDrafts);
    assert.equal(restored.txns.find(t => t.id === legacyId).creationId, undefined);
    checkIdentity(record);
    const ids = restored.txns.flatMap(t => t.creationId ? [t.creationId] : []);
    assert.equal(new Set(ids).size, ids.length, "no colisiones entre todas las altas");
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
