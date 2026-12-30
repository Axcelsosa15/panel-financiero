/**
 * Sprint I (30 dic 2026) · AUD-024: el fondo de emergencia en centavos
 * enteros. Un fondo de exactamente 13 semanas (o 1 semana) de gasto cuenta
 * como cumplido; antes la coma flotante daba «13.0 / 13 semanas · pendiente».
 * La meta del fondo es ceil(13 · gasto semanal) en centavos. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { closedWeeks, financialStages } from "../src/etapas.js";
import { resumenMetas } from "../src/simple/metasResumen.js";

const base = { today: "2026-12-16", ledger: [], debts: { rows: [{ currentBalance: 0, incomplete: false }], overdueCount: 0, collections: { count: 0 } },
  upcoming: { sum7: 0 }, balance: { netWorth: 1000 }, investments: { rows: [], totalValue: 0 } };
const semanas = closedWeeks(base);
function estado(gastoSemanaCents, reservaCents) {
  const rows = semanas.flatMap((w) => [
    { date: w.start, section: "ingreso", amount: (gastoSemanaCents + 100000) / 100 },
    { date: w.end, section: "variable", amount: gastoSemanaCents / 100 },
  ]);
  return { ...base, ledger: [{ transactions: rows }], budgetTotal: 800, settings: { emergencyFund: reservaCents / 100 }, kpis: { emergencyFund: reservaCents / 100 } };
}
const criterio = (plan, label) => plan.stages.flatMap((s) => s.criteria).find((c) => c.label === label);
const TRECE = "Fondo equivalente a 13 semanas de gasto", UNA = "Fondo equivalente a 1 semana de gasto";

// El caso de la auditoría: $500.05 por semana y $6,500.65 de fondo.
{
  const s = estado(50005, 650065);
  const plan = financialStages(s);
  assert.equal(criterio(plan, TRECE).result, "ok", "13 semanas exactas cumplen");
  assert.match(criterio(plan, TRECE).detail, /^13\.0 \/ 13 semanas/);
  const fondo = resumenMetas(s, "2026-12-16").fondo;
  assert.deepEqual([fondo.target, fondo.missing, fondo.progress], [6500.65, 0, 1]);
}
let n = 0;
for (let w = 30000; w <= 100000; w += 7) {
  const exacto = financialStages(estado(w, 13 * w));
  assert.equal(criterio(exacto, TRECE).result, "ok", `${w}: 13 semanas`);
  assert.equal(criterio(exacto, UNA).result, "ok", `${w}: 1 semana`);
  const corto = financialStages(estado(w, 13 * w - 1));
  assert.equal(criterio(corto, TRECE).result, "pending", `${w}: un centavo menos`);
  assert.match(criterio(corto, TRECE).detail, /^12\.9 \/ 13 semanas/, `${w}: nunca «13.0» si falta`);
  assert.equal(criterio(financialStages(estado(w, w)), UNA).result, "ok", `${w}: 1 semana exacta`);
  n++;
}
console.log(`PASS sprint1 fondo en centavos: ${n} gastos semanales entre $300 y $1,000; 1 y 13 semanas exactas cumplen`);
