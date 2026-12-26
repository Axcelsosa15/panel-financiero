/** Pruebas de src/ajustesStats.js (página Ajustes). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  plainText,
  filterLinkGroups,
  parseHexDraft,
  customizedFields,
  layoutIsDefault,
} from "../src/ajustesStats.js";

assert.equal(plainText("  Próximos "), "proximos");

const groups = [
  { id: "mes", title: "Mes", links: [{ id: "a", label: "Semana 1" }, { id: "b", label: "Presupuesto", hint: "Líneas fijas" }] },
  { id: "deudas", title: "Pasivos", links: [{ id: "c", label: "Pagos del mes" }] },
];
assert.equal(filterLinkGroups(groups, "").linkCount, 3);
assert.equal(filterLinkGroups(null, "x").linkCount, 0);
// Coincide con el nombre de la página: todos sus atajos.
let r = filterLinkGroups(groups, "pasivos");
assert.deepEqual(r.groups.map((g) => g.id), ["deudas"]);
assert.equal(r.linkCount, 1);
// Coincide con un atajo (sin acentos, por la pista): solo ese atajo.
r = filterLinkGroups(groups, "lineas");
assert.deepEqual(r.groups.map((g) => g.links.map((l) => l.id)), [["b"]]);
// "pag" está en un atajo de Pasivos.
r = filterLinkGroups(groups, "PAG");
assert.equal(r.linkCount, 1);
assert.equal(filterLinkGroups(groups, "zzz").groups.length, 0);
// No cambia el original.
assert.equal(groups[0].links.length, 2);

assert.equal(parseHexDraft("#12abef"), "#12ABEF");
assert.equal(parseHexDraft("12abef"), "#12ABEF");
assert.equal(parseHexDraft("#0af"), "#00AAFF");
assert.equal(parseHexDraft("#12ab"), null);
assert.equal(parseHexDraft("#12abeg"), null);
assert.equal(parseHexDraft(""), null);

const base = { primary: "#111111", surface: "#FFFFFF" };
assert.deepEqual(customizedFields(base, { primary: "#222222", surface: "#ffffff" }, ["primary", "surface"]), ["primary"]);
assert.deepEqual(customizedFields(base, null, ["primary"]), []);

assert.equal(layoutIsDefault({}), true);
assert.equal(layoutIsDefault({ workspaceWidth: "fluid", navWidth: 232 }), true);
assert.equal(layoutIsDefault({ workspaceWidth: "focused" }), false);
assert.equal(layoutIsDefault({ navWidth: 260 }), false);

// Toques y letra de Ajustes: atajos, colores y texto de la torre.
const css = readFileSync(new URL("../src/pages/ajustes.css", import.meta.url), "utf8");
assert.match(css, /\.tower\.ajustes-tower \.tower-eyebrow \{ font-size: \.8rem/, "la migaja de Ajustes debe leerse (0.8rem)");
assert.match(css, /\.tower\.ajustes-tower \.palette-swatch-blurb \{ font-size: \.8rem/, "la descripción de paleta debe leerse (0.8rem)");
assert.match(css, /\.tower\.ajustes-tower \.data-link \{[\s\S]*?min-height:\s*44px/, "los atajos de Conexiones deben poder tocarse (44px)");
assert.match(css, /\.tower\.ajustes-tower \.conexiones-open \{[\s\S]*?min-height:\s*44px/, "«Abrir» de Conexiones debe poder tocarse (44px)");
assert.match(css, /\.tower\.ajustes-tower \.token-tweak-controls input\[type="color"\] \{ min-height: 44px; min-width: 44px/, "el selector de color debe poder tocarse (44px)");
assert.match(css, /\.tower\.ajustes-tower \.token-tweak-hex \{ min-height: 44px/, "el hex de color debe poder tocarse (44px)");
assert.match(css, /\.tower\.ajustes-tower \.ajustes-update-action button \{ min-height: 44px/, "Buscar actualizaciones debe poder tocarse (44px)");
assert.match(css, /\.tower\.ajustes-tower \.s-link,[\s\S]*?min-height:\s*44px/, "el enlace de sincronizar en Ajustes debe poder tocarse (44px)");

// «Restablecer colores» descarta los colores a mano: debe confirmar antes.
const ajustesJsx = readFileSync(new URL("../src/pages/Ajustes.jsx", import.meta.url), "utf8");
const resetColorsBody = ajustesJsx.slice(ajustesJsx.indexOf("function resetColors"), ajustesJsx.indexOf("function resetColors") + 900);
assert.match(resetColorsBody, /window\.confirm/, "Restablecer colores debe pedir confirmación antes de descartar la paleta personalizada");
assert.match(resetColorsBody, /changedFields\.length/, "la confirmación debe decir cuántos colores a mano se pierden");

console.log("PASS ajustes");

const { RESET_PHRASE, resetBlocker } = await import("../src/ajustesStats.js");
const local = { supported: true, configured: false, status: { state: "off" }, phrase: RESET_PHRASE };
assert.equal(resetBlocker(local), "");
assert.ok(resetBlocker({ ...local, phrase: "BORRAR" }));
assert.ok(resetBlocker({ ...local, busy: true }));
assert.ok(resetBlocker({ ...local, supported: false }));
for (const state of ["error", "offline", "syncing", "choose", "signed-out", "off"]) {
  assert.ok(resetBlocker({ ...local, configured: true, status: { state } }), state);
}
assert.ok(resetBlocker({ ...local, configured: true, status: { state: "ok" }, online: false }));
assert.equal(resetBlocker({ ...local, configured: true, status: { state: "ok", email: "qa@example.test" } }), "");
console.log("PASS confirmación de reinicio y estados de sincronización");
