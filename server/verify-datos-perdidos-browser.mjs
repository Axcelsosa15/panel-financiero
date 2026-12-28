/**
 * Datos que se podían perder, en un navegador de verdad y con IndexedDB real:
 *  1. Al abrir la versión nueva, las copias que estaban en localStorage pasan a
 *     IndexedDB y se pueden restaurar desde la app.
 *  2. Con un hogar de 4,300 movimientos caben a la vez el hogar, su respaldo y
 *     varias copias diarias.
 *  3. El aviso de «lo mismo en dos aparatos» se ve y funciona en los dos diseños.
 *  4. Con los datos dañados se descarga la copia tal cual, sin consola.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";
import { guardarChoques } from "../src/sync/choques.js";
import { textoRespaldo } from "./leerRespaldoBrowser.mjs";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const now = new Date("2026-12-22T12:00:00-05:00");
const vacio = seedToModel(initialData(now));
const mes = vacio.months[0];
const fecha = `${mes.year}-${String(mes.month).padStart(2, "0")}-18`;
const hogar = (cuantos, nombre = "Compra") => ({
  ...structuredClone(vacio),
  txns: Array.from({ length: cuantos }, (_, i) => ({
    id: i + 1, monthId: mes.id, week: 3, section: "variable", name: `${nombre} ${i + 1}`, date: fecha, time: null, mood: null, amount: 10 + (i % 90),
    notes: "Movimiento de prueba con una nota normal", paid: null, method: null, sortOrder: i + 1, accountId: null, transferGroupId: null, transferLeg: null,
  })),
});
fs.mkdirSync("qa-screenshots", { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });

async function abrir({ ancho = 390, datos }) {
  const context = await browser.newContext({ viewport: { width: ancho, height: 844 }, timezoneId: "America/New_York", serviceWorkers: "block", reducedMotion: "reduce" });
  const page = await context.newPage();
  const errores = [];
  page.on("pageerror", (error) => errores.push(String(error)));
  page.on("dialog", (dialog) => dialog.accept());
  await page.clock.setFixedTime(now);
  await page.goto("http://127.0.0.1:4173/panel-financiero/manifest.webmanifest");
  await page.evaluate((datos) => { for (const [k, v] of Object.entries(datos)) localStorage.setItem(k, v); }, datos);
  return { context, page, errores };
}
async function hasta(page, cumple, que, arg) {
  for (let i = 0; i < 150; i += 1) {
    if (await page.evaluate(cumple, arg)) return;
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  throw new Error(`no llegó a tiempo: ${que}`);
}
const vivo = (page) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const cabe = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

try {
  // 1 y 2. Copias viejas y hogar grande.
  {
    const grande = hogar(4300);
    const vieja = hogar(3, "De la copia vieja");
    const { context, page, errores } = await abrir({ datos: {
      [key]: JSON.stringify(grande),
      [`${key}.historial`]: JSON.stringify({ copies: [{ id: "2026-12-20", day: "2026-12-20", savedAt: "2026-12-20T15:00:00.000Z", txnCount: 3, model: vieja }] }),
      [`${key}.respaldo`]: JSON.stringify({ savedAt: "2026-12-19T15:00:00.000Z", label: "antes de importar JSON", model: vieja }),
    } });
    await page.goto(`${base}/ajustes`);
    await hasta(page, (k) => !localStorage.getItem(`${k}.historial`) && localStorage.getItem(`${k}.respaldo`).length < 200, "las copias pasan a IndexedDB", key);
    assert.ok((await textoRespaldo(page)).includes("De la copia vieja"), "el respaldo de antes sigue entero");

    const copias = page.locator(".ayuda-respaldo");
    await hasta(page, () => document.querySelectorAll(".ayuda-respaldo").length >= 1, "se listan las copias");
    await copias.filter({ hasText: "3 movimientos" }).getByRole("button", { name: "Restaurar esta copia" }).click();
    await hasta(page, (k) => JSON.parse(localStorage.getItem(k)).txns.length === 3, "se restaura la copia", key);
    const aviso = page.locator(".backup-notice");
    await aviso.getByText("antes de restaurar una copia").waitFor();
    await aviso.getByRole("button", { name: "Deshacer" }).click();
    await hasta(page, (k) => JSON.parse(localStorage.getItem(k)).txns.length === 4300, "vuelve el hogar grande", key);
    // Lo de antes de deshacer también quedó respaldado.
    await aviso.getByText("antes de restaurar el respaldo").waitFor();
    const uso = await page.evaluate(() => Object.entries(localStorage).reduce((n, [k, v]) => n + k.length + v.length, 0));
    const solo = (await page.evaluate((k) => localStorage.getItem(k).length, key));
    assert.ok(uso < solo * 1.1, `localStorage guarda ${uso} caracteres para un hogar de ${solo}`);
    assert.deepEqual(errores, []);
    console.log(`ok  copias en IndexedDB: 4,300 movimientos ocupan ${uso} caracteres de localStorage`);
    await context.close();
  }

  // Probar una copia usa sus datos, no la ficha; nunca restaura el hogar.
  for (const ancho of [320, 390, 430]) {
    const actual = hogar(8), vieja = hogar(3);
    const { context, page, errores } = await abrir({ ancho, datos: {
      [key]: JSON.stringify(actual),
      [`${key}.historial`]: JSON.stringify({ copies: [{ id: "2026-12-20", day: "2026-12-20", savedAt: "2026-12-20T15:00:00.000Z", txnCount: 3, model: vieja }] }),
      [`${key}.respaldo`]: JSON.stringify({ savedAt: "2026-12-19T15:00:00.000Z", label: "antes de importar JSON", model: vieja }),
    } });
    await page.goto(`${base}/ajustes`);
    await hasta(page, (k) => JSON.parse(localStorage.getItem(`${k}.respaldo`) || "null")?.db, "respaldo migrado", key);
    const snapshot = await vivo(page);
    const respaldo = await textoRespaldo(page);
    await page.getByRole("button", { name: "Probar respaldo" }).click();
    await page.getByText(/Lectura y cálculo verificados · 3 movimientos/).waitFor();
    assert.deepEqual(await vivo(page), snapshot);
    assert.equal(await textoRespaldo(page), respaldo);
    await page.getByRole("button", { name: "Probar copia" }).click();
    await page.getByText(/Lectura y cálculo verificados · 3 movimientos/).waitFor();
    assert.deepEqual(await vivo(page), snapshot);
    assert.equal(await textoRespaldo(page), respaldo);
    assert.ok(await cabe(page));
    assert.deepEqual(errores, []);
    await context.close();
    console.log(`ok  probar respaldo y última copia, sin escritura, ${ancho}px`);
  }

  // En móvil, un rechazo silencioso al guardar la nueva ficha del respaldo
  // debe bloquear Restaurar sin alterar el hogar ni perder la copia anterior.
  {
    const actual = hogar(8, "Hogar actual");
    const vieja = hogar(3, "Respaldo anterior");
    const { context, page, errores } = await abrir({ datos: {
      [key]: JSON.stringify(actual),
      [`${key}.respaldo`]: JSON.stringify({ savedAt: "2026-12-19T15:00:00.000Z", label: "antes de importar JSON", model: vieja }),
    } });
    await page.goto(`${base}/ajustes`);
    await hasta(page, (k) => JSON.parse(localStorage.getItem(`${k}.respaldo`) || "null")?.db, "respaldo migrado", key);
    const respaldo = await textoRespaldo(page);
    await page.evaluate((backupKey) => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k, value) {
        if (k !== backupKey) original.call(this, k, value);
      };
    }, `${key}.respaldo`);
    const aviso = page.locator(".backup-notice");
    await aviso.getByRole("button", { name: "Deshacer" }).click();
    await page.getByText(/almacenamiento del navegador está lleno/).first().waitFor();
    assert.equal((await vivo(page)).txns.length, 8);
    assert.equal(await textoRespaldo(page), respaldo);
    assert.ok(await cabe(page));
    await page.reload(); // La escritura del navegador funciona otra vez.
    await page.locator(".backup-notice").getByRole("button", { name: "Deshacer" }).click();
    await hasta(page, (k) => JSON.parse(localStorage.getItem(k)).txns.length === 3, "se restaura al reintentar", key);
    assert.deepEqual(errores, []);
    console.log("ok  móvil: el respaldo no confirmado bloquea la restauración y permite reintentar");
    await context.close();
  }

  // La ficha puede haberse escrito correctamente y fallar justo al leerla.
  // La restauración abortada no debe convertir el respaldo en una copia de lo
  // que ya está vivo (perdiendo el hogar que se quería recuperar).
  {
    const actual = hogar(8, "Hogar actual");
    const vieja = hogar(3, "Respaldo anterior");
    const { context, page, errores } = await abrir({ datos: {
      [key]: JSON.stringify(actual),
      [`${key}.respaldo`]: JSON.stringify({ savedAt: "2026-12-19T15:00:00.000Z", label: "antes de importar JSON", model: vieja }),
    } });
    await page.goto(`${base}/ajustes`);
    await hasta(page, (k) => JSON.parse(localStorage.getItem(`${k}.respaldo`) || "null")?.db, "respaldo migrado", key);
    const respaldo = await textoRespaldo(page);
    await page.evaluate((backupKey) => {
      const set = Storage.prototype.setItem;
      const get = Storage.prototype.getItem;
      let fallarLectura = false;
      Storage.prototype.setItem = function(k, value) {
        set.call(this, k, value);
        if (k === backupKey) fallarLectura = true;
      };
      Storage.prototype.getItem = function(k) {
        if (k === backupKey && fallarLectura) {
          fallarLectura = false;
          throw new Error("lectura de respaldo falló");
        }
        return get.call(this, k);
      };
    }, `${key}.respaldo`);
    await page.locator(".backup-notice").getByRole("button", { name: "Deshacer" }).click();
    await page.getByText(/almacenamiento del navegador está lleno/).first().waitFor();
    assert.equal((await vivo(page)).txns.length, 8);
    // Recargamos para recuperar acceso normal al storage, no para restaurar
    // la copia anterior: esta ya debe haber quedado conservada en el disco.
    await page.reload();
    assert.equal(await textoRespaldo(page), respaldo);
    assert.ok(await cabe(page));
    await page.locator(".backup-notice").getByRole("button", { name: "Deshacer" }).click();
    await hasta(page, (k) => JSON.parse(localStorage.getItem(k)).txns.length === 3, "se restaura al reintentar", key);
    await page.locator(".backup-notice").getByRole("button", { name: "Deshacer" }).click();
    await hasta(page, (k) => JSON.parse(localStorage.getItem(k)).txns.length === 8, "se puede deshacer el reintento", key);
    assert.deepEqual(errores, []);
    console.log("ok  móvil: falló la lectura de confirmación, se conserva el respaldo anterior y vuelve al reintentar");
    await context.close();
  }

  // 3. Aviso de choques, en los dos diseños y dos anchos.
  const conChoques = guardarChoques(hogar(3), [
    { lista: "txns", fila: 1, nombre: "Compra 1", ruta: ["amount"], queda: 10, descartado: 45.5 },
    { lista: "txns", fila: 2, nombre: "Compra 2", ruta: ["notes"], queda: "Una nota bastante larga que se escribió en el móvil", descartado: "Otra nota larga que se escribió en la computadora" },
  ], "2026-12-22T10:00:00.000Z");
  for (const [ancho, ruta] of [[390, "/hoy"], [390, "/panorama"], [1440, "/hoy"], [1440, "/panorama"]]) {
    const { context, page, errores } = await abrir({ ancho, datos: { [key]: JSON.stringify(conChoques) } });
    await page.goto(`${base}${ruta}`);
    const aviso = page.getByRole("region", { name: "Cambios que chocaron" });
    await aviso.waitFor();
    await aviso.getByText("Quedó $10. Se descartó $45.50.").waitFor();
    assert.ok(await cabe(page), `${ancho} ${ruta}: cabe a lo ancho`);
    for (const boton of await aviso.getByRole("button").all()) assert.ok((await boton.boundingBox()).height >= 44, "botones de 44 px");
    await page.screenshot({ path: `qa-screenshots/68-choques-${ancho}${ruta.replace("/", "-")}.png` });
    await aviso.getByRole("button", { name: "Usar $45.50 en Compra 1: monto" }).click();
    await hasta(page, (k) => JSON.parse(localStorage.getItem(k)).txns[0].amount === 45.5, "se usa el descartado", key);
    await aviso.getByRole("button", { name: /^Dejar/ }).click();
    await aviso.waitFor({ state: "detached" });
    const queda = await vivo(page);
    assert.equal(queda.txns[1].notes, conChoques.txns[1].notes);
    assert.equal("syncConflicts" in queda.settings, false);
    assert.deepEqual(errores, []);
    console.log(`ok  aviso de choques ${ancho} ${ruta}`);
    await context.close();
  }

  // 4. Datos dañados.
  const roto = JSON.stringify(hogar(3)).slice(0, -40);
  for (const ruta of ["/hoy", "/panorama"]) {
    const { context, page } = await abrir({ datos: { [key]: roto } });
    await page.goto(`${base}${ruta}`);
    await page.getByRole("heading", { name: "No se pudo cargar el panel" }).waitFor();
    assert.doesNotMatch(await page.locator(".app-main").innerText(), /consola|herramientas de desarrollo|Application/i);
    const [bajada] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Descargar copia dañada" }).click()]);
    assert.equal(bajada.suggestedFilename(), "panel-financiero-2026-12-22-danado.json");
    assert.equal(fs.readFileSync(await bajada.path(), "utf8"), roto, "baja exactamente lo guardado");
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), roto, "y no lo toca");
    assert.ok(await cabe(page));
    await page.screenshot({ path: `qa-screenshots/69-danado${ruta.replace("/", "-")}.png` });
    console.log(`ok  copia dañada ${ruta}`);
    await context.close();
  }
  // A previous damaged snapshot may be the only recoverable copy of older
  // data. Never replace it or claim that an ignored setItem saved a copy.
  for(const mode of ["prior","ignored"]){
    const current=JSON.stringify(hogar(4,"Nueva copia QA")).slice(0,-36),prior=JSON.stringify(hogar(7,"Copia previa QA")).slice(0,-23);
    const qkey=`${key}.cuarentena`,data={[key]:current};
    if(mode==="prior")data[qkey]=prior;
    const {context,page}=await abrir({datos:data});
    if(mode==="ignored")await page.addInitScript(qkey=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===qkey)return;return original.call(this,k,v);};},qkey);
    try{
      await page.goto(`${base}/hoy`);await page.getByRole("heading",{name:"No se pudo cargar el panel"}).waitFor();
      const text=await page.locator(".app-main").innerText();
      if(mode==="prior")assert.match(text,/no lo sobrescribió ni reemplazó otra copia dañada previa/i);
      else assert.match(text,/no se confirmó otra copia/i);
      assert.doesNotMatch(text,/apartó una copia igual/i);
      const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Descargar copia dañada"}).click()]);
      assert.equal(fs.readFileSync(await download.path(),"utf8"),current);
      const earlier=page.getByRole("button",{name:"Descargar copia anterior apartada",exact:true});
      if(mode==="prior"){
        await earlier.waitFor({timeout:3000});
        const [old]=await Promise.all([page.waitForEvent("download"),earlier.click()]);
        assert.equal(fs.readFileSync(await old.path(),"utf8"),prior);
        assert.match(old.suggestedFilename(),/-danado-anterior\.json$/);
      }else assert.equal(await earlier.count(),0);

      assert.equal(await page.evaluate(k=>localStorage.getItem(k),key),current);
      assert.equal(await page.evaluate(k=>localStorage.getItem(k),qkey),mode==="prior"?prior:null);
      assert.ok(await cabe(page));console.log("PASS prior quarantine retained and readback honest",mode);
    }finally{await context.close();}
  }
  // Both layouts and narrow displays offer both exact originals without
  // ever restarting, replacing, or silently restoring either payload.
  for(const [ancho,ruta] of [[320,"/hoy"],[390,"/panorama"],[430,"/hoy"]]){
    const current=JSON.stringify(hogar(4,"Actual QA")).slice(0,-32),prior=JSON.stringify(hogar(7,"Anterior QA")).slice(0,-24);
    const qkey=`${key}.cuarentena`,{context,page}=await abrir({ancho,datos:{[key]:current,[qkey]:prior}});
    try{
      await page.goto(base+ruta);await page.getByRole("heading",{name:"No se pudo cargar el panel"}).waitFor();
      for(const [label,raw] of [["Descargar copia dañada",current],["Descargar copia anterior apartada",prior]]){
        const [file]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:label,exact:true}).click()]);
        assert.equal(fs.readFileSync(await file.path(),"utf8"),raw);
      }
      assert.deepEqual(await page.evaluate(({key,qkey})=>[localStorage.getItem(key),localStorage.getItem(qkey)],{key,qkey}),[current,prior]);
      assert.ok(await cabe(page));
      // Another tab may have removed the earlier copy since the error opened.
      await page.evaluate(({key,qkey})=>localStorage.setItem(qkey,localStorage.getItem(key)),{key,qkey});
      const dialog=page.waitForEvent("dialog");const click=page.getByRole("button",{name:"Descargar copia anterior apartada",exact:true}).click();
      const alert=await dialog;assert.match(alert.message(),/ya no está disponible como archivo distinto/);await click; // abrir() handles the alert.
      assert.deepEqual(await page.evaluate(({key,qkey})=>[localStorage.getItem(key),localStorage.getItem(qkey)],{key,qkey}),[current,current]);
      console.log("PASS both quarantined originals downloadable and stale prior handled",ancho,ruta);
    }finally{await context.close();}
  }
} finally {
  await browser.close();
}
console.log("verify-datos-perdidos-browser: ok");
