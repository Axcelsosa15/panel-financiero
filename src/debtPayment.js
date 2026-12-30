/**
 * Reglas de «registrar un pago de deuda», sin React, para poder probarlas.
 *
 * La decisión de fondo no es el botón, es DÓNDE escribe. El proyecto ya tenía
 * dos sitios donde cabe un pago, y usar los dos a la vez es justo lo que el
 * motor marca como `doubleCountRisk`:
 *
 *   - un movimiento del libro (sección «deuda») → entra en Mes, Día, Pagado,
 *     Estado, el ciclo que decide el atraso, el flujo del mes, el plan de
 *     Cheque y, si se elige cuenta, el saldo de esa cuenta;
 *   - un «pago suelto» → solo suma al total pagado de la deuda.
 *
 * El botón escribe UN movimiento del libro, que es el camino que llega a todas
 * partes. No toca el balance de la deuda: ese campo es del usuario y el panel
 * ya calcula el «balance después» restando lo pagado; decrementarlo aquí lo
 * contaría dos veces.
 */
import { asDate, isoDate } from "../server/finance.js";
import { AMOUNT_MAX, leerMonto } from "../server/fieldParsers.js";
import { isTransfer } from "../server/ledgerRules.js";
import { exactTransferCents, transferEvidenceLookups } from "./transferEvidence.js";

/**
 * Meses de atraso que quedan tras pagar `amount`.
 * Devuelve null cuando no hay nada que ajustar: así quien llama sabe que no
 * tiene que mandar un PATCH de más.
 */
export function mesesTrasPago(debt, amount) {
  const meses = Number(debt?.overdueMonths);
  if (!Number.isSafeInteger(meses) || meses < 1) return null;
  // Reuse the same validation as the payment form. Divide whole cents, not
  // binary dollars: 30.15 / 10.05 is 2.9999999999999996 in JavaScript.
  const minimum = leerMonto(debt?.minPayment).value;
  const payment = leerMonto(amount).value;
  if (!(minimum > 0) || !(payment > 0)) return null;
  const minimo = Math.round(minimum * 100), pagado = Math.round(payment * 100);
  const cubiertos = Math.floor(pagado / minimo);
  if (cubiertos < 1) return null;
  const quedan = Math.max(0, meses - cubiertos);
  return quedan === meses ? null : quedan;
}

/** El mes del libro que corresponde a una fecha ISO, o null si no existe. */
export function mesDeFecha(state, iso) {
  if (!fechaValida(iso)) return null;
  const date = asDate(iso);
  const months = [...(state?.months?.plan || []), ...(state?.months?.history || [])];
  return months.find((month) => month.year === date.getFullYear() && month.month === date.getMonth() + 1) || null;
}

/** Propone lo pendiente del ciclo, no el mínimo otra vez tras un pago.
 * Un pago futuro no es efectivo. «Saldo a favor» o mínimo ya cubierto dejan
 * el campo vacío: aún es posible registrar un abono voluntario distinto. */
export function montoSugerido(debt) {
  if (debt?.currentBalance != null && debt.currentBalance !== "" && Number(debt.currentBalance) <= 0) return "";
  // Nunca proponer más de lo que queda por pagar (saldo tras los pagos ya
  // anotados cuando el motor lo conoce; si no, el saldo guardado).
  const owedRaw = debt?.balanceAfter ?? debt?.currentBalance;
  const owedNumber = owedRaw == null || owedRaw === "" ? NaN : Number(owedRaw);
  const owedCents = Number.isFinite(owedNumber) ? Math.max(0, Math.round(owedNumber * 100)) : null;
  const capped = (cents) => owedCents == null ? cents : Math.min(cents, owedCents);
  if (debt?.overdue && debt.overdueAmount != null) {
    const amount = leerMonto(debt.overdueAmount).value;
    const cents = amount > 0 ? capped(Math.round(amount * 100)) : 0;
    return cents > 0 ? String(cents / 100) : "";
  }
  const minimum = leerMonto(debt?.minPayment).value;
  if (!(minimum > 0)) return "";
  // El motor asigna anticipos al ciclo correcto. Para deudas sin día de pago,
  // queda la evidencia del mes; no usamos el total registrado (incluye futuro).
  const evidence = debt?.paidInCycle ?? debt?.actualPaymentThisMonth;
  const paid = evidence == null ? 0 : leerMonto(evidence).value;
  if (paid == null) return "";
  const remaining = capped(Math.round(minimum * 100) - Math.round(paid * 100));
  return remaining > 0 ? String(remaining / 100) : "";
}

// Solo fechas civiles exactas; asDate por sí solo puede normalizar un día imposible.
function fechaValida(iso) {
  return typeof iso === "string" && /^\d{4}-\d{2}-\d{2}$/.test(iso)
    && isoDate(asDate(iso)) === iso;
}

function horaValida(time) {
  if (typeof time !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time)) return "";
  return time.length === 5 ? time + ":00" : time;
}

/**
 * La última cuenta existente usada en un pago registrado del mismo nombre y
 * sección. Deuda conserva el nombre exacto del motor; fijo usa la misma
 * comparación sin mayúsculas de Pagos fijos. No toma planes futuros ni
 * transferencias, y nunca guarda nada: el usuario confirma la sugerencia.
 * @returns {number|null} ID para un selector, o null si no hay evidencia.
 */
export function ultimaCuentaPago(state, name, section, today = state?.today) {
  if ((section !== "deuda" && section !== "fijo") || typeof name !== "string"
    || !name.trim() || !fechaValida(today)) return null;
  const key = (value) => typeof value !== "string" ? "" : section === "fijo"
    ? value.trim().toLocaleLowerCase("es") : value;
  const target = key(name);
  const accounts = Array.isArray(state?.accounts?.rows) ? state.accounts.rows : [];
  const txns = (Array.isArray(state?.ledger) ? state.ledger : [])
    .flatMap(month => Array.isArray(month?.transactions) ? month.transactions : []);
  const { accountFor, duplicateTxn } = transferEvidenceLookups(accounts, txns);
  let best = null;
  for (const txn of txns) {
    if (!txn || txn.section !== section || key(txn.name) !== target
      || isTransfer(txn) || txn.transferLeg != null || txn.transfer_leg != null
      || !fechaValida(txn.date) || txn.date > today
      || !Number.isSafeInteger(txn.id) || txn.id <= 0 || duplicateTxn(txn)) continue;
    const amount = exactTransferCents(txn.amount);
    const account = accountFor(txn);
    if (amount == null || amount <= 0 || amount > AMOUNT_MAX * 100
      || !account || !Number.isSafeInteger(account.id) || account.id <= 0) continue;
    const date = txn.date, time = horaValida(txn.time);
    const id = txn.id, accountId = account.id;
    if (!best || date > best.date || (date === best.date
      && (time > best.time || (time === best.time && id > best.id)))) {
      best = { date, time, id, accountId };
    }
  }
  return best?.accountId ?? null;
}
