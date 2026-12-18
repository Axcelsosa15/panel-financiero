/**
 * Unit checks for client CSV helpers.
 */
import {
  balanceAccountsToRows,
  escapeCsvCell,
  monthTxnsToRows,
  rowsToCsv,
} from "../src/csv.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

check("plain", escapeCsvCell("hola"), "hola");
check("comma", escapeCsvCell("a,b"), '"a,b"');
check("quote", escapeCsvCell('di"ce'), '"di""ce"');
check("null", escapeCsvCell(null), "");
check("formula =", escapeCsvCell("=HYPERLINK(\"http://x\")"), '"\'=HYPERLINK(""http://x"")"');
check("formula +", escapeCsvCell("+cmd"), "'+cmd");
check("formula -", escapeCsvCell("-2+3"), "'-2+3");
check("formula @", escapeCsvCell("@SUM(A1)"), "'@SUM(A1)");
check("formula tab", escapeCsvCell("\t=1"), '"\'\t=1"');
check("formula cr", escapeCsvCell("\r=1"), '"\'\r=1"');
check("negative number stays", escapeCsvCell(-12.5), "-12.5");
check("negative text number stays", escapeCsvCell("-12.50"), "-12.50");
check("plus text number stays", escapeCsvCell("+3"), "+3");
check("formula in txn name", monthTxnsToRows({ transactions: [{ week: 1, section: "variable", name: "=1+1", amount: -5 }] }).map((r) => r.map(escapeCsvCell))[0].slice(3, 5), ["'=1+1", "-5"]);

const csv = rowsToCsv(["A", "B"], [["1", "x,y"], ["2", null]]);
check("csv header", csv.split("\n")[0], "A,B");
check("csv escaped", csv.split("\n")[1], '1,"x,y"');
check("csv empty cell", csv.split("\n")[2], "2,");

const txns = monthTxnsToRows({
  transactions: [
    { week: 1, section: "variable", date: "2026-01-02", name: "Café", amount: 5, notes: "ok", method: "Efectivo" },
    { week: 1, section: "transferencia", transferGroupId: "g1", name: "move", amount: 10 },
  ],
});
check("skips transfers", txns.length, 1);
check("txn name", txns[0][3], "Café");

const accounts = balanceAccountsToRows([{ name: "Banco", kind: "banco", balance: 100 }]);
check("account row", accounts[0], ["Banco", "banco", 100]);

if (failures.length) {
  console.error("\nCSV checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll CSV checks passed.");
