// Cuántas veces se usa cada nombre de categoría y qué nombres se usan sin estar en la lista.
import { leerTopes } from "../server/topesSettings.js";
import { leerReglas } from "../server/reglasSettings.js";
import { leerRetos } from "../server/retosSettings.js";
import { leerLedgerViews } from "../server/ledgerViewsSettings.js";
export const CATEGORY_GROUPS = ["fijo", "variable", "ahorro", "ingreso", "metodo"];

// El uso se cuenta por nombre exacto, como empareja Presupuesto (PF-AUDIT-100):
// «comida» no suma a «Comida». Una variante de mayúsculas sale aparte, entre
// los nombres usados fuera de la lista. Repetido sí ignora mayúsculas.
const keyOf = (group, name) => `${group}|${String(name || "").trim()}`;
const sameKey = (group, name) => `${group}|${String(name || "").trim().toLowerCase()}`;
const emptyUse = () => ({ txns: 0, budget: 0, plans: 0, limits: 0, rules: 0, challenges: 0 });
export const categoryUseCount = use => use.txns + use.budget + use.plans + use.limits + use.rules + use.challenges;

export function categoryUsage(state) {
  const counts = new Map();
  const seen = new Map();
  const bump = (group, name, field) => {
    const clean = String(name || "").trim();
    if (!clean || !CATEGORY_GROUPS.includes(group)) return;
    const key = keyOf(group, clean);
    const row = counts.get(key) || emptyUse();
    row[field] += 1;
    counts.set(key, row);
    if (!seen.has(key)) seen.set(key, { group, name: clean });
  };
  for (const block of state?.ledger || []) {
    for (const txn of block?.transactions || []) {
      bump(txn.section, txn.name, "txns");
      if (txn.method) bump("metodo", txn.method, "txns");
    }
  }
  for (const group of CATEGORY_GROUPS) {
    for (const line of state?.budget?.[group]?.lines || []) bump(group, line.name, "budget");
  }
  // The category reference in a plan is not its free-text description.
  for (const plan of state?.plans?.rows || []) bump(plan.section, plan.category, "plans");
  // Count stored references rather than inferring them from spending. A
  // limit with only an account assignment also depends on its category.
  const limits = /** @type {{seccion:string,categoria:string}[]} */ (leerTopes(state?.settings?.topes) || []);
  for (const limit of limits) bump(limit.seccion, limit.categoria, "limits");
  for (const rule of leerReglas(state?.settings?.reglas) || []) bump(rule.seccion, rule.categoria, "rules");
  const challenges = /** @type {{tipo:string,seccion?:string,categoria?:string}[]} */ (leerRetos(state?.settings?.retos)?.retos || []);
  for (const challenge of challenges) if (challenge.tipo === "categoria") bump(challenge.seccion, challenge.categoria, "challenges");
  const listed = new Set((state?.categories || []).map((category) => keyOf(category.group, category.name)));
  const parecida = new Map((state?.categories || []).map((category) => [sameKey(category.group, category.name), category.name]));
  const missing = [...seen.entries()]
    .filter(([key]) => !listed.has(key))
    // Solo cambia mayúsculas de una que sí está: no se puede agregar aparte.
    .map(([key, row]) => ({ ...row, ...counts.get(key), ...(parecida.has(sameKey(row.group, row.name)) ? { variante: parecida.get(sameKey(row.group, row.name)) } : {}) }))
    .sort((a, b) => categoryUseCount(b) - categoryUseCount(a) || a.name.localeCompare(b.name));
  return {
    of: (group, name) => counts.get(keyOf(group, name)) || emptyUse(),
    missing,
  };
}

export function isDuplicateName(categories, group, name, exceptId = null) {
  const key = sameKey(group, name);
  return (categories || []).some((category) => category.id !== exceptId && sameKey(category.group, category.name) === key);
}

/**
 * Vistas guardadas de Movimientos que filtran por este método de pago
 * (PF-AUDIT-103). Borrar el método de la lista no las cambia (siguen leyendo
 * el método de cada movimiento), pero el aviso de borrar las nombra para que
 * nadie crea que se quedan vacías.
 * @returns {string[]} nombres de las vistas
 */
export function vistasConMetodo(state, name) {
  const clean = String(name || "").trim();
  if (!clean) return [];
  const literal = clean === "all" || clean === "none";
  return (leerLedgerViews(state?.settings?.ledgerViews) || [])
    .filter((view) => {
      const filter = /** @type {any} */ (view.filter);
      return filter.method === clean && (literal ? filter.methodLiteral === true : !filter.methodLiteral);
    })
    .map((view) => view.name);
}
