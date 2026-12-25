/**
 * Hábitos de gasto para las tarjetas de Hoy («En qué se va el mes» y «A qué
 * hora gastas»). Solo cuentan lo que ya está anotado; no guardan nada.
 */
import { FRANJAS } from "./conducta.js";

const cents = (value) => Math.round(value * 100) / 100;
const monto = (txn) => (typeof txn?.amount === "number" && Number.isFinite(txn.amount) && txn.amount > 0 ? txn.amount : 0);

/** Lo que sale y ya no es tuyo: fijos, variables y pagos de deuda. El ahorro sigue siendo tuyo. */
const SALE = new Set(["fijo", "variable", "deuda"]);

/**
 * Las 3 categorías en que más se fue el dinero (el nombre del movimiento es su categoría).
 * null si no hubo salidas.
 */
export function enQueSeVa(moves, cuantas = 3) {
  const porNombre = new Map();
  let total = 0;
  let veces = 0;
  for (const txn of Array.isArray(moves) ? moves : []) {
    const amount = monto(txn);
    if (!amount || !SALE.has(txn?.section)) continue;
    const label = String(txn.name || "").trim() || "Sin categoría";
    const row = porNombre.get(label) || { label, monto: 0, veces: 0 };
    row.monto += amount;
    row.veces += 1;
    porNombre.set(label, row);
    total += amount;
    veces += 1;
  }
  if (!veces) return null;
  total = cents(total);
  const ordenadas = [...porNombre.values()]
    .map((row) => ({ ...row, monto: cents(row.monto) }))
    .sort((a, b) => b.monto - a.monto || b.veces - a.veces || a.label.localeCompare(b.label));
  const items = ordenadas.slice(0, cuantas).map((row) => ({ ...row, share: row.monto / total }));
  // Lo que más se repite, aunque sea poco dinero: ahí suele estar el gasto hormiga.
  const masVeces = [...ordenadas].sort((a, b) => b.veces - a.veces || b.monto - a.monto)[0];
  return { total, veces, items, resto: Math.max(0, ordenadas.length - items.length), masVeces };
}

const enHora = (hour) => `${hour % 12 || 12} ${hour % 24 < 12 ? "AM" : "PM"}`;

/** Las mismas partes del día que Patrones: la tarjeta enlaza ahí y deben coincidir. */
export const BLOQUES_HORA = Object.freeze(FRANJAS.map(({ id, label, from, to }) => ({
  id, label, rango: `${enHora(from)} a ${enHora(to)}`, desde: from,
})));

/** Con menos gastos con hora, uno o dos deciden el resultado: no se concluye nada. */
export const MIN_GASTOS_CON_HORA = 10;

/** Bloque del día de una hora «HH:MM[:SS]», o null si no se entiende. */
export function bloqueDeHora(time) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(time ?? ""));
  if (!match) return null;
  const hour = Number(match[1]);
  if (hour > 23 || Number(match[2]) > 59) return null;
  return [...BLOQUES_HORA].reverse().find((bloque) => hour >= bloque.desde).id;
}

/**
 * Gastos variables (los que decides en el momento) repartidos por bloque del
 * día. `top` es el bloque con más gastos; en empate, el que suma más.
 * `alcanza` dice si hay base para concluir: al menos MIN_GASTOS_CON_HORA con
 * hora, y que sean la mitad o más (los del banco llegan sin hora).
 * null si no hubo gastos variables.
 */
export function horaDeGasto(moves) {
  const bloques = BLOQUES_HORA.map((bloque) => ({ id: bloque.id, label: bloque.label, rango: bloque.rango, veces: 0, monto: 0 }));
  let total = 0;
  let sinHora = 0;
  for (const txn of Array.isArray(moves) ? moves : []) {
    const amount = monto(txn);
    if (!amount || txn?.section !== "variable") continue;
    total += 1;
    const id = bloqueDeHora(txn.time);
    if (!id) { sinHora += 1; continue; }
    const bloque = bloques.find((item) => item.id === id);
    bloque.veces += 1;
    bloque.monto += amount;
  }
  if (!total) return null;
  for (const bloque of bloques) bloque.monto = cents(bloque.monto);
  const veces = total - sinHora;
  const top = veces ? [...bloques].sort((a, b) => b.veces - a.veces || b.monto - a.monto)[0] : null;
  const alcanza = veces >= MIN_GASTOS_CON_HORA && veces >= sinHora;
  return { veces, sinHora, bloques, top, alcanza };
}
