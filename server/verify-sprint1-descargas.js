/**
 * Sprint I (30 dic 2026) · AUD-057 (PF-AUDIT-045) y AUD-059 (PF-AUDIT-067):
 * una sola forma de descargar. El CSV y el Excel ya no sueltan el archivo en la
 * misma vuelta (en iPhone salía vacío): esperan el minuto que ya esperaba el
 * JSON. El CSV lleva BOM, así Excel lee «Sección» y no «SecciÃ³n».
 * Usa un DOM falso: no abre ningún navegador.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const timers = [], revocados = [], blobs = [], clics = [];
globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
globalThis.window = { setTimeout: globalThis.setTimeout };
globalThis.URL.createObjectURL = (blob) => { blobs.push(blob); return `blob:qa/${blobs.length}`; };
globalThis.URL.revokeObjectURL = (url) => revocados.push(url);
globalThis.document = {
  createElement: () => ({ click() { clics.push({ href: this.href, download: this.download }); }, remove() {} }),
  body: { appendChild() {} },
};

const { downloadCsv, rowsToCsv } = await import("../src/csv.js");
const { BOM } = await import("../src/descargar.js");

downloadCsv("mes-QA.csv", rowsToCsv(["Sección", "Método"], [["variable", "Débito"]]));
assert.deepEqual(clics, [{ href: "blob:qa/1", download: "mes-QA.csv" }]);
assert.deepEqual(revocados, [], "no se suelta en la misma vuelta");
assert.deepEqual(timers.map((t) => t.ms), [60_000], "se suelta al minuto, como el JSON");
timers[0].fn();
assert.deepEqual(revocados, ["blob:qa/1"]);
const bytes = new Uint8Array(await blobs[0].arrayBuffer());
assert.deepEqual([...bytes.slice(0, 3)], [0xef, 0xbb, 0xbf], "el archivo empieza con el BOM UTF-8");
const texto = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
assert.ok(texto.startsWith(BOM + "Sección,Método\n"), "el encabezado queda intacto después del BOM");
assert.equal(blobs[0].type, "text/csv;charset=utf-8");
// Un texto que ya trae BOM no lleva dos.
downloadCsv("otra.csv", BOM + "a\n");
assert.equal(new TextDecoder("utf-8", { ignoreBOM: true }).decode(await blobs[1].arrayBuffer()).lastIndexOf(BOM), 0);
// Un solo sitio suelta enlaces de descarga.
for (const archivo of ["src/csv.js", "src/TusDatos.jsx", "src/downloadBackup.js"]) {
  assert.ok(!readFileSync(new URL(`../${archivo}`, import.meta.url), "utf8").includes("revokeObjectURL"), `${archivo} usa descargar()`);
}
console.log("PASS sprint1 descargas: CSV con BOM y el enlace se suelta al minuto en CSV, Excel y JSON");
