/**
 * Una sola regla para el mes que falta al anotar (problema 9 de la revisión).
 * Gasto rápido, Varios gastos, «+ Nuevo», Pagar y Pagos fijos crean el mes que
 * falta si la fecha está a un año o menos de hoy; un año mal tecleado no.
 */
import assert from "node:assert/strict";
import { VENTANA_MESES, mensajeFechaLejana, mesCreable, mesesDesdeHoy } from "../src/planMonths.js";

const failures = [];
function check(name, fn) {
  try {
    fn();
    console.log(`ok  ${name}`);
  } catch (error) {
    failures.push(`${name}: ${error.message}`);
  }
}

check("meses desde hoy", () => {
  assert.equal(mesesDesdeHoy("2026-12-19", "2026-12-01"), 0);
  assert.equal(mesesDesdeHoy("2026-12-19", "2027-01-02"), 1);
  assert.equal(mesesDesdeHoy("2026-12-19", "2025-12-31"), -12);
  assert.equal(mesesDesdeHoy("2026-12-19", "no es fecha"), null);
});

check("se crea el mes a un año o menos; un año mal tecleado no", () => {
  assert.equal(VENTANA_MESES, 12);
  assert.equal(mesCreable("2026-12-19", "2027-01-05"), true, "enero que nadie creó todavía");
  assert.equal(mesCreable("2026-12-19", "2025-12-05"), true, "hace un año");
  assert.equal(mesCreable("2026-12-19", "2027-12-31"), true);
  assert.equal(mesCreable("2026-12-19", "2028-01-01"), false);
  assert.equal(mesCreable("2026-12-19", "1999-03-04"), false, "el caso de la prueba de Pagar");
  assert.equal(mesCreable("2026-12-19", ""), false);
  assert.match(mensajeFechaLejana("1999-03-04"), /más de un año de hoy/);
});

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("verify-anotar-reglas: ok");
