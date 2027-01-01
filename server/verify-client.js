/**
 * Client/Pages checks:
 * 1) Golden workbook fixture still computes $745 / Jul-2029 (SQLite/test path).
 * 2) Pages first-run empty household starts with categories + 12 plan months and $0 debt.
 */
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import seed from "./seed-data.json" with { type: "json" };
import { clientApi, migrateModel, nextDebtSourceRow, seedToModel } from "../src/clientStore.js";
import { makeCheck } from "./verify-check.js";
import { STORAGE_KEY } from "../src/storageSafety.js";

const failures = [];
const check = makeCheck(failures);

const today = new Date(2026, 11, 16);

const goldenModel = seedToModel(seed);
const golden = compute(goldenModel, today);
check("client seed total paid", golden.debts.totalPaid, 745);
check("client seed debt-free", golden.simulator.freeLabel, "Jul-2029");
check("client seed sim months", golden.simulator.months, 31);
check("client seed debt total", golden.debts.totalBalance, 21235.5);

const emptyModel = seedToModel(initialData(today));
const empty = compute(emptyModel, today);
check("empty first-run months", emptyModel.months.length, 12);
check("empty first-run categories", emptyModel.categories.length >= 5, true);
check("empty first-run debts", emptyModel.debts.length, 0);
check("empty first-run total paid", empty.debts.totalPaid, 0);
check("empty first-run debt total", empty.debts.totalBalance, 0);
check("empty first-run free label", empty.simulator.freeLabel, "—");

const partial = migrateModel({
  household: { id: 1, name: "Test" },
  settings: emptyModel.settings,
  debts: [{ id: 1, name: "Carro", sourceRow: 10, sortOrder: 1 }],
});
check("migrate defaults manualPayments", Array.isArray(partial.manualPayments), true);
check("migrate defaults txns", Array.isArray(partial.txns), true);
const partialState = compute(partial, today);
check("migrate compute without crash", partialState.debts.rows.length, 1);

// AUD-050: un respaldo antiguo puede contener números JSON escritos como texto.
const debtNumber = { id: 1, name: "Deuda QA", currentBalance: 1000, originalBalance: 1000, apr: 0.24, minPayment: 50, dueDay: 10, sourceRow: 17, sortOrder: 1 };
const debtText = { ...debtNumber, currentBalance: "1000.00", originalBalance: "1000", apr: "0.24", minPayment: "50", dueDay: "10" };
const debtFixture = debt => migrateModel({ ...seedToModel(initialData(today)), debts: [structuredClone(debt)] });
const canonicalDebtModel = debtFixture(debtNumber);
const historicalDebtModel = debtFixture(debtText);
check("legacy debt decimal string converted", historicalDebtModel.debts[0].currentBalance, 1000);
check("legacy APR string converted", historicalDebtModel.debts[0].apr, 0.24);
check("legacy minimum string converted", historicalDebtModel.debts[0].minPayment, 50);
check("legacy day string converted", historicalDebtModel.debts[0].dueDay, 10);
const canonicalDebtState = compute(canonicalDebtModel, today);
const historicalDebtState = compute(historicalDebtModel, today);
for (const field of ["totalMin", "activeTotalMin", "weightedApr", "weightedAprMissing", "incomplete"]) {
  check(`legacy debt totals ${field}`, historicalDebtState.debts[field], canonicalDebtState.debts[field]);
}
for (const field of ["monthlyInterest", "monthsToPayoff", "incomplete"]) {
  check(`legacy debt row ${field}`, historicalDebtState.debts.rows[0][field], canonicalDebtState.debts.rows[0][field]);
}
check("legacy debt simulation", historicalDebtState.simulator.months, canonicalDebtState.simulator.months);
const ambiguous = { ...debtNumber, currentBalance: "1,000", originalBalance: "1.234", apr: "24%", minPayment: " ", dueDay: "0" };
const kept = debtFixture(ambiguous).debts[0];
for (const field of ["currentBalance", "originalBalance", "apr", "minPayment", "dueDay"]) {
  check(`ambiguous historical ${field} remains unchanged`, kept[field], ambiguous[field]);
}
check("canonical zero preserved as zero", debtFixture({ ...debtText, currentBalance: "0.00", apr: "0", minPayment: "0" }).debts[0].currentBalance, 0);
for (const [field, values] of Object.entries({
  currentBalance: ["-100.00", "100000000.01", "0.001", "", "01", "1e3", " 1000 ", [], { value: 1 }],
  apr: ["1.01", "0.0000000000001", "24%", " 0.24", ""],
  dueDay: ["32", "1.5", "01", null],
})) {
  for (const value of values) {
    check(`unsupported legacy ${field} stays raw ${JSON.stringify(value)}`,
      JSON.stringify(debtFixture({ ...debtNumber, [field]: value }).debts[0][field]), JSON.stringify(value));
  }
}
check("legacy debt cent value exact", debtFixture({ ...debtText, currentBalance: "1000.01" }).debts[0].currentBalance, 1000.01);
check("legacy upper amount exact", debtFixture({ ...debtText, currentBalance: "100000000.00" }).debts[0].currentBalance, 100000000);

check("idempotent legacy normalization", JSON.stringify(migrateModel(structuredClone(historicalDebtModel))), JSON.stringify(historicalDebtModel));
// Lectura real de Pages: la copia original sigue intacta hasta un guardado expreso.
const legacyRaw = JSON.stringify({ ...seedToModel(initialData(today)), debts: [debtText] });
const storage = new Map([[STORAGE_KEY, legacyRaw]]);
const oldStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
try {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  } });
  const read = await clientApi.state();
  check("actual Pages read legacy interest", read.debts.rows[0].monthlyInterest, 20);
  check("actual Pages read preserves original bytes", storage.get(STORAGE_KEY), legacyRaw);
} finally {
  if (oldStorage) Object.defineProperty(globalThis, "localStorage", oldStorage);
  else delete globalThis.localStorage;
}


check("sourceRow after max 10", nextDebtSourceRow([{ sourceRow: 10 }]), 11);
check("sourceRow empty debts", nextDebtSourceRow([]), 18);
check("sourceRow after max 20", nextDebtSourceRow([{ sourceRow: 20 }, { sourceRow: 5 }]), 21);

if (failures.length) {
  console.error("\nFAILED client seed");
  for (const failure of failures) console.error("  " + failure);
  process.exit(1);
}
console.log("\nClient checks passed (golden $745 / Jul-2029 · empty Pages first-run)");
