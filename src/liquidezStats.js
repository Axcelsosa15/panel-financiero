// Small read-only helpers for the daily liquidity panel.
const round = n => Math.round((Number(n) || 0) * 100) / 100;
const dayNumber = iso => Math.round(Date.parse(String(iso) + "T00:00:00Z") / 86400000);

export function daysFrom(today, date) {
  if (!today || !date) return null;
  const diff = dayNumber(date) - dayNumber(today);
  return Number.isFinite(diff) ? diff : null;
}

export function relativeDay(today, date) {
  const n = daysFrom(today, date);
  if (n == null) return "";
  if (n === 0) return "hoy";
  if (n === 1) return "mañana";
  if (n === -1) return "ayer";
  return n > 0 ? `en ${n} días` : `hace ${-n} días`;
}

// How much money is missing to keep the total and each account at zero or more.
export function cushionNeeded(timeline) {
  const total = timeline?.minimum == null ? null : round(Math.max(0, -timeline.minimum));
  const accounts = (timeline?.firstAccountDeficit?.accounts || [])
    .map(a => ({ id: a.id, name: a.name, need: round(Math.max(0, -(Number(a.minimum) || 0))) }))
    .filter(a => a.need > 0);
  return { total, date: total > 0 ? timeline.minimumDate : null, accounts, accountDate: accounts.length ? timeline.firstAccountDeficit.date : null };
}

export function stepDay(rows, date, dir) {
  const list = rows || [];
  const i = list.findIndex(r => r.date === date);
  if (i < 0) return null;
  return list[i + dir]?.date || null;
}

export const dayChange = row => row?.closing == null || row?.opening == null ? null : round(row.closing - row.opening);

export const riskDays = rows => (rows || []).filter(r => r.minimum < 0 || (r.risks || []).length).length;
