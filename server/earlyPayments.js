/**
 * Pagos anticipados: lo que vence el día 1 se suele pagar el 29 del mes
 * anterior. Mirar solo el mes de calendario marcaba esa deuda como atrasada.
 *
 * Reglas, en orden de fecha y por nombre:
 *  - Solo si el pago cae a EARLY_DAYS o menos del vencimiento del mes siguiente.
 *  - Primero completa el vencimiento de su propio mes; solo el resto se adelanta,
 *    así un pago atrasado no esconde el mes que falta.
 *  - El primer pago que se conoce de ese nombre va entero al vencimiento cercano:
 *    antes de él no hay registro que diga que se debía algo.
 *
 * El gasto no se mueve: el movimiento sigue contando en el mes en que se hizo.
 */
import { exactTransferCents, transferEvidenceLookups } from "../src/transferEvidence.js";
import { validDate } from "../src/financialMap.js";
import { AMOUNT_MAX } from "./fieldParsers.js";

export const EARLY_DAYS = 7;

const cents = (value) => Math.round((Number(value) || 0) * 100);
const pad = (n) => String(n).padStart(2, "0");

/** Vencimiento del mes siguiente a `month` ("YYYY-MM"), ajustado al largo del mes. */
function dueAfter(month, dueDay) {
  const [y, m] = month.split("-").map(Number);
  const year = m === 12 ? y + 1 : y;
  const next = m === 12 ? 1 : m + 1;
  const day = Math.min(Number(dueDay), new Date(year, next, 0).getDate());
  return `${year}-${pad(next)}-${pad(day)}`;
}

/**
 * @param {Array} txns movimientos
 * @param {Array<{name, dueDay, amount, accepts}>} dues un vencimiento mensual por nombre
 * @param {(txn) => string|null} monthOf mes del movimiento, "YYYY-MM"
 * @returns {Array<{txnId, name, from, cycle, amount, first}>}
 */
export function earlyPayments(txns, dues, monthOf) {
  const byName = new Map(dues.map((due) => [due.name, { ...due, payments: [], uncertainBefore: null }]));
  const {duplicateTxn}=transferEvidenceLookups([],txns);
  for (const txn of txns) {
    const due = byName.get(txn?.name);
    if (!due || !due.accepts(txn)) continue;
    const value=exactTransferCents(txn.amount), dated=validDate(txn.date);
    if (value===0) continue; // an explicit zero is not a payment
    if (!(value>0) || value>AMOUNT_MAX*100 || duplicateTxn(txn) || !dated || monthOf(txn)!==txn.date.slice(0,7)) {
      // Missing evidence must not make a later payment appear to be the
      // first known historical payment and move it wholly into next month.
      const uncertainDate=dated?txn.date:"";
      if (due.uncertainBefore==null||uncertainDate<due.uncertainBefore) due.uncertainBefore=uncertainDate;
      continue;
    }
    due.payments.push(txn);
  }
  const out = [];
  for (const due of byName.values()) {
    const min = cents(due.amount);
    const covered = new Map();
    const add = (month, value) => covered.set(month, (covered.get(month) || 0) + value);
    due.payments.sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || a.id - b.id);
    for (const txn of due.payments) {
      const from = monthOf(txn);
      if (!from) continue;
      const amount = cents(txn.amount);
      const next = dueAfter(from, due.dueDay);
      const interval=(Date.parse(next)-Date.parse(txn.date))/86400000;
      const near = interval>=0 && interval<=EARLY_DAYS;
      const first = covered.size === 0 && (due.uncertainBefore==null||due.uncertainBefore>txn.date);
      const paid = covered.get(from) || 0;
      const own = !near ? amount
        : first ? 0
          : min > 0 ? Math.min(amount, Math.max(0, min - paid))
            : paid > 0 ? 0 : amount;
      if (own > 0) add(from, own);
      if (own < amount) {
        const cycle = next.slice(0, 7);
        add(cycle, amount - own);
        out.push({ txnId: txn.id, name: due.name, from, cycle, amount: (amount - own) / 100, first });
      }
    }
  }
  return out;
}

/** Parte cada pago anticipado: lo de su mes, y lo adelantado con su `cycle`. */
export function splitEarly(txns, early) {
  if (!early?.length) return txns;
  const byId = new Map();
  for(const item of early){
    if(!item)continue;
    const list=byId.get(item.txnId)||[];
    list.push(item);byId.set(item.txnId,list);
  }
  const {duplicateTxn}=transferEvidenceLookups([],txns);
  const key=value=>String(value??"").trim().toLocaleLowerCase("es");
  return txns.flatMap((txn) => {
    const items=byId.get(txn.id)||[],item=items[0];
    if (!item || items.length!==1 || duplicateTxn(txn) || !validDate(txn.date) || key(item.name)!==key(txn.name)
      || item.from!==txn.date.slice(0,7) || item.cycle!==dueAfter(item.from,1).slice(0,7)) return [txn];
    const amount=exactTransferCents(txn.amount),aheadAmount=exactTransferCents(item.amount);
    if (!(aheadAmount>0) || amount==null || amount>AMOUNT_MAX*100 || aheadAmount>amount) return [txn];
    const own = amount-aheadAmount;
    const ahead = { ...txn, amount: item.amount, cycle: item.cycle };
    return own > 0 ? [{ ...txn, amount: own / 100 }, ahead] : [ahead];
  });
}
