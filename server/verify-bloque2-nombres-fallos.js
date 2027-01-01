/**
 * Bloque 2 · resto de AUD-070 (PF-AUDIT-074): el registro de fallos tapa los
 * nombres del hogar (cuentas, deudas, categorías, renglones, metas) en el
 * mensaje y en la cabecera de la pila. Antes «pago de 45 a Chase Sapphire»
 * subía tal cual a la nube. Datos inventados.
 */
import assert from "node:assert/strict";

const datos = new Map();
globalThis.localStorage = { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => { datos.set(k, v); }, removeItem: (k) => { datos.delete(k); } };
globalThis.window = { location: { hash: "#/hoy" }, matchMedia: () => ({ matches: true }) };
globalThis.document = { querySelector: () => ({ getAttribute: () => "/panel-financiero/assets/index-AbC123.js" }) };
const { anotarError, anotarSenal, subirErrores, ERRORES_KEY } = await import("../src/registroErrores.js");
const { writeModel, readModel, STORAGE_KEY } = await import("../src/storageSafety.js");
const cola = () => JSON.parse(datos.get(ERRORES_KEY) || '{"cola":[]}').cola;

const modelo = {
  household: { id: 1, name: "Casa QA" }, settings: {},
  accounts: [{ id: 1, name: "Chase Sapphire" }, { id: 2, name: "Efectivo" }],
  debts: [{ id: 1, name: "Préstamo del carro" }],
  categories: [{ name: "Súper" }], budgetLines: [{ id: 1, name: "Gimnasio QA" }],
  savings: [{ id: 1, name: "Viaje a RD" }], investmentGoals: [{ id: 1, name: "Casa propia" }],
  manualPayments: [{ id: 1, debtName: "Préstamo del carro" }],
};
writeModel(modelo, { storage: localStorage });

anotarError(new Error("pago de 45 a Chase Sapphire no cuadra con Préstamo del carro"), "codigo");
let [fallo] = cola();
assert.equal(fallo.mensaje, "pago de 45 a [nombre] no cuadra con [nombre]");
assert.doesNotMatch(fallo.pila, /Chase|Préstamo/, "la cabecera de la pila tampoco lleva los nombres");
assert.match(fallo.pila, /verify-bloque2-nombres-fallos\.js:\d+:\d+/, "las posiciones del código siguen");

// Sin distinguir mayúsculas, y solo palabras enteras: «Súper» no tapa «Supermercado».
anotarError(new Error("chase sapphire rechazó el ahorro Viaje a RD en Supermercado"), "codigo");
fallo = cola().at(-1);
assert.equal(fallo.mensaje, "[nombre] rechazó el ahorro [nombre] en Supermercado");

// Al abrir la app (solo lectura) también se aprenden los nombres.
datos.delete(ERRORES_KEY);
const otro = { ...modelo, accounts: [{ id: 9, name: "Banco Popular QA" }] };
datos.set(STORAGE_KEY, JSON.stringify(otro));
assert.equal(readModel({ storage: localStorage }).status, "ok");
anotarError(new Error("Banco Popular QA sin saldo"), "codigo");
assert.equal(cola().at(-1).mensaje, "[nombre] sin saldo");
// AUD-128: all named record types, including a long bank description and
// names after the former 400-pattern cap. Fixtures are invented.
const largo="Acreedor QA "+ "TextoPrivadoExtenso".repeat(7);
const notaBanco="Comercio QA 12.34 Terminal 555";
const ultimoNombre="Gasto sintético final";
const amplio={
 ...modelo,household:{id:1,name:"Casa Familiar QA"},settings:{householdName:"Hogar Alternativo QA"},
 propEvals:[{firmName:"Firma Fondeo QA",label:"Evaluación Flex 50K QA"},{firmName:"Firma QA (A+B) [v1].*"}],
 plans:[{name:"Previsto Seguro QA"}],recurring:[{name:"Regla Mensual QA"}],
 txns:[{name:"nombre"},{name:"Movimiento Banco QA",notes:notaBanco,bank:{source:"QA"}},
   ...Array.from({length:405},(_,i)=>({name:"Descripción sintética larga "+String(i).padStart(3,"0")})),
   {name:ultimoNombre},{name:largo}],
};
writeModel(amplio,{storage:localStorage});datos.delete(ERRORES_KEY);
const nombres=["Firma QA (A+B) [v1].*","Firma Fondeo QA","Evaluación Flex 50K QA","Previsto Seguro QA","Regla Mensual QA","Casa Familiar QA","Hogar Alternativo QA","Movimiento Banco QA",notaBanco,ultimoNombre,largo];
for (const nombre of nombres) {
  const error=new Error("No cuadra "+nombre);
  error.stack+="\n    at "+nombre+" (prueba.js:12:3)";
  anotarError(error,"codigo");
  const registro=cola().at(-1);
  assert.equal(registro.mensaje,"No cuadra [nombre]",nombre+" debe quedar oculto");
  assert.ok(!registro.pila.includes(nombre),"la pila no contiene "+nombre);
  assert.match(registro.pila,/prueba\.js:12:3/);
}
anotarSenal("salto","Cambió "+ultimoNombre,"detalle "+notaBanco);
assert.match(cola().at(-1).mensaje,/Cambió \[nombre\]/);
assert.equal(cola().at(-1).pila,"detalle [nombre]");
// A pre-update queued record must not send a known name when it retries.
const viejo={...cola().at(-1),mensaje:"Viejo Comercio QA [monto] Terminal [n]",pila:"Error de Firma Fondeo QA [nombre]",ruta:"#/hoy"};
datos.set(ERRORES_KEY,JSON.stringify({cola:[viejo],vistos:{}}));
const enviadas=[];
await subirErrores({from:()=>({insert:async filas=>{enviadas.push(...filas);return {error:null};}})});
assert.equal(enviadas.length,1);assert.equal(enviadas[0].mensaje,"Viejo [nombre]");assert.equal(enviadas[0].pila,"Error de [nombre] [nombre]");
assert.equal(cola().length,0,"la confirmación retira el mismo fallo redactado");
assert.equal(JSON.parse(datos.get(STORAGE_KEY)).txns.at(-1).name,largo,"la redacción no cambia el hogar");
console.log("PASS AUD-128: hogares, fondeo, previstos, recurrentes y textos de banco ocultos sin tocar el modelo");
console.log("PASS bloque 2 nombres en fallos: cuentas, deudas y metas no suben en el mensaje ni en la pila");
