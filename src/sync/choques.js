/**
 * Valores que se descartaron al unir dos aparatos.
 *
 * Si los dos cambian el mismo dato, se queda uno (merge.js). El otro se guarda
 * aquí, en `settings.syncConflicts`, hasta que la persona diga cuál vale. Va
 * dentro del hogar para que el aviso salga en los dos aparatos: quien perdió
 * el dato suele estar en el otro.
 */
import { isTransfer } from "../../server/ledgerRules.js";
import { validDate } from "../financialMap.js";
import { transferEvidenceGroups, transferEvidenceLookups, verifiedTransferPair } from "../transferEvidence.js";

export const MAX_CHOQUES = 50;

/** El mismo choque no se anota dos veces si la subida se reintenta. */
function claveDe(choque) {
  return [choque.lista, choque.fila ?? "", choque.ruta.join("/"), JSON.stringify(choque.descartado)].join("|");
}

function bienFormado(choque) {
  return Boolean(choque && typeof choque.id === "string" && typeof choque.lista === "string"
    && Array.isArray(choque.ruta) && choque.ruta.every((paso) => typeof paso === "string"));
}

export function leerChoques(settings) {
  const guardados = settings?.syncConflicts;
  return Array.isArray(guardados) ? guardados.filter(bienFormado) : [];
}

/**
 * Renombrar una categoría o una deuda cambia el nombre en todos sus
 * movimientos: son cientos de choques del mismo cambio. Basta con el primero.
 */
function sinEcos(choques) {
  const cambio = (choque) => JSON.stringify([choque.queda, choque.descartado]);
  const renombres = new Set(choques
    .filter((choque) => ["categories", "debts"].includes(choque.lista) && choque.ruta[0] === "name")
    .map(cambio));
  return choques.filter((choque) => !(["txns", "budgetLines", "manualPayments"].includes(choque.lista)
    && ["name", "debtName"].includes(choque.ruta[0]) && renombres.has(cambio(choque))));
}

/**
 * Un cambio, un aviso: las dos partes de una transferencia llevan el mismo
 * monto y fecha; cambiar la fecha ya cambia la semana; y las cuotas movidas en
 * dos aparatos tienen su propio aviso en Próximos (installmentHistory).
 */
function sinRepetidos(choques, model) {
  const txns = model.txns || [];
  const lookup = transferEvidenceLookups(model.accounts || [], txns);
  const grupos = new Map();
  // Only a verified, two-leg relationship can justify compacting duplicate
  // shared-field notices. A malformed legacy reference or duplicate identity
  // must not hide either alternative.
  for (const patas of transferEvidenceGroups(txns, isTransfer).values()) {
    const pair = verifiedTransferPair(patas, { ...lookup, validDate });
    if (pair) for (const pata of [pair.out, pair.inn]) grupos.set(pata.id, pata.transferGroupId);
  }
  const camposCompartidos = new Set(["amount", "date", "week", "time", "notes"]);
  const conFecha = new Set(choques.filter((choque) => choque.lista === "txns" && choque.ruta[0] === "date").map((choque) => choque.fila));
  const movidas = new Set(Object.values(model.settings?.installmentHistory || {}).map((cambio) => `${cambio?.source === "deuda" ? "debts" : "budgetLines"}|${cambio?.id}`));
  const vistos = new Set();
  return choques.filter(({ lista, fila, ruta, queda, descartado }) => {
    if (ruta[0] === "plan" && movidas.has(`${lista}|${fila}`)) return false;
    if (lista !== "txns") return true;
    if (ruta[0] === "week" && conFecha.has(fila)) return false;
    if (!grupos.has(fila) || ruta.length !== 1 || !camposCompartidos.has(ruta[0])) return true;
    // Incluso en campos normalmente compartidos, dos valores descartados
    // diferentes son evidencia distinta y no deben desaparecer.
    const clave = JSON.stringify([grupos.get(fila), ruta, queda, descartado]);
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}

/** El hogar unido con los choques nuevos apuntados. Sin choques, el mismo objeto. */
export function guardarChoques(model, choques, at = new Date().toISOString()) {
  const nuevos = sinRepetidos(sinEcos(choques), model).map((choque) => ({ id: claveDe(choque), at, ...choque }));
  if (!nuevos.length) return model;
  const todos = new Map([...nuevos, ...leerChoques(model.settings)].map((choque) => [choque.id, choque]));
  return { ...model, settings: { ...model.settings, syncConflicts: [...todos.values()].slice(0, MAX_CHOQUES) } };
}

export function quitarChoque(model, id) {
  const quedan = leerChoques(model.settings).filter((choque) => choque.id !== id);
  if (quedan.length) model.settings.syncConflicts = quedan;
  else delete model.settings.syncConflicts;
}

/** Pone el valor en su sitio dentro de la fila (o de los ajustes). */
export function ponerValor(raiz, ruta, valor) {
  const pasos = [...ruta];
  const ultimo = pasos.pop();
  let destino = raiz;
  for (const paso of pasos) {
    if (!destino || typeof destino !== "object" || !Object.hasOwn(destino, paso)) return false;
    destino = destino[paso];
  }
  if (!destino || typeof destino !== "object" || ultimo === "__proto__") return false;
  destino[ultimo] = valor;
  return true;
}
