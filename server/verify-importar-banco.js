import { reviewProgress, revisionIdentidad, propuestaReglaDeTanda } from "../src/banco/review.js";
import assertReview from "node:assert/strict";
/**
 * Importar el CSV del banco (ADR-005). Datos inventados.
 *
 * Lo que fija: leer sin adivinar, no duplicar (mismo archivo, otro aparato, lo
 * tecleado a mano), no perder dos compras iguales, todo o nada, un solo
 * Deshacer, y que la huella sobreviva al respaldo.
 */
import assert from "node:assert/strict";

const almacen = () => {
  const datos = new Map();
  return { getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => datos.set(k, String(v)), removeItem: (k) => datos.delete(k), key: (i) => [...datos.keys()][i] ?? null, get length() { return datos.size; } };
};
globalThis.localStorage = almacen();
globalThis.sessionStorage = almacen();
const RealDate = Date;
const AHORA = new RealDate(2026, 11, 24, 12).getTime();
globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [AHORA])); } static now() { return AHORA; } };

const { clientApi: api, findDuplicates } = await import("../src/clientStore.js");
const { leerCsv, leerFilas, leerCentavos, ordenFechas, partesFecha, reconocer, separadorDecimal, textoDeArchivo, textoLimpio, comercio } = await import("../src/banco/csv.js");
const { clasificar, cambioDeSaldo } = await import("../src/banco/clasificar.js");
const { mergeModels, dedupeBankRows } = await import("../src/sync/merge.js");
const { normalizeImportModel } = await import("./importModel.js");
const { reconciliationFindings } = await import("../src/reconciliation.js");

let n = 0;
async function check(nombre, fn) {
  try { await fn(); n += 1; } catch (error) { console.error(`FAIL ${nombre}`); throw error; }
}
const leer = (texto, extra = {}) => {
  const hoja = reconocer(leerCsv(texto));
  const orden = ordenFechas(hoja.datos.map((f) => f.celdas[hoja.columnas.fecha])) || extra.orden || "";
  return { ...hoja, orden, ...leerFilas(hoja.datos, { columnas: hoja.columnas, orden, ...extra }) };
};
const corto = ({ filas }) => filas.map((f) => [f.fecha, f.centavos, f.texto]);

// --- leer -------------------------------------------------------------------
await check("formato con signo (Chase)", () => {
  const r = leer('Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #\nDEBIT,12/20/2026,"SUPER, S.A. #0123  12345678",-42.10,DEBIT_CARD,900.00,,\nCREDIT,12/15/2026,NOMINA ACME,"1,500.00",ACH_CREDIT,942.10,,\n');
  assert.deepEqual(corto(r), [["2026-12-20", -4210, "SUPER, S.A."], ["2026-12-15", 150000, "NOMINA ACME"]]);
});
await check("avisos antes del encabezado y saldo inicial (Bank of America)", () => {
  const r = leer("Description,,Summary Amt.\nBeginning balance as of 12/01/2026,,\"1,000.00\"\n\nDate,Description,Amount,Running Bal.\n12/01/2026,Beginning balance as of 12/01/2026,,\"1,000.00\"\n12/13/2026,CAFE,\"-5.00\",\"995.00\"\n");
  assert.deepEqual(corto(r), [["2026-12-13", -500, "CAFE"]]);
  assert.equal(r.malas.length, 0);
  assert.equal(r.sinMonto, 1, "una fila con fecha y sin monto se cuenta, no desaparece");
});
await check("los abonos no se pierden con otros nombres de columna", () => {
  const bien = [["2026-12-20", -500, "CAFE"], ["2026-12-19", 10000, "NOMINA"]];
  for (const texto of [
    "Transaction Number,Date,Description,Memo,Amount Debit,Amount Credit,Balance\n1,12/20/2026,CAFE,,-5.00,,95\n2,12/19/2026,NOMINA,,,100.00,100\n",
    "Fecha,Descripción,Monto Cargo,Monto Abono\n20/12/2026,CAFE,5.00,\n19/12/2026,NOMINA,,100.00\n",
    "Fecha,Descripción,Débito,Crédito\n20/12/2026,CAFE,5.00,\n19/12/2026,NOMINA,,100.00\n",
    "Status,Date,Description,Debit,Credit\nCleared,12/20/2026,CAFE,5.00,\nCleared,12/19/2026,NOMINA,,-100.00\n",
    "Posting Date,Transaction Date,Amount,Credit Debit Indicator,type,Description\n12/21/2026,12/20/2026,5.00,Debit,POS,CAFE\n12/19/2026,12/19/2026,100.00,Credit,ACH,NOMINA\n",
    "Date,Bank RTN,Transaction Type,Description,Debit,Credit,Account Running Balance\n2026-12-20,1,DEBIT,CAFE,5.00,,95\n2026-12-19,1,CREDIT,NOMINA,,100.00,100\n",
    "Date,Transaction,Name,Memo,Amount\n2026-12-20,DEBIT,CAFE,x,-5.00\n2026-12-19,CREDIT,NOMINA,x,100.00\n",
  ]) {
    const r = leer(texto);
    assert.deepEqual([corto(r), r.malas.length, r.sinMonto, r.sinSigno], [bien, 0, 0, false], texto.split("\n")[0]);
  }
});
await check("sin encabezado (Wells Fargo)", () => {
  assert.deepEqual(corto(leer('"12/20/2026","-42.10","*","","SUPERMERCADO NORTE"\n"12/02/2026","10.00","*","","INTERESES"\n')), [["2026-12-20", -4210, "SUPERMERCADO NORTE"], ["2026-12-02", 1000, "INTERESES"]]);
});
await check("dialecto: descripciones con separadores entre comillas", () => {
  for (const [texto, bien] of [
    ['Date,Description,Amount\n12/20/2026,"Pago;a;b;c;d;e",-7.25\n12/21/2026,"Pago;f;g;h;i;j",-5.00', [["2026-12-20",-725,"Pago;a;b;c;d;e"],["2026-12-21",-500,"Pago;f;g;h;i;j"]]],
    ['"12/20/2026","-42.10","*","","SUPER;a;b;c;d;e;f;g;h"\n"12/02/2026","10.00","*","","INTERESES;a;b;c;d;e;f;g;h"', [["2026-12-20",-4210,"SUPER;a;b;c;d;e;f;g;h"],["2026-12-02",1000,"INTERESES;a;b;c;d;e;f;g;h"]]],
    ['Fecha;Concepto;Monto\n2026-12-20;"Pago\ncon,nota,extra,extra";-7,25', [["2026-12-20",-725,"Pago con,nota,extra,extra"]]],
    ['Fecha\tConcepto\tMonto\n2026-12-20\t"Pago,a,b,c;d;e;f"\t-7.25', [["2026-12-20",-725,"Pago,a,b,c;d;e;f"]]],
  ]) {
    const r = leer(texto);
    assert.deepEqual(corto(r), bien);
    assert.equal(r.malas.length, 0);
    assert.equal(r.sinMonto, 0);
  }
  assert.throws(() => leerCsv("a,b;c\nd,e;f"), /No queda claro/);
});
await check("un cierre de comillas no concatena dígitos del monto", () => {
  const header = "Date,Description,Amount\n";
  const good = '2026-12-21,SEGUNDO,-5.00';
  for (const bad of ['2026-12-20,CAFE,"-7.2"5', '2026-12-20,"CA FE" EXTRA,-7.25']) {
    assert.throws(() => leer(header + bad + "\n" + good), /comillas/);
  }
  assert.deepEqual(corto(leer(header + '2026-12-20,"CAFÉ ""NORTE""","-7.25"  \n' + good)), [
    ["2026-12-20",-725,'CAFÉ "NORTE"'], ["2026-12-21",-500,"SEGUNDO"],
  ]);
});
await check("una columna adicional no recorta importes separados por miles", () => {
  const header = "Date,Description,Amount\n";
  const r = leer(header + '2026-12-20,CAFE,-1,234.00\n2026-12-21,SEGUNDO,"-1,234.00",\n');
  assert.deepEqual(corto(r), [["2026-12-21",-123400,"SEGUNDO"]]);
  assert.deepEqual(r.malas.map(f=>f.linea),[2]);
  assert.match(r.malas[0].motivo,/columnas/);
});
await check("cargo y abono aparte, coma decimal y punto y coma", () => {
  const r = leer("Fecha;Concepto;Cargo;Abono\n20/12/2026;SUPER;1.042,10;\n15/12/2026;NÓMINA;;1.500,00\n");
  assert.deepEqual(corto(r), [["2026-12-20", -104210, "SUPER"], ["2026-12-15", 150000, "NÓMINA"]]);
});
await check("sin signo, con columna de tipo (Capital One)", () => {
  const r = leer("Account Number,Transaction Description,Transaction Date,Transaction Type,Transaction Amount,Balance\n1234,Debit Card Purchase - CAFE,12/20/26,Debit,5.00,95\n1234,Deposit from ACME,12/19/26,Credit,100.00,100\n");
  assert.deepEqual(corto(r).map((f) => f[1]), [-500, 10000]);
  assert.equal(r.sinSigno, false);
  assert.equal(leer("Date,Description,Amount\n12/20/2026,CAFE,5.00\n12/21/2026,PAN,3.00\n").sinSigno, true, "todo positivo y sin tipo se avisa");
});
await check("fechas: solo se aceptan cuando no hay duda", () => {
  assert.equal(ordenFechas(["01/02/2026", "03/04/2026"]), "", "ambiguo: se pregunta");
  assert.equal(ordenFechas(["01/02/2026", "13/04/2026"]), "dm");
  assert.equal(ordenFechas(["01/02/2026", "04/13/2026"]), "md");
  assert.equal(ordenFechas(["13/02/2026", "04/13/2026"]), "", "se contradice");
  assert.equal(ordenFechas(["2026-12-01", "24 dic 2026", "Dec 3, 2026", "20261203"]), "md");
  assert.deepEqual(partesFecha("24 dic 2026"), { y: 2026, a: 12, b: 24, orden: "md" });
  assert.match(leer("Date,Description,Amount\n02/30/2026,X,-1.00\n12/20/2026,Y,-1.00\n").malas[0].motivo, /fecha/);
});
await check("una fecha no se inventa con sufijos o meses ilegibles", () => {
  for (const fecha of ["2026-12-20oops", "12/21/2026extra", "24 eneroX 2026", "24 janitor 2026", "2026/12-20", "2026-12-20T99:99:99Z", "2026-12-20 13:00 PM"])
    assert.equal(partesFecha(fecha), null, fecha);
  for (const fecha of ["2026-12-20T00:00:00.000Z", "2026-12-20T23:01:59-05:00", "12/20/2026 1:25 PM", "2026/12/20", "20 diciembre 2026", "December 20, 2026", "20 Sept. 2026", "20 setiembre 2026"])
    assert.ok(partesFecha(fecha), fecha);
  const r = leer("Date,Description,Amount\n2026-12-20oops,X,-7.25\n2026-12-21T11:33:45Z,Y,-0.01");
  assert.deepEqual(corto(r), [["2026-12-21",-1,"Y"]]);
  assert.deepEqual(r.malas.map(f=>f.linea),[2]);
});
await check("una fecha imposible no decide el orden de todas las demás", () => {
  for (const fecha of ["99/01/2026","31/02/2026","02/30/2026","02/29/2026","00/01/2026","12/00/2026"])
    assert.equal(ordenFechas(["01/02/2026",fecha]),"",fecha);
  assert.equal(ordenFechas(["01/02/2028","02/29/2028"]),"md","bisiesto sí es evidencia");
  assert.equal(ordenFechas(["01/02/2026","31/01/2026","02/30/2026"]),"dm","fila imposible no contradice evidencia civil válida");
  assert.equal(ordenFechas(["01/02/2026","12/24/2026","99/01/2026"]),"md");
});
await check("montos: ilegible antes que equivocado", () => {
  assert.equal(separadorDecimal(["1,234", "2,500"]), null);
  assert.ok(Number.isNaN(leerCentavos("1,234", null)));
  assert.equal(leerCentavos("1,234", "."), 123400);
  assert.equal(leerCentavos("($1,234.50)", "."), -123450);
  assert.equal(leerCentavos("12.00-", "."), -1200);
  assert.equal(leerCentavos("−12.00", "."), -1200);
  assert.equal(leerCentavos("0.29", "."), 29);
  assert.equal(leerCentavos("", "."), null);
  for (const malo of ["1.005", "12,34.50", "pendiente", "999999999.00"]) assert.ok(Number.isNaN(leerCentavos(malo, ".")), malo);
});
await check("un monto no se inventa al borrar puntuación, texto o subcentavos", () => {
  const invalidos = ["$1-2.00", "12.00--", "12.00abc", "1e3", "1:2.00", "foo12.34", "1.0000000001", "1.000", "1.23.4", "($1.25-)", "++1.00", "USD$1.00"];
  for (const monto of invalidos) assert.ok(Number.isNaN(leerCentavos(monto, ".")), monto);
  for (const [monto, centavos] of [["USD 1.00",100],["1.00 USD",100],["$-12.00",-1200],["1.00 DR",-100],["1.00 CR",100],["0.01",1],["100000000.00",10000000000]]) {
    assert.equal(leerCentavos(monto,"."), centavos, monto);
  }
  const r = leer('Date,Description,Amount\n12/20/2026,OK,-7.25\n' + invalidos.map((m,i)=>`12/21/2026,ROTA ${i},"${m}"`).join("\n"));
  assert.deepEqual(corto(r), [["2026-12-20",-725,"OK"]]);
  assert.equal(r.malas.length, invalidos.length);
});
await check("archivos que no son CSV, cortados o en Windows-1252", () => {
  assert.throws(() => textoDeArchivo(new Uint8Array([0x50, 0x4b, 3, 4]).buffer), /Excel/);
  assert.throws(() => textoDeArchivo(new TextEncoder().encode("%PDF-1.7").buffer), /PDF/);
  assert.throws(() => leerCsv('a,b\n"sin cerrar,1'), /cortado/);
  assert.throws(() => leerCsv("hola"), /CSV/);
  assert.equal(textoDeArchivo(new Uint8Array([0x4e, 0xd3, 0x4d]).buffer), "NÓM");
});
await check("el texto guardado no lleva tarjetas ni cuentas", () => {
  assert.equal(textoLimpio("PAGO ZELLE A ANA Conf# 99881234 CTA XXXX4321"), "PAGO ZELLE A ANA Conf# CTA");
  assert.equal(textoLimpio("FEDEX1234 MIAMI"), "FEDEX MIAMI", "la X del nombre se queda");
  assert.doesNotMatch(textoLimpio("TEL 800-555-1234 REF 4111-1111-1111-1111"), /\d{4}/);
  assert.equal(comercio("SUPER 0123 #4"), comercio("Super 0456 #7"));
});
await check("la huella: dos compras iguales son dos, y el orden del archivo no importa", () => {
  const a = leer("Date,Description,Amount\n12/20/2026,CAFE 1111,-5.00\n12/20/2026,CAFE 1111,-5.00\n12/20/2026,CAFE 2222,-5.00\n");
  assert.equal(new Set(a.filas.map((f) => f.ref)).size, 3);
  const b = leer("Date,Description,Amount\n12/20/2026,CAFE 2222,-5.00\n12/20/2026,CAFE 1111,-5.00\n12/20/2026,CAFE 1111,-5.00\n");
  assert.deepEqual(a.filas.map((f) => f.ref).sort(), b.filas.map((f) => f.ref).sort());
});

await check("identidad repetida en el mismo extracto: nunca añadir ambos cargos", () => {
  const cabecera = "Transaction Number,Date,Description,Amount\n";
  for (const second of ["A123,12/20/2026,MICRO,-0.01", "A123,12/20/2026,MICRO,-0.02", "A123,12/21/2026,MICRO,mal"]) {
    const result = leer(cabecera + "A123,12/20/2026,MICRO,-0.01\n" + second + "\nB456,12/20/2026,MICRO,-0.01\n");
    assert.equal(result.filas.length,0,"no guardar un extracto parcialmente cuando su identidad es ambigua");
    assert.deepEqual(result.malas.map(f => f.linea).sort(), [2,3]);
    assert.ok(result.malas.every(f => /identificador repetido/.test(f.motivo)));
    assert.doesNotMatch(JSON.stringify({filas:result.filas,malas:result.malas}), /A123|B456/, "no exponer ID bancario");
  }
  const independientes = leer(cabecera + "A123,12/20/2026,MICRO,-0.01\nB456,12/20/2026,MICRO,-0.01\n,12/20/2026,MICRO,-0.01\n,12/20/2026,MICRO,-0.01\n");
  assert.equal(independientes.filas.length,4);
  assert.equal(independientes.malas.length,0);
  assert.equal(new Set(independientes.filas.map(f=>f.ref)).size,4);
  const cuenta = leer("Account Number,Date,Description,Amount\n12345,12/20/2026,MICRO,-0.01\n12345,12/20/2026,MICRO,-0.01\n");
  assert.equal(cuenta.filas.length,2,"un número de cuenta no identifica movimientos");
});

await check("dos extractos parciales con identificadores distintos no se deben tratar como identidad probada",()=>{
 const head="Transaction Number,Date,Description,Amount\n";
 const a=leer(head+"A123,12/20/2026,MICRO,-0.01\n").filas[0];
 const b=leer(head+"B456,12/20/2026,MICRO,-0.01\n").filas[0];
 const model={today:"2026-12-24",ledger:[{month:{id:1,year:2026,month:12,kind:"plan"},transactions:[{id:7,monthId:1,name:"MICRO",date:"2026-12-20",week:3,section:"variable",amount:.01,accountId:1,bank:{ref:a.ref,text:a.texto}}]}],accounts:{rows:[{id:1,kind:"banco",name:"QA"}]},settings:{},reconciliationExclusions:[]};
 const original=JSON.stringify(model),options=new Set(["nuevo:variable:"]);
 const report=f=>clasificar({filas:f,cuentaId:1,state:model,opciones:options});
 assert.equal(a.ref,b.ref,"huella antigua no puede distinguir IDs en distintos archivos");
 const second=report([b])[0];assert.equal(second.identidadSinConfirmar,true,"no llamar mismo cargo con ID sin guardar");assert.equal(second.grupo,"fuera","no arriesgar escritura con referencia heredada repetida");assert.equal(second.sugerida,"omitir");
 assert.doesNotMatch(JSON.stringify(second),/A123|B456/,"no exponer identificadores bancarios crudos");
 const full=report(leer(head+"A123,12/20/2026,MICRO,-0.01\nB456,12/20/2026,MICRO,-0.01\n").filas);
 assert.equal(full[0].identidadSinConfirmar,true);assert.equal(full[1].grupo,"nuevo","extracto completo conserva segundo céntimo separado");
 const review=revisionIdentidad(full,1);assert.equal(review.pendiente,true);assert.equal(revisionIdentidad(full,1,review.firma).pendiente,false);assert.equal(revisionIdentidad(full,2,review.firma).pendiente,true,"otra cuenta requiere comprobar de nuevo");
 assert.equal(revisionIdentidad([{...full[0],anterior:{...full[0].anterior,amount:.02}},full[1]],1,review.firma).pendiente,true,"un movimiento previo modificado invalida la confirmación");
 assert.equal(revisionIdentidad([full[1]],1,review.firma).pendiente,false,"sin coincidencias no añade fricción");
 const noId=leer("Date,Description,Amount\n12/20/2026,MICRO,-0.01\n").filas;assert.equal(report(noId)[0].motivo,"ya importado","regla histórica sin identidad de banco sigue igual");
 assert.equal(JSON.stringify(model),original);
});

await check("una propuesta de regla requiere tres filas coherentes y elección explícita", () => {
  const filas=leer("Date,Description,Amount\n12/20/2026,CAFE QA,-0.01\n12/21/2026,CAFE QA,-0.02\n12/22/2026,CAFE QA,-0.03\n").filas.map(fila=>({...fila,grupo:"nuevo"}));
  const accion="nuevo:variable:Alimentos";
  const elegidas=filas.map(fila=>({fila,accion}));
  const elecciones=Object.fromEntries(filas.map(fila=>[fila.ref,accion]));
  assert.deepEqual(propuestaReglaDeTanda(elegidas,elecciones,[]),{texto:"cafe qa",seccion:"variable",categoria:"Alimentos",veces:3});
  assert.deepEqual(propuestaReglaDeTanda(elegidas,{[filas[0].ref]:accion},[]),{texto:"cafe qa",seccion:"variable",categoria:"Alimentos",veces:3},"una elección explícita y lote posteriormente confirmado");
  assert.equal(propuestaReglaDeTanda(elegidas,{},[]),null,"memoria sola no propone otra regla");
  assert.equal(propuestaReglaDeTanda([...elegidas,{fila:{...filas[0],ref:"b1:abcd:4"},accion:"omitir"}],elecciones,[]),null,"una decisión contraria bloquea");
  assert.equal(propuestaReglaDeTanda(elegidas,elecciones,[{texto:"cafe",seccion:"variable",categoria:"Otros"}]),null,"regla existente no se sustituye");
  const truncadas=leer("Date,Description,Amount\n"+["ALFA","BETA","GAMMA"].map((comercio,i)=>`12/${20+i}/2026,PAGO TARJETA ${"!".repeat(85)} ${comercio},-0.0${i+1}`).join("\n")).filas.map(fila=>({...fila,grupo:"nuevo"}));
  const decisiones=Object.fromEntries(truncadas.map(f=>[f.ref,accion]));
  assert.equal(propuestaReglaDeTanda(truncadas.map(fila=>({fila,accion})),decisiones,[]),null,"descripciones truncadas no prueban comercio común");
  const cortas=leer("Date,Description,Amount\n12/20/2026,PAGO TARJETA,-0.11\n12/21/2026,PAGO TARJETA,-0.12\n12/22/2026,PAGO TARJETA,-0.13\n").filas.map(fila=>({...fila,grupo:"nuevo"}));
  assert.equal(propuestaReglaDeTanda([...cortas,...truncadas].map(fila=>({fila,accion})),Object.fromEntries(cortas.map(f=>[f.ref,accion])),[]),null,"la abreviación ambigua de otra fila también bloquea la propuesta");
  assert.equal(propuestaReglaDeTanda(elegidas.map(x=>({...x,accion:"nuevo:deuda:Alimentos"})),Object.fromEntries(filas.map(f=>[f.ref,"nuevo:deuda:Alimentos"])),[]),null,"no aprender acreedor automáticamente");
});

// --- comparar y guardar -----------------------------------------------------
const OPCIONES = { has: (accion) => Boolean(accion) };
const revisar = (texto, cuentaId, state, extra = {}) => clasificar({ filas: leer(texto).filas, cuentaId, state, opciones: OPCIONES, ...extra });
const cuerpo = (filas, cuentaId, accion = (f) => f.sugerida) => ({
  accountId: cuentaId,
  rows: filas.filter((f) => f.grupo !== "fuera").map((f) => ({ fecha: f.fecha, centavos: f.centavos, ref: f.ref, texto: f.texto, accion: accion(f) })).filter((f) => f.accion !== "omitir"),
});
const saldo = (state, id) => state.accounts.rows.find((a) => a.id === id).balanceToday;
const todos = (state) => state.ledger.flatMap((r) => r.transactions);

await api.resetToSeed();
let state = await api.createAccount({ name: "Cheques", kind: "banco", openingBalance: 100 });
state = await api.createAccount({ name: "Ahorros", kind: "banco", openingBalance: 0 });
const [cheques, ahorros] = state.accounts.rows.map((a) => a.id);
const dic = state.months.plan.find((m) => m.year === 2026 && m.month === 12);
const anotar = (body) => api.createTxn({ monthId: dic.id, week: 3, section: "variable", ...body });
await anotar({ name: "Comida", date: "2026-12-18", amount: 42.1, notes: "Súper con Ana" });
await anotar({ name: "Café", date: "2026-12-19", amount: 5 });
state = await anotar({ name: "Café", date: "2026-12-19", amount: 5 });
const inicio = JSON.stringify(api.exportModel());

const CSV = `Date,Description,Amount
12/20/2026,SUPER NORTE 0123,-42.10
12/20/2026,CAFE UNO,-5.00
12/16/2026,GASOLINERA 77,-30.00
12/16/2026,GASOLINERA 77,-30.00
12/15/2026,NOMINA ACME,1500.00
12/14/2026,TRANSFER TO SAV,-200.00
12/13/2026,TIENDA REFUND,12.00
11/28/2026,SUPER NORTE 0999,-60.00
12/31/2026,FUTURO,-1.00
01/02/2024,VIEJO,-1.00
`;
let filas = revisar(CSV, cheques, state);
const por = (texto) => filas.filter((f) => f.crudo.startsWith(texto));
await check("cada fila cae en su grupo", () => {
  assert.equal(por("SUPER NORTE 0123")[0].grupo, "revisar", "otro nombre, dos días después y sin cuenta");
  assert.equal(por("SUPER NORTE 0123")[0].sugerida, "", "un candidato único no es una identidad confirmada");
  assert.equal(por("CAFE")[0].grupo, "revisar", "dos parecidos: no se elige solo");
  assert.equal(por("CAFE")[0].sugerida, "");
  assert.deepEqual(por("GASOLINERA").map((f) => f.grupo), ["nuevo", "nuevo"]);
  assert.equal(por("NOMINA")[0].sugerida, "nuevo:ingreso:");
  assert.equal(por("TIENDA")[0].grupo, "revisar", "reembolso");
  assert.match(por("FUTURO")[0].motivo, /futura/);
  assert.match(por("VIEJO")[0].motivo, /un año/);
  assert.equal(revisar(CSV, cheques, state, { desde: "2026-12-01" }).find((f) => f.crudo.startsWith("SUPER NORTE 0999")).grupo, "fuera");
});
await check("no se enlaza por sentido, cuenta o fecha equivocados", () => {
  const uno = (linea) => revisar(`Date,Description,Amount\n${linea}\n`, cheques, state)[0].grupo;
  assert.equal(uno("12/20/2026,ABONO,42.10"), "nuevo", "entra dinero, lo anotado sale");
  // PF-AUDIT-085: con fin de semana por medio el banco asienta 4 o 5 días
  // después; ese caso se pregunta (antes salía «nuevo» y quedaba duplicado).
  assert.equal(uno("12/22/2026,SUPER,-42.10"), "revisar", "cuatro días, decisión explícita");
  assert.equal(uno("12/10/2026,SUPER,-42.10"), "nuevo", "ocho días antes");
  assert.equal(uno("12/21/2026,SUPER,-42.10"), "revisar", "tres días, decisión explícita");
});

const cafe = todos(state).find((t) => t.name === "Café").id;
const elegir = (f) => f.crudo.startsWith("SUPER NORTE 0123") ? `enlazar:${f.candidatos[0].id}` : f.crudo.startsWith("CAFE") ? `enlazar:${cafe}` : f.crudo.startsWith("TIENDA") ? "omitir"
  : f.crudo.startsWith("TRANSFER") ? `transferencia:${ahorros}` : f.crudo.startsWith("GASOLINERA") ? "nuevo:variable:Gasolina" : f.sugerida;
await check("todo o nada: una fila mala no guarda ninguna", async () => {
  const malo = cuerpo(filas, cheques, elegir);
  malo.rows.at(-1).accion = "";
  await assert.rejects(async () => api.importBank(malo), /Falta decidir/);
  const categoriaBorrada = {...cuerpo(filas, cheques, elegir), requireCurrentCategory:true};
  categoriaBorrada.rows.at(-1).accion = "nuevo:variable:Categoría borrada QA";
  await assert.rejects(async () => api.importBank(categoriaBorrada), /panel cambió/);
  assert.equal(JSON.stringify(api.exportModel()), inicio,"no crear categoría fantasma ni guardar ninguna fila");
  for (const cambio of [{ centavos: 1.5 }, { fecha: "2026-13-01" }, { fecha: "2026-12-31" }, { ref: "x" }, { accion: "nuevo:ingreso:X", centavos: -100 }, { accion: "enlazar:999999" }, { accion: `transferencia:${cheques}` }]) {
    const body = cuerpo(filas, cheques, elegir);
    Object.assign(body.rows.at(-1), cambio);
    await assert.rejects(async () => api.importBank(body), Error, JSON.stringify(cambio));
  }
  assert.equal(JSON.stringify(api.exportModel()), inicio);
  assert.equal((await api.state()).undo, null, "lo que falló no deja Deshacer");
});
await check("el saldo que se enseña antes de guardar es el que queda", async () => {
  const antes = saldo(state, cheques);
  const elegidas = filas.map((fila) => ({ fila, accion: elegir(fila) }));
  const previsto = Math.round(antes * 100) + cambioDeSaldo(elegidas, { cuentaId: cheques, today: state.today });
  state = await api.importBank(cuerpo(filas, cheques, elegir));
  assert.equal(Math.round(saldo(state, cheques) * 100), previsto);
  assert.equal(saldo(state, ahorros), 200);
  assert.deepEqual(state.importado, { nuevos: 4, enlazados: 2, transferencias: 1, meses: [state.ledger.find((r) => r.month.year === 2026 && r.month.month === 11).month.label] });
});
await check("lo anotado a mano conserva lo suyo y gana la cuenta", () => {
  const t = todos(state).find((x) => x.name === "Comida");
  assert.deepEqual([t.date, t.notes, t.amount, t.accountId, t.bank.text], ["2026-12-18", "Súper con Ana", 42.1, cheques, "SUPER NORTE"]);
  assert.equal(todos(state).filter((x) => x.name === "Café").length, 2);
});
await check("lo nuevo guarda categoría, nota limpia y semana", () => {
  const gas = todos(state).filter((x) => x.name === "Gasolina");
  assert.equal(gas.length, 2, "dos cargas iguales del mismo día son dos");
  assert.deepEqual([gas[0].week, gas[0].paid, gas[0].notes, gas[0].control], [3, 1, "GASOLINERA 77", "Semana 3"]);
  assert.equal(new Set(todos(state).map((x) => x.id)).size, todos(state).length);
  assert.equal(findDuplicates(todos(state)).length, 0, "el banco dice que son distintas");
  assert.equal(reconciliationFindings(state).duplicatePairs.length, 1, "solo los dos cafés de antes");
});
await check("el mismo archivo otra vez no trae nada nuevo", async () => {
  const otra = revisar(CSV, cheques, state);
  assert.deepEqual(otra.filter((f) => f.grupo !== "fuera").map((f) => f.crudo), ["TIENDA REFUND"], "solo lo que se omitió");
  await assert.rejects(async () => api.importBank(cuerpo(filas, cheques, elegir)), /cambió/);
  await assert.rejects(async () => api.importBank(cuerpo(por("NOMINA"), cheques)), /cambió/, "tampoco como nuevo");
});
await check("la otra cuenta reconoce su pata de la transferencia", async () => {
  const [f] = revisar("Date,Description,Amount\n12/15/2026,TRANSFER FROM CHK,200.00\n", ahorros, state);
  assert.equal(f.grupo, "revisar");
  assert.equal(f.sugerida, "", "ni una pata de transferencia se vincula sin decidir");
  const accion = `enlazar:${f.candidatos[0].id}`;
  assert.equal(cambioDeSaldo([{ fila: f, accion }], { cuentaId: ahorros, today: state.today }), 0, "ya contaba en el saldo");
  const luego = await api.importBank(cuerpo([f], ahorros, () => accion));
  assert.equal(saldo(luego, ahorros), 200, "no se cuenta dos veces");
  state = await api.undo();
});
await check("recuerda la categoría y la transferencia de cada comercio", () => {
  const r = revisar("Date,Description,Amount\n12/22/2026,GASOLINERA 99,-25.00\n12/21/2026,TRANSFER TO SAV,-10.00\n", cheques, state);
  assert.deepEqual(r.map((f) => f.sugerida), ["nuevo:variable:Gasolina", `transferencia:${ahorros}`]);
  const sinEsa = clasificar({ filas: leer("Date,Description,Amount\n12/22/2026,GASOLINERA 99,-25.00\n").filas, cuentaId: cheques, state, opciones: new Set() });
  assert.equal(sinEsa[0].sugerida, "nuevo:variable:", "una categoría borrada no se propone");
});
await check("la memoria de transferencias no cruza cuentas ni adivina entre destinos", () => {
  const fixture = structuredClone(state);
  fixture.accounts.rows = [101,102,103,104,105].map(id=>({id,name:"Banco "+id,kind:"banco"}));
  const month = fixture.ledger.find(block=>block.month.year===2026&&block.month.month===12);
  for(const block of fixture.ledger)block.transactions=[];
  const legs = (id,from,to,date) => [
    {id:id*2,monthId:month.month.id,week:2,date,section:"transferencia",name:"Salida",amount:5,accountId:from,transferGroupId:id,transferLeg:"out",bank:{ref:"bank-"+id,text:"ONLINE TRANSFER"}},
    {id:id*2+1,monthId:month.month.id,week:2,date,section:"transferencia",name:"Entrada",amount:5,accountId:to,transferGroupId:id,transferLeg:"in"}
  ];
  month.transactions.push(...legs(301,101,102,"2026-12-10"),...legs(302,103,104,"2026-12-11"));
  const opciones = new Set([102,103,104,105].map(id=>"transferencia:"+id));
  const line = "Date,Description,Amount\n12/21/2026,ONLINE TRANSFER,-0.01\n";
  const one = revisar(line,101,fixture,{opciones})[0];
  assert.equal(one.sugerida,"transferencia:102","la cuenta 101 no hereda el destino de 103");
  const unknown = revisar(line,105,fixture,{opciones})[0];
  assert.equal(unknown.grupo,"revisar");
  assert.equal(unknown.sugerida,"","en otra cuenta no conocemos el destino");
  month.transactions.push(...legs(303,101,105,"2026-12-12"));
  const ambiguous = revisar(line,101,fixture,{opciones})[0];
  assert.equal(ambiguous.grupo,"revisar");
  assert.equal(ambiguous.sugerida,"","dos destinos en la misma cuenta no prueban cuál corresponde");
  // 40 accounts and a common descriptor; a one-cent transfer must never
  // inherit a counterparty from the other 19 account pairs.
  fixture.accounts.rows = Array.from({length:40},(_,i)=>({id:1000+i,name:"Cuenta "+i,kind:"banco"}));
  month.transactions=[];
  const allOptions=new Set(fixture.accounts.rows.map(a=>"transferencia:"+a.id));
  for(let i=0;i<20;i++)month.transactions.push(...legs(400+i,1000+i*2,1001+i*2,"2026-12-10"));
  for(let i=0;i<20;i++) {
    const row=revisar(line,1000+i*2,fixture,{opciones:allOptions})[0];
    assert.equal(row.sugerida,"transferencia:"+(1001+i*2));
  }
});
await check("la memoria no confunde un gasto y una transferencia de la misma cuenta", () => {
  const fixture=structuredClone(state);
  fixture.settings.reglas=null;
  fixture.accounts.rows=[101,102,103].map(id=>({id,name:"Banco "+id,kind:"banco"}));
  const month=fixture.ledger.find(block=>block.month.year===2026&&block.month.month===12);
  for(const block of fixture.ledger)block.transactions=[];
  const bank=(ref)=>({ref,text:"ONLINE TRANSFER"});
  const category=(date,accountId)=>({id:603,monthId:month.month.id,week:2,date,section:"variable",name:"Gasolina",amount:5,accountId,bank:bank("cat")});
  const legs=(date)=>[
    {id:601,monthId:month.month.id,week:2,date,section:"transferencia",name:"Salida",amount:5,accountId:101,transferGroupId:301,transferLeg:"out",bank:bank("out")},
    {id:602,monthId:month.month.id,week:2,date,section:"transferencia",name:"Entrada",amount:5,accountId:102,transferGroupId:301,transferLeg:"in"}
  ];
  const opciones=new Set(["transferencia:102","nuevo:variable:Gasolina"]);
  const line="Date,Description,Amount\n12/21/2026,ONLINE TRANSFER,-0.01\n";
  for(const [transferDate,categoryDate] of [["2026-12-10","2026-12-12"],["2026-12-12","2026-12-10"]]){
    month.transactions=[...legs(transferDate),category(categoryDate,101)];
    const row=revisar(line,101,fixture,{opciones})[0];
    assert.equal(row.grupo,"revisar","historial mixto en cualquier orden");
    assert.equal(row.sugerida,"","la categoría y la otra cuenta necesitan confirmación");
  }
  month.transactions=[...legs("2026-12-10"),category("2026-12-12",103)];
  assert.equal(revisar(line,101,fixture,{opciones})[0].sugerida,"transferencia:102","la categoría ajena no afecta a su transferencia");
  month.transactions=[...legs("2026-12-10"),category("2026-12-12",101)];
  fixture.settings.reglas=[{texto:"ONLINE TRANSFER",seccion:"variable",categoria:"Gasolina"}];
  const prescribed=revisar(line,101,fixture,{opciones})[0];
  assert.equal(prescribed.sugerida,"nuevo:variable:Gasolina","la regla explícita gana");
  assert.equal(prescribed.regla,"ONLINE TRANSFER");
});
await check("si el banco reescribe una fila, se pregunta en vez de duplicar", () => {
  const r = revisar(CSV.replace("NOMINA ACME", "ACME PAYROLL FINAL"), cheques, state).find((f) => f.crudo.startsWith("ACME"));
  assert.equal(r.grupo, "revisar");
  assert.match(r.motivo, /cambiar el texto/);
});
await check("un solo Deshacer quita la importación entera", async () => {
  await api.resetToSeed();
  await api.importModel(JSON.parse(inicio), { replace: true });
  const antes = JSON.stringify(api.exportModel());
  state = await api.importBank(cuerpo(filas, cheques, elegir));
  assert.deepEqual([state.undo.label, state.undo.alta], ["la importación del banco", true]);
  await api.undo();
  assert.equal(JSON.stringify(api.exportModel()), antes);
});
await check("ajustar el saldo inicial deja el saldo de hoy como el del banco", async () => {
  state = await api.importBank({ ...cuerpo(filas, cheques, elegir), bankBalance: -12.34 });
  assert.equal(saldo(state, cheques), -12.34);
  assert.equal(saldo(state, ahorros), 200);
});
await check("la huella sobrevive al respaldo JSON; una rota se descarta", () => {
  const model = JSON.parse(JSON.stringify(api.exportModel()));
  const vuelta = normalizeImportModel(model);
  assert.deepEqual(vuelta.txns.map((t) => t.bank), model.txns.map((t) => t.bank));
  model.txns.find((t) => t.bank).bank = { ref: "<script>", text: 1 };
  assert.equal(normalizeImportModel(model).txns.filter((t) => t.bank).length, vuelta.txns.filter((t) => t.bank).length - 1);
});

await check("respeta los duplicados que ya se excluyeron", async () => {
  await api.importModel(JSON.parse(inicio), { replace: true });
  await anotar({ name: "Luz", date: "2026-12-10", week: 2, amount: 80, accountId: cheques });
  state = await anotar({ name: "Luz", date: "2026-12-10", week: 2, amount: 80 });
  const excluir = async (queda) => {
    const par = todos(state).filter((t) => t.name === "Luz").sort((a, b) => a.id - b.id);
    const { pairKey } = await import("./reconciliationReviews.js");
    const keep = par.find(queda);
    const quitar = par.find((t) => t !== keep);
    state = await api.reviewDuplicate({ action: "exclude", ids: par.map((t) => t.id), key: pairKey(...par), keepId: keep.id, excludeId: quitar.id, reason: "repetido" });
  };
  await excluir((t) => t.accountId === cheques);
  assert.equal(todos(state).filter((t) => t.name === "Luz").length, 1);
  const luz = "Date,Description,Amount\n12/10/2026,ELECTRICA,-80.00\n";
  const f = revisar(luz, cheques, state);
  assert.equal(f[0].candidatos.length, 1, "el excluido no se ofrece");
  state = await api.importBank(cuerpo(f, cheques, row => `enlazar:${row.candidatos[0].id}`));
  assert.equal(todos(state).filter((t) => t.name === "Luz").length, 1, "enlazar no revive el excluido");

  // Uno importado y luego excluido no vuelve a salir.
  await api.importModel(JSON.parse(inicio), { replace: true });
  await anotar({ name: "Luz", date: "2026-12-10", week: 2, amount: 80, accountId: cheques, paid: true });
  state = await api.importBank(cuerpo(f, cheques, () => "nuevo:variable:Luz"));
  await excluir((t) => !t.bank);
  assert.equal(revisar(luz, cheques, state)[0].motivo, "ya importado");
});

await check("detecta repetidos de cada huella sin confundir compras distintas", () => {
  const t=(id,ref,accountId=cheques)=>({id,accountId,date:"2026-12-24",section:"variable",name:"Compra QA",amount:9.99,...(ref?{bank:{ref,text:"Compra"}}:{})});
  const ids=rows=>findDuplicates(rows).map(pair=>pair.map(row=>row.id));
  assert.deepEqual(ids([t(1,"a"),t(2,"b"),t(3,"b")]),[[2,3]]);
  assert.deepEqual(ids([t(1,"a"),t(2,"b"),t(3,"a"),t(4,"b")]),[[1,3],[2,4]]);
  assert.deepEqual(ids([t(1,"a"),t(2,"b")]),[]);
  assert.deepEqual(ids([t(1,"a"),t(2,null),t(3,"b")]),[[1,2],[2,3]]);
  assert.deepEqual(ids([t(1,null),t(2,"a"),t(3,"b")]),[[1,2],[1,3]]);
  assert.deepEqual(ids([t(1,"a"),t(2,"a",ahorros)]),[]);
});

// --- dos aparatos -----------------------------------------------------------
await check("importar lo mismo en dos aparatos sin sincronizar no duplica", async () => {
  const base = JSON.parse(inicio);
  const importar = async () => {
    await api.importModel(structuredClone(base), { replace: true });
    await api.importBank(cuerpo(filas, cheques, elegir));
    return JSON.parse(JSON.stringify(api.exportModel()));
  };
  const a = await importar();
  const b = await importar();
  // El otro aparato repartió otros ids.
  const nuevos = new Map(b.txns.filter((t) => !base.txns.some((x) => x.id === t.id)).map((t, i) => [t.id, 9e14 + i]));
  for (const t of b.txns) { t.id = nuevos.get(t.id) ?? t.id; if (t.transferGroupId) t.transferGroupId += 50; }
  const choques = [];
  const unido = mergeModels(base, a, b, choques);
  assert.deepEqual(unido.txns.map((t) => [t.date, t.amount, t.accountId, t.name]).sort(), a.txns.map((t) => [t.date, t.amount, t.accountId, t.name]).sort());
  assert.deepEqual(choques, []);
  assert.equal(unido.txns.filter((t) => t.transferGroupId != null).length, 2);
});
await check("al encontrar repetidos incompatibles no se pierde la otra mitad de una transferencia", () => {
  const t = (id, accountId, ref, extra = {}) => ({ id, accountId, amount: 5, transferGroupId: null, bank: ref ? { ref, text: "" } : undefined, ...extra });
  const g = { transferGroupId: 7 };
  const quedan = (base, txns) => dedupeBankRows({ txns: base }, { txns, plans: [{ paidTxnId: 3 }] });
  const suelta = [t(3, 2, "r2"), t(1, 1, "r1", g), t(2, 2, "r2", g)];
  const snap = structuredClone(suelta);
  assert.throws(() => quedan([], suelta), { code: "BANK_IMPORT_CONFLICT" });
  assert.deepEqual(suelta, snap, "las dos clasificaciones quedan intactas");
  const vieja = t(3, 2, "r2");
  assert.throws(() => quedan([vieja], [vieja, t(1, 1, "r1", g), t(2, 2, "r2", g)]), { code: "BANK_IMPORT_CONFLICT" });
  assert.throws(() => quedan([vieja], [vieja, t(1, 1, null, g), t(2, 2, "r2", g)]), { code: "BANK_IMPORT_CONFLICT" });
  assert.equal(quedan([], [t(1, 1, "r1"), t(2, 2, "r1")]).txns.length, 2, "otra cuenta no es repetido");
});


await check("dedupe conserva evidencia revisada y vínculos de una pata sin huella", async () => {
  const {pairKey}=await import("./reconciliationReviews.js");
  const {planConflictKey}=await import("./planConfirmationConflicts.js");
  const t=(id,accountId,ref,extra={})=>({id,accountId,monthId:1,week:4,name:"Compra QA",date:"2026-12-24",section:"variable",amount:5,transferGroupId:null,bank:ref?{ref,text:""}:undefined,...extra});
  const original=t(1,1,"a"),copy=t(2,1,"a"),different=t(3,1,null);
  const event={action:"distinct",ids:[2,3],key:pairKey(copy,different),at:"2026-12-24T12:00:00Z"};
  const settings={reconciliationReviews:{"00000000-0000-4000-8000-000000000001":event}};
  const reviewed=dedupeBankRows({txns:[original]},{txns:[original,copy,different],settings});
  assert.deepEqual(reviewed.txns.map(t=>t.id),[1,2,3]);
  assert.deepEqual(reviewed.settings,settings);
  const conflicts={[planConflictKey(8,[2,3])]:{planId:8,ids:[2,3]}};
  const conflict=dedupeBankRows({txns:[original]},{txns:[original,copy,different],settings:{planConfirmationConflicts:conflicts}});
  assert.deepEqual(conflict.txns.map(t=>t.id),[1,2,3]);
  const g1=t(4,2,null,{transferGroupId:7}),g2=t(5,1,"a",{transferGroupId:7});
  const paid={txns:[original,g1,g2],plans:[{id:9,paidTxnId:4}]};
  const paidSnap=structuredClone(paid);
  assert.throws(()=>dedupeBankRows({txns:[original]},paid),{code:"BANK_IMPORT_CONFLICT"});
  assert.deepEqual(paid,paidSnap);
  const direct=dedupeBankRows({txns:[original]},{txns:[original,copy],plans:[{id:9,paidTxnId:2}]});
  assert.deepEqual(direct.txns.map(t=>t.id),[1]);assert.equal(direct.plans[0].paidTxnId,1);
});

await check("microtransacciones: no vincula comercios distintos aunque importe, día y cuenta coincidan", async () => {
  state = await api.importModel(JSON.parse(inicio), { replace: true });
  state = await anotar({name:"Alimentos",notes:"Cafetería QA",date:"2026-12-23",amount:2.5,accountId:cheques});
  const manual=todos(state).find(t=>t.notes==="Cafetería QA");
  const original=JSON.stringify(api.exportModel());
  const parking="Date,Description,Amount\n12/23/2026,PARKING QA,-2.50\n";
  const coffee="Date,Description,Amount\n12/23/2026,CAFETERIA QA,-2.50\n";
  const [p]=revisar(parking,cheques,state),[c]=revisar(coffee,cheques,state);
  for(const row of [p,c]){
    assert.equal(row.grupo,"revisar");assert.equal(row.sugerida,"");
    assert.deepEqual(row.candidatos.map(t=>t.id),[manual.id]);
  }
  assert.equal(JSON.stringify(api.exportModel()),original,"clasificar no guarda");
  await assert.rejects(async()=>api.importBank(cuerpo([p],cheques)),/Falta decidir/);
  assert.equal(JSON.stringify(api.exportModel()),original,"sin decisión, no hay escritura");
  // Two bank rows can both resemble the same manual row. Neither is reserved
  // or silently selected before the person decides.
  const rows=revisar(parking+"12/23/2026,CAFETERIA QA,-2.50\n",cheques,state);
  assert.deepEqual(rows.map(f=>f.sugerida),["",""]);
  assert.deepEqual(rows.map(f=>f.grupo),["revisar","revisar"]);
  await assert.rejects(async()=>api.importBank(cuerpo(rows,cheques,()=>`enlazar:${manual.id}`)),/cambió/);
  assert.equal(JSON.stringify(api.exportModel()),original,"dos enlaces al mismo movimiento no guardan ninguno");
  // Legitimate manual match is still linked explicitly; the other merchant is a separate purchase.
  const choose=f=>f.crudo.startsWith("PARKING")?"nuevo:variable:":`enlazar:${manual.id}`;
  state=await api.importBank(cuerpo(rows,cheques,choose));
  assert.equal(state.importado.nuevos,1);assert.equal(state.importado.enlazados,1);
  assert.equal(saldo(state,cheques),95,"ambas compras restan, no desaparecen $2.50");
  assert.equal(todos(state).find(t=>t.id===manual.id).bank.text,"CAFETERIA QA");
  assert.equal(todos(state).filter(t=>t.bank?.text==="PARKING QA").length,1);
  assert.ok(revisar(parking+"12/23/2026,CAFETERIA QA,-2.50\n",cheques,state).every(f=>f.grupo==="fuera"&&f.motivo==="ya importado"));
  state=await api.undo();assert.equal(JSON.stringify(api.exportModel()),original);
  state=await anotar({name:"Alimentos",notes:"Micro QA",date:"2026-12-23",amount:.01,accountId:cheques});
  const [tiny]=revisar("Date,Description,Amount\n12/23/2026,DISTINTO QA,-0.01\n",cheques,state);
  assert.equal(tiny.grupo,"revisar");assert.equal(tiny.sugerida,"");
});

console.log(`ok  importar del banco: ${n} comprobaciones`);

// Review decisions across many tiny rows: exclusions never block, duplicate
// link choices block both rows, and new purchases never conflict by amount.
{
  const row=(ref,grupo,accion)=>({fila:{ref,grupo},accion});
  const many=Array.from({length:120},(_,i)=>row(`r${i}`,"revisar",i===0?"enlazar:10":i===119?"enlazar:10":i===55?"":"nuevo:variable:"));
  many.push(row("outside","fuera","enlazar:10"));
  const result=reviewProgress(many);
  assertReview.deepEqual([...result.conflictos],["r0","r119"]);
  assertReview.deepEqual([...result.pendientes],["r55"]);
  assertReview.equal(result.porResolver.size,3);
  many[119].accion="nuevo:variable:";
  assertReview.equal(reviewProgress(many).conflictos.size,0);
  assertReview.equal(reviewProgress(many).porResolver.size,1);
  console.log("PASS review progress 120 rows: conflicts across pages, exclusions, independent new purchases");
}

// El estado vacío distingue «no hay cuentas» de «solo hay tarjetas»: en el
// segundo caso la cuenta sí existe, lo que no se puede es importar a una
// tarjeta, y el texto debe decirlo en vez de mandar a crear otra cuenta.
{
  const { readFileSync } = await import("node:fs");
  const jsx = readFileSync(new URL("../src/simple/ImportarBanco.jsx", import.meta.url), "utf8");
  assert.match(jsx, /soloTarjetas/, "el estado vacío debe distinguir el hogar con solo tarjetas");
  assert.match(jsx, /las tarjetas no se importan aquí/, "el texto debe explicar que las tarjetas no se importan");
  assert.match(jsx, /Primero crea la cuenta del banco/, "el texto de «sin cuentas» se conserva");
  console.log("PASS estado vacío: sin cuentas y solo-tarjetas dicen cosas distintas");
}
