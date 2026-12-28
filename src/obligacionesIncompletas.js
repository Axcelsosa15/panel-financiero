/**
 * Inventory of incomplete obligations. Reads the owners of the data rather
 * than Próximos, whose time window necessarily excludes undated items.
 * It does not create a bill, alter a date, or count a balance/payment.
 */
import { exactTransferCents } from "./transferEvidence.js";
import { planContractIssue } from "../server/installments.js";

// Only explicit numeric, exact-cent amounts can certify a missing-data decision.
const numberOrNull = (value, allowNegative = false) => {
  const cents = exactTransferCents(value);
  return cents != null && (allowNegative || cents >= 0) ? cents / 100 : null;
};
const dateKnown = date => typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
const rowsOf = value => Array.isArray(value) ? value.filter(row => row && typeof row === "object") : [];
const hasDate = (row, issue) => dateKnown(row.nextDue) || (!issue && rowsOf(row.plan?.parts).some(part => dateKnown(part.date)));

export function obligacionesIncompletas(state) {
  const debts = rowsOf(state?.debts?.rows);
  const fixed = rowsOf(state?.budget?.fijo?.lines);
  // Same exact-name ownership rule as finance.js; do not treat aliases as matches.
  const debtNames = new Set(debts.map(row => row.name).filter(Boolean));
  const output = [];
  const add = (row, source, amount, balance, missing) => {
    if (missing.length) output.push({
      key: source + ":" + row.id,
      id: row.id, source, name: row.name || "Sin nombre",
      amount, balance, missing,
    });
  };
  for (const row of debts) {
    const balance = numberOrNull(row.currentBalance, true);
    if (balance != null && balance <= 0) continue; // certainly closed, not unknown.
    const amount = numberOrNull(row.minPayment);
    const issue = planContractIssue(row.plan, amount);
    const missing = [];
    if (!String(row.name || "").trim()) missing.push("Nombre");
    if (balance == null) missing.push("Saldo de deuda");
    if (amount == null) missing.push("Pago mínimo");
    if (issue) missing.push("Plan de cuotas");
    // A known $0 payment does not need a due date to make a payment.
    if (amount !== 0 && !hasDate(row, issue)) missing.push("Fecha de pago");
    add(row, "deuda", amount, balance, missing);
  }
  for (const row of fixed) {
    if (debtNames.has(row.name)) continue;
    const amount = numberOrNull(row.monthlyAmount);
    const issue = planContractIssue(row.plan, amount);
    if (amount === 0 && !issue) continue;
    const missing = [];
    if (!String(row.name || "").trim()) missing.push("Nombre");
    if (amount == null) missing.push("Monto del gasto");
    if (issue) missing.push("Plan de cuotas");
    if (amount !== 0 && !hasDate(row, issue)) missing.push("Fecha de pago");
    add(row, "fijo", amount, null, missing);
  }
  return output;
}
