/** «Fallos de la app» en Más: juntar lo del aparato con la nube, leer la nube y decirlo en 12 horas. */
import assert from "node:assert/strict";

const datos = new Map();
globalThis.localStorage = {
  getItem: (k) => datos.get(k) ?? null,
  setItem: (k, v) => { datos.set(k, v); },
};
globalThis.window = { location: { hash: "#/hoy" }, matchMedia: () => ({ matches: true }) };
globalThis.document = { querySelector: () => ({ getAttribute: () => "/panel-financiero/assets/index-AbC123.js" }) };

const { anotarError, fallosPendientes, juntarFallos, leerFallosNube } = await import("../src/registroErrores.js");
const { cuandoFallo, textoParaCopiar } = await import("../src/simple/fallosRecientes.js");

// --- lo del aparato --------------------------------------------------------
assert.deepEqual(fallosPendientes(), [], "sin fallos, lista vacía");
anotarError(new Error("No se pudo leer el mes"), "pantalla");
anotarError(new Error("No se pudo leer el mes"), "pantalla");
const locales = fallosPendientes();
assert.equal(locales.length, 1);
assert.equal(locales[0].veces, 2);
locales[0].veces = 99;
assert.equal(fallosPendientes()[0].veces, 2, "devuelve una copia: la tarjeta no cambia la cola");
console.log("ok  lee lo que espera subir sin tocar la cola");

// --- juntar ----------------------------------------------------------------
const nube = [
  { ocurrio_at: "2026-12-24T10:00:00.000Z", origen: "pantalla", mensaje: "No se pudo leer el mes", ruta: "#/hoy", version: "index-Old.js", aparato: "computadora", veces: 3 },
  { ocurrio_at: "2026-12-20T10:00:00.000Z", origen: "sync", mensaje: "Conflicto de versión", ruta: "#/plan", version: "index-Old.js", aparato: "móvil", veces: 1 },
  { ocurrio_at: "2026-12-25T01:00:00.000Z", origen: "codigo", mensaje: "x is undefined", ruta: null, version: null, aparato: null, veces: null },
  null,
  { origen: "codigo" },
];
const lista = juntarFallos(fallosPendientes(), nube);
assert.equal(lista.length, 3, "las filas rotas se ignoran y el mismo fallo es una fila");
const mes = lista.find((f) => f.mensaje === "No se pudo leer el mes");
assert.equal(mes.veces, 5, "suma las veces de la nube y del aparato");
assert.equal(mes.pendiente, true, "dice que parte no ha subido");
assert.deepEqual(mes.aparatos.sort(), ["computadora", "móvil"]);
assert.deepEqual(mes.versiones.sort(), ["index-AbC123.js", "index-Old.js"]);
assert.equal(lista.find((f) => f.origen === "codigo").veces, 1, "veces sin número cuenta como una");
assert.ok(lista[0].ultima >= lista[1].ultima && lista[1].ultima >= lista[2].ultima, "lo más reciente primero");
assert.equal(lista.at(-1).mensaje, "Conflicto de versión");
assert.equal(lista.find((f) => f.origen === "sync").pendiente, false);
assert.equal(juntarFallos([], Array.from({ length: 40 }, (_, i) => ({ ocurrio_at: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}T00:00:00Z`, origen: "codigo", mensaje: `fallo ${i}`, veces: 1 }))).length, 20, "la lista es corta");
assert.deepEqual(juntarFallos(), []);
console.log("ok  junta aparato y nube en una fila por fallo");

// --- leer la nube ----------------------------------------------------------
const pedidos = [];
const cliente = (respuesta) => ({
  from: (tabla) => {
    const q = { tabla };
    const cadena = {
      select: (cols) => { q.cols = cols; return cadena; },
      order: (col, opts) => { q.order = [col, opts]; return cadena; },
      limit: async (n) => { q.limit = n; pedidos.push(q); return respuesta; },
    };
    return cadena;
  },
});
assert.deepEqual(await leerFallosNube(cliente({ data: nube.slice(0, 2), error: null })), nube.slice(0, 2));
assert.equal(pedidos[0].tabla, "panel_errors");
assert.deepEqual(pedidos[0].order, ["id", { ascending: false }]);
assert.equal(pedidos[0].limit, 50);
assert.ok(!pedidos[0].cols.includes("pila") && !pedidos[0].cols.includes("owner_id"), "no pide la pila ni el dueño");
assert.deepEqual(await leerFallosNube(cliente({ data: null, error: null })), []);
await assert.rejects(leerFallosNube(cliente({ data: null, error: { code: "PGRST205" } })), "si no puede leer, lo dice en vez de «sin fallos»");
console.log("ok  lee solo lo necesario de panel_errors y avisa si falla");

// --- cómo se dice ----------------------------------------------------------
const texto = cuandoFallo("2026-12-25T19:05:00");
assert.match(texto, /\b7:05 PM\b/, `hora de 12 horas: ${texto}`);
assert.doesNotMatch(texto, /p\.\s?m\./);
assert.equal(cuandoFallo(""), "sin fecha");
assert.equal(cuandoFallo("no es fecha"), "sin fecha");
const copiado = textoParaCopiar(lista);
assert.match(copiado, /^Fallos del panel financiero\n- /);
assert.equal(copiado.split("\n").length, 4);
assert.match(copiado, /No se pudo leer el mes \(Pantalla · #\/hoy · 5x/);
console.log("ok  fecha en 12 horas y texto para copiar");

console.log("\nPASS fallos recientes");
