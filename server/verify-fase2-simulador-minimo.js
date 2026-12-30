/**
 * PF-AUDIT-056 · Simulador: cuando un mínimo no cubre el interés, «Solo
 * mínimo» y «Ahorro estimado en interés» dicen esa razón.
 *
 * Antes decían «No se puede calcular el interés total» y «Se compara cuando
 * todas las deudas tengan pago mínimo», aunque todas lo tenían.
 * Datos inventados.
 */
import assert from "node:assert/strict";
import { compute, simulate } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { simulationDataQuality, minimumOnlyReason, savingsReason } from "../src/simuladorScenarios.js";

const today = new Date(2026, 11, 16);
function state(debts) {
  const m = seedToModel(initialData(today));
  m.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
  m.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 1000, sortOrder: 1 }];
  m.budgetLines = [];
  m.txns = [];
  m.debts = debts.map((d, i) => ({ id: i + 1, dueDay: 25, sortOrder: i + 1, ...d }));
  return compute(m, today);
}

const usura = { name: "Usura", currentBalance: 3000, apr: 0.30, minPayment: 60 };
const auto = { name: "Auto", currentBalance: 2000, apr: 0.07, minPayment: 100 };
const s = state([usura, auto]);
const sim = simulate({ debts: s.debts.rows, strategy: "Avalancha", extra: 0, start: new Date(2027, 0, 1) });
assert.equal(sim.minimumMonths, null, "con solo mínimos Usura nunca termina");
const calidad = simulationDataQuality(s);
assert.deepEqual(calidad.noMinimum, [], "todas tienen mínimo");
assert.deepEqual(calidad.minimumBelowInterest.map((d) => d.name), ["Usura"]);
assert.equal(calidad.minimumBelowInterest[0].interest, 75, "interés del mes: $3,000.00 × 30 % / 12");
const soloMinimo = minimumOnlyReason(calidad);
assert.match(soloMinimo, /Usura/);
assert.match(soloMinimo, /no cubre su interés/);
assert.equal(soloMinimo, "El mínimo de Usura ($60) no cubre su interés (~$75): con solo mínimos nunca se paga");
assert.match(savingsReason(calidad), /Usura.*no cubre su interés/, "Ahorro da la misma razón");
assert.equal(calidad.provisional, false, "no es un dato faltante: el cálculo no se vuelve provisional");

// Dos deudas que no cubren: se nombran las dos.
const dos = simulationDataQuality(state([usura, { name: "Tienda", currentBalance: 1000, apr: 0.36, minPayment: 25 }]));
assert.equal(minimumOnlyReason(dos), "Los mínimos de Usura y Tienda no cubren su interés: con solo mínimos nunca se pagan");

// Una deuda sin mínimo sigue con su texto de siempre.
const sinMinimo = simulationDataQuality(state([{ ...auto, minPayment: null }]));
assert.equal(minimumOnlyReason(sinMinimo), "Auto no tiene pago mínimo, así que con solo mínimos nunca se paga");
assert.equal(savingsReason(sinMinimo), "Se compara cuando todas las deudas tengan pago mínimo");

// Un mínimo que sí cubre: ninguna razón de este tipo.
assert.deepEqual(simulationDataQuality(state([auto])).minimumBelowInterest, []);

console.log("ok  verify-fase2-simulador-minimo");
