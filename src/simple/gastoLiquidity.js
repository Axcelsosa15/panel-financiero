/** Read-only debit-account stress for Gasto rápido. The cash projection is
 * reused from Mapa financiero, scoped to the chosen bank/cash account. Only
 * dated recorded outflows count; pending plans and bill reserves may overlap
 * those outflows. No future income or transfer credit is assumed available. */
import { buildLiquidityTimeline } from "../liquidityTimeline.js";
const cents = value => {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const n = Math.round(value * 100);
  return Number.isSafeInteger(n) && Math.abs(value * 100 - n) <= 1e-5 ? n : null;
};

export function gastoCashProjection(state, accountId) {
  if (accountId == null || accountId === "") return null;
  const matches = (state.accounts?.rows || []).filter(row => String(row.id) === String(accountId));
  if (matches.length !== 1 || !["banco", "efectivo"].includes(matches[0].kind)) return null;
  const account = matches[0].name || "Cuenta sin nombre";
  const timeline = buildLiquidityTimeline({...state, plans:{...state.plans, pending:[]}}, 14, String(accountId));
  // No numerical claim when an opening balance, transfer or identity is
  // provisional. Crucially, never fall back to aggregate cash.
  const invalidOwnAmount = (state.ledger || []).some(month => (month.transactions || []).some(txn =>
    String(txn.accountId) === String(accountId) && (!txn.date || txn.date <= timeline.horizon) && cents(txn.amount) == null));
  if (timeline.focus !== String(accountId) || cents(timeline.start) == null || timeline.provisional || invalidOwnAmount) return {account, rows:null};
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
