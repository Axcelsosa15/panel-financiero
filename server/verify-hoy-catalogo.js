/**
 * Hoy · «Agregar widget»: tarjetas del catálogo (src/simple/hoyCatalogo.js).
 *
 * Lo que fija este archivo:
 *  - Cada tarjeta lee lo que ya calcula su pestaña y lo resume con su enlace.
 *  - Con la semilla, «Avance de la deuda» dice lo mismo que el encabezado de
 *    Deudas (mismos números, mismo Jul-2029) y avisa igual si faltan datos.
 *  - Sin datos, o con datos rotos, cada tarjeta dice «Sin datos» y no rompe Hoy.
 *  - Las tarjetas solo leen: ni hoyCatalogo.js ni la tarjeta de Hoy guardan.
 *  - Las mini gráficas dibujan los mismos números de su pestaña y, sin datos
 *    suficientes, no se dibujan.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import seed from "./seed-data.json" with { type: "json" };
import { seedToModel } from "../src/clientStore.js";
import { CATALOGO_LINKS, graficaDeuda, graficaLiquidez, graficaMetas, vistaCatalogo } from "../src/simple/hoyCatalogo.js";
import { debtProgress } from "../src/deudasStats.js";
import { HOY_CATALOGO } from "../src/simple/hoyWidgets.js";
import { encabezadoDeudas } from "../src/simple/deudasEncabezado.js";
import { simpleRoute } from "../src/simple/routes.js";
import { money } from "../src/simple/simpleModel.js";

const checks = [];
function check(name, fn) {
  try {
    fn();
    checks.push(`ok  ${name}`);
  } catch (error) {
    checks.push(`FAIL ${name}: ${error.message}`);
    process.exitCode = 1;
  }
}

const TODAY = "2026-12-24";
const state = compute(seedToModel(seed), TODAY);
const ids = HOY_CATALOGO.map((widget) => widget.id);

function formaValida(vista, id) {
  assert.ok(vista, id);
  assert.equal(vista.id, id);
  assert.equal(typeof vista.title, "string");
  assert.equal(typeof vista.note, "string");
  assert.ok(vista.note.length > 0, `${id} sin nota`);
  assert.ok(["ok", "warn"].includes(vista.level), `${id} nivel`);
  assert.ok(Array.isArray(vista.lines), `${id} lines`);
  assert.ok(vista.value === null || typeof vista.value === "string", `${id} value`);
  assert.ok(/→$/.test(vista.label), `${id} enlace`);
  assert.ok(typeof vista.fuente === "string" && vista.fuente.length > 0, `${id} dice de qué pestaña sale`);
}

check("cada widget del catálogo tiene vista y enlace a una pestaña que existe", () => {
  for (const id of ids) {
    formaValida(vistaCatalogo(id, state), id);
    assert.ok(CATALOGO_LINKS[id], id);
    assert.ok(simpleRoute(CATALOGO_LINKS[id].href), `${id}: ${CATALOGO_LINKS[id].href} no es una pestaña`);
  }
  assert.equal(vistaCatalogo("nope", state), null);
});

check("Avance de la deuda dice lo mismo que el encabezado de Deudas", () => {
  const h = encabezadoDeudas(state);
  const vista = vistaCatalogo("deuda", state);
  assert.equal(vista.value, money(h.total));
  assert.match(vista.note, new RegExp(`${h.count} deudas`));
  assert.ok(vista.note.includes(money(h.minimo)));
  assert.deepEqual(vista.lines, [
    "Libre de deudas (provisional): Jul-2029",
    `Sin saldo, no entran: ${h.saldosDesconocidos.join(", ")}`,
    `Sin APR o mínimo, cuentan como 0: ${h.faltan.join(", ")}`,
  ], "golden de la semilla, con los avisos de Deudas");
  assert.equal(vista.level, "warn");
});

check("Avance de la deuda: la fecha solo va sin aviso si no falta ningún dato", () => {
  const completa = { id: 1, name: "Tarjeta", currentBalance: 1000, originalBalance: 2000, apr: 0.2, minPayment: 100 };
  const vista = (...rows) => vistaCatalogo("deuda", { today: TODAY, settings: {}, debts: { rows } });
  const segura = vista(completa);
  assert.equal(segura.level, "ok");
  assert.equal(segura.lines.length, 1);
  assert.match(segura.lines[0], /^Libre de deudas: /);
  const sinApr = vista({ ...completa, apr: null });
  assert.equal(sinApr.level, "warn");
  assert.match(sinApr.lines[0], /^Libre de deudas \(provisional\): /);
  assert.equal(sinApr.lines[1], "Sin APR o mínimo, cuentan como 0: Tarjeta");
  const sinSaldo = vista(completa, { ...completa, id: 2, name: "Multa", currentBalance: null });
  assert.equal(sinSaldo.level, "warn");
  assert.equal(sinSaldo.lines[1], "Sin saldo, no entran: Multa");
});

check("vistas de movimientos: sin guardar lo dice, con vistas las nombra", () => {
  const vacia = vistaCatalogo("vistas-movimientos", { today: TODAY, settings: {} });
  formaValida(vacia, "vistas-movimientos");
  assert.equal(vacia.value, null);
  const conVista = vistaCatalogo("vistas-movimientos", {
    today: TODAY,
    settings: { ledgerViews: [{ id: 1, name: "Suscripciones", filter: { query: "", sectionId: "all", fromMonthId: null, toMonthId: null, accountId: "all", method: "all", minAmount: null, maxAmount: null, paid: "all", avisos: "all" } }] },
  });
  formaValida(conVista, "vistas-movimientos");
  assert.equal(conVista.value, "1 vista");
  assert.ok(conVista.lines.includes("Suscripciones"));
  assert.equal(conVista.href, "/plan/movimientos#vista-1");
});

check("sin datos: cada tarjeta lo dice y no inventa un $0", () => {
  for (const id of ids) {
    const vista = vistaCatalogo(id, { today: TODAY });
    formaValida(vista, id);
    assert.equal(vista.value, null, id);
  }
});

check("datos rotos no rompen Hoy", () => {
  const roto = { today: TODAY, debts: { rows: "x" }, kpis: null, upcoming: { rows: [{ days: "a" }] }, accounts: 5 };
  for (const id of ids) formaValida(vistaCatalogo(id, roto), id);
  for (const id of ids) formaValida(vistaCatalogo(id, null), id);
});

check("Vence esta semana suma solo los próximos 7 días", () => {
  const s = { today: TODAY, upcoming: { rows: [
    { key: 1, name: "Luz", date: "2026-12-26", days: 2, remaining: 40 },
    { key: 2, name: "Renta", date: "2027-01-05", days: 12, remaining: 900 },
    { key: 3, name: "Tarjeta", date: "2026-12-20", days: -4, remaining: 25 },
  ] } };
  const vista = vistaCatalogo("vence-semana", s);
  assert.equal(vista.value, money(65));
  assert.equal(vista.level, "warn", "uno venció");
  assert.equal(vista.lines.length, 2);
  assert.ok(vista.lines.some((line) => line.startsWith("Tarjeta") && line.includes("venció")));
});

check("las tarjetas del catálogo solo leen", () => {
  const fuente = readFileSync(new URL("../src/simple/hoyCatalogo.js", import.meta.url), "utf8");
  assert.equal(/\bsave\(|\bapi\.|localStorage/.test(fuente), false, "hoyCatalogo.js no debe guardar");
  const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
  const card = hoy.slice(hoy.indexOf("function CatalogoCard"), hoy.indexOf("\n}\n", hoy.indexOf("function CatalogoCard")));
  assert.ok(card.length > 0, "falta CatalogoCard");
  assert.equal(/\bsave\b|\bapi\./.test(card), false, "la tarjeta del catálogo no recibe save ni llama a la api");
});

check("gráfica de liquidez: 14 días, con el punto más bajo", () => {
  const model = seedToModel(seed);
  model.accounts.push({ id: 101, name: "Banco QA", kind: "banco", openingBalance: 900, sortOrder: 1 });
  const conCuenta = compute(model, TODAY);
  const g = graficaLiquidez(conCuenta);
  assert.equal(g.type, "linea");
  assert.equal(g.puntos.length, 14);
  assert.equal(g.puntos[0].date, TODAY);
  assert.ok(g.minimo <= Math.min(...g.puntos.map((p) => p.value)));
  assert.ok(g.puntos.some((p) => p.date === g.fechaMinimo));
  assert.equal(vistaCatalogo("liquidez", conCuenta).grafica.type, "linea");
  assert.equal(graficaLiquidez({ today: TODAY }), null, "sin cuentas no dibuja");
  assert.equal(graficaLiquidez(null), null);
});

check("gráfica de deuda: lo pagado de lo original, igual que Deudas", () => {
  const g = graficaDeuda(state);
  const p = debtProgress(state.debts.rows);
  assert.deepEqual(g, { type: "progreso", share: p.share, pagado: p.paid, original: p.original });
  assert.ok(g.share >= 0 && g.share <= 1);
  assert.equal(graficaDeuda({ debts: { rows: [] } }), null);
  assert.equal(graficaDeuda({ debts: { rows: "x" } }), null);
});

check("gráfica de metas: hasta 3, entre 0 y 100%", () => {
  const g = graficaMetas({ rows: [
    { name: "Moto", progress: 0.25 }, { name: "Viaje", progress: 1.4, done: true },
    { name: "Sin dato", progress: null }, { name: "Casa", progress: -0.2, late: true }, { name: "Cuarta", progress: 0.5 },
  ] });
  assert.deepEqual(g.items.map((i) => i.label), ["Moto", "Viaje", "Casa"]);
  assert.deepEqual(g.items.map((i) => i.share), [0.25, 1, 0]);
  assert.equal(g.items[2].late, true);
  assert.equal(graficaMetas({ rows: [] }), null);
  assert.equal(graficaMetas(null), null);
});

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-hoy-catalogo: FALLÓ");
