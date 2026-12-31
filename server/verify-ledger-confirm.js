import assert from "node:assert/strict";
import { confirmLedgerName } from "../src/ledgerConfirm.js";

const accounts = [
  { id: 1, name: "Banco", kind: "banco" },
  { id: 2, name: "Visa", kind: "tarjeta" },
];

const txns = [
  { id: 10, section: "variable", name: "Carro", amount: 50, accountId: 2 },
  { id: 11, section: "deuda", name: "Carro", amount: 100, accountId: 1 },
];

const prompts = [];
const confirm = (message) => {
  prompts.push(message);
  return false;
};

assert.equal(
  await confirmLedgerName({
    next: "Carro",
    section: "deuda",
    accountId: 2,
    txns,
    accounts,
    manualPayments: [],
    confirm,
  }),
  false,
  "card purchase vs existing payoff should confirm",
);
assert.ok(prompts[0]?.includes("Carro"), "card purchase confirm names the debt");

prompts.length = 0;
assert.equal(
  await confirmLedgerName({
    next: "Carro",
    section: "deuda",
    accountId: 1,
    txns,
    accounts,
    manualPayments: [],
    confirm,
  }),
  false,
  "debt payoff after card purchase should confirm",
);

prompts.length = 0;
assert.equal(
  await confirmLedgerName({
    next: "Carro",
    section: "deuda",
    accountId: 1,
    txns: [],
    accounts,
    manualPayments: [{ debtName: "Carro", amount: 20 }],
    confirm,
  }),
  false,
  "manual payment double-count should confirm",
);

// AUD-032: a variable row with the debt's name no longer pays it, so there is
// nothing to double-count and no prompt.
assert.equal(
  await confirmLedgerName({
    next: "Carro",
    section: "variable",
    accountId: 1,
    txns,
    accounts,
    manualPayments: [{ debtName: "Carro", amount: 5 }],
    confirm: () => {
      throw new Error("should not prompt");
    },
  }),
  true,
  "variable row with a manual-payment name does not prompt",
);

assert.equal(
  await confirmLedgerName({
    next: "Cafe",
    section: "variable",
    accountId: 1,
    txns,
    accounts,
    manualPayments: [],
    confirm: () => {
      throw new Error("should not prompt");
    },
  }),
  true,
  "unrelated name skips confirm",
);

console.log("ok  ledger confirm card / payoff / manual guards");
console.log("\nLedger confirm checks passed.");
