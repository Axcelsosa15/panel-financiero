/**
 * Client/Pages checks:
 * 1) Golden workbook fixture still computes $845 / Jun-2029 (SQLite/test path).
 * 2) Pages first-run empty household starts with categories + 12 plan months and $0 debt.
 */
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import seed from "./seed-data.json" with { type: "json" };
import { migrateModel, nextDebtSourceRow, seedToModel } from "../src/clientStore.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6);
  if (!ok) failures.push(`${name}: expected ${expected}, got ${actual}`);
  else console.log(`ok  ${name}`);
}

const today = new Date(2026, 11, 16);

const goldenModel = seedToModel(seed);
const golden = compute(goldenModel, today);
check("client seed total paid", golden.debts.totalPaid, 845);
check("client seed debt-free", golden.simulator.freeLabel, "Jun-2029");
check("client seed sim months", golden.simulator.months, 30);
check("client seed debt total", golden.debts.totalBalance, 30129.16);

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

check("sourceRow after max 10", nextDebtSourceRow([{ sourceRow: 10 }]), 11);
check("sourceRow empty debts", nextDebtSourceRow([]), 18);
check("sourceRow after max 20", nextDebtSourceRow([{ sourceRow: 20 }, { sourceRow: 5 }]), 21);

if (failures.length) {
  console.error("\nFAILED client seed");
  for (const failure of failures) console.error("  " + failure);
  process.exit(1);
}
console.log("\nClient checks passed (golden $845 / Jun-2029 · empty Pages first-run)");
