/**
 * Conexiones del modo simple (src/simple/links.js).
 *  - Toda ruta vieja con pestaña nueva se traduce a esa pestaña.
 *  - Las herramientas (Simulador, Etapas, Panorama…) siguen yendo al panel completo.
 *  - Cada pestaña tiene conexiones, ninguna apunta a sí misma ni a una ruta vieja con pestaña,
 *    y todas abren una ruta que el modo simple entiende (o una herramienta).
 */
import assert from "node:assert/strict";
import { simpleConexiones, toSimpleHref, toSimplePath } from "../src/simple/links.js";
import { FLOWS, FULL_VIEWS, TOOLS, simpleRoute } from "../src/simple/routes.js";

assert.equal(toSimpleHref("#/deudas"), "#/plan/pasivos");
assert.equal(toSimpleHref("#/mes/12/semana/2"), "#/plan/mes/12/semana/2");
assert.equal(toSimpleHref("#/presupuesto"), "#/plan/presupuesto/completo");
assert.equal(toSimpleHref("#/presupuesto/3"), "#/plan/presupuesto/completo/3");
assert.equal(toSimpleHref("#/proximos"), "#/metas/proximos");
assert.equal(toSimpleHref("#/equity#ahorros"), "#/patrimonio/capital#ahorros");
assert.equal(toSimpleHref("#/cuentas#transferencia"), "#/patrimonio#transferencia");
assert.equal(toSimpleHref("#/simulador"), "#/simulador");
assert.equal(toSimpleHref("#/mesada"), "#/mesada", "no confunde /mes con /mesada");
assert.equal(toSimpleHref("https://ejemplo.com"), "https://ejemplo.com");
assert.equal(toSimplePath("/deudas/"), "/plan/pasivos");
console.log("ok  rutas viejas → pestañas nuevas");

const state = { activeMonth: { id: 12, label: "Diciembre" } };
const toolPaths = new Set(TOOLS.map((tool) => tool.href));
const pages = [
  ...FLOWS.flatMap((flow) => flow.tabs.map((tab) => tab.path)),
  ...FULL_VIEWS.map((view) => view.path),
];
for (const path of pages) {
  const current = simpleRoute(path);
  const links = simpleConexiones(current, state, path);
  assert.ok(links.length >= 2, `${path} tiene conexiones`);
  for (const link of links) {
    const target = link.href.slice(1).split("#")[0];
    assert.notEqual(target, path, `${path} no se enlaza a sí misma`);
    assert.equal(toSimpleHref(link.href), link.href, `${path} → ${link.href} ya es ruta nueva`);
    assert.ok(simpleRoute(target) || toolPaths.has(target), `${path} → ${link.href} abre algo conocido`);
  }
}
assert.deepEqual(simpleConexiones(simpleRoute("/mas"), state, "/mas"), [], "Más no lleva conexiones");
console.log("ok  cada pestaña tiene conexiones válidas");
console.log("Simple links checks passed.");
