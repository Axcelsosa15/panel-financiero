// Cuántas veces se usa cada nombre de categoría y qué nombres se usan sin estar en la lista.
export const CATEGORY_GROUPS = ["fijo", "variable", "ahorro", "ingreso", "metodo"];

const keyOf = (group, name) => `${group}|${String(name || "").trim().toLowerCase()}`;

export function categoryUsage(state) {
  const counts = new Map();
  const seen = new Map();
  const bump = (group, name, field) => {
    const clean = String(name || "").trim();
    if (!clean || !CATEGORY_GROUPS.includes(group)) return;
    const key = keyOf(group, clean);
    const row = counts.get(key) || { txns: 0, budget: 0 };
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
  const listed = new Set((state?.categories || []).map((category) => keyOf(category.group, category.name)));
  const missing = [...seen.entries()]
    .filter(([key]) => !listed.has(key))
    .map(([key, row]) => ({ ...row, ...counts.get(key) }))
    .sort((a, b) => b.txns + b.budget - (a.txns + a.budget) || a.name.localeCompare(b.name));
  return {
    of: (group, name) => counts.get(keyOf(group, name)) || { txns: 0, budget: 0 },
    missing,
  };
}

export function isDuplicateName(categories, group, name, exceptId = null) {
  const key = keyOf(group, name);
  return (categories || []).some((category) => category.id !== exceptId && keyOf(category.group, category.name) === key);
}
