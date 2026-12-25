/**
 * Transfer vs card-purchase vs debt-payoff ledger rules.
 * Notion: propia transferencia ≠ ingreso/gasto; compra con tarjeta es gasto;
 * pagar la tarjeta no vuelve a contar ese gasto.
 */

export const EXPENSE_SECTIONS = new Set(["fijo", "variable"]);
export const FLOW_SECTIONS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);
export const LIQUID_KINDS = new Set(["efectivo", "banco"]);

export function isTransfer(txn) {
  return txn?.section === "transferencia" || txn?.transferGroupId != null || txn?.transfer_group_id != null;
}

export function accountKind(account) {
  return account?.kind || "otro";
}

export function isCardAccount(account) {
  return accountKind(account) === "tarjeta";
}

export function isLiquidAccount(account) {
  return LIQUID_KINDS.has(accountKind(account));
}

export function accountsById(accounts = []) {
  return new Map((accounts || []).map((account) => [account.id, account]));
}

/** Compra en tarjeta: gasto (fijo/variable) cargado a cuenta kind=tarjeta. */
export function isCardPurchase(txn, byId) {
  if (!txn || isTransfer(txn)) return false;
  if (!EXPENSE_SECTIONS.has(txn.section)) return false;
  const accountId = txn.accountId ?? txn.account_id;
  if (accountId == null) return false;
  const account = byId instanceof Map ? byId.get(accountId) : byId?.[accountId];
  return isCardAccount(account);
}

/** Pago de deuda / payoff de tarjeta en el ledger (sección deuda). */
export function isDebtPayoff(txn) {
  return Boolean(txn) && !isTransfer(txn) && txn.section === "deuda";
}

/**
 * Whether a txn should reduce debt totalPaid / paymentThisMonth.
 * Card purchases are spend, not payoff — even if the name matches a debt.
 */
export function countsTowardDebtPaid(txn, byId) {
  if (!txn || isTransfer(txn) || txn.section === "ingreso") return false;
  if (isCardPurchase(txn, byId)) return false;
  return true;
}

export function ledgerMark(txn, byId) {
  if (isTransfer(txn)) return "transferencia";
  if (isCardPurchase(txn, byId)) return "compra_tarjeta";
  if (isDebtPayoff(txn)) return "pago_deuda";
  return null;
}

function amountOf(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/**
 * Risks: same debt name appears as card purchase (gasto) AND as debt payoff
 * (sección deuda or pago suelto). That double-counts spend vs payment.
 */
export function cardPurchasePayoffRisks({ debts = [], accounts = [], txns = [], manualPayments = [] } = {}) {
  const byId = accountsById(accounts);
  const names = new Set();
  for (const debt of debts) {
    if (debt?.name) names.add(debt.name);
  }
  for (const payment of manualPayments) {
    const debtName = payment?.debtName || payment?.debt_name;
    if (debtName) names.add(debtName);
  }

  const risks = [];
  for (const name of names) {
    let purchaseTotal = 0;
    let payoffTotal = 0;
    for (const txn of txns || []) {
      if ((txn.name || "") !== name) continue;
      if (isCardPurchase(txn, byId)) purchaseTotal += amountOf(txn.amount);
      else if (isDebtPayoff(txn)) payoffTotal += amountOf(txn.amount);
    }
    for (const payment of manualPayments || []) {
      const debtName = payment.debtName || payment.debt_name || "";
      if (debtName !== name) continue;
      payoffTotal += amountOf(payment.amount);
    }
    if (purchaseTotal > 0 && payoffTotal > 0) {
      risks.push({ name, purchaseTotal, payoffTotal });
    }
  }
  return risks.sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/**
 * Transfer liquid → tarjeta that shares a debt name with a sección-deuda payoff
 * in the same month: likely recording payoff twice (transfer + deuda).
 */
export function transferPayoffRisks({ debts = [], accounts = [], txns = [] } = {}) {
  const byId = accountsById(accounts);
  const debtNames = new Set((debts || []).map((debt) => debt?.name).filter(Boolean));
  if (!debtNames.size) return [];

  const payoffByMonthName = new Map();
  for (const txn of txns || []) {
    if (!isDebtPayoff(txn) || !txn.name || !debtNames.has(txn.name)) continue;
    const key = `${txn.monthId}::${txn.name}`;
    payoffByMonthName.set(key, amountOf(payoffByMonthName.get(key)) + amountOf(txn.amount));
  }

  const risks = [];
  const seen = new Set();
  for (const txn of txns || []) {
    if (!isTransfer(txn)) continue;
    const leg = txn.transferLeg ?? txn.transfer_leg;
    if (leg !== "in") continue;
    const accountId = txn.accountId ?? txn.account_id;
    const account = byId.get(accountId);
    if (!isCardAccount(account)) continue;
    const cardName = account?.name || "";
    // Match debt by exact card account name when hybrid uses same label.
    if (!debtNames.has(cardName)) continue;
    const key = `${txn.monthId}::${cardName}`;
    const payoff = amountOf(payoffByMonthName.get(key));
    if (payoff <= 0) continue;
    const riskKey = `${key}::${txn.transferGroupId ?? txn.transfer_group_id}`;
    if (seen.has(riskKey)) continue;
    seen.add(riskKey);
    risks.push({
      name: cardName,
      transferTotal: amountOf(txn.amount),
      payoffTotal: payoff,
      monthId: txn.monthId,
    });
  }
  return risks.sort((a, b) => a.name.localeCompare(b.name, "es") || a.monthId - b.monthId);
}

export function cardPurchaseConfirmMessage(name) {
  const label = name ? ` «${name}»` : "";
  return `Esa compra en tarjeta${label} ya tiene un pago de deuda o pago suelto. La compra es gasto; el payoff no debe volver a contar el gasto. ¿Continuar?`;
}

export function debtPayoffAfterCardConfirmMessage(name) {
  const label = name ? ` «${name}»` : "";
  return `Ya hay una compra en tarjeta${label}. El pago de deuda reduce saldo/líquido; no registres el mismo gasto otra vez. ¿Continuar?`;
}

export function transferPayoffConfirmMessage(name) {
  const label = name ? ` «${name}»` : "";
  return `Hay un pago de deuda${label} y también una transferencia a la tarjeta. Suele doble-contar el payoff. ¿Continuar?`;
}
