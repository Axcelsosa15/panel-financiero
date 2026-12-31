/**
 * PF-AUDIT-039: en Semana y Día, «Agregar movimiento» guardaba todas las altas
 * de una visita con la hora de cuando se abrió la pantalla. Ahora, si la
 * persona no tocó Hora, un movimiento de hoy lleva la hora del momento de
 * guardar, y la hora se repone tras cada alta. Una hora escrita a mano se
 * guarda tal cual.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { horaParaGuardar, localTime } from "../src/txnCapture.js";

const HOY = "2026-12-30";
const a = (h, m) => new Date(2026, 11, 30, h, m, 0);
let n = 0;

// Se abrió a las 9:00 AM; se guarda a la 1:00 PM y a las 2:00 PM.
const alAbrir = localTime(a(9, 0));
assert.equal(alAbrir, "09:00:00");
assert.equal(horaParaGuardar({ time: alAbrir, horaTocada: false, date: HOY, today: HOY, now: a(13, 0) }), "13:00:00", "primera alta: hora de guardar");
assert.equal(horaParaGuardar({ time: alAbrir, horaTocada: false, date: HOY, today: HOY, now: a(14, 0) }), "14:00:00", "segunda alta: hora de guardar");
n += 2;

// Una hora escrita a mano manda.
assert.equal(horaParaGuardar({ time: "08:15:00", horaTocada: true, date: HOY, today: HOY, now: a(13, 0) }), "08:15:00", "hora a mano");
assert.equal(horaParaGuardar({ time: "", horaTocada: true, date: HOY, today: HOY, now: a(13, 0) }), "", "vaciar la hora a mano la deja vacía");
n += 2;

// Otro día: no se inventa la hora de ahora.
assert.equal(horaParaGuardar({ time: "", horaTocada: false, date: "2026-12-28", today: HOY, now: a(13, 0) }), "", "un día pasado sin hora queda sin hora");
n++;

// El formulario de Semana y Día la usa al guardar y repone la hora tras el alta.
const fuente = readFileSync(new URL("../src/simple/SemanaDia.jsx", import.meta.url), "utf8");
const alta = fuente.slice(fuente.indexOf("function AddForm"), fuente.indexOf("</form>", fuente.indexOf("function AddForm")));
assert.match(alta, /time:\s*horaParaGuardar\(\{[^}]*horaTocada/, "createTxn lee la hora al guardar");
assert.match(alta, /if \(!horaTocada\) setTime\(/, "tras guardar se repone la hora por defecto");
assert.match(alta, /setHoraTocada\(true\)/, "escribir la hora la marca como tocada");
assert.doesNotMatch(alta, /time:\s*time \|\| null/, "ya no se guarda la hora congelada");
n++;

console.log(`PASS fase4 hora al guardar: ${n} casos (hora de guardar, hora a mano, otro día, formulario de Semana y Día)`);
