/**
 * Memoria de navegación del diseño nuevo (src/simple/navMemory.js):
 *  - El rastro reconoce un «volver» y guarda el scroll de cada pantalla.
 *  - Cada flujo recuerda su última pestaña salvo Presupuesto, cuyo menú abre Mes.
 *  - El chip «← Volver a…» nombra la pantalla con flujo, pestaña y semana/día.
 */
import assert from "node:assert/strict";
import { createTabMemory, createTrail, routeLabel } from "../src/simple/navMemory.js";
import { FLOWS } from "../src/simple/routes.js";

const trail = createTrail();
assert.equal(trail.note("/hoy"), false);
assert.equal(trail.previous(), null);
assert.equal(trail.note("/plan/mes/12"), false);
trail.saveScroll("/plan/mes/12", 640);
assert.equal(trail.note("/plan/pasivos"), false);
assert.equal(trail.previous(), "/plan/mes/12");
assert.equal(trail.note("/plan/mes/12/"), true, "volver a la anterior cuenta como «volver»");
assert.equal(trail.cameBack(), true);
assert.equal(trail.scrollOf("/plan/mes/12"), 640);
assert.equal(trail.restorationScroll(), 640, "conserva fallback del rastro");
trail.setHistoryTarget(0);assert.equal(trail.restorationScroll(),0,"cero exacto gana al scroll de otra entrada");
trail.setHistoryTarget(1200);assert.equal(trail.restorationScroll(),1200,"posición profunda exacta");
trail.setHistoryTarget(null);assert.equal(trail.restorationScroll(),640,"sin entrada conocida conserva el rastro");
assert.equal(trail.previous(), "/hoy");
assert.equal(trail.note("/plan/mes/12"), true, "la misma ruta otra vez no cambia nada");
assert.equal(trail.note("/metas"), false);
assert.equal(trail.cameBack(), false);
assert.equal(trail.scrollOf("/metas"), null);
assert.equal(trail.restorationScroll(),null,"una ruta nueva no hereda posición");
trail.setHistoryTarget(2600);assert.equal(trail.restorationScroll(),2600,"Forward puede restaurar aunque cameBack sea falso");
for (let i = 0; i < 100; i += 1) trail.note(i % 2 ? "/hoy/anotar" : `/plan/mes/${i}`);
assert.ok(trail.size() <= 60, "el rastro no crece sin límite");
console.log("ok  rastro: volver atrás y scroll");

const data = {};
const store = { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); } };
const tabs = createTabMemory(store);
const plan = FLOWS.find((flow) => flow.id === "plan");
const hoy = FLOWS.find((flow) => flow.id === "hoy");
assert.equal(tabs.pathFor(plan, "hoy"), "/plan/mes", "sin memoria: Presupuesto abre Mes");
tabs.remember("/plan/mes/12/semana/2");
assert.equal(tabs.pathFor(plan, "hoy"), "/plan/mes", "el menú no reabre una semana recordada");
assert.equal(tabs.pathFor(plan, "plan"), "/plan/mes", "en el mismo flujo abre Mes");
tabs.remember("/hoy/cierre");
assert.equal(tabs.pathFor(hoy, "plan"), "/hoy/cierre");
assert.equal(tabs.pathFor(plan, "hoy"), "/plan/mes", "el destino no depende del orden ni de otros flujos");
tabs.remember("/deudas");
assert.equal(tabs.pathFor(hoy, null), "/hoy/cierre", "rutas del panel completo no cambian la memoria de Hoy");
assert.equal(tabs.pathFor(plan, null), "/plan/mes", "desde otro marco abre Mes");
data["panel.simple.lastTab"] = JSON.stringify({ hoy: "/metas/apartar", plan: "/plan/cheque" });
assert.equal(tabs.pathFor(hoy, null), "/hoy", "una ruta guardada de otro flujo se ignora");
assert.equal(tabs.pathFor(plan, null), "/plan/mes", "una pestaña explícita recordada no cambia el destino del menú");
data["panel.simple.lastTab"] = "{roto";
assert.equal(tabs.pathFor(hoy, null), "/hoy", "memoria ilegible: primera pestaña");
assert.equal(tabs.pathFor(plan, null), "/plan/mes", "memoria ilegible: Presupuesto abre Mes");
console.log("ok  última pestaña de cada flujo");

assert.equal(routeLabel("/hoy"), "Hoy · Mi día");
assert.equal(routeLabel("/plan/pasivos"), "Deudas · Pasivos");
assert.equal(routeLabel("/plan/mes/12/semana/2"), "Presupuesto · Mes · Semana 2");
assert.equal(routeLabel("/plan/mes/12/dia/2026-12-05"), "Presupuesto · Mes · Día 5/12");
assert.equal(routeLabel("/plan/presupuesto/completo"), "Límites por semana");
assert.equal(routeLabel("/mas"), "Más");
assert.equal(routeLabel("/deudas"), null, "el panel completo no tiene chip");
// El Simulador vive en dos flujos: el nombre dice desde cuál llegaste.
assert.equal(routeLabel("/plan/simulador"), "Deudas · Simulador");
assert.equal(routeLabel("/herramientas/simulador"), "Deudas · Simulador");
assert.equal(routeLabel("/metas/resumen"), "Metas · Resumen de metas");
for (const flow of FLOWS) {
  for (const tab of flow.tabs) assert.ok(routeLabel(tab.path), `etiqueta para ${tab.path}`);
}
console.log("ok  nombres para «Volver a…»");
console.log("PASS nav-memory");
