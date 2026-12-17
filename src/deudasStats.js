// Read-only helpers for Pasivos (Deudas).
const num = v => Number(v) || 0;
const round = n => Math.round(n * 100) / 100;
const dayNumber = iso => Math.round(Date.parse(String(iso) + "T00:00:00Z") / 86400000);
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

// The next due date among debts that still owe money.
export function nextDueDebt(rows, today) {
  const open = (rows || []).filter(d => !isPaidOff(d) && d.nextDue && d.nextDue >= today);
  open.sort((a, b) => a.nextDue.localeCompare(b.nextDue) || num(b.minPayment) - num(a.minPayment));
  const d = open[0];
  if (!d) return null;
  return { id: d.id, name: d.name, date: d.nextDue, days: dayNumber(d.nextDue) - dayNumber(today), amount: d.minPayment ?? null, sameDay: open.filter(o => o.nextDue === d.nextDue).length };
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
