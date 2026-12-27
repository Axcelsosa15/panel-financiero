/**
 * Herramientas › Todas (mejora 11 de la lista del 25 dic).
 *
 * 1) Ninguna herramienta de antes se queda fuera: Panorama, Simulador, Etapas,
 *    Categorías, Ajustes y Guía (la regla de Axcel: no se quita nada).
 * 2) Cada entrada del catálogo apunta a un lienzo que existe y su ruta abre
 *    dentro del marco nuevo; los ids no se repiten y cada grupo existe.
 * 3) Las pestañas de antes siguen en Herramientas y la nueva va primero.
 * 4) Buscar ignora acentos y mayúsculas.
 * 5) Fijadas: solo ids del catálogo, sin repetir, con tope, y aguanta basura.
 * 6) «Por dentro»: cada entrada tiene texto y destino válido, y los estados
 *    salen bien con datos raros sin romper la página.
 *
 * Sin DOM, como el resto de server/verify-*.js.
 */
import assert from "node:assert/strict";
import { lienzo } from "../src/lienzos.js";
import { FLOWS, simpleRoute } from "../src/simple/routes.js";
import { GRUPOS, HERRAMIENTAS, ENTRADAS_CATALOGO, buscarHerramientas, buscarPorDentro, herramientasDe } from "../src/herramientas/catalogo.js";
import { MAX_FIJADAS, FIJADAS_KEY, alternarFijada, guardarFijadas, guardarFijadasConEstado, leerFijadas, limpiarFijadas } from "../src/herramientas/fijadas.js";
import { POR_DENTRO, estadoDe, estadoCopias, estadoNotificaciones, estadoRespaldo, estadoSincronizacion } from "../src/herramientas/porDentro.js";
import { syncLastConfirmed, syncPendingText } from "../src/sync/useSyncStatus.js";

const ok = (msg) => console.log("ok ", msg);
const pathOnly = (ruta) => ruta.split("#")[0];

// 1) Nada de antes se pierde.
for (const id of ["panorama", "simulador", "etapas", "categorias", "ajustes", "guia"]) {
  assert.ok(HERRAMIENTAS.some((h) => h.lienzo === id), `la herramienta ${id} está en el catálogo`);
}
ok("las seis herramientas de antes están en el catálogo");

// 2) Catálogo sano.
assert.equal(HERRAMIENTAS.length, ENTRADAS_CATALOGO.length, "ninguna entrada apunta a un lienzo que no existe");
assert.equal(new Set(HERRAMIENTAS.map((h) => h.id)).size, HERRAMIENTAS.length, "ids únicos");
const grupos = new Set(GRUPOS.map((g) => g.id));
for (const h of HERRAMIENTAS) {
  assert.ok(grupos.has(h.grupo), `${h.id}: el grupo ${h.grupo} existe`);
  assert.ok(lienzo(h.lienzo), `${h.id}: el lienzo existe`);
  assert.equal(h.path, lienzo(h.lienzo).simple, `${h.id}: la ruta sale del registro`);
  assert.ok(simpleRoute(h.path), `${h.id}: ${h.path} abre dentro del marco`);
  assert.ok(h.label && h.hint, `${h.id}: tiene nombre y pista`);
}
for (const g of GRUPOS) assert.ok(herramientasDe(g.id).length > 0, `el grupo ${g.id} no está vacío`);
ok(`${HERRAMIENTAS.length} herramientas en ${GRUPOS.length} grupos, todas abren en el marco`);

// 3) Pestañas.
const herramientas = FLOWS.find((f) => f.id === "herramientas");
assert.deepEqual(herramientas.tabs.map((t) => t.id), ["todas", "categorias", "reglas", "ajustes", "guia"]);
assert.equal(simpleRoute("/herramientas/todas").tab.id, "todas");
assert.equal(simpleRoute("/herramientas/todas").legacy, undefined, "Todas es nativa: no envuelve una página vieja");
assert.equal(simpleRoute("/herramientas").flow.id, "patrimonio", "la ruta vieja /herramientas sigue abriendo Panorama");
for (const ruta of ["/herramientas/categorias", "/herramientas/ajustes", "/herramientas/guia", "/herramientas/simulador", "/herramientas/etapas"]) {
  assert.ok(simpleRoute(ruta), `${ruta} sigue abriendo`);
}
ok("Todas va primero y Categorías, Ajustes, Guía y las rutas viejas siguen igual");

// 4) Buscar.
assert.equal(buscarHerramientas("categoria")[0].id, "categorias", "«categoria» encuentra Categorías primero");
assert.ok(buscarHerramientas("SIMULADOR").some((h) => h.id === "simulador"));
assert.ok(buscarHerramientas("dinero").length >= 3, "busca también por el nombre del grupo");
assert.equal(buscarHerramientas("   ").length, HERRAMIENTAS.length, "sin texto devuelve todas");
assert.deepEqual(buscarHerramientas("zzz no existe"), []);
ok("buscar ignora acentos, mayúsculas y espacios");
for (const [consulta, id] of [["avalancha", "simulador"], ["conciliacion", "movimientos"], ["paycheck", "cheque"], ["instituciones", "mapa-bancario"], ["posponer", "centro-avisos"], ["lote", "varios"]]) {
  assert.ok(buscarHerramientas(consulta).some((h) => h.id === id), `${consulta} encuentra ${id}`);
}
assert.equal(buscarHerramientas("mapa bancario")[0].id, "mapa-bancario");
assert.equal(buscarHerramientas("reglas")[0].id, "reglas");
assert.deepEqual(buscarPorDentro("corte del dia", POR_DENTRO).map((e) => e.id), ["cierre"]);
assert.ok(buscarPorDentro("deshacer", POR_DENTRO).some((e) => e.id === "deshacer"));
assert.deepEqual(buscarPorDentro("zzz sin coincidencias", POR_DENTRO), []);
assert.equal(buscarPorDentro("   ", POR_DENTRO).length, POR_DENTRO.length);
ok("vocabulario común, accesos a herramientas existentes y búsqueda de funciones internas");

// 5) Fijadas.
const memoria = () => {
  const datos = new Map();
  return { getItem: (k) => (datos.has(k) ? datos.get(k) : null), setItem: (k, v) => datos.set(k, String(v)) };
};
assert.deepEqual(limpiarFijadas(null), []);
assert.deepEqual(limpiarFijadas(["simulador", "simulador", "nada", 3, "guia"]), ["simulador", "guia"]);
let lista = [];
for (const h of HERRAMIENTAS) lista = alternarFijada(lista, h.id);
assert.equal(lista.length, MAX_FIJADAS, "no pasa del tope");
assert.deepEqual(alternarFijada(lista, lista[0]), lista.slice(1), "tocar una fijada la suelta");
const store = memoria();
guardarFijadas(["etapas", "panorama"], { storage: store });
assert.deepEqual(leerFijadas({ storage: store }), ["etapas", "panorama"]);
store.setItem(FIJADAS_KEY, "{no es json");
assert.deepEqual(leerFijadas({ storage: store }), [], "un valor roto no rompe la página");
const lleno = { getItem: () => null, setItem: () => { throw new Error("QuotaExceeded"); } };
assert.deepEqual(guardarFijadas(["guia"], { storage: lleno }), ["guia"], "sin espacio, se queda en memoria");
assert.deepEqual(guardarFijadasConEstado(["guia"], { storage: lleno }), { fijadas: ["guia"], guardado: false });
assert.deepEqual(guardarFijadasConEstado(["guia"], { storage: memoria() }), { fijadas: ["guia"], guardado: true });
assert.equal(guardarFijadasConEstado(["guia"], { storage: { getItem: () => null, setItem: () => {} } }).guardado, false);
ok("fijadas: limpias, con tope y guardado confirmado (fallar no afirma persistencia)");

// 6) Por dentro.
assert.equal(new Set(POR_DENTRO.map((e) => e.id)).size, POR_DENTRO.length);
for (const e of POR_DENTRO) {
  assert.ok(e.label && e.hace.length > 20, `${e.id}: dice qué hace`);
  if (e.donde) {
    assert.ok(e.dondeLabel, `${e.id}: el enlace tiene texto`);
    assert.ok(pathOnly(e.donde) === "/mas" || simpleRoute(pathOnly(e.donde)), `${e.id}: ${e.donde} abre`);
  }
  assert.doesNotThrow(() => estadoDe(e, {}), `${e.id}: sin datos no rompe`);
  assert.doesNotThrow(() => estadoDe(e, { sync: 5, copias: "x", push: {}, lastDownload: "no es fecha" }), `${e.id}: con basura no rompe`);
}
assert.equal(estadoDe({ estado: () => { throw new Error("x"); } }, {}), null, "un estado que falla se calla");
assert.deepEqual(estadoSincronizacion({ state: "ok", pending: false }), { texto: "Sincronizado", nivel: "ok" });
assert.deepEqual(estadoSincronizacion({ state: "ok", pending: true }), { texto: "Cambios pendientes", nivel: "warn" });
assert.deepEqual(estadoSincronizacion({ state: "ok", pending: null }), { texto: "Estado sin confirmar", nivel: "warn" });
assert.equal(estadoSincronizacion({ state: "error" }).nivel, "warn");
assert.equal(estadoSincronizacion(null), null);
for (const pending of [true, false, null]) {
  const status = { state: "offline", pending, lastSync: "2026-12-25T18:10:00.000Z" };
  assert.match(syncLastConfirmed(status), /Última confirmación:.*(?:AM|PM)$/);
  assert.equal(syncPendingText(status), pending === true ? "Hay cambios por subir."
    : pending === false ? "No hay cambios locales pendientes." : "No se sabe si quedan cambios por subir.");
}
assert.match(syncLastConfirmed({ state: "ok", pending: false, lastSync: "2026-02-30T00:00:00.000Z" }), /Sin sincronización confirmada/);
assert.equal(syncLastConfirmed({ state: "signed-out", lastSync: "2026-12-25T18:10:00.000Z" }), null);

assert.equal(estadoCopias([]).nivel, "info");
assert.match(estadoCopias([{ day: "2026-12-20" }, { day: "2026-12-24" }]).texto, /^2 copias · la última del 24/);
assert.equal(estadoCopias(null), null);
const ahora = new Date("2026-12-25T12:00:00Z");
assert.equal(estadoRespaldo({ lastDownload: null, now: ahora }).nivel, "warn");
assert.match(estadoRespaldo({ lastDownload: "2026-12-10T12:00:00Z", now: ahora }).texto, /^Hace 15 días/);
assert.equal(estadoRespaldo({ lastDownload: "2026-12-24T12:00:00Z", now: ahora }).nivel, "ok");
// Con la nube al día (sync ok y reciente), el plazo es de 30 días como en el
// recordatorio de Hoy: a los 15 días sin descargar no hay aviso en esta fila.
const nubeAlDia = { state: "ok", pending: false, lastSync: "2026-12-25T10:00:00.000Z" };
assert.equal(estadoRespaldo({ lastDownload: "2026-12-10T12:00:00Z", now: ahora, syncStatus: nubeAlDia }).nivel, "ok");
assert.match(estadoRespaldo({ lastDownload: "2026-11-20T12:00:00Z", now: ahora, syncStatus: nubeAlDia }).texto, /^Hace 35 días/);
assert.equal(estadoRespaldo({ hasData: false, now: ahora }), null, "sin datos no pide respaldo");
assert.equal(estadoNotificaciones({ soportado: true, permiso: "granted" }).nivel, "ok");
assert.equal(estadoNotificaciones({ soportado: true, permiso: "denied" }).nivel, "warn");
assert.match(estadoNotificaciones({ soportado: false, esIOS: true, instalado: false }).texto, /Instala/);
ok(`«Por dentro»: ${POR_DENTRO.length} funciones con texto, destino y estado seguro`);

console.log("PASS herramientas");
