// Read-only helpers for Pasivos (Deudas).
import { leerMonto } from "../server/fieldParsers.js";
const num = v => Number(v) || 0;
const round = n => Math.round(n * 100) / 100;
const dayNumber = iso => {
  if (typeof iso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
  const day = Date.parse(iso + "T00:00:00Z");
  return Number.isFinite(day) && new Date(day).toISOString().slice(0,10) === iso ? day / 86400000 : NaN;
};
const isPaidOff = d => d.currentBalance != null && Number(d.currentBalance) <= 0;

export const sameName = (a, b) => String(a || "").trim().toLocaleLowerCase("es") === String(b || "").trim().toLocaleLowerCase("es");
export const isDuplicateDebt = (rows, name) => !!String(name || "").trim() && (rows || []).some(d => sameName(d.name, name));

// How much of the original balances is already gone, only for debts with both numbers.
export function debtProgress(rows) {
  const counted = (rows || []).filter(d => num(d.originalBalance) > 0 && d.currentBalance != null);
  const original = round(counted.reduce((s, d) => s + num(d.originalBalance), 0));
  const current = round(counted.reduce((s, d) => s + Math.max(0, num(d.currentBalance)), 0));
  return { counted: counted.length, original, current, paid: round(Math.max(0, original - current)), share: original ? Math.min(1, Math.max(0, (original - current) / original)) : null };
}

// Next unpaid installment from the same schedule as Próximos. Use its
// actual remaining amount, including split installments and early payments.
// Older callers without a schedule can use the engine's next due row.
const moneyCents = value => {
  const parsed = leerMonto(value).value;
  return parsed == null ? null : Math.round(parsed * 100);
};
const ambiguous = row => Boolean(row?.paymentAllocationAmbiguous || row?.recordedAllocationAmbiguous);
const covered = row => row.status === "Pagado ✓" || row.status === "Liquidada";
export function nextDueDebt(rows, today, upcomingRows = undefined) {
  const from = dayNumber(today);
  if (!Number.isFinite(from)) return null;
  const byId = new Map((rows || []).map(row => [row.id, row]));
  const open = (Array.isArray(upcomingRows) ? upcomingRows
    .filter(row => row.source === "deuda" && !covered(row) && !isPaidOff(byId.get(row.id) || {}))
    .map(row => ({ id: row.id, name: row.name, date: row.date,
      remaining: ambiguous(byId.get(row.id)) ? null : moneyCents(row.remaining) }))
    : (rows || []).filter(row => !isPaidOff(row) && !covered({status:row.paymentStatus}))
      .map(row => {
        const min = moneyCents(row.minPayment), paid = moneyCents(row.paidInDueMonth);
        return { id: row.id, name: row.name, date: row.nextDue,
          remaining: min == null || ambiguous(row) || (row.paidInDueMonth != null && paid == null) ? null : Math.max(0, min - (paid ?? 0)) };
      })
  ).filter(row => dayNumber(row.date) >= from && row.remaining !== 0);
  open.sort((a, b) => a.date.localeCompare(b.date) || (b.remaining ?? -1) - (a.remaining ?? -1));
  const d = open[0];
  if (!d) return null;
  return { id: d.id, name: d.name, date: d.date, days: dayNumber(d.date) - from,
    amount: d.remaining == null ? null : d.remaining / 100, sameDay: open.filter(o => o.date === d.date).length };
}

// Settlement offer deadline: "" when there is none or it is far away.
export function deadlineNote(deadline, today) {
  if (!deadline || !today) return "";
  const days = dayNumber(deadline) - dayNumber(today);
  if (!Number.isFinite(days)) return "";
  if (days < 0) return `La fecha límite de la oferta pasó hace ${-days === 1 ? "1 día" : -days + " días"}.`;
  if (days === 0) return "La oferta vence hoy.";
  if (days <= 7) return `La oferta vence en ${days === 1 ? "1 día" : days + " días"}.`;
  return "";
}

export const paymentsTotal = payments => round((payments || []).reduce((s, p) => s + num(p.amount), 0));
