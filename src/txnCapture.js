import { dayKey } from "./dayClock.js";

// Hora de pared local: preserva la fecha contable, sin convertirla a UTC.
export function localTime(now = new Date()) {
  return [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
}

/**
 * Hora con la que se guarda un alta (PF-AUDIT-039). Si la persona escribió la
 * hora, esa manda. Si no, un movimiento de hoy lleva la hora del momento de
 * guardar, no la de cuando se abrió la pantalla; otro día, la que haya (vacía
 * por defecto).
 */
export function horaParaGuardar({ time, horaTocada, date, today, now = new Date() }) {
  if (horaTocada) return time || "";
  return date && date === today ? localTime(now) : (time || "");
}

/**
 * Fecha con la que se guarda un alta cuando el formulario quedó abierto pasada
 * la medianoche. Si la persona eligió la fecha, esa manda. Si la fecha es la
 * que puso el formulario por ser «hoy» al abrirse y el reloj ya está en otro
 * día, el alta va al día de ahora, siempre que ese día quepa donde se está
 * agregando (`cabe`, p. ej. la misma semana); si no cabe, se queda la fecha
 * que se ve en pantalla.
 * @param {{ date: string, fechaTocada: boolean, hoyAlAbrir: string, now?: Date, cabe?: (dia: string) => boolean }} args
 */
export function fechaParaGuardar({ date, fechaTocada, hoyAlAbrir, now = new Date(), cabe = () => true }) {
  if (fechaTocada || !date || !hoyAlAbrir || date !== hoyAlAbrir) return date || "";
  const ahora = dayKey(now);
  if (ahora <= date) return date;
  return cabe(ahora) ? ahora : date;
}

export const accountKindLabels = { banco: "Banco", tarjeta: "Tarjeta de crédito", efectivo: "Efectivo", otro: "Otra cuenta" };
export const blankAccount = () => ({ accountId: "", newAccount: null });
export function accountBody(choice) {
  return choice.newAccount ? { newAccount: choice.newAccount } : { accountId: choice.accountId === "" ? null : Number(choice.accountId) };
}
