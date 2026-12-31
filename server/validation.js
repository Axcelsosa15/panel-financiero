/**
 * Shared validation guardrails for server + clientStore.
 * APR is stored as a decimal fraction (0.21 = 21%).
 */

import { countsTowardDebtPaid, isCardPurchase, isTransfer, accountsById } from "./ledgerRules.js";

export const APR_MIN = 0;
export const APR_MAX = 1;

const APR_MESSAGE = "El APR tiene que estar entre 0 y 1 (0%–100%)";
const BUDGET_DUP_MESSAGE = "Ya existe una línea de presupuesto con ese nombre";

export function aprBoundsMessage() {
  return APR_MESSAGE;
}

export function budgetDuplicateMessage() {
  return BUDGET_DUP_MESSAGE;
}

/**
 * Una meta de inversión sin cuenta mide todo el portafolio (PF-AUDIT-016), así
 * que la cuenta que mide una meta no se quita sin cambiar antes la meta.
 * @param {string[]} names
 */
export function goalsOfDeletedAccountMessage(names) {
  const quoted = names.map((name) => `«${String(name || "Sin nombre")}»`);
  const list = quoted.length > 1 ? `${quoted.slice(0, -1).join(", ")} y ${quoted.at(-1)}` : quoted[0];
  return quoted.length === 1
    ? `La meta ${list} mide esta cuenta. Cámbiale la cuenta en Metas antes de quitarla`
    : `Las metas ${list} miden esta cuenta. Cámbiales la cuenta en Metas antes de quitarla`;
}

export function sameBudgetWeek(a, b) {
  const weekA = a == null || a === "" ? null : Number(a);
  const weekB = b == null || b === "" ? null : Number(b);
  if (weekA == null && weekB == null) return true;
  if (weekA == null || weekB == null) return false;
  return weekA === weekB;
}

/**
 * @param {number|null} value already-parsed optional number
 * @param {(message: string) => never} fail
 */
export function assertApr(value, fail) {
  if (value == null) return null;
  if (!Number.isFinite(value) || value < APR_MIN || value > APR_MAX) fail(APR_MESSAGE);
  return value;
}

/**
 * Find a budget line that collides on group + week + name.
 * @returns {object|null}
 */
export function findDuplicateBudgetLine(lines, { name, group, week, excludeId } = {}) {
  const trimmed = String(name || "").trim();
  if (!trimmed || !group) return null;
  const list = lines || [];
  return list.find((line) => {
    if (excludeId != null && Number(line.id) === Number(excludeId)) return false;
    if (line.group !== group) return false;
    if ((line.name || "") !== trimmed) return false;
    return sameBudgetWeek(line.week, week);
  }) || null;
}

function amountOf(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** True if any non-transfer txn uses this exact name. */
export function nameHasMesTxn(txns, name) {
  const target = String(name || "").trim();
  if (!target) return false;
  return (txns || []).some((txn) => !isTransfer(txn) && (txn.name || "") === target);
}

/** True if a card-purchase txn uses this exact name. */
export function nameHasCardPurchase(txns, name, accounts = []) {
  const target = String(name || "").trim();
  if (!target) return false;
  const byId = accountsById(accounts);
  return (txns || []).some((txn) => (txn.name || "") === target && isCardPurchase(txn, byId));
}

/** True if a non-card-purchase mes txn (typically deuda payoff) uses this name. */
export function nameHasDebtPayoffTxn(txns, name, accounts = []) {
  const target = String(name || "").trim();
  if (!target) return false;
  const byId = accountsById(accounts);
  return (txns || []).some((txn) => {
    if ((txn.name || "") !== target) return false;
    if (isTransfer(txn)) return false;
    return countsTowardDebtPaid(txn, byId) && txn.section === "deuda";
  });
}

/** True if any manual payment targets this debt name. */
export function nameHasManualPayment(payments, name) {
  const target = String(name || "").trim();
  if (!target) return false;
  return (payments || []).some((payment) => (payment.debtName || payment.debt_name || "") === target);
}

/**
 * Debts (or name overlaps) where both mes txns and pagos sueltos would sum into totalPaid.
 * @returns {{ name: string, txnTotal: number, manualTotal: number }[]}
 */
export function doubleCountRisks({ debts = [], txns = [], manualPayments = [], accounts = [] } = {}) {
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
    let txnTotal = 0;
    for (const txn of txns) {
      if (isTransfer(txn)) continue;
      if (!countsTowardDebtPaid(txn, byId)) continue;
      if ((txn.name || "") !== name) continue;
      txnTotal += amountOf(txn.amount);
    }
    let manualTotal = 0;
    for (const payment of manualPayments) {
      const debtName = payment.debtName || payment.debt_name || "";
      if (debtName !== name) continue;
      manualTotal += amountOf(payment.amount);
    }
    if (txnTotal > 0 && manualTotal > 0) {
      risks.push({ name, txnTotal, manualTotal });
    }
  }
  return risks.sort((a, b) => a.name.localeCompare(b.name, "es"));
}

export function doubleCountConfirmMessage(name) {
  const label = name ? ` «${name}»` : "";
  return `Ese nombre${label} ya figura en el mes. Un pago suelto suma otra vez al total pagado. ¿Continuar?`;
}

export function mesDoubleCountConfirmMessage(name) {
  const label = name ? ` «${name}»` : "";
  return `Ese nombre${label} ya tiene un pago suelto. Registrarlo también en el mes puede doblar el total pagado. ¿Continuar?`;
}

const MONTH_NAMES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/**
 * Un movimiento vive en un mes del libro: su fecha tiene que caer en ese mes.
 * Antes una fecha de otro mes (o el año «0002» al teclear) se guardaba y el
 * movimiento seguía contando en su mes con una fecha que no era suya.
 * @param {string|null} date  "YYYY-MM-DD" ya validada (o null: sin fecha vale)
 * @param {{year:number, month:number}|null} month
 */
export function assertDateInMonth(date, month, fail) {
  if (!date || !month) return;
  const [year, monthNumber] = String(date).split("-").map(Number);
  if (year === Number(month.year) && monthNumber === Number(month.month)) return;
  fail(`La fecha tiene que ser de ${MONTH_NAMES[month.month - 1]} ${month.year}, el mes de este movimiento. Para otro mes, quítalo y anótalo allá.`);
}
