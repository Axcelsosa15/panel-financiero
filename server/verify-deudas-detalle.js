import assert from "node:assert/strict";
import { isDuplicateDebt, debtProgress, nextDueDebt, deadlineNote, paymentsTotal } from "../src/deudasStats.js";

const rows = [
  { id: 1, name: "Visa", originalBalance: 1000, currentBalance: 400, nextDue: "2026-12-20", minPayment: 35 },
  { id: 2, name: "Auto", originalBalance: 5000, currentBalance: 4000, nextDue: "2026-12-20", minPayment: 220 },
  { id: 3, name: "Tienda", originalBalance: null, currentBalance: 90, nextDue: "2026-12-18", minPayment: null },
  { id: 4, name: "Saldada", originalBalance: 300, currentBalance: 0, nextDue: "2026-12-17" },
  { id: 5, name: "Vieja", currentBalance: 50, nextDue: "2026-12-01" },
];
assert.equal(isDuplicateDebt(rows, "  visa "), true);
assert.equal(isDuplicateDebt(rows, "Nueva"), false);
assert.equal(isDuplicateDebt(rows, "  "), false);

const p = debtProgress(rows);
assert.deepEqual([p.counted, p.original, p.current, p.paid], [3, 6300, 4400, 1900]);
assert.equal(Math.round(p.share * 1000), 302);
assert.equal(debtProgress([]).share, null);

const next = nextDueDebt(rows, "2026-12-17");
assert.deepEqual([next.name, next.date, next.days, next.amount, next.sameDay], ["Tienda", "2026-12-18", 1, null, 1]);
const later = nextDueDebt(rows.filter(r => r.id !== 3), "2026-12-17");
assert.deepEqual([later.name, later.sameDay], ["Auto", 2], "same day: bigger minimum first");
assert.equal(nextDueDebt([{ currentBalance: 0, nextDue: "2026-12-30" }], "2026-12-17"), null);

assert.equal(deadlineNote("2026-12-15", "2026-12-17"), "La fecha límite de la oferta pasó hace 2 días.");
assert.equal(deadlineNote("2026-12-17", "2026-12-17"), "La oferta vence hoy.");
assert.equal(deadlineNote("2026-12-18", "2026-12-17"), "La oferta vence en 1 día.");
assert.equal(deadlineNote("2027-01-30", "2026-12-17"), "");
assert.equal(deadlineNote("", "2026-12-17"), "");
assert.equal(paymentsTotal([{ amount: 10.1 }, { amount: "5" }, { amount: null }]), 15.1);
console.log("PASS deudas detalle");
