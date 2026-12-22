/**
 * Arquitectura de información, cambio E (22 dic 2026): tus datos en un lugar.
 *
 * Respaldo, Descargar, Importar y Empezar de cero vivían solo en Guía, que
 * suena a ayuda. Ahora salen también en Ajustes › Tus datos, junto a la
 * sincronización. Regla del dueño: no se quita nada, así que Guía los conserva.
 *
 * Lo que comprueba esta prueba:
 *  - Ajustes y Guía pintan la MISMA pieza (src/TusDatos.jsx): una sola copia
 *    de los botones que reemplazan datos y de sus confirmaciones.
 *  - Los dos muestran Descargar Excel, Descargar JSON, Respaldos e Importar.
 *  - Guía ya no tiene su propia copia de importar/empezar de cero.
 *  - El atajo «Tus datos» de Más abre Ajustes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  assert.match(src, /<TusDatos state=\{state\} save=\{save\}\/>/, `${name} pinta TusDatos con state y save`);
}
ok("Ajustes y Guía pintan la misma pieza de tus datos");

for (const call of ["importModel", "resetToSeed", "restoreBackup", "restoreBackupCopy", "discardBackup"]) {
  assert.ok(pieza.includes(`api.${call}`), `TusDatos usa api.${call}`);
  assert.ok(!ayuda.includes(`api.${call}`), `Guía ya no tiene su propia copia de api.${call}`);
  assert.ok(!ajustes.includes(`api.${call}`), `Ajustes no tiene una segunda copia de api.${call}`);
}
for (const confirmKind of ["import", "reset", "restore"]) {
  assert.match(pieza, new RegExp(`confirmText\\("${confirmKind}"\\)`), `la confirmación «${confirmKind}» sigue en la pieza`);
}
ok("los botones que reemplazan datos tienen una sola copia, con sus confirmaciones");

// La pieza vive en src/, no en src/pages/: sus import() dinámicos tienen que
// salir de ahí (el de Excel rompió el build la primera vez).
import { existsSync } from "node:fs";
for (const [, rel] of pieza.matchAll(/import\("(\.[^"]+)"\)/g)) {
  assert.ok(existsSync(new URL(`../src/${rel}`, import.meta.url)), `el import dinámico ${rel} existe`);
}
ok("los import() dinámicos de Tus datos apuntan a archivos que existen");

// 2. Tus datos está junto a la sincronización, antes que Conexiones.
const seccion = ajustes.indexOf('id="tus-datos"');
assert.ok(seccion > 0, "Ajustes tiene la sección #tus-datos");
const sync = ajustes.indexOf("Sincronizar móvil y computadora", seccion);
assert.ok(sync > seccion && sync < ajustes.indexOf("<TusDatos", seccion), "el enlace de sincronizar va dentro de Tus datos");
assert.ok(seccion < ajustes.indexOf('<h2 id="conexiones">'), "Tus datos va antes que Conexiones");
assert.match(ayuda, /href="#\/ajustes#tus-datos"/, "Guía enlaza a Ajustes › Tus datos");
ok("Ajustes › Tus datos queda junto a la sincronización y Guía enlaza ahí");

const server = await createServer({ optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false }, appType: "custom" });
try {
  const { clientApi } = await server.ssrLoadModule("/src/clientStore.js");
  const TusDatos = (await server.ssrLoadModule("/src/TusDatos.jsx")).default;
  const { ATAJOS } = await server.ssrLoadModule("/src/simple/atajos.js");
  const state = await clientApi.state();
  const save = () => {};

  // 3. Lo que se ve: los mismos botones y secciones de siempre.
  const html = renderToString(createElement(TusDatos, { state, save }));
  for (const text of ["Descargar Excel", "Descargar JSON", "Respaldos", "Importar JSON", "Reemplazar todo", "Importar"]) {
    assert.ok(html.includes(text), `Tus datos muestra «${text}»`);
  }
  assert.match(html, /id="respaldos"/);
  assert.match(html, /id="importar"/);
  assert.match(html, /class="tus-datos"/);
  ok("Tus datos muestra descargar, respaldos e importar");

  // 4. El atajo de Más.
  const datos = ATAJOS.find((a) => a.id === "datos");
  assert.equal(datos.path, "/herramientas/ajustes");
  assert.match(datos.hint, /Ajustes/);
  ok("el atajo «Tus datos» de Más abre Ajustes");
} finally {
  await server.close();
}
console.log("PASS tus-datos");
