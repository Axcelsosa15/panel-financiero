/** Shared validation of a recorded transfer: no inferred matching or edits.
 * Callers provide their account and transaction identity indexes; every
 * consumer requires the same positive, exact-cent, two-leg evidence.
 */
export function exactTransferCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const scaled = value * 100, rounded = Math.round(scaled);
  return Number.isSafeInteger(rounded) && Math.abs(scaled-rounded) <= 1e-5 ? rounded || 0 : null;
}
const validId = value => Number.isSafeInteger(value) && value > 0;

export function verifiedTransferPair(legs, { accountFor, duplicateTxn, validDate }) {
  if (legs.length !== 2) return null;
  const out = legs.find(t => t.transferLeg === "out"), inn = legs.find(t => t.transferLeg === "in");
  if (!out || !inn || !validId(out.transferGroupId) || out.transferGroupId !== inn.transferGroupId
    || !validId(out.id) || !validId(inn.id) || out.id === inn.id || duplicateTxn(out) || duplicateTxn(inn)) return null;
  const a = accountFor(out), b = accountFor(inn), amount = exactTransferCents(out.amount);
  if (!a || !b || !validId(a.id) || !validId(b.id) || a.id === b.id
    || amount == null || amount <= 0 || amount !== exactTransferCents(inn.amount)
    || !validDate(out.date) || out.date !== inn.date) return null;
  return { out, inn, a, b, amount };
}
