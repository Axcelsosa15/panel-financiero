/**
 * Unit checks: la paleta de comandos sigue el sistema del panel.
 *
 * Medido en navegador sobre `main` (390/360/1440px) antes del arreglo:
 * la etiqueta de grupo salía a 12px (bajo el piso de 12.5px que el resto
 * del panel ya respeta) y el ítem seleccionado/hover se pintaba con
 * var(--card) (#FAFBF7) sobre el diálogo blanco: 1.04:1, prácticamente
 * indistinguible. El patrón del sistema para «seleccionado» ya existe en
 * `.nav a.active`: fondo var(--primary-subtle), anillo inset
 * color-mix(var(--primary) 22%) y color var(--primary-hover). Aquí se
 * fija que la paleta usa ese patrón y no vuelve a salirse.
 */
import { readFileSync } from "node:fs";

const failures = [];
function check(name, actual, expected) {
  const ok = Object.is(actual, expected) || JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures.push(`${name}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  else console.log(`ok  ${name}`);
}

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
function regla(selector) {
  const i = css.indexOf(selector);
  if (i < 0) return "";
  const fin = css.indexOf("}", i);
  return css.slice(i, fin < 0 ? undefined : fin);
}
function remEn(rule, prop) {
  const m = rule.match(new RegExp(`${prop}:\\s*([0-9.]+)rem`));
  return m ? Number(m[1]) : null;
}

// Grupo: piso de texto del panel (12.5px = 0.78125rem; se usa 0.8rem).
check("grupo ≥ 0.8rem", (remEn(regla(".cmd-group {"), "font-size") ?? 0) >= 0.8, true);
// Ítem: toque táctil de 44px y pista legible.
check("ítem min-height 44px", regla(".cmd-item {").includes("min-height: 44px"), true);
check("pista ≥ 0.8rem", (remEn(regla(".cmd-item-hint {"), "font-size") ?? 0) >= 0.8, true);
// Seleccionado/hover: el patrón «seleccionado» del sistema (nav activa).
const activo = regla(".cmd-item.is-active {");
check("activo usa --primary-subtle", activo.includes("background: var(--primary-subtle)"), true);
check(
  "activo usa el anillo inset del sistema",
  activo.includes("box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--primary) 22%, transparent)"),
  true,
);
check("activo usa --blue-deep (= --primary-hover)", activo.includes("color: var(--blue-deep)"), true);
// Cerrar: toque de 44px.
check("cerrar 44px", regla(".cmd-close{").includes("min-height:44px"), true);

if (failures.length) {
  console.error(`\n${failures.length} fallo(s):`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("\nverify-paleta-sistema: todo ok");
