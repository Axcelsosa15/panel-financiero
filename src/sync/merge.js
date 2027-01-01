import { mergeSettingsList, readSettingRows, settingListKey } from "./settingsListsMerge.js";
import {protectDebtDeletionPaymentConflict} from "./debtDeletionGuard.js";
import {protectCivilMonthConflict} from "./civilMonthGuard.js";
import { mergeSubscriptionBooks, withoutSubscriptions } from "../../server/subscriptionBookMerge.js";
import { SUBSCRIPTION_BOOK_KEY } from "../../server/subscriptionBook.js";
import { readAssistedMetadata, remapAssistedMetadata, mergeAssistedMetadata } from "../../server/assistedMetadata.js";
import { partialTxnIds, remapPartialLinks, mergePartialLinks } from "../../server/partialPlanLinks.js";
import { assertGoalContributionIdentities, mergeGoalContributions } from "../../server/goalProgress.js";
import { mergeReservation } from "../../server/planReservations.js";
import { DEBT_ANCHOR_FIELDS, hasBalanceAnchor, sanitizeBalanceAnchor, remapObservedDebtPayments } from "../debtBalanceAnchor.js";
import { bankSyncReview } from "./bankSyncReview.js";
import { normalizarTextoHuella } from "../banco/csv.js";
import { mergeBankDirectory, normalizeBankDirectory, remapBankDirectoryAccounts } from "../../server/bankDirectory.js";
import { remapLedgerViewConflicts, remapLedgerViews } from "../../server/ledgerViewsSettings.js";
import { mergeSavedLedgerViews } from "./ledgerViewsMerge.js";
import { reconcileRecurringDraftRenames, reconcileRecurringDraftResolutions } from "./recurringRenames.js";
import { reconcileCategoryRenames } from "./categoryRenames.js";
import { occurrenceIdentity } from "../../server/recurring.js";
import { isTransfer } from "../../server/ledgerRules.js";
import { guardarChoques, leerChoques, MAX_CHOQUES } from "./choques.js";
import {mergePlanConfirmationConflicts,remapPlanConfirmationConflicts,normalizePlanConfirmationConflicts} from "../../server/planConfirmationConflicts.js";
import {remapReconciliationReviews,normalizeReviewEvents} from "../../server/reconciliationReviews.js";
import { sinPatrimonioMensual, unirPatrimonioMensual } from "../patrimonioMensual.js";
/**
 * Unión de tres vías del hogar: la base (lo último que ambos lados vieron en la
 * nube), lo de este aparato y lo de la nube.
 *
 * Reglas, por cada lista con `id` (movimientos, planes, deudas…):
 *  - Algo nuevo en un solo lado entra.
 *  - Algo borrado en un lado y sin cambios en el otro se borra.
 *  - Algo borrado en un lado pero cambiado en el otro se queda (no perder datos).
 *  - Cambiado en un solo lado: gana el cambio. Cambiado en los dos: se unen los
 *    campos y, si chocan, gana este aparato.
 *  - Mismo id nuevo en los dos lados con datos distintos: entran los dos; el de
 *    la nube recibe un id nuevo.
 * Todo lo demás (ajustes, hogar) se une campo por campo con las mismas reglas.
 *
 * Cuando un dato choca y gana este aparato, el valor de la nube se perdía sin
 * aviso. Quien pase una lista `choques` a mergeModels recibe ahí cada valor
 * descartado (ver choques.js, que lo guarda en el hogar y lo enseña).
 */

function isPlainObject(value) {
  return value != null && typeof value === "object" && !Array.isArray(value);
}

export function sameValue(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a == null || b == null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((item, index) => sameValue(item, b[index]));
  }
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(b, key) && sameValue(a[key], b[key]));
}

function isIdList(value) {
  return Array.isArray(value) && value.length > 0 && value.every((item) => isPlainObject(item) && item.id != null);
}

/** Campos que chocan sin que nadie pierda un dato, o que ya tienen su propio aviso. */
const SIN_AVISO = new Set(["sortOrder", "version", "cycleHistory", "syncConflicts", "planConfirmationConflicts", "installmentHistory", "paidTxnId", "bank", "overdueApplied"]);

function dentro(ctx, campo) {
  if (!ctx || SIN_AVISO.has(campo)) return null;
  return { ...ctx, ruta: [...(ctx.ruta || []), campo] };
}

function anotarChoque(ctx, queda, descartado) {
  if (!ctx) return;
  const { choques, lista = "", fila = null, ruta = [] } = ctx;
  choques.push({ lista, fila: fila?.id ?? null, nombre: nombreDe(fila), ruta, queda: queda ?? null, descartado: descartado ?? null });
}

function nombreDe(fila) {
  return String(fila?.name || fila?.label || fila?.debtName || fila?.firm || fila?.date || "");
}

function mergeValue(base, local, remote, ctx = null, collection = null) {
  // Goal history has immutable operation identities; don't shortcut its
  // validation even when both devices agree or one matches the base.
  if(collection==="investmentGoals"&&[base,local,remote].every(value=>value===undefined||Array.isArray(value))
    &&[base,local,remote].some(value=>value?.some(row=>Object.hasOwn(row||{},"contributions"))))
    return mergeIdList(base||[],local||[],remote||[],ctx,collection);
  if(collection==="plans"&&[base,local,remote].every(value=>value===undefined||Array.isArray(value))
    &&[base,local,remote].some(value=>value?.some(row=>row?.partialLinks!=null)))
    return mergeIdList(base||[],local||[],remote||[],ctx,collection);
  if(collection==="contributions") return mergeGoalContributions(base,local,remote);
  if (sameValue(local, remote)) return local;
  if (sameValue(local, base)) return remote;
  if (sameValue(remote, base)) return local;
  const lists = [base, local, remote].filter((value) => value !== undefined);
  if (lists.length && lists.every((value) => Array.isArray(value)) && lists.some(isIdList)
    && lists.every((value) => value.length === 0 || isIdList(value))) {
    return mergeIdList(base || [], local || [], remote || [], ctx, collection);
  }
  if (isPlainObject(local) && isPlainObject(remote)) {
    return mergeObject(isPlainObject(base) ? base : {}, local, remote, ctx);
  }
  anotarChoque(ctx, local, remote);
  return local;
}

function mergeObject(base, local, remote, ctx = null) {
  const out = {};
  const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
  for (const key of keys) {
    const inLocal = Object.prototype.hasOwnProperty.call(local, key);
    const inRemote = Object.prototype.hasOwnProperty.call(remote, key);
    if (!inLocal && !inRemote) continue;
    if (!inRemote) {
      // La nube lo quitó: se va solo si aquí no cambió.
      if (Object.prototype.hasOwnProperty.call(base, key) && sameValue(local[key], base[key])) continue;
      out[key] = local[key];
      continue;
    }
    if (!inLocal) {
      if (Object.prototype.hasOwnProperty.call(base, key) && sameValue(remote[key], base[key])) continue;
      out[key] = remote[key];
      continue;
    }
    out[key] = mergeValue(base[key], local[key], remote[key], dentro(ctx, key), key);
  }
  return out;
}

// A reference date and the observed-payment identities describe one balance
// snapshot. Field-wise merging can pair a changed balance with another
// device's confirmation date and certify a fictitious snapshot.
const debtAnchor = row => DEBT_ANCHOR_FIELDS.map(key => row?.[key]);
const debtSnapshot = row => [row?.currentBalance, ...debtAnchor(row)];
function mergeDebtSnapshot(base, local, remote, ctx) {
  const strip = row => {
    if (!row) return row;
    const rest = {...row};
    for (const key of DEBT_ANCHOR_FIELDS) delete rest[key];
    return rest;
  };
  const b = debtSnapshot(base), l = debtSnapshot(local), r = debtSnapshot(remote);
  const source = sameValue(l, r) || sameValue(r, b) ? local
    : sameValue(l, b) ? remote : null;
  // Keep the ordinary currentBalance conflict and user resolution pathway.
  const merged = mergeValue(strip(base), strip(local), strip(remote), ctx);
  // An older client can change just the balance while preserving unfamiliar
  // metadata. A new confirmation that happens to have identical metadata is
  // also safely treated as unconfirmed rather than guessing.
  const stale = base && source && source.currentBalance !== base.currentBalance
    && sameValue(debtAnchor(source), debtAnchor(base));
  for (const key of DEBT_ANCHOR_FIELDS) {
    if (source && !stale && merged.currentBalance === source.currentBalance) {
      if (Object.hasOwn(source, key)) merged[key] = source[key];
    } else {
      merged[key] = null;
    }
  }
  if ((!source || stale || merged.currentBalance !== source.currentBalance) && [base,local,remote].some(hasBalanceAnchor)) {
    merged.balanceAnchorEvidence = {unconfirmed:true};
  }
  return sanitizeBalanceAnchor(merged);
}

function byId(list) {
  const map = new Map();
  for (const item of list) map.set(String(item.id), item);
  return map;
}

function distinctNewRows(local, remote) {
  if (local.creationId && remote.creationId) return local.creationId !== remote.creationId;
  if (!local.creationId && !remote.creationId) return !sameValue(local, remote);
  // A backup or an older client can have the same row without its creation ID.
  const localFields = { ...local };
  const remoteFields = { ...remote };
  delete localFields.creationId;
  delete remoteFields.creationId;
  return !sameValue(localFields, remoteFields);
}

function mergeIdList(base, local, remote, ctx = null, collection = null) {
  const baseMap = byId(base);
  const localMap = byId(local);
  const remoteMap = byId(remote);
  const out = [];
  const reId = [];
  // Orden: el de este aparato, luego lo que solo trae la nube.
  const order = [...localMap.keys(), ...[...remoteMap.keys()].filter((id) => !localMap.has(id))];
  for (const id of order) {
    const b = baseMap.get(id);
    const l = localMap.get(id);
    const r = remoteMap.get(id);
    if(collection==="investmentGoals"&&[b,l,r].some(row=>Object.hasOwn(row||{},"contributions")))
      assertGoalContributionIdentities(b?.contributions,l?.contributions,r?.contributions);
    if (l && r) {
      if (!b && distinctNewRows(l, r)) {
        out.push(l);
        reId.push(r);
        continue;
      }
      const rowCtx = ctx && { choques: ctx.choques, lista: ctx.lista || ctx.ruta.join("."), fila: l };
      const protectedLinks=collection==="plans"&&[b,l,r].some(row=>row?.partialLinks!=null);
      const links=protectedLinks?mergePartialLinks(b?.partialLinks,l?.partialLinks,r?.partialLinks,sameValue):null;
      const withoutLinks=row=>{if(!row||!protectedLinks)return row;const rest={...row};delete rest.partialLinks;return rest;};
      const reservation = collection === "plans" ? mergeReservation(b,l,r) : null;
      if (reservation) {
        const strip = row => { const rest = { ...withoutLinks(row) }; delete rest.saved; delete rest.reservationState; return rest; };
        const { conflict, ...fields } = reservation;
        if (conflict) {
          if (!rowCtx) throw new Error("Dos dispositivos cambiaron el importe apartado sin una base común. Revisa ambos importes antes de sincronizar.");
          anotarChoque(dentro(rowCtx,"saved"),conflict.queda,conflict.descartado);
        }
        const row = { ...mergeValue(strip(b),strip(l),strip(r),rowCtx), ...fields, ...(links?{partialLinks:links}:{}) };
        if (row.section === "ingreso" && row.saved > 0) throw new Error("Un dispositivo cambió el plan a ingreso y otro apartó dinero. Revisa el tipo y el importe antes de sincronizar.");
        out.push(row);
      } else if(protectedLinks){
        out.push({...mergeValue(withoutLinks(b),withoutLinks(l),withoutLinks(r),rowCtx),...(links?{partialLinks:links}:{})});
      } else if (collection==="investmentGoals"&&[b,l,r].some(row=>Object.hasOwn(row||{},"contributions"))) {
        const strip=row=>{if(!row)return row;const rest={...row};delete rest.contributions;return rest;};
        out.push({...mergeValue(strip(b),strip(l),strip(r),rowCtx),contributions:mergeGoalContributions(b?.contributions,l.contributions,r.contributions)});
      } else if (collection === "debts" && [b,l,r].some(row => row && DEBT_ANCHOR_FIELDS.some(key => Object.hasOwn(row,key)))) {
        out.push(mergeDebtSnapshot(b, l, r, rowCtx));
      } else out.push(mergeValue(b, l, r, rowCtx));
    } else if (l) {
      if (b && (sameValue(l,b)||collection==="txns"&&b.creationId==null&&l.creationId!=null&&sameValue(Object.fromEntries(Object.entries(l).filter(([key])=>key!=="creationId")),Object.fromEntries(Object.entries(b).filter(([key])=>key!=="creationId"))))) continue; // la nube lo borró (anotar identidad no resucita)
      out.push(l);
    } else if (r) {
      if (b && (sameValue(r,b)||collection==="txns"&&b.creationId==null&&r.creationId!=null&&sameValue(Object.fromEntries(Object.entries(r).filter(([key])=>key!=="creationId")),Object.fromEntries(Object.entries(b).filter(([key])=>key!=="creationId"))))) continue; // este aparato lo borró
      out.push(r);
    }
  }
  if (reId.length) {
    let max = out.reduce((top, item) => Math.max(top, Number(item.id) || 0), 0);
    for (const item of reId) out.push({ ...item, id: ++max });
  }
  return out;
}

/**
 * @param {object|null} base   lo último sincronizado (null si nunca)
 * @param {object} local       este aparato
 * @param {object} remote      la nube
 * @param {object[]} [choques] recibe los valores de la nube que se descartaron
 */
export function mergeModels(base, local, remote, choques = null) {
  // Validate the subscription book before the generic merge can select one
  // device's incompatible history. No finance result or other conflict is
  // computed until the subscription evidence itself can be preserved.
  const subscriptions=mergeSubscriptionBooks(base?.settings,local?.settings,remote?.settings);
  const [b, l, r] = [base, local, remote].map(sinPatrimonioMensual).map(withoutSubscriptions);
  const unido = unirHogares(b, l, r, choques);
  const joined = unirPatrimonioMensual(base, local, remote, unido, { nubeCambio: !sameValue(b, r), aquiCambio: !sameValue(b, l) });
  const merged=subscriptions===undefined?joined:{...joined,settings:{...joined.settings,[SUBSCRIPTION_BOOK_KEY]:subscriptions}};
  protectDebtDeletionPaymentConflict(base,local,remote,merged);
  protectCivilMonthConflict(base,local,remote,merged);
  // Fast paths may bypass mergeDebtSnapshot for a one-sided edit. A bound
  // amount must still match the resulting debt, including old-client rows.
  return Array.isArray(merged.debts) && merged.debts.some(hasBalanceAnchor)
    ? {...merged,debts:merged.debts.map(sanitizeBalanceAnchor)} : merged;
}

/** Preserve dependent references whenever a record's numeric ID changes. */
function remapRows(model, key, moves, foreignKey, collections) {
  if (!moves.size) return model;
  let result = { ...model, [key]: (model[key] || []).map((row) => moves.has(String(row.id)) ? { ...row, id: moves.get(String(row.id)) } : row) };
  if ((key === "txns" || key === "manualPayments") && Array.isArray(model.debts) && model.debts.some(hasBalanceAnchor)) {
    result={...result,debts:remapObservedDebtPayments(model,key,moves)};
  }
  if((key==="txns"||key==="plans")&&result.settings?.planConfirmationConflicts)result={...result,settings:{...result.settings,planConfirmationConflicts:remapPlanConfirmationConflicts(result.settings.planConfirmationConflicts,key==="txns"?moves:new Map(),key==="plans"?moves:new Map())}};
  if (["txns","months","accounts"].includes(key) && result.settings?.reconciliationReviews) {
    result={...result,settings:{...result.settings,reconciliationReviews:remapReconciliationReviews(result.settings.reconciliationReviews,{[key]:moves})}};
  }
  if (key === "accounts" && result.settings?.bankDirectory != null) result={...result,settings:{...result.settings,bankDirectory:remapBankDirectoryAccounts(result.settings.bankDirectory,moves)}};
  if (key === "accounts" && Array.isArray(result.settings?.topes)) {
    // The suggested debit account is a reference too. Do not leave a
    // category pointing at the other device's coincident numeric account.
    result={...result,settings:{...result.settings,topes:result.settings.topes.map(row=>
      row?.cuentaId != null && moves.has(String(row.cuentaId))
        ? {...row,cuentaId:moves.get(String(row.cuentaId))} : row)}};
  }
  if ((key === "accounts" || key === "months") && result.settings?.ledgerViews) {
    result={...result,settings:{...result.settings,ledgerViews:remapLedgerViews(result.settings.ledgerViews,{[key]:moves})}};
  }
  if ((key === "accounts" || key === "months") && result.settings?.syncConflicts) result={...result,settings:{...result.settings,syncConflicts:remapLedgerViewConflicts(result.settings.syncConflicts,{[key]:moves})}};
  if ((key==="txns"||key==="accounts")&&result.settings?.assistedPlanning)result={...result,settings:{...result.settings,assistedPlanning:remapAssistedMetadata(result.settings.assistedPlanning,key,moves)}};
  if ((key==="txns"||key==="accounts")&&Array.isArray(result.plans))result={...result,plans:result.plans.map(row=>remapPartialLinks(row,moves,key==="txns"?"txnId":"accountId"))};
  if (key === "txns" && Array.isArray(result.recurringDrafts)) {
    result = {...result, recurringDrafts: result.recurringDrafts.map(row =>
      moves.has(String(row.txnId)) ? {...row, txnId: moves.get(String(row.txnId))} : row)};
  }
  for (const collection of collections) {
    if (!Array.isArray(result[collection])) continue;
    result[collection] = result[collection].map((row) => moves.has(String(row[foreignKey])) ? { ...row, [foreignKey]: moves.get(String(row[foreignKey])) } : row);
  }
  return result;
}

/** Older imports did not know goal history/pause; omitting the fields is
 * not an explicit clear. Recover them only for a stable matching goal
 * identity, never for a reused numeric ID. New edits remove history entries
 * explicitly, retaining [] even when the last entry is removed. */
function retainOmittedGoalMetadata(base,model){
  const older=byId(base.investmentGoals||[]);
  if(!Array.isArray(model.investmentGoals))return model;
  let changed=false;
  const rows=model.investmentGoals.map(row=>{
    const previous=older.get(String(row.id));
    if(!previous || !row.creationId || row.creationId!==previous.creationId)return row;
    const fields={};
    for(const key of ["paused","contributions"])if(Object.hasOwn(previous,key)&&!Object.hasOwn(row,key))fields[key]=previous[key];
    if(!Object.keys(fields).length)return row;
    changed=true;return {...row,...fields};
  });
  return changed?{...model,investmentGoals:rows}:model;
}

function unirHogares(base, local, remote, choques) {
  let common = isPlainObject(base) ? base : {};
  // Un id nuevo puede coincidir entre aparatos sin conexión. Renombrar la
  // fila remota ANTES de unir listas conserva también sus relaciones.
  let incoming = remote;
  const specs = /** @type {[string, string|null, string[]][]} */ ([
    ["months", "monthId", ["txns", "recurringDrafts"]],
    ["accounts", "accountId", ["txns", "plans", "debts", "recurring", "recurringDrafts"]],
    ["txns", "paidTxnId", ["plans"]],
    ["plans", null, []],
    ["recurring", "recurringId", ["recurringDrafts"]],
    ["recurringDrafts", null, []],
    ["manualPayments", null, []],
    ["investmentAccounts", "investmentAccountId", ["investments", "investmentGoals"]],
    ["investments", null, []],
    ["investmentGoals", "investmentGoalId", ["plans"]],
    ["savings", null, []],
    ["propEvals", null, []],
  ]);
  for (const [key, foreignKey, collections] of specs) {
    let shared = byId(common[key] || []);
    const here = byId(local[key] || []);
    const rows = incoming[key] || [];
    const moves = new Map();
    const alignedIds = new Set();
    let max = Math.max(0, ...[...here.values(), ...rows, ...shared.values()].map((r) => Number(r.id) || 0));
    const tracksCreation = ["accounts","txns","plans","manualPayments","investmentAccounts","investments","investmentGoals","savings","propEvals","recurring","recurringDrafts"].includes(String(key));
    if (tracksCreation) {
      // A stale base reference may now be used by a different local record.
      // Move the shared row (and its relationships) to its current local
      // identity, or a free ID when the original is absent on this device.
      // This keeps a deletion a deletion rather than a change to another row.
      const hereByCreation = new Map([...here].filter(([,row])=>row.creationId).map(([id,row])=>[row.creationId,id]));
      const baseMoves = new Map(), baseAligned = new Set();
      for (const [id,row] of shared) {
        const target = hereByCreation.get(row.creationId);
        if (target != null && target !== id && !baseAligned.has(target)) {
          baseMoves.set(id,Number(target));
          baseAligned.add(target);
        }
      }
      for (const [id,row] of shared) {
        if (baseMoves.has(id)) continue;
        const hereIdentity = here.get(id)?.creationId;
        if (baseAligned.has(id) || (row.creationId && hereIdentity && row.creationId !== hereIdentity)) baseMoves.set(id,++max);
      }
      common = remapRows(common,key,baseMoves,foreignKey,collections);
      shared = byId(common[key]||[]);
      const localIds = new Map();
      for (const [id, row] of shared) {
        if (row.creationId && !here.has(id)) localIds.set(row.creationId, id);
      }
      for (const [id, row] of here) {
        if (row.creationId) localIds.set(row.creationId, id);
      }
      // A previous merge on the other device may have changed its numeric
      // reference. Match the original operation before merging edits or deletions.
      for (const row of rows) {
        const id = String(row.id);
        const localId = localIds.get(row.creationId);
        if (localId != null && localId !== id && !alignedIds.has(localId)) {
          moves.set(id, Number(localId));
          alignedIds.add(localId);
        }
      }
    }
    for (const row of rows) {
      const id = String(row.id);
      if (moves.has(id)) continue;
      // An already shared ID can now belong to a different operation after
      // a previous rekey on the other device. The original may have been
      // deleted remotely, so no aligned row remains to trigger the rekey.
      // Never combine fields of separately created records by numeric ID.
      const existingIdentity=here.get(id)?.creationId||shared.get(id)?.creationId;
      const identityCollision=tracksCreation&&existingIdentity&&row.creationId&&existingIdentity!==row.creationId;
      if (alignedIds.has(id) || identityCollision || (!shared.has(id) && here.has(id) && distinctNewRows(here.get(id), row))) {
        moves.set(id, ++max);
      }
    }
    incoming = remapRows(incoming, key, moves, foreignKey, collections);
  }
  local = retainOmittedGoalMetadata(common,local);
  incoming = retainOmittedGoalMetadata(common,incoming);
  common = alignSharedTransferGroups(common, local, incoming);
  incoming = separateTransferGroups(common, local, incoming);
  // Directory rows are keyed by opaque string IDs/account IDs and carry
  // relationships; the generic numeric-ID merge cannot safely union them.
  const directoryPresent=[common,local,incoming].some(model=>model.settings?.bankDirectory!=null);
  const viewsPresent=[common,local,incoming].some(model=>model.settings?.ledgerViews!=null);
  const assistedPresent=[common,local,incoming].some(model=>model.settings?.assistedPlanning!=null);
  const listMerges=["reglas","topes"].map(kind=>({kind,result:mergeSettingsList(kind,common.settings?.[kind],local.settings?.[kind],incoming.settings?.[kind],sameValue)})).filter(item=>item.result!==null);
  const strip=model=>{const settings={...model.settings};if(directoryPresent)delete settings.bankDirectory;if(viewsPresent)delete settings.ledgerViews;if(assistedPresent)delete settings.assistedPlanning;for(const {kind} of listMerges)delete settings[kind];return {...model,settings};};
  let mergedModel=directoryPresent||viewsPresent||assistedPresent||listMerges.length ? mergeObject(strip(common),strip(local),strip(incoming),choques&&{choques}) : mergeObject(common,local,incoming,choques&&{choques});
  const listNotices=[];
  for(const {kind,result:{value,notices}} of listMerges){
    mergedModel={...mergedModel,settings:{...mergedModel.settings,[kind]:value}};
    listNotices.push(...notices);
  }
  if(assistedPresent){
    const assistedPlanning=mergeAssistedMetadata(common.settings?.assistedPlanning,local.settings?.assistedPlanning,incoming.settings?.assistedPlanning,sameValue);
    if(assistedPlanning)mergedModel={...mergedModel,settings:{...mergedModel.settings,assistedPlanning}};
  }
  let viewNotices=[];
  if(viewsPresent){
    const {views,notices}=mergeSavedLedgerViews(common.settings?.ledgerViews,local.settings?.ledgerViews,incoming.settings?.ledgerViews,sameValue);
    if(views)mergedModel={...mergedModel,settings:{...mergedModel.settings,ledgerViews:views}};
    viewNotices=notices;
  }
  if(directoryPresent) {
    const {directory,alternate}=mergeBankDirectory(common.settings?.bankDirectory,local.settings?.bankDirectory,incoming.settings?.bankDirectory);
    mergedModel={...mergedModel,settings:{...mergedModel.settings,bankDirectory:directory}};
    // A concurrent metadata edit can depend on an account deleted on the
    // other device. Keep the existing account to preserve the relationship.
    const refs=[...directory.assignments,...directory.cards,...(alternate?[...alternate.assignments,...alternate.cards]:[])];
    const accountRows=new Map([...(incoming.accounts||[]),...(local.accounts||[])].map(row=>[row.id,row]));
    const known=new Set((mergedModel.accounts||[]).map(row=>row.id));
    for(const ref of refs) if(!known.has(ref.accountId)&&accountRows.has(ref.accountId)){
      mergedModel={...mergedModel,accounts:[...(mergedModel.accounts||[]),accountRows.get(ref.accountId)]};known.add(ref.accountId);
    }
    normalizeBankDirectory(directory,mergedModel.accounts||[]);
    if(alternate) {
      normalizeBankDirectory(alternate,mergedModel.accounts||[]);
      const conflict={lista:"",fila:null,nombre:"Mapa bancario",ruta:["settings","bankDirectory"],queda:directory,descartado:alternate};
      if(choques)choques.push(conflict);else mergedModel=guardarChoques(mergedModel,[conflict]);
    }
  }
  mergedModel = reconcileRecurringDraftRenames(common, local, incoming, mergedModel);
  mergedModel = reconcileRecurringDraftResolutions(common, local, incoming, mergedModel,choques);
  mergedModel = reconcileCategoryRenames(common, local, incoming, mergedModel);
  // Do not leave a notice that can no longer identify its chosen row after
  // a concurrent category rename. Keep both device copies rather than
  // overwrite a limit tied to a changed identity.
  for(const notice of listNotices){
    const kind=notice.lista.slice("settings.".length);
    const chosen=readSettingRows(kind,mergedModel.settings?.[kind]).find(row=>settingListKey(kind,row)===notice.ruta[0])??null;
    if(!sameValue(chosen,notice.queda??null))throw new Error("Un cambio de categoría coincide con un ajuste modificado. Se conservaron ambas copias sin unir.");
  }

  let merged = dedupeBankRows(common, dedupeMonths(preserveReferencedParents(mergedModel, local, incoming,listNotices.filter(n=>n.lista==="settings.topes").flatMap(n=>[n.queda?.cuentaId,n.descartado?.cuentaId])),viewNotices));
  if(listNotices.length && listNotices.length+viewNotices.length+(choques?.length||0)+leerChoques(merged.settings).length>MAX_CHOQUES)
    throw new Error("Hay demasiados ajustes en conflicto para conservar sus alternativas. Se conservaron ambas copias sin unir.");
  if(choques)choques.push(...viewNotices,...listNotices);
  else if(viewNotices.length||listNotices.length)merged=guardarChoques(merged,[...viewNotices,...listNotices]);
  return mergePlanConfirmationConflicts(common,local,incoming,mergeCycleHistory(common, local, incoming, dedupeJournalDays(merged, choques)));
}

/**
 * A parent deletion on one offline device may conflict with a new/changed
 * dependent on the other. The ordinary merge keeps that dependent, so also
 * preserve its still-existing parent rather than hide the transaction from
 * the ledger or silently lose its account association. Never invent a row or
 * resurrect one deleted on both devices. A deleted payment transaction is
 * deliberately NOT restored for a plan; the plan becomes pending as before.
 */
export function preserveReferencedParents(merged, local, remote, alternateAccountRefs=[]) {
  let result = merged;
  for (const [parent, field, children] of [
    ["months","monthId",["txns","recurringDrafts"]],
    ["accounts","accountId",["txns","plans","debts","recurring","recurringDrafts"]],
    ["recurring","recurringId",["recurringDrafts"]],
    ["investmentAccounts","investmentAccountId",["investments","investmentGoals"]],
    ["investmentGoals","investmentGoalId",["plans"]],
  ]) {
    const rows = Array.isArray(result?.[parent]) ? result[parent] : [];
    const existing = byId(rows);
    const available = new Map([...byId(remote?.[parent] || []), ...byId(local?.[parent] || [])]);
    const missing = [];
    const refs = [];
    for (const collection of children) for (const row of Array.isArray(result?.[collection]) ? result[collection] : []) refs.push(row?.[field]);
    // A category linked on another device must not silently lose its account
    // when this device deleted the same account before seeing the link.
    if (parent === "accounts" && Array.isArray(result.settings?.topes))
      refs.push(...result.settings.topes.map(row=>row?.cuentaId));
    if(parent==="accounts")refs.push(...alternateAccountRefs);
    for (const ref of refs) {
      if (ref == null) continue;
      const id = String(ref);
      if (existing.has(id) || !available.has(id)) continue;
      const retained = available.get(id);
      missing.push(retained);
      existing.set(id, retained);
    }
    if (missing.length) result = { ...result, [parent]: [...rows, ...missing] };
  }
  return result;
}

/**
 * Un cierre del día por fecha. Si los dos aparatos cerraron el mismo día sin
 * verse, quedaban dos cierres con la misma fecha. Gana el de este aparato, como
 * en cualquier otro choque (la lista unida trae primero los de este aparato).
 */
export function dedupeJournalDays(model, choques = null) {
  if (!isPlainObject(model) || !Array.isArray(model.journal)) return model;
  const seen = new Map();
  const journal = model.journal.filter((entry) => {
    if (!isPlainObject(entry) || !entry.date) return true;
    if (seen.has(entry.date)) {
      const queda = seen.get(entry.date);
      const sinId = ({ id, ...resto }) => resto;
      if (choques && !sameValue(sinId(queda), sinId(entry))) {
        anotarChoque({ choques, lista: "journal", fila: queda }, sinId(queda), sinId(entry));
      }
      return false;
    }
    seen.set(entry.date, entry);
    return true;
  });
  return journal.length === model.journal.length ? model : { ...model, journal };
}

/**
 * El historial de cambios de cuotas no tiene ids: si cambió en los dos
 * aparatos, la unión normal se quedaba solo con el de este aparato. Aquí se
 * juntan las entradas de los dos lados, sin repetir, la más nueva primero.
 */
function mergeCycleHistory(base, local, remote, merged) {
  const mine = Array.isArray(local?.cycleHistory) ? local.cycleHistory : null;
  const theirs = Array.isArray(remote?.cycleHistory) ? remote.cycleHistory : null;
  if (!mine || !theirs || sameValue(mine, theirs)) return merged;
  const before = Array.isArray(base?.cycleHistory) ? base.cycleHistory : [];
  if (sameValue(mine, before) || sameValue(theirs, before)) return merged;
  const seen = new Set();
  const all = [...mine, ...theirs].filter((entry) => {
    const key = JSON.stringify(entry);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  all.sort((a, b) => String(b?.at || "").localeCompare(String(a?.at || "")));
  return { ...merged, cycleHistory: all.slice(0, 30) };
}

/** Grupo de transferencia -> ids de sus patas. */
function transferGroups(model) {
  const groups = new Map();
  for (const row of Array.isArray(model?.txns) ? model.txns : []) {
    if (!isPlainObject(row) || row.transferGroupId == null) continue;
    const key = String(row.transferGroupId);
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key).add(String(row.id));
  }
  return groups;
}

/**
 * Dos aparatos pueden crear cada uno una transferencia nueva con el mismo
 * número de grupo antes de sincronizar. Unidas, las cuatro patas quedarían en
 * un grupo y borrar o editar una tocaría la otra. Si un grupo nuevo de la nube
 * choca con uno de este aparato que tiene otras patas, el de la nube recibe un
 * número nuevo.
 */
function transferIdentities(model) {
  // Only complete groups have an immutable identity. Legacy rows and broken
  // groups are never guessed from amount, accounts, names or dates.
  const groups = new Map();
  for (const row of Array.isArray(model?.txns) ? model.txns : []) {
    if (!isPlainObject(row) || row.transferGroupId == null) continue;
    const key = String(row.transferGroupId);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const tokens = new Map();
  for (const [key, rows] of groups) {
    if (rows.length !== 2 || !rows.some(t => t.transferLeg === "in") || !rows.some(t => t.transferLeg === "out")) continue;
    const ids = rows.map(t => t.creationId);
    if (ids.every(id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id)) && ids[0] !== ids[1]) {
      tokens.set(key, ids.sort().join(":"));
    }
  }
  return tokens;
}

/** Align the shared group identity to the local numeric namespace too. */
function alignSharedTransferGroups(base, local, remote) {
  const shared = transferGroups(base), here = transferGroups(local);
  const sharedTokens = transferIdentities(base), hereTokens = transferIdentities(local);
  const byToken = new Map([...hereTokens].map(([key, token])=>[token,key]));
  const targetIds = new Set(), moves = new Map();
  let max = Math.max(0,...[...shared.keys(),...here.keys(),...transferGroups(remote).keys()].map(key=>Number(key)||0));
  for (const [key, token] of sharedTokens) {
    const target = byToken.get(token);
    if (target != null && target !== key && !targetIds.has(target)) {
      moves.set(key,Number(target));
      targetIds.add(target);
    }
  }
  for (const [key, token] of sharedTokens) {
    if (moves.has(key)) continue;
    if (targetIds.has(key) || (hereTokens.has(key) && hereTokens.get(key)!==token)) moves.set(key,++max);
  }
  return remapTransferGroups(base,moves);
}

function remapTransferGroups(model, moves) {
  if (!moves.size) return model;
  return {
    ...model,
    txns: model.txns.map((row) => (isPlainObject(row) && moves.has(String(row.transferGroupId))
      ? { ...row, transferGroupId: moves.get(String(row.transferGroupId)) }
      : row)),
  };
}

function separateTransferGroups(base, local, remote) {
  const shared = transferGroups(base);
  const here = transferGroups(local);
  const there = transferGroups(remote);
  const sharedTokens = transferIdentities(base);
  const hereTokens = transferIdentities(local);
  const thereTokens = transferIdentities(remote);
  const target = new Map();
  for (const [key, token] of [...sharedTokens, ...hereTokens]) target.set(token, key);
  const occupied = new Set([...shared.keys(), ...here.keys(), ...there.keys()]);
  const moves = new Map();
  let max = Math.max(0, ...[...occupied].map((key) => Number(key) || 0));
  for (const [key, legs] of there) {
    const token = thereTokens.get(key);
    const match = token && target.get(token);
    // A previous sync might have renumbered both legs as well as the group.
    // Align its reference to the local/base group before merging edits/deletes.
    if (match != null) {
      if (match !== key) moves.set(key, Number(match));
      continue;
    }
    const mine = here.get(key) || shared.get(key);
    if (!mine) continue;
    const existingToken = hereTokens.get(key) || sharedTokens.get(key);
    if (!(token && existingToken && token !== existingToken)) {
      if (shared.has(key) || [...legs].some(id => mine.has(id))) continue;
    }
    // Another independent group occupies the same number. Make room even
    // if it was the original base group's ID on the device that last merged.
    while (occupied.has(String(++max))) { /* skip used group IDs */ }
    occupied.add(String(max));
    moves.set(key, max);
  }
  return remapTransferGroups(remote,moves);
}

/**
 * Si los dos aparatos crearon el mismo mes sin internet (p. ej. el primer gasto
 * de enero en el móvil y en la computadora), quedan dos meses con la misma
 * etiqueta. Se deja el de id menor y todo lo que apuntaba al otro pasa a él.
 */
export function dedupeMonths(model,viewNotices=[]) {
  if (!isPlainObject(model) || !Array.isArray(model.months)) return model;
  const keep = new Map();
  const moved = new Map();
  for (const month of [...model.months].sort((a, b) => Number(a.id) - Number(b.id))) {
    const key = `${month.kind || "plan"}|${month.label}`;
    if (keep.has(key)) moved.set(month.id, keep.get(key));
    else keep.set(key, month.id);
  }
  if (!moved.size) return model;
  const next = { ...model, months: model.months.filter((month) => !moved.has(month.id)) };
  for (const [key, value] of Object.entries(next)) {
    if (key === "months" || !Array.isArray(value)) continue;
    if (!value.some((item) => isPlainObject(item) && moved.has(item.monthId))) continue;
    next[key] = value.map((item) => (isPlainObject(item) && moved.has(item.monthId) ? { ...item, monthId: moved.get(item.monthId) } : item));
  }
  if(next.settings?.reconciliationReviews)next.settings={...next.settings,reconciliationReviews:remapReconciliationReviews(next.settings.reconciliationReviews,{months:moved})};
  const months=new Map([...moved].map(([from,to])=>[String(from),to]));
  if (next.settings?.ledgerViews) next.settings={...next.settings,ledgerViews:remapLedgerViews(next.settings.ledgerViews,{months})};
  if(next.settings?.syncConflicts)next.settings={...next.settings,syncConflicts:remapLedgerViewConflicts(next.settings.syncConflicts,{months})};
  if(viewNotices.length)viewNotices.splice(0,viewNotices.length,...remapLedgerViewConflicts(viewNotices,{months}));
  return next;
}

/**
 * El mismo CSV importado en dos aparatos antes de sincronizar entra dos veces,
 * con ids distintos. La huella de la fila dice que es el mismo movimiento: queda
 * uno, y primero el que ya estaba en la nube. Una transferencia se va entera,
 * salvo que su otra pata traiga una fila del banco que no está en ningún otro
 * sitio: ahí quedan los dos, porque un duplicado se ve y una pérdida no.
 */
export function dedupeBankRows(base, model) {
  if (!isPlainObject(model) || !Array.isArray(model.txns)) return model;
  const before = byId(Array.isArray(base?.txns) ? base.txns : []);
  const keyOf = (row) => `${row.accountId}|${row.bank.ref}`;
  const weight = (row) => (before.has(String(row.id)) ? 0 : row.transferGroupId != null ? 1 : 2);
  const rows = model.txns.filter((row) => isPlainObject(row) && row.bank?.ref && row.accountId != null);
  // A matching statement reference proves the same bank source, not that two
  // offline users chose the same financial classification. Never silently
  // discard another destination/category or count the same source twice.
  const conflict = (first, second, reason) => {
    const error = new Error("Un movimiento del banco se registró de forma distinta en dos dispositivos. Revisa su categoría, importe, fecha y cuentas en ambos dispositivos antes de sincronizar. No se combinaron ni reemplazaron tus datos.");
    error.code = "BANK_IMPORT_CONFLICT";
    error.bankReview = bankSyncReview(model, first, second, reason);
    throw error;
  };
  const transferLegs = new Map();
  for (const row of model.txns) if (row?.transferGroupId != null) {
    const legs = transferLegs.get(row.transferGroupId) || [];
    legs.push(row); transferLegs.set(row.transferGroupId, legs);
  }
  // IDs, order and generated transfer labels are technical; the remaining
  // fields carry financial/user evidence. Bank refs on *both* legs matter.
  const evidence = (row, transfer = false) => [
    row.accountId ?? null, row.monthId ?? null, row.week ?? null, row.section ?? null,
    row.date ?? null, row.amount ?? null, transfer ? row.transferLeg ?? null : row.name ?? null,
    row.time ?? null, row.notes ?? null, row.method ?? null, row.mood ?? null, Boolean(row.paid),
    // Bank text is source metadata (not editable notes); its fingerprint
    // already ignores case and whitespace. Preserve the winning raw text.
    row.bank ? [row.bank.ref ?? null, normalizarTextoHuella(row.bank.text)] : null,
  ];
  const event = row => {
    if (row.transferGroupId == null) return JSON.stringify(["txn", evidence(row)]);
    const legs = transferLegs.get(row.transferGroupId) || [];
    const out = legs.find(t => t.transferLeg === "out"), inn = legs.find(t => t.transferLeg === "in");
    if (legs.length !== 2 || !out || !inn || out.accountId == null || inn.accountId == null ||
        out.accountId === inn.accountId || out.amount !== inn.amount || out.date !== inn.date || out.section !== "transferencia" || inn.section !== "transferencia") return null;
    return JSON.stringify(["transfer", evidence(out, true), evidence(inn, true)]);
  };
  const keep = new Map(), canonicalGroups = new Map();
  for (const row of [...rows].sort((a,b) => weight(a)-weight(b))) {
    const key = keyOf(row), previous = keep.get(key);
    const signature = event(row);
    if (previous && (row !== previous && (!signature || signature !== event(previous) ||
        (row.transferGroupId != null && row.transferGroupId === previous.transferGroupId)))) conflict(previous,row,"classification");
    if (row.transferGroupId != null && signature) {
      // Keep both statement refs on the same representative transfer group,
      // even when accounting legs from the two devices are interleaved.
      const group = canonicalGroups.get(signature) ?? row.transferGroupId;
      canonicalGroups.set(signature, group);
      for (const leg of transferLegs.get(group)) if (leg.bank?.ref && leg.accountId != null) keep.set(keyOf(leg), leg);
    } else if (!previous) keep.set(key, row);
  }
  const moved = new Map();
  const groups = new Set();
  // An explicit reconciliation decision is evidence tied to the original
  // records, not merely the bank ref. Do not discard a reviewed row or its
  // transfer partner to dedupe a file; retain it for explicit reconciliation.
  // A confirmed plan linked to an unbanked transfer leg has no equivalent ref
  // to remap to, so preserve that group as well.
  const reviewedIds = new Set([
    ...Object.values(normalizeReviewEvents(model.settings?.reconciliationReviews)).flatMap(e=>e.ids||[]),
    ...Object.values(normalizePlanConfirmationConflicts(model.settings?.planConfirmationConflicts)).flatMap(e=>e.ids),
  ]);
  const transferLinks=Object.values(readAssistedMetadata(model.settings?.assistedPlanning)?.transfers||{}).filter(r=>!r.deleted).flatMap(r=>Object.values(r.links||{}).filter(e=>!e.revoked).flatMap(e=>[e.outId,e.inId]));
  const partialIds=new Set([...(model.plans||[]).flatMap(partialTxnIds),...transferLinks]);
  const paidIds = new Set((model.plans||[]).flatMap(plan=>[plan?.paidTxnId,...partialTxnIds(plan)]).filter(id=>id!=null));
  const protectedGroups = new Set(model.txns.filter(row=>row?.transferGroupId!=null &&
    (reviewedIds.has(row.id)||((!row.bank?.ref&&paidIds.has(row.id))||partialIds.has(row.id)))).map(row=>row.transferGroupId));
  for (const row of rows) {
    const kept = keep.get(keyOf(row));
    if (kept === row || reviewedIds.has(row.id) || partialIds.has(row.id)) continue;
    const group = row.transferGroupId;
    if (protectedGroups.has(group)) continue;
    if (group != null) {
      if (kept.transferGroupId === group || rows.some((leg) => leg.transferGroupId === group && keep.get(keyOf(leg)) === leg)) continue;
      groups.add(group);
    }
    moved.set(row.id, kept.id);
  }
  const retained = model.txns.filter(row => !moved.has(row?.id) && !(row?.transferGroupId != null && groups.has(row.transferGroupId)));
  const survivingTransferRefs = new Map();
  for (const row of retained) if (row?.transferGroupId != null && row.bank?.ref && row.accountId != null) {
    const key = keyOf(row), previous = survivingTransferRefs.get(key);
    if (previous != null && previous.transferGroupId !== row.transferGroupId) conflict(previous,row,"protected");
    survivingTransferRefs.set(key, row);
  }
  if (!moved.size) return model;
  // Bank dedup is not merely a numeric rekey: a confirmed occurrence has an
  // immutable operation identity that a third offline device may still use.
  // Adopt it on a previously identity-less equivalent bank row, preserving
  // all its bank data and numeric references. Distinct existing identities or
  // two different confirmed drafts cannot safely be combined by a bank ref.
  const txnsById=byId(model.txns),rulesById=byId(model.recurring||[]);
  const targets=new Map(),confirmedByTarget=new Map(),adopted=new Map(),retainedIdentities=new Map();
  for(const row of retained)if(row.creationId){
    const ids=retainedIdentities.get(row.creationId)||[];ids.push(row.id);retainedIdentities.set(row.creationId,ids);
  }
  for(const [from,to] of moved){
    const list=targets.get(to)||[];list.push(txnsById.get(String(from)));targets.set(to,list);
  }
  for(const draft of model.recurringDrafts||[]){
    if(draft.status!=="confirmed"||draft.txnId==null)continue;
    const target=moved.get(draft.txnId)??draft.txnId;
    if(!targets.has(target))continue;
    const source=txnsById.get(String(draft.txnId)),survivor=txnsById.get(String(target));
    const previous=confirmedByTarget.get(target);
    if(previous&&previous.id!==draft.id)conflict(txnsById.get(String(previous.txnId)),source,"recurring");
    confirmedByTarget.set(target,draft);
    if(!source||!survivor||isTransfer(source)||isTransfer(survivor))continue;
    const rule=rulesById.get(String(draft.recurringId)),identity=occurrenceIdentity(rule,draft.date,"txn");
    if(!identity||source.creationId!==identity||draft.creationId!==occurrenceIdentity(rule,draft.date,"draft"))continue;
    const incompatible=[survivor,...targets.get(target)].find(row=>row?.creationId&&row.creationId!==identity);
    if(incompatible||(retainedIdentities.get(identity)||[]).some(id=>id!==survivor.id))conflict(incompatible||survivor,source,"recurring");
    if(moved.has(draft.txnId))adopted.set(target,identity);
  }
  return {
    ...model,
    txns: adopted.size?retained.map(row=>adopted.has(row.id)?{...row,creationId:adopted.get(row.id)}:row):retained,
    ...(Array.isArray(model.plans) ? { plans: model.plans.map((plan) => (moved.has(plan?.paidTxnId) ? { ...plan, paidTxnId: moved.get(plan.paidTxnId) } : plan)) } : {}),
    ...(Array.isArray(model.recurringDrafts) ? { recurringDrafts: model.recurringDrafts.map(draft =>
      moved.has(draft?.txnId) ? {...draft,txnId:moved.get(draft.txnId)} : draft) } : {}),
  };
}

/** Cuántas cosas trae un hogar, para que la persona elija con números. */
export function modelCounts(model) {
  const count = (key) => (Array.isArray(model?.[key]) ? model[key].length : 0);
  return { movimientos: count("txns"), planes: count("plans"), deudas: count("debts"), cuentas: count("accounts") };
}
