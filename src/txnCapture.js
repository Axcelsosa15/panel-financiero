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

export const accountKindLabels = { banco: "Banco", tarjeta: "Tarjeta de crédito", efectivo: "Efectivo", otro: "Otra cuenta" };
export const blankAccount = () => ({ accountId: "", newAccount: null });
export function accountBody(choice) {
  return choice.newAccount ? { newAccount: choice.newAccount } : { accountId: choice.accountId === "" ? null : Number(choice.accountId) };
}
