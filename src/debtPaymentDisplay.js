/** Presentación de pagos: distingue lo ejecutado, lo registrado y lo que aún
 * no tiene acreedor confirmado. Compatibilidad con estados anteriores sin
 * los campos nuevos; null explícito nunca se transforma en $0. */
import { money } from "./format.js";
import { asDate, isoDate } from "../server/finance.js";

const field = (row, actual, recorded) => Object.hasOwn(row || {}, actual) ? row[actual] : row?.[recorded];
const known = value => value != null && value !== "" && Number.isFinite(Number(value));
const cents = value => Math.round(Number(value) * 100);
export const actualMonth = row => field(row, "actualPaymentThisMonth", "paymentThisMonth");
export const actualTotal = row => field(row, "actualPaid", "totalPaid");
export const actualPercent = row => field(row, "actualPercentPaid", "percentPaid");
export const payAmbiguous = row => Boolean(row?.paymentAllocationAmbiguous || row?.recordedAllocationAmbiguous);

export function recordedGap(row, period = "total") {
  const actual = period === "month" ? actualMonth(row) : actualTotal(row);
  const recorded = period === "month" ? row?.paymentThisMonth : row?.totalPaid;
  return known(actual) && known(recorded) ? Math.max(0, cents(recorded) - cents(actual)) / 100 : null;
}

export function overdueDisplay(debts) {
  const rows = debts?.rows || [];
  const uncertain = rows.filter(row => row.overdueProvisional);
  // A displayed known subtotal cannot include a computed amount backed by a
  // modified/missing marked payment. The ledger totals remain unchanged.
  const doubtfulCents = uncertain.filter(row => row.overdue && known(row.overdueAmount))
    .reduce((sum,row) => sum + cents(row.overdueAmount),0);
  const subtotal = known(debts?.overdueTotal) ? Math.max(0,cents(debts.overdueTotal)-doubtfulCents)/100 : debts?.overdueTotal;
  const recordedUnknown = known(debts?.overdueUnknownCount) ? Number(debts.overdueUnknownCount)
    : rows.filter(row => row.overdue && !known(row.overdueAmount)).length;
  const newlyUncertain = uncertain.filter(row=>!row.previousCycleUnconfirmed&&(!row.overdue||known(row.overdueAmount))).length;
  const unknown = recordedUnknown + newlyUncertain + (Number(debts?.previousCycleUnconfirmedCount)||0);
  if (!unknown) return { value: money(subtotal), unknown: 0, text: money(subtotal) };
  const hasSubtotal = known(subtotal) && Number(subtotal) > 0;
  const value = hasSubtotal ? `${money(subtotal)} conocidos` : "Por confirmar";
  return { value, unknown, text: `${value}${hasSubtotal ? " + importe sin confirmar" : ""}` };
}

export const overdueEvidenceReview = row => Boolean(row?.overdueEvidenceIssues?.length);
export const overdueEvidenceText = "Historial de pagos modificado o sin confirmar. Revisa los meses atrasados antes de pagar.";
/** Suma conocida de interés; no presentar importe parcial como total confirmado. */
export function interestMonthDisplay(summary) {
  const subtotal = summary?.interestMonth;
  const missing = known(summary?.interestMonthMissing) ? Number(summary.interestMonthMissing)
    : (summary?.rows || []).filter(row => row.name && Object.hasOwn(row,"monthlyInterest") && !known(row.monthlyInterest)).length;
  if (!missing) return money(subtotal);
  return known(subtotal) && Number(subtotal) > 0 ? `${money(subtotal)} conocidos · por confirmar` : "Por confirmar";
}

export function ambiguousPaymentText(debts) {
  const recorded = debts?.unallocatedRecordedPaid;
  const actual = debts?.unallocatedPaid;
  if (!(Number(recorded) > 0 || Number(actual) > 0 || (debts?.rows || []).some(payAmbiguous))) return null;
  const pieces = [];
  if (Number(actual) > 0) pieces.push(`${money(actual)} efectivos`);
  if (Number(recorded) > Number(actual || 0)) pieces.push(`${money((cents(recorded) - cents(actual || 0)) / 100)} registrados sin confirmar`);
  return `Pagos sin acreedor inequívoco${pieces.length ? `: ${pieces.join(" y ")}` : ""}. Revisa los acreedores en Pasivos y los movimientos antes de volver a pagar.`;
}

/** El ajuste manual afecta al acreedor seleccionado. No lo modifiques por un
 * pago futuro ni si el motor puede vincular el nombre a otro acreedor. */
export function canAdjustManualOverdue(debt, state, date) {
  return typeof date === "string" && date.length === 10 && isoDate(asDate(date)) === date && date <= state?.today
    && Boolean(debt?.name) && !payAmbiguous(debt)
    && (state?.debts?.rows || []).filter(row => row.name === debt.name).length === 1;
}
