/**
 * Unit checks: alias con nombre de las rutas clásicas (TD22).
 *
 * Cinco rutas no decían lo que abren (el menú las llama Movimientos,
 * Pasivos, Capital, Fondeo y Guía). El alias redirige a la canónica de
 * siempre —como ya hacía `/inversiones` → `/equity`— sin quitar ninguna
 * ruta vieja. Aquí se fija: los 5 alias resuelven (con y sin sufijo), las
 * rutas canónicas y las del modo simple salen intactas, los parecidos que
 * no son alias no se tocan, y ningún alias colisiona con una ruta simple.
 */
import { readFileSync } from "node:fs";
import { CLASSIC_ALIASES, canonicalClassicRoute } from "../src/routeAliases.js";
import { allSimplePaths, isSimpleRoute } from "../src/simple/routes.js";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

// Los 5 alias, exactos y con sufijo (el sufijo se conserva tal cual).
check("alias /movimientos", canonicalClassicRoute("/movimientos"), "/detalle");
check("alias /pasivos", canonicalClassicRoute("/pasivos"), "/deudas");
check("alias /capital", canonicalClassicRoute("/capital"), "/equity");
check("alias /fondeo", canonicalClassicRoute("/fondeo"), "/prop-firms");
check("alias /guia", canonicalClassicRoute("/guia"), "/ayuda");
check("alias con sufijo", canonicalClassicRoute("/pasivos/tarjeta"), "/deudas/tarjeta");
check("alias /guia con sufijo", canonicalClassicRoute("/guia/respaldo"), "/ayuda/respaldo");
check("la tabla tiene los 5 alias", Object.keys(CLASSIC_ALIASES).length, 5);

// Las rutas viejas no se quitan ni cambian: la canónica sale intacta.
for (const ruta of ["/detalle", "/deudas", "/equity", "/prop-firms", "/ayuda"]) {
  check(`canónica intacta ${ruta}`, canonicalClassicRoute(ruta), ruta);
}
for (const ruta of ["/panorama", "/mes", "/cuentas", "/balance", "/cheque", "/presupuesto", "/ajustes", "/mapa-financiero"]) {
  check(`clásica intacta ${ruta}`, canonicalClassicRoute(ruta), ruta);
}

// El precedente `/inversiones` conserva su propio manejo en App: el módulo
// no lo toca.
check("/inversiones intacto", canonicalClassicRoute("/inversiones"), "/inversiones");

// Parecidos que NO son alias: sin el corte exacto o «alias/», no se tocan.
check("/capitales no es alias", canonicalClassicRoute("/capitales"), "/capitales");
check("/guia2 no es alias", canonicalClassicRoute("/guia2"), "/guia2");
check("raíz intacta", canonicalClassicRoute("/"), "/");
check("vacío es raíz", canonicalClassicRoute(""), "/");

// Ningún alias colisiona con el modo simple, y las rutas simples salen
// intactas (la canonicalización corre en el shell clásico, después de
// isSimpleRoute, pero ni por prefijo debe rozarlas).
const simples = allSimplePaths();
for (const alias of Object.keys(CLASSIC_ALIASES)) {
  check(`sin colisión simple ${alias}`, simples.includes(alias), false);
  check(`el alias no es ruta simple ${alias}`, isSimpleRoute(alias), false);
}
for (const ruta of simples) {
  check(`simple intacta ${ruta}`, canonicalClassicRoute(ruta), ruta);
}

// El cableado en App: la canonicalización se aplica al montar (estado
// inicial) y en cada cambio de hash, junto al precedente de /inversiones.
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
check("App importa canonicalClassicRoute", app.includes('from "./routeAliases"'), true);
check("App canonicaliza al montar y al cambiar", (app.match(/canonicalClassicRoute\(/g) || []).length >= 2, true);

if (failures.length) {
  console.error("\nRoute aliases checks failed:");
  for (const line of failures) console.error(`  - ${line}`);
  process.exit(1);
}
console.log("\nAll route aliases checks passed.");
