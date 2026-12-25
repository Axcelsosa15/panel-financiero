/** Trinquete del chequeo de tipos (server/typecheck.js): cuenta por archivo y falla solo si sube. */
import assert from "node:assert/strict";
import { comparar, contarErrores } from "./typecheck.js";

const salida = [
  "src/a.js(3,5): error TS2339: Property 'x' does not exist on type '{}'.",
  "src/a.js(9,1): error TS2322: Type 'string' is not assignable to type 'number'.",
  "server/b.js(1,1): error TS7006: Parameter 'n' implicitly has an 'any' type.",
  "Found 3 errors in 2 files.",
  "",
].join("\n");
const cuenta = contarErrores(salida);
assert.deepEqual(Object.keys(cuenta).sort(), ["server/b.js", "src/a.js"]);
assert.equal(cuenta["src/a.js"].length, 2);
assert.match(cuenta["src/a.js"][0], /^src\/a\.js:3 TS2339 /);
assert.deepEqual(contarErrores(""), {});
console.log("ok  cuenta los errores por archivo");

assert.deepEqual(comparar(cuenta, { "src/a.js": 2, "server/b.js": 1 }).subio, [], "igual que la base: pasa");
const nuevo = comparar(cuenta, { "src/a.js": 1, "server/b.js": 1 });
assert.equal(nuevo.subio.length, 1);
assert.deepEqual([nuevo.subio[0].archivo, nuevo.subio[0].antes, nuevo.subio[0].ahora], ["src/a.js", 1, 2]);
assert.equal(comparar(cuenta, { "src/a.js": 2 }).subio[0].archivo, "server/b.js", "un archivo limpio que gana un error falla");
const mejor = comparar({ "src/a.js": cuenta["src/a.js"] }, { "src/a.js": 2, "server/b.js": 4, "src/c.js": 1 });
assert.deepEqual(mejor.subio, []);
assert.deepEqual(mejor.bajo.map((b) => [b.archivo, b.ahora]), [["server/b.js", 0], ["src/c.js", 0]], "lo arreglado se avisa, no falla");
console.log("ok  falla solo si un archivo sube");

console.log("\nPASS typecheck");
