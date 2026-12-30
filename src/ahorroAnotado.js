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

export const CLAVE_AHORRO = /^(?:[a-f0-9]{32}|id:\d+)$/;

/** Identidad estable del movimiento: su creationId, o su id si no lo tiene. */
export function claveAhorro(txn) {
  return typeof txn?.creationId === "string" && /^[a-f0-9]{32}$/.test(txn.creationId) ? txn.creationId : `id:${Number(txn?.id)}`;
}

/** Ahorro que sale de una cuenta líquida (no tarjeta, no transferencia). */
function sacaDeCuentaLiquida(txn, cuentas) {
  if (txn?.section !== "ahorro" || isTransfer(txn) || isBlank(txn.amount) || txn.accountId == null) return false;
  const cuenta = cuentas.get(txn.accountId);
  return Boolean(cuenta) && !isCardAccount(cuenta) && centsOf(num(txn.amount)) > 0;
}

const cuentasDe = (model) => new Map((Array.isArray(model?.accounts) ? model.accounts : []).map((cuenta) => [cuenta.id, cuenta]));
const hastaHoy = (txn, todayIso) => !txn.date || txn.date <= todayIso;

/** Claves que firma un saldo guardado hoy: lo anotado hasta hoy. */
export function firmaAhorros(model, todayIso) {
  const cuentas = cuentasDe(model);
  const claves = new Set();
  for (const txn of Array.isArray(model?.txns) ? model.txns : []) {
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
  const firmas = (Array.isArray(model?.savings) ? model.savings : []).map(clavesFirmadas).filter(Boolean);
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
