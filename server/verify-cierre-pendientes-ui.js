/**
 * Toques y letra de Cierre del día y Pendientes.
 * Fija el piso de 44px y 0.8rem en el CSS acotado de esas dos pantallas.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cierreCss = readFileSync(new URL("../src/simple/cierre.css", import.meta.url), "utf8");
const pendientesCss = readFileSync(new URL("../src/simple/pendientes.css", import.meta.url), "utf8");
const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
const organizar = readFileSync(new URL("../src/simple/Organizar.jsx", import.meta.url), "utf8");

assert.match(hoy, /import "\.\/cierre\.css"/, "Cierre debe cargar su CSS acotado");
assert.match(hoy, /s-stack s-narrow s-cierre/, "la vista de Cierre debe llevar la clase s-cierre");
assert.match(organizar, /import "\.\/pendientes\.css"/, "Pendientes debe cargar su CSS acotado");
assert.match(organizar, /s-stack s-narrow s-pendientes/, "la vista de Pendientes debe llevar la clase s-pendientes");

assert.match(cierreCss, /\.s-cierre \.s-chip \{[\s\S]*?min-height:\s*44px/, "los chips de Cierre deben poder tocarse (44px)");
assert.match(cierreCss, /\.s-cierre \.s-eyebrow \{[\s\S]*?font-size:\s*0\.8rem/, "la migaja de Cierre debe leerse (0.8rem)");
assert.match(cierreCss, /\.s-cierre \.s-link-btn,[\s\S]*?min-height:\s*44px/, "Quitar cierre debe poder tocarse (44px)");

assert.match(pendientesCss, /\.s-pendientes \.s-small,[\s\S]*?min-height:\s*44px/, "Asignar debe poder tocarse (44px)");
assert.match(pendientesCss, /\.s-pendientes \.s-icon \{[\s\S]*?width:\s*44px/, "quitar un pendiente debe poder tocarse (44px)");
assert.match(pendientesCss, /\.s-pendientes \.s-icon \{[\s\S]*?height:\s*44px/, "quitar un pendiente debe medir 44px de alto");
assert.match(pendientesCss, /\.s-pendientes \.s-link \{[\s\S]*?min-height:\s*44px/, "«Anotar otro gasto» debe poder tocarse (44px)");
assert.match(pendientesCss, /\.s-pendientes \.s-list-main strong \{[\s\S]*?white-space:\s*normal/, "el nombre del pendiente no debe cortarse");
assert.match(pendientesCss, /\.s-pendientes \.s-pending-actions select \{[\s\S]*?min-height:\s*44px/, "el selector de categoría debe poder tocarse (44px)");

console.log("PASS cierre y pendientes toques y letra");
