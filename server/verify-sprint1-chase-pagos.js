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
// AUD-012 residual: in the known Chase checking layout Details is direction;
// Type (DEBIT_CARD/ACH_CREDIT) is a transaction subtype, not a direction.
const checking=[
 "Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #",
 "DEBIT,12/20/2026,QA CAFE,-42.10,DEBIT_CARD,900.00,",
 "CREDIT,12/21/2026,QA REEMBOLSO,5.00,DEBIT_CARD,905.00,",
 "CREDIT,12/22/2026,QA NOMINA,200.00,ACH_CREDIT,1105.00,"
].join("\n");
const cabeceraDetectada=reconocer(leerCsv(checking));assert.equal(cabeceraDetectada.columnas.tipo,0,"Details es la dirección en este formato");
const cuenta=parse(checking);assert.deepEqual(cuenta.malas,[]);
assert.deepEqual(cuenta.filas.map(f=>f.centavos),[-4210,500,20000]);
const cabecera=checking.split("\n")[0];
const solo=parse(cabecera+"\nCREDIT,12/21/2026,QA REEMBOLSO,5.00,DEBIT_CARD,905.00,");
assert.deepEqual(solo.filas.map(f=>f.centavos),[500]);
assert.equal(solo.filas[0].ref,cuenta.filas[1].ref,"same row fingerprint in subset and full statement");
for(const fila of ["DEBIT,12/21/2026,QA,+5.00,ACH_CREDIT,905.00,","CREDIT,12/21/2026,QA,-5.00,DEBIT_CARD,905.00,"]){
 const contra=parse(cabecera+"\n"+fila);assert.equal(contra.filas.length,0);assert.match(contra.malas[0].motivo,/contradice/);
}
const otroFormato=parse("Details,Date,Description,Amount,Type\nCREDIT,12/21/2026,QA,+5.00,Debit");
assert.equal(otroFormato.filas.length,0,"no cambiar la selección de columnas de otros formatos");
assert.match(otroFormato.malas[0].motivo,/contradice/);
console.log("PASS sprint1 Chase: los pagos a la tarjeta no se descartan");
