/**
 * Ensayo de restauración (server/ensayo-restauracion.js): que el ensayo pase
 * con un hogar bueno y que de verdad atrape lo que no cuadra.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { seedToModel } from "../src/clientStore.js";
import { ensayarRestauracion, informe } from "./ensayo-restauracion.js";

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

console.log("PASS ensayo de restauración");
