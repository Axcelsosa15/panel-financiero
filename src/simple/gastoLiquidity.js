/** Read-only debit-account stress for Gasto rápido. The cash projection is
 * reused from Mapa financiero, scoped to the chosen bank/cash account. Only
 * dated recorded outflows count; pending plans and bill reserves may overlap
 * those outflows. No future income or transfer credit is assumed available. */
import { buildLiquidityTimeline } from "../liquidityTimeline.js";
import { validDate, shiftDay } from "../financialMap.js";
import { AMOUNT_MAX } from "../../server/fieldParsers.js";
import { exactTransferCents as cents, transferEvidenceLookups, transferIdentityKey } from "../transferEvidence.js";
const validId = value => Number.isSafeInteger(value) && value > 0;

export function gastoCashProjection(state, accountId) {
  if (accountId == null || accountId === "") return null;
  const accounts = state.accounts?.rows || [];
  const canonical = transferIdentityKey(accountId);
  const matches = accounts.filter(row => canonical!=null && transferIdentityKey(row.id) === canonical);
  const selected = matches.find(row => ["banco", "efectivo"].includes(row.kind));
  if (!selected) return null;
  const account = selected.name || "Cuenta sin nombre";
  const unknown = () => ({account, rows:null});
  // The timeline can display provisional rounded legacy amounts. A cash
  // warning for a particular account must not silently certify them.
  if (matches.length !== 1 || !validId(selected.id) || String(selected.id)!==String(accountId) || !transferEvidenceLookups(accounts,[]).accountFor({accountId:selected.id}) || !validDate(state.today)
    || (Object.hasOwn(selected,"openingBalance") && (cents(selected.openingBalance)==null || Math.abs(selected.openingBalance)>AMOUNT_MAX))) return unknown();
  const hasCurrent = Object.hasOwn(selected,"balanceToday");
  if (cents(hasCurrent ? selected.balanceToday : selected.balance)==null) return unknown();
  const horizon = shiftDay(state.today,13);
  const txns = (state.ledger || []).flatMap(month => month.transactions || []);
  const { duplicateTxn } = transferEvidenceLookups(accounts,txns);
  // Legacy balance fallback reverses all future booked movements. Inspect
  // those too when there is no independently calculated current balance.
  const ambiguousOwn = txns.some(txn => {
    if (transferIdentityKey(txn.accountId)!==canonical) return false;
    if (hasCurrent && validDate(txn.date) && txn.date>horizon) return false;
    const amount=cents(txn.amount);
    return txn.accountId!==selected.id || !validId(txn.id) || duplicateTxn(txn)
      || !validDate(txn.date) || amount==null || amount<0 || amount>AMOUNT_MAX*100;
  });
  if (ambiguousOwn) return unknown();
  const timeline = buildLiquidityTimeline({...state, plans:{...state.plans, pending:[]}}, 14, String(accountId));
  // No numerical claim when an opening balance, transfer or identity is
  // provisional. Crucially, never fall back to aggregate cash.
  if (timeline.focus !== String(accountId) || cents(timeline.start) == null || timeline.provisional) return unknown();
  let current = cents(timeline.start);
  const rows = [];
  for (const row of timeline.rows) {
    const outgoing = cents(row.outgoing);
    if (outgoing == null || !Number.isSafeInteger(current - outgoing)) return {account, rows:null};
    current -= outgoing;
    rows.push({date:row.date, cents:current});
  }
  return {account, rows};
}

export function gastoCashRisk(projection, amount) {
  const spend = cents(amount);
  if (!projection || !(spend > 0)) return null;
  if (!projection.rows) return {kind:"unknown", account:projection.account};
  const gap = projection.rows.find(row => row.cents < spend);
  if (!gap) return null;
  if (!Number.isSafeInteger(spend - gap.cents)) return {kind:"unknown", account:projection.account};
  return {kind:"deficit", account:projection.account, date:gap.date, missing:(spend-gap.cents)/100, existing:gap.cents<0};
}
