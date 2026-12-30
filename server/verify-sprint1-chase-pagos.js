/**
 * Sprint I (30 dic 2026) · AUD-054 (PF-AUDIT-012): en el extracto de tarjeta de
 * Chase (columna «Type»), los pagos a la tarjeta traen monto positivo y
 * Type=Payment. Ya no se descartan por «el signo contradice el tipo»: el archivo
 * trae signo, y «Payment» no dice por sí solo si sale o entra. Datos sintéticos.
 */
import assert from "node:assert/strict";
import { leerCsv, reconocer, ordenFechas, leerFilas } from "../src/banco/csv.js";

const parse = (csv) => {
  const h = reconocer(leerCsv(csv));
  return leerFilas(h.datos, { columnas: h.columnas, orden: ordenFechas(h.datos.map((f) => f.celdas[h.columnas.fecha])) });
};
const chase = [
  "Transaction Date,Post Date,Description,Category,Type,Amount,Memo",
  "12/20/2026,12/21/2026,QA CAFE,Food & Drink,Sale,-4.50,",
  "12/22/2026,12/22/2026,Payment Thank You-Mobile,,Payment,250.00,",
  "12/23/2026,12/24/2026,QA TIENDA,Shopping,Return,12.00,",
  "12/24/2026,12/24/2026,LATE FEE,Fees & Adjustments,Fee,-39.00,",
].join("\n");
const r = parse(chase);
assert.deepEqual(r.malas, [], "ningún pago a la tarjeta se descarta");
assert.deepEqual(r.filas.map((f) => [f.texto, f.centavos]), [
  ["QA CAFE", -450], ["Payment Thank You-Mobile", 25000], ["QA TIENDA", 1200], ["LATE FEE", -3900],
]);
// Lo que sí se contradice se sigue frenando.
const malo = parse("Transaction Date,Description,Type,Amount\n12/21/2026,QA CAFE,Sale,-4.50\n12/22/2026,QA,Fee,39.00");
assert.match(malo.malas[0].motivo, /contradice/);
// Sin signo en el archivo, «Payment» sigue sin bastar para decidir (se pregunta).
const sinSigno = parse("Date,Description,Amount,Type\n12/24/2026,X,0.29,Credit Card Payment");
assert.match(sinSigno.malas[0].motivo, /claridad/);
console.log("PASS sprint1 Chase: los pagos a la tarjeta no se descartan");
