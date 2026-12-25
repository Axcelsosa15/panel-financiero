/**
 * Contadores de las pestañas (lista 1, punto 20): Pendientes cuenta los
 * movimientos sin categoría y Pagos fijos los que vencen hoy o ya vencieron.
 * Un 0 no se muestra y un contador roto no tumba la barra.
 */
import assert from "node:assert/strict";
import { contadoresPestanas } from "../src/simple/contadores.js";

const failures = [];
function check(name, fn) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

const base = (extra = {}) => ({
  today: "2026-12-19",
  months: { plan: [{ id: 1 }] },
  ledger: [{ month: { id: 1 }, transactions: [] }],
  debts: { rows: [] },
  budget: { fijo: { lines: [] } },
  ...extra,
});

check("sin nada esperando no hay contadores", () => {
  assert.deepEqual(contadoresPestanas(base()), {});
  assert.deepEqual(contadoresPestanas(null), {});
});

check("Pendientes cuenta los movimientos sin categoría", () => {
  const state = base({
    ledger: [{ month: { id: 1 }, transactions: [
      { id: 1, section: "variable", amount: 12, date: "2026-12-18", name: null },
      { id: 2, section: "fijo", amount: 30, date: "2026-12-17", name: null },
      { id: 3, section: "variable", amount: 5, date: "2026-12-16", name: "Comida" },
    ] }],
  });
  const c = contadoresPestanas(state);
  assert.equal(c.pendientes.n, 2);
  assert.equal(c.pendientes.texto, "2 movimientos sin categoría");
  assert.equal(c["pagos-fijos"], undefined);
});

check("Pagos fijos cuenta lo que vence hoy o ya venció sin pagar", () => {
  const state = base({
    debts: { rows: [
      { id: 1, name: "Discover", minPayment: 40, dueDay: 10, cycleDue: "2026-12-10", paidInCycle: 0, currentBalance: 500 },
      { id: 2, name: "Capital One", minPayment: 25, dueDay: 19, cycleDue: "2026-12-19", paidInCycle: 0, currentBalance: 300 },
      { id: 3, name: "Chase", minPayment: 30, dueDay: 28, cycleDue: "2026-12-28", paidInCycle: 0, currentBalance: 200 },
      { id: 4, name: "Amex", minPayment: 20, dueDay: 5, cycleDue: "2026-12-05", paidInCycle: 20, currentBalance: 100 },
    ] },
  });
  const c = contadoresPestanas(state);
  assert.equal(c["pagos-fijos"].n, 2, "el vencido y el de hoy; ni el futuro ni el pagado");
  assert.match(c["pagos-fijos"].texto, /^2 pagos vencen hoy o ya vencieron$/);
});

check("un contador roto no tumba los demás", () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const state = base({
      ledger: [{ month: { id: 1 }, transactions: [{ id: 1, section: "variable", amount: 3, date: "2026-12-18", name: null }] }],
      debts: { get rows() { throw new Error("roto"); } },
    });
    const c = contadoresPestanas(state);
    assert.equal(c.pendientes.n, 1);
    assert.equal(c["pagos-fijos"], undefined);
  } finally {
    console.warn = warn;
  }
});

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-contadores: ok");
