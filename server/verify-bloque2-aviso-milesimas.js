/** PF-AUDIT-063: «0.005» no es un punto de miles; el aviso no sugiere escribir 0005 ($5.00). */
import assert from "node:assert/strict";
import { decimalInputProblem, leerMonto } from "./fieldParsers.js";
import { accountAmount } from "../src/cuentasStats.js";

for (const escrito of ["0.005", "0.125", "-0.125", "+0.999"]) {
  assert.doesNotMatch(decimalInputProblem(escrito), /punto de miles/, `${escrito}: sin aviso de miles`);
  if (!escrito.startsWith("-")) {
    const servidor = leerMonto(escrito);
    assert.equal(servidor.value, null, `${escrito}: no se guarda`);
    assert.equal(servidor.error, "Usa máximo 2 decimales en el monto", `${escrito}: solo pide 2 decimales`);
  }
  // Cuentas acepta negativos (saldo inicial en rojo): ahí también va «-0.125».
  const cuenta = accountAmount(escrito);
  assert.equal(cuenta.value, null, `${escrito}: Cuentas no lo guarda`);
  assert.doesNotMatch(cuenta.error, /punto de miles|0005|0125|0999/, `${escrito}: Cuentas no sugiere quitar el punto`);
  assert.match(cuenta.error, /2 decimales/, `${escrito}: Cuentas pide 2 decimales`);
}
// 0.500 es 50 centavos exactos: se guarda como 0.5.
assert.deepEqual(leerMonto("0.500"), { value: 0.5, error: "" });
// Lo que no cambia: un punto de miles de verdad sigue siendo ambiguo en los dos sitios.
for (const [escrito, sugerido] of [["1.250", "1250"], ["12.500", "12500"], ["1.250.000", "1250000"], ["-1.250", "-1250"]]) {
  assert.match(leerMonto(escrito).error, new RegExp(`sin punto de miles: ${sugerido}`), escrito);
  assert.match(accountAmount(escrito).error, new RegExp(`sin punto de miles: ${sugerido}`), escrito);
}
assert.deepEqual(leerMonto("0.05"), { value: 0.05, error: "" });

console.log("verify-bloque2-aviso-milesimas ok");
