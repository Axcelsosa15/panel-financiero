/**
 * Aserción compartida de las suites verify-*: compara con tolerancia numérica,
 * anota el fallo en la lista de la suite y canta el ok. Cada suite conserva su
 * propio arreglo `failures` y decide al final cómo reportarlo y salir.
 */
export function makeCheck(failures) {
  return function check(name, actual, expected) {
    const ok = Object.is(actual, expected) || (typeof expected === "number" && typeof actual === "number" && Math.abs(actual - expected) < 1e-6);
    if (!ok) failures.push(`${name}: expected ${expected}, got ${actual}`);
    else console.log(`ok  ${name}`);
  };
}
