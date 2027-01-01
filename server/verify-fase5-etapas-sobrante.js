/**
 * PF-AUDIT-053: «4 semanas sin déficit registrado» mide el sobrante de las
 * cuatro semanas juntas. Con cobro semanal, la semana en que cae la renta
 * sale negativa aunque las cuatro dejen sobrante; eso no es déficit.
 * Si las cuatro juntas gastan más de lo que entra, sigue pendiente.
 */
import assert from "node:assert/strict";
import { financialStages } from "../src/etapas.js";

const base = {
  today: "2026-12-31",
  debts: { rows: [{ currentBalance: 0, incomplete: false }], overdueCount: 0, collections: { count: 0 } },
  budgetTotal: 800, upcoming: { sum7: 0 }, kpis: { emergencyFund: 0 },
  balance: { netWorth: 1000 }, investments: { rows: [], totalValue: 0 },
};
const viernes = ["2026-11-20", "2026-11-27", "2026-12-04", "2026-12-11", "2026-12-18"];
function estado(renta) {
  const transactions = viernes.flatMap(date => [
    { date, section: "ingreso", amount: 700 },
    { date, section: "variable", amount: 150 },
  ]);
  transactions.push({ date: "2026-12-01", section: "fijo", amount: renta });
  return { ...base, ledger: [{ transactions }] };
}

// Caso de la auditoría: cobro $700 cada viernes, comida $150, renta $900 el día 1.
{
  const plan = financialStages(estado(900), 0);
  assert.deepEqual(plan.weeks.map(w => w.flow), [-350, 550, 550, 550]);
  assert.equal(plan.recorded, 4);
  const criterio = plan.stages.find(s => s.name === "Estabilidad").criteria.find(c => c.label === "4 semanas sin déficit registrado");
  assert.equal(criterio.result, "ok", "las 4 semanas dejan $1,300 de sobrante");
  assert.equal(criterio.detail, "Sobrante 4 semanas: $1,300.00");
}

// Si las cuatro juntas gastan más de lo que entra, sigue pendiente.
{
  const plan = financialStages(estado(2500), 0);
  const criterio = plan.stages.find(s => s.name === "Estabilidad").criteria.find(c => c.label === "4 semanas sin déficit registrado");
  assert.equal(criterio.result, "pending");
  assert.equal(criterio.detail, "Déficit 4 semanas: $300.00");
}

console.log("PASS PF-AUDIT-053: Etapas mide el sobrante de las 4 semanas juntas");
