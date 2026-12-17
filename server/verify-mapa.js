/**
 * Mapa de la fase 1: un solo menú (Hoy · Plan · Metas · Patrimonio · Más).
 *
 * Lo que fija este archivo:
 *  - Cada ruta del modo simple resuelve a su flujo y pestaña.
 *  - Cada pestaña que envuelve una página vieja apunta a una ruta que el panel completo conoce.
 *  - Ninguna página del panel completo se queda sin lugar en el menú nuevo (no se borra nada).
 *  - Los nombres viejos (/organizar, /futuro) llevan a los nuevos.
 *  - Las rutas viejas (/mes, /deudas…) siguen siendo del panel completo.
 */
import assert from "node:assert/strict";
import { FLOWS, FULL_VIEWS, TOOLS, allSimplePaths, isSimpleRoute, renamedPath, simpleRoute } from "../src/simple/routes.js";

// Rutas que entiende pageFor() en src/App.jsx (copia a mano: App.jsx es JSX y Node no lo importa).
const FULL_PANEL = ["/panorama", "/etapas", "/balance", "/detalle", "/mes", "/cuentas", "/equity", "/prop-firms", "/deudas", "/cheque", "/presupuesto", "/categorias", "/proximos", "/simulador", "/anual", "/ajustes", "/ayuda"];

for (const path of allSimplePaths()) {
  const hit = simpleRoute(path);
  assert.ok(hit, `${path} resuelve en el modo simple`);
  if (path === "/mas") assert.equal(hit.page, "mas");
  else assert.ok(hit.flow && hit.tab, `${path} tiene flujo y pestaña`);
}

// Sin rutas repetidas.
const paths = allSimplePaths();
assert.equal(new Set(paths).size, paths.length, "rutas únicas");

// Cada página vieja tiene lugar: envuelta en una pestaña, en una vista completa o en Herramientas.
const placed = new Set([
  ...FLOWS.flatMap((flow) => flow.tabs.map((tab) => tab.legacy).filter(Boolean)),
  ...FULL_VIEWS.map((view) => view.legacy),
  ...TOOLS.map((tool) => tool.href),
]);
for (const route of FULL_PANEL) assert.ok(placed.has(route), `${route} tiene lugar en el menú nuevo`);
for (const route of placed) assert.ok(FULL_PANEL.includes(route), `${route} existe en el panel completo`);

// Pestañas envueltas y sus subrutas.
assert.equal(simpleRoute("/plan/mes").legacy, "/mes");
assert.equal(simpleRoute("/plan/mes/12").legacy, "/mes/12");
assert.equal(simpleRoute("/plan/mes/12").tab.id, "mes");
assert.equal(simpleRoute("/plan/pasivos").legacy, "/deudas");
assert.equal(simpleRoute("/plan/presupuesto").legacy, undefined, "Presupuesto simple no envuelve nada");
assert.equal(simpleRoute("/plan/presupuesto/completo").legacy, "/presupuesto");
assert.equal(simpleRoute("/plan/presupuesto/completo").tab.id, "presupuesto");
assert.equal(simpleRoute("/metas/proximos").legacy, "/proximos");
assert.equal(simpleRoute("/metas/proximos").tab.id, "proximos");
assert.equal(simpleRoute("/patrimonio/capital").legacy, "/equity");
assert.equal(simpleRoute("/").page, "hoy/resumen");
assert.equal(simpleRoute("/plan/").tab.id, "varios", "barra final ignorada");

// Nombres viejos → nuevos.
assert.equal(renamedPath("/organizar"), "/plan");
assert.equal(renamedPath("/organizar/pendientes"), "/plan/pendientes");
assert.equal(renamedPath("/futuro/apartar"), "/metas/apartar");
assert.equal(renamedPath("/organizarx"), null);
assert.equal(renamedPath("/plan"), null);
assert.equal(simpleRoute("/futuro/ideas").tab.id, "ideas");

// Las rutas viejas siguen en el panel completo, con su menú y herramientas.
for (const route of FULL_PANEL) assert.equal(isSimpleRoute(route), false, `${route} sigue en el panel completo`);
assert.equal(isSimpleRoute("/mes/3/semana/2"), false);

console.log("Mapa checks passed.");
