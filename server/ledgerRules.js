import { transferEvidenceGroups, transferEvidenceLookups, verifiedTransferPair } from "../src/transferEvidence.js";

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

/** Secciones que pueden pagar una deuda del mismo nombre (AUD-032). */
export const DEBT_PAYMENT_SECTIONS = new Set(["deuda", "fijo"]);

/**
 * Whether a txn should reduce debt totalPaid / paymentThisMonth.
 * AUD-032, decisión de Axcel del 31 de diciembre: cuentan la sección «deuda»
 * y la «fijo» (la cuota del carro anotada como gasto fijo); un gasto
 * «variable» o de «ahorro» con el mismo nombre (gasolina «Carro») ya no baja
 * la deuda. Card purchases are spend, not payoff — even if the name matches a
 * debt. `outsideDebtSectionRisks` avisa en Pasivos de los que dejan de contar.
 */
export function countsTowardDebtPaid(txn, byId) {
  if (!txn || isTransfer(txn) || !DEBT_PAYMENT_SECTIONS.has(txn.section)) return false;
  if (isCardPurchase(txn, byId)) return false;
  return true;
}

/**
 * Gastos «variable» o «ahorro» con el nombre exacto de una deuda: ya no
 * restan saldo. Si alguno era un pago, la persona lo pasa a «Deuda».
 */
export function outsideDebtSectionRisks({ debts = [], accounts = [], txns = [] } = {}) {
  const byId = accountsById(accounts);
  const names = new Set((debts || []).map((debt) => debt?.name).filter(Boolean));
  const totals = new Map();
  for (const txn of txns || []) {
    const name = txn?.name || "";
    if (!names.has(name) || isTransfer(txn) || !["variable", "ahorro"].includes(txn.section)) continue;
    if (isCardPurchase(txn, byId)) continue;
    const amount = Math.round(amountOf(txn.amount) * 100);
    if (!(amount > 0)) continue;
    const row = totals.get(name) || { count: 0, cents: 0 };
    totals.set(name, { count: row.count + 1, cents: row.cents + amount });
  }
  return [...totals].map(([name, row]) => ({ name, count: row.count, amount: row.cents / 100 }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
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

const NAME_SECTIONS = new Set(["ingreso", "fijo", "variable", "ahorro", "deuda"]);

function exactName(value) {
  return typeof value === "string" ? value : "";
}

function ledgerRows(state) {
  if (Array.isArray(state?.ledger)) {
    return state.ledger.flatMap((month) => (month.transactions || []).map((txn) => ({
      ...txn,
      monthId: txn.monthId ?? month.month?.id,
    })));
  }
  return Array.isArray(state?.txns) ? state.txns : [];
}

function debtNameSet(state) {
  const rows = state?.debts?.rows || state?.debts || [];
  return new Set(rows.map((debt) => exactName(debt?.name)).filter(Boolean));
}

function categoryNameSet(state) {
  return new Set((state?.categories || []).map((category) => `${category.group}|${exactName(category.name)}`));
}

function budgetLinesOf(state) {
  if (Array.isArray(state?.budgetLines)) return state.budgetLines;
  const budget = state?.budget || {};
  return ["ingreso", "fijo", "variable", "ahorro", "deuda"].flatMap((group) =>
    (budget[group]?.lines || []).map((line) => ({ ...line, group: line.group || group })));
}

function plansOf(state) {
  if (Array.isArray(state?.storedPlans)) return state.storedPlans;
  if (Array.isArray(state?.plans)) return state.plans;
  return state?.plans?.rows || [];
}

function nameCountsSomewhere(name, section, debts, categories) {
  if (!name) return true;
  if (debts.has(name)) return true;
  if (section === "deuda") return false;
  return categories.has(`${section}|${name}`);
}

/**
 * Movimientos con nombre que no coincide con ninguna deuda ni categoría de su
 * sección: el libro no los suma a esa deuda ni a esa categoría.
 * Los nombres vacíos quedan en Pendientes, no aquí.
 */
export function unmatchedLedgerNames(state) {
  const debts = debtNameSet(state);
  const categories = categoryNameSet(state);
  const seen = new Set();
  const rows = [];
  for (const txn of ledgerRows(state)) {
    if (!txn || isTransfer(txn) || !NAME_SECTIONS.has(txn.section)) continue;
    const name = exactName(txn.name);
    if (!name || seen.has(txn.id)) continue;
    if (nameCountsSomewhere(name, txn.section, debts, categories)) continue;
    seen.add(txn.id);
    rows.push(txn);
  }
  return rows;
}

/** Líneas de presupuesto repetidas: mismo grupo, semana y nombre. */
export function duplicateBudgetLines(state) {
  const lines = budgetLinesOf(state);
  const groups = new Map();
  for (const line of lines) {
    const name = exactName(line?.name).trim();
    if (!name || !line?.group) continue;
    const week = line.week == null || line.week === "" ? "" : String(Number(line.week));
    const key = `${line.group}|${week}|${name}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }
  const extras = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const ordered = [...list].sort((a, b) => (a.id || 0) - (b.id || 0));
    extras.push(...ordered.slice(1));
  }
  return extras;
}

/**
 * Pagos sueltos que repiten un pago de deuda del mes: mismo nombre, fecha y monto.
 * Misma regla que `possible_duplicate_debt_payment` en panel_data_issues.
 */
export function loosePaymentsRepeatingMonth(state) {
  const payments = state?.manualPayments || [];
  const txns = ledgerRows(state).filter((txn) =>
    txn && !isTransfer(txn) && txn.section === "deuda" && txn.amount != null && txn.date);
  const rows = [];
  const seen = new Set();
  for (const payment of payments) {
    const debtName = exactName(payment?.debtName || payment?.debt_name);
    if (!debtName || payment?.date == null || payment?.amount == null) continue;
    const match = txns.find((txn) =>
      exactName(txn.name) === debtName
      && txn.date === payment.date
      && Number(txn.amount) === Number(payment.amount));
    if (!match || seen.has(payment.id)) continue;
    seen.add(payment.id);
    rows.push({ payment, txn: match });
  }
  return rows;
}

/**
 * Restos al borrar una categoría o una deuda: líneas, pagos sueltos y
 * previstos que siguen usando el nombre que ya no está en la lista.
 * Los movimientos con ese nombre salen en unmatchedLedgerNames.
 */
export function orphanedAfterDelete(state) {
  const debts = debtNameSet(state);
  const categories = categoryNameSet(state);
  const orphans = [];
  for (const line of budgetLinesOf(state)) {
    const name = exactName(line?.name);
    if (!name || !line?.group) continue;
    if (line.group === "deuda") {
      if (!debts.has(name)) orphans.push({ kind: "budget", id: line.id, name, group: line.group, line });
    } else if (!categories.has(`${line.group}|${name}`)) {
      orphans.push({ kind: "budget", id: line.id, name, group: line.group, line });
    }
  }
  for (const payment of state?.manualPayments || []) {
    const name = exactName(payment?.debtName || payment?.debt_name);
    if (name && !debts.has(name)) {
      orphans.push({ kind: "payment", id: payment.id, name, payment });
    }
  }
  for (const plan of plansOf(state)) {
    const name = exactName(plan?.category);
    if (!name) continue;
    const group = NAME_SECTIONS.has(plan.section) ? plan.section : "variable";
    if (group === "deuda" ? !debts.has(name) : !categories.has(`${group}|${name}`)) {
      orphans.push({ kind: "plan", id: plan.id, name, group, plan });
    }
  }
  return orphans;
}

/** Planes marcados pagados cuyo movimiento ya no está en el libro. */
export function brokenPlanPayments(state) {
  const live = new Set(ledgerRows(state).map((txn) => txn.id));
  return plansOf(state).filter((plan) => plan?.paidTxnId != null && !live.has(plan.paidTxnId));
}

const cents = (value) => Math.round(Number(value) * 100);

/**
 * PF-AUDIT-004: pagar la tarjeta con «Transferir» (banco → cuenta tarjeta) es
 * un pago de la deuda de esa tarjeta. Devuelve los movimientos con la pata
 * «entra» de esa transferencia vista como pago (`section: "deuda"`, nombre de
 * la deuda), solo para contar pagos de deudas; Cuentas y el flujo siguen con
 * los movimientos guardados, que no se tocan.
 *
 * - La deuda es la ligada a la tarjeta (`debt.accountId`); sin liga, la única
 *   deuda con el nombre de la tarjeta que no esté ligada a otra. Con dos
 *   candidatas no se adivina.
 * - Solo una transferencia completa: una salida desde una cuenta que no es
 *   tarjeta, por el mismo monto. Una pata suelta no es evidencia de pago.
 * - Si el mismo pago ya está anotado con «Pagar deuda» (sección deuda, mismo
 *   nombre, mes y monto), cuenta una sola vez; `transferPayoffRisks` sigue avisando.
 */
export function debtPaymentView(txns, { debts = [], accounts = [], ignore = null } = {}) {
  const list = Array.isArray(txns) ? txns : [];
  const linked = new Map();
  const byName = new Map();
  for (const debt of debts || []) {
    if (!debt?.name) continue;
    if (debt.accountId != null) linked.set(debt.accountId, [...(linked.get(debt.accountId) || []), debt]);
    byName.set(debt.name, [...(byName.get(debt.name) || []), debt]);
  }
  const debtFor = (account) => {
    if (!isCardAccount(account)) return null;
    if (linked.has(account.id)) {
      const rows = linked.get(account.id);
      return rows.length === 1 ? rows[0] : null;
    }
    const rows = byName.get(account.name) || [];
    return rows.length === 1 && rows[0].accountId == null ? rows[0] : null;
  };
  // Read-only evidence: the same predicate as the account/forecast review.
  // An imported or merged historic group remains in the ledger; a missing
  // origin, identity collision or contradictory date cannot pay a debt.
  const groups = transferEvidenceGroups(list, isTransfer);
  if (!groups.size) return list;
  const evidence = transferEvidenceLookups(accounts, list);
  const validDate = value => typeof value === "string" && value.length === 10 &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value + "T00:00:00Z")) &&
    new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
  const paidByPair = new Map();
  for (const legs of groups.values()) {
    const pair = verifiedTransferPair(legs, { ...evidence, validDate });
    if (!pair || !Number.isSafeInteger(pair.out.monthId) || pair.out.monthId <= 0 ||
        pair.out.monthId !== pair.inn.monthId || isCardAccount(pair.a)) continue;
    const debt = debtFor(pair.b);
    if (debt) paidByPair.set(pair.inn, { debt, amount: pair.amount });
  }
  const recorded = new Map();
  for (const txn of list) {
    // Un pago que no cuenta (PF-AUDIT-020: de una deuda ya borrada) no tapa una transferencia nueva.
    if (!isDebtPayoff(txn) || !txn.name || ignore?.(txn)) continue;
    const key = `${txn.monthId}|${txn.name}|${cents(txn.amount)}`;
    recorded.set(key, (recorded.get(key) || 0) + 1);
  }
  let changed = false;
  const view = list.map((txn) => {
    const pair = paidByPair.get(txn);
    if (!pair) return txn;
    const { debt, amount } = pair;
    const key = `${txn.monthId}|${debt.name}|${amount}`;
    if (recorded.get(key) > 0) { recorded.set(key, recorded.get(key) - 1); return txn; }
    changed = true;
    const rest = { ...txn };
    for (const field of ["transferGroupId", "transfer_group_id", "transferLeg", "transfer_leg"]) delete rest[field];
    return { ...rest, section: "deuda", name: debt.name, paidByTransferGroupId: txn.transferGroupId ?? txn.transfer_group_id };
  });
  return changed ? view : list;
}
