/**
 * Ensayo de restauración (server/ensayo-restauracion.js): que el ensayo pase
 * con un hogar bueno y que de verdad atrape lo que no cuadra.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { seedToModel } from "../src/clientStore.js";
import { ensayarRestauracion, informe, motivoSinDatos } from "./ensayo-restauracion.js";

const seed = JSON.parse(fs.readFileSync(new URL("./seed-data.json", import.meta.url), "utf8"));
const bueno = { formatVersion: 1, ...seedToModel(seed) };

let r = await ensayarRestauracion(structuredClone(bueno));
assert.equal(r.ok, true, r.fallas.join(" | "));
assert.equal(r.conteos.txns.restaurado, bueno.txns.length);
assert.ok(r.filas.some((f) => f.nombre === "deshacer la restauración devuelve el hogar anterior" && f.ok));
const texto = informe(r, "prueba");
assert.match(texto, /PASS la restauración devuelve el mismo hogar/);
console.log("ok  un respaldo bueno se restaura igual");

// Una sección que Importar no conoce se perdería: el ensayo lo dice.
r = await ensayarRestauracion({ ...structuredClone(bueno), seccionNueva: [{ id: 1 }] });
assert.equal(r.ok, false);
assert.match(r.fallas.join(" "), /seccionNueva/);
console.log("ok  atrapa una sección que se perdería");

// Un respaldo que Importar rechaza: no se toca nada y se explica.
const roto = structuredClone(bueno);
roto.household = { id: 1, name: "" };
roto.settings = { ...roto.settings, householdName: "" };
r = await ensayarRestauracion(roto);
assert.equal(r.ok, false);
assert.match(r.fallas[0], /no pasa la validación de Importar/);
console.log("ok  explica un respaldo que Importar rechaza");

// Importar descarta filas que no entiende: el ensayo compara contra el archivo.
r = await ensayarRestauracion({ ...structuredClone(bueno), plans: [{ id: 1, name: "", amount: 123 }] });
assert.equal(r.ok, false, "un gasto planeado descartado no puede dar PASS");
assert.match(r.fallas.join(" "), /filas de plans: el archivo trae 1 y se restauran 0/);
console.log("ok  atrapa filas que Importar descartaría");

// Nombres viejos de las listas siguen contando como el mismo dato.
const viejo = structuredClone(bueno);
viejo.transactions = viejo.txns; delete viejo.txns;
r = await ensayarRestauracion(viejo);
assert.equal(r.ok, true, r.fallas.join(" | "));
console.log("ok  acepta el nombre viejo transactions");

// El motivo de un rechazo no enseña nombres ni montos del archivo.
const crudo = "Deuda «ACREEDOR PRIVADO»: monto no válido («1234.56»), fila 7";
const limpio = motivoSinDatos(crudo);
assert.ok(!limpio.includes("ACREEDOR") && !limpio.includes("1234") && !limpio.includes("7"), limpio);
assert.match(limpio, /monto no válido/);
const deuda = structuredClone(bueno);
deuda.debts[0] = { ...deuda.debts[0], name: "ACREEDOR PRIVADO", currentBalance: "SECRETO 99" };
r = await ensayarRestauracion(deuda);
assert.equal(r.ok, false, "un monto en texto se rechaza");
const texto2 = informe(r, "prueba");
assert.ok(!texto2.includes("ACREEDOR PRIVADO") && !texto2.includes("SECRETO") && !texto2.includes("99"), texto2);
console.log("ok  el informe no enseña nombres ni montos de un respaldo rechazado");

console.log("PASS ensayo de restauración");
