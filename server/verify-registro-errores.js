/** Registro de fallos (src/registroErrores.js): qué anota, qué tapa y qué pasa si no puede subir. */
import assert from "node:assert/strict";

const datos = new Map();
let lleno = false;
globalThis.localStorage = {
  getItem: (k) => datos.get(k) ?? null,
  setItem: (k, v) => { if (lleno) throw new Error("QuotaExceededError"); datos.set(k, v); },
};
globalThis.window = { location: { hash: "#/hoy?buscar=Klarna" }, matchMedia: () => ({ matches: true }) };
globalThis.document = { querySelector: () => ({ getAttribute: () => "/panel-financiero/assets/index-AbC123.js" }) };

const { anotarError, ERRORES_KEY, limpiar, subirErrores } = await import("../src/registroErrores.js");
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
assert.equal(cola().length, 0, "el mismo fallo sube una vez al día");
await subirErrores(nube());
assert.equal(recibido.length, 1, "sin nada nuevo no llama a la nube");
console.log("ok  sube una vez y conserva lo que no pudo subir");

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
