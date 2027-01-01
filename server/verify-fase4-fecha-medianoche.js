/**
 * PF-AUDIT-039 (resto): en Semana, con «Agregar movimiento» a medio llenar
 * pasada la medianoche, el alta se guardaba con la fecha de ayer y la hora
 * de cuando se abrió el formulario. Ahora la fecha que el formulario puso por
 * ser «hoy» sigue al reloj si la persona no la cambió y el día nuevo cae en
 * la misma semana; una fecha elegida a mano se guarda tal cual.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fechaParaGuardar, horaParaGuardar } from "../src/txnCapture.js";

const AYER = "2026-12-30";
const pasada = new Date(2026, 11, 31, 0, 5, 0); // 12:05 AM del 31
const misma = (iso) => iso >= "2026-12-28" && iso <= "2027-01-03";
let n = 0;

// Abierto ayer a las 11:50 PM, guardado a las 12:05 AM sin tocar la fecha.
const fecha = fechaParaGuardar({ date: AYER, fechaTocada: false, hoyAlAbrir: AYER, now: pasada, cabe: misma });
assert.equal(fecha, "2026-12-31", "la fecha de «hoy» pasa al día nuevo");
assert.equal(horaParaGuardar({ time: "23:50:00", horaTocada: false, date: fecha, today: "2026-12-31", now: pasada }), "00:05:00", "y lleva la hora de guardar");
n += 2;

// Fecha elegida a mano: manda, aunque sea la de ayer.
assert.equal(fechaParaGuardar({ date: AYER, fechaTocada: true, hoyAlAbrir: AYER, now: pasada, cabe: misma }), AYER, "fecha a mano");
n++;

// El formulario no puso «hoy» (semana pasada, empieza en su primer día): no se mueve.
assert.equal(fechaParaGuardar({ date: "2026-12-21", fechaTocada: false, hoyAlAbrir: "", now: pasada, cabe: misma }), "2026-12-21", "fecha por defecto que no era hoy");
n++;

// El día nuevo ya es de otra semana: se queda la fecha que se ve.
assert.equal(fechaParaGuardar({ date: "2026-12-27", fechaTocada: false, hoyAlAbrir: "2026-12-27", now: new Date(2026, 11, 28, 0, 5), cabe: (iso) => iso <= "2026-12-27" }), "2026-12-27", "no salta a otra semana");
n++;

// Mismo día: nada cambia.
assert.equal(fechaParaGuardar({ date: AYER, fechaTocada: false, hoyAlAbrir: AYER, now: new Date(2026, 11, 30, 22, 0), cabe: misma }), AYER, "antes de medianoche");
n++;

// El formulario de Semana y Día la usa al guardar y marca la fecha tocada.
const fuente = readFileSync(new URL("../src/simple/SemanaDia.jsx", import.meta.url), "utf8");
const alta = fuente.slice(fuente.indexOf("function AddForm"), fuente.indexOf("</form>", fuente.indexOf("function AddForm")));
assert.match(alta, /fechaParaGuardar\(\{[^}]*fechaTocada/, "createTxn lee la fecha al guardar");
assert.match(alta, /date:\s*fechaAlta/, "el alta usa esa fecha");
assert.match(alta, /setFechaTocada\(true\)/, "elegir la fecha la marca como tocada");
assert.doesNotMatch(alta, /date:\s*\(fixedDate \|\| date\)/, "ya no se guarda la fecha congelada");
n++;

console.log(`PASS fase4 fecha a medianoche: ${n} casos (día nuevo, fecha a mano, no era hoy, otra semana, mismo día, formulario)`);
