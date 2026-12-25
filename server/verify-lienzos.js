/**
 * Pasos 1 y 2 de la Opción A (ADR-001): `src/lienzos.js` es la fuente de verdad
 * de la navegación, y lo que produce no se ha movido ni un byte.
 *
 * CONTRA QUÉ SE COMPARA, Y POR QUÉ IMPORTA: desde el paso 2, `navGroups.js` y
 * `simple/routes.js` DERIVAN sus tablas del registro. Compararlas contra el
 * registro sería comparar lo derivado contra lo derivado: una tautología que se
 * queda verde para siempre. Por eso se comparan contra `server/golden-nav.js`,
 * que son esas mismas tablas congeladas como literales de cuando aún se
 * escribían a mano, con esta prueba en verde contra ellas.
 *
 * Un cambio de navegación a propósito hace fallar esta prueba, y hay que
 * actualizar la instantánea a mano. Es deliberado: que un cambio de navegación
 * se vea en el diff es la mitad del valor.
 *
 * Sin DOM y sin node_modules, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { NAV_GROUPS_DORADO, FLOWS_DORADO, FULL_VIEWS_DORADO, TOOL_HINTS_DORADO, IN_MAS_DORADO } from "./golden-nav.js";
import { NAV_GROUPS, FLAT_LINKS, activeNavLabel, linkIsActive } from "../src/navGroups.js";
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

assert.deepStrictEqual(derivarNavGroups(), NAV_GROUPS_DORADO, "el menú clásico derivado no es igual a la instantánea dorada");
ok(`NAV_GROUPS derivado: ${NAV_GROUPS.length} salas, ${FLAT_LINKS.length} enlaces, idéntico`);

assert.deepStrictEqual(derivarFlows(), FLOWS_DORADO, "los flujos derivados no son iguales a la instantánea dorada");
const nTabs = FLOWS.reduce((n, f) => n + f.tabs.length, 0);
ok(`FLOWS derivado: ${FLOWS.length} flujos, ${nTabs} pestañas, idéntico`);

assert.deepStrictEqual(derivarFullViews(), FULL_VIEWS_DORADO, "las vistas completas derivadas no son iguales a la instantánea dorada");
ok(`FULL_VIEWS derivado: ${FULL_VIEWS.length} vistas, idéntico`);

assert.deepStrictEqual(derivarToolHints(), TOOL_HINTS_DORADO, "las pistas de herramientas derivadas no son iguales a la instantánea dorada");
ok(`TOOL_HINTS derivado: ${Object.keys(TOOL_HINTS).length} pistas, idéntico`);

assert.deepStrictEqual(EN_MAS, IN_MAS_DORADO, "EN_MAS no coincide con la instantánea dorada");
ok("EN_MAS idéntico a IN_MAS");

// Y, por si alguien reintroduce una tabla escrita a mano en medio: lo que la
// app exporta de verdad tiene que seguir siendo lo mismo que la instantánea.
assert.deepStrictEqual(NAV_GROUPS, NAV_GROUPS_DORADO, "navGroups.js ya no exporta lo mismo que la instantánea");
assert.deepStrictEqual(FLOWS, FLOWS_DORADO, "simple/routes.js ya no exporta los mismos flujos que la instantánea");
assert.deepStrictEqual(FULL_VIEWS, FULL_VIEWS_DORADO, "simple/routes.js ya no exporta las mismas vistas completas");
assert.deepStrictEqual(TOOL_HINTS, TOOL_HINTS_DORADO, "simple/routes.js ya no exporta las mismas pistas");
assert.deepStrictEqual(IN_MAS, IN_MAS_DORADO, "simple/routes.js ya no exporta el mismo IN_MAS");
ok("lo que la app exporta de verdad coincide con la instantánea, venga de donde venga");

// --- 2. El registro cubre todo lo que existe --------------------------------

const rutasSimple = allSimplePaths().filter((p) => p !== "/mas");
// Un lienzo con `alsoIn` (el Simulador, también en Deudas) aporta su segunda ruta.
const enRegistro = LIENZOS.flatMap((l) => (l.alsoIn ? [l.simple, l.alsoIn.simple] : [l.simple])).sort();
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
const rutas = LIENZOS.flatMap((l) => (l.alsoIn ? [l.simple, l.alsoIn.simple] : [l.simple]));
assert.equal(new Set(rutas).size, rutas.length, "hay dos lienzos (o una segunda entrada) con la misma ruta del marco");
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
    const l = lienzo(id);
    const enSuCasa = l.flow === flujo.id;
    const segunda = l.alsoIn?.flow === flujo.id;
    assert.ok(enSuCasa || segunda, `«${id}» está en el flujo «${flujo.id}» pero se declara de «${l.flow}» y no tiene alsoIn ahí`);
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

// --- 3b. Segundas entradas (alsoIn): la misma página, no una copia -----------

for (const l of LIENZOS.filter((x) => x.alsoIn)) {
  const casa = FLUJOS.find((f) => f.id === l.flow);
  const otro = FLUJOS.find((f) => f.id === l.alsoIn.flow);
  assert.ok(otro, `«${l.id}» tiene una segunda entrada en «${l.alsoIn.flow}», que no existe`);
  assert.notEqual(l.alsoIn.flow, l.flow, `la segunda entrada de «${l.id}» está en su mismo flujo`);
  assert.ok(casa.tabs.includes(l.id), `«${l.id}» no sale en su flujo «${l.flow}»`);
  assert.ok(otro.tabs.includes(l.id), `«${l.id}» declara alsoIn en «${otro.id}» pero ese flujo no lo lista`);
  const tab = FLOWS.find((f) => f.id === otro.id).tabs.find((t) => t.id === l.id);
  assert.equal(tab.path, l.alsoIn.simple, `la pestaña de «${l.id}» en «${otro.id}» no usa su ruta alsoIn`);
  assert.equal(tab.alias, true, `la pestaña de «${l.id}» en «${otro.id}» no va marcada como alias`);
  assert.equal(tab.legacy || null, l.wraps || null, `la segunda entrada de «${l.id}» no envuelve la misma página`);
  // La ruta vieja sigue llevando a la casa, no a la segunda entrada.
  if (l.wraps) assert.equal(toSimplePath(l.wraps), l.simple, `«${l.wraps}» ya no lleva a la casa de «${l.id}»`);
  assert.equal(porRutaSimple(l.alsoIn.simple)?.id, l.id, `«${l.alsoIn.simple}» no se reconoce como «${l.id}»`);
}
ok("segundas entradas: misma página, ruta propia, marcada alias, y la ruta vieja sigue yendo a su casa");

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

assert.equal(activeNavLabel("/mapa-bancario"), "Mapa bancario");
assert.equal(activeNavLabel("/avisos"), "Avisos internos");
assert.ok(linkIsActive("/ajustes", "/avisos"));
assert.ok(!FLAT_LINKS.some(([href]) => href === "/avisos"), "centro no agrega entrada lateral");
assert.ok(linkIsActive("/cuentas","/mapa-bancario"));
console.log("Lienzos: el registro deriva las tablas de hoy sin una sola diferencia.");
