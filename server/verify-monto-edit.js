/**
 * Editar movimiento (L2-14, parte de pantalla): el aviso sale antes de
 * guardar, igual que lo que la base rechaza. $0 nunca; vacío solo en una
 * fila que ya no tenía monto (las filas en blanco de Mes).
 */
import assert from "node:assert/strict";
import { MONTO_MAYOR_QUE_CERO, problemaMonto } from "../src/simple/montoEdit.js";

assert.equal(MONTO_MAYOR_QUE_CERO, "Pon un monto mayor que cero");
assert.equal(problemaMonto("", 10.25), MONTO_MAYOR_QUE_CERO, "borrar un monto que existía");
assert.equal(problemaMonto("   ", 10.25), MONTO_MAYOR_QUE_CERO);
assert.equal(problemaMonto("0", 10.25), MONTO_MAYOR_QUE_CERO);
assert.equal(problemaMonto("0.00", null), MONTO_MAYOR_QUE_CERO, "$0 tampoco en una fila en blanco");
assert.equal(problemaMonto("", null), "", "una fila en blanco de Mes puede seguir sin monto");
assert.equal(problemaMonto("", ""), "");
assert.equal(problemaMonto("12", 10), "");
assert.equal(problemaMonto("0.01", 10), "", "un centavo es válido");
assert.equal(problemaMonto("abc", 10), "", "lo mal escrito lo avisa Edit");
console.log("verify-monto-edit: ok");
