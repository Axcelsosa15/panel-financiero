/**
 * PF-AUDIT-005: un movimiento de sección «Ahorro» desde una cuenta líquida
 * resta de esa cuenta, pero el saldo de Ahorros es un número escrito a mano.
 * Hasta que reescribas ese saldo, el patrimonio sale bajo en lo ahorrado.
 *
 * No se suma solo al saldo: si luego lo reescribes ya incluiría el ahorro y
 * contaría doble. En cambio, cada vez que guardas el saldo de un ahorro se
 * firma qué movimientos de ahorro (hasta hoy) existían (`balanceTxnKeys`).
 * Lo anotado después de esa firma es «ahorro sin sumar» y sale como aviso.
 *
 * Sin ninguna firma (datos de antes de este cambio) no se sabe qué ya
 * sumaste: solo se mira el mes en curso, para no avisar por meses viejos.
 */
import { isCardAccount, isTransfer } from "../server/ledgerRules.js";
import { centsOf, num, isBlank } from "../server/financePrimitives.js";
import { resolveExclusions } from "../server/reconciliationReviews.js";

// Clave = identidad + monto en centavos: si editas el monto, la firma ya no lo cubre.
// Sin creationId (datos viejos) la identidad es fecha, cuenta y nombre, no el id,
// porque la sincronización puede renumerar los ids.
export const CLAVE_AHORRO = /^(?:[a-f0-9]{32}|f:[^\n]{0,200}):-?\d+$/;

/** Identidad estable del movimiento con su monto. */
export function claveAhorro(txn) {
  const identidad = typeof txn?.creationId === "string" && /^[a-f0-9]{32}$/.test(txn.creationId)
    ? txn.creationId
    : `f:${txn?.date ?? ""}|${txn?.accountId ?? ""}|${String(txn?.name ?? "").slice(0, 120)}`;
  return `${identidad}:${centsOf(num(txn?.amount))}`;
}

/** Ahorro que sale de una cuenta líquida (no tarjeta, no transferencia). */
function sacaDeCuentaLiquida(txn, cuentas) {
  if (txn?.section !== "ahorro" || isTransfer(txn) || isBlank(txn.amount) || txn.accountId == null) return false;
  const cuenta = cuentas.get(txn.accountId);
  return Boolean(cuenta) && !isCardAccount(cuenta) && centsOf(num(txn.amount)) > 0;
}

const cuentasDe = (model) => new Map((Array.isArray(model?.accounts) ? model.accounts : []).map((cuenta) => [cuenta.id, cuenta]));
const hastaHoy = (txn, todayIso) => !txn.date || txn.date <= todayIso;

/**
 * Claves que firma un saldo guardado hoy: lo anotado hasta hoy, con los mismos
 * movimientos que usa el patrimonio (sin los duplicados excluidos al conciliar).
 */
export function firmaAhorros(model, todayIso) {
  const cuentas = cuentasDe(model);
  const claves = new Set();
  for (const txn of resolveExclusions(model).effectiveTxns) {
    if (sacaDeCuentaLiquida(txn, cuentas) && hastaHoy(txn, todayIso)) claves.add(claveAhorro(txn));
  }
  return [...claves].sort();
}

/** Lo que una fila ya firmó, si trae firma válida. */
export function clavesFirmadas(row) {
  return Array.isArray(row?.balanceTxnKeys) ? row.balanceTxnKeys.filter((clave) => typeof clave === "string" && CLAVE_AHORRO.test(clave)) : null;
}

/**
 * Ahorro anotado hasta hoy que todavía no figura en Ahorros.
 * `sinFirma` dice que ningún saldo se ha firmado y solo se miró el mes en curso.
 */
export function ahorroSinSumar(model, txns, todayIso) {
  // Solo firma un saldo escrito: una fila sin saldo no incluye ningún ahorro.
  const firmas = (Array.isArray(model?.savings) ? model.savings : []).filter((row) => !isBlank(row?.balance)).map(clavesFirmadas).filter(Boolean);
  const sinFirma = firmas.length === 0;
  const firmadas = new Set(firmas.flat());
  const mes = String(todayIso || "").slice(0, 7);
  const cuentas = cuentasDe(model);
  let count = 0, cents = 0;
  for (const txn of Array.isArray(txns) ? txns : []) {
    if (!sacaDeCuentaLiquida(txn, cuentas)) continue;
    if (sinFirma ? !(txn.date && txn.date.slice(0, 7) === mes && txn.date <= todayIso) : !hastaHoy(txn, todayIso)) continue;
    if (firmadas.has(claveAhorro(txn))) continue;
    count += 1;
    cents += centsOf(num(txn.amount));
  }
  return { count, amount: cents / 100, sinFirma };
}
