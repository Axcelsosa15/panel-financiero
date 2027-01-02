/**
 * Dos nombres de categoría son el mismo si solo cambian espacios o mayúsculas
 * (PF-AUDIT-100). Lo usan el navegador y el servidor al crear y renombrar.
 */
export function mismoNombre(a, b) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}

/** A name-based reference cannot distinguish two exact category rows in one
 * group. Spelling variants and same-name rows of another group are distinct. */
export function duplicateCategoryIds(categories, group, name) {
  const ids = new Set((categories || []).filter(row => row.group === group && row.name === name).map(row => row.id));
  return ids.size > 1 ? [...ids].sort((a,b) => a-b) : [];
}

/** Derived only for the affected rows; never stored or used to merge them. */
export function categoriesWithDuplicateEvidence(categories) {
  const groups = new Map();
  for (const row of categories || []) {
    const key = JSON.stringify([row.group,row.name]);
    if (!groups.has(key)) groups.set(key,new Set());
    groups.get(key).add(row.id);
  }
  return (categories || []).map(row => {
    const ids = groups.get(JSON.stringify([row.group,row.name]));
    if(ids.size > 1) return { ...row, duplicateCategoryIds:[...ids].sort((a,b)=>a-b) };
    if(Object.hasOwn(row,"duplicateCategoryIds")){
      const clean={...row};delete clean.duplicateCategoryIds;return clean;
    }
    return row;
  });
}

export const duplicateCategoryRenameMessage = "Hay categorías iguales. Revisa ambas en Categorías; no se movió ningún registro.";
