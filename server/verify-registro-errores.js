/** Registro de fallos (src/registroErrores.js): qué anota, qué tapa y qué pasa si no puede subir. */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

const datos = new Map();
let lleno = false;
globalThis.localStorage = {
  getItem: (k) => datos.get(k) ?? null,
  setItem: (k, v) => { if (lleno) throw new Error("QuotaExceededError"); datos.set(k, v); },
  removeItem: (k) => { datos.delete(k); },
};
globalThis.window = { location: { hash: "#/hoy?buscar=Klarna" }, matchMedia: () => ({ matches: true }) };
globalThis.document = { querySelector: () => ({ getAttribute: () => "/panel-financiero/assets/index-AbC123.js" }) };

const { anotarError, anotarSenal, ERRORES_KEY, estadoRegistro, limpiar, probarRegistro, subirErrores } = await import("../src/registroErrores.js");
const cola = () => JSON.parse(datos.get(ERRORES_KEY) || '{"cola":[]}').cola;

// --- lo personal se tapa ---------------------------------------------------
assert.equal(limpiar("Saldo $1,250.50 y -$3 y 1,250 y 12.75"), "Saldo [monto] y [monto] y [monto] y [monto]");
assert.equal(limpiar("cuenta de axcel.prueba@correo.com"), "cuenta de [correo]");
assert.equal(limpiar("token eyJhbGciOi.eyJzdWIi.abc-_1 vencido"), "token [clave] vencido");
assert.equal(limpiar("https://x.co/rest?user_id=eq.77&k=1 falló"), "https://x.co/rest falló");
assert.equal(limpiar("at f (index-AbC.js:12:3450)"), "at f (index-AbC.js:12:3450)", "la línea del código no se toca");
console.log("ok  montos, correos y claves se tapan");

// --- se anota, sin repetir -------------------------------------------------
anotarError(new Error("Monto 1250 raro"), "codigo");
anotarError(new Error("Monto 9999 raro"), "codigo");
assert.equal(cola().length, 1, "el mismo fallo no ocupa dos lugares");
const [fallo] = cola();
assert.deepEqual([fallo.mensaje, fallo.veces, fallo.ruta, fallo.version, fallo.aparato], ["Monto [n] raro", 2, "#/hoy", "index-AbC123.js", "móvil"]);
for (const ruido of [new TypeError("Failed to fetch"), new TypeError("Load failed"), new Error("ResizeObserver loop limit exceeded"), "Script error."]) anotarError(ruido, "codigo");
anotarError(Object.assign(new Error("x"), { name: "AbortError" }), "promesa");
assert.equal(cola().length, 1, "sin red y el ruido del navegador no cuentan");
for (const raro of [null, undefined, "texto", { sin: "mensaje" }]) assert.doesNotThrow(() => anotarError(raro, "promesa"));
console.log("ok  anota una vez y cuenta las repeticiones");

// --- subir -----------------------------------------------------------------
const recibido = [];
const nube = (error = null) => ({ from: (tabla) => ({ insert: async (filas) => { if (!error) recibido.push([tabla, filas]); return { error }; } }) });
const pendientes = cola().length;
await subirErrores(nube({ code: "PGRST205" }));
assert.equal(cola().length, pendientes, "sin la tabla, nada se pierde");
await subirErrores({ from: () => { throw new Error("sin red"); } });
assert.equal(cola().length, pendientes);
await subirErrores(nube());
assert.equal(recibido.length, 1);
assert.equal(recibido[0][0], "panel_errors");
assert.equal(recibido[0][1].length, pendientes);
assert.equal(cola().length, 0, "lo subido sale de la cola");
anotarError(new Error("Monto 5000 raro"), "codigo");
anotarError(new Error("Monto 5000 raro"), "codigo");
await subirErrores(nube());
assert.equal(recibido.length, 1, "el mismo fallo sube una vez al día");
assert.deepEqual(cola().map((f) => f.veces), [2], "pero sus repeticiones no se pierden: esperan a mañana");
{
  const guardado = JSON.parse(datos.get(ERRORES_KEY));
  for (const clave of Object.keys(guardado.vistos)) guardado.vistos[clave] = "2020-01-01";
  datos.set(ERRORES_KEY, JSON.stringify(guardado));
}
await subirErrores(nube());
assert.equal(recibido.length, 2, "al día siguiente suben juntas");
assert.equal(recibido[1][1][0].veces, 2);
assert.equal(cola().length, 0);
console.log("ok  sube una vez y conserva lo que no pudo subir");

// --- la base rechaza una fila ---------------------------------------------
const limpio = () => datos.delete(ERRORES_KEY);
const migracion = readFileSync(new URL("../supabase/migrations/20261223030000_panel_errors.sql", import.meta.url), "utf8");
const permitidos = [.../origen in \(([^)]*)\)/.exec(migracion)[1].matchAll(/'(\w+)'/g)].map(([, o]) => o);
assert.deepEqual(permitidos, ["pantalla", "codigo", "promesa", "sync"]);
const usados = new Set();
for (const archivo of readdirSync(new URL("../src/", import.meta.url), { recursive: true })) {
  if (!/\.jsx?$/.test(archivo)) continue;
  const texto = readFileSync(new URL(`../src/${archivo.replaceAll("\\", "/")}`, import.meta.url), "utf8");
  for (const [, origen] of texto.matchAll(/anotarError\([^;]*?,\s*"(\w+)"\)/g)) usados.add(origen);
}
assert.ok(usados.has("trazabilidad") && usados.size >= 4, `se encontraron los orígenes de la app: ${[...usados]}`);
limpio();
for (const origen of usados) anotarError(new Error(`fallo de ${origen}`), origen);
assert.ok(cola().every((f) => permitidos.includes(f.origen)), "la base acepta todo lo que la app anota");
assert.ok(cola().some((f) => f.mensaje === "[cifra] fallo de trazabilidad"));

/** Como Postgres: el lote entero falla si una fila no cumple. */
const entraron = [];
const estricta = { from: () => ({ insert: async (filas) => {
  if (filas.some((f) => f.mensaje === "mala")) return { error: { code: "23514" } };
  entraron.push(...filas); return { error: null };
} }) };
limpio();
anotarError(new Error("buena uno"), "codigo"); anotarError(new Error("mala"), "codigo"); anotarError(new Error("buena dos"), "codigo");
await subirErrores(estricta);
assert.deepEqual(entraron.map((f) => f.mensaje), ["buena uno", "buena dos"], "una fila rechazada no frena a las demás");
assert.deepEqual(cola().map((f) => f.mensaje), ["mala"]);
assert.deepEqual([estadoRegistro().envio.ok, estadoRegistro().envio.codigo, estadoRegistro().enEspera], [false, "23514", 1], "el rechazo se enseña");
datos.set(ERRORES_KEY, JSON.stringify({ cola: [{ ...cola()[0], origen: "trazabilidad", mensaje: "vieja" }], vistos: {} }));
entraron.length = 0;
await subirErrores(estricta);
assert.deepEqual(entraron.map((f) => [f.origen, f.mensaje]), [["codigo", "[cifra] vieja"]], "lo que ya estaba atascado en un aparato también sale");
assert.equal(estadoRegistro().envio.ok, true);
console.log("ok  la base acepta lo que la app anota y una fila mala no atasca el resto");

// --- páginas que no bajan ---------------------------------------------------
limpio();
const roto = "Failed to fetch dynamically imported module: https://x.co/panel-financiero/assets/Cuentas-D1EFyTkf.js";
anotarError(new TypeError(roto), "pantalla");
anotarError(new TypeError(roto.replace("D1EFyTkf", "Zz_9-yTk")), "pantalla");
anotarError(new Error("Unable to preload CSS for /panel-financiero/assets/Mes-CIEmXOSz.css"), "pantalla");
assert.deepEqual(cola().map((f) => [f.mensaje, f.veces]), [["[carga] No cargó Cuentas.js", 2], ["[carga] No cargó Mes.css", 1]], "no es «sin internet»: la pantalla quedó rota");
limpio();
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: false } });
anotarError(new TypeError(roto), "pantalla");
assert.equal(cola().length, 0, "sin red y sin copia instalada es normal");
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: false, serviceWorker: { controller: {} } } });
anotarError(new TypeError(roto), "pantalla");
assert.equal(cola().length, 1, "con la copia instalada tenía que abrir");
console.log("ok  una página que no baja sí queda anotada");

limpio();
const rutaDeAntes = window.location.hash;
window.location.hash = "#/anotar?monto=12&nota=regalo";
anotarError(new Error("al abrir el atajo"), "codigo");
assert.equal(cola()[0].ruta, "#/anotar", "el monto y la nota del atajo no se guardan");
window.location.hash = rutaDeAntes;

// --- señales y prueba de la cadena ------------------------------------------
limpio();
anotarSenal("salto", "La pantalla se movió sola", "40 % · div.x");
assert.deepEqual([cola()[0].origen, cola()[0].mensaje, cola()[0].pila], ["codigo", "[salto] La pantalla se movió sola", "40 % · div.x"]);
const filasNube = [];
const completa = (cambios = {}) => ({ from: () => ({
  insert: async (filas) => { filasNube.unshift(...filas); return { error: cambios.alSubir || null }; },
  select: () => ({ order: () => ({ limit: async () => ({ data: cambios.vacia ? [] : filasNube.map((f) => ({ ...f, ocurrio_at: f.ocurrio_at.replace("Z", "+00:00") })), error: null }) }) }),
}) });
assert.deepEqual(await probarRegistro(completa()), { ok: true, paso: "todo" });
assert.deepEqual(await probarRegistro(completa({ alSubir: { code: "42501" } })), { ok: false, paso: "subir", codigo: "42501" });
assert.deepEqual(await probarRegistro(completa({ vacia: true })), { ok: false, paso: "leer" });
assert.deepEqual(await probarRegistro(null), { ok: false, paso: "sesion" });
lleno = true;
assert.deepEqual(await probarRegistro(completa()), { ok: false, paso: "aparato" });
lleno = false;
assert.equal(cola().length, 1, "probar no ensucia la cola");
limpio();
console.log("ok  la prueba dice en qué eslabón se rompe la cadena");

// --- límites ---------------------------------------------------------------
for (let i = 0; i < 40; i += 1) anotarError(new Error(`fallo ${String.fromCharCode(65 + (i % 26))}${i > 25 ? "x" : ""}`), "codigo");
assert.equal(cola().length, 20);
const largo = new Error("z".repeat(900));
largo.stack = "s".repeat(9000);
anotarError(largo, "codigo");
assert.ok(cola().at(-1).mensaje.length <= 300 && cola().at(-1).pila.length <= 1500, "cabe en la tabla");
lleno = true;
assert.doesNotThrow(() => anotarError(new Error("sin espacio"), "codigo"));
console.log("ok  límites y almacenamiento lleno");
console.log("\nPASS registro de fallos");
