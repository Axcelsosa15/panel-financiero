/**
 * Números de Fondeo que no da el servidor: por firma, tasa de aprobación de
 * las evaluaciones que ya terminaron y pagos anotados que todavía no cuentan.
 * Igual que buildPropFirms (server/finance.js): un pago solo cuenta cuando la
 * evaluación está «Pagada», o «Quemada» después de cobrar con fecha ya pasada.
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
function civilDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10)===value ? ms : null;
}

/** Missing legacy date does not undo an explicitly recorded lifetime amount.
 * A supplied but impossible or future date cannot be presented as cash today. */
export function propDateState(iso,today) {
  if (iso == null || iso === "") return "missing";
  const a=civilDay(iso), b=civilDay(today);
  if (a == null) return "invalid";
  if (b == null) return "unknown";
  return a>b ? "future" : a===b ? "today" : "past";
}

/**
 * Una cuenta fondeada que cobró y después se quemó: está «Quemada», pero su
 * pago tiene importe y una fecha que ya pasó (hoy o antes). Ese pago ya lo
 * recibiste y la evaluación sí se aprobó (PF-AUDIT-007). Sin `today` no se
 * puede saber si la fecha ya pasó, así que no cuenta.
 */
export function cobroAntesDeQuemarse(row, today) {
  if (row?.status !== "quemada" || !((propAmountCents(row.payoutAmount) ?? 0) > 0)) return false;
  const timing = propDateState(row.payoutDate, today);
  return timing === "past" || timing === "today";
}

/** Aprobada: «Aprobada», «Pagada» o quemada después de cobrar. */
export const fueAprobada = (row, today) => row?.status === "aprobada" || row?.status === "pagada" || cobroAntesDeQuemarse(row, today);

export function propCashEvidence(rows,today=null) {
  let spent = 0, payouts = 0, missingCosts = 0, missingPayouts = 0, knownCosts = 0, knownPayouts = 0, costDates = 0, payoutDates = 0;
  const unresolved = date => today != null && ["future","invalid","unknown"].includes(propDateState(date,today));
  for (const row of rows || []) {
    const cost = propAmountCents(row.cost);
    if (unresolved(row.purchaseDate)) costDates++;
    else if (cost == null) missingCosts++;
    else { spent += cost; knownCosts++; }
    if (row.status === "pagada" || cobroAntesDeQuemarse(row, today)) {
      const payout = propAmountCents(row.payoutAmount);
      if (unresolved(row.payoutDate)) payoutDates++;
      else if (payout == null) missingPayouts++;
      else { payouts += payout; knownPayouts++; }
    }
  }
  return { spent: spent / 100, payouts: payouts / 100, net: (payouts - spent) / 100,
    missingCosts, missingPayouts, costDates, payoutDates, provisional: missingCosts + missingPayouts + costDates + payoutDates > 0,
    spentKnown: knownCosts > 0 || missingCosts + costDates === 0,
    payoutsKnown: knownPayouts > 0 || missingPayouts + payoutDates === 0,
    netKnown: knownCosts + knownPayouts > 0 || missingCosts + missingPayouts + costDates + payoutDates === 0 };
}

/** Consistent partial-data label for all Fondeo read surfaces. */
export function propEvidenceReason(evidence) {
  const amounts=evidence.missingCosts+evidence.missingPayouts>0, dates=evidence.costDates+evidence.payoutDates>0;
  return amounts && dates ? "importes y fechas por confirmar" : dates ? "fechas por confirmar" : "importes por confirmar";
}

/** Aprobadas ÷ terminadas (aprobada, pagada o quemada). null si ninguna terminó.
 * Una quemada que cobró antes cuenta como aprobada. */
export function passRate(rows, today = null) {
  let passed = 0;
  let done = 0;
  for (const row of rows || []) {
    if (fueAprobada(row, today)) { passed += 1; done += 1; }
    else if (row.status === "quemada") done += 1;
  }
  return done ? passed / done : null;
}

/** Evaluaciones con pago anotado que no cuenta porque no están marcadas «Pagada»
 * (una quemada que ya cobró sí cuenta, así que no sale aquí). */
export function unpaidPayouts(rows, today = null) {
  return (rows || []).filter((row) => row.status !== "pagada" && !cobroAntesDeQuemarse(row, today) && (propAmountCents(row.payoutAmount) ?? 0) > 0);
}

/** Resumen por firma, de más gastada a menos. */
export function byFirm(rows,today=null) {
  const map = new Map();
  for (const row of rows || []) {
    const name = String(row.firmName || "").trim() || "Sin nombre";
    const key = name.toLowerCase();
    const item = map.get(key) || { name, count: 0, activa: 0, passed: 0, quemada: 0, quemadaCobrada: 0, rows: [] };
    item.count += 1;
    if (row.status === "activa") item.activa += 1;
    if (fueAprobada(row, today)) item.passed += 1;
    if (row.status === "quemada") item.quemada += 1;
    if (cobroAntesDeQuemarse(row, today)) item.quemadaCobrada += 1;
    item.rows.push(row);
    map.set(key, item);
  }
  return [...map.values()]
    .map(({ rows: firmRows, ...item }) => ({ ...item, ...propCashEvidence(firmRows,today), rate: passRate(firmRows,today) }))
    .sort((a, b) => b.spent - a.spent || a.name.localeCompare(b.name));
}

/** Días desde la compra (para las activas). null sin fecha. */
export function daysSince(iso, today) {
  const timing=propDateState(iso,today);
  return timing === "today" || timing === "past" ? (civilDay(today)-civilDay(iso))/86400000 : null;
}
