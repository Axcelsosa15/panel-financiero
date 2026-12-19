/**
 * Buscador del panel (arquitectura de información, cambio B, 19 dic 2026).
 *
 * Comprueba, sin navegador, que:
 * - el índice tiene las 32 pantallas de `src/lienzos.js`, cada una una vez,
 *   con una ruta que abre dentro del diseño nuevo;
 * - cada pantalla se encuentra por su propio nombre, con o sin acentos;
 * - los temas sueltos llevan a la pantalla donde viven (liquidez, respaldo…);
 * - la paleta Ctrl+K del panel completo conoce las 32, no solo las 19 del menú.
 */
import assert from "node:assert/strict";
import { LIENZOS } from "../src/lienzos.js";
import { isSimpleRoute } from "../src/simple/routes.js";
import { buildSearchIndex, normaliza, searchScreens } from "../src/simple/buscador.js";
import { buildCommandItems, filterCommandItems } from "../src/commandItems.js";

const ok = (msg) => console.log("ok ", msg);

const index = buildSearchIndex();
assert.equal(index.length, LIENZOS.length, "el índice no tiene todas las pantallas");
assert.equal(new Set(index.map((e) => e.id)).size, index.length, "pantalla repetida en el índice");
for (const entry of index) {
  assert.ok(isSimpleRoute(entry.path), `«${entry.label}» no abre dentro del diseño nuevo (${entry.path})`);
  assert.ok(entry.where, `«${entry.label}» no dice en qué flujo vive`);
}
ok(`${index.length} pantallas en el índice, todas abren dentro del marco`);

for (const lienzo of LIENZOS) {
  const hits = searchScreens(index, lienzo.label, 40).map((e) => e.id);
  assert.ok(hits.includes(lienzo.id), `buscar «${lienzo.label}» no encuentra su pantalla`);
  const sinAcentos = searchScreens(index, normaliza(lienzo.label), 40).map((e) => e.id);
  assert.ok(sinAcentos.includes(lienzo.id), `buscar «${normaliza(lienzo.label)}» sin acentos no la encuentra`);
}
ok("cada pantalla se encuentra por su nombre, con y sin acentos");

const primero = (q) => searchScreens(index, q)[0]?.id;
assert.equal(primero("liquidez"), "mapa-financiero");
assert.equal(primero("respaldo"), "guia");
assert.equal(primero("avalancha"), "simulador");
assert.equal(primero("prop firm"), "fondeo");
assert.equal(primero("sin categoria"), "pendientes");
assert.equal(primero("anotar"), "anotar");
const fondo = searchScreens(index, "fondo de emergencia", 20).map((e) => e.id);
assert.ok(fondo.includes("movimientos") && fondo.includes("resumen-metas"), "fondo de emergencia debe llevar a donde se edita y a donde se ve");
ok("los temas sueltos llevan a su pantalla (liquidez, respaldo, avalancha, fondeo, pendientes, fondo)");

assert.deepEqual(searchScreens(index, "zzzz-nada"), [], "una búsqueda sin coincidencias devuelve vacío");
assert.equal(searchScreens(index, "").length, 8, "sin texto muestra las primeras 8");
assert.equal(searchScreens(index, "   ").length, 8, "espacios cuentan como vacío");
ok("vacío y sin coincidencias se comportan");

const items = buildCommandItems({ state: null, route: "/panorama" });
const destinos = new Set(items.filter((i) => i.group === "Ir a").map((i) => i.id));
for (const lienzo of LIENZOS) {
  const porMenu = lienzo.nav && destinos.has(`nav:${lienzo.nav.href}`);
  const porLienzo = destinos.has(`lienzo:${lienzo.id}`);
  assert.ok(porMenu || porLienzo, `Ctrl+K no tiene entrada para «${lienzo.label}»`);
  assert.ok(!(porMenu && porLienzo), `Ctrl+K tiene «${lienzo.label}» dos veces`);
}
ok(`Ctrl+K del panel completo llega a las ${LIENZOS.length} pantallas, cada una una vez`);

const cierre = filterCommandItems(items, "cierre").map((i) => i.id);
assert.ok(cierre.includes("lienzo:cierre"), "Ctrl+K encuentra Cierre");
const categoria = filterCommandItems(items, "categoria").map((i) => i.id);
assert.ok(categoria.includes("nav:/categorias"), "Ctrl+K ignora acentos: «categoria» encuentra Categorías");
ok("Ctrl+K encuentra pestañas nuevas e ignora acentos");

console.log("PASS buscador");
