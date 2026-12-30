/** Pages-only reservation evidence. A reserved dollar is not a ledger move.
 * Each adjustment retains its own ID; replaying a sync never doubles it.
 * A direct edit of the absolute amount starts a new epoch, not a delta.
 */
import { AMOUNT_MAX } from "./fieldParsers.js";

const LIMIT = AMOUNT_MAX * 100;
const TOKEN = /^[a-f0-9]{32}$/;
const MAX_OPS = 20_000;
const failDefault = message => { throw new Error(message); };
const validCents = value => Number.isSafeInteger(value) && Math.abs(value) <= LIMIT;
function savedCents(value, fail) {
  if (value == null) return null;
  const cents = Math.round(value * 100);
  if (typeof value !== "number" || !validCents(cents) || cents < 0 || Math.abs(cents - value * 100) > 1e-6) fail("Apartado: importe no válido");
  return cents;
}
const order = (a, b) => a.seq - b.seq || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
function total(state, fail) {
  let cents = state.baseCents;
  for (const op of state.ops) {
    cents = Math.max(0, (cents ?? 0) + op.deltaCents);
    if (!validCents(cents)) fail("Los apartados combinados exceden el máximo permitido. Revisa los importes antes de sincronizar.");
  }
  return cents;
}
/** @param {(message:string) => void} [fail] */
export function readReservation(plan, fail = failDefault) {
  if (plan.reservationState == null) return null;
  const raw = plan.reservationState;
  if (raw?.v !== 1 || (raw.epoch !== "legacy" && (typeof raw.epoch !== "string" || !TOKEN.test(raw.epoch))) ||
    (raw.baseCents !== null && (!validCents(raw.baseCents) || raw.baseCents < 0)) ||
    !Array.isArray(raw.ops) || raw.ops.length > MAX_OPS) fail("Historial de apartados no válido");
  const seen = new Set();
  const ops = raw.ops.map(op => {
    if (typeof op?.id !== "string" || !TOKEN.test(op.id) || seen.has(op.id) ||
      !Number.isSafeInteger(op.seq) || op.seq < 1 || !validCents(op.deltaCents)) fail("Operación de apartado no válida");
    seen.add(op.id);
    return { id: op.id, seq: op.seq, deltaCents: op.deltaCents };
  }).sort(order);
  const state = { v: 1, epoch: raw.epoch, baseCents: raw.baseCents, ops };
  if (total(state, fail) !== savedCents(plan.saved, fail)) fail("El historial de apartados no coincide con el importe. Revisa los datos antes de sincronizar.");
  return state;
}
function legacy(plan, fail) {
  return { v: 1, epoch: "legacy", baseCents: savedCents(plan.saved, fail), ops: [] };
}
const stateOf = (plan, fail) => readReservation(plan, fail) ?? legacy(plan, fail);
function valueOf(state, fail) {
  const cents = total(state, fail);
  return cents == null ? null : cents / 100;
}
/** @param {(message:string) => void} [fail] */
export function recordReservation(previous, updated, id, fail = failDefault) {
  const state = stateOf(previous, fail);
  if (state.ops.length >= MAX_OPS) fail("Historial de apartados lleno. Edita el importe absoluto antes de seguir.");
  if (typeof id !== "string" || !TOKEN.test(id) || state.ops.some(op => op.id === id)) fail("Identidad de apartado duplicada");
  const before = savedCents(previous.saved, fail);
  const after = savedCents(updated.saved, fail);
  // Record the EFFECTIVE withdrawal: an offline attempt to withdraw more
  // than currently reserved cannot consume another device's unseen deposit.
  if (before === after) return updated;
  const seq = (state.ops.at(-1)?.seq ?? 0) + 1;
  if (!Number.isSafeInteger(seq)) fail("Historial de apartados demasiado grande");
  const next = { ...state, ops: [...state.ops, { id, seq, deltaCents: (after ?? 0) - (before ?? 0) }] };
  return { ...updated, reservationState: next };
}
/** @param {(message:string) => void} [fail] */
export function resetReservation(previous, updated, id, fail = failDefault) {
  // At the explicit history limit, an absolute edit of the same number
  // can start a new epoch without changing any financial amount.
  if (previous.saved === updated.saved && (previous.reservationState?.ops?.length ?? 0) < MAX_OPS) return updated;
  if (typeof id !== "string" || !TOKEN.test(id)) fail("Identidad de apartado no válida");
  return { ...updated, reservationState: { v: 1, epoch: id, baseCents: savedCents(updated.saved, fail), ops: [] } };
}
const sameOp = (a, b) => !!a && !!b && a.id === b.id && a.seq === b.seq && a.deltaCents === b.deltaCents;
const sameEpoch = (a, b) => a.epoch === b.epoch && a.baseCents === b.baseCents;
const includes = (a, b) => {
  if (!sameEpoch(a, b)) return false;
  const map = new Map(a.ops.map(op => [op.id, op]));
  return b.ops.every(op => sameOp(map.get(op.id), op));
};
const equalState = (a, b) => includes(a,b) && a.ops.length === b.ops.length;
function chosen(plan, state, fail) {
  return { saved: valueOf(state, fail), ...(plan.reservationState != null ? { reservationState: state } : {}) };
}
/** Only combine deltas when both branches prove descent from the same base.
 * Concurrent absolute edits cannot be interpreted as additive reservations.
 * @param {(message:string) => void} [fail]
 * @returns {{saved: number|null, reservationState?: object, conflict?: {queda: number|null, descartado: number|null}|null}|null}
 */
export function mergeReservation(base, local, remote, fail = failDefault) {
  if (![base, local, remote].some(row => row?.reservationState != null)) return null;
  // A same-creation plan can reach a fresh join after both devices have
  // independently adjusted it, before this client remembers a common model.
  if (!base && (!local.creationId || local.creationId !== remote.creationId)) return null;
  const b = base ? stateOf(base, fail) : null;
  // An older client may drop metadata while retaining the exact synced value.
  const l = b && local.reservationState == null && local.saved === base.saved ? b : stateOf(local, fail);
  const r = b && remote.reservationState == null && remote.saved === base.saved ? b : stateOf(remote, fail);
  const result = (plan, state) => chosen(plan.reservationState == null && state === b ? base : plan, state, fail);
  if (equalState(l,r)) return result(local.reservationState != null ? local : remote,l);
  if (b && equalState(l,b)) return result(remote,r);
  if (b && equalState(r,b)) return result(local,l);
  if ((!b && local.reservationState != null && remote.reservationState != null && sameEpoch(l,r)) ||
      (b && includes(l,b) && includes(r,b))) {
    const map = new Map(l.ops.map(op => [op.id, op]));
    for (const op of r.ops) {
      if (map.has(op.id) && !sameOp(map.get(op.id),op)) fail("Una operación de apartado tiene dos versiones. Revisa los datos antes de sincronizar.");
      map.set(op.id, op);
    }
    if (map.size > MAX_OPS) fail("Historial de apartados demasiado grande");
    const state={ ...l, ops:[...map.values()].sort(order) };
    return { saved:valueOf(state, fail), reservationState:state };
  }
  // Keep the scalar alternatives, not a fabricated total. The existing
  // synchronization review can choose the absolute value later.
  if (!b && local.saved === remote.saved) return result(local.reservationState != null ? local : remote, local.reservationState != null ? l : r);
  return { ...result(local,l), conflict: local.saved !== remote.saved ? { queda:local.saved, descartado:remote.saved } : null };
}
