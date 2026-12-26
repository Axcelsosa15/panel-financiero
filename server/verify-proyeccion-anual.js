/**
 * Resumen anual con meses inventados y resultados hechos a mano (TD14 / B15):
 * tasas, acumulado, promedios, tendencia y estimación. Lo principal: el mes en
 * curso va a medias y no puede pasar por un mes completo.
 */
import assert from "node:assert/strict";
import { initialData } from "./initial.js";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";

/** filas: [índice de mes, sección, monto] */
function anual(hoy, filas, ajustes = {}, omit = []) {
  // Fecha fija: sin ella el plan empieza en el mes en que se corre la prueba.
  const raw = initialData(new Date(2026, 11, 1));
  const planes = raw.months.filter((month) => month.kind === "plan");
  filas.forEach(([indice, section, amount, date], sortOrder) => {
    const month = planes[indice];
    raw.transactions.push({ monthLabel: month.label, week: 1, section, name: "QA", amount, sortOrder,
      date: date ?? `${month.year}-${String(month.month).padStart(2, "0")}-02` });
  });
  raw.months = raw.months.filter(month => !omit.includes(planes.indexOf(month)));
  const model = seedToModel(raw);
  Object.assign(model.settings, ajustes);
  const state = compute(model, hoy);
  return { ...state.annual, kpis: state.kpis };
}
const casi = (real, esperado, texto) => assert.ok(real != null && Math.abs(real - esperado) < 0.005, `${texto}: ${real}, esperaba ${esperado}`);
const mes = (indice, ingreso, fijo) => [[indice, "ingreso", ingreso], [indice, "fijo", fijo]];

// Plan de prueba: Dic-2026 (0), Ene-2027 (1), Feb (2), Mar (3), Abr (4)…
{
  // Sobrantes 100, 200 y 300 en meses cerrados: sube 100 al mes.
  const r = anual("2027-03-01", [...mes(0, 1000, 900), ...mes(1, 1000, 800), ...mes(2, 1000, 700)]);
  casi(r.slope, 100, "tendencia");
  assert.equal(r.forecastLabel, "Abr-2027", "se estima el mes que viene, no el que ya empezó");
  casi(r.forecast, 500, "estimado de abril: 300 en febrero y 100 más cada mes");
  casi(r.average.flow, 200, "sobrante promedio");
  assert.deepEqual(r.rows.slice(0, 3).map((row) => row.cumulative), [100, 300, 600], "acumulado");
  assert.deepEqual(r.rows.slice(0, 3).map((row) => row.vsPrevious), [null, 100, 100], "contra el mes anterior");
  assert.equal(r.best, "Feb-2027");
  assert.equal(r.worst, "Dic-2026");
}
{
  // Tasas, y sin ingreso no se inventa un 0 %.
  const r = anual("2027-02-10", [[0, "ingreso", 2000], [0, "ahorro", 300], [0, "deuda", 500], [1, "fijo", 50]]);
  casi(r.rows[0].savingsRate, 0.15, "tasa de ahorro");
  casi(r.rows[0].debtRate, 0.25, "tasa de deuda");
  assert.equal(r.rows[1].savingsRate, null, "sin ingreso no hay tasa");
}
{
  // Cuatro meses iguales (+500) y abril recién empezado: solo la renta.
  const iguales = [0, 1, 2, 3].flatMap((i) => mes(i, 2500, 2000));
  const antes = anual("2027-04-03", iguales, { emergencyFund: 6000 });
  const conRenta = anual("2027-04-03", [...iguales, [4, "fijo", 800]], { emergencyFund: 6000 });
  const conCheque = anual("2027-04-03", [...iguales, [4, "ingreso", 1200]], { emergencyFund: 6000 });
  for (const [nombre, r] of [["sin nada en abril", antes], ["con la renta pagada", conRenta], ["recién cobrado", conCheque]]) {
    casi(r.slope, 0, `${nombre}: la tendencia sigue estable`);
    casi(r.forecast, 500, `${nombre}: mayo se estima con meses completos`);
    assert.equal(r.forecastLabel, "May-2027");
    casi(r.average.ingreso, 2500, `${nombre}: ingreso promedio`);
    casi(r.average.spent, 2000, `${nombre}: gasto promedio`);
    assert.equal(r.average.months, 4, `${nombre}: cuentan 4 meses`);
    casi(r.kpis.emergencyMonths, 3, `${nombre}: 6,000 cubren 3 meses de 2,000`);
  }
  casi(conRenta.ytd.flow, 1200, "el año sí incluye lo de este mes: 4 × 500 − 800");
}
{
  // Anotar por adelantado un mes futuro no es un dato.
  const r = anual("2027-02-10", [...mes(0, 1000, 900), ...mes(1, 1000, 900), [5, "ingreso", 9000]]);
  casi(r.slope, 0, "un mes futuro no mueve la tendencia");
  casi(r.average.ingreso, 1000, "ni el promedio");
}
{
  // Primer mes: aún no hay ninguno cerrado. Los promedios enseñan lo que hay; no se estima.
  const r = anual("2026-12-20", mes(0, 1000, 600));
  assert.equal(r.forecast, null, "sin 2 meses cerrados no se estima");
  assert.equal(r.slope, null);
  casi(r.average.ingreso, 1000, "el promedio usa el mes en curso si es el único");
  assert.equal(r.average.closed, 0);
}
{
  // Un hueco en medio cuenta como tiempo que pasó: 100 → (nada) → 300 es +100 al mes.
  const r = anual("2027-03-05", [...mes(0, 1000, 900), ...mes(2, 1000, 700)]);
  casi(r.slope, 100, "tendencia con un mes sin datos");
}
{
  // Sin meses cerrados, no confundir el plan futuro con la realidad de hoy.
  const r = anual("2026-12-20", [
    [0, "ingreso", 100.01], [0, "fijo", 20.02],
    [0, "ingreso", 500, "2026-12-25"], [4, "ingreso", 9000],
  ]);
  casi(r.average.ingreso, 100.01, "solo ingresos efectivos del mes en curso");
  casi(r.average.flow, 79.99, "solo flujo efectivo hasta hoy");
  assert.equal(r.average.months, 1);
  assert.equal(r.best, "Dic-2026");
  assert.equal(r.bestFlow, 79.99);
  assert.equal(r.worstFlow, 79.99);
  casi(r.rows[0].ingreso, 600.01, "el registro mensual conserva lo previsto");
  casi(r.totals.ingreso, 9600.01, "el plan completo conserva lo previsto");
}
{
  const r = anual("2026-12-01", [[0, "ingreso", 500, "2026-12-25"], [4, "ingreso", 9000]]);
  assert.equal(r.average.months, 0, "solo futuros: aún no hay base histórica");
  assert.equal(r.best, null);
  assert.equal(r.worst, null);
  assert.equal(r.forecast, null);
}
{
  // A month omitted from the ledger is still time on the calendar.
  const r = anual("2027-03-05", [...mes(0,1000,900), ...mes(2,1000,700)], {}, [1]);
  casi(r.slope,100,"dos meses reales entre diciembre y febrero");
  casi(r.forecast,500,"abril, no dos saltos de una serie comprimida");
  assert.equal(r.forecastLabel,"Abr-2027");
  assert.deepEqual(r.rows.slice(0,2).map(row=>row.label),["Dic-2026","Feb-2027"]);
}
console.log("PASS proyección anual: solo meses cerrados, con resultados hechos a mano");
