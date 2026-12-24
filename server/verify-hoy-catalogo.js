/**
 * Hoy · «Agregar widget»: tarjetas del catálogo (src/simple/hoyCatalogo.js).
 *
 * Lo que fija este archivo:
 *  - Cada tarjeta lee lo que ya calcula su pestaña y lo resume con su enlace.
 *  - Con la semilla, «Avance de la deuda» dice lo mismo que el encabezado de
 *    Deudas (mismos números, mismo Jul-2029).
 *  - Sin datos, o con datos rotos, cada tarjeta dice «Sin datos» y no rompe Hoy.
 *  - Las tarjetas solo leen: ni hoyCatalogo.js ni la tarjeta de Hoy guardan.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compute } from "./finance.js";
import seed from "./seed-data.json" with { type: "json" };
import { seedToModel } from "../src/clientStore.js";
import { CATALOGO_LINKS, vistaCatalogo } from "../src/simple/hoyCatalogo.js";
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
  assert.deepEqual(vista.lines, ["Libre de deudas: Jul-2029"], "golden de la semilla");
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

console.log(checks.join("\n"));
if (process.exitCode) console.error("verify-hoy-catalogo: FALLÓ");
