/**
 * Ajustes → «Buscar actualizaciones» en navegador real, escritorio y tamaño
 * iPhone. La versión publicada se simula interceptando la petición que hace
 * el botón; el resto lo sirve `vite preview` como siempre. Modelo sintético.
 */
import "./browserFailureAnnotation.mjs";
import { waitForPageState } from "./browserWait.mjs";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { initialData } from "./initial.js";
import { seedToModel } from "../src/clientStore.js";

const root = process.env.UPDATE_BROWSER_URL || "http://127.0.0.1:4173/panel-financiero/";
const base = `${root}#`;
const key = "panel-financiero-model-v1";
const MARCA = "panel-financiero-update-expected";
const raw = initialData();
const planMonth = raw.months[0];
const today = `${planMonth.year}-${String(planMonth.month).padStart(2, "0")}-15`;
const model = seedToModel(raw);

// Playwright 1.52 only emulates worker network when worker network events
// are enabled. The direct worker probe below fails closed if the browser
// version does not actually enforce offline on the worker itself.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_BIN || undefined });
await mkdir("qa-screenshots", { recursive: true });

async function open(options) {
  const context = await browser.newContext({ deviceScaleFactor: 1, reducedMotion: "reduce", ...options });
  const page = await context.newPage();
  // Esta ruta no coincide con nada: solo enciende la intercepción antes de cargar y la
  // deja encendida. Si la primera ruta llega con la página ya cargando, Chromium a veces
  // no la aplica nunca a esa página y lo simulado («sin internet») sale a la red.
  await page.route("**/solo-enciende-la-intercepcion", (route) => route.fallback());
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });
  return { context, page, errors };
}

async function noOverflow(page, label) {
  const actual = await page.evaluate(() => ({ v: innerWidth, w: document.documentElement.scrollWidth }));
  assert.ok(actual.w <= actual.v + 2, `${label}: ${JSON.stringify(actual)}`);
}

/** La dirección de la página; dentro del manejador se separa la petición del botón (fetch) de la navegación. */
const isRoot = (url) => url.href.split("#")[0] === root;
/** Responde solo a la petición del botón; la carga normal de la página sigue igual. */
function onlyUpdateFetch(handler) {
  return (route) => (route.request().resourceType() === "fetch" ? handler(route) : route.fallback());
}

const status = (page) => page.locator(".ajustes-update-status");
const button = (page) => page.getByRole("button", { name: /Buscar actualizaciones|Buscando|Actualizando/ });

async function checkFlow(page, label) {
  // 1) Lo publicado es lo mismo que esta pestaña.
  await button(page).click();
  await status(page).filter({ hasText: "Ya tienes la versión más reciente." }).waitFor();

  // 2) Sin internet.
  await page.route(isRoot, onlyUpdateFetch((route) => route.abort("internetdisconnected")));
  await button(page).click();
  await status(page).filter({ hasText: "Sin internet" }).waitFor();
  await page.unroute(isRoot);

  // 3) Una respuesta que no es el panel (portal de wifi): no recarga a ciegas.
  await page.route(isRoot, onlyUpdateFetch((route) => route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>wifi</body></html>" })));
  await button(page).click();
  await status(page).filter({ hasText: "No se pudo comparar" }).waitFor();
  await page.unroute(isRoot);

  // 4) Hay una carga nueva: avisa, recarga y, como el servidor de prueba sigue
  //    sirviendo lo mismo, después dice que el navegador quedó con la anterior.
  const real = await (await page.request.get(root)).text();
  const nueva = real.replace(/assets\/index-([^".]+)\.js/, "assets/index-NUEVA$1.js");
  assert.notEqual(nueva, real, `${label}: el HTML publicado tiene su archivo con huella`);
  await page.route(isRoot, onlyUpdateFetch((route) => route.fulfill({ status: 200, contentType: "text/html", body: nueva })));
  const reloaded = page.waitForEvent("load");
  await button(page).click();
  // «Hay una versión nueva. Actualizando…» dura un instante antes de recargar.
  await reloaded;
  await page.unroute(isRoot);
  await page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  assert.ok(page.url().endsWith("#/ajustes") || page.url().endsWith("#/herramientas/ajustes"), `${label}: la recarga se queda en Ajustes (${page.url()})`);
  await status(page).filter({ hasText: "sigue con la versión anterior" }).waitFor();

  // 5) Recarga que sí trajo la versión esperada.
  await page.evaluate(async (k) => {
    // The authoritative HTML, not the live DOM with dynamically appended
    // lazy assets. This mirrors the startup snapshot.
    const response=await fetch(location.pathname,{cache:"no-store"});
    const boot=new DOMParser().parseFromString(await response.text(),"text/html");
    const own=[...boot.querySelectorAll("script[src], link[href]")]
      .map(el=>(el.getAttribute("src")||el.getAttribute("href")||"").match(/assets\/[^"'\s>?#]+\.(?:js|css)/)?.[0])
      .filter(Boolean);
    sessionStorage.setItem(k,[...new Set(own)].sort().join("|"));
  }, MARCA);
  // La marca se borra con el aviso ya en pantalla. Si se borrara al dibujar, un
  // dibujo repetido por React (aparatos lentos) la encontraría vacía y no diría nada.
  await page.addInitScript((k) => {
    const borrar = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (nombre) {
      if (nombre === k && this.getItem(k)) window.__avisoAlBorrar = document.querySelector(".ajustes-update-status")?.textContent ?? "";
      return borrar.call(this, nombre);
    };
  }, MARCA);
  await page.reload();
  await status(page).filter({ hasText: "Listo: ya estás en la versión nueva." }).waitFor();
  await waitForPageState(page, (k) => sessionStorage.getItem(k) === null, MARCA, 5000);
  assert.match(await page.evaluate(() => window.__avisoAlBorrar ?? ""), /Listo: ya estás en la versión nueva/, `${label}: la marca se borró antes de enseñar el aviso`);

  // Los datos siguen ahí.
  const kept = await page.evaluate((k) => Boolean(localStorage.getItem(k)), key);
  assert.ok(kept, `${label}: la recarga no toca los datos guardados`);
}

/**
 * Abrir sin red, anotar un gasto, y al volver la red detectar la versión nueva
 * sin perder los datos ni el registro de Web Push.
 */
async function offlineShell() {
  const google = [];
  const failedAssets = [];
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  // Navigation cancels in-flight background module preloads from the
  // outgoing document. The CDP loader IDs distinguish those cancellations
  // from a failed asset of the active document, including offline reloads.
  // Never ignore a failure just because its message says ERR_ABORTED.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Page.enable");
  let sequence = 0;
  const assets = new Map(), documentStarts = new Map(), documentCommits = new Set();
  cdp.on("Network.requestWillBeSent", (event) => {
    const order = ++sequence;
    if (event.type === "Document" && event.request.url.startsWith(root)) {
      documentStarts.set(event.loaderId, { order, frame: event.frameId });
    }
    if (event.request.url.startsWith(`${root}assets/`)) {
      assets.set(event.requestId, { url: event.request.url, loader: event.loaderId, frame: event.frameId });
    }
  });
  cdp.on("Page.frameNavigated", ({ frame }) => {
    if (!frame.parentId) documentCommits.add(frame.loaderId);
  });
  cdp.on("Network.loadingFailed", (event) => {
    const asset = assets.get(event.requestId);
    if (asset) failedAssets.push({ ...asset, type: event.type, error: event.errorText, canceled: event.canceled === true, order: ++sequence });
    assets.delete(event.requestId);
  });
  cdp.on("Network.loadingFinished", ({ requestId }) => assets.delete(requestId));
  function assertNoAssetFailures(message) {
    const failed = failedAssets.filter((failure) => {
      const original = documentStarts.get(failure.loader);
      if (!failure.canceled || failure.error !== "net::ERR_ABORTED" || !original || !documentCommits.has(failure.loader)) return true;
      // Suppress ONLY a request from a committed document replaced by a
      // later committed navigation of the same frame, already begun before
      // the cancellation. The current document's errors remain failures.
      return ![...documentStarts].some(([loader, next]) => loader !== failure.loader
        && next.frame === original.frame && next.frame === failure.frame
        && next.order > original.order && next.order <= failure.order && documentCommits.has(loader));
    });
    assert.deepEqual(failed, [], message);
  }
  page.on("request", (request) => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(request.url())) google.push(request.url());
  });
  await page.addInitScript(({ key, model }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(model));
  }, { key, model });

  await page.goto(`${base}/hoy`);
  await page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  await waitForPageState(page, async () => {
    const registration = await navigator.serviceWorker?.ready;
    if (!registration?.active || !navigator.serviceWorker.controller) return false;
    const names = await caches.keys();
    const name = names.find((item) => item.startsWith("panel-precache-"));
    if (!name) return false;
    const cached = await (await caches.open(name)).keys();
    return cached.some((request) => request.url.includes("index.html")) && cached.length > 3;
  }, null, 20000);

  // Un fallo transitorio SELECTIVO de lectura de CacheStorage no debe
  // dejar el HTML vacío si el archivo original sigue disponible en la red.
  const worker = context.serviceWorkers()[0];
  assert.ok(worker, "la prueba ocurre con un service worker activo");
  await worker.evaluate(() => {
    globalThis.__qaOriginalMatch = Cache.prototype.match;
    globalThis.__qaFailedMatches = 0;
    Cache.prototype.match = function (request, ...rest) {
      if (/\/assets\/index-[^/]+\.js$/.test(request.url || String(request))) {
        globalThis.__qaFailedMatches++;
        return Promise.reject(new DOMException("QA: CacheStorage temporalmente no disponible", "UnknownError"));
      }
      return globalThis.__qaOriginalMatch.call(this, request, ...rest);
    };
  });
  try {
    const [entry] = await Promise.all([
      page.waitForResponse(response => /\/assets\/index-[^/]+\.js$/.test(response.url())),
      page.reload(),
    ]);
    assert.equal(entry.status(), 200, "el módulo original se consigue por red");
    assert.equal(entry.fromServiceWorker(), true, "la recuperación pasa por el worker");
    await page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
    assert.ok(await worker.evaluate(() => globalThis.__qaFailedMatches > 0), "se provocó el fallo de caché real");
  } finally {
    await worker.evaluate(() => { Cache.prototype.match = globalThis.__qaOriginalMatch; });
  }
  const push = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    const script = await (await fetch(registration.active.scriptURL, { cache: "reload" })).text();
    return {
      push: Boolean(registration.pushManager),
      scope: registration.scope,
      pushHandler: script.includes('addEventListener("push"'),
      click: script.includes("notificationclick"),
      show: script.includes("showNotification"),
      versioned: /panel-precache-[0-9a-f]{8,}/.test(script),
      placeholder: script.includes("__PANEL_PRECACHE__"),
      manifest: JSON.parse(script.match(/const PRECACHE = (\[[^\n]+\]);/)?.[1] || "[]"),
    };
  });
  assert.equal(push.push, true, "push sigue registrado");
  assert.equal(push.pushHandler && push.click && push.show, true, "el SW sigue entregando notificaciones");
  assert.match(push.scope, /\/panel-financiero\/$/);
  assert.equal(push.versioned, true, "la caché lleva la versión del build");
  assert.equal(push.placeholder, false, "el build reemplazó la lista de precarga");
  const requiredAssets = push.manifest.filter(file => file.startsWith("./assets/")).map(file => new URL(file, root).href);
  assert.ok(requiredAssets.length > 3 && requiredAssets.length === new Set(requiredAssets).size, "la lista del build contiene todos los assets");

  const fonts = await page.evaluate(async () => {
    await document.fonts.load('16px "Source Sans 3"');
    await document.fonts.load('600 20px "Instrument Sans"');
    await document.fonts.ready;
    return {
      sans: document.fonts.check('16px "Source Sans 3"'),
      nueva: document.fonts.check('600 20px "Instrument Sans"'),
      google: [...document.querySelectorAll("link[href], style")].some((el) => /fonts\.google/.test(el.getAttribute?.("href") || el.textContent || "")),
    };
  });
  assert.equal(fonts.sans, true, "Source Sans 3 carga desde el panel");
  assert.equal(fonts.nueva, true, "Instrument Sans carga desde el panel");
  assert.equal(fonts.google, false);
  assert.deepEqual(google, [], `no pide Google Fonts: ${google.join(" ")}`);

  // Simulate an already-open older build requesting its hashed asset after
  // activation of a newer worker. The actual cached response keeps its Vary
  // header. The previous cache is versioned just like a real outgoing build.
  const previousAsset = await page.evaluate(async () => {
    const meta = await caches.open("panel-shell-meta");
    const current = await (await meta.match("current")).text();
    const cache = await caches.open(current);
    const script = document.querySelector('script[type="module"][src]');
    const key = (await cache.keys()).find((request) => request.url === script?.src);
    if (!key) return null;
    const response = await cache.match(key);
    const previous = "panel-precache-qa-previous";
    await (await caches.open(previous)).put(key, response);
    await meta.put("previous", new Response(previous));
    await cache.delete(key);
    return key.url;
  });
  assert.ok(previousAsset, "Módulo del build disponible en la caché anterior");
  let previousAssetHit = false;
  page.on("response", (response) => {
    if (response.url() === previousAsset && response.fromServiceWorker() && response.ok()) previousAssetHit = true;
  });
  const networkProbe = new URL("./manifest.webmanifest?qa-worker-network-probe", root).href;
  assert.equal(await worker.evaluate(async url => {
    try { return (await fetch(url, { cache: "no-store" })).ok; } catch { return false; }
  }, networkProbe), true, "el worker puede consultar la red antes de desconectar");
  await context.setOffline(true);
  assert.equal(await worker.evaluate(async url => {
    try { return (await fetch(url, { cache: "no-store" })).ok; } catch { return false; }
  }, networkProbe), false, "el worker también está realmente sin red");
  await page.reload();
  assertNoAssetFailures("Sin fallos activos del shell durante la recarga sin red");
  assert.equal(previousAssetHit, true, "El módulo de la versión anterior carga desde el worker sin red");
  await page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor({ timeout: 15000 });
  // Directly prove every declared asset is retrievable while offline. A
  // missing lazy chunk must fail even when its old preload was canceled.
  // Do not accept an HTTP/browser-memory cache hit as precache evidence:
  // the versioned CacheStorage must itself contain each declared asset.
  // The one moved entry is intentionally supplied by the previous build.
  const missingFromPrecache = await page.evaluate(async urls => {
    const meta = await caches.open("panel-shell-meta");
    const currentName = await (await meta.match("current")).text();
    const previousName = await (await meta.match("previous"))?.text();
    const current = await caches.open(currentName), previous = previousName ? await caches.open(previousName) : null;
    const missing = await Promise.all(urls.map(async url => {
      const hit = await current.match(url) || await previous?.match(url);
      return hit?.ok && hit.url === url && (await hit.arrayBuffer()).byteLength > 0 ? null : url;
    }));
    return missing.filter(Boolean);
  }, requiredAssets);
  assert.deepEqual(missingFromPrecache, [], "La lista completa existe en CacheStorage versionado");
  const offlineHits = new Set();
  const recordOfflineHit = response => {
    if (response.request().resourceType() === "fetch" && response.ok() && response.fromServiceWorker()) offlineHits.add(response.url());
  };
  page.on("response", recordOfflineHit);
  const unavailable = await page.evaluate(async urls => {
    const checked = await Promise.all(urls.map(async url => {
      try { const response = await fetch(url, { cache: "reload" }); return response.ok && (await response.arrayBuffer()).byteLength > 0 ? null : url; }
      catch { return url; }
    }));
    return checked.filter(Boolean);
  }, requiredAssets);
  page.off("response", recordOfflineHit);
  assert.deepEqual(unavailable, [], "Todos los assets declarados del build cargan sin red");
  assert.deepEqual(requiredAssets.filter(url => !offlineHits.has(url)), [], "Cada asset fue servido por el worker sin red");
  assertNoAssetFailures("Ningún fallo activo al comprobar todos los assets sin red");
  console.log(`PASS offline: ${requiredAssets.length} assets desde el worker, incluidas páginas diferidas`);
  const offlineFonts = await page.evaluate(async () => {
    await document.fonts.load('16px "Source Sans 3"');
    await document.fonts.load('600 20px "Instrument Sans"');
    return document.fonts.check('16px "Source Sans 3"') && document.fonts.check('600 20px "Instrument Sans"');
  });
  assert.equal(offlineFonts, true, "las fuentes siguen sin red");

  // En tamaño iPhone el botón del encabezado se oculta y queda el «+» de abajo.
  const quick = page.locator("button.s-quick-btn, button.s-bottom-add").locator("visible=true").first();
  await quick.click();
  const sheet = page.getByRole("dialog", { name: "Gasto rápido" });
  await sheet.getByLabel(/Monto/).fill("8.75");
  await sheet.getByRole("button", { name: "Guardar gasto" }).click();
  await page.getByRole("status").filter({ hasText: "Guardado: $8.75" }).waitFor();
  const stored = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
  assert.match(stored, /8\.75/, "el gasto queda en el aparato sin red");

  await page.reload();
  await page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  await page.getByText("$8.75").first().waitFor();

  // Both optional surfaces must open from the PWA cache without a network.
  await page.goto(`${base}/herramientas/ajustes`);
  await page.getByRole("group",{name:"Diseño del modo diario"}).getByRole("button",{name:"V3 compacta",exact:true}).click();
  await page.getByRole("group",{name:"Diseño del Panel completo"}).getByRole("button",{name:"Patrimonial",exact:true}).click();
  await page.goto(`${base}/ajustes`);
  await page.locator(".wrap.patrimonial").waitFor();
  await page.locator(".palette-swatch").filter({hasText:"Océano"}).click();
  await page.reload();await page.locator(".wrap.patrimonial").waitFor();
  assert.equal(await page.locator(".wrap").evaluate(e=>getComputedStyle(e).getPropertyValue("--primary").trim().toUpperCase()),"#0369A1");
  await page.goto(`${base}/hoy`);await page.reload();
  await page.locator(".simple.s-v3-layout").waitFor();
  await page.getByText("$8.75").first().waitFor();
  assert.match(await page.evaluate(k=>localStorage.getItem(k),key),/8\.75/);
  await context.setOffline(false);
  await page.goto(`${base}/ajustes`);
  await page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  const real = await (await page.request.get(root)).text();
  const nueva = real.replace(/assets\/index-([^".]+)\.js/, "assets/index-NUEVA$1.js");
  assert.notEqual(nueva, real, "hay una versión nueva que simular al volver la red");
  await page.route(isRoot, onlyUpdateFetch((route) => route.fulfill({
    status: 200,
    contentType: "text/html",
    body: nueva,
  })));
  const reloaded = page.waitForEvent("load");
  await button(page).click();
  await reloaded;
  await page.unroute(isRoot);
  await status(page).filter({ hasText: "sigue con la versión anterior" }).waitFor();
  const kept = await page.evaluate((storageKey) => localStorage.getItem(storageKey), key);
  assert.match(kept, /8\.75/, "la versión nueva no borra el gasto anotado sin red");
  assert.equal(await page.locator(".wrap.patrimonial").count(),1,"actualización conserva diseño Patrimonial");
  const stillPush = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    return Boolean(registration.pushManager && registration.active);
  });
  assert.equal(stillPush, true, "las notificaciones push siguen registradas tras la actualización");
  assert.deepEqual(errors, []);
  assert.deepEqual(google, []);
  assertNoAssetFailures("Sin fallos de assets activos durante recargas offline y actualización");
  await page.screenshot({ path: "qa-screenshots/65-offline-update-iphone.png" });
  await context.close();
}

/**
 * Mientras Pages publica, unos servidores dan la versión nueva y otros la
 * vieja. Peor caso: la revisión siempre dice la otra. La app cambia una vez y
 * se queda; antes rebotaba entre las dos sin parar. `panel.localhost` porque
 * la actualización automática no corre en localhost.
 */
async function publicacionAMedias() {
  const { context, page, errors } = await open({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block" });
  const raiz = new URL(root);
  raiz.hostname = "panel.localhost";
  const vieja = await (await page.request.get(root)).text();
  const entrada = vieja.match(/assets\/(index-[^".]+\.js)/)[1];
  const nueva = vieja.replace(entrada, "index-QANUEVA1.js");
  let abierta = "";
  let cargas = 0;
  await page.route((url) => url.href.split("#")[0] === raiz.href, (route) => {
    const documento = route.request().resourceType() === "document";
    if (documento) { abierta = abierta === vieja ? nueva : vieja; cargas += 1; }
    const body = documento ? abierta : abierta === vieja ? nueva : vieja;
    return route.fulfill({ status: 200, contentType: "text/html", body });
  });
  await page.route("**/assets/index-QANUEVA1.js", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: `import "./${entrada}";` }));
  await page.goto(`${raiz.href}#/hoy`);
  await page.locator('script[src*="QANUEVA1"]').waitFor({ state: "attached" });
  // Volver a la app revisa en el acto; con el rebote, aquí empezaba otra vuelta.
  for (let i = 0; i < 4; i += 1) {
    await page.evaluate(() => window.dispatchEvent(new Event("focus"))).catch(() => {});
    await page.waitForTimeout(1500);
  }
  assert.equal(cargas, 2, "pasa a la nueva una vez y no vuelve a la vieja");
  await page.getByRole("heading", { name: "Hoy", exact: true, level: 1 }).waitFor();
  assert.deepEqual(errors, []);
  await context.close();
}

try {
  await publicacionAMedias();

  // Escritorio, panel completo.
  const desktop = await open({ viewport: { width: 1440, height: 900 } });
  await desktop.page.goto(`${base}/ajustes`);
  await desktop.page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  const built = await desktop.page.locator(".ajustes-update .hint").textContent();
  assert.match(built, /Esta versión es del /, "dice de cuándo es la versión");
  await desktop.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/60-update-desktop.png" });
  await checkFlow(desktop.page, "escritorio");
  await noOverflow(desktop.page, "escritorio");
  await desktop.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/61-update-desktop-listo.png" });
  assert.deepEqual(desktop.errors, []);
  await desktop.context.close();

  // Tamaño iPhone, modo simple (Herramientas → Ajustes).
  const phone = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.page.goto(`${base}/herramientas/ajustes`);
  await phone.page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  await noOverflow(phone.page, "iPhone");
  const box = await button(phone.page).boundingBox();
  assert.ok(box && box.height >= 40, `iPhone: el botón se puede tocar (${JSON.stringify(box)})`);
  assert.ok(box.x >= 0 && box.x + box.width <= 390 + 1, `iPhone: el botón cabe en la pantalla (${JSON.stringify(box)})`);
  await phone.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/62-update-iphone.png" });
  await checkFlow(phone.page, "iPhone");
  await noOverflow(phone.page, "iPhone después");
  await phone.page.locator(".ajustes-update").screenshot({ path: "qa-screenshots/63-update-iphone-listo.png" });
  assert.deepEqual(phone.errors, []);
  await phone.context.close();

  // Tamaño iPhone, panel completo.
  const phoneFull = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phoneFull.page.goto(`${base}/ajustes`);
  await phoneFull.page.getByRole("heading", { name: "Actualizaciones", exact: true }).waitFor();
  await noOverflow(phoneFull.page, "iPhone panel completo");
  await button(phoneFull.page).click();
  await status(phoneFull.page).filter({ hasText: "Ya tienes la versión más reciente." }).waitFor();
  await phoneFull.page.screenshot({ path: "qa-screenshots/64-update-iphone-completo.png" });
  assert.deepEqual(phoneFull.errors, []);
  await phoneFull.context.close();

  await offlineShell();

  console.log("PASS update browser");
} finally {
  await browser.close();
}
