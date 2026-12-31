/**
 * Transfer vs card-purchase vs debt-payoff accounting rules.
 */
import { compute } from "./finance.js";
import "./verify-movimientos.js";
import {
  cardPurchasePayoffRisks,
  countsTowardDebtPaid,
  isCardPurchase,
  isDebtPayoff,
  isTransfer,
  ledgerMark,
  accountsById,
  transferPayoffRisks,
} from "./ledgerRules.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

const accounts = [
  { id: 1, name: "Banco", kind: "banco", openingBalance: 1000, sortOrder: 1 },
  { id: 2, name: "Efectivo", kind: "efectivo", openingBalance: 100, sortOrder: 2 },
  { id: 3, name: "Visa", kind: "tarjeta", openingBalance: 200, sortOrder: 3 },
];
const byId = accountsById(accounts);

const purchase = {
  id: 1,
  monthId: 1,
  week: 1,
  section: "variable",
  name: "Visa",
  date: "2026-12-10",
  amount: 40,
  accountId: 3,
  transferGroupId: null,
  transferLeg: null,
};
const payoff = {
  id: 2,
  monthId: 1,
  week: 2,
  section: "deuda",
  name: "Visa",
  date: "2026-12-20",
  amount: 50,
  accountId: 1,
  transferGroupId: null,
  transferLeg: null,
};
const transferOut = {
  id: 3,
  monthId: 1,
  week: 3,
  section: "transferencia",
  name: "→ Visa",
  date: "2026-12-22",
  amount: 25,
  accountId: 1,
  transferGroupId: 9,
  transferLeg: "out",
};
const transferIn = {
  id: 4,
  monthId: 1,
  week: 3,
  section: "transferencia",
  name: "← Banco",
  date: "2026-12-22",
  amount: 25,
  accountId: 3,
  transferGroupId: 9,
  transferLeg: "in",
};

check("transfer detect", isTransfer(transferOut), true);
check("card purchase detect", isCardPurchase(purchase, byId), true);
check("debt payoff detect", isDebtPayoff(payoff), true);
check("purchase not debt paid", countsTowardDebtPaid(purchase, byId), false);
check("payoff counts debt paid", countsTowardDebtPaid(payoff, byId), true);
check("mark purchase", ledgerMark(purchase, byId), "compra_tarjeta");
check("mark payoff", ledgerMark(payoff, byId), "pago_deuda");
check("mark transfer", ledgerMark(transferOut, byId), "transferencia");

const risk = cardPurchasePayoffRisks({
  debts: [{ name: "Visa" }],
  accounts,
  txns: [purchase, payoff],
  manualPayments: [],
});
check("card+payoff risk", risk.length, 1);
check("card+payoff name", risk[0].name, "Visa");

const transferRisk = transferPayoffRisks({
  debts: [{ name: "Visa" }],
  accounts,
  txns: [payoff, transferOut, transferIn],
});
check("transfer+payoff risk", transferRisk.length, 1);

const model = {
  settings: { monthChoice: "AUTO", extraPayment: 0, strategy: "Avalancha", windowDays: 30 },
  categories: [],
  debts: [{
    id: 1,
    name: "Visa",
    debtType: "Tarjeta",
    originalBalance: 500,
    currentBalance: 200,
    apr: 0.2,
    minPayment: 25,
    dueDay: 15,
    status: null,
    notes: null,
    inCollection: null,
    collector: null,
    collectionDate: null,
    settlementOffer: null,
    settlementDeadline: null,
    decision: null,
    overdueOverride: null,
    sourceRow: 1,
    sortOrder: 1,
  }],
  budgetLines: [],
  months: [{ id: 1, label: "Dic-2026", year: 2026, month: 12, kind: "plan", sortOrder: 1 }],
  accounts,
  txns: [purchase, payoff, transferOut, transferIn],
  manualPayments: [],
  investments: [],
  investmentAccounts: [],
  investmentGoals: [],
  savings: [],
  propEvals: [],
};

const state = compute(model, "2026-12-16");
const visa = state.debts.rows.find((row) => row.name === "Visa");
const banco = state.accounts.rows.find((row) => row.name === "Banco");
const card = state.accounts.rows.find((row) => row.name === "Visa");
const ledger = state.ledger.find((row) => row.month.id === 1);

check("purchase is gasto variable", ledger.variable, 40);
check("payoff is deuda section", ledger.deuda, 50);
check("transfer excluded from flow income", ledger.ingreso, 0);
check("flow = -purchase -payoff", ledger.flow, -90);
// PF-AUDIT-004: la transferencia Banco → tarjeta «Visa» ($25, otro monto que el
// pago «deuda» de $50) también paga la deuda «Visa». Antes esta prueba fijaba
// 50, que era justo el error: el banco bajó $75 y la deuda solo veía $50.
// La compra con tarjeta ($40) sigue sin contar como pago.
check("debt paidViaMes ignores purchase", visa.paidViaMes, 75);
check("debt totalPaid is payoff + card transfer", visa.totalPaid, 75);
check("card purchase raises owed", card.balance, 200 + 40 - 25);
check("banco after payoff+transfer", banco.balance, 1000 - 50 - 25);
check("liquid excludes tarjeta", state.accounts.totalLiquid, (1000 - 50 - 25) + 100);
check("ledger mark on purchase", ledger.transactions.find((t) => t.id === 1).ledgerMark, "compra_tarjeta");
check("card risk on state", state.debts.cardPurchasePayoffRisks.some((row) => row.name === "Visa"), true);
check("transfer risk on state", state.debts.transferPayoffRisks.some((row) => row.name === "Visa"), true);
check("golden totalPaid shape", typeof state.debts.totalPaid, "number");

// Cash expense with debt name still counts as debt paid (existing SUMIF behavior).
const cashPay = compute({
  ...model,
  txns: [{
    id: 10,
    monthId: 1,
    week: 1,
    section: "variable",
    name: "Visa",
    date: "2026-12-10",
    amount: 30,
    accountId: 1,
    transferGroupId: null,
    transferLeg: null,
  }],
}, "2026-12-16");
// AUD-032 (decided by Axcel, Dec 30): a cash expense named like the debt is
// spend, not a payment; Pasivos points at it instead.
check("cash same-name variable no longer pays debt", cashPay.debts.rows[0].totalPaid, 0);
check("cash same-name variable is flagged", JSON.stringify(cashPay.debts.rows[0].otherSectionPayments), JSON.stringify({ count: 1, amount: 30 }));
const cashDebtPay = compute({
  ...model,
  txns: [{ id: 10, monthId: 1, week: 1, section: "deuda", name: "Visa", date: "2026-12-10", amount: 30, accountId: 1, transferGroupId: null, transferLeg: null }],
}, "2026-12-16");
check("cash «deuda» row pays debt", cashDebtPay.debts.rows[0].totalPaid, 30);
check("cash «deuda» row is not flagged", cashDebtPay.debts.rows[0].otherSectionPayments, null);

// Card purchase must not flip paymentStatus to Pagado (allocate uses debtPaidOpts).
const cardOnly = compute({
  ...model,
  debts: [{
    ...model.debts[0],
    dueDay: 20,
    minPayment: 40,
  }],
  txns: [{
    id: 1,
    monthId: 1,
    week: 2,
    section: "variable",
    name: "Visa",
    date: "2026-12-18",
    amount: 40,
    accountId: 3,
    transferGroupId: null,
    transferLeg: null,
  }],
}, "2026-12-05");
const cardOnlyRow = cardOnly.debts.rows[0];
check("card purchase ledgerMark", cardOnly.ledger[0].transactions[0].ledgerMark, "compra_tarjeta");
check("card purchase totalPaid stays 0", cardOnlyRow.totalPaid, 0);
check("card purchase not Pagado", cardOnlyRow.paymentStatus, "Pendiente");
check("card purchase paidInDueMonth 0", cardOnlyRow.paidInDueMonth, 0);

if (failures.length) {
  console.error("\nLedger rules checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll ledger rules checks passed.");
