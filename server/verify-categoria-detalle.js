/**
 * Detalle por categoría (Presupuesto › Límites). Lo que más importa: que su
 * total sea el mismo «Gastaste» que calcula finance.js, y que un mes a medias
 * no se compare contra uno completo.
 */
import assert from "node:assert/strict";
import { compute } from "./finance.js";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { categoryBars } from "../src/simple/simpleModel.js";
import { detalleCategoria, textoComparacion } from "../src/simple/categoriaDetalle.js";

const HOY = new Date(2026, 11, 24);
const base = seedToModel(initialData(HOY));

/**
 * lines: [group, name, plan, week]; txns: [ym, section, name, amount, day, extra]
 * `ym` con «h» al final es un mes de Historial.
 */
function estado(lines, txns, { hoy = HOY, elegido = "AUTO" } = {}) {
  const m = structuredClone(base);
  m.debts = [];
  m.settings.monthChoice = elegido;
  const claves = [...new Set(["2026-12", ...txns.map(([ym]) => ym)])];
  m.months = claves.map((ym, i) => {
    const [year, month] = ym.replace("h", "").split("-").map(Number);
    return { id: i + 1, label: ym, year, month, kind: ym.endsWith("h") ? "history" : "plan", sortOrder: i + 1 };
  });
  m.budgetLines = lines.map(([group, name, monthlyAmount, week = null], i) => ({ id: i + 1, group, name, monthlyAmount, week, dueDay: null, sortOrder: i + 1 }));
  m.txns = txns.map(([ym, section, name, amount, day, extra], i) => ({
    id: i + 1, monthId: claves.indexOf(ym) + 1, section, name, amount,
    week: day == null ? 1 : Math.min(4, Math.ceil(day / 7)),
    date: day == null ? null : `${ym.replace("h", "")}-${String(day).padStart(2, "0")}`,
    paid: 1, sortOrder: i + 1, accountId: null, transferGroupId: null, transferLeg: null, ...extra,
  }));
  return compute(m, hoy);
}
const COMIDA = { group: "variable", name: "Comida" };
const linea = [["variable", "Comida", 300]];

// Seis meses, el más reciente primero, con el promedio de los anteriores.
{
  const s = estado(linea, [
    ["2026-12", "variable", "Comida", 90, 3], ["2026-12", "variable", "Comida", 0.1, 4], ["2026-12", "variable", "Comida", 0.2, 5],
    ["2026-11", "variable", "Comida", 60, 10], ["2026-11", "variable", "Comida", 100, 29],
    ["2026-10", "variable", "Gasolina", 40, 2],
    ["2026-06", "variable", "Comida", 999, 2],
  ]);
  const d = detalleCategoria(s, COMIDA);
  assert.deepEqual(d.meses.map((m) => [m.year, m.month, m.total]), [
    [2026, 12, 90.3], [2026, 11, 160], [2026, 10, 0], [2026, 9, null], [2026, 8, null], [2026, 7, null],
  ], "octubre tiene gastos y ninguno de comida: $0. Septiembre no tiene nada: sin datos. Junio queda fuera");
  assert.deepEqual(d.meses.map((m) => m.actual), [true, false, false, false, false, false]);
  assert.deepEqual(d.promedio, { valor: 80, meses: 2 }, "el mes a medias no entra en el promedio");

  // El 24 de diciembre contra el 24 de noviembre, no contra noviembre entero.
  assert.deepEqual(d.comparacion, { tipo: "mismo-dia", ahora: 90.3, antes: 60, diferencia: 30.3, dia: 24, diaAntes: 24, mes: 12, mesAntes: 11, sinFecha: 0 });
  assert.deepEqual(textoComparacion(d.comparacion), { titulo: "$30.30 más que el mes pasado a esta fecha", detalle: "Al 24 de diciembre llevas $90.30; al 24 de noviembre llevabas $60." });
  assert.equal(d.meses[0].total, categoryBars(s)[0].spent);
}

// Un gasto con fecha futura ya cuenta en el mes, pero no en «hasta hoy».
{
  const d = detalleCategoria(estado(linea, [
    ["2026-12", "variable", "Comida", 50, 3], ["2026-12", "variable", "Comida", 25, 30], ["2026-12", "variable", "Comida", 5, null],
    ["2026-11", "variable", "Comida", 50, 10], ["2026-11", "variable", "Comida", 7, null],
  ]), COMIDA);
  assert.equal(d.meses[0].total, 80);
  assert.equal(d.comparacion.ahora, 50);
  assert.equal(d.comparacion.sinFecha, 2, "los gastos sin fecha se avisan");
  assert.equal(d.comparacion.provisional,true);
  assert.deepEqual(textoComparacion(d.comparacion), { titulo:"Comparación por confirmar", detalle:"Importes confirmados: al 24 de diciembre, $50; al 24 de noviembre, $50." });
}


// Recorded budget remains exact; observation never turns invalid dates,
// amounts or duplicate identities into a credible spending comparison.
{
  const s=estado(linea,[
    ["2026-12","variable","Comida",50.01,3],
    ["2026-12","variable","Comida",200,30], // future in current month
    ["2026-12","variable","Comida",100,5,{date:"2026-11-31"}],
    ["2026-12","variable","Comida",10,6,{date:"2026-12-06-extra"}],
    ["2026-12","variable","Comida","7.01",7],
    ["2026-12","variable","Comida",null,8],
    ["2026-11","variable","Comida",50.01,3],
    ["2026-11","variable","Comida",200,29,{date:"2027-01-05"}],
    ["2026-10","variable","Comida",50.01,3],
  ]);
  const d=detalleCategoria(s,COMIDA);
  assert.equal(d.meses[0].total,categoryBars(s)[0].spent,"conserva el libro");
  assert.deepEqual([d.comparacion.ahora,d.comparacion.antes,d.comparacion.provisional],[50.01,50.01,true]);
  assert.match(textoComparacion(d.comparacion).titulo,/por confirmar/i);
  assert.deepEqual(d.promedio,{valor:50.01,meses:1},"el mes con fecha ajena no certifica un promedio");
  assert.equal(d.historicoPendiente,1);
  const duplicate=detalleCategoria(estado(linea,[
    ["2026-12","variable","Comida",50.01,3,{id:9}],
    ["2026-12","variable","Comida",50.01,4,{id:"9"}],
    ["2026-11","variable","Comida",50.01,3],
  ]),COMIDA);
  assert.deepEqual([duplicate.comparacion.ahora,duplicate.comparacion.provisional],[0,true]);
  const noPrev=detalleCategoria(estado(linea,[["2026-12","variable","Comida",null,3]]),COMIDA);
  assert.equal(noPrev.comparacion,null);assert.equal(noPrev.mesPendiente,1);
  const legacyOrphan=detalleCategoria(estado(linea,[
    ["2026-12","variable","Comida",50.01,3,{transfer_leg:"out"}],
    ["2026-11","variable","Comida",50.01,3],
  ]),COMIDA);
  assert.deepEqual([legacyOrphan.comparacion.ahora,legacyOrphan.comparacion.provisional],[0,true]);

}

// Último día: el 28 de febrero es el mes entero, y se compara con enero entero.
{
  const txns = [["2027-02", "variable", "Comida", 10, 5], ["2027-01", "variable", "Comida", 30, 31]];
  const d = detalleCategoria(estado(linea, txns, { hoy: new Date(2027, 1, 28) }), COMIDA);
  assert.equal(d.comparacion.antes, 30);
  assert.equal(d.comparacion.diaAntes, 31);
  assert.deepEqual(textoComparacion(d.comparacion), { titulo: "$20 menos que el mes pasado a esta fecha", detalle: "Al 28 de febrero llevas $10; al 31 de enero llevabas $30." });
  // El 30 de marzo no existe en febrero: se corta en el 28.
  const marzo = detalleCategoria(estado(linea, [["2027-03", "variable", "Comida", 10, 5], ["2027-02", "variable", "Comida", 4, 28]], { hoy: new Date(2027, 2, 30) }), COMIDA);
  assert.deepEqual([marzo.comparacion.antes, marzo.comparacion.diaAntes], [4, 28]);
}

// Mes elegido a mano: el cerrado se compara completo; el futuro, no se compara.
{
  const txns = [["2026-11", "variable", "Comida", 20, 29], ["2026-10", "variable", "Comida", 30, 31], ["2027-01", "variable", "Comida", 5, 2], ["2026-12", "variable", "Comida", 8, 2]];
  const nov = detalleCategoria(estado(linea, txns, { elegido: "2026-11" }), COMIDA);
  assert.equal(nov.comparacion.tipo, "mes-completo");
  assert.deepEqual(textoComparacion(nov.comparacion), { titulo: "$10 menos que en octubre", detalle: "En noviembre gastaste $20; en octubre, $30." });
  const ene = detalleCategoria(estado(linea, txns, { elegido: "2027-01" }), COMIDA);
  assert.equal(ene.comparacion, null);
  assert.deepEqual(ene.promedio, { valor: 25, meses: 2 }, "diciembre no ha terminado: no entra en el promedio");
}

// Sin meses anteriores no se inventa ni promedio ni comparación.
{
  const d = detalleCategoria(estado(linea, [["2026-12", "variable", "Comida", 8, 2]]), COMIDA);
  assert.equal(d.promedio, null);
  assert.equal(d.comparacion, null);
  assert.equal(d.hayAnteriores, false);
}

// Historial cuenta si Plan no tiene gastos de ese mes; nunca se suman los dos.
{
  const solo = detalleCategoria(estado(linea, [["2026-11h", "variable", "Comida", 70, 3]]), COMIDA);
  assert.equal(solo.meses[1].total, 70);
  const ambos = detalleCategoria(estado(linea, [["2026-11h", "variable", "Comida", 70, 3], ["2026-11", "variable", "Comida", 65, 3]]), COMIDA);
  assert.equal(ambos.meses[1].total, 65);
}

// Al abrir el presupuesto activo, el detalle nunca sustituye su libro
// por un Historial del mismo mes civil, aunque el Plan esté vacío.
{
  const txns = [["2026-12","variable","Comida",25.03,3],["2026-12h","variable","Comida",75.01,3]];
  const p = estado(linea,txns);
  const d=detalleCategoria(p,COMIDA);
  assert.equal(d.meses[0].total,25.03);
  assert.equal(d.mayores[0].monthId,p.activeMonth.id);
  assert.equal(d.meses[0].total,categoryBars(p)[0].spent);
  const empty=estado(linea,[txns[1]]);
  assert.equal(empty.activeMonth.kind,"plan");
  assert.equal(detalleCategoria(empty,COMIDA).meses[0].total,null);
  assert.deepEqual(detalleCategoria(empty,COMIDA).mayores,[]);
  assert.equal(categoryBars(empty)[0].spent,0);
}

// Los datos antiguos conservan la semántica de transferencias y montos
// del motor; el detalle no puede agregar gastos ausentes de «Gastaste».
{
  const s=estado(linea,[
    ["2026-12","variable","Comida",12.34,3],
    ["2026-12","variable","Comida",90.01,4,{transfer_group_id:123}],
    ["2026-12","variable","Comida","7.01",5],
  ]);
  const d=detalleCategoria(s,COMIDA);
  assert.equal(categoryBars(s)[0].spent,12.34);
  assert.equal(d.meses[0].total,12.34);
  assert.deepEqual(d.mayores.map(t=>t.amount),[12.34]);
}

// Los más grandes del mes: cinco, de mayor a menor; ni transferencias ni reembolsos.
{
  const d = detalleCategoria(estado(linea, [
    ...[5, 50, 20, 30, 10, 40].map((monto, i) => ["2026-12", "variable", "Comida", monto, i + 1]),
    ["2026-12", "variable", "Comida", 500, 7, { transferGroupId: 9, transferLeg: "out" }],
    ["2026-12", "variable", "Comida", -15, 8], ["2026-12", "variable", "Comida", null, 9],
    ["2026-12", "ingreso", "Comida", 800, 9], ["2026-12", "variable", "Gasolina", 900, 9],
  ]), COMIDA);
  assert.deepEqual(d.mayores.map((t) => t.amount), [50, 40, 30, 20, 10]);
  assert.equal(d.gastosDelMes, 6);
  assert.equal(d.meses[0].total, 140, "el reembolso resta, la transferencia no cuenta");
}

// Varias líneas: el detalle es de la categoría entera y lo dice.
{
  const d = detalleCategoria(estado([["variable", "Comida", 10, 1], ["variable", "Comida", 20, 2]], [
    ["2026-12", "variable", "Comida", 5, 2], ["2026-12", "variable", "Comida", 6, 9], ["2026-12", "variable", "Comida", 7, 23],
  ]), COMIDA);
  assert.equal(d.partida, true);
  assert.equal(d.meses[0].total, 18);
  assert.equal(detalleCategoria(estado(linea, []), COMIDA).partida, false);
}

// Paridad con finance.js: 300 hogares generados, con nombres repetidos en
// varios grupos y gastos anotados en otra sección.
let comparadas = 0;
for (let i = 1; i <= 300; i += 1) {
  const r = (n, k) => ((i * 7919 + k * 104729 + i * k * 31) % n);
  const G = ["fijo", "variable", "ahorro", "deuda"];
  const N = ["Comida", "Renta", "Extra"];
  const usadas = new Set();
  const lines = Array.from({ length: 5 }, (_, k) => [G[r(4, k)], N[r(3, k + 9)], r(300, k)]).filter(([g, n]) => !usadas.has(g + n) && usadas.add(g + n));
  const txns = Array.from({ length: 14 }, (_, k) => ["2026-12", [...G, "ingreso"][r(5, k + 20)], N[r(3, k + 40)], r(9000, k + 60) / 100, 1 + r(28, k + 80)]);
  const s = estado(lines, txns);
  for (const [group, bucket] of Object.entries(s.budget)) {
    if (group === "ingreso") continue;
    for (const line of bucket.lines) {
      assert.equal(detalleCategoria(s, { group, name: line.name }).meses[0].total ?? 0, line.spent, `hogar ${i}: ${group} ${line.name}`);
      comparadas += 1;
    }
  }
}
assert.ok(comparadas > 600);

// Datos raros: no rompen la página.
for (const raro of [null, {}, { ledger: null }, { today: "2026-12-24", ledger: [] }]) assert.equal(detalleCategoria(raro, COMIDA), null);

console.log(`PASS detalle por categoría: ${comparadas} totales iguales a finance.js`);
