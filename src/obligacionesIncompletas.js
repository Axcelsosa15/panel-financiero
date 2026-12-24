/**
 * Inventory of incomplete obligations. Reads the owners of the data rather
 * than Próximos, whose time window necessarily excludes undated items.
 * It does not create a bill, alter a date, or count a balance/payment.
 */
const known = value => value != null && typeof value !== "boolean" && !(typeof value === "string" && !value.trim()) && Number.isFinite(Number(value));
const numberOrNull = value => known(value) ? Number(value) : null;
const dateKnown = date => typeof date === "string" && /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
const rowsOf = value => Array.isArray(value) ? value.filter(row => row && typeof row === "object") : [];
const hasDate = row => dateKnown(row.nextDue) || rowsOf(row.plan?.parts).some(part => dateKnown(part.date));

export function obligacionesIncompletas(state) {
  const debts = rowsOf(state?.debts?.rows);
  const fixed = rowsOf(state?.budget?.fijo?.lines);
  // Same exact-name ownership rule as finance.js; do not treat aliases as matches.
  const debtNames = new Set(debts.map(row => row.name).filter(Boolean));
  const output = [];
  const add = (row, source, amount, balance, missing) => {
    if (missing.length) output.push({
      key: source + ":" + row.id,
      id: row.id, source, name: row.name || "Sin nombre",
      amount, balance, missing,
    });
  };
  for (const row of debts) {
    const balance = numberOrNull(row.currentBalance);
    if (balance != null && balance <= 0) continue; // certainly closed, not unknown.
    const amount = numberOrNull(row.minPayment);
    const missing = [];
    if (!String(row.name || "").trim()) missing.push("Nombre");
    if (balance == null) missing.push("Saldo de deuda");
    if (amount == null) missing.push("Pago mínimo");
    // A known $0 payment does not need a due date to make a payment.
    if (amount !== 0 && !hasDate(row)) missing.push("Fecha de pago");
    add(row, "deuda", amount, balance, missing);
  }
  for (const row of fixed) {
    if (debtNames.has(row.name)) continue;
    const amount = numberOrNull(row.monthlyAmount);
    if (amount === 0) continue;
    const missing = [];
    if (!String(row.name || "").trim()) missing.push("Nombre");
    if (amount == null) missing.push("Monto del gasto");
    if (!hasDate(row)) missing.push("Fecha de pago");
    add(row, "fijo", amount, null, missing);
  }
  return output;
}
