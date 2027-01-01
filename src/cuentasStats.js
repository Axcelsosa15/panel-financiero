import { optionalAmount } from "../server/fieldParsers.js";
import { isTransfer } from "../server/ledgerRules.js";
import { validDate } from "./financialMap.js";
import { transferEvidenceLookups } from "./transferEvidence.js";

// Cuentas: actividad por cuenta, totales y revisión del formulario de transferencia.
const isCard = (account) => (account?.kind || "otro") === "tarjeta";

/** Lo que hay hoy. `balance` además trae lo ya anotado con fecha futura. */
export const balanceHoy = (account) => account?.balanceToday ?? account?.balance;

export function accountActivity(state) {
  const map = new Map();
  for (const block of state?.ledger || []) {
    for (const txn of block?.transactions || []) {
      if (txn.accountId == null) continue;
      const row = map.get(txn.accountId) || { txns: 0, transfers: 0, lastDate: null };
      if (isTransfer(txn)) row.transfers += 1;
      else row.txns += 1;
      if (validDate(txn.date) && (!row.lastDate || txn.date > row.lastDate)) row.lastDate = txn.date;
      map.set(txn.accountId, row);
    }
  }
  return (id) => map.get(id) || { txns: 0, transfers: 0, lastDate: null };
}

export function accountTotals(accounts) {
  const rows = accounts || [];
  const liquid = rows.filter((row) => !isCard(row));
  const cards = rows.filter(isCard);
  const sum = (list, pick) => list.reduce((total, row) => total + Math.round((Number(pick(row)) || 0) * 100), 0) / 100;
  return {
    liquid: sum(liquid, balanceHoy),
    liquidOpening: sum(liquid, (row) => row.openingBalance),
    cards: sum(cards, balanceHoy),
    cardCount: cards.length,
  };
}

/** Same cent/limit validation as the ledger. Reject ambiguous group separators
 * instead of turning «1.250» into a transfer for $1.25. */
export function accountAmount(text) {
  const raw = String(text ?? "").trim();
  if (raw === "") return { value: null, error: "" };
  let clean = raw.replace(/^([+-]?)\$[ \u00a0\u202f]*/, "$1").replace(/[ \u00a0\u202f]*\$$/, "").replace(/^\+/, "");
  // Removing arbitrary whitespace can turn two copied amounts into one:
  // e.g. "1 2.34" becomes $12.34. Only conventional 3-digit grouping
  // spaces are formatting; reject every other internal separator.
  if (/\s/.test(clean)) {
    if (!/^-?\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{0,2})?$/.test(clean)) {
      return { value: null, error: "Revisa los espacios del monto; escribe un único importe, por ejemplo 1,250.50." };
    }
    clean = clean.replace(/[ \u00a0\u202f]/g, "");
  }
  // «0.005» is a decimal with too many places, not a thousands dot (PF-AUDIT-063).
  if (/^-?(?!0\.)\d{1,3}(\.\d{3})+$/.test(clean)) return { value: null, error: `«${clean}» no queda claro. Escríbelo sin punto de miles: ${clean.replace(/\./g, "")}.` };
  if (!/^-?(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2}|\d{1,3}(?:,\d{3})+(?:\.\d{0,2})?)$/.test(clean)) {
    return { value: null, error: "Usa un monto con máximo 2 decimales, por ejemplo 1,250.50." };
  }
  try {
    return { value: optionalAmount(clean, message=>{throw Error(message);}, {allowNegative:true}), error: "" };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

export function parseAmount(text) {
  const result = accountAmount(text);
  return result.error ? NaN : result.value;
}

/** Never change a recorded date to force it into a different ledger month. */
export function monthMatchesDate(month, date) {
  if (!month || !date) return false;
  const [year, number] = String(date).split("-").map(Number);
  return year === Number(month.year) && number === Number(month.month);
}
export function transferMonthForDate(months, date, selectedId) {
  const selected = months.find(m=>String(m.id)===String(selectedId));
  if (monthMatchesDate(selected,date)) return selected;
  return months.find(m=>monthMatchesDate(m,date)) || null;
}

// Browser select values are strings; only a single canonical numeric identity
// may be selected. A legacy string alias or duplicate account must not be
// coerced into another account when the transfer is written.
export function selectedTransferAccount(accounts, id) {
  if (id == null || id === "") return null;
  const value=Number(id);
  if(!Number.isSafeInteger(value)||value<=0||String(value)!==String(id))return null;
  return transferEvidenceLookups(accounts,[]).accountFor({accountId:value});
}

export function transferProblem({ fromId, toId, amount, accountCount, accounts, months, monthId, date }) {
  const problem=(field,message)=>({field,message});
  if (accountCount < 2) return problem("origin","Necesitas al menos 2 cuentas para transferir.");
  if (!fromId || !toId) return problem(!fromId?"origin":"destination","Elige de qué cuenta sale y a cuál entra.");
  if (accounts && !accounts.some(a=>String(a.id)===String(fromId))) return problem("origin","La cuenta de origen ya no existe. Elige otra.");
  if (accounts && !accounts.some(a=>String(a.id)===String(toId))) return problem("destination","La cuenta de destino ya no existe. Elige otra.");
  if (accounts && !selectedTransferAccount(accounts,fromId)) return problem("origin","Confirma la identidad de la cuenta de origen antes de transferir.");
  if (accounts && !selectedTransferAccount(accounts,toId)) return problem("destination","Confirma la identidad de la cuenta de destino antes de transferir.");
  if (String(fromId) === String(toId)) return problem("destination","La cuenta de origen y la de destino tienen que ser distintas.");
  const parsed = accountAmount(amount);
  if (parsed.error) return problem("amount",parsed.error);
  if (parsed.value == null) return problem("amount","Escribe el monto.");
  if (parsed.value <= 0) return problem("amount","El monto tiene que ser un número mayor que cero.");
  if (months) {
    const selected = months.find(m=>String(m.id)===String(monthId));
    if (date && !transferMonthForDate(months,date,monthId)) return problem("date","No hay un mes creado para esa fecha. Elige una fecha de un mes disponible.");
    if (!selected) return problem("month","Elige el mes de la transferencia.");
    if (date && !monthMatchesDate(selected,date)) return problem("month","El mes de la transferencia debe coincidir con la fecha. Elige el mes correcto.");
  }
  return null;
}
export function transferIssue(input) { return transferProblem(input)?.message || ""; }

export function transfersTotal(transfers) {
  return (transfers || []).reduce((sum, row) => sum + Math.round((Number(row.amount) || 0)*100), 0)/100;
}
