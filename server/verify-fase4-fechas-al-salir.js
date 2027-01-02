/**
 * PF-AUDIT-041: varias fechas y horas usaban el dato guardado como valor y
 * guardaban en cada `onChange`. Al teclear el año, cada segmento lanzaba un
 * guardado, un paso de Deshacer y una subida, con «Fecha no válida» falsos o
 * años intermedios como 0202 guardados de verdad. Ahora esos campos usan un
 * borrador que se guarda una vez al salir o con Enter (DateEdit, TimeEdit).
 * Esta prueba exige que ningún campo de fecha u hora guarde en cada tecla.
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const raiz = path.join(path.dirname(new URL(import.meta.url).pathname), "..", "src");
const enCadaTecla = [];
let campos = 0;
(function recorrer(dir) {
  for (const nombre of readdirSync(dir)) {
    const ruta = path.join(dir, nombre);
    if (statSync(ruta).isDirectory()) { recorrer(ruta); continue; }
    if (!nombre.endsWith(".jsx")) continue;
    const texto = readFileSync(ruta, "utf8");
    const etiqueta = /<input\b(?:[^>]|=>)*?type="(date|time)"(?:[^>]|=>)*?\/>/g;
    let m;
    while ((m = etiqueta.exec(texto))) {
      campos += 1;
      const onChange = /onChange=\{([\s\S]*?)\}\s*(?:\/>|[a-zA-Z-]+=)/.exec(m[0]);
      // Un cambio que solo toca el estado del formulario está bien; guardar en cada tecla, no.
      if (onChange && onChange[1].includes("=>") && /\b(patch|save|cambiar|api\.\w+)\(/.test(onChange[1])) {
        enCadaTecla.push(`${path.relative(raiz, ruta)}:${texto.slice(0, m.index).split("\n").length}`);
      }
    }
  }
})(raiz);
assert.deepEqual(enCadaTecla, [], `fechas u horas que guardan en cada tecla: ${enCadaTecla.join(", ")}`);

// Los campos de la auditoría usan el borrador.
const usa = (rel, patron, que) => assert.match(readFileSync(path.join(raiz, rel), "utf8"), patron, `${rel}: ${que}`);
usa("simple/Futuro.jsx", /<DateEdit[^>]*label="Fecha" required=\{false\}/, "fecha del previsto");
usa("simple/Futuro.jsx", /<TimeEdit[^>]*label="Hora prevista"/, "hora del previsto");
usa("simple/Pasivos.jsx", /<DateEdit[^>]*Fecha límite de oferta/, "fecha límite de oferta");
usa("simple/Pasivos.jsx", /<DateEdit[^>]*Fecha del pago suelto/, "fecha del pago suelto");
usa("simple/TxnEdit.jsx", /<TimeEdit[^>]*label="Hora"/, "hora del movimiento");
usa("simple/MesPlan.jsx", /<TimeEdit[^>]*label="Hora"/, "hora en Plan del mes");
usa("pages/Dia.jsx", /<TimeEdit[^>]*label="Hora"/, "hora en Día");
usa("pages/PropFirms.jsx", /<DateEdit[^>]*Fecha de compra/, "fecha de compra en Fondeo");
usa("pages/PropFirms.jsx", /<DateEdit[^>]*Fecha de pago/, "fecha de pago en Fondeo");

// TimeEdit guarda al salir o con Enter, como DateEdit, y vaciarla guarda «sin hora».
const ui = readFileSync(path.join(raiz, "ui.jsx"), "utf8");
const timeEdit = ui.slice(ui.indexOf("export function TimeEdit"), ui.indexOf("function measureChartNode"));
assert.match(timeEdit, /useInlineDraft\(shown,onSave,next=>\(\{value:next\|\|null\}\),getDraftIdentity\)/, "vaciar guarda null");
assert.match(timeEdit, /onChange=\{event=>change\(event\.target\.value\)\} onBlur=\{commit\}/, "teclear solo cambia el borrador; salir guarda");
assert.match(timeEdit, /type="time" step="1"/);

console.log(`PASS fase4 fechas al salir: ${campos} campos de fecha u hora revisados; ninguno guarda en cada tecla`);
