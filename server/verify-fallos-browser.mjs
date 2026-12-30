/**
 * «Fallos de la app» en Más, contra la build de Pages. Solo en CI.
 *
 * Fija lo que las pruebas de Node no ven:
 *  - Sin fallos, la tarjeta lo dice (estado vacío) y no inventa una lista.
 *  - Un fallo anotado en el aparato sale con su pantalla, sus veces y
 *    «todavía no sube a la nube», sin cuenta conectada.
 *  - En el teléfono (390 px) la tarjeta no desborda y sus botones se tocan
 *    con el dedo; en la computadora también se ve.
 *  - Abrir la tarjeta no cambia el hogar guardado.
 *  - Lo de versiones anteriores va aparte, plegado.
 *  - Los vigilantes de verdad: un congelón, un salto, una recarga en bucle y
 *    una página que no baja salen en la tarjeta; un «¿seguro?» abierto,
 *    recargar a mano, cambiar de página con Atrás o usar un filtro, no.
 *  - Con cuenta, un fallo atascado de antes sube y «Probar el registro» recorre
 *    la cadena entera con el cliente real de Supabase (servidor falso que
 *    rechaza orígenes como la base). Si no deja subir, la tarjeta lo dice.
 */
import "./browserFailureAnnotation.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const base = "http://127.0.0.1:4173/panel-financiero/#";
const key = "panel-financiero-model-v1";
const ERRORES_KEY = "panel-financiero-errores-v1";
const model = seedToModel(initialData());
const fallo = {
  ocurrio_at: "2026-12-25T19:05:00.000Z",
  origen: "pantalla",
  mensaje: "No se pudo pintar Mes",
  pila: null,
  ruta: "#/plan/mes",
  version: "index-QA.js",
  aparato: "móvil",
  veces: 3,
};

const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function abrir({ width, conFallo, vigente = true }) {
  const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce", hasTouch: width < 700, isMobile: width < 700 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(String(error)));
  // La versión en uso solo se sabe con la página abierta: es el script principal.
  const html = await (await fetch(base.replace("#", ""))).text();
  const version = /assets\/(index-[\w-]+\.js)/.exec(html)[1];
  await page.addInitScript(({ key, model, ERRORES_KEY, cola }) => {
    if (!sessionStorage.getItem("qa-sembrado")) {
      localStorage.setItem(key, JSON.stringify(model));
      if (cola.length) localStorage.setItem(ERRORES_KEY, JSON.stringify({ cola, vistos: {} }));
      sessionStorage.setItem("qa-sembrado", "1");
    }
  }, { key, model, ERRORES_KEY, cola: conFallo ? [{ ...fallo, version: vigente ? version : fallo.version }] : [] });
  await page.goto(`${base}/mas`);
  const tarjeta = page.locator("section.s-fallos");
  await tarjeta.getByRole("heading", { name: "Fallos de la app" }).waitFor();
  await tarjeta.getByRole("button", { name: "Volver a buscar" }).waitFor();
  return { context, page, tarjeta, pageErrors };
}

try {
  // --- vacío ---------------------------------------------------------------
  {
    const { context, tarjeta, pageErrors } = await abrir({ width: 390, conFallo: false });
    await assert.doesNotReject(tarjeta.getByText("Este aparato no tiene fallos anotados en la versión que usas.").waitFor({ timeout: 5000 }));
    assert.equal(await tarjeta.locator(".s-fallo").count(), 0);
    assert.equal(await tarjeta.getByRole("button", { name: "Copiar informe" }).count(), 0, "sin lista no hay nada que copiar");
    assert.deepEqual(pageErrors, []);
    await context.close();
    console.log("ok  sin fallos lo dice");
  }

  // --- con un fallo del aparato, en el teléfono ------------------------------
  {
    const { context, page, tarjeta, pageErrors } = await abrir({ width: 390, conFallo: true });
    const antes = await page.evaluate((k) => localStorage.getItem(k), key);
    const fila = tarjeta.locator(".s-fallo");
    await fila.first().waitFor();
    assert.equal(await fila.count(), 1);
    const texto = await fila.first().innerText();
    assert.match(texto, /Una pantalla no se pudo mostrar/);
    assert.match(texto, /Grave/);
    assert.match(texto, /Presupuesto · Mes · 3 veces · móvil/);
    assert.doesNotMatch(texto, /No se pudo pintar Mes/, "lo técnico va plegado");
    await fila.first().getByText("Detalle técnico").click();
    await fila.first().getByText("No se pudo pintar Mes · todavía no sube a la nube").waitFor();
    assert.match(texto, /\b(AM|PM)\b/, "hora de 12 horas");
    await tarjeta.getByText("Entra a tu cuenta para ver también los de tus otros aparatos.").waitFor();

    await tarjeta.scrollIntoViewIfNeeded();
    const medidas = await page.evaluate(() => {
      const card = document.querySelector("section.s-fallos");
      const r = card.getBoundingClientRect();
      const botones = [...card.querySelectorAll("button, summary")].map((b) => Math.round(b.getBoundingClientRect().height));
      return { right: r.right, ancho: innerWidth, scroll: document.documentElement.scrollWidth, botones };
    });
    assert.ok(medidas.right <= medidas.ancho + 0.5, `la tarjeta cabe: ${medidas.right} > ${medidas.ancho}`);
    assert.ok(medidas.scroll <= medidas.ancho, "la página no se desliza de lado");
    assert.ok(medidas.botones.length === 4 && medidas.botones.every((h) => h >= 44), `botones tocables: ${medidas.botones}`);
    await tarjeta.screenshot({ path: "qa-screenshots/fallos-movil.png" });

    await tarjeta.getByRole("button", { name: "Probar el registro" }).click();
    await tarjeta.getByText("En este aparato funciona. Entra a tu cuenta para comprobar también la nube.").waitFor();
    await tarjeta.getByRole("button", { name: "Volver a buscar" }).click();
    await fila.first().waitFor();
    assert.equal(await page.evaluate((k) => localStorage.getItem(k), key), antes, "mirar los fallos no cambia el hogar");
    assert.deepEqual(pageErrors, []);
    await context.close();
    console.log("ok  el fallo del aparato se ve en el teléfono, sin desborde");
  }

  // --- computadora -----------------------------------------------------------
  {
    const { context, tarjeta, pageErrors } = await abrir({ width: 1280, conFallo: true });
    await tarjeta.locator(".s-fallo").first().waitFor();
    assert.ok(await tarjeta.isVisible());
    await tarjeta.screenshot({ path: "qa-screenshots/fallos-escritorio.png" });
    assert.deepEqual(pageErrors, []);
    await context.close();
    console.log("ok  también en la computadora");
  }

  // --- de otra versión -------------------------------------------------------
  {
    const { context, tarjeta } = await abrir({ width: 390, conFallo: true, vigente: false });
    await tarjeta.getByText("Este aparato no tiene fallos anotados en la versión que usas.").waitFor();
    assert.equal(await tarjeta.locator(".s-fallo").first().isVisible(), false);
    await tarjeta.getByText("De versiones anteriores (1)").click();
    await tarjeta.locator(".s-fallo").first().waitFor();
    await context.close();
    console.log("ok  lo de versiones anteriores va aparte");
  }

  // --- con cuenta: subir, leer de vuelta y enseñar un rechazo ----------------
  {
    const supabaseUrl = "https://fake-proyecto.supabase.co";
    const user = { id: "00000000-0000-0000-0000-0000000000aa", aud: "authenticated", role: "authenticated", email: "axcel@ejemplo.com", app_metadata: {}, user_metadata: {}, created_at: "2026-12-01T00:00:00Z" };
    const filas = [];
    let hogar = null;
    let cerrada = false;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    await context.route(`${supabaseUrl}/**`, async (route) => {
      const pedido = route.request();
      const { pathname } = new URL(pedido.url());
      const responder = (status, body) => route.fulfill({ status, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*", "content-type": "application/json" }, body: body == null ? "" : JSON.stringify(body) });
      if (pedido.method() === "OPTIONS") return responder(200, null);
      if (pathname === "/auth/v1/token") return responder(200, { access_token: "t", token_type: "bearer", expires_in: 31536000, expires_at: 4102444800, refresh_token: "r", user });
      if (pathname === "/auth/v1/user") return responder(200, user);
      if (pathname === "/rest/v1/rpc/panel_commit") {
        const datos = JSON.parse(pedido.postData());
        hogar = { user_id: user.id, model: datos.p_model, rev: (hogar?.rev || 0) + 1, device: datos.p_device, updated_at: new Date().toISOString() };
        return responder(200, { applied: true, revision: hogar.rev, updatedAt: hogar.updated_at });
      }
      const uno = (pedido.headers().accept || "").includes("pgrst.object");
      if (pathname === "/rest/v1/panel_state") return hogar ? responder(200, uno ? hogar : [hogar]) : uno ? responder(406, { code: "PGRST116", message: "zero rows" }) : responder(200, []);
      if (pathname === "/rest/v1/panel_errors" && pedido.method() === "POST") {
        const nuevas = JSON.parse(pedido.postData());
        if (cerrada) return responder(403, { code: "42501", message: "permission denied" });
        if (nuevas.some((f) => !["pantalla", "codigo", "promesa", "sync"].includes(f.origen))) return responder(400, { code: "23514", message: "check" });
        filas.unshift(...nuevas);
        return responder(201, null);
      }
      if (pathname === "/rest/v1/panel_errors") return responder(200, filas);
      return responder(200, []);
    });
    const page = await context.newPage();
    await page.addInitScript(({ key, model, ERRORES_KEY, supabaseUrl, viejo }) => {
      localStorage.setItem(`${key}.supabase`, JSON.stringify({ url: supabaseUrl, key: "clave-anon-de-prueba-0123456789" }));
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, JSON.stringify(model));
      localStorage.setItem(ERRORES_KEY, JSON.stringify({ cola: [viejo], vistos: {} }));
    }, { key, model, ERRORES_KEY, supabaseUrl, viejo: { ...fallo, origen: "trazabilidad", mensaje: "desglose roto" } });
    await page.goto(`${base}/mas`);
    const entrar = page.getByRole("form", { name: "Entrar" });
    await entrar.getByLabel("Correo").fill(user.email);
    await entrar.getByLabel("Contraseña").fill("clave-de-prueba");
    await entrar.getByRole("button", { name: "Entrar" }).click();
    const tarjeta = page.locator("section.s-fallos");
    for (let i = 0; i < 100 && !filas.length; i += 1) await page.waitForTimeout(100);
    assert.deepEqual(filas.map((f) => [f.origen, f.mensaje]), [["codigo", "[cifra] desglose roto"]], "el fallo atascado por su origen por fin sube");
    await tarjeta.getByRole("button", { name: "Probar el registro" }).click();
    await tarjeta.getByText("Funciona: guardó aquí, subió a la nube y se leyó de vuelta.").waitFor();
    await tarjeta.getByRole("button", { name: "Volver a buscar" }).click();
    await tarjeta.getByText(/^Último envío a la nube: .*(AM|PM)\.$/).waitFor();
    await tarjeta.getByText("De versiones anteriores (1)").waitFor();
    assert.equal(await tarjeta.getByText("Comprobación del registro").count(), 0, "la fila de prueba no se enseña como fallo");
    cerrada = true;
    await tarjeta.getByRole("button", { name: "Probar el registro" }).click();
    await tarjeta.getByText("En este aparato funciona, pero no se pudo subir a la nube. (42501)").waitFor();
    await context.close();
    console.log("ok  con cuenta sube lo atascado, prueba la cadena y dice si la nube no deja");
  }

  // --- los vigilantes, provocando cada problema ------------------------------
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
    const page = await context.newPage();
    page.on("dialog", async (dialog) => { await new Promise((r) => { setTimeout(r, 1800); }); await dialog.dismiss(); });
    await page.addInitScript(({ key, model }) => {
      sessionStorage.setItem("panel.vigilar", "1");
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
    }, { key, model });
    const cola = () => page.evaluate((k) => (JSON.parse(localStorage.getItem(k) || "null")?.cola || []).map((f) => f.mensaje), ERRORES_KEY);
    const espera = async (marca) => {
      for (let i = 0; i < 50; i += 1) {
        if ((await cola()).some((m) => m.startsWith(`[${marca}]`))) return;
        await page.waitForTimeout(100);
      }
      assert.fail(`no anotó [${marca}]: ${await cola()}`);
    };
    await page.goto(`${base}/hoy`);
    await page.locator("h1").first().waitFor();
    await page.waitForTimeout(5500);
    assert.deepEqual(await cola(), [], "abrir la app con calma no anota nada");

    const boton = (accion) => page.evaluate((que) => {
      document.getElementById("qa-boton")?.remove();
      const b = document.createElement("button");
      b.id = "qa-boton";
      b.textContent = "QA";
      b.style.cssText = "position:fixed;top:0;left:0;z-index:99999;width:80px;height:44px";
      b.onclick = () => { if (que === "confirm") window.confirm("¿Seguro?"); else { const fin = performance.now() + 1800; while (performance.now() < fin); } };
      document.body.append(b);
    }, accion);
    await boton("confirm");
    await page.locator("#qa-boton").click();
    await page.waitForTimeout(1000);
    assert.deepEqual(await cola(), [], "pensarse un «¿seguro?» no es un congelón");
    await boton("bloqueo");
    await page.locator("#qa-boton").click();
    await espera("congelada");
    await page.waitForTimeout(800);
    assert.equal((await cola()).filter((m) => m.startsWith("[congelada]")).length, 1);

    // Atrás y Adelante no llegan a la página como un toque, pero los pide la persona.
    await page.evaluate(() => { window.location.hash = "#/plan"; });
    await page.waitForTimeout(1500);
    const alCambiar = async (paso, mover) => {
      await page.evaluate(`window.addEventListener("hashchange", ${mover}, { once: true }); history.go(${paso});`);
      await page.waitForTimeout(1500);
    };
    await alCambiar(-1, () => { const d = document.createElement("div"); d.id = "qa-salto"; d.style.height = "500px"; document.getElementById("root").prepend(d); });
    await alCambiar(1, () => document.getElementById("qa-salto").remove());
    assert.equal((await cola()).filter((m) => m.startsWith("[salto]")).length, 0, "cambiar de página con Atrás no es un salto");
    // Lo mismo al elegir en un filtro o escribir: ni el selector del teléfono ni el dictado le pasan un toque a la página.
    await page.evaluate(() => {
      const mover = () => {
        const puesto = document.getElementById("qa-salto");
        if (puesto) { puesto.remove(); return; }
        const d = document.createElement("div");
        d.id = "qa-salto";
        d.style.height = "500px";
        document.getElementById("root").prepend(d);
      };
      const filtro = document.createElement("div");
      filtro.id = "qa-filtro";
      filtro.style.cssText = "position:fixed;top:0;left:0;z-index:99999";
      filtro.innerHTML = "<select><option>a</option><option>b</option></select><input>";
      filtro.querySelector("select").addEventListener("change", mover);
      const campo = filtro.querySelector("input");
      // Enter manda otro evento justo después de moverse la página: no puede tapar que ya se había escrito.
      const enter = new MessageChannel();
      enter.port1.onmessage = () => campo.dispatchEvent(new Event("change", { bubbles: true }));
      campo.addEventListener("input", () => requestAnimationFrame(() => { mover(); enter.port2.postMessage(0); }));
      document.body.append(filtro);
    });
    for (const opcion of ["b", "a"]) {
      await page.locator("#qa-filtro select").selectOption(opcion);
      await page.waitForTimeout(1500);
    }
    for (const texto of ["renta", "luz"]) {
      await page.locator("#qa-filtro input").fill(texto);
      await page.waitForTimeout(1500);
    }
    assert.equal((await cola()).filter((m) => m.startsWith("[salto]")).length, 0, "elegir o escribir en un filtro no es un salto");
    await page.evaluate(() => { document.getElementById("qa-filtro").remove(); });
    // Quitar un campo a medio editar lanza «change»: se deja pasar para que el salto de abajo sea sin nadie.
    await page.waitForTimeout(1000);


    await page.evaluate(() => { const d = document.createElement("div"); d.style.height = "500px"; document.getElementById("root").prepend(d); });
    await espera("salto");

    await context.route(/assets\/Cuentas-.*\.js/, (route) => route.abort());
    await page.evaluate(() => { window.location.hash = "#/cuentas"; });
    await espera("carga");

    await page.evaluate(() => { window.location.hash = "#/hoy"; });
    // F5 o el botón del navegador: lo pide la persona, no es un fallo.
    for (let i = 0; i < 5; i += 1) await page.reload();
    await page.waitForTimeout(500);
    assert.equal((await cola()).filter((m) => m.startsWith("[recargas]")).length, 0, "recargar a mano no es un bucle");
    // La app recargándose sola sí lo es.
    for (let i = 0; i < 3; i += 1) await Promise.all([page.waitForEvent("load"), page.evaluate(() => { setTimeout(() => window.location.reload(), 0); })]);
    await espera("recargas");
    const detalle = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)).cola.find((f) => f.mensaje.startsWith("[recargas]")).pila, ERRORES_KEY);
    assert.match(detalle, /la pidió la app/);

    await page.goto(`${base}/mas`);
    const tarjeta = page.locator("section.s-fallos");
    for (const titulo of ["Una parte de la app no cargó", "La app se recargó varias veces seguidas", "La pantalla dejó de responder", "La pantalla se movió sola"]) {
      await tarjeta.getByText(titulo, { exact: true }).waitFor();
    }
    await tarjeta.screenshot({ path: "qa-screenshots/fallos-vigilantes.png" });
    await context.close();
    console.log("ok  congelón, salto, página que no baja y recargas en bucle salen en la tarjeta");
  }
} finally {
  await browser.close();
}

console.log("\nPASS fallos de la app en el navegador");
