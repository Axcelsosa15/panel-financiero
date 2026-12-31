/**
 * Ancla del saldo confirmado de una deuda.
 * Al guardar un saldo (a mano o con «Usar este saldo») se anota la fecha y
 * las identidades de los pagos ya vistos, para no volver a restarlos.
 */
import { asDate, isoDate } from "../server/financePrimitives.js";
import { exactTransferCents } from "./transferEvidence.js";
import { accountsById, countsTowardDebtPaid, debtPaymentView } from "../server/ledgerRules.js";
import { resolveExclusions } from "../server/reconciliationReviews.js";
import { deletedDebtPaymentLookup } from "../server/deletedDebtPayments.js";

const fechaOk = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && isoDate(asDate(value)) === value;

export function hoyIso(today = new Date()) {
  return isoDate(today instanceof Date ? today : new Date());
}

export function maxId(rows) {
  let max = 0;
  for (const row of rows || []) {
    const id = Number(row?.id);
    if (Number.isSafeInteger(id) && id > max) max = id;
  }
  return max;
}

/** Identidad estable de un pago: el id solo no basta si se reutiliza. */
export function clavePago(row, kind) {
  const name = kind === "pay" ? row?.debtName : row?.name;
  return `${row?.id ?? ""}|${row?.date ?? ""}|${row?.amount ?? ""}|${name ?? ""}`;
}

// The immutable operation ID survives cloud ID remapping and same-day edits.
// Keep a name-independent legacy fingerprint only for storage formats (such
// as SQLite) that cannot carry creationId. A *new* creationId must not match it.
function creationKey(row) {
  return typeof row?.creationId === "string" && /^[a-f0-9]{32}$/.test(row.creationId)
    ? `c:${row.creationId}` : null;
}
function legacyKey(row) {
  return `v2:${row?.id ?? ""}|${row?.date ?? ""}|${row?.amount ?? ""}`;
}
export function pagoVisto(keys, row, kind) {
  const creation = creationKey(row);
  return creation ? keys.has(creation) || keys.has(clavePago(row, kind))
    : keys.has(legacyKey(row)) || keys.has(clavePago(row, kind));
}
function modernFingerprint(row) {
  const key = creationKey(row);
  return key ? `c3:${key.slice(2)}|${row.date}|${row.amount}` : null;
}
function anchorKeys(rows, name, kind, today, estimated = false) {
  return (rows || []).filter(row => fechaOk(row?.date) && row.date <= today && (kind === "pay" ? row.debtName : row.name) === name)
    .flatMap(row => [legacyKey(row), creationKey(row), estimated ? modernFingerprint(row) : null].filter(Boolean));
}

function listaClaves(value) {
  if (typeof value === "string" && value.trim()) {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return Array.isArray(value) && value.every(key => typeof key === "string" && key.length > 0)
    ? [...value] : null;
}
const idSeguro = value => Number.isSafeInteger(value) && value >= 0;

// Legacy IDs are not immutable. If an observed fingerprint no longer
// matches, the row may be an edit or a reused ID. Without a creation token
// we cannot safely treat it as a new payment.
function observedLegacyIds(keys) {
  const ids = new Set();
  for (const key of keys || []) {
    const match = /^(?:v2:)?([0-9]+)\|/.exec(key);
    if (match) ids.add(match[1]);
  }
  return ids;
}
export function pagoObservadoConflicto(anchor, row, kind) {
  if (creationKey(row)) return false;
  const keys = kind === "pay" ? anchor.payKeys : anchor.txnKeys;
  const ids = kind === "pay" ? anchor.payObservedIds : anchor.txnObservedIds;
  return Boolean(keys && ids?.has(String(row.id)) && !pagoVisto(keys, row, kind));
}
/** An estimated balance has no independent statement backing. Its observed
 * payment evidence must still exist, be eligible for this debt and retain
 * exact date/amount. SQLite strips creationId, so an exact unique legacy
 * fingerprint is the only permitted fallback for that representation. */
export function observedPaymentsIntact(anchor, rows, kind) {
  if (!anchor.estimated) return true;
  const keys = kind === "pay" ? anchor.payKeys : anchor.txnKeys;
  if (!keys) return false;
  const seen = new Map();
  const fallbacks = [];
  for (const row of rows || []) {
    const legacy = [legacyKey(row), clavePago(row,kind)].filter(key=>keys.has(key));
    const creation = creationKey(row);
    const fingerprint = modernFingerprint(row);
    const knownCreation = creation && keys.has(creation);
    if (!legacy.length && !knownCreation) continue;
    if (!legacy.length || creation && !knownCreation) return false;
    if (!fechaOk(row.date) || row.date > anchor.date || !(exactTransferCents(row.amount)>0)) return false;
    const matched = [...legacy, knownCreation ? creation : null, fingerprint && keys.has(fingerprint) ? fingerprint : null].filter(Boolean);
    for (const key of matched) {
      if (seen.has(key)) return false;
      seen.set(key,true);
    }
    if (!creation) fallbacks.push(row);
  }
  const missing = [...keys].filter(key=>!seen.has(key));
  if (missing.some(key=>!/^c(3)?:/.test(key))) return false;
  // One untagged row can cover only one missing operation. Where a paired
  // fingerprint is present, its exact date and amount must also agree.
  const missingCreation = missing.filter(key=>key.startsWith("c:"));
  const missingFingerprint = missing.filter(key=>key.startsWith("c3:"));
  for (const key of missingCreation) {
    const token = key.slice(2);
    const paired = missingFingerprint.find(value=>value.startsWith(`c3:${token}|`));
    const index = fallbacks.findIndex(row=>!paired || paired === `c3:${token}|${row.date}|${row.amount}`);
    if (index < 0) return false;
    fallbacks.splice(index,1);
  }
  return missingFingerprint.every(key=>missingCreation.includes(`c:${key.split("|")[0].slice(3)}`));
}

/** A newly recorded payment from the period already estimated has no
 * trustworthy retroactive interest allocation. Older history before the
 * actual statement is already outside the estimate; do not infer anything
 * from a late entry inside it, including the statement day. */
export function pagoRetroactivoSinEvidencia(anchor, row, kind) {
  if (!anchor.interestStart || !anchor.date || anchor.interestStart >= anchor.date
    || !fechaOk(row?.date) || row.date < anchor.interestStart || row.date >= anchor.date) return false;
  const keys = kind === "pay" ? anchor.payKeys : anchor.txnKeys;
  return !keys || !pagoVisto(keys,row,kind);
}

export function pagoPosteriorAncla(anchor, row, kind) {
  if (!fechaOk(row?.date) || row.date < anchor.date) return false;
  const keys = kind === "pay" ? anchor.payKeys : anchor.txnKeys;
  if (keys && pagoVisto(keys, row, kind)) return false;
  if (row.date > anchor.date || keys) return true;
  return Number(row.id) > (kind === "pay" ? anchor.payId : anchor.txnId);
}

export const DEBT_ANCHOR_FIELDS = ["balanceConfirmedAt", "balanceConfirmedTxnId", "balanceConfirmedPayId", "balanceConfirmedTxnKeys", "balanceConfirmedPayKeys", "balanceAnchorEvidence"];
export function hasBalanceAnchor(debt) {
  return DEBT_ANCHOR_FIELDS.some(key=>debt?.[key] != null);
}
function parseEvidence(value) {
  if (typeof value === "string") {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value;
}
/** The evidence binds one balance to its statement/estimate date plus the
 * original civil-month accrual start. An older client editing just the
 * balance cannot carry that confirmation to the new amount. A damaged or
 * unbound snapshot is kept explicitly unconfirmed, with no guessed anchor. */
export function normalizeBalanceAnchor(debt) {
  const date = debt?.balanceConfirmedAt;
  const txnId = debt?.balanceConfirmedTxnId;
  const payId = debt?.balanceConfirmedPayId;
  const txnKeys = listaClaves(debt?.balanceConfirmedTxnKeys);
  const payKeys = listaClaves(debt?.balanceConfirmedPayKeys);
  const evidence = parseEvidence(debt?.balanceAnchorEvidence);
  const balanceCents = exactTransferCents(debt?.currentBalance);
  const valid = fechaOk(date)
    && txnKeys != null && payKeys != null
    && (txnId == null || idSeguro(txnId))
    && (payId == null || idSeguro(payId))
    && balanceCents != null && balanceCents >= 0 && evidence?.balanceCents === balanceCents
    && fechaOk(evidence?.interestStart) && evidence.interestStart <= date;
  return {
    balanceConfirmedAt: valid ? date : null,
    balanceConfirmedTxnId: valid && idSeguro(txnId) ? txnId : null,
    balanceConfirmedPayId: valid && idSeguro(payId) ? payId : null,
    balanceConfirmedTxnKeys: valid ? txnKeys : null,
    balanceConfirmedPayKeys: valid ? payKeys : null,
    balanceAnchorEvidence: valid ? { balanceCents, interestStart:evidence.interestStart, ...(evidence.estimated === true || evidence.interestStart < date ? {estimated:true} : {}) } : hasBalanceAnchor(debt) ? { unconfirmed:true } : null,
  };
}
export function sanitizeBalanceAnchor(debt) {
  return hasBalanceAnchor(debt) ? { ...debt, ...normalizeBalanceAnchor(debt) } : debt;
}

/** The merge already knows which numeric row it is rekeying. Carry an
 * observed legacy fingerprint only when that exact original row is present;
 * a changed or ambiguous legacy row invalidates the statement evidence.
 * Modern immutable tokens never change, even when their fallback is rekeyed. */
export function remapObservedDebtPayments(model, key, moves) {
  const kind = key === "manualPayments" ? "pay" : "txn";
  const field = kind === "pay" ? "balanceConfirmedPayKeys" : "balanceConfirmedTxnKeys";
  const rows = Array.isArray(model?.[key]) ? model[key] : [];
  const moved = rows.filter(row=>moves.has(String(row?.id)));
  const debts = model?.debts;
  if (!moved.length || !Array.isArray(debts)) return debts;
  const counts = new Map();
  for (const row of rows) {
    const id = String(row?.id);
    counts.set(id,(counts.get(id)||0)+1);
  }
  return debts.map(debt=>{
    const anchor = leerAncla(debt);
    const keys = kind === "pay" ? anchor.payKeys : anchor.txnKeys;
    const ids = kind === "pay" ? anchor.payObservedIds : anchor.txnObservedIds;
    if (!anchor.date || !keys) return debt;
    const result = new Set(keys);
    let changed = false;
    for (const row of moved) {
      const id = String(row.id), to = moves.get(id);
      const creation = creationKey(row), knownCreation = creation && keys.has(creation);
      // An unrelated new creation can reuse an old numeric ID. It is not
      // observed just because it has the same mutable fields.
      if (creation && !knownCreation) continue;
      if (!ids.has(id)) continue;
      const oldKeys = [legacyKey(row),clavePago(row,kind)].filter(value=>keys.has(value));
      const sameDebt = (kind === "pay" ? row.debtName : row.name) === debt.name;
      if ((!knownCreation && (!sameDebt || !oldKeys.length || counts.get(id)!==1))
        || !Number.isSafeInteger(to) || to<=0 || (String(to)!==id && ids.has(String(to)))) {
        return sanitizeBalanceAnchor({...debt,balanceAnchorEvidence:{unconfirmed:true}});
      }
      if (!oldKeys.length) {
        if (anchor.estimated) return sanitizeBalanceAnchor({...debt,balanceAnchorEvidence:{unconfirmed:true}});
        continue; // independent statement, immutable identity remains valid
      }
      const next = {...row,id:to};
      for (const oldKey of oldKeys) {
        result.delete(oldKey);
        result.add(oldKey.startsWith("v2:") ? legacyKey(next) : clavePago(next,kind));
      }
      changed = true;
    }
    return changed ? {...debt,[field]:[...result]} : debt;
  });
}

/** Marca el saldo actual como confirmado hoy, con las identidades ya vistas. */
export function stampBalanceAnchor(debt, model, today = hoyIso(), interestStart = undefined) {
  if (!debt || !fechaOk(today)) return debt;
  const estimated = interestStart !== undefined;
  const accountIndex = accountsById(model.accounts);
  // PF-AUDIT-004: la misma vista de pagos que el motor; un pago con «Transferir» ya visto no se vuelve a restar.
  // PF-AUDIT-020: los pagos de una deuda ya borrada no son evidencia del saldo de la nueva.
  const deleted = deletedDebtPaymentLookup(model.settings);
  const eligible = debtPaymentView(resolveExclusions(model).effectiveTxns, { debts: model.debts, accounts: model.accounts, ignore: row=>deleted(row,"txn") })
    .filter(row=>countsTowardDebtPaid(row,accountIndex) && !deleted(row,"txn"));
  debt.balanceConfirmedAt = today;
  debt.balanceConfirmedTxnId = maxId(model?.txns);
  debt.balanceConfirmedPayId = maxId(model?.manualPayments);
  debt.balanceConfirmedTxnKeys = anchorKeys(eligible, debt.name, "txn", today, estimated);
  debt.balanceConfirmedPayKeys = anchorKeys((model?.manualPayments || []).filter(row=>!deleted(row,"pay")), debt.name, "pay", today, estimated);
  debt.balanceAnchorEvidence = { balanceCents: exactTransferCents(debt.currentBalance), interestStart:interestStart ?? today, ...(estimated ? {estimated:true} : {}) };
  Object.assign(debt, normalizeBalanceAnchor(debt));
  return debt;
}

export function leerAncla(debt) {
  const normalized = normalizeBalanceAnchor(debt);
  const txnKeys = normalized.balanceConfirmedTxnKeys ? new Set(normalized.balanceConfirmedTxnKeys) : null;
  const payKeys = normalized.balanceConfirmedPayKeys ? new Set(normalized.balanceConfirmedPayKeys) : null;
  const evidence = normalized.balanceAnchorEvidence;
  return {
    date: normalized.balanceConfirmedAt,
    interestStart: evidence && "interestStart" in evidence ? evidence.interestStart : null,
    uncertain: evidence?.unconfirmed === true,
    estimated: Boolean(evidence && "estimated" in evidence && evidence.estimated === true),
    txnId: normalized.balanceConfirmedTxnId ?? 0,
    payId: normalized.balanceConfirmedPayId ?? 0,
    txnKeys, payKeys,
    txnObservedIds: observedLegacyIds(txnKeys),
    payObservedIds: observedLegacyIds(payKeys),
  };
}
