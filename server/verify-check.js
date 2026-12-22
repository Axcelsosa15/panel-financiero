/**
 * Aserción compartida de las suites verify-*: compara con tolerancia numérica,
 * anota el fallo en la lista de la suite y canta el ok. Cada suite conserva su
 * propio arreglo `failures` y decide al final cómo reportarlo y salir.
 */
export function makeCheck(failures) {
  return function check(name, actual, expected) {
    const tolerance = typeof expected === "number" && typeof actual === "number"
      ? Math.max(1e-6, Number.EPSILON * Math.max(Math.abs(actual), Math.abs(expected)) * 4)
      : 0;
    const ok = Object.is(actual, expected) || (tolerance > 0 && Math.abs(actual - expected) <= tolerance);
    if (!ok) failures.push(`${name}: expected ${expected}, got ${actual}`);
    else console.log(`ok  ${name}`);
  };
}
