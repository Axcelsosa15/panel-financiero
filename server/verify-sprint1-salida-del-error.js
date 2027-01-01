/**
 * Sprint I (30 dic 2026) · AUD-083 (parte de PF-AUDIT-043): si lo que falla al
 * pintarse es Hoy, la pantalla de error ya no ofrece «Ir a Hoy» (volvía a la
 * misma pantalla rota y, en el iPhone instalado, no había otra salida). Ofrece
 * Ajustes, donde está «Tus datos › Descargar JSON».
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { salidaDelError } from "../src/salidaDelError.js";

for (const hash of ["", "#", "#/", "#/hoy", "#/hoy/", "#/hoy?anotar=1", "#/hoy/movimientos", "#/hoy#mov-10", "#/anotar?monto=12"]) {
  assert.deepEqual(salidaDelError(hash), { label: "Ir a Ajustes", hash: "#/ajustes" }, `desde «${hash}»`);
}
for (const hash of ["#/plan", "#/ajustes", "#/deudas", "#/hoyx", "#/metas?x=1"]) {
  assert.deepEqual(salidaDelError(hash), { label: "Ir a Hoy", hash: "#/hoy" }, `desde «${hash}»`);
}
const boundary = fs.readFileSync(new URL("../src/ErrorBoundary.jsx", import.meta.url), "utf8");
assert.match(boundary, /salidaDelError\(window\.location\.hash\)/, "el borde usa la salida según la pantalla que falló");
assert.doesNotMatch(boundary, /window\.location\.hash = "#\/hoy"/, "ya no manda siempre a Hoy");
console.log("PASS sprint1 salida del error: desde Hoy lleva a Ajustes");
