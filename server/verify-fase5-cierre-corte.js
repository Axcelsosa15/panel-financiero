/**
 * PF-AUDIT-062: Hoy › Cierre propone el día anterior antes de las 5:00 AM y
 * el día de hoy después. Si la pantalla queda abierta al pasar el corte, el
 * día propuesto cambia solo, mientras la persona no haya escogido uno a mano.
 * Un día escogido a mano o llegado por enlace se respeta.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cierreDiaPropuesto } from "../src/simple/cierreDia.js";

const today = "2026-12-31";
const dosAM = new Date(2026, 11, 31, 2, 0);
const nueveAM = new Date(2026, 11, 31, 9, 0);

assert.equal(cierreDiaPropuesto({ today, now: dosAM }), "2026-12-30", "a las 2 AM propone ayer");
assert.equal(cierreDiaPropuesto({ today, now: nueveAM }), "2026-12-31", "a las 9 AM, sin escoger nada, propone hoy");
assert.equal(cierreDiaPropuesto({ today, now: nueveAM, elegido: "2026-12-30" }), "2026-12-30", "lo escogido a mano se respeta");
assert.equal(cierreDiaPropuesto({ today, now: nueveAM, initialDay: "2026-12-28" }), "2026-12-28", "el día del enlace se respeta");

// La pantalla recalcula con el reloj, no solo al montarse.
const hoy = readFileSync(new URL("../src/simple/Hoy.jsx", import.meta.url), "utf8");
const cierre = hoy.slice(hoy.indexOf("function Cierre("), hoy.indexOf("function Cierre(") + 2500);
assert.match(cierre, /cierreDiaPropuesto\(/, "Cierre usa cierreDiaPropuesto");
assert.match(cierre, /setInterval\(/, "Cierre vuelve a mirar el reloj");
assert.doesNotMatch(cierre, /useState\(\(\) => initialDay \|\| cierreDefault/, "el día ya no se congela al montar");

console.log("PASS PF-AUDIT-062: el Cierre sigue el corte de las 5 AM");
