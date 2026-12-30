/**
 * Sprint I (30 dic 2026) · AUD-021 (PF-AUDIT-015) y AUD-026: el widget, los
 * avisos push y el sobrante «a tu meta» usan las mismas reglas que Próximos y
 * Metas. No avisan de una deuda ya pagada este ciclo (y no tapan la que sigue
 * pendiente), ni eligen una meta pausada o provisional, ni descartan una meta
 * al 99.6 %. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { deudaProxima, metaPrincipal, ritmoSnapshotDeEstado } from "../src/ritmoSnapshot.js";

const today = new Date(2026, 11, 13);
const model = (txns) => ({
  household: { id: 1, name: "QA" },
  settings: { monthChoice: "AUTO", extraPayment: null, strategy: "Avalancha", windowDays: 30, emergencyFund: null },
  months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
  accounts: [{ id: 1, kind: "banco", name: "Banco QA", openingBalance: 2000, sortOrder: 1 }],
  budgetLines: [], categories: [], plans: [], manualPayments: [], debtPayments: [],
  debts: [
    { id: 1, name: "QA Visa", currentBalance: 1000, minPayment: 50, apr: 0.2, dueDay: 17, sortOrder: 1 },
    { id: 2, name: "QA Préstamo", currentBalance: 3000, minPayment: 120, apr: 0.1, dueDay: 28, sortOrder: 2 },
  ],
  txns,
});
const pago = (id, monto) => ({ id, monthId: 1, week: 2, section: "deuda", name: "QA Visa", amount: monto, date: "2026-12-10", sortOrder: id, accountId: 1 });

// Sin pagos: la próxima es la Visa, con su mínimo.
{
  const s = compute(model([]), today);
  const d = deudaProxima(s);
  assert.deepEqual([d.nombre, d.fecha, d.minimo], ["QA Visa", "2026-12-17", 50]);
}
// Visa ya pagada este ciclo: el widget y el push pasan al Préstamo.
{
  const s = compute(model([pago(1, 50)]), today);
  assert.equal(s.upcoming.rows.find((r) => r.name === "QA Visa").status, "Pagado ✓", "Próximos la marca pagada");
  const d = deudaProxima(s);
  assert.deepEqual([d.nombre, d.fecha, d.minimo, d.balance], ["QA Préstamo", "2026-12-28", 120, 3000]);
  assert.equal(ritmoSnapshotDeEstado(s, new Date("2026-12-13T15:00:00Z")).deudaProxima.nombre, "QA Préstamo");
}
// Pago parcial: queda la Visa con lo que falta del mínimo.
{
  const s = compute(model([pago(1, 30)]), today);
  const d = deudaProxima(s);
  assert.deepEqual([d.nombre, d.minimo], ["QA Visa", 20], "el mínimo que falta");
}
// Sin datos de Próximos (estado parcial): la regla de antes sigue igual.
assert.equal(deudaProxima({ today: "2026-12-13", debts: { rows: [{ name: "QA", currentBalance: 10, minPayment: 5, nextDue: "2026-12-20" }] } }).minimo, 5);

// Meta principal.
const metas = (rows) => ({ today: "2026-12-13", investments: { goals: { rows } } });
const meta = (name, target, current, extra = {}) => ({ id: name, name, targetAmount: target, scopeValue: current, ...extra });
assert.equal(metaPrincipal(metas([meta("QA Pausada", 1000, 950, { paused: true }), meta("QA Viaje", 1000, 400)])).nombre, "QA Viaje", "una meta pausada no es la principal");
assert.equal(metaPrincipal(metas([meta("QA Dudosa", 1000, 950, { paused: "quizá" }), meta("QA Viaje", 1000, 400)])).nombre, "QA Viaje", "una pausa desconocida tampoco");
assert.equal(metaPrincipal(metas([meta("QA Provisional", 1000, "abc"), meta("QA Viaje", 1000, 400)])).nombre, "QA Viaje", "una valoración por confirmar no cuenta");
{
  const m = metaPrincipal(metas([meta("QA Laptop", 1000, 996), meta("QA Viaje", 1000, 900)]));
  assert.deepEqual([m.nombre, m.falta, m.pct], ["QA Laptop", 4, 99], "al 99.6 % sigue incompleta y no dice 100 %");
}
assert.equal(metaPrincipal(metas([meta("QA Cumplida", 100, 100)])), null, "una cumplida no es la principal");
console.log("PASS sprint1 widget y push: deuda pagada no se avisa; meta pausada, provisional o al 99.6 % bien tratada");
