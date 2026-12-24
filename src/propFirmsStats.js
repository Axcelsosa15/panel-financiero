/**
 * Números de Fondeo que no da el servidor: por firma, tasa de aprobación de
 * las evaluaciones que ya terminaron y pagos anotados que todavía no cuentan.
 * Igual que buildPropFirms (server/finance.js): un pago solo cuenta cuando la
 * evaluación está «Pagada».
 */
function num(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

const cents = (value) => Math.round(num(value) * 100);

/** Suma exacta en centavos. */
export const sumMoney = (rows, pick) => (rows || []).reduce((sum, row) => sum + cents(pick(row)), 0) / 100;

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
  return (rows || []).filter((row) => row.status !== "pagada" && num(row.payoutAmount) > 0);
}

/** Resumen por firma, de más gastada a menos. */
export function byFirm(rows) {
  const map = new Map();
  for (const row of rows || []) {
    const name = String(row.firmName || "").trim() || "Sin nombre";
    const key = name.toLowerCase();
    const item = map.get(key) || { name, count: 0, spent: 0, payouts: 0, activa: 0, passed: 0, quemada: 0, rows: [] };
    item.count += 1;
    item.spent += cents(row.cost);
    if (row.status === "pagada") item.payouts += cents(row.payoutAmount);
    if (row.status === "activa") item.activa += 1;
    if (row.status === "aprobada" || row.status === "pagada") item.passed += 1;
    if (row.status === "quemada") item.quemada += 1;
    item.rows.push(row);
    map.set(key, item);
  }
  return [...map.values()]
    .map(({ rows: firmRows, ...item }) => ({ ...item, spent: item.spent / 100, payouts: item.payouts / 100, net: (item.payouts - item.spent) / 100, rate: passRate(firmRows) }))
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
