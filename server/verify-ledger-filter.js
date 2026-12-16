/**
 * Unit checks for ledger txn filter / selection helpers.
 */
import {
  clearSelection,
  filterTxns,
  selectAllIds,
  toggleId,
  txnMatchesQuery,
  txnMatchesSection,
} from "../src/ledgerFilter.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

const rows = [
  { id: 1, name: "Nómina", section: "ingreso", amount: 1000, notes: "", method: "Banco" },
  { id: 2, name: "Renta", section: "fijo", amount: 400, notes: "casa", method: "Transfer" },
  { id: 3, name: "Café", section: "variable", amount: 5, notes: "mañana", method: "Efectivo" },
];

check("query matches name", txnMatchesQuery(rows[0], "nómi"), true);
check("query misses", txnMatchesQuery(rows[0], "xyz"), false);
check("empty query all", txnMatchesQuery(rows[0], ""), true);
check("section all", txnMatchesSection(rows[1], "all"), true);
check("section fijo", txnMatchesSection(rows[1], "fijo"), true);
check("section mismatch", txnMatchesSection(rows[1], "variable"), false);

const filtered = filterTxns(rows, { query: "a", sectionId: "variable" });
check("filter café only", filtered.map((row) => row.id), [3]);

const none = filterTxns(rows, { query: "zzz", sectionId: "all" });
check("filter empty", none.length, 0);

let selected = clearSelection();
check("clear empty", selected.size, 0);
selected = toggleId(selected, 2);
check("toggle add", selected.has(2), true);
selected = toggleId(selected, 2);
check("toggle remove", selected.has(2), false);
selected = selectAllIds([1, 3]);
check("select all size", selected.size, 2);
check("select all has 1", selected.has(1), true);

if (failures.length) {
  console.error("\nLedger filter checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll ledger filter checks passed.");
