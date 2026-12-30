/**
 * Conexiones del modo simple (src/simple/links.js).
 *  - Toda ruta vieja con pestaña nueva se traduce a esa pestaña.
 *  - Las herramientas (Simulador, Etapas, Panorama…) también tienen pestaña: ya no
 *    hay conexiones que expulsen al panel completo.
 *  - Cada pestaña tiene conexiones, ninguna apunta a sí misma ni a una ruta vieja con pestaña,
 *    y todas abren una ruta que el modo simple entiende.
 */
import assert from "node:assert/strict";
import { classicHref, fullPanelLogoHref, newDesignHref, simpleConexiones, toSimpleHref, toSimplePath } from "../src/simple/links.js";
import { FLOWS, FULL_VIEWS, simpleRoute } from "../src/simple/routes.js";

assert.equal(toSimpleHref("#/deudas"), "#/plan/pasivos");
assert.equal(toSimpleHref("#/mes/12/semana/2"), "#/plan/mes/12/semana/2");
assert.equal(toSimpleHref("#/presupuesto"), "#/plan/presupuesto/completo");
assert.equal(toSimpleHref("#/presupuesto/3"), "#/plan/presupuesto/completo/3");
assert.equal(toSimpleHref("#/proximos"), "#/metas/proximos");
assert.equal(toSimpleHref("#/equity#ahorros"), "#/patrimonio/capital#ahorros");
assert.equal(toSimpleHref("#/cuentas#transferencia"), "#/patrimonio#transferencia");
assert.equal(toSimpleHref("#/simulador"), "#/plan/simulador");
assert.equal(toSimpleHref("#/panorama"), "#/patrimonio/panorama");
assert.equal(toSimpleHref("#/etapas"), "#/metas/etapas");
assert.equal(toSimpleHref("#/ayuda"), "#/herramientas/guia");
assert.equal(toSimpleHref("#/mesada"), "#/mesada", "no confunde /mes con /mesada");
assert.equal(toSimpleHref("https://ejemplo.com"), "https://ejemplo.com");
assert.equal(toSimplePath("/deudas/"), "/plan/pasivos");
assert.equal(toSimpleHref("#/mapa-bancario"), "#/patrimonio/mapa-bancario");
assert.equal(classicHref(simpleRoute("/patrimonio/mapa-bancario")), "#/mapa-bancario");
console.log("ok  rutas viejas → pestañas nuevas");

// El pie «Panel completo →» abre la misma página en el panel clásico.
assert.equal(classicHref(simpleRoute("/plan/mes/12/semana/2")), "#/mes/12/semana/2");
assert.equal(classicHref(simpleRoute("/plan/pasivos")), "#/deudas");
assert.equal(classicHref(simpleRoute("/plan/cheque")), "#/cheque");
assert.equal(classicHref(simpleRoute("/plan/presupuesto/completo/3")), "#/presupuesto/3");
assert.equal(classicHref(simpleRoute("/metas/apartar")), "#/proximos");
assert.equal(classicHref(simpleRoute("/hoy/anotar")), "#/detalle");
assert.equal(classicHref(simpleRoute("/herramientas/simulador")), "#/simulador");
assert.equal(classicHref(simpleRoute("/mas")), "#/panorama");
// El logo no usa un destino aproximado si hay una vista equivalente real.
assert.equal(fullPanelLogoHref(simpleRoute("/plan/mes/12/semana/2"), true), "#/mes/12/semana/2");
assert.equal(fullPanelLogoHref(simpleRoute("/hoy/retos"), true), "#/inmersiva/hoy/retos");
assert.equal(newDesignHref("/inmersiva/hoy/retos"), "#/hoy/retos");
assert.equal(newDesignHref("/mes/12/semana/2"), "#/plan/mes/12/semana/2");
assert.equal(newDesignHref("/inmersiva/mas"), "#/mas");
assert.equal(fullPanelLogoHref(simpleRoute("/mas"), true), "#/inmersiva/mas");
assert.equal(fullPanelLogoHref(simpleRoute("/patrimonio/flujo"), true), "#/mes", "Flujo no tiene equivalente inmersivo funcional");
assert.equal(fullPanelLogoHref(simpleRoute("/herramientas/reglas"), true), "#/categorias", "Reglas usa destino clásico de respaldo");
assert.equal(fullPanelLogoHref(simpleRoute("/hoy/retos"), false), classicHref(simpleRoute("/hoy/retos")));
assert.equal(newDesignHref("/inmersiva/compra"), "#/hoy");

for (const flow of FLOWS) {
  for (const tab of flow.tabs) {
    const href = classicHref(simpleRoute(tab.path));
    assert.equal(simpleRoute(href.slice(1)), null, `${tab.path}: el pie abre una ruta del panel clásico (${href})`);
  }
}
console.log("ok  pie: misma página en el panel completo");

const state = { activeMonth: { id: 12, label: "Diciembre" } };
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
    assert.ok(simpleRoute(target), `${path} → ${link.href} abre una pestaña del modo simple`);
  }
}
assert.deepEqual(simpleConexiones(simpleRoute("/mas"), state, "/mas"), [], "Más no lleva conexiones");
console.log("ok  cada pestaña tiene conexiones válidas");
console.log("Simple links checks passed.");
