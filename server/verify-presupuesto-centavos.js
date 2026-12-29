/**
 * Presupuesto en centavos exactos (B9 / TD20). 0.1 + 0.2 da 0.30000000000000004:
 * gastar justo lo planeado no puede decir «Te pasaste».
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { linesTotals, weeklyLinesOf } from "../src/presupuestoStats.js";

const today = new Date(2026, 11, 16);
const base = seedToModel(initialData(today));
const month = base.months[0];
const GRUPOS = ["fijo", "variable", "ahorro", "deuda"];

/** Una línea por monto; `planes` y `gastos` en centavos, repartidos entre los cuatro grupos. */
function estado(planes, gastos, week = null) {
  const m = structuredClone(base);
  const nuevas = (lista) => lista.map((valor, i) => ({ valor: valor / 100, group: GRUPOS[i % 4], name: `Línea ${i}` }));
  m.debts = [];
  m.budgetLines = nuevas(planes).map(({ valor, group, name }, i) => ({ id: i + 1, group, name, week, monthlyAmount: valor, sortOrder: i + 1 }));
  m.txns = nuevas(gastos).map(({ valor, group, name }, i) => ({ id: i + 1, monthId: month.id, week: week ?? 1, section: group, name, amount: valor, date: "2026-12-04", sortOrder: i + 1 }));
  return compute(m, today);
}
const suma = (lista) => lista.reduce((total, n) => total + n, 0);

// El caso de la auditoría: plan de $0.30 en una línea, gastado en dos.
const justo = estado([30, 0], [10, 20]);
assert.equal(justo.budgetTotal, 0.3);
assert.equal(justo.budgetSpent, 0.3, "0.10 + 0.20 son 0.30");
assert.equal(justo.budgetTotal - justo.budgetSpent < 0, false, "gastar lo planeado no es pasarse");
assert.equal(justo.kpis.budgetLeft, 0);

// Mes y semana, con montos variados y resultado calculado aparte en centavos.
let casos = 0;
for (let i = 1; i <= 200; i += 1) {
  const planes = Array.from({ length: 4 + (i % 9) }, (_, j) => 1 + ((i * 293 + j * 101) % 20000));
  const gastos = planes.map((_, j) => 1 + ((i * 157 + j * 211) % 20000));
  for (const week of [null, 2]) {
    const s = estado(planes, gastos, week);
    const semana = s.budgetWeeks.find((w) => w.week === week);
    for (const fila of [{ amount: s.budgetTotal, spent: s.budgetSpent }, semana]) {
      assert.equal(fila.amount, suma(planes) / 100);
      assert.equal(fila.spent, suma(gastos) / 100);
    }
    assert.equal(s.kpis.budgetLeft, (suma(planes) - suma(gastos)) / 100);
    for (const [k, grupo] of GRUPOS.entries()) {
      const deGrupo = (lista) => suma(lista.filter((_, j) => j % 4 === k));
      assert.equal(semana.groups[grupo].amount, deGrupo(planes) / 100);
      assert.equal(semana.groups[grupo].spent, deGrupo(gastos) / 100);
      assert.equal(semana.groups[grupo].difference, (deGrupo(planes) - deGrupo(gastos)) / 100);
    }
    casos += 1;
  }
}

// Las tablas de la página.
const t = linesTotals([{ monthlyAmount: 0.1, spent: 0.3 }, { monthlyAmount: 0.2, spent: 0 }]);
assert.deepEqual([t.plan, t.spent, t.difference, t.used], [0.3, 0.3, 0, 1]);
assert.equal(weeklyLinesOf([{ week: 1, monthlyAmount: 0.1 }, { week: 1, monthlyAmount: 0.2 }])[0].plan, 0.3);

console.log(`PASS presupuesto en centavos: ${casos} casos de mes y semana, sin «Te pasaste» fantasma`);

const { budgetTiming, budgetTimingNote } = await import("../src/budgetTiming.js");
{
  const m = structuredClone(base);
  m.budgetLines = [
    {id: 91, group: "variable", name: "Comida QA", monthlyAmount:100, week:4, sortOrder:1},
    {id: 92, group: "variable", name: "Gas QA", monthlyAmount:20, week:3, sortOrder:2}
  ];
  m.txns = [
    [111,4,"Comida QA",10.01,"2026-12-24"],
    [112,4,"Comida QA",20.02,"2026-12-28"],
    [113,4,"Comida QA",0.01,"2026-12-32"],
    [114,3,"Gas QA",2,"2026-12-18"]
  ].map(([id,week,name,amount,date])=>({id,monthId:month.id,week,name,amount,date,section:"variable",sortOrder:id}));
  const s=compute(m,new Date(2026,11,24));
  assert.deepEqual(budgetTiming(s),{consistent:true,dated:12.01,future:20.02,undated:.01});
  assert.deepEqual(budgetTiming(s,4),{consistent:true,dated:10.01,future:20.02,undated:.01});
  assert.equal(budgetTiming(s,3),null);
  assert.equal(budgetTiming({...s,budgetSpent:s.budgetSpent+.01}).consistent,false);
  assert.match(budgetTimingNote({consistent:false}),/por confirmar/);
}
