import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reviewGroups, pendingCount, trendTotals, payoffLabel, monthRange, partirTendencia, esMovimientosVacio } from "../src/movimientosStats.js";

const fakeDupes = rows => rows.length > 1 ? [[rows[0], rows[1]]] : [];
const state = { ledger: [{ month: { id: 1, label: "Dic 2026" }, transactions: [
  { id: 1, name: "Café", amount: 4, date: "2026-12-01", accountId: 1, section: "variable" },
  { id: 2, name: "Café", amount: 4, date: "2026-12-01", accountId: null, section: "variable" },
  { id: 3, name: "Pago", amount: 50, date: "", accountId: 2, section: "transferencia", transferGroupId: 9 },
  { id: 4, name: "Sin monto", amount: null, date: "", accountId: null, section: "variable" },
] }] };
const groups = reviewGroups(state, fakeDupes);
assert.deepEqual(groups.map(g => [g[0], g[2].length]), [["duplicados", 1], ["sin-cuenta", 1], ["sin-fecha", 1]]);
assert.equal(groups[1][2][0][0].monthLabel, "Dic 2026");
assert.equal(groups[2][2][0][0].id, 3, "a dated-less transfer still needs a date");
assert.equal(pendingCount(groups), 3);

const t = trendTotals([
  { ingreso: 1000, fijo: 400, variable: 300, ahorro: 100, deuda: 100, flow: 100, hasData: true },
  { ingreso: 800, fijo: 400, variable: 500, ahorro: 0, deuda: 0, flow: -100.5, hasData: true },
  { ingreso: 0, fijo: 0, variable: 0, ahorro: 0, deuda: 0, flow: 0, hasData: false },
]);
assert.equal(t.months, 2);
assert.equal(t.total.ingreso, 1800);
assert.equal(t.total.flow, -0.5);
assert.equal(t.average.variable, 400);
assert.equal(t.negative, 1);
assert.deepEqual(trendTotals([]).average.flow, 0);

// Tendencia compacta: meses sin datos plegados; actual y con datos siempre.
const trendRows = [
  { label: "Nov-2026", hasData: true },
  { label: "Dic-2026", hasData: false },
  { label: "Ene-2027", hasData: false },
  { label: "Feb-2027", hasData: false },
];
const plegada = partirTendencia(trendRows, "Dic-2026");
assert.deepEqual(plegada.visibles.map(r => r.label), ["Nov-2026", "Dic-2026"]);
assert.equal(plegada.ocultos, 2);
const desplegada = partirTendencia(trendRows, "Dic-2026", true);
assert.equal(desplegada.visibles.length, 4);
assert.equal(desplegada.ocultos, 0);
// Sin mes actual en la lista y todo vacío: no se esconde nada.
assert.equal(partirTendencia(trendRows.slice(2), "Dic-2026").visibles.length, 2);
assert.deepEqual(partirTendencia([], "Dic-2026"), { visibles: [], ocultos: 0 });
assert.deepEqual(partirTendencia(null, "Dic-2026"), { visibles: [], ocultos: 0 });

// Vacío de Movimientos: solo sin ningún dato; cualquier dato devuelve paneles.
assert.equal(esMovimientosVacio({}, {}, 0), true);
assert.equal(esMovimientosVacio(null, null, 0), true);
assert.equal(esMovimientosVacio({}, {}, 1), false, "movimiento de otro mes: hay tendencia");
assert.equal(esMovimientosVacio({ totalBalance: 500 }, {}, 0), false, "con deuda hay algo que mostrar");
assert.equal(esMovimientosVacio({}, { budgetLeft: 300 }, 0), false, "con límite hay presupuesto");
assert.equal(esMovimientosVacio({ income: 100 }, {}, 0), false);

// Vacíos con siguiente acción: texto y enlace presentes en la fuente.
const detalle = readFileSync(new URL("../src/pages/Detalle.jsx", import.meta.url), "utf8");
assert.match(detalle, /Todavía no hay movimientos/, "Movimientos vacío se explica");
assert.match(detalle, /Anotar el primer movimiento/, "Movimientos vacío ofrece anotar");
const pagosFijos = readFileSync(new URL("../src/simple/PagosFijos.jsx", import.meta.url), "utf8");
assert.match(pagosFijos, /Poner día en Pasivos/, "Pagos fijos vacío enlaza a Pasivos");
assert.match(pagosFijos, /hrefOf\("\/plan\/presupuesto\/completo"\)\}>Poner día en Límites por semana/, "Pagos fijos vacío enlaza a la pantalla que sí tiene el día de pago (L2-19)");
const futuro = readFileSync(new URL("../src/simple/Futuro.jsx", import.meta.url), "utf8");
assert.match(futuro, /Planear el primer gasto/, "Próximos vacío ofrece planear");
assert.match(futuro, /Registrar entrada prevista/, "Entradas vacío ofrece registrar");

assert.equal(payoffLabel([{ monthsToPayoff: 3 }, { monthsToPayoff: 12 }, {}], 10), 12);
assert.equal(payoffLabel([{}], 10), "Nunca");
assert.equal(payoffLabel([], 0), "Sin pagos");
assert.equal(payoffLabel([{name:"Cero APR",currentBalance:100,monthsToPayoff:10},{name:"Sin APR",currentBalance:3000,monthsToPayoff:null}],10),"Por confirmar","un plazo desconocido de saldo positivo no desaparece del total");
assert.equal(payoffLabel([{name:"Con plazo",currentBalance:100,monthsToPayoff:10},{name:"Saldo sin confirmar",currentBalance:null,monthsToPayoff:null}],10),"Por confirmar");
assert.equal(payoffLabel([{name:"Con plazo",currentBalance:100,monthsToPayoff:10},{name:"Liquidada",currentBalance:0,monthsToPayoff:null}],10),10);
assert.equal(payoffLabel([{name:"Con plazo",currentBalance:100,monthsToPayoff:10},{name:"Pago insuficiente",currentBalance:1000,monthsToPayoff:"pago no cubre interés"}],10),"Por confirmar");
assert.deepEqual(monthRange(2026, 2), { min: "2026-02-01", max: "2026-02-28" });
assert.deepEqual(monthRange(2024, 2).max, "2024-02-29");
assert.deepEqual(monthRange(2026, 12), { min: "2026-12-01", max: "2026-12-31" });
assert.equal(monthRange(null, 3).min, undefined);

// Toques y letra de Movimientos: pestañas, semáforo y texto legacy.
const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const simpleCss = readFileSync(new URL("../src/simple/simple.css", import.meta.url), "utf8");
assert.match(css, /\.rev-tab \{[^}]*min-height:\s*44px/, "las pestañas de Conciliación deben poder tocarse (44px)");
assert.match(css, /\.detalle-tower \.traffic-chip,[\s\S]*?min-height:\s*44px/, "los chips del semáforo de Movimientos deben poder tocarse (44px)");
assert.match(css, /\.detalle-tower \.ops-meta a \{[^}]*min-height:\s*44px/, "«Ver deudas» debe poder tocarse (44px)");
assert.match(css, /\.rev-box a:not\(\.rev-tab\) \{[^}]*min-height:\s*44px/, "los enlaces de Conciliación deben poder tocarse (44px)");
assert.match(css, /\.rev-box h2 small \{ font-size: \.8rem/, "el conteo de Conciliación debe leerse (0.8rem)");
assert.match(css, /\.trend-tag \{ font-size: \.8rem/, "las etiquetas de Tendencia deben leerse (0.8rem)");
assert.match(css, /\.detalle-tower \.tower-eyebrow \{ font-size: \.8rem/, "la migaja de Movimientos debe leerse (0.8rem)");
assert.match(css, /\.detalle-tower \.tw-count,[\s\S]*?font-size: \.8rem/, "el conteo de columnas de Tendencia debe leerse (0.8rem)");
const mobileCss = readFileSync(new URL("../src/mobile.css", import.meta.url), "utf8");
assert.match(mobileCss, /\.rev-box button\.ghost, \.rev-box button\.btn \{ min-height:\s*44px/, "los botones de Conciliación deben poder tocarse en el teléfono (44px)");
assert.match(simpleCss, /\.simple \.s-legacy \.detalle-tower \.traffic-chip \{[^}]*min-height:\s*44px/, "en el modo simple los chips del semáforo deben poder tocarse (44px)");
assert.match(simpleCss, /\.simple \.s-legacy \.detalle-tower th,[\s\S]*?font-size: 0\.8rem/, "en el modo simple los encabezados de Movimientos deben leerse (0.8rem)");
console.log("PASS movimientos");
