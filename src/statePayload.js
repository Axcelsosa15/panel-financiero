/**
 * ¿La respuesta de una acción es un estado completo del panel?
 *
 * save() adopta lo que devuelve la acción en vez de volver a pedir el estado,
 * así que hace falta comprobarlo por forma y no por confianza: una acción que
 * devuelva otra cosa tiene que provocar una recarga, nunca dejar el panel con
 * medio estado.
 *
 * Las claves son las que compute() produce siempre, verificadas contra su
 * salida real en server/verify-save-contract.js. Ojo: `months` es un objeto
 * { plan, history } y `ledger` es un array; comprobarlo al revés hace que esto
 * devuelva siempre false y que la optimización no haga nada sin avisar.
 */
export function isStatePayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (typeof value.today !== "string") return false;
  if (!Array.isArray(value.ledger)) return false;
  for (const key of ["dashboard", "debts", "budget", "simulator", "months"]) {
    const part = value[key];
    if (!part || typeof part !== "object" || Array.isArray(part)) return false;
  }
  return Array.isArray(value.months.plan) && Array.isArray(value.debts.rows);
}
