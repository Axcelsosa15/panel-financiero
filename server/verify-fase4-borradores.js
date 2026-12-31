/**
 * PF-AUDIT-109: la actualización automática solo espera si un formulario avisa
 * de su borrador (`useDraftGuard`) o si un campo sigue enfocado. Once
 * formularios en línea (Capital, Retos, Reglas, Horario de cierre, crear deuda
 * en Pasivos y Deudas, Fondeo rápido, Prop firms, comparar saldo) no avisaban:
 * con el foco fuera, la recarga borraba lo escrito. Esta prueba exige que todo
 * archivo con un formulario avise de su borrador, salvo una lista justificada.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const raiz = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "src");
const archivos = [];
(function recorrer(dir) {
  for (const nombre of readdirSync(dir)) {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) recorrer(ruta);
    else if (nombre.endsWith(".jsx")) archivos.push(ruta);
  }
})(raiz);

// Sin texto libre que perder, o con su propia protección.
const EXCEPCIONES = new Map([
  ["sync/LoginPage.jsx", "el acceso no es un borrador del hogar y la recarga no lo ofrece sin sesión"],
  ["pages/ResetHousehold.jsx", "la frase de confirmación se vuelve a escribir a propósito"],
  ["pages/Mes.jsx", "crear mes: solo mes y año, con hoy por defecto"],
  ["simple/MesPlan.jsx", "crear mes: solo mes y año, con hoy por defecto"],
]);

const sinAviso = [];
for (const ruta of archivos) {
  const texto = readFileSync(ruta, "utf8");
  if (!/onSubmit|<form/.test(texto)) continue;
  const rel = path.relative(raiz, ruta).split(path.sep).join("/");
  if (EXCEPCIONES.has(rel)) continue;
  if (!/useDraftGuard\(|setDraft\(/.test(texto)) sinAviso.push(rel);
}
assert.deepEqual(sinAviso, [], `formularios sin aviso de borrador: ${sinAviso.join(", ")}`);

// Los once de la auditoría avisan, y con lo que se escribe en ellos.
const esperado = {
  "pages/Equity.jsx": /useDraftGuard\(Boolean\(accountName\.trim\(\) \|\| name\.trim\(\) \|\| currentValue\.trim\(\)[^;]*goalName\.trim\(\)[^;]*savingName\.trim\(\)/,
  "simple/Retos.jsx": /useDraftGuard\(retoEscrito \|\| Boolean\(want\.nombre\.trim\(\)/,
  "simple/Reglas.jsx": /useDraftGuard\(Boolean\(texto\.trim\(\)\)/,
  "pages/HorarioCierre.jsx": /useDraftGuard\(\(cambio && !cambioExterno\)/,
  "simple/Pasivos.jsx": /useDraftGuard\(Boolean\(adding && name\.trim\(\)\)/,
  "pages/Deudas.jsx": /useDraftGuard\(Boolean\(adding && name\.trim\(\)\)/,
  "simple/FondeoRapido.jsx": /useDraftGuard\(Boolean\(String\(amount\)\.trim\(\) \|\| firma\.trim\(\)/,
  "pages/PropFirms.jsx": /useDraftGuard\(Boolean\(firmName\.trim\(\) \|\| label\.trim\(\)/,
  "simple/BankStatementCheck.jsx": /useDraftGuard\(Boolean\(open&&draft/,
};
for (const [rel, patron] of Object.entries(esperado)) {
  assert.match(readFileSync(path.join(raiz, rel), "utf8"), patron, `${rel} avisa de lo escrito`);
}

// La actualización automática mira ese registro antes de recargar.
const auto = readFileSync(path.join(raiz, "AutoUpdate.jsx"), "utf8");
assert.match(auto, /hasUnsaved\(\)/, "AutoUpdate consulta los borradores");

console.log(`PASS fase4 borradores: ${archivos.length} pantallas revisadas; todo formulario con texto avisa de su borrador (${EXCEPCIONES.size} excepciones justificadas)`);
