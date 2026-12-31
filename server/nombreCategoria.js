/**
 * Dos nombres de categoría son el mismo si solo cambian espacios o mayúsculas
 * (PF-AUDIT-100). Lo usan el navegador y el servidor al crear y renombrar.
 */
export function mismoNombre(a, b) {
  return String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
}
