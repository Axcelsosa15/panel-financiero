/**
 * De qué fila del banco salió un movimiento: `bank: { ref, text }` (ADR-005).
 * `ref` es la huella de la fila; `text`, su descripción sin números largos.
 * El que no viene del banco no lleva el campo.
 */
const REF = /^b1:[0-9a-f]{1,14}:\d{1,4}$/;
export const BANK_TEXT_MAX = 80;

/** Lo guardado, o null si no tiene la forma esperada. */
export function leerBank(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !REF.test(value.ref)) return null;
  return { ref: value.ref, text: String(value.text ?? "").slice(0, BANK_TEXT_MAX) };
}
