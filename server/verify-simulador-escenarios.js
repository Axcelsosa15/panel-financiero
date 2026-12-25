/**
 * Escenarios lado a lado del Simulador (src/simuladorEscenarios.js).
 *
 * Hogares inventados. Lo que fija:
 *  - La deuda de cada escenario es la del Simulador (mismo `simulate`, mismo inicio).
 *  - El efectivo es la proyección de Cheque con el extra saliendo el día 1 de
 *    cada mes, mientras quede deuda: un extra más grande nunca retrasa el día
 *    en que faltaría dinero, y sin extra es lo mismo que Cheque.
 *  - Sin datos de Cheque no hay día inventado: dice qué falta.
 *  - Guardar y leer nunca rompe: basura en el aparato vuelve a los iniciales.
 *  - Probar escenarios no toca el estado.
 */
import assert from "node:assert/strict";
import { compute, simulate } from "./finance.js";
import { paycheckDefaults, planPaycheck } from "../src/paycheck.js";
import {
  ESCENARIOS_KEY, MAX_ESCENARIOS, escenariosIniciales, evaluarEscenario, guardarEscenarios, leerEscenarios, limpiarEscenario, salidasDelExtra,
} from "../src/simuladorEscenarios.js";

const MIE = new Date(2026, 11, 2);
function hogar(extra = {}) {
  return {
    household: { id: 1, name: "Demo" },
    settings: { monthChoice: "AUTO", extraPayment: 50, strategy: "Avalancha", windowDays: 30, emergencyFund: null, paycheck: { net: 600, hourlyNet: 0, essentials: 100, weekly: 250, floor: 50 } },
    months: [{ id: 1, year: 2026, month: 12, kind: "plan", label: "Dic-2026", sortOrder: 1 }],
    accounts: [{ id: 1, kind: "banco", openingBalance: 1200, name: "Banco", sortOrder: 1 }],
    budgetLines: [{ id: 1, group: "fijo", name: "Renta", monthlyAmount: 700, dueDay: 20, sortOrder: 1 }],
    debts: [
      { id: 1, name: "Tarjeta", currentBalance: 2400, apr: 0.24, minPayment: 60, dueDay: 15, sortOrder: 1 },
      { id: 2, name: "Préstamo", currentBalance: 900, apr: 0.09, minPayment: 40, dueDay: 8, sortOrder: 2 },
    ],
    debtPayments: [], manualPayments: [], txns: [], categories: [],
    investments: [], investmentAccounts: [], investmentGoals: [], savings: [], propFirms: [], plans: [],
    ...extra,
  };
}
/** Como la app: el estado lleva settings, y Cheque lee el escenario guardado en settings.paycheck. */
function leer(model = hogar()) {
  const state = { ...compute(model, MIE), settings: model.settings };
  const guardado = Object.fromEntries(Object.entries(model.settings.paycheck || {}).map(([k, v]) => [k, String(v)]));
  return { state, cheque: { ...paycheckDefaults(state), ...guardado } };
}
const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); } catch (error) { checks.push(`FAIL ${name}: ${error.stack}`); process.exitCode = 1; }
}

check("la deuda es la del Simulador: mismo motor y mismo inicio", () => {
  const { state, cheque } = leer();
  for (const [estrategia, extra] of [["Avalancha", 50], ["Bola de nieve", 200], ["Avalancha", 0]]) {
    const r = evaluarEscenario(state, cheque, { nombre: "x", estrategia, extra });
    const directo = simulate({ debts: state.debts.rows, strategy: estrategia, extra, start: new Date(2027, 0, 1) });
    assert.equal(r.deuda.meses, directo.months, `${estrategia} ${extra}`);
    assert.equal(r.deuda.interes, directo.interest);
  }
  const plan = evaluarEscenario(state, cheque, { estrategia: "Avalancha", extra: 50 });
  assert.equal(plan.deuda.mesesAntes, 0, "tu plan de hoy no termina antes que sí mismo");
  assert.equal(plan.deuda.interesAhorrado, 0);
});

check("el efectivo es Cheque con el extra saliendo el día 1 de cada mes", () => {
  const { state, cheque } = leer();
  const r = evaluarEscenario(state, cheque, { estrategia: "Avalancha", extra: 150 });
  const salidas = salidasDelExtra(state, 150, r.deuda.meses);
  assert.equal(salidas[0].date, "2027-01-01");
  assert.equal(salidas[1].date, "2027-02-01");
  assert.ok(salidas.every((row) => row.amount === "150.00"));
  const otro = planPaycheck(state, { ...cheque, extraOutflows: salidas });
  assert.equal(r.efectivo.falta, otro.horizons.at(-1).gap);
  assert.equal(r.efectivo.pagado, 150 * salidas.length);
  // Sin extra es exactamente Cheque.
  const cero = evaluarEscenario(state, cheque, { estrategia: "Avalancha", extra: 0 });
  assert.equal(cero.efectivo.falta, planPaycheck(state, cheque).horizons.at(-1).gap);
  assert.equal(cero.efectivo.pagado, 0);
});

check("más extra nunca adelanta el fin de la deuda menos, ni atrasa el día en que falta dinero", () => {
  const { state, cheque } = leer();
  let antes = null;
  for (const extra of [0, 100, 300, 600, 1200]) {
    const r = evaluarEscenario(state, cheque, { estrategia: "Avalancha", extra });
    if (antes) {
      if (r.deuda.meses != null && antes.deuda.meses != null) assert.ok(r.deuda.meses <= antes.deuda.meses, `${extra}: termina igual o antes`);
      if (antes.efectivo.falta) assert.ok(r.efectivo.falta && r.efectivo.falta <= antes.efectivo.falta, `${extra}: falta igual o antes`);
      assert.ok(r.efectivo.bajo90 <= antes.efectivo.bajo90 + 0.001, `${extra}: el punto bajo no sube`);
    }
    antes = r;
  }
  // Un extra enorme deja la cuenta corta en algún día del año.
  assert.ok(evaluarEscenario(state, cheque, { estrategia: "Avalancha", extra: 1200 }).efectivo.falta);
});

check("el extra deja de salir cuando se acaba la deuda", () => {
  const { state } = leer();
  assert.equal(salidasDelExtra(state, 100, 3).length, 3);
  assert.equal(salidasDelExtra(state, 100, null).length, 12, "sin fin, el año entero");
  assert.equal(salidasDelExtra(state, 0, 5).length, 0);
  assert.equal(salidasDelExtra(state, -5, 5).length, 0);
});

check("sin datos de Cheque no se inventa un día: dice qué falta", () => {
  const { state, cheque } = leer(hogar({ settings: { ...hogar().settings, paycheck: null } }));
  const r = evaluarEscenario(state, { ...cheque, net: "", weekly: "" }, { estrategia: "Avalancha", extra: 100 });
  assert.equal(r.efectivo.falta, undefined);
  assert.ok(r.efectivo.faltan.includes("tu cheque neto"));
  assert.ok(r.deuda.meses > 0, "la deuda sí se calcula");
});

check("sin deudas no hay escenario que comparar", () => {
  const { state, cheque } = leer(hogar({ debts: [] }));
  assert.equal(evaluarEscenario(state, cheque, { extra: 100 }), null);
});

check("escenarios con datos raros: se limpian, nunca rompen", () => {
  assert.deepEqual(limpiarEscenario({ nombre: "  ", estrategia: "otra", extra: "abc" }, 1), { nombre: "Escenario 2", estrategia: "Avalancha", extra: 0 });
  assert.deepEqual(limpiarEscenario({ nombre: "x".repeat(80), estrategia: "Bola de nieve", extra: "-3" }).nombre.length, 40);
  assert.equal(limpiarEscenario({ extra: "-3" }).extra, 0);
  assert.equal(limpiarEscenario({ extra: "125.456" }).extra, 125.46);
  assert.equal(limpiarEscenario(null).extra, 0);
  const memoria = new Map();
  const storage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, String(v)) };
  assert.equal(leerEscenarios(storage), null);
  memoria.set(ESCENARIOS_KEY, "{roto");
  assert.equal(leerEscenarios(storage), null);
  memoria.set(ESCENARIOS_KEY, JSON.stringify({ no: "lista" }));
  assert.equal(leerEscenarios(storage), null);
  assert.equal(guardarEscenarios([1, 2, 3, 4, 5].map((n) => ({ nombre: `E${n}`, extra: n })), storage), true);
  assert.equal(leerEscenarios(storage).length, MAX_ESCENARIOS);
  const lleno = { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("sin espacio"); } };
  assert.equal(leerEscenarios(lleno), null);
  assert.equal(guardarEscenarios([{}], lleno), false);
  assert.equal(leerEscenarios(undefined), null);
});

check("iniciales: tu plan de hoy y uno con $100 más", () => {
  const { state } = leer();
  assert.deepEqual(escenariosIniciales(state), [
    { nombre: "Tu plan de hoy", estrategia: "Avalancha", extra: 50 },
    { nombre: "Con $100 más", estrategia: "Avalancha", extra: 150 },
  ]);
});

check("probar escenarios no toca el estado ni cambia Cheque", () => {
  const { state, cheque } = leer();
  const antes = JSON.stringify(state);
  const chequeAntes = JSON.stringify(planPaycheck(state, cheque));
  for (const extra of [0, 50, 500]) evaluarEscenario(state, cheque, { estrategia: "Bola de nieve", extra });
  assert.equal(JSON.stringify(state), antes);
  assert.equal(JSON.stringify(planPaycheck(state, cheque)), chequeAntes);
});

check("planPaycheck ignora salidas de escenario mal formadas o pasadas", () => {
  const { state, cheque } = leer();
  const base = planPaycheck(state, cheque);
  const raro = planPaycheck(state, { ...cheque, extraOutflows: [null, { date: "2026-11-01", amount: "500" }, { date: "2027-01-01", amount: "abc" }, { date: 5, amount: "10" }, "x"] });
  assert.deepEqual(raro.horizons, base.horizons);
  assert.deepEqual(planPaycheck(state, { ...cheque, extraOutflows: "no" }).horizons, base.horizons);
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-simulador-escenarios: FALLÓ");
else console.log("PASS escenarios del simulador: deuda y efectivo juntos");
