import assert from "node:assert/strict";
import { accountActivity, accountTotals, parseAmount, transferIssue, transfersTotal } from "../src/cuentasStats.js";

const state = { ledger: [{ month: { id: 1 }, transactions: [
  { accountId: 1, section: "variable", date: "2026-12-02" },
  { accountId: 1, section: "ingreso", date: "2026-12-10" },
  { accountId: 1, section: "transferencia", transferGroupId: 7, date: "2026-12-05" },
  { accountId: 2, section: "transferencia", transferGroupId: 7, date: "2026-12-05" },
  { accountId: null, section: "variable" },
] }] };
const activity = accountActivity(state);
assert.deepEqual(activity(1), { txns: 2, transfers: 1, lastDate: "2026-12-10" });
assert.deepEqual(activity(2), { txns: 0, transfers: 1, lastDate: "2026-12-05" });
assert.deepEqual(activity(9), { txns: 0, transfers: 0, lastDate: null });

const totals = accountTotals([
  { kind: "banco", balance: 500, openingBalance: 300 },
  { kind: "efectivo", balance: 40, openingBalance: null },
  { kind: "tarjeta", balance: 220, openingBalance: 100 },
]);
assert.deepEqual(totals, { liquid: 540, liquidOpening: 300, cards: 220, cardCount: 1 });

assert.equal(parseAmount("$1,250.50"), 1250.5);
assert.equal(parseAmount("12,5"), 12.5);
assert.equal(parseAmount(""), null);
assert.ok(Number.isNaN(parseAmount("abc")));

assert.match(transferIssue({ accountCount: 1 }), /al menos 2/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "" }), /Elige/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "1", amount: "5" }), /distintas/);
assert.match(transferIssue({ accountCount: 2, fromId: "1", toId: "2", amount: "0" }), /mayor que cero/);
assert.equal(transferIssue({ accountCount: 2, fromId: "1", toId: "2", amount: "25" }), "");
assert.equal(transfersTotal([{ amount: 10 }, { amount: "5.5" }, { amount: null }]), 15.5);
console.log("PASS cuentas");
