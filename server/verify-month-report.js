/**
 * Reporte del mes: arma cifras ya calculadas, sin tocar el libro.
 * El mes activo coincide con Mes, Presupuesto y Pasivos. Goldens intactos.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import seed from "./seed-data.json" with { type: "json" };
import { actualMonth, payAmbiguous } from "../src/debtPaymentDisplay.js";
import { statusText } from "../src/format.js";
import {
  buildMonthReport,
  isMonthReportRoute,
  monthReportHref,
  monthReportShareText,
} from "../src/monthReport.js";

const today = new Date(2026, 11, 16);
const state = compute(seedToModel(seed), today);
const month = state.activeMonth;
assert.ok(month?.id, "la semilla tiene mes activo");

assert.equal(isMonthReportRoute(`/mes/${month.id}/reporte`), true);
assert.equal(isMonthReportRoute("/mes/reporte"), true);
assert.equal(isMonthReportRoute(`/mes/${month.id}`), false);
assert.equal(isMonthReportRoute(`/mes/${month.id}/semana/1`), false);
assert.equal(monthReportHref(month.id), `#/mes/${month.id}/reporte`);
assert.equal(monthReportHref(month.id, true), `#/plan/mes/${month.id}/reporte`);

const ledger = state.ledger.find((row) => row.month.id === month.id);
const report = buildMonthReport(state, `/mes/${month.id}/reporte`);
assert.equal(report.empty, false);
assert.equal(report.month.id, month.id);
assert.equal(report.summary.ingreso, ledger.ingreso);
assert.equal(report.summary.fijo, ledger.fijo);
assert.equal(report.summary.variable, ledger.variable);
assert.equal(report.summary.ahorro, ledger.ahorro);
assert.equal(report.summary.deuda, ledger.deuda);
assert.equal(report.summary.flow, ledger.flow);
console.log("ok  resumen = totales de Mes");

assert.equal(report.budget.planned, state.budgetTotal);
assert.equal(report.budget.spent, state.budgetSpent);
assert.equal(report.budget.left, state.kpis.budgetLeft);
assert.equal(report.budget.incomePlanned, state.budgetIncome);
assert.equal(report.budget.incomeActual, state.budgetIncomeActual);
for (const group of ["ingreso", "fijo", "variable", "ahorro", "deuda"]) {
  const row = report.budget.groups.find((item) => item.id === group);
  assert.equal(row.amount, state.budget[group].amount, `${group} plan`);
  assert.equal(row.spent, state.budget[group].spent, `${group} real`);
  assert.equal(row.lines.length, state.budget[group].lines.length, `${group} líneas`);
  for (const line of state.budget[group].lines) {
    const shown = row.lines.find((item) => item.id === line.id);
    assert.equal(shown.spent, line.spent, `línea ${line.name}`);
    assert.equal(shown.amount, line.monthlyAmount, `plan ${line.name}`);
  }
}
console.log("ok  presupuesto = Presupuesto del mes activo");

assert.equal(report.debts.length, state.debts.rows.filter((debt) => debt.name).length);
for (const debt of state.debts.rows.filter((row) => row.name)) {
  const shown = report.debts.find((row) => row.id === debt.id);
  assert.equal(shown.paidThisMonth, actualMonth(debt), `pago ${debt.name}`);
  const status = debt.overdue ? "Atrasado" : payAmbiguous(debt) ? "Revisar pagos" : debt.incomplete ? "Incompleto" : statusText(debt.paymentStatus);
  assert.equal(shown.status, status, `estado ${debt.name}`);
}
assert.equal(report.debtsPaidThisMonth, state.debts.actualPaymentThisMonth ?? state.debts.paymentThisMonth);
console.log("ok  deudas = Pasivos");

for (const section of report.sections) {
  assert.equal(section.total, ledger[section.id], `sección ${section.id}`);
  const summed = section.rows.reduce((sum, row) => sum + Math.round(row.amount * 100), 0) / 100;
  assert.equal(Math.round(summed * 100), Math.round(Number(section.total) * 100), `suma ${section.id}`);
}
console.log("ok  tablas por sección cuadran con el mes");

const other = [...state.months.plan, ...state.months.history].find((row) => row.id !== month.id);
if (other) {
  const otherLedger = state.ledger.find((row) => row.month.id === other.id);
  const otherReport = buildMonthReport(state, `/mes/${other.id}/reporte`);
  assert.equal(otherReport.summary.ingreso, otherLedger.ingreso);
  assert.equal(otherReport.summary.flow, otherLedger.flow);
  assert.equal(otherReport.isActive, false);
  console.log("ok  otro mes usa su propio libro");
}

// El dato financiero es el pago que el motor atribuyó, no cualquier fila con el mismo nombre.
const fixture = seedToModel(seed);
const targetDebt = fixture.debts.find(d=>d.name);
const nextMonth = {id:Math.max(...fixture.months.map(m=>m.id))+1,kind:"plan",label:"QA Ene 2027",year:2027,month:1};
fixture.months.push(nextMonth);
const firstId = Math.max(0,...fixture.txns.map(t=>t.id))+1;
fixture.txns.push({id:firstId,monthId:nextMonth.id,week:1,section:"ingreso",name:targetDebt.name,date:"2027-01-02",amount:200,sortOrder:1});
fixture.txns.push({id:firstId+1,monthId:nextMonth.id,week:1,section:"deuda",name:targetDebt.name,date:"2027-01-03",amount:100,sortOrder:2});
fixture.journal = [{id:1,date:"2026-12-01",note:"Nota anterior"},{id:2,date:"2026-12-16",note:"Nota reciente"}];
const withEntries = compute(fixture,today);
const futureReport = buildMonthReport(withEntries,`/mes/${nextMonth.id}/reporte`);
assert.equal(futureReport.debts.find(d=>d.id===targetDebt.id).paidThisMonth,0);
assert.equal(futureReport.debtsPaidThisMonth,0);
const notesReport = buildMonthReport(withEntries,`/mes/${month.id}/reporte`);
assert.deepEqual(notesReport.notes.filter(n=>n.kind==="cierre").map(n=>n.text),["Nota anterior","Nota reciente"]);
console.log("ok  no confunde ingresos ni pagos futuros con deuda pagada; conserva notas del mes completo");

const share = monthReportShareText(report);
assert.match(share, new RegExp(month.label));
assert.match(share, /Ingreso/);

assert.equal(state.debts.totalPaid, 745);
assert.equal(state.simulator.freeLabel, "Jul-2029");
console.log("ok  goldens $745 y Jul-2029");

console.log("PASS month-report");
