/**
 * Fase 2: encabezado de Deudas y frase «Este cheque va así».
 *
 * Lo que fija este archivo:
 *  - Deudas: total y mínimo cuentan solo deudas con saldo; una saldada no.
 *  - La fecha libre usa la estrategia elegida (Avalancha si no hay otra) y
 *    el mismo pago extra; con el estado real de finance.js cuadra con la
 *    fecha del Simulador.
 *  - Las tres estrategias salen siempre en el mismo orden, una marcada.
 *  - Sin APR o sin mínimo cuenta 0, como el Simulador, y se nombra lo que falta.
 *  - Basura no lanza ni da NaN. Leer no cambia el estado.
 *  - Cheque: la frase sale del mismo plan (sin cálculo nuevo), dice si falta
 *    o si queda, y con error no hay frase.
 *  - El marco pone el encabezado arriba de Pasivos sin quitar la página vieja.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import { seedToModel } from "../src/clientStore.js";
import { ESTRATEGIAS, encabezadoDeudas, estrategiaElegida } from "../src/simple/deudasEncabezado.js";
import { resumenCheque } from "../src/simple/chequeResumen.js";

const ok = (label) => console.log(`ok  ${label}`);

const debts = [
  { id: 1, name: "Tarjeta", currentBalance: 1200, apr: 0.29, minPayment: 40 },
  { id: 2, name: "Carro", currentBalance: 9000, apr: 0.07, minPayment: 300 },
  { id: 3, name: "Saldada", currentBalance: 0, apr: 0.2, minPayment: 25 },
];
const state = { today: "2026-12-18", settings: { strategy: "Bola de nieve", extraPayment: 100 }, debts: { rows: debts } };

{
  const before = JSON.stringify(state);
  const h = encabezadoDeudas(state);
  assert.equal(JSON.stringify(state), before, "leer no cambia el estado");
  assert.equal(h.vacio, false);
  assert.equal(h.total, 10200);
  assert.equal(h.minimo, 340, "la saldada no pide mínimo");
  assert.equal(h.count, 2);
  assert.equal(h.estrategia, "Bola de nieve");
  assert.equal(h.extra, 100);
  assert.deepEqual(h.opciones.map((o) => o.strategy), ESTRATEGIAS);
  assert.deepEqual(h.opciones.filter((o) => o.elegida).map((o) => o.strategy), ["Bola de nieve"]);
  assert.ok(typeof h.libre === "string" && h.libre.length > 0, "hay fecha libre");
  assert.ok(h.meses > 0 && Number.isInteger(h.meses));
  assert.equal(h.libre, h.opciones.find((o) => o.elegida).libre);
  for (const o of h.opciones) assert.ok(o.interes == null || Number.isFinite(o.interes));
  ok("total, mínimo y fecha con la estrategia elegida; la saldada no cuenta");
}

{
  assert.equal(estrategiaElegida({ strategy: "Bola de nieve" }), "Bola de nieve");
  assert.equal(estrategiaElegida({ strategy: "Híbrida" }), "Híbrida");
  assert.equal(estrategiaElegida({ strategy: "Desconocida" }), "Avalancha");
  assert.equal(estrategiaElegida(null), "Avalancha");
  const h = encabezadoDeudas({ ...state, settings: {} });
  assert.equal(h.estrategia, "Avalancha");
  assert.equal(h.extra, 0);
  ok("sin estrategia guardada es Avalancha, igual que finance.js");
}

{
  const more = encabezadoDeudas({ ...state, settings: { strategy: "Avalancha", extraPayment: 500 } });
  const less = encabezadoDeudas({ ...state, settings: { strategy: "Avalancha", extraPayment: 0 } });
  assert.ok(more.meses < less.meses, "más extra, menos meses");
  ok("el pago extra adelanta la fecha");
}

{
  const h = encabezadoDeudas({ ...state, debts: { rows: [{ id: 1, name: "Sin APR", currentBalance: 500, minPayment: 20 }, debts[1]] } });
  assert.deepEqual(h.faltan, ["Sin APR"]);
  assert.equal(h.total, 9500);
  assert.equal(h.opciones.length, 3, "se calcula igual que el Simulador");
  assert.ok(typeof h.libre === "string");
  assert.equal(h.provisional,true);
  const pending=encabezadoDeudas({...state,debts:{rows:[{id:1,name:"Saldo ausente QA",currentBalance:null}]}});
  assert.equal(pending.vacio,true);assert.deepEqual(pending.saldosDesconocidos,["Saldo ausente QA"]);assert.equal(pending.provisional,true);
  ok("sin APR o mínimo se calcula como el Simulador y se nombra lo que falta");
}

{
  for (const junk of [null, undefined, {}, { debts: null }, { debts: { rows: "x" } }, { debts: { rows: [null, 5, { name: "x", currentBalance: "abc" }] } }]) {
    const h = encabezadoDeudas(junk);
    assert.equal(h.vacio, true);
    assert.equal(h.total, 0);
    assert.equal(h.minimo, 0);
  }
  const bad = encabezadoDeudas({ ...state, today: "no-es-fecha" });
  assert.equal(bad.libre, null);
  assert.ok(Number.isFinite(bad.total));
  ok("basura no lanza ni da NaN");
}

{
  // Estado real: la fecha de la estrategia elegida es la misma del Simulador.
  const seed = JSON.parse(readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
  const model = seedToModel(structuredClone(seed));
  // Datos tal cual (con una deuda sin APR) y con pago extra.
  model.settings.extraPayment = 150;
  let checked = 0;
  for (const strategy of ["Avalancha", "Bola de nieve", "Híbrida"]) {
    model.settings.strategy = strategy;
    // El cliente pega settings al estado calculado (clientStore y server/index.js).
    const real = { ...compute(model, "2026-12-18"), settings: model.settings };
    const h = encabezadoDeudas(real);
    assert.equal(h.vacio, false);
    assert.equal(h.estrategia, real.simulator.strategy);
    assert.equal(h.libre ?? "—", real.simulator.freeLabel, `${strategy}: misma fecha que el Simulador`);
    checked += 1;
  }
  assert.equal(checked, 3);
  ok("con el estado real, la fecha cuadra con el Simulador en las tres estrategias");
}

{
  const fmt = (v) => `$${v}`;
  const day = (v) => `d${v}`;
  const input = { cash: 1000, payday: "2026-12-24", essentials: 150, extra: 50, floor: 100 };
  const plan = { due: 300, available: 400, shortfall: 0, nextDeposit: 900 };
  const text = resumenCheque(plan, input, fmt, day);
  assert.match(text, /Tienes \$1000 hoy\./);
  assert.match(text, /Hasta el d2026-12-24 salen \$300 en pagos y vencimientos y \$200 en gastos por registrar y extra, y guardas \$100\./);
  assert.match(text, /Tu margen hasta el cobro es \$400, sin descontar pagos posteriores\./);
  assert.match(text, /El cobro previsto es de \$900\./);
  const incomplete = resumenCheque({...plan,warnings:["sin cuenta"]},input,fmt,day);
  assert.match(incomplete,/margen provisional/i);assert.doesNotMatch(incomplete,/para gastar|^Tienes/);assert.match(incomplete,/saldo registrado/i);
  const manual = resumenCheque(plan,input,fmt,day,{manualCash:true,provisional:true});
  assert.match(manual,/^Simulas un saldo de/);
  assert.doesNotMatch(manual,/^Tienes/);
  assert.match(manual,/margen de la simulación/);
  assert.match(manual,/No es dinero confirmado/);
  const unassigned = resumenCheque(plan,input,fmt,day,{provisional:true});
  assert.match(unassigned,/Revisa las alertas/);assert.doesNotMatch(unassigned,/para gastar/);
  const short = resumenCheque({ ...plan, available: 0, shortfall: 75 }, input, fmt, day);
  assert.match(short, /Te faltan \$75 para cubrirlo\./);
  assert.doesNotMatch(short, /margen/i);
  assert.equal(resumenCheque({ error: "Falta el cobro" }, input, fmt, day), null);
  assert.equal(resumenCheque(null, input), null);
  const junk = resumenCheque({ due: "x" }, {}, fmt, day);
  assert.doesNotMatch(junk, /NaN|undefined|\$0|Tienes/);assert.match(junk,/por confirmar/i);
  const uncertainShort=resumenCheque({...plan,available:0,shortfall:75,warnings:["saldo no confirmado"]},input,fmt,day);
  assert.match(uncertainShort,/faltante provisional/i);assert.doesNotMatch(uncertainShort,/Te faltan/);
  const centsInput={...input,essentials:"150.01",extra:"50.02"};
  assert.match(resumenCheque(plan,centsInput,fmt,day),/\$200\.03 en gastos/);
  for(const malformed of [null,"", "1e3",1.005])assert.match(resumenCheque({...plan,due:malformed},input,fmt,day),/por confirmar/i);
  ok("Cheque: la frase sale del mismo plan y dice si falta o queda");
}

{
  const app = readFileSync(new URL("../src/simple/SimpleApp.jsx", import.meta.url), "utf8");
  assert.match(app, /current\?\.tab\?\.id === "pasivos" && current\.legacy === "\/deudas"/);
  const branch = app.slice(app.indexOf('current?.tab?.id === "pasivos"'), app.indexOf("} else if (current?.legacy)"));
  // Desde el 25 dic Pasivos es nativo: el héroe va dentro de <Pasivos>, con save
  // (cambio C, 19 dic: tu estrategia y tu pago extra se cambian ahí).
  assert.match(branch, /<Pasivos state=\{state\} save=\{save\} \/>/);
  const pasivos = readFileSync(new URL("../src/simple/Pasivos.jsx", import.meta.url), "utf8");
  assert.match(pasivos, /<DeudasEncabezado state=\{state\} save=\{save\} explainHybrid=\{!primero\} \/>/, "el encabezado conserva estado y guardado; la explicación no se duplica si hay una primera deuda");
  // La página vieja de Pasivos no se pierde: sigue entera en la vista clásica.
  assert.match(pasivos, /href="#\/deudas" data-salir-del-marco=""/, "la página de Pasivos sigue en la vista clásica");
  // Cada dato que la página vieja dejaba editar se sigue editando aquí.
  for (const field of ["name", "currentBalance", "apr", "minPayment", "dueDay", "overdueMonths", "overdueOverride", "debtType", "originalBalance", "status", "inCollection", "collector", "settlementOffer", "settlementDeadline", "decision", "notes"]) {
    assert.match(pasivos, new RegExp(`patch\\(\\{ ${field}: `), `Pasivos edita ${field}`);
  }
  assert.match(pasivos, /payoffBasis === "mínimo" \? "Plazo pagando el mínimo"/, "Pasivos dice si el plazo usa el mínimo");
  for (const piece of ["<PagarButton", "<PlanButton", "api.createDebt", "api.deleteDebt", "api.createPayment", "api.patchPayment", "api.deletePayment", "doubleCountConfirmMessage", "isDuplicateDebt", "orderDebts("]) {
    assert.ok(pasivos.includes(piece), `Pasivos conserva ${piece}`);
  }
  const cheque = readFileSync(new URL("../src/simple/Cheque.jsx", import.meta.url), "utf8");
  assert.match(cheque, /<h2>Este cheque va así<\/h2>/);
  assert.match(cheque, /planPaycheck\(state, input\)/, "mismo cálculo");
  for (const piece of ["<DebtComparison", "<Weekly", "<Purchase", "<Audit", "<Emergency", "Actualizar saldo y fecha", "Borrar lo guardado"]) {
    assert.ok(cheque.includes(piece), `Cheque conserva ${piece}`);
  }
  const mes = readFileSync(new URL("../src/simple/MesPlan.jsx", import.meta.url), "utf8");
  const planAt = mes.indexOf("Plan por categoría");
  assert.ok(planAt > 0 && planAt < mes.indexOf("s-mes-ledger"), "Mes: plan por categoría antes de los movimientos");
  ok("el marco pone el encabezado sobre Pasivos y Cheque conserva todo");
}
