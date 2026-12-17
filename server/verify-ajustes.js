/** Pruebas de src/ajustesStats.js (página Ajustes). */
import assert from "node:assert/strict";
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

console.log("PASS ajustes");
