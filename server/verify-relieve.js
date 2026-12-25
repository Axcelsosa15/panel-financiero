/** Fondo Relieve: la preferencia de este dispositivo y el tamaño del lienzo. */
import assert from "node:assert/strict";
import { CUADROS_POR_SEGUNDO, RELIEVE_KEY, guardarRelieve, luzDeLaHora, porSoftware, relieveActivo, tamanoLienzo } from "../src/simple/relieve.js";

const datos = new Map();
const almacen = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
const roto = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("bloqueado"); } };

assert.equal(relieveActivo(almacen), false, "apagado de inicio: un solo aspecto");
guardarRelieve(true, almacen);
assert.equal(relieveActivo(almacen), true, "encendido se recuerda");
guardarRelieve(false, almacen);
assert.equal(relieveActivo(almacen), false, "apagado se recuerda");
datos.set(RELIEVE_KEY, "otra cosa");
assert.equal(relieveActivo(almacen), false, "un valor raro cuenta como apagado");
datos.set(RELIEVE_KEY, "relieve");
guardarRelieve(true, almacen);
assert.equal(relieveActivo(almacen), true, "y se vuelve a encender");
assert.deepEqual([...datos.keys()], [RELIEVE_KEY], "solo escribe su propia preferencia");
assert.equal(relieveActivo(roto), false, "sin almacenamiento no falla y queda apagado");
assert.doesNotThrow(() => guardarRelieve(false, roto));

assert.deepEqual(tamanoLienzo(390, 844, 3), { ancho: 1170, alto: 2532, escala: 3 }, "iPhone: nitidez completa");
assert.equal(tamanoLienzo(430, 932, 3).escala, 3, "iPhone Pro Max: nitidez completa");
assert.equal(tamanoLienzo(390, 844, 4).escala, 3, "nunca más de 3x");
const monitor = tamanoLienzo(2560, 1440, 2);
assert.ok(monitor.ancho * monitor.alto <= 3_700_000, "un monitor grande baja la escala");
assert.ok(Math.abs(monitor.ancho / monitor.alto - 2560 / 1440) < 0.01, "sin deformarse");
assert.deepEqual(tamanoLienzo(0, 0, 3), { ancho: 1, alto: 1, escala: 3 }, "un lienzo escondido no revienta");
for (const nombre of ["ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)", "llvmpipe (LLVM 15.0.7, 256 bits)", "ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11)"]) assert.ok(porSoftware(nombre), nombre);
for (const nombre of ["Apple GPU", "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)", "Adreno (TM) 740", "", null]) assert.ok(!porSoftware(nombre), String(nombre));

const a = (h, m = 0) => luzDeLaHora(new Date(2026, 11, 25, h, m));
const mediodia = a(13);
assert.ok(Math.abs(mediodia.x) < 0.05 && mediodia.y < -0.99, "al mediodía la luz viene de arriba");
assert.ok(a(7, 30).x < -0.5 && a(18, 30).x > 0.5, "sale por la izquierda y cae por la derecha");
assert.ok(a(18, 30).largo > mediodia.largo + 5 && a(18, 30).z < mediodia.z, "con la luz baja, sombras más largas");
assert.equal(a(23).noche, 1, "de noche, luna");
assert.equal(a(3).noche, 1);
assert.equal(mediodia.noche, 0);
let antes = a(0);
for (let minuto = 1; minuto < 24 * 60; minuto += 1) {
  const ahora = a(Math.floor(minuto / 60), minuto % 60);
  assert.ok(Math.abs(Math.hypot(ahora.x, ahora.y) - 1) < 1e-9, "dirección unitaria");
  assert.ok(Math.hypot(ahora.x - antes.x, ahora.y - antes.y) < 0.05 && Math.abs(ahora.largo - antes.largo) < 0.5, `sin saltos a las ${minuto} min`);
  assert.ok(ahora.z >= 0.6 && ahora.largo <= 20 && ahora.largo >= 10, "luz y sombra dentro de lo que el sombreador espera");
  antes = ahora;
}

assert.ok(CUADROS_POR_SEGUNDO <= 20, "la animación no pasa de 20 cuadros por segundo: cuida la batería");

console.log("ok  relieve: preferencia propia, lienzo con tope de píxeles y de cuadros, luz que sigue la hora sin saltos");
