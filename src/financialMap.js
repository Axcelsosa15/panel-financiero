import { ambiguousAccountLabels } from "../server/fieldParsers.js";
/** Read-only calendar and account relationship selectors. No new ledger or balance store. */
import { isTransfer } from "../server/ledgerRules.js";
import { transferEvidenceGroups, transferEvidenceLookups, verifiedTransferPair } from "./transferEvidence.js";
const DAY = 86400000;
const cents = (value) => value == null || value === "" || !Number.isFinite(Number(value)) ? null : Math.round(Number(value) * 100);
const dollars = (value) => value / 100;
const idOf = (id) => id == null ? null : String(id);
const OUT = new Set(["fijo", "variable", "deuda", "ahorro"]);

const MONTH_LENGTHS=[31,28,31,30,31,30,31,31,30,31,30,31];
export function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  // Pure civil Gregorian validation: no Date allocation or UTC normalization.
  const year=Number(value.slice(0,4)),month=Number(value.slice(5,7)),day=Number(value.slice(8,10));
  if(month<1||month>12||day<1)return false;
  const leap=year%4===0&&(year%100!==0||year%400===0);
  return day<=MONTH_LENGTHS[month-1]+(month===2&&leap?1:0);
}

export function shiftDay(date, offset) {
  return new Date(Date.parse(date + "T00:00:00Z") + offset * DAY).toISOString().slice(0, 10);
}

export function monthBounds(date) {
  const [y, m] = date.split("-").map(Number);
  return { from: date.slice(0, 7) + "-01", to: new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10) };
}

export function shiftMonth(date, delta) {
  const [y, m, d] = date.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1 + delta, 1)).toISOString().slice(0, 10);
  return month.slice(0, 8) + String(Math.min(d, Number(monthBounds(month).to.slice(-2)))).padStart(2, "0");
}

/** Inclusive cash-forecast window: today through today+days-1. */
export function forecastWindow(today, days = 30) {
  const length = Math.min(90, Math.max(1, Number.isFinite(Number(days)) ? Math.round(Number(days)) : 30));
  return { from: today, to: shiftDay(today, length - 1), days: length };
}

export function calendarRange(date, mode = "month") {
  const target = mode === "week" ? date : monthBounds(date).from;
  const weekday = (new Date(target + "T00:00:00Z").getUTCDay() + 6) % 7;
  const start = shiftDay(target, -weekday);
  const count = mode === "week" ? 7 : 42;
  const days = Array.from({ length: count }, (_, i) => shiftDay(start, i));
  return { days, from: mode === "week" ? days[0] : monthBounds(date).from, to: mode === "week" ? days[6] : monthBounds(date).to };
}

function normalEvent(source, fields, today) {
  const date = validDate(fields.date) ? fields.date : null;
  return { source, ...fields, date, future: Boolean(date && date > today), amount: cents(fields.amount) == null ? null : dollars(cents(fields.amount)),
    accountIds: (fields.accountIds || []).filter((id) => id != null).map(idOf) };
}

/** One row per recorded movement, one per transfer group, one per unconfirmed
 * plan, one per outstanding scheduled installment. Paid plans are already in
 * the ledger and are deliberately not emitted again. */
export function buildCalendarEvents(state, recurringRows = []) {
  const events = [];
  const accounts = new Set(), accountIndex = new Map(), duplicateAccounts = new Set();
  for (const account of state.accounts?.rows || []) {
    const key = idOf(account.id);
    if (accounts.has(key)) duplicateAccounts.add(key);
    accounts.add(key);
    accountIndex.set(key, account);
  }
  const txns = (state.ledger || []).flatMap(m => (m.transactions || []).map(t => ({ ...t, monthId: t.monthId ?? m.month?.id })));
  const txnCounts = new Map(), transferGroups = new Map();
  txns.forEach((txn, i) => {
    const key = idOf(txn.id);
    txnCounts.set(key, (txnCounts.get(key) || 0) + 1);
    if (!isTransfer(txn)) return;
    const group = txn.transferGroupId == null ? "orphan:" + i : "group:" + idOf(txn.transferGroupId);
    if (!transferGroups.has(group)) transferGroups.set(group, []);
    transferGroups.get(group).push(txn);
  });
  const duplicateTxn = txn => txnCounts.get(idOf(txn.id)) !== 1;
  const accountFor = txn => {
    const key = idOf(txn.accountId), row = accountIndex.get(key);
    return row?.id === txn.accountId && !duplicateAccounts.has(key) ? row : null;
  };
  for (const t of txns) {
    if (isTransfer(t)) continue;
    if (cents(t.amount) == null && !validDate(t.date) && !t.notes) continue;
    const account = idOf(t.accountId);
    events.push(normalEvent("ledger", {
      id: "txn:" + t.monthId + ":" + t.id, entityId: t.id, name: t.name || t.notes || "Movimiento sin concepto", date: t.date, time: t.time, amount: t.amount,
      section: t.section, kind: t.date > state.today ? "booked" : "actual",
      accountIds: accounts.has(account) ? [account] : [], unassigned: !accounts.has(account),
      href: t.monthId && validDate(t.date) ? "#/mes/" + t.monthId + "/dia/" + t.date : "#/detalle",
      note: t.notes || null,
    }, state.today));
  }
  // Derive evidence from all effective ledger legs, not the first pair in
  // the summary. A malformed group is still an event, but cannot contribute
  // a verified amount or edge, and retains every original leg for review.
  for (const [key, legs] of transferGroups) {
    const pair = verifiedTransferPair(legs, { accountFor, duplicateTxn, validDate });
    const out = legs.find(t => t.transferLeg === "out"), inn = legs.find(t => t.transferLeg === "in");
    const a = out && accountFor(out), b = inn && accountFor(inn);
    const from = idOf(a?.id), to = idOf(b?.id);
    const groupId = legs[0].transferGroupId ?? null;
    const date = legs.find(t => validDate(t.date))?.date;
    const accountIds = [...new Set(legs.map(t => idOf(accountFor(t)?.id)).filter(id => id != null))];
    events.push(normalEvent("transfer", {
      id: "transfer:" + (groupId == null ? key : groupId), entityId: groupId,
      name: (a?.name || "Sin origen") + " → " + (b?.name || "Sin destino"), date,
      time: out?.time || inn?.time || null, amount: pair ? dollars(pair.amount) : null,
      section: "transferencia", kind: "transfer", complete: pair != null, from, to,
      accountIds, unassigned: pair == null, href: "#/cuentas#transferencia",
      note: pair ? (out?.notes || inn?.notes || null) : "Transferencia sin conciliar: revisa sus movimientos",
      legs: legs.map(({ id, monthId, accountId, amount, date, transferGroupId, transferLeg }) =>
        ({ id, monthId, accountId, amount, date, transferGroupId, transferLeg })),
    }, state.today));
  }
  for (const p of state.plans?.pending || []) {
    if (p.paid || p.paidTxnId != null) continue;
    const account = idOf(p.accountId);
    events.push(normalEvent("plan", {
      id: "plan:" + p.id, entityId: p.id, name: p.name || p.category || "Previsto sin concepto", date: p.dueDate, time: p.dueTime,
      amount: p.amount, originalAmount: Object.hasOwn(p,"originalAmount") ? p.originalAmount : p.amount, section: p.section, kind: "planned", accountIds: accounts.has(account) ? [account] : [], unassigned: !accounts.has(account),
      href: "#/metas", note: p.notes || null,
    }, state.today));
  }
  for (const due of state.upcoming?.dueRows || state.upcoming?.rows || []) {
    if (due.status === "Pagado ✓" || (due.remaining != null && Number(due.remaining) <= 0)) continue;
    events.push(normalEvent("due", {
      id: "due:" + due.key, entityId: due.id, name: due.name || "Vencimiento sin concepto", date: due.date, time: null, amount: due.remaining,
      section: due.source === "deuda" ? "deuda" : "fijo", kind: "due", accountIds: [], unassigned: true,
      href: "#/proximos", note: due.status,
    }, state.today));
  }
  // Recurring forecasts are a separate read-only agenda kind; never a plan,
  // contractual due row, or recorded movement. Cash summaries are unchanged.
  for(const row of recurringRows){
    if(row?.source!=="recurring"||row.kind!=="recurring"||row.readOnly!==true||typeof row.key!=="string"||
       !row.key.startsWith("recurring:")||!validDate(row.date)||row.date<state.today)continue;
    const account=idOf(row.accountId);
    events.push(normalEvent("recurring",{
      id:row.key,entityId:null,ruleId:row.ruleId,name:row.name,date:row.date,time:null,amount:row.amount,
      section:row.section,kind:"recurring",readOnly:true,accountIds:accounts.has(account)?[account]:[],unassigned:!accounts.has(account),
      href:null,note:row.note||null,overlap:row.overlap,status:"Por confirmar",
    },state.today));
  }
  return events.sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999") || (a.time || "99").localeCompare(b.time || "99") || a.name.localeCompare(b.name));
}

export function filterCalendarEvents(events, { account = "all", kind = "all", query = "" } = {}) {
  const q = query.trim().toLocaleLowerCase("es");
  return events.filter(e => (account === "all" || (account === "none" ? e.unassigned : e.accountIds.includes(String(account))))
    && (kind === "all" || kind === e.kind)
    && (!q || [e.name, e.note, e.section].some(value => String(value || "").toLocaleLowerCase("es").includes(q))));
}

export function groupByDate(events) {
  const result = new Map();
  for (const event of events) {
    if (!event.date) continue;
    if (!result.has(event.date)) result.set(event.date, []);
    result.get(event.date).push(event);
  }
  return result;
}

export function periodSummary(events, from, to) {
  const sum = { actualIncome: 0, actualOut: 0, bookedIncome: 0, bookedOut: 0, plannedIncome: 0, plannedOut: 0, due: 0, transfer: 0, unknown: 0, count: 0 };
  for (const e of events) {
    if (!e.date || e.date < from || e.date > to) continue;
    sum.count++;
    const value = cents(e.amount);
    if (value == null) { sum.unknown++; continue; }
    if (e.kind === "due") sum.due += value;
    else if (e.kind === "transfer") sum.transfer += value;
    else if (["actual", "booked", "planned"].includes(e.kind)) {
      if (e.section === "ingreso") sum[e.kind + "Income"] += value;
      else if (OUT.has(e.section)) sum[e.kind + "Out"] += value;
    }
  }
  for (const key of Object.keys(sum)) if (key !== "count" && key !== "unknown") sum[key] = dollars(sum[key]);
  return sum;
}

/** Actual directed transfer edges, grouped once. No inferred links based on names. */
export function buildAccountEdges(events, from, to, today) {
  const edges = new Map();
  for (const e of events) {
    if (e.kind !== "transfer" || !e.complete || !e.date || e.date > today || (from && e.date < from) || (to && e.date > to)) continue;
    const value = cents(e.amount);
    if (value == null || value <= 0) continue;
    const key = e.from + ">" + e.to;
    const edge = edges.get(key) || { id: key, from: e.from, to: e.to, cents: 0, count: 0, latest: e.date };
    edge.cents += value; edge.count++; if (e.date > edge.latest) edge.latest = e.date;
    edges.set(key, edge);
  }
  return [...edges.values()].map(({ cents: value, ...edge }) => ({ ...edge, amount: dollars(value) })).sort((a, b) => b.amount - a.amount || a.id.localeCompare(b.id));
}

export function accountDelta(account, txn) {
  const amount = cents(txn.amount) || 0;
  const card = account.kind === "tarjeta";
  if (txn.transferGroupId != null || txn.section === "transferencia") {
    return txn.transferLeg === "out" ? (card ? amount : -amount) : txn.transferLeg === "in" ? (card ? -amount : amount) : 0;
  }
  // Igual que accountEffect: en una tarjeta un ingreso (reembolso) es un abono.
  if (txn.section === "ingreso") return card ? -amount : amount;
  if (!OUT.has(txn.section)) return 0;
  return card && ["fijo", "variable"].includes(txn.section) ? amount : -amount;
}

/** Estimated recorded balance at today, then only explicitly assigned future
 * entries through horizon. Due rows remain separate (no known funding account
 * and might overlap a hand-entered plan). */
export function projectAccounts(state, horizon) {
  const accounts = state.accounts?.rows || [];
  const repeatedLabels=ambiguousAccountLabels(accounts);
  const txns = (state.ledger || []).flatMap(m => m.transactions || []);
  // Keep the amounts already recorded in the projection (including a leg
  // that may be a real debit), but never certify the resulting availability
  // without verifying both identities, the date and the matching cents.
  const lookup = transferEvidenceLookups(accounts, txns);
  const unverifiedTransfers = new Set();
  for (const legs of transferEvidenceGroups(txns, isTransfer).values()) {
    if (!verifiedTransferPair(legs, { ...lookup, validDate })) {
      for (const leg of legs) {
        if (!validDate(leg.date) || leg.date <= horizon) unverifiedTransfers.add(leg);
      }
    }
  }
  const result = accounts.map(account => {
    const id = idOf(account.id);
    const own = txns.filter(t => idOf(t.accountId) === id);
    const future = own.filter(t => validDate(t.date) && t.date > state.today);
    const invalidDated = own.filter(t => t.date != null && t.date !== "" && !validDate(t.date) && cents(t.amount) != null);
    const undated = own.filter(t => !validDate(t.date) && cents(t.amount) != null);
    const unverifiedTransferLedger = own.filter(t => unverifiedTransfers.has(t)).length;
    // New snapshots already have the engine's actual-period calculation. Do
    // not independently reverse it with a different civil date interpretation.
    // Explicit null is unknown; a legacy snapshot with an impossible date
    // cannot be reconstructed reliably from its future-inclusive balance.
    const balance = cents(account.balance);
    const unknownOpening = Object.hasOwn(account, "openingBalance") && cents(account.openingBalance) == null;
    const current = unknownOpening ? null : Object.hasOwn(account, "balanceToday") ? cents(account.balanceToday)
      : balance == null || invalidDated.length ? null : balance - future.reduce((sum, t) => sum + accountDelta(account, t), 0);
    const booked = future.filter(t => t.date <= horizon).reduce((sum, t) => sum + accountDelta(account, t), 0);
    const planned = (state.plans?.pending || []).filter(p => !p.paid && p.paidTxnId == null && idOf(p.accountId) === id && validDate(p.dueDate) && p.dueDate >= state.today && p.dueDate <= horizon && cents(p.amount) != null)
      .reduce((sum, p) => sum + accountDelta(account, p), 0);
    return { ...account, id, current: current == null ? null : dollars(current), booked: dollars(booked), planned: dollars(planned),
      projected: current == null ? null : dollars(current + booked + planned),
      provisional: current == null || undated.length > 0 || unverifiedTransferLedger > 0 || repeatedLabels.has(account.id),
      invalidDatedLedger: invalidDated.length, unverifiedTransferLedger };
  });
  const liquid = result.filter(a => a.kind !== "tarjeta");
  const aggregate = (field) => liquid.some(a => a[field] == null) ? null : dollars(liquid.reduce((sum, a) => sum + cents(a[field]), 0));
  const invalidDatedLedger = txns.filter(t => t.date != null && t.date !== "" && !validDate(t.date) && cents(t.amount) != null).length;
  const undatedLedger = txns.filter(t => !validDate(t.date) && cents(t.amount) != null).length;
  return {
    accounts: result, currentLiquid: aggregate("current"), projectedLiquid: aggregate("projected"),
    provisional: result.some(a => a.provisional) || undatedLedger > 0 || unverifiedTransfers.size > 0, invalidDatedLedger,
    unverifiedTransferLedger: unverifiedTransfers.size,
    unassignedPlans: (state.plans?.pending || []).filter(p => !p.paid && p.paidTxnId == null && validDate(p.dueDate) && p.dueDate >= state.today && p.dueDate <= horizon && (!accounts.some(a => idOf(a.id) === idOf(p.accountId)) || cents(p.amount) == null)).length,
    undatedLedger,
  };
}

export function findPotentialOverlaps(events) {
  const normalize = (name) => String(name || "").trim().toLocaleLowerCase("es").normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const dues = new Map();
  for (const e of events) if (e.kind === "due" && e.date && e.amount != null) {
    const key = JSON.stringify([normalize(e.name), e.date, cents(e.amount)]);
    dues.set(key, e);
  }
  return events.filter(e => e.kind === "planned" && e.section !== "ingreso" && e.date && e.amount != null)
    .map(e => ({ plan: e, due: dues.get(JSON.stringify([normalize(e.name), e.date, cents(e.amount)])) })).filter(r => r.due);
}
