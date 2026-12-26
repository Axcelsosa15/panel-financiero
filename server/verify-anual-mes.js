/**
 * Toques y letra de Resumen anual y Mes clásico.
 * El CSS vive en archivos de página para no chocar con otras rondas.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const anualCss = readFileSync(new URL("../src/pages/anual.css", import.meta.url), "utf8");
const mesCss = readFileSync(new URL("../src/pages/mes.css", import.meta.url), "utf8");
const anualJsx = readFileSync(new URL("../src/pages/Anual.jsx", import.meta.url), "utf8");
const mesJsx = readFileSync(new URL("../src/pages/Mes.jsx", import.meta.url), "utf8");

assert.match(anualJsx, /import "\.\/anual\.css"/, "Anual debe cargar su CSS de torre");
assert.match(mesJsx, /import "\.\/mes\.css"/, "Mes debe cargar su CSS de torre");

assert.match(anualCss, /main\.anual-tower \.tower-eyebrow \{ font-size: \.8rem/, "la migaja de Anual debe leerse (0.8rem)");
assert.match(anualCss, /main\.anual-tower \.anual-badge \{ font-size: \.8rem/, "la etiqueta «Este mes» debe leerse (0.8rem)");
assert.match(anualCss, /main\.anual-tower th,[\s\S]*?font-size: \.8rem/, "los encabezados de Anual deben leerse (0.8rem)");
assert.match(anualCss, /main\.anual-tower \.chart \.tick \{ font-size: \.8rem/, "las marcas de la gráfica anual deben leerse (0.8rem)");
assert.match(anualCss, /main\.anual-tower \.pw-jump,[\s\S]*?min-height:\s*44px/, "«Ir a panel» de Anual debe poder tocarse (44px)");
assert.match(anualCss, /main\.anual-tower td\.name a \{[\s\S]*?min-height:\s*44px/, "los meses de Anual deben poder tocarse (44px)");
assert.match(anualCss, /main\.anual-tower \.pw-control-top button \{[\s\S]*?min-width:\s*44px/, "reordenar paneles de Anual debe poder tocarse (44px)");

assert.match(mesCss, /main\.mes-tower \.tower-eyebrow \{ font-size: \.8rem/, "la migaja de Mes debe leerse (0.8rem)");
assert.match(mesCss, /main\.mes-tower kbd\.kbd \{ font-size: \.8rem/, "el atajo de búsqueda de Mes debe leerse (0.8rem)");
assert.match(mesCss, /main\.mes-tower \.txn-workspace \.txn-field-label \{ font-size: \.8rem/, "las etiquetas de movimiento deben leerse (0.8rem)");
assert.match(mesCss, /main\.mes-tower \.tw-count,[\s\S]*?font-size: \.8rem/, "el conteo de columnas y encabezados de Mes deben leerse (0.8rem)");
assert.match(mesCss, /main\.mes-tower \.tw-table tbody td::before \{ font-size: \.8rem/, "las etiquetas de tarjeta de Mes deben leerse (0.8rem)");
assert.match(mesCss, /main\.mes-tower \.ledger-week-link,[\s\S]*?min-height:\s*44px/, "las semanas de Mes deben poder tocarse (44px)");
assert.match(mesCss, /main\.mes-tower \.chip,[\s\S]*?min-height:\s*44px/, "los filtros de Mes deben poder tocarse (44px)");
assert.match(mesCss, /main\.mes-tower \.week-add \.ghost,[\s\S]*?min-height:\s*44px/, "Agregar sección en Mes debe poder tocarse (44px)");
assert.match(mesCss, /main\.mes-tower \.pay-box a,[\s\S]*?min-width:\s*44px/, "el enlace Próximos de Mes debe poder tocarse (44px)");
assert.match(mesCss, /main\.mes-tower \.check,[\s\S]*?min-height:\s*44px/, "las casillas de Mes deben poder tocarse (44px)");
assert.match(mesCss, /main\.mes-tower \.txn-select \{[\s\S]*?min-width:\s*44px/, "seleccionar un movimiento debe poder tocarse (44px)");
assert.match(mesCss, /main\.mes-tower \.txn-workspace-actions \{[\s\S]*?flex-wrap:\s*nowrap/, "las acciones de la fila de Mes deben quedarse en una línea");
assert.match(mesCss, /main\.mes-tower \.tw-order button \{[\s\S]*?min-width:\s*44px/, "reordenar columnas de Mes debe poder tocarse (44px)");
assert.match(mesCss, /main\.mes-tower \.txn \{ contain-intrinsic-size:\s*auto 146px/, "la estimación de alto de fila de Mes debe seguir el toque de 44px");
assert.match(mesCss, /main\.mes-tower \.txn \{ contain-intrinsic-size:\s*auto 443px/, "en el teléfono la estimación de fila de Mes debe seguir el toque de 44px");

console.log("PASS anual-mes");
