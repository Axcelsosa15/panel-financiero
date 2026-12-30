/**
 * Sprint I (30 dic 2026) · AUD-070 (parte de PF-AUDIT-074): el registro de
 * fallos ya no sube sin tapar lo que la pila repite del mensaje, ni tokens de
 * sesión en un «#access_token=…», ni claves en hex. Datos inventados.
 */
import assert from "node:assert/strict";

const datos = new Map();
globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => { datos.set(k, v); }, removeItem: (k) => { datos.delete(k); } };
globalThis.window = { location: { hash: "#/hoy" }, matchMedia: () => ({ matches: true }) };
globalThis.document = { querySelector: () => ({ getAttribute: () => "/panel-financiero/assets/index-AbC123.js" }) };
const { anotarError, ERRORES_KEY, limpiar } = await import("../src/registroErrores.js");
const cola = () => JSON.parse(datos.get(ERRORES_KEY) || '{"cola":[]}').cola;

// La pila de V8 repite el mensaje en su primera línea.
const error = new Error("No alcanza: saldo 3400 y pago 1250");
anotarError(error, "codigo");
const [fallo] = cola();
assert.equal(fallo.mensaje, "No alcanza: saldo [n] y pago [n]");
assert.doesNotMatch(fallo.pila, /3400|1250/, "la pila no repite los montos");
assert.match(fallo.pila, /^Error: No alcanza: saldo \[n\] y pago \[n\]\n\s+at /, "queda la cabecera limpia y las líneas «at»");
assert.match(fallo.pila, /verify-sprint1-redaccion-fallos\.js:\d+:\d+/, "las posiciones del código siguen");

// Tokens y claves.
assert.equal(limpiar("https://x.co/#access_token=abc.def&refresh_token=xyz&type=recovery"), "https://x.co/#access_token=[clave]&refresh_token=[clave]&type=recovery");
assert.equal(limpiar(`clave ${"ab12".repeat(16)} vencida`), "clave [clave] vencida");
assert.equal(limpiar("at f (index-AbC.js:12:3450)"), "at f (index-AbC.js:12:3450)", "la línea del código no se toca");
console.log("PASS sprint1 redacción de fallos: pila, tokens y claves en hex");
