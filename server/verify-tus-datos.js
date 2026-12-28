/**
 * Arquitectura de información, cambio E (22 dic 2026): tus datos en un lugar.
 *
 * Descargar, Respaldos e Importar vivían solo en Guía, que suena a ayuda.
 * Ahora salen también en Ajustes › Datos y respaldo (la sección que armó #213,
 * junto a la sincronización). Regla del dueño: no se quita nada, así que Guía
 * los conserva. Empezar de cero vive solo en Ajustes › Zona de riesgo
 * (ResetHousehold, reinicio protegido) y Guía enlaza ahí.
 *
 * Lo que comprueba esta prueba:
 *  - Ajustes y Guía pintan la MISMA pieza (src/TusDatos.jsx): una sola copia
 *    de los botones que reemplazan datos y de sus confirmaciones.
 *  - La pieza no trae un segundo «Empezar de cero»: ese es de la Zona de riesgo.
 *  - Los dos muestran Descargar Excel, Descargar JSON, Respaldos e Importar.
 *  - El atajo «Tus datos» de Más abre Ajustes.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

const ok = (msg) => console.log("ok ", msg);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

globalThis.localStorage = globalThis.localStorage || {
  getItem(k) { return this[k] ?? null; },
  setItem(k, v) { this[k] = String(v); },
  removeItem(k) { delete this[k]; },
};

// 1. Una sola pieza, pintada en los dos sitios.
const ajustes = read("src/pages/Ajustes.jsx");
const ayuda = read("src/pages/Ayuda.jsx");
const pieza = read("src/TusDatos.jsx");
for (const [name, src] of [["Ajustes", ajustes], ["Guía", ayuda]]) {
  assert.match(src, /import TusDatos from "\.\.\/TusDatos"/, `${name} importa TusDatos`);
  assert.match(src, /<TusDatos state=\{state\} save=\{save\}/, `${name} pinta TusDatos con state y save`);
}
ok("Ajustes y Guía pintan la misma pieza de tus datos");

for (const call of ["importModel", "restoreBackup", "restoreBackupCopy", "discardBackup", "storageStatus", "requestPersistentStorage"]) {
  assert.ok(pieza.includes(`api.${call}`), `TusDatos usa api.${call}`);
  assert.ok(!ayuda.includes(`api.${call}`), `Guía ya no tiene su propia copia de api.${call}`);
  assert.ok(!ajustes.includes(`api.${call}`), `Ajustes no tiene una segunda copia de api.${call}`);
}
for (const confirmKind of ["import", "restore"]) {
  assert.match(pieza, new RegExp(`confirmText\\("${confirmKind}"\\)`), `la confirmación «${confirmKind}» sigue en la pieza`);
}
ok("importar y restaurar tienen una sola copia, con sus confirmaciones");

// 2. Empezar de cero: solo en la Zona de riesgo.
assert.ok(!pieza.includes("api.resetToSeed"), "TusDatos no reinicia el hogar: eso es de la Zona de riesgo");
assert.ok(!ayuda.includes("api.resetToSeed"), "Guía no reinicia el hogar");
assert.match(ajustes, /<ResetHousehold save=\{save\}\/>/, "Ajustes conserva la Zona de riesgo");
assert.match(ayuda, /resetHref=\{inFrame \? "#\/herramientas\/ajustes#zona-de-riesgo" : "#\/ajustes#zona-de-riesgo"\}/, "Guía enlaza Empezar de cero a la Zona de riesgo");
ok("Empezar de cero vive solo en Ajustes › Zona de riesgo y Guía enlaza ahí");

// La pieza vive en src/, no en src/pages/: sus import() dinámicos tienen que
// salir de ahí (el de Excel rompió el build la primera vez).
for (const [, rel] of pieza.matchAll(/import\("(\.[^"]+)"\)/g)) {
  assert.ok(existsSync(new URL(`../src/${rel}`, import.meta.url)), `el import dinámico ${rel} existe`);
}
ok("los import() dinámicos de Tus datos apuntan a archivos que existen");

// 3. Dentro de «Datos y respaldo», junto a la sincronización.
const seccion = ajustes.indexOf('id="ajustes-datos"');
assert.ok(seccion > 0, "Ajustes tiene la sección #ajustes-datos");
const sync = ajustes.indexOf("Sincronizar móvil y computadora", seccion);
const pintada = ajustes.indexOf("<TusDatos", seccion);
assert.ok(sync > seccion && pintada > sync, "Tus datos va dentro de Datos y respaldo, después de sincronizar");
assert.ok(pintada < ajustes.indexOf('id="ajustes-apariencia"'), "y antes de Apariencia");
assert.match(ayuda, /#\/ajustes#ajustes-datos/, "Guía enlaza a Ajustes › Datos y respaldo");
ok("Ajustes › Datos y respaldo tiene tus datos junto a la sincronización y Guía enlaza ahí");

const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: "custom" });
try {
  const { clientApi } = await server.ssrLoadModule("/src/clientStore.js");
  const TusDatos = (await server.ssrLoadModule("/src/TusDatos.jsx")).default;
  const { ATAJOS } = await server.ssrLoadModule("/src/simple/atajos.js");
  const state = await clientApi.state();
  const save = () => {};

  // 4. Lo que se ve: los mismos botones y secciones de siempre.
  const html = renderToString(createElement(TusDatos, { state, save }));
  for (const text of ["Descargar Excel", "Descargar JSON", "Respaldos", "Importar JSON", "Reemplazar todo", "Importar", "Almacenamiento de este navegador"]) {
    assert.ok(html.includes(text), `Tus datos muestra «${text}»`);
  }
  assert.match(html, /id="respaldos"/);
  assert.match(html, /id="importar"/);
  assert.match(html, /id="almacen-navegador"/);
  assert.match(html, /tus-datos-almacen-estado/);
  assert.match(html, /tus-datos-almacen-uso/);
  assert.match(html, /tus-datos-almacen-accion/);
  assert.match(html, /class="tus-datos"/);
  assert.doesNotMatch(html, /Empezar de cero/, "sin resetHref no hay enlace de reinicio (Ajustes ya tiene la zona)");
  ok("Tus datos muestra descargar, respaldos e importar");

  // 5. El atajo de Más.
  const datos = ATAJOS.find((a) => a.id === "datos");
  assert.equal(datos.path, "/herramientas/ajustes");
  assert.match(datos.hint, /Ajustes/);
  ok("el atajo «Tus datos» de Más abre Ajustes");
} finally {
  await server.close();
}
console.log("PASS tus-datos");
