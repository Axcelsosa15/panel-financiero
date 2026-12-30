/**
 * PF-AUDIT-038 · La señal de avance en la deuda sigue la estrategia guardada.
 *
 * Antes, con «Bola de nieve» guardada, decía «Avalancha · Foco Tarjeta A»
 * (mayor APR) con la fecha de salida del plan de Bola de nieve, que ataca
 * primero Préstamo B. Con Avalancha no cambia nada. Datos inventados.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { avalancheProgress } from "../src/panoramaSignals.js";
import { encabezadoDeudas } from "../src/simple/deudasEncabezado.js";

const today = new Date(2026, 11, 16);
function state(strategy) {
  const m = seedToModel(initialData(today));
  m.months = [{ id: 1, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 1 }];
  m.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 1000, sortOrder: 1 }];
  m.budgetLines = [];
  m.txns = [];
  m.debts = [
    { id: 1, name: "Tarjeta A", currentBalance: 3000, originalBalance: 3000, apr: 0.25, minPayment: 90, dueDay: 25, sortOrder: 1 },
    { id: 2, name: "Préstamo B", currentBalance: 200, originalBalance: 200, apr: 0.10, minPayment: 20, dueDay: 25, sortOrder: 2 },
  ];
  m.settings = { ...m.settings, strategy, extraPayment: 100 };
  const s = compute(m, today);
  return { ...s, settings: m.settings };
}

const nieve = state("Bola de nieve");
const señalNieve = avalancheProgress(nieve);
assert.equal(señalNieve.label, "Bola de nieve", "la etiqueta nombra la estrategia guardada");
assert.match(señalNieve.status, /Préstamo B/, "el foco es el primer objetivo de Bola de nieve");
assert.doesNotMatch(señalNieve.status, /Tarjeta A/);
const encabezado = encabezadoDeudas(nieve);
assert.ok(señalNieve.meta.endsWith(encabezado.libre), "fecha de la señal y del encabezado de Deudas salen del mismo plan");

const hibrida = avalancheProgress(state("Híbrida"));
assert.equal(hibrida.label, "Híbrida");
assert.match(hibrida.status, /Préstamo B/, "Híbrida ataca primero la de menor saldo");

const avalancha = avalancheProgress(state("Avalancha"));
assert.equal(avalancha.label, "Avalancha", "con Avalancha la etiqueta no cambia");
assert.match(avalancha.status, /Tarjeta A/, "con Avalancha el foco sigue siendo la de mayor APR");

console.log("ok  verify-fase2-foco-estrategia");
