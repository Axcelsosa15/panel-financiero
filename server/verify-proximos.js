/**
 * Próximos pagos: upcoming rows expose source ids; create/edit/delete
 * via clientStore (gasto fijo) and debt patches affect the calendar.
 */
import { clientApi } from "../src/clientStore.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected)
    || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6)
    || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

globalThis.localStorage = {
  store: Object.create(null),
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(this.store, key) ? this.store[key] : null;
  },
  setItem(key, value) {
    this.store[key] = String(value);
  },
  removeItem(key) {
    delete this.store[key];
  },
};

await clientApi.resetToSeed();
const today = new Date();
await clientApi.createBudget({ group: "fijo", name: "Ejemplo", dueDay: today.getDate(), monthlyAmount: 100 });
await clientApi.createDebt({ name: "Prueba" });
await clientApi.patchDebt(1, { currentBalance: 500, minPayment: 50, dueDay: today.getDate(), apr: 0.1 });

const baseline = await clientApi.state();
check("seed upcoming rows", baseline.upcoming.rows.length > 0, true);
const first = baseline.upcoming.rows[0];
check("upcoming has id", typeof first.id, "number");
check("upcoming has source", ["deuda", "fijo"].includes(first.source), true);
check("upcoming has dueDay", first.dueDay == null || (first.dueDay >= 1 && first.dueDay <= 31), true);

const beforeCount = baseline.upcoming.rows.length;
const marker = `Pago prueba ${Date.now()}`;

await clientApi.createBudget({
  group: "fijo",
  name: marker,
  dueDay: today.getDate(),
  monthlyAmount: 42.5,
});
const afterCreate = await clientApi.state();
const created = afterCreate.upcoming.rows.find((row) => row.name === marker);
check("create aparece en próximos", Boolean(created), true);
check("create source fijo", created?.source, "fijo");
check("create amount", created?.amount, 42.5);
check("create dueDay", created?.dueDay, today.getDate());
check("create bumped count", afterCreate.upcoming.rows.length >= beforeCount + 1, true);

await clientApi.patchBudget(created.id, { monthlyAmount: 99, dueDay: today.getDate() });
const afterPatch = await clientApi.state();
const patched = afterPatch.upcoming.rows.find((row) => row.id === created.id && row.source === "fijo");
check("patch amount", patched?.amount, 99);

const debtRow = afterPatch.upcoming.rows.find((row) => row.source === "deuda");
check("deuda presente", Boolean(debtRow), true);
if (debtRow) {
  const prevAmount = debtRow.amount;
  await clientApi.patchDebt(debtRow.id, { minPayment: 123.45 });
  const afterDebt = await clientApi.state();
  const updatedDebt = afterDebt.upcoming.rows.find((row) => row.id === debtRow.id && row.source === "deuda");
  check("patch deuda amount", updatedDebt?.amount, 123.45);
  await clientApi.patchDebt(debtRow.id, { minPayment: prevAmount });
}

await clientApi.deleteBudget(created.id);
const afterDelete = await clientApi.state();
check(
  "delete quita de próximos",
  afterDelete.upcoming.rows.some((row) => row.name === marker),
  false,
);

if (failures.length) {
  console.error("\nFAILED proximos entry");
  for (const failure of failures) console.error("  " + failure);
  process.exit(1);
}
console.log("\nPróximos pagos entry checks passed");
