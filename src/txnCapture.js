// Hora de pared local: preserva la fecha contable, sin convertirla a UTC.
export function localTime(now = new Date()) {
  return [now.getHours(), now.getMinutes(), now.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":");
}

export const accountKindLabels = { banco: "Banco", tarjeta: "Tarjeta de crédito", efectivo: "Efectivo", otro: "Otra cuenta" };
export const blankAccount = () => ({ accountId: "", newAccount: null });
export function accountBody(choice) {
  return choice.newAccount ? { newAccount: choice.newAccount } : { accountId: choice.accountId === "" ? null : Number(choice.accountId) };
}
