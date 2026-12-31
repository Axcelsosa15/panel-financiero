/**
 * Shared ledger name/account confirmations (card purchase vs debt payoff vs
 * manual payment double-count). Used by Mes, Semana, and Día.
 */
import {
  mesDoubleCountConfirmMessage,
  nameHasCardPurchase,
  nameHasDebtPayoffTxn,
  nameHasManualPayment,
} from "../server/validation.js";
import {
  cardPurchaseConfirmMessage,
  debtPayoffAfterCardConfirmMessage,
  DEBT_PAYMENT_SECTIONS,
} from "../server/ledgerRules.js";

/**
 * Confirm before renaming / assigning an account that could double-count.
 * @returns {Promise<boolean>} true if the caller should proceed
 */
export async function confirmLedgerName({
  next,
  section,
  accountId,
  txns = [],
  accounts = [],
  manualPayments = [],
  confirm = (message) => window.confirm(message),
} = {}) {
  const name = String(next || "").trim();
  if (!name) return true;
  const account = accounts.find((row) => row.id === Number(accountId));
  const isCardExpense = account?.kind === "tarjeta" && (section === "fijo" || section === "variable");
  if (isCardExpense) {
    if (nameHasDebtPayoffTxn(txns, name, accounts) || nameHasManualPayment(manualPayments, name)) {
      if (!confirm(cardPurchaseConfirmMessage(name))) return false;
    }
    return true;
  }
  if (section === "deuda" && nameHasCardPurchase(txns, name, accounts)) {
    if (!confirm(debtPayoffAfterCardConfirmMessage(name))) return false;
    return true;
  }
  // Solo «Deuda» y «Fijo» pagan una deuda (AUD-032): un gasto variable con su
  // nombre no puede contar dos veces con un pago suelto.
  if (DEBT_PAYMENT_SECTIONS.has(section) && nameHasManualPayment(manualPayments, name)) {
    if (!confirm(mesDoubleCountConfirmMessage(name))) return false;
  }
  return true;
}
