/**
 * Horario del aviso de cierre (L1-2): la preferencia settings.cierrePorDia
 * tiene que sobrevivir al guardado del panel y llegar al snapshot.
 *
 * Lo que fija este archivo:
 *  - clientApi.patchSettings guarda un horario válido (7 enteros, 7–23) y
 *    state() lo devuelve tal cual.
 *  - Un horario inválido se rechaza sin tocar lo guardado.
 *  - patchSettings({ cierrePorDia: null }) borra la preferencia (vuelve el
 *    default de las 9 PM de la función).
 *  - migrateModel conserva un horario válido y descarta uno inválido, como
 *    hace con retos/topes/reglas: la clave no se pierde al cargar ni al
 *    sincronizar.
 *  - El snapshot incluye cierrePorDia solo si la preferencia es válida.
 *  - Más muestra el resumen real y abre el único editor, en Ajustes.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initialData } from "./initial.js";
import { seedToModel, clientApi, migrateModel, isBlankHousehold } from "../src/clientStore.js";
import { ritmoSnapshotDeEstado } from "../src/ritmoSnapshot.js";
import { normalizarHorarioCierre, horaCierrePorDia } from "../supabase/functions/ritmo-push/horarioCierre.js";
import { leerResumenHorarioAviso, resumenHorarioAviso } from "../src/simple/resumenHorarioAviso.js";

const key = "panel-financiero-model-v1", raw = new Map();
globalThis.localStorage = { getItem: k => raw.get(k) ?? null, setItem: (k, v) => raw.set(k, String(v)), removeItem: k => raw.delete(k) };

await clientApi.importModel(seedToModel(initialData(new Date(2026, 11, 24))), { replace: true });

const valido = [21, 21, 22, 21, 23, 20, 21];
const soloHorario = seedToModel(initialData(new Date(2026, 11, 24)));
assert.equal(isBlankHousehold(soloHorario), true, "semilla sin preferencia sigue vacía");
soloHorario.settings.cierrePorDia = valido;
assert.equal(isBlankHousehold(soloHorario), false, "un hogar con solo el horario no es vacío ni descartable");
delete soloHorario.settings.cierrePorDia;
assert.equal(isBlankHousehold(soloHorario), true, "restaurar el horario vuelve a la semilla");
await clientApi.patchSettings({ cierrePorDia: valido });
assert.deepEqual((await clientApi.state()).settings.cierrePorDia, valido, "patchSettings guarda el horario");
assert.deepEqual(JSON.parse(raw.get(key)).settings.cierrePorDia, valido, "el horario queda persistido");

for (const malo of [[21, 21], [21, 21, 21, 21, 21, 21, 24], [21, 21, 21, 21, 21, 21, 6], [21, 21, 21, 21, 21, 21, 21.5], "21", 21]) {
  await assert.rejects(async () => clientApi.patchSettings({ cierrePorDia: malo }), /siete horas enteras/);
}
assert.deepEqual((await clientApi.state()).settings.cierrePorDia, valido, "un horario inválido no toca lo guardado");

await clientApi.patchSettings({ cierrePorDia: null });
assert.equal((await clientApi.state()).settings.cierrePorDia, undefined, "null borra la preferencia");

const migrado = migrateModel({ ...seedToModel(initialData(new Date(2026, 11, 24))), settings: { cierrePorDia: valido } });
assert.deepEqual(migrado.settings.cierrePorDia, valido, "migrateModel conserva un horario válido");
const migradoMalo = migrateModel({ ...seedToModel(initialData(new Date(2026, 11, 24))), settings: { cierrePorDia: [1, 2, 3] } });
assert.equal(migradoMalo.settings.cierrePorDia, undefined, "migrateModel descarta un horario inválido");

const estado = await clientApi.state();
const sinPreferencia = ritmoSnapshotDeEstado(estado);
assert.equal("cierrePorDia" in sinPreferencia, false, "sin preferencia el snapshot no lleva la clave");
await clientApi.patchSettings({ cierrePorDia: valido });
const conPreferencia = ritmoSnapshotDeEstado(await clientApi.state());
assert.deepEqual(conPreferencia.cierrePorDia, valido, "el snapshot lleva el horario guardado");

assert.equal(normalizarHorarioCierre(valido)?.length, 7);
assert.equal(horaCierrePorDia(valido, "2026-12-28"), 21, "lunes 28 dic 2026 → primera hora");
assert.equal(horaCierrePorDia(null, "2026-12-28"), 21, "sin preferencia → 9 PM");

const tarjeta = readFileSync(new URL("../src/simple/NotificacionesWidget.jsx", import.meta.url), "utf8");
assert.match(tarjeta, /Hora del aviso de cierre/, "la tarjeta enseña la sección del horario");
assert.match(tarjeta, /#\/herramientas\/ajustes#ajustes-cierre/, "Más abre directamente el editor en Ajustes");
assert.doesNotMatch(tarjeta, /patchSettings\(\{ cierrePorDia/, "no hay dos editores con acciones de guardado diferentes");
const editor = readFileSync(new URL("../src/pages/HorarioCierre.jsx",import.meta.url),"utf8");
assert.match(editor,/id="ajustes-cierre"/);
assert.match(editor,/patchSettings\(\{ cierrePorDia/,"el editor canónico conserva guardado");
assert.match(editor,/DIAS\.map/,"el editor cubre los siete días");
assert.equal(resumenHorarioAviso({}),"9 PM todos los días (predeterminado).");
assert.equal(resumenHorarioAviso({cierrePorDia:[19,19,19,19,19,19,19]}),"7 PM todos los días.");
assert.match(leerResumenHorarioAviso(),/Mié 10 PM/,"el resumen lee el horario persistido");
assert.equal(resumenHorarioAviso({cierrePorDia:[21,22]}),null,"no mostrar horas por defecto si el dato es inválido");
const dato = raw.get(key);
raw.set(key,"{dañado");
assert.equal(leerResumenHorarioAviso(),null);
assert.equal(raw.get(key),"{dañado","lectura no modifica el hogar");
raw.set(key,dato);

console.log("PASS horario de cierre: persistencia en clientStore, validación, snapshot, resumen Más y editor Ajustes");
