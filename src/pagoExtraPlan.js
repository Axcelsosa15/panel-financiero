/**
 * El pago extra mensual del plan de deudas (`settings.extraPayment`) como
 * salida de efectivo. El Simulador y el encabezado de Pasivos ya cuentan con
 * ese dinero para la fecha de salida; Cheque, el pronóstico 30/60/90, Liquidez
 * y los Escenarios lo apartan aquí, el mismo día y por el mismo importe.
 *
 * Cae el día 1 de cada mes desde el que viene, mientras quede deuda (como mucho
 * 12 meses). El mes en curso no se aparta: lo que ya pagaste este mes está en
 * tus movimientos. Lo que pongas en «Pago extra hoy» de Cheque cubre el próximo
 * extra del plan hasta su importe, para no restarlo dos veces.
 */
import { asDate, isoDate, simulate } from "../server/finance.js";
import { normalizeDebtStrategy } from "../server/debtStrategy.js";

export const PAGO_EXTRA = "Pago extra a deudas";

const cents = (n) => Math.round(Number(n) * 100);
const texto = (c) => (c / 100).toFixed(2);
const known = (value) => String(value ?? "").trim() !== "" && Number.isFinite(Number(value));

/** El extra guardado en el plan, en dólares; 0 si no hay. */
export const extraDelPlan = (state) => (known(state?.settings?.extraPayment) ? Math.max(0, Number(state.settings.extraPayment)) : 0);

/** El primer mes del plan de deudas: el día 1 del mes que viene. */
export function inicioDelExtra(state) {
  const d = asDate(state?.today) || new Date();
  return new Date(d.getFullYear(), d.getMonth() + 1, 1);
}

/**
 * El pago extra como salida de efectivo: el día 1 de cada mes desde el que
 * viene, mientras quede deuda. El último mes se reserva entero, que es lo prudente.
 */
export function salidasDelExtra(state, extra, meses) {
  const c = cents(extra), base = inicioDelExtra(state);
  if (!(c > 0)) return [];
  const tope = meses == null ? 12 : Math.min(12, Math.max(0, meses));
  return Array.from({ length: tope }, (_, i) => ({ date: isoDate(new Date(base.getFullYear(), base.getMonth() + i, 1)), name: PAGO_EXTRA, amount: texto(c) }));
}

/** Meses que dura el plan con ese extra: 0 sin deuda, null si no termina. */
export function mesesDelExtra(state, extra, estrategia = normalizeDebtStrategy(state?.settings?.strategy)) {
  // Como el Simulador: arranca del saldo tras los pagos ya anotados.
  const debts = (state?.debts?.rows || []).map((debt) => (debt.owedAfterPayments != null && String(debt.currentBalance ?? "").trim() !== ""
    ? { ...debt, currentBalance: debt.owedAfterPayments } : debt));
  if (!debts.some((debt) => Number(debt.currentBalance) > 0)) return 0;
  return simulate({ debts, strategy: estrategia, extra, start: inicioDelExtra(state) }).months;
}

/**
 * Las salidas del extra en centavos, listas para el calendario de Cheque.
 * `extra` y `meses` vienen del plan guardado si no se pasan (un escenario del
 * Simulador pasa los suyos). `pagadoHoy` (centavos) es lo que Cheque ya resta
 * como «Pago extra hoy»: se descuenta de los primeros extras, nunca de más.
 * `pagadoPorMes` (mes "AAAA-MM" → centavos) es lo que ya anotaste a deudas con
 * fecha futura por encima de los mínimos: cubre el extra de ese mes.
 * @param {any} state
 * @param {{ extra?: number, meses?: number|null, pagadoHoy?: number, pagadoPorMes?: Map<string, number> }} [opciones]
 */
export function eventosDelExtra(state, { extra, meses, pagadoHoy = 0, pagadoPorMes } = {}) {
  const monto = extra === undefined ? extraDelPlan(state) : Math.max(0, Number(extra) || 0);
  if (!(cents(monto) > 0)) return [];
  const duracion = meses === undefined ? mesesDelExtra(state, monto) : meses;
  let resta = Math.max(0, Math.round(Number(pagadoHoy) || 0));
  const eventos = [];
  for (const row of salidasDelExtra(state, monto, duracion)) {
    const mes = row.date.slice(0, 7), anotado = Math.min(cents(row.amount), Math.max(0, pagadoPorMes?.get(mes) || 0));
    if (anotado) pagadoPorMes.set(mes, pagadoPorMes.get(mes) - anotado);
    const c = cents(row.amount) - anotado, usado = Math.min(resta, c);
    resta -= usado;
    if (c - usado > 0) eventos.push({ date: row.date, name: row.name, amount: c - usado });
  }
  return eventos;
}
