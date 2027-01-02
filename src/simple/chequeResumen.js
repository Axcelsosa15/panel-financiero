/**
 * Cheque › «Este cheque va así»: una frase con el mismo cálculo de
 * planPaycheck (src/paycheck.js). No calcula nada nuevo: solo lee lo que ya
 * devolvió el plan y lo que escribiste en el escenario.
 *
 * Nunca lanza. Si el plan trae error, devuelve null (la página ya muestra
 * el error en el número grande).
 */

function exactCents(value) {
  if(typeof value!=="number"&&(typeof value!=="string"||!/^[-+]?\d+(?:\.\d{1,2})?$/.test(value.trim())))return null;
  const n=Number(value),scaled=n*100,cents=Math.round(scaled);
  return Number.isSafeInteger(cents)&&Math.abs(cents-scaled)<=1e-6?cents:null;
}

/**
 * @param plan  resultado de planPaycheck(state, input)
 * @param input escenario (cash, payday, essentials, extra, floor)
 * @param fmt   formato de dinero (usd de Cheque.jsx)
 * @param day   formato de fecha corta
 */
export function resumenCheque(plan, input, fmt = (v) => String(v), day = (v) => String(v), { provisional = Boolean(plan?.warnings?.length), manualCash = false } = {}) {
  if (!plan || plan.error) return null;
  const cash=exactCents(input?.cash), essentials=exactCents(input?.essentials), extra=exactCents(input?.extra), floor=exactCents(input?.floor);
  const due=exactCents(plan.due),available=exactCents(plan.available),shortfall=exactCents(plan.shortfall),deposit=exactCents(plan.nextDeposit);
  const values=[essentials,extra,floor,due,available,shortfall,deposit];
  if(cash==null||values.some(v=>v==null||v<0)||!Number.isSafeInteger(essentials+extra)||(available>0&&shortfall>0))
    return "Resumen del cheque por confirmar: revisa los importes del escenario.";
  const show=cents=>fmt(cents/100),gastos=essentials+extra;
  const cobro = input?.payday ? `Hasta el ${day(input.payday)}` : "Hasta el cobro";
  const partes = [manualCash ? `Simulas un saldo de ${show(cash)} hoy.` : provisional ? `El saldo registrado para este cálculo es ${show(cash)}.` : `Tienes ${show(cash)} hoy.`];
  partes.push(provisional ? `${cobro} el cálculo incluye ${show(due)} en pagos y vencimientos, ${show(gastos)} en gastos por registrar y extra y una reserva de ${show(floor)}.` : `${cobro} salen ${show(due)} en pagos y vencimientos y ${show(gastos)} en gastos por registrar y extra, y guardas ${show(floor)}.`);
  if (shortfall > 0) partes.push(manualCash ? `En esa simulación faltan ${show(shortfall)}.` : provisional ? `El faltante provisional es ${show(shortfall)}.` : `Te faltan ${show(shortfall)} para cubrirlo.`);
  else if (manualCash) partes.push(`El margen de la simulación es ${show(available)}.`);
  else if (provisional) partes.push(`El margen provisional es ${show(available)}.`);
  else partes.push(`Tu margen hasta el cobro es ${show(available)}, sin descontar pagos posteriores.`);
  if (manualCash) partes.push("No es dinero confirmado para gastar.");
  if (provisional) partes.push("Revisa las alertas antes de usar esta estimación.");
  if (deposit > 0) partes.push(`El cobro previsto es de ${show(deposit)}.`);
  return partes.join(" ");
}
