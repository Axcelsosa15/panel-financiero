/**
 * Contraste medido (ronda estados vacío / contraste, dic 2026).
 *
 * Auditoría en 390/360px sobre las 53 rutas: el texto normal ya pasaba,
 * pero el placeholder (gris del navegador a .85) quedaba en 4.31:1 sobre el
 * fondo editable, los botones deshabilitados entre 1.8:1 y 4.49:1, la
 * flecha is-off en 2.16:1 y el separador del shell en 2.88:1. WCAG exime
 * componentes inactivos, pero un botón que no se lee tampoco comunica por
 * qué está apagado. Esta prueba fija el suelo: placeholder ≥4.5:1 y
 * deshabilitados con opacidad suficiente para leerse (≥3:1 compuesto).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrastRatio } from "../src/colorPalettes.js";

const css = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const design = css("src/designSystem.css");
const simple = css("src/simple/simple.css");
const styles = css("src/styles.css");

// Placeholder: color propio con opacidad 1, no el gris del navegador.
assert.match(design, /input::placeholder, textarea::placeholder \{ color: var\(--text-secondary\); opacity: 1; \}/);
assert.match(simple, /\.simple input::placeholder, \.simple textarea::placeholder \{ color: var\(--s-muted\); opacity: 1; \}/);
// --text-secondary sobre editable/blanco y --s-muted sobre blanco/fondo simple.
for (const [fg, bg] of [["#526174", "#FFF7E0"], ["#526174", "#FFFFFF"], ["#5a635e", "#ffffff"], ["#5a635e", "#f3f4ef"], ["#58615b", "#ffffff"], ["#58615b", "#eef0e8"], ["#2f5446", "#eef0e8"]]) {
  assert.ok(contrastRatio(fg, bg) >= 4.5, `placeholder ${fg} sobre ${bg}: ${contrastRatio(fg, bg).toFixed(2)}:1 < 4.5:1`);
}

// Opacidades de deshabilitado: suelo por archivo, sin volver a .45/.35/.3.
function opacityOf(source, selector) {
  const at = source.indexOf(selector);
  assert.ok(at >= 0, `no existe ${selector}`);
  const match = source.slice(at, at + 220).match(/opacity: ([\d.]+)/);
  assert.ok(match, `${selector} sin opacity`);
  return Number(match[1]);
}
assert.ok(opacityOf(simple, ".s-chip:disabled") >= 0.65, "s-primary/s-ghost/s-chip deshabilitados muy tenues");
assert.ok(opacityOf(simple, ".s-icon:disabled") >= 0.6, "s-icon deshabilitado muy tenue");
assert.ok(opacityOf(simple, ".simple .s-icon-btn.is-off") >= 0.6, "flecha is-off muy tenue");
assert.ok(opacityOf(styles, "\nbutton:disabled {") >= 0.75, "button:disabled clásico muy tenue");
assert.ok(opacityOf(styles, ".cuentas-tower .add-form button:disabled") >= 0.7, "add-form deshabilitado muy tenue");

// Aviso tras guardar: «Cerrar» es lima con tinta lima. La regla necesita
// ganarle a `.simple button { color: inherit }`; sin el prefijo quedaba
// blanco sobre lima (1.22:1 medido en Hoy, dic 2026).
assert.match(simple, /\.simple \.s-undo \.s-ghost \{[^}]*color: var\(--s-lime-ink\); min-height: 44px; \}/);
assert.ok(contrastRatio("#3b5113", "#e1efb0") >= 4.5, "Cerrar sobre lima < 4.5:1");

// Separador del shell: muted pleno, no la mezcla al 55% que daba 2.88:1.
assert.match(styles, /\.shell-sep \{\n  color: var\(--muted\);/);
assert.ok(contrastRatio("#526174", "#FFFFFF") >= 4.5);

console.log("Contraste: placeholder ≥4.5:1 y deshabilitados legibles. OK");
