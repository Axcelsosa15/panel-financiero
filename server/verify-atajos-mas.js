/**
 * Atajos de «Más» (arquitectura de información, cambio F, 19 dic 2026).
 * Cada atajo abre una pantalla que existe, dentro del diseño nuevo, y «Más»
 * los pinta arriba sin quitar Patrimonio ni Herramientas.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ATAJOS } from "../src/simple/atajos.js";
import { isSimpleRoute, simpleRoute } from "../src/simple/routes.js";

const ok = (msg) => console.log("ok ", msg);

assert.deepEqual(ATAJOS.map((a) => a.id), ["liquidez", "fondo", "datos"]);
for (const atajo of ATAJOS) {
  assert.ok(atajo.path, `«${atajo.label}» no tiene ruta`);
  assert.ok(isSimpleRoute(atajo.path), `«${atajo.label}» saca del diseño nuevo (${atajo.path})`);
  assert.ok(simpleRoute(atajo.path), `«${atajo.label}» no abre ninguna pestaña`);
}
assert.equal(ATAJOS.find((a) => a.id === "liquidez").path, "/patrimonio/mapa-financiero");
assert.equal(ATAJOS.find((a) => a.id === "fondo").path, "/metas/resumen");
assert.equal(ATAJOS.find((a) => a.id === "datos").path, "/herramientas/ajustes");
ok("los 3 atajos abren su pantalla de siempre dentro del marco");

const mas = readFileSync(new URL("../src/simple/Mas.jsx", import.meta.url), "utf8");
assert.ok(mas.indexOf("ATAJOS.") < mas.indexOf("IN_MAS.map"), "los atajos van arriba de Patrimonio y Herramientas");
assert.match(mas, /IN_MAS\.map/, "Más sigue listando Patrimonio y Herramientas");
assert.match(mas, /className="s-stack s-mas"/, "Más marca su propia raíz para el CSS de esta área");
ok("Más pinta los atajos arriba y conserva sus listas");

const masCss = readFileSync(new URL("../src/simple/mas.css", import.meta.url), "utf8");
assert.match(masCss, /\.s-mas \.s-mas-item \{[\s\S]*?min-height:\s*44px/, "cada fila de Más debe poder tocarse (44px)");
assert.doesNotMatch(masCss, /s-notif|s-sync|NotificacionesWidget|SyncCard/, "el CSS de Más no toca notificaciones ni sincronización");
ok("Más deja toques de 44px sin tocar Ruta A ni sincronización");

// La tarjeta de sincronización: sus dos acciones miden 44px (sin s-small,
// que las dejaba en 34px) y lo escrito para conectar queda protegido por la
// guardia de borradores, sin retener la contraseña.
const syncCard = readFileSync(new URL("../src/sync/SyncCard.jsx", import.meta.url), "utf8");
const cloudVersions = readFileSync(new URL("../src/sync/CloudVersions.jsx", import.meta.url), "utf8");
assert.doesNotMatch(syncCard, /s-small/, "«Sincronizar ahora» debe medir 44px, no 34px");
assert.doesNotMatch(cloudVersions, /s-small/, "«Volver a esta» debe medir 44px, no 34px");
assert.match(syncCard, /useDraftGuard\(connecting \? Boolean\(url \|\| key\) : entering \? Boolean\(email\) : false\)/, "solo protege el formulario visible; al conectar/entrar libera navegación, sin contraseña");
assert.match(syncCard, /await saveConfig\(url, key\);[\s\S]*?setUrl\(""\);[\s\S]*?setKey\(""\);/, "al conectar limpia únicamente tras guardar");
assert.match(syncCard, /await signIn\(email, password\);[\s\S]*?setPassword\(""\);/, "al entrar limpia la contraseña temporal");
ok("Sincronizar y restaurar versiones a 44px, y el formulario de conexión protegido");

console.log("PASS atajos-mas");
