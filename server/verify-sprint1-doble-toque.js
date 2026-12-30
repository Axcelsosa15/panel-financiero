/**
 * Sprint I (30 dic 2026) · AUD-097: los botones que crean una fila vacía
 * («Agregar ingreso», «+ Agregar a …», chips de sección, «Agregar pago
 * suelto») pasan por useSubmitLock y quedan ocupados mientras guardan, para
 * que un doble toque no cree dos filas. Guardia de código: el clic real lo
 * cubren las pruebas de navegador de CI.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const archivos = ["src/simple/MesPlan.jsx", "src/pages/Mes.jsx", "src/simple/Pasivos.jsx", "src/pages/Deudas.jsx"];
for (const file of archivos) {
  const text = fs.readFileSync(path.join(root, file), "utf8");
  assert.match(text, /useSubmitLock\(\)/, `${file}: usa useSubmitLock`);
  assert.doesNotMatch(text, /onClick=\{\(\) => save\(\(\) => api\.(createTxn|createPayment)\(/, `${file}: ningún «Agregar» guarda sin cerrojo`);
}
// Cada botón que agrega una fila vacía queda deshabilitado mientras guarda.
const mes = fs.readFileSync(path.join(root, "src/simple/MesPlan.jsx"), "utf8");
assert.equal((mes.match(/onClick=\{\(\) => add\([^)]*\)\} disabled=\{addLock\.busy\}/g) || []).length, 3, "MesPlan: los tres «Agregar» quedan ocupados");
const clasico = fs.readFileSync(path.join(root, "src/pages/Mes.jsx"), "utf8");
assert.equal((clasico.match(/disabled=\{addLock\.busy\}\s*\n\s*onClick=\{\(\) => addLock\.run\(\(\) => save\(\(\) => api\.createTxn/g) || []).length, 3, "Mes clásico: los tres «Agregar» quedan ocupados");

console.log("PASS sprint I doble toque: «Agregar» de Mes (nuevo y clásico) y «Agregar pago suelto» con cerrojo y ocupados al guardar");
