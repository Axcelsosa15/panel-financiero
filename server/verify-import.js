/**
 * Round-trip JSON import (export shape) for SQLite + shared normalize.
 * Preserves seed golden checks: total paid $845, free label Jun-2029.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compute } from "./finance.js";
import { openDb, loadModel, replaceModel } from "./db.js";
import { normalizeImportModel } from "./importModel.js";

const dbFile = path.join(os.tmpdir(), `panel-import-verify-${process.pid}.db`);
fs.rmSync(dbFile, { force: true });

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6);
  if (!ok) failures.push(`${name}: expected ${expected}, got ${actual}`);
  else console.log(`ok  ${name}`);
}

const today = new Date(2026, 11, 16);
const db = openDb(dbFile);
const exported = loadModel(db);
const before = compute(exported, today);
check("seed total paid", before.debts.totalPaid, 845);
check("seed free", before.simulator.freeLabel, "Jun-2029");

const normalized = normalizeImportModel(exported);
check("normalize household", normalized.household.name, exported.household.name);
check("normalize debts", normalized.debts.length, exported.debts.length);
check("normalize txns", normalized.txns.length, exported.txns.length);

replaceModel(db, {
  ...normalized,
  household: { ...normalized.household, name: "Import test" },
  settings: { ...normalized.settings, extraPayment: 50 },
});
const mid = loadModel(db);
check("replaced name", mid.household.name, "Import test");
check("replaced extra", mid.settings.extraPayment, 50);

const restored = normalizeImportModel(exported);
replaceModel(db, restored);
const afterModel = loadModel(db);
const after = compute(afterModel, today);
check("restore total paid", after.debts.totalPaid, 845);
check("restore free", after.simulator.freeLabel, "Jun-2029");
check("restore debt count", afterModel.debts.length, exported.debts.length);
check("restore txn count", afterModel.txns.length, exported.txns.length);

// Non-1 household.id in JSON must not orphan children (always insert at HOUSEHOLD_ID).
replaceModel(db, {
  ...restored,
  household: { id: 99, name: "Orphan check" },
});
const orphanSafe = loadModel(db);
check("import non-1 household id keeps name", orphanSafe.household.name, "Orphan check");
check("import non-1 household id keeps debts", orphanSafe.debts.length, exported.debts.length);
replaceModel(db, restored);

let threw = false;
try {
  normalizeImportModel({ household: { name: "" }, settings: {} });
} catch {
  threw = true;
}
check("reject empty household", threw, true);

threw = false;
try {
  normalizeImportModel(null);
} catch {
  threw = true;
}
check("reject null", threw, true);

function cleanupTempDb() {
  try {
    db.close();
  } catch {
    // already closed
  }
  fs.rmSync(dbFile, { force: true });
  fs.rmSync(`${dbFile}-wal`, { force: true });
  fs.rmSync(`${dbFile}-shm`, { force: true });
}

if (failures.length) {
  console.error("\nFAILED");
  for (const failure of failures) console.error("  " + failure);
  cleanupTempDb();
  process.exit(1);
}
console.log("\nAll import checks passed");
cleanupTempDb();
