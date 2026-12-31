import { leerTopes, renameTopes } from "../../server/topesSettings.js";
import { leerReglas, renameReglas } from "../../server/reglasSettings.js";
import { leerRetos, renameRetoCategory } from "../../server/retosSettings.js";

const one = (model, key, id) => (model?.[key] || []).find((row) => row?.id === id);

/** Algo de la base que usaba `oldName` en `group` ya se llama `newName` en `renamer`. */
function renameEvidence(base, renamer, group, oldName, newName) {
  const byCreation = (key) => new Map((renamer[key] || []).filter((row) => row?.creationId).map((row) => [row.creationId, row]));
  const txns = byCreation("txns");
  if ((base.txns || []).some((txn) => txn?.creationId && txn.section === group && txn.name === oldName && txns.get(txn.creationId)?.name === newName)) return true;
  const plans = byCreation("plans");
  if ((base.plans || []).some((plan) => plan?.creationId && plan.section === group && plan.category === oldName && plans.get(plan.creationId)?.category === newName)) return true;
  const rules = byCreation("recurring");
  if ((base.recurring || []).some((rule) => rule?.creationId && rule.section === group && (rule.category || rule.name) === oldName
    && (rules.get(rule.creationId)?.category || rules.get(rule.creationId)?.name) === newName)) return true;
  const lines = new Map((renamer.budgetLines || []).map((line) => [line.id, line]));
  if ((base.budgetLines || []).some((line) => line.group === group && line.name === oldName
    && lines.get(line.id)?.group === group && lines.get(line.id)?.name === newName)) return true;
  const before = leerTopes(base.settings?.topes) || [], after = leerTopes(renamer.settings?.topes) || [];
  return before.some((row) => row.seccion === group && row.categoria === oldName)
    && after.some((row) => row.seccion === group && row.categoria === newName)
    && !after.some((row) => row.seccion === group && row.categoria === oldName);
}

/**
 * PF-AUDIT-033: una categoría renombrada en un aparato mientras el otro anota
 * sin conexión con el nombre viejo. Los movimientos, previstos y recurrentes se
 * ligan a la categoría por su nombre, así que la unión por fila los dejaba en
 * una categoría que ya no existe. Aplica el renombre, como `patchCategory`,
 * solo a lo que el otro aparato creó (creationId que no estaba en la base) y a
 * los topes, reglas y retos que siguen con el nombre viejo. No toca nada si el
 * nombre viejo vuelve a ser de alguna categoría de esa sección.
 * @param {any} base
 * @param {any} local
 * @param {any} remote
 * @param {any} merged
 */
export function reconcileCategoryRenames(base, local, remote, merged) {
  let result = merged;
  for (const shared of base?.categories || []) {
    if (!shared?.name || !shared.group || shared.group === "metodo") continue;
    const left = one(local, "categories", shared.id), right = one(remote, "categories", shared.id);
    const now = one(result, "categories", shared.id);
    if (!left || !right || !now || left.group !== shared.group || right.group !== shared.group || now.group !== shared.group) continue;
    const leftRenamed = left.name !== shared.name, rightRenamed = right.name !== shared.name;
    if (leftRenamed === rightRenamed) continue;
    const oldName = shared.name, newName = leftRenamed ? left.name : right.name;
    if (now.name !== newName) continue;
    const group = shared.group;
    if ((result.categories || []).some((row) => row.group === group && row.name === oldName)) continue;
    const unaware = leftRenamed ? remote : local, renamer = leftRenamed ? local : remote;
    // Borrar la categoría y crear otra en el mismo aparato puede reusar su id:
    // eso no es un renombre. Solo cuenta si algo que usaba el nombre viejo en
    // la base ya lleva el nuevo en el aparato que renombró.
    if (!renameEvidence(base, renamer, group, oldName, newName)) continue;
    const baseCreations = new Set();
    for (const key of ["txns", "plans", "recurring", "recurringDrafts"])
      for (const row of base[key] || []) if (row?.creationId) baseCreations.add(row.creationId);
    const fresh = new Set();
    for (const key of ["txns", "plans", "recurring", "recurringDrafts"])
      for (const row of unaware[key] || []) if (row?.creationId && !baseCreations.has(row.creationId)) fresh.add(row.creationId);
    const isFresh = (row) => row?.creationId && fresh.has(row.creationId);
    // Igual que patchCategory: un movimiento de otra sección con este nombre
    // también lo sigue, salvo que esa sección tenga su propio dueño del nombre
    // en el aparato que lo anotó (antes de unir, por si esa sección también
    // renombró el suyo).
    const ownName = (section) => (unaware.categories || []).some((row) => row.group === section && row.name === oldName)
      || (unaware.budgetLines || []).some((line) => line.group === section && line.name === oldName)
      || (section === "deuda" && (unaware.debts || []).some((debt) => debt.name === oldName));
    const txns = (result.txns || []).map((txn) => {
      if (!isFresh(txn) || txn.name !== oldName) return txn;
      if (txn.section === group || (txn.section !== "transferencia" && !ownName(txn.section))) return { ...txn, name: newName };
      return txn;
    });
    const plans = (result.plans || []).map((plan) => isFresh(plan) && plan.section === group && plan.category === oldName ? { ...plan, category: newName } : plan);
    const recurring = (result.recurring || []).map((rule) => {
      if (!isFresh(rule) || rule.section !== group) return rule;
      const next = { ...rule };
      if (next.category === oldName) next.category = newName;
      if (next.name === oldName) next.name = newName;
      return next.category === rule.category && next.name === rule.name ? rule : next;
    });
    const recurringDrafts = (result.recurringDrafts || []).map((draft) => isFresh(draft) && draft.section === group && draft.name === oldName ? { ...draft, name: newName } : draft);
    // Los renglones no llevan creationId: con la categoría vieja ya sin dueño,
    // un renglón con ese nombre solo puede venir del otro aparato.
    const budgetLines = (result.budgetLines || []).map((line) => {
      if (line.group !== group || line.name !== oldName) return line;
      const taken = (result.budgetLines || []).some((row) => row !== line && row.group === group && row.name === newName && (row.week ?? null) === (line.week ?? null));
      return taken ? line : { ...line, name: newName };
    });
    const settings = { ...(result.settings || {}) };
    // Solo se reescriben si tienen el nombre viejo: una lista que no se deja
    // leer se queda como llegó, no se borra en la unión.
    const topesLeidos = "topes" in settings ? leerTopes(settings.topes) : null;
    if (topesLeidos?.some((row) => row.seccion === group && row.categoria === oldName))
      settings.topes = renameTopes(topesLeidos, oldName, newName, group);
    const reglasLeidas = "reglas" in settings ? leerReglas(settings.reglas) : null;
    if (reglasLeidas?.some((row) => row.seccion === group && row.categoria === oldName))
      settings.reglas = renameReglas(reglasLeidas, oldName, newName, group);
    if (settings.retos) {
      const retos = leerRetos(settings.retos);
      if (retos) settings.retos = renameRetoCategory(retos, oldName, newName, group);
    }
    result = { ...result, txns, plans, recurring, recurringDrafts, budgetLines, settings };
  }
  return result;
}
