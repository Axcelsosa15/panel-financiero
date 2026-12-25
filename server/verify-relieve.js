/** Fondo Relieve: la preferencia de este dispositivo y el tamaño del lienzo. */
import assert from "node:assert/strict";
import { CUADROS_POR_SEGUNDO, RELIEVE_KEY, guardarRelieve, porSoftware, relieveActivo, tamanoLienzo } from "../src/simple/relieve.js";

const datos = new Map();
const almacen = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, v) };
const roto = { getItem() { throw new Error("bloqueado"); }, setItem() { throw new Error("bloqueado"); } };

assert.equal(relieveActivo(almacen), true, "encendido de inicio");
guardarRelieve(false, almacen);
assert.equal(relieveActivo(almacen), false, "apagado se recuerda");
guardarRelieve(true, almacen);
assert.equal(relieveActivo(almacen), true, "y se vuelve a encender");
assert.deepEqual([...datos.keys()], [RELIEVE_KEY], "solo escribe su propia preferencia");
assert.equal(relieveActivo(roto), true, "sin almacenamiento no falla");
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

assert.ok(CUADROS_POR_SEGUNDO <= 20, "la animación no pasa de 20 cuadros por segundo: cuida la batería");

console.log("ok  relieve: preferencia propia, lienzo con tope de píxeles y de cuadros");
