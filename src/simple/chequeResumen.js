/**
 * Cheque › «Este cheque va así»: una frase con el mismo cálculo de
 * planPaycheck (src/paycheck.js). No calcula nada nuevo: solo lee lo que ya
 * devolvió el plan y lo que escribiste en el escenario.
 *
 * Nunca lanza. Si el plan trae error, devuelve null (la página ya muestra
 * el error en el número grande).
 */

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/**
 * @param plan  resultado de planPaycheck(state, input)
 * @param input escenario (cash, payday, essentials, extra, floor)
 * @param fmt   formato de dinero (usd de Cheque.jsx)
 * @param day   formato de fecha corta
 */
export function resumenCheque(plan, input, fmt = (v) => String(v), day = (v) => String(v)) {
  if (!plan || plan.error) return null;
  const gastos = num(input?.essentials) + num(input?.extra);
  const cobro = input?.payday ? `Hasta el ${day(input.payday)}` : "Hasta el cobro";
  const partes = [`Tienes ${fmt(num(input?.cash))} hoy.`];
  partes.push(`${cobro} salen ${fmt(num(plan.due))} en vencimientos y ${fmt(gastos)} en gastos y pago extra, y guardas ${fmt(num(input?.floor))}.`);
  partes.push(num(plan.shortfall) > 0
    ? `Te faltan ${fmt(num(plan.shortfall))} para cubrirlo.`
    : `Te quedan ${fmt(num(plan.available))} para gastar.`);
  if (num(plan.nextDeposit) > 0) partes.push(`Ese día entra tu cheque de ${fmt(num(plan.nextDeposit))}.`);
  return partes.join(" ");
}
