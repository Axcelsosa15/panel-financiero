/**
 * Sprint I (30 dic 2026): ningún rechazo de las funciones de la nube llega a
 * la persona como texto crudo en inglés. Se leen todos los `raise exception`
 * de supabase/migrations, así un rechazo nuevo sin traducir hace fallar esto.
 */
import assert from "node:assert/strict";
import fs from "node:fs";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const { syncErrorMessage } = await import("../src/sync/cloud.js");

const dir = new URL("../supabase/migrations/", import.meta.url);
const crudos = new Set();
for (const f of fs.readdirSync(dir).filter((n) => n.endsWith(".sql"))) {
  for (const m of fs.readFileSync(new URL(f, dir), "utf8").matchAll(/raise exception '([^']+)'/gi)) crudos.add(m[1]);
}
assert.ok(crudos.size >= 10, "se encontraron los rechazos de la nube");
const ejemplo = (t) => t.replace(/%:%/, "amount:1").replace(/%/g, "txns");
for (const crudo of crudos) {
  const texto = ejemplo(crudo);
  const mensaje = syncErrorMessage({ code: "P0001", message: texto });
  assert.notEqual(mensaje, texto, `«${texto}» llega crudo`);
  assert.match(mensaje, /^[A-ZÁÉÍÓÚÑ¿«][^]*[a-záéíóúñ]/, `«${texto}» → «${mensaje}»`);
  assert.doesNotMatch(mensaje.replace(/ \(detalle: .*\)$/, ""), /\b(Invalid|Panel owner|Revision|Snapshot|must)\b/, `«${mensaje}» sigue en inglés`);
}
// El detalle original se conserva para poder reportarlo (no se oculta el error).
assert.match(syncErrorMessage({ message: "Invalid or duplicate record id: 7" }), /detalle: Invalid or duplicate record id: 7\)$/);
assert.equal(syncErrorMessage({ message: "Snapshot no longer available" }), "Esa versión ya no está guardada en la nube.");
console.log(`PASS sprint1 mensajes de la nube: ${crudos.size} rechazos en español`);
