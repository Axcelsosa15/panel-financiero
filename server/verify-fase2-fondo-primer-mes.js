/**
 * PF-AUDIT-030 · «Meses que cubre el fondo» no usa el gasto de pocos días
 * como si fuera un mes completo.
 *
 * Antes: solo diciembre, hoy 3 dic, gasto $50.00 y fondo $1,000.00 daban
 * «20 meses» y la señal de colchón lo marcaba sano. Sin un mes cerrado la
 * cifra queda por calcular; con noviembre cerrado no cambia (0.5).
 * Datos inventados.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { bufferHealth } from "../src/panoramaSignals.js";

const today = new Date(2026, 11, 3);
const txn = (id, monthId, section, name, amount, date) => ({ id, monthId, week: 1, section, name, amount, date, accountId: 1, sortOrder: id });
function model({ conNoviembre = false } = {}) {
  const m = seedToModel(initialData(today));
  m.months = [{ id: 2, year: 2026, month: 12, label: "Dic 2026", kind: "plan", sortOrder: 2 }];
  m.accounts = [{ id: 1, name: "Banco", kind: "banco", openingBalance: 0, sortOrder: 1 }];
  m.budgetLines = [];
  m.debts = [];
  m.txns = [txn(1, 2, "ingreso", "Pago", 700, "2026-12-03"), txn(2, 2, "variable", "Comida", 50, "2026-12-02")];
  if (conNoviembre) {
    m.months.unshift({ id: 1, year: 2026, month: 11, label: "Nov 2026", kind: "plan", sortOrder: 1 });
    m.txns.push(txn(3, 1, "ingreso", "Pago", 2500, "2026-11-15"), txn(4, 1, "fijo", "Renta", 2000, "2026-11-01"));
  }
  m.settings = { ...m.settings, emergencyFund: 1000 };
  return compute(m, today);
}

const primerMes = model();
assert.notEqual(primerMes.kpis.emergencyMonths, 20, "tres días de gasto no son un mes");
assert.equal(primerMes.kpis.emergencyMonths, null, "sin mes cerrado, la cifra queda por calcular");
assert.equal(primerMes.kpis.averageFromCurrentMonth, true, "se marca que el gasto medio sale del mes en curso");
const colchon = bufferHealth(primerMes);
assert.notEqual(colchon.level, "ok", "la señal de colchón no lo da por sano");
assert.match(colchon.status, /cerrar el primer mes/);

const conCierre = model({ conNoviembre: true });
assert.equal(conCierre.kpis.averageFromCurrentMonth, false);
assert.equal(conCierre.kpis.emergencyMonths, 0.5, "con noviembre cerrado: $1,000.00 / $2,000.00");
assert.equal(bufferHealth(conCierre).level, "warn", "medio mes sigue siendo colchón corto");

const sinFondo = compute({ ...seedToModel(initialData(today)), settings: { ...seedToModel(initialData(today)).settings, emergencyFund: null } }, today);
assert.equal(sinFondo.kpis.emergencyMonths, null, "sin fondo sigue sin cifra");

console.log("ok  verify-fase2-fondo-primer-mes");
