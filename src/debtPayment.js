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
import { asDate } from "../server/finance.js";

/**
 * Meses de atraso que quedan tras pagar `amount`.
 * Devuelve null cuando no hay nada que ajustar: así quien llama sabe que no
 * tiene que mandar un PATCH de más.
 */
export function mesesTrasPago(debt, amount) {
  const meses = Number(debt?.overdueMonths);
  const minimo = Number(debt?.minPayment);
  if (!Number.isInteger(meses) || meses < 1) return null;
  if (!(minimo > 0)) return null;
  const pagado = Number(amount);
  if (!Number.isFinite(pagado) || pagado <= 0) return null;
  const cubiertos = Math.floor(pagado / minimo);
  if (cubiertos < 1) return null;
  const quedan = Math.max(0, meses - cubiertos);
  return quedan === meses ? null : quedan;
}

/** El mes del libro que corresponde a una fecha ISO, o null si no existe. */
export function mesDeFecha(state, iso) {
  const date = asDate(iso);
  if (!date) return null;
  const months = [...(state?.months?.plan || []), ...(state?.months?.history || [])];
  return months.find((month) => month.year === date.getFullYear() && month.month === date.getMonth() + 1) || null;
}

/** Lo que conviene cobrar: lo atrasado si lo hay, si no el mínimo. */
export function montoSugerido(debt) {
  if (debt?.overdue && Number(debt.overdueAmount) > 0) return String(debt.overdueAmount);
  if (Number(debt?.minPayment) > 0) return String(debt.minPayment);
  return "";
}
