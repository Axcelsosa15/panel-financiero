/**
 * Números de Fondeo que no da el servidor: por firma, tasa de aprobación de
 * las evaluaciones que ya terminaron y pagos anotados que todavía no cuentan.
 * Igual que buildPropFirms (server/finance.js): un pago solo cuenta cuando la
 * evaluación está «Pagada».
 */
/** An omitted amount is not a confirmed zero. Accept legacy decimal strings
 * only if they represent a nonnegative exact number of cents. */
export function propAmountCents(value) {
  if (typeof value === "string") {
    if (!/^\d+(?:\.\d{1,2})?$/.test(value.trim())) return null;
    value = Number(value);
  }
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const scaled = value * 100, rounded = Math.round(scaled);
  return Number.isSafeInteger(rounded) && Math.abs(scaled - rounded) <= 1e-5 ? rounded : null;
}

export const sumMoney = (rows, pick) => (rows || []).reduce((sum, row) => sum + (propAmountCents(pick(row)) ?? 0), 0) / 100;

/** Known recorded subtotals, plus the fields that prevent a definitive net. */
export function propCashEvidence(rows) {
  let spent = 0, payouts = 0, missingCosts = 0, missingPayouts = 0, knownCosts = 0, knownPayouts = 0;
  for (const row of rows || []) {
    const cost = propAmountCents(row.cost);
    if (cost == null) missingCosts++;
    else { spent += cost; knownCosts++; }
    if (row.status === "pagada") {
      const payout = propAmountCents(row.payoutAmount);
      if (payout == null) missingPayouts++;
      else { payouts += payout; knownPayouts++; }
    }
  }
  return { spent: spent / 100, payouts: payouts / 100, net: (payouts - spent) / 100,
    missingCosts, missingPayouts, provisional: missingCosts + missingPayouts > 0,
    spentKnown: knownCosts > 0 || missingCosts === 0,
    payoutsKnown: knownPayouts > 0 || missingPayouts === 0,
    netKnown: knownCosts + knownPayouts > 0 || missingCosts === 0 && missingPayouts === 0 };
}

/** Aprobadas ÷ terminadas (aprobada, pagada o quemada). null si ninguna terminó. */
export function passRate(rows) {
  let passed = 0;
  let done = 0;
  for (const row of rows || []) {
    if (row.status === "aprobada" || row.status === "pagada") { passed += 1; done += 1; }
    else if (row.status === "quemada") done += 1;
  }
  return done ? passed / done : null;
}

/** Evaluaciones con pago anotado que no cuenta porque no están marcadas «Pagada». */
export function unpaidPayouts(rows) {
  return (rows || []).filter((row) => row.status !== "pagada" && (propAmountCents(row.payoutAmount) ?? 0) > 0);
}

/** Resumen por firma, de más gastada a menos. */
export function byFirm(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const name = String(row.firmName || "").trim() || "Sin nombre";
    const key = name.toLowerCase();
    const item = map.get(key) || { name, count: 0, activa: 0, passed: 0, quemada: 0, rows: [] };
    item.count += 1;
    if (row.status === "activa") item.activa += 1;
    if (row.status === "aprobada" || row.status === "pagada") item.passed += 1;
    if (row.status === "quemada") item.quemada += 1;
    item.rows.push(row);
    map.set(key, item);
  }
  return [...map.values()]
    .map(({ rows: firmRows, ...item }) => ({ ...item, ...propCashEvidence(firmRows), rate: passRate(firmRows) }))
    .sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
}

/** Días desde la compra (para las activas). null sin fecha. */
export function daysSince(iso, today) {
  if (!iso || !today) return null;
  const a = Date.parse(`${iso}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86400000));
}
