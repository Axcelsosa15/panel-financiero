/** Linter y tipos contra main (server/calidad.js): cuenta por archivo y regla, y falla solo si sube. */
import assert from "node:assert/strict";
import path from "node:path";
import { comparar, contarEslint, contarTsc } from "./calidad.js";

const dir = path.resolve("/repo");
const eslint = JSON.stringify([
  { filePath: path.join(dir, "src/a.js"), messages: [
    { ruleId: "no-unused-vars", severity: 2, line: 3, message: "'x' is defined but never used." },
    { ruleId: "no-unused-vars", severity: 2, line: 9, message: "'y' is defined but never used." },
    { ruleId: "no-console", severity: 1, line: 4, message: "aviso: no cuenta" },
  ] },
  { filePath: path.join(dir, "server/b.js"), messages: [{ ruleId: null, severity: 2, line: 1, message: "Parsing error" }] },
  { filePath: path.join(dir, "src/limpio.js"), messages: [] },
]);
const lint = contarEslint(eslint, dir);
assert.deepEqual(Object.keys(lint).sort(), ["server/b.js|parse", "src/a.js|no-unused-vars"]);
assert.equal(lint["src/a.js|no-unused-vars"].length, 2, "los avisos (severity 1) no cuentan");
assert.match(lint["src/a.js|no-unused-vars"][0], /^src\/a\.js:3 no-unused-vars /);
assert.deepEqual(contarEslint("", dir), {});
console.log("ok  cuenta ESLint por archivo y regla");

const tsc = contarTsc([
  "src/a.js(3,5): error TS2339: Property 'x' does not exist on type '{}'.",
  "src/a.js(9,1): error TS2339: Property 'y' does not exist on type '{}'.",
  "src/a.js(12,1): error TS2322: Type 'string' is not assignable to type 'number'.",
  "Found 3 errors in 1 file.",
].join("\n"));
assert.deepEqual(Object.fromEntries(Object.entries(tsc).map(([k, v]) => [k, v.length])), { "src/a.js|TS2339": 2, "src/a.js|TS2322": 1 });
assert.throws(() => contarTsc("error TS2688: Cannot find type definition file for 'node'."), /no pudo revisar/, "si tsc no corre, no cuenta cero");
console.log("ok  cuenta TypeScript por archivo y código, y avisa si no pudo correr");

assert.deepEqual(comparar(tsc, tsc).nuevos, [], "igual que la base: pasa");
const mas = comparar(tsc, { "src/a.js|TS2339": tsc["src/a.js|TS2339"] });
assert.deepEqual(mas.nuevos.map((n) => [n.archivo, n.regla, n.antes, n.ahora]), [["src/a.js", "TS2322", 0, 1]], "un tipo de error nuevo en un archivo con problemas viejos falla");
assert.equal(comparar({ "src/a.js|TS2339": tsc["src/a.js|TS2339"] }, { "src/a.js|TS2339": ["uno"] }).nuevos[0].ahora, 2, "más de la misma regla falla");
const menos = comparar({}, tsc);
assert.deepEqual(menos.nuevos, [], "arreglar lo viejo nunca falla");
assert.deepEqual([menos.totalAhora, menos.totalBase], [0, 3]);
console.log("ok  falla solo si un archivo sube en alguna regla");

console.log("\nPASS calidad");
