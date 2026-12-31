import "./relojFijo.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { newTxnPlacement, editedTxnPlacement, positiveTransferAmount, editedTxnAmount } from "./txnWriteRules.js";
import { compute } from "./finance.js";
import { openDb, loadModel } from "./db.js";
import {
  APR_MAX,
  APR_MIN,
  assertApr,
  aprBoundsMessage,
  budgetDuplicateMessage,
  doubleCountRisks,
  findDuplicateBudgetLine,
  nameHasManualPayment,
  nameHasMesTxn,
  sameBudgetWeek,
} from "./validation.js";
import { clientApi, seedToModel } from "../src/clientStore.js";
import golden from "./seed-data.json" with { type: "json" };
import { makeCheck } from "./verify-check.js";
import { leerAprPorcentaje, aprPorcentaje } from "./fieldParsers.js";

const failures = [];
const check = makeCheck(failures);

function expectFail(name, fn, message) {
  try {
    fn();
    failures.push(`${name}: expected failure`);
  } catch (error) {
    check(name, error.message, message);
  }
}

async function expectReject(name, fn, message) {
  try {
    await fn();
    failures.push(`${name}: expected rejection`);
  } catch (error) {
    check(name, error.message, message);
  }
}

// A single contract now powers localStorage and HTTP/SQLite. Preserve the
// deliberate distinction between creation (date wins) and editing (explicit
// week wins), including unfinished Mes rows and atomic transfer amounts.
const fail = message => { throw new Error(message); };
const month = { year: 2024, month: 2 };
const previous = { date: "2024-02-03", week: 1 };
for (const [day, week] of [[1, 1], [7, 1], [8, 2], [14, 2], [15, 3], [21, 3], [22, 4], [29, 4]]) {
  const date = "2024-02-" + String(day).padStart(2, "0");
  for (const transfer of [false, true]) {
    check("shared create week " + day + "/" + transfer,
      newTxnPlacement({ date: date + "T23:30:00-05:00", week: 1, section: "variable" }, month, fail, { transfer }).week, week);
  }
  check("shared edit from date " + day, editedTxnPlacement({ date }, previous, month, fail).week, week);
  check("shared explicit edit " + day, editedTxnPlacement({ date, week: 2 }, previous, month, fail).week, 2);
}
check("shared undated create", newTxnPlacement({ section: "variable", week: "3" }, month, fail).week, 3);
check("shared clear date keeps week", editedTxnPlacement({ date: null }, previous, month, fail).week, 1);
check("shared edit note keeps amount", editedTxnAmount({ notes: "nota" }, 7.25, fail), 7.25);
check("shared incomplete row", editedTxnAmount({ amount: " " }, null, fail), null);
check("shared cent", positiveTransferAmount("0.01", fail), 0.01);
for (const value of [null, "", 0, "0.00"]) {
  expectFail("shared transfer rejects empty/zero", () => positiveTransferAmount(value, fail), "El monto tiene que ser mayor que cero");
  expectFail("shared edit rejects empty/zero", () => editedTxnAmount({ amount: value }, 7.25, fail), "El monto tiene que ser mayor que cero");
}
expectFail("shared invalid new date", () => newTxnPlacement({ section: "variable", date: "2024-02-30", week: 2 }, month, fail), "Fecha no válida");
expectFail("shared invalid week", () => editedTxnPlacement({ week: 5 }, previous, month, fail), "Semana no válida");

check("apr min", APR_MIN, 0);
check("apr max", APR_MAX, 1);
check("assert null apr", assertApr(null, (msg) => { throw new Error(msg); }), null);
check("assert zero apr", assertApr(0, (msg) => { throw new Error(msg); }), 0);
check("assert one apr", assertApr(1, (msg) => { throw new Error(msg); }), 1);
expectFail("reject negative apr", () => assertApr(-0.01, (msg) => { throw new Error(msg); }), aprBoundsMessage());
expectFail("reject over 100% apr", () => assertApr(1.01, (msg) => { throw new Error(msg); }), aprBoundsMessage());
expectFail("reject percent-looking apr", () => assertApr(36, (msg) => { throw new Error(msg); }), aprBoundsMessage());

for(const [raw,expected] of [[null,null],["",null],[" ",null],["0",0],["4,25 %",.0425],[".5",.005],["12.3456%",.123456],["100",1]]){
 const parsed=leerAprPorcentaje(raw);check("APR literal valid "+raw,parsed.error,"");
 check("APR fraction "+raw,Math.abs((parsed.value??0)-(expected??0))<1e-12&&((parsed.value==null)===(expected==null)),true);
}
for(const raw of ["1e1","4%5","-4","101","4.12345","0x10","NaN","Infinity","abc","12 3","4,5.6","4%%",[],{}]){
 check("APR rejects malformed "+JSON.stringify(raw),Boolean(leerAprPorcentaje(raw).error),true);
 let rejected=false;try{aprPorcentaje(raw);}catch{rejected=true;}check("APR throw without clearing "+JSON.stringify(raw),rejected,true);
}
check("same week null", sameBudgetWeek(null, undefined), true);
check("same week 1", sameBudgetWeek(1, "1"), true);
check("diff week", sameBudgetWeek(1, 2), false);
check("month vs week", sameBudgetWeek(null, 1), false);

const lines = [
  { id: 1, group: "fijo", name: "Carro", week: null },
  { id: 2, group: "fijo", name: "Carro", week: 1 },
  { id: 3, group: "variable", name: "Gas", week: null },
];
check("dup month carro", Boolean(findDuplicateBudgetLine(lines, { name: "Carro", group: "fijo", week: null })), true);
check("no dup week2 carro", findDuplicateBudgetLine(lines, { name: "Carro", group: "fijo", week: 2 }), null);
check("exclude self", findDuplicateBudgetLine(lines, { name: "Carro", group: "fijo", week: null, excludeId: 1 }), null);
check("cross group ok", findDuplicateBudgetLine(lines, { name: "Gas", group: "fijo", week: null }), null);

const risks = doubleCountRisks({
  debts: [{ name: "Carro" }, { name: "Plazos 1" }],
  txns: [
    { name: "Carro", amount: 100, section: "deuda" },
    { name: "Plazos 1", amount: 50, section: "deuda" },
    { name: "Carro", amount: 20, section: "transferencia", transferGroupId: 1 },
  ],
  manualPayments: [
    { debtName: "Carro", amount: 50 },
  ],
});
check("double count names", risks.map((row) => row.name).join("|"), "Carro");
check("double count txn total", risks[0].txnTotal, 100);
check("double count manual", risks[0].manualTotal, 50);
check("name has mes", nameHasMesTxn([{ name: "Carro", amount: 1, section: "deuda" }], "Carro"), true);
check("name ignores transfer", nameHasMesTxn([{ name: "Carro", amount: 1, section: "transferencia", transferGroupId: 9 }], "Carro"), false);
check("name has manual", nameHasManualPayment([{ debtName: "Carro", amount: 1 }], "Carro"), true);

const dbFile = path.join(os.tmpdir(), `panel-verify-validation-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });
process.env.DB_PATH = dbFile;
const db = openDb(dbFile);
const model = loadModel(db);
const today = new Date(2026, 11, 16);
const state = compute(model, today);
check("seed no double count", (state.debts.doubleCountRisks || []).length, 0);
check("seed total paid", state.debts.totalPaid, 175);
check("seed free", state.simulator.freeLabel, "Jul-2029");

const looseCarro = { id: 9001, debtName: "Carro", date: "2026-09-01", amount: 25, notes: null, sortOrder: 1 };
// AUD-032: the seed's Carro rows are «fijo», so they no longer pay the debt
// and a loose payment of the same name is not a double count.
const fijoOverlap = compute({ ...model, manualPayments: [...model.manualPayments, looseCarro] }, today);
check("fijo rows plus loose payment: no double count", fijoOverlap.debts.rows.find((row) => row.name === "Carro").doubleCountRisk, false);
check("fijo rows plus loose payment: only the loose payment", fijoOverlap.debts.rows.find((row) => row.name === "Carro").totalPaid, 25);
// The same rows filed as «deuda» do pay it, and then the overlap is flagged.
const overlapModel = {
  ...model,
  txns: model.txns.map((txn) => (txn.name === "Carro" ? { ...txn, section: "deuda" } : txn)),
  manualPayments: [...model.manualPayments, looseCarro],
};
const overlap = compute(overlapModel, today);
check("overlap risk flagged", overlap.debts.rows.find((row) => row.name === "Carro").doubleCountRisk, true);
check("overlap list", overlap.debts.doubleCountRisks.some((row) => row.name === "Carro"), true);
check("overlap preserves paid math", overlap.debts.rows.find((row) => row.name === "Carro").totalPaid, 570 + 25);

globalThis.localStorage = {
  store: new Map(),
  getItem(key) { return this.store.has(key) ? this.store.get(key) : null; },
  setItem(key, value) { this.store.set(key, String(value)); },
  removeItem(key) { this.store.delete(key); },
};
globalThis.localStorage.removeItem("panel-financiero-model-v1");
// Pages first-run is empty; load golden fixture for client validation checks.
await clientApi.importModel(seedToModel(golden), { replace: true });

const carro = model.debts.find((debt) => debt.name === "Carro");
await expectReject(
  "client rejects high apr",
  () => clientApi.patchDebt(carro.id, { apr: 1.5 }),
  aprBoundsMessage(),
);

const clientState = await clientApi.state();
const fijo = clientState.budget.fijo.lines[0];
await expectReject(
  "client rejects budget dup",
  () => clientApi.createBudget({ group: fijo.group, name: fijo.name, week: fijo.week }),
  budgetDuplicateMessage(),
);
await clientApi.createBudget({ group: fijo.group, name: fijo.name, week: fijo.week, allowDuplicate: true });
const afterDup = await clientApi.state();
const dups = afterDup.budget.fijo.lines.filter(
  (line) => line.name === fijo.name && (line.week ?? null) === (fijo.week ?? null),
);
check("client allowDuplicate", dups.length >= 2, true);

const carroId = afterDup.debts.rows.find((row) => row.name === "Carro").id;
await clientApi.patchDebt(carroId, { apr: 0.189 });
const restored = await clientApi.state();
check("client apr ok", restored.debts.rows.find((row) => row.name === "Carro").apr, 0.189);
check("client total paid", restored.debts.totalPaid, 175);
check("client free", restored.simulator.freeLabel, "Jul-2029");

await clientApi.patchDebt(carroId, { overdueOverride: 88 });
const withOverride = await clientApi.state();
const carroOver = withOverride.debts.rows.find((row) => row.name === "Carro");
check("client overdue override", carroOver.overdueAmount, 88);
check("client overdue override flag", carroOver.overdue, true);
await clientApi.patchDebt(carroId, { overdueOverride: null });
const cleared = await clientApi.state();
check("client clear overdue override", cleared.debts.rows.find((row) => row.name === "Carro").overdueOverride, null);
check("client override clear keeps paid", cleared.debts.totalPaid, 175);

try { db.close?.(); } catch { /* ignore */ }
fs.rmSync(dbFile, { force: true });
fs.rmSync(`${dbFile}-wal`, { force: true });
fs.rmSync(`${dbFile}-shm`, { force: true });

if (failures.length) {
  console.error("\nValidation checks failed:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("\nAll validation checks passed");
