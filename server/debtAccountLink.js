/**
 * Liga una deuda de Pasivos con su tarjeta en Cuentas (`debt.accountId`).
 *
 * Es opcional: una deuda sin `accountId` (todas las de antes) sigue igual.
 * Solo se liga a una cuenta tipo «tarjeta», y una tarjeta tiene a lo más una
 * deuda, para que el árbol de cuentas la muestre una sola vez.
 */

const tarjeta = account => (account?.kind || "otro") === "tarjeta";

// A retained malformed alias that coerces to the same number is evidence of
// an ambiguous identity, not another valid option. Index once for tree callers.
export function numericIdentityKey(value) {
  if (typeof value!=="number"&&typeof value!=="string") return null;
  const id=Number(value);
  return Number.isSafeInteger(id)&&id>0?id:null;
}
export function numericIdentityIndex(rows) {
  const index=new Map();
  for(const row of rows){const id=numericIdentityKey(row?.id);if(id==null)continue;const list=index.get(id)||[];list.push(row);index.set(id,list);}
  return index;
}
export function uniqueNumericIdentity(index,id) {
  const rows=index.get(id)||[];
  return Number.isSafeInteger(id)&&id>0&&rows.length===1&&rows[0].id===id?rows[0]:null;
}
/** Valor nuevo de `accountId` para la deuda `debtId`, o falla con un mensaje para la persona. */
export function parseDebtAccountLink(value, { accounts = [], debts = [] } = {}, debtId, fail) {
  const debt=uniqueNumericIdentity(numericIdentityIndex(debts),Number(debtId));
  if (!debt) fail("Confirma la identidad de la deuda antes de cambiar su tarjeta");
  const index=numericIdentityIndex(accounts);
  const prior=numericIdentityKey(debt.accountId);
  if(prior!=null&&index.has(prior)&&!uniqueNumericIdentity(index,prior))fail("Confirma la identidad de la tarjeta actualmente ligada");
  if (value == null || value === "") return null;
  const id = numericIdentityKey(value);
  if (id==null || (typeof value==="string"&&String(id)!==value)) fail("Tarjeta no válida");
  if(!index.has(id))fail("No encontré esa tarjeta en Cuentas");
  const account=uniqueNumericIdentity(index,id);
  if (!account) fail("Confirma la identidad de la tarjeta antes de ligarla");
  if (!tarjeta(account)) fail("Solo puedes ligar una deuda a una cuenta tipo tarjeta");
  const other = debts.find(row => row!==debt && numericIdentityKey(row.accountId)===id);
  if (other) fail(`${account.name} ya está ligada a ${other.name || "otra deuda"}`);
  return id;
}

/**
 * Quita ligas que ya no apuntan a nada: cuenta borrada o que llegó de otro
 * aparato sin la cuenta, o dos deudas sobre la misma tarjeta (gana la de id menor).
 * Devuelve cuántas quitó. Nunca toca otro campo.
 */
export function cleanDebtAccountLinks(debts, accounts) {
  if (!Array.isArray(debts)) return 0;
  const known = new Set((accounts || []).map(row => row.id));
  const taken = new Set();
  let removed = 0;
  for (const debt of [...debts].sort((a, b) => (Number(a.id) || 0) - (Number(b.id) || 0))) {
    if (debt == null || typeof debt !== "object" || !("accountId" in debt)) continue;
    const id = debt.accountId;
    if (id == null) continue;
    if (!Number.isSafeInteger(id) || !known.has(id) || taken.has(id)) { debt.accountId = null; removed += 1; continue; }
    taken.add(id);
  }
  return removed;
}

/** Al borrar una cuenta, sus deudas quedan sin tarjeta (la deuda no se borra). */
export function unlinkDebtsFromAccount(debts, accountId) {
  for (const debt of debts || []) if (debt?.accountId === accountId) debt.accountId = null;
}
