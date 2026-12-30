/**
 * Errores visibles (TD5 de TECH_DEBT.md, nivel 4 de madurez).
 *
 * 1) main.jsx envuelve App en ErrorBoundary, y AutoUpdate queda fuera para
 *    poder traer un arreglo aunque una pantalla falle.
 * 2) El texto del detalle es corto y nunca vacío.
 * 3) En src/ no hay `catch {}` mudos: todo catch vacío dice por qué está bien
 *    callar (por ejemplo, save() ya enseñó el error). Un catch mudo nuevo
 *    falla aquí.
 * La prueba de navegador (verify-errores-browser.mjs) rompe una pantalla de
 * verdad y revisa el aviso.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { errorSummary } from "../src/errorSummary.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

const main = read("src/main.jsx");
assert.match(main, /import ErrorBoundary from "\.\/ErrorBoundary\.jsx"/, "main.jsx importa el borde");
assert.match(main, /<ErrorBoundary><App \/><\/ErrorBoundary><AutoUpdate \/>/, "App va dentro del borde y AutoUpdate fuera");

const boundary = read("src/ErrorBoundary.jsx");
for (const needle of ["getDerivedStateFromError", "componentDidCatch", "hashchange", "Volver a intentar", "salidaDelError", "Recargar la app"]) {
  assert.ok(boundary.includes(needle), `ErrorBoundary.jsx tiene ${needle}`);
}
// «Ir a Hoy» (o «Ir a Ajustes» si lo que falló es Hoy) vive en salidaDelError.js (AUD-083).
const salida = read("src/salidaDelError.js");
for (const needle of ["Ir a Hoy", "Ir a Ajustes"]) assert.ok(salida.includes(needle), `salidaDelError.js tiene ${needle}`);

assert.equal(errorSummary(new Error("  falló  ")), "falló");
assert.equal(errorSummary(null), "Error sin mensaje");
assert.equal(errorSummary(new Error("")), "Error sin mensaje");
assert.equal(errorSummary("x".repeat(400)).length, 298);
console.log("ok  borde montado y detalle corto");

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(jsx?|mjs)$/.test(entry.name) ? [full] : [];
  });
}
const mudos = [];
for (const file of walk(path.join(root, "src"))) {
  const lines = fs.readFileSync(file, "utf8").split("\n");
  lines.forEach((line, index) => {
    // `try { … } catch {}` o `catch (e) {}` sin nada adentro. `.catch(() => {})`
    // de promesas es otro patrón y no entra aquí.
    if (/(^|[^.])catch\s*(\([^)]*\))?\s*\{\s*\}/.test(line)) mudos.push(`${path.relative(root, file)}:${index + 1}`);
  });
}
assert.deepEqual(mudos, [], `catch vacío sin explicación: ${mudos.join(", ")}`);
console.log("ok  ningún catch mudo en src/");

console.log("PASS errores visibles");
