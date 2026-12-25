/**
 * Control diario (src/simple/controlDiario.js): veredicto «¿puedo gastar
 * esto?», sobrante y ajustes. Escenarios: normal, mes apretado, primer
 * día, sin límites y día de renta (fijo grande hoy no salta el %).
 */
import assert from "node:assert/strict";
import {
  cargarPrefsControl, diasVentanaSemana, guardarPrefsControl,
  normalizarPrefsControl, sobranteHoy, veredictoGasto,
} from "../src/simple/controlDiario.js";

const checks = [];
function check(name, fn) {
  try { fn(); checks.push(`ok  ${name}`); }
  catch (error) { checks.push(`FAIL ${name}: ${error.message}`); process.exitCode = 1; }
}

function estado({ today = "2026-12-20", budgetTotal = 3100, txns = [], budget = {}, goals = [] } = {}) {
  const [year, month] = today.split("-").map(Number);
  const suma = (section) => txns.filter((t) => t.section === section).reduce((s, t) => s + t.amount, 0);
  return {
    today, budgetTotal, budget,
    ledger: [{
      month: { kind: "plan", year, month },
      fijo: suma("fijo"), deuda: suma("deuda"), ahorro: suma("ahorro"), variable: suma("variable"),
      transactions: txns,
    }],
    investments: { goals: { rows: goals } },
  };
}

check("defaults visibles y reversibles", () => {
  assert.deepEqual(normalizarPrefsControl(null), { sobrante: "repartir", semana: "proximos7", tono: "suave" });
  assert.deepEqual(normalizarPrefsControl({ sobrante: "x", semana: "lunes-domingo", tono: "directo" }),
    { sobrante: "repartir", semana: "lunes-domingo", tono: "directo" });
  const memoria = new Map();
  const storage = { getItem: (k) => memoria.get(k) ?? null, setItem: (k, v) => memoria.set(k, v) };
  guardarPrefsControl({ sobrante: "meta" }, storage);
  assert.equal(cargarPrefsControl(storage).sobrante, "meta");
});

check("normal: cabe y barras hoy/semana/mes", () => {
  // 20 dic: quedan 12 días. Sin gasto previo, día = 3100/12 ≈ 258.33.
  const v = veredictoGasto(estado(), 50);
  assert.equal(v.nivel, "bien");
  assert.equal(v.quedaHoy, 258.33);
  assert.equal(v.despuesHoy, 208.33);
  assert.deepEqual(v.barras.map((b) => b.id), ["hoy", "semana", "mes"]);
  assert.equal(v.alternativa, null);
});

check("mes apretado: pasado con alternativa de mañana", () => {
  const txns = [{ section: "variable", amount: 2900, date: "2026-12-10", name: "x" }];
  const v = veredictoGasto(estado({ txns }), 100);
  assert.equal(v.nivel, "pasado");
  assert.ok(v.alternativa && v.alternativa.manana >= 0);
  const directo = veredictoGasto(estado({ txns }), 100, { tono: "directo" });
  assert.match(directo.titulo, /No/);
});

check("primer día del mes", () => {
  const v = veredictoGasto(estado({ today: "2026-12-01" }), 100);
  assert.equal(v.quedaHoy, 100); // 3100/31
  assert.equal(v.nivel, "apretado"); // justo el día completo
});

check("sin límites no inventa cifras", () => {
  const v = veredictoGasto(estado({ budgetTotal: 0 }), 50);
  assert.equal(v.sinLimites, true);
  assert.match(v.texto, /límites/);
  assert.equal(sobranteHoy(estado({ budgetTotal: 0 })), null);
});

check("día de renta: fijo grande hoy no salta el % del día", () => {
  const txns = [
    { section: "fijo", amount: 1500, date: "2026-12-20", name: "Renta" },
    { section: "variable", amount: 20, date: "2026-12-20", name: "Café" },
  ];
  const budget = { fijo: { amount: 1500 } };
  const v = veredictoGasto(estado({ txns, budget }), 10);
  // La renta ya estaba apartada: el día no se encoge por pagarla hoy.
  assert.equal(v.nivel, "bien");
  assert.ok(v.barras[0].pct < 80, `pct hoy ${v.barras[0].pct}`);
});

check("semana lunes-domingo acorta la ventana", () => {
  // 20 dic 2026 es domingo: ventana lun-dom = 1 día; próximos 7 = 7.
  assert.equal(diasVentanaSemana("2026-12-20", "lunes-domingo", 12), 1);
  assert.equal(diasVentanaSemana("2026-12-20", "proximos7", 12), 7);
  const v = veredictoGasto(estado(), 10, { semana: "lunes-domingo" });
  assert.match(v.barras[1].etiqueta, /lun/);
});

check("sobrante: repartir y meta", () => {
  const goals = [{ name: "Fondo", targetAmount: 1000, scopeValue: 680 }];
  const repartir = sobranteHoy(estado({ goals }), {});
  assert.equal(repartir.destino, "repartir");
  assert.ok(repartir.sobrante > 0 && repartir.extraPorDia > 0);
  const meta = sobranteHoy(estado({ goals }), { sobrante: "meta" });
  assert.equal(meta.meta.nombre, "Fondo");
  assert.equal(meta.meta.pct, 68);
});

console.log(checks.join("\n"));
console.log(`verify-control-diario: ${checks.filter((c) => c.startsWith("ok")).length}/${checks.length} ok`);
