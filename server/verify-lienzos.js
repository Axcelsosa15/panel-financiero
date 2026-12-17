/**
 * Paso 1 de la Opción A (ADR-001): el registro de lienzos deriva EXACTAMENTE
 * las tablas que hoy se mantienen a mano.
 *
 * Esta prueba es lo único que hace honesto a `src/lienzos.js`. Mientras pase,
 * el registro es una vista fiel de `navGroups.js` y `simple/routes.js`, y el
 * paso 2 (invertir la dirección: que las tablas se deriven del registro) puede
 * hacerse sin cambiar comportamiento. El día que alguien edite una tabla y no
 * el registro, esta prueba falla y dice exactamente qué se desvió.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { NAV_GROUPS, FLAT_LINKS } from "../src/navGroups.js";
import { FLOWS, FULL_VIEWS, TOOL_HINTS, IN_MAS, allSimplePaths, isSimpleRoute } from "../src/simple/routes.js";
import { toSimplePath } from "../src/simple/links.js";
import {
  LIENZOS, SALAS, FLUJOS, VISTAS_COMPLETAS, EN_MAS,
  lienzo, porRutaClasica, porRutaSimple,
  derivarNavGroups, derivarFlows, derivarFullViews, derivarToolHints,
} from "../src/lienzos.js";

function ok(msg) {
  console.log("ok ", msg);
}

// --- 1. Equivalencia con las tablas vivas -----------------------------------

assert.deepStrictEqual(derivarNavGroups(), NAV_GROUPS, "el menú clásico derivado no es igual a NAV_GROUPS");
ok(`NAV_GROUPS derivado: ${NAV_GROUPS.length} salas, ${FLAT_LINKS.length} enlaces, idéntico`);

assert.deepStrictEqual(derivarFlows(), FLOWS, "los flujos derivados no son iguales a FLOWS");
const nTabs = FLOWS.reduce((n, f) => n + f.tabs.length, 0);
ok(`FLOWS derivado: ${FLOWS.length} flujos, ${nTabs} pestañas, idéntico`);

assert.deepStrictEqual(derivarFullViews(), FULL_VIEWS, "las vistas completas derivadas no son iguales a FULL_VIEWS");
ok(`FULL_VIEWS derivado: ${FULL_VIEWS.length} vistas, idéntico`);

assert.deepStrictEqual(derivarToolHints(), TOOL_HINTS, "las pistas de herramientas derivadas no son iguales a TOOL_HINTS");
ok(`TOOL_HINTS derivado: ${Object.keys(TOOL_HINTS).length} pistas, idéntico`);

assert.deepStrictEqual(EN_MAS, IN_MAS, "EN_MAS no coincide con IN_MAS");
ok("EN_MAS idéntico a IN_MAS");

// --- 2. El registro cubre todo lo que existe --------------------------------

const rutasSimple = allSimplePaths().filter((p) => p !== "/mas");
const enRegistro = LIENZOS.map((l) => l.simple).sort();
assert.deepStrictEqual(enRegistro, [...rutasSimple].sort(), "hay rutas del marco fuera del registro, o al revés");
ok(`cubre las ${rutasSimple.length} rutas del marco (/mas no es un lienzo: no tiene pantalla propia)`);

for (const [href] of FLAT_LINKS) {
  const due = porRutaClasica(href) || porRutaSimple(href);
  assert.ok(due, `el enlace «${href}» del menú clásico no tiene lienzo en el registro`);
}
ok(`los ${FLAT_LINKS.length} enlaces del menú clásico tienen lienzo`);

// --- 3. Invariantes del registro --------------------------------------------

const ids = LIENZOS.map((l) => l.id);
assert.equal(new Set(ids).size, ids.length, "hay ids de lienzo repetidos");
const rutas = LIENZOS.map((l) => l.simple);
assert.equal(new Set(rutas).size, rutas.length, "hay dos lienzos con la misma ruta del marco");
const envueltas = LIENZOS.filter((l) => l.wraps).map((l) => l.wraps);
assert.equal(new Set(envueltas).size, envueltas.length, "dos lienzos envuelven la misma ruta vieja");
ok(`${ids.length} lienzos: ids, rutas del marco y rutas envueltas, todas únicas`);

for (const l of LIENZOS) {
  assert.ok(l.wraps || l.akin, `«${l.id}» no dice ni qué envuelve ni a qué se parece`);
  assert.ok(!(l.wraps && l.akin), `«${l.id}» dice a la vez que envuelve y que se parece`);
  assert.ok(FLUJOS.some((f) => f.id === l.flow), `«${l.id}» apunta al flujo «${l.flow}», que no existe`);
}
ok("cada lienzo envuelve una página vieja O es nativo, nunca las dos");

for (const flujo of FLUJOS) {
  for (const id of flujo.tabs) {
    assert.ok(lienzo(id), `el flujo «${flujo.id}» lista la pestaña «${id}», que no está en el registro`);
    assert.equal(lienzo(id).flow, flujo.id, `«${id}» está en el flujo «${flujo.id}» pero se declara de «${lienzo(id).flow}»`);
  }
}
for (const sala of SALAS) {
  for (const id of sala.links) {
    const l = lienzo(id);
    assert.ok(l, `la sala «${sala.id}» lista «${id}», que no está en el registro`);
    assert.equal(l.nav?.room, sala.id, `«${id}» está en la sala «${sala.id}» pero su nav dice «${l.nav?.room}»`);
  }
}
ok("flujos y salas solo listan lienzos que existen, y cada uno se declara donde está");

for (const id of VISTAS_COMPLETAS) {
  const l = lienzo(id);
  assert.ok(l?.within, `la vista completa «${id}» no dice dentro de qué pestaña vive`);
  assert.ok(lienzo(l.within), `la vista «${id}» vive dentro de «${l.within}», que no existe`);
  assert.ok(l.wraps, `la vista completa «${id}» tiene que envolver una página vieja`);
}
ok(`las ${VISTAS_COMPLETAS.length} vistas completas viven dentro de una pestaña real`);

// --- 4. El registro coincide con cómo se traduce hoy -------------------------

for (const l of LIENZOS) {
  if (!l.wraps) continue;
  assert.equal(toSimplePath(l.wraps), l.simple, `toSimplePath("${l.wraps}") no da "${l.simple}"`);
}
ok("toSimplePath() de cada ruta envuelta da la ruta del marco que dice el registro");

// --- 5. El salto del menú clásico al marco, como dato y no como sorpresa -----

const saltos = LIENZOS.filter((l) => l.nav && !l.wraps);
assert.deepStrictEqual(
  saltos.map((l) => l.nav.href),
  ["/hoy"],
  "cambió qué enlaces del menú clásico llevan al diseño nuevo sin envolver nada",
);
for (const l of saltos) assert.ok(isSimpleRoute(l.nav.href), `«${l.nav.href}» debería ser una ruta del marco`);
ok("un solo enlace del menú clásico salta al marco (/hoy → Hoy), y está declarado");

console.log("Lienzos: el registro deriva las tablas de hoy sin una sola diferencia.");
