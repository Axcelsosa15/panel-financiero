/** Pruebas de src/appUpdate.js (Ajustes → Buscar actualizaciones). */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  SW_SKIP_WAITING,
  activateUpdatedWorker,
  afterReloadResult,
  assetsFromDocument,
  autoUpdateDecision,
  assetsFromHtml,
  buildLabel,
  checkForUpdate,
  compareAssets,
  documentUrl,
  fingerprint,
  hasWaitingWorker,
  rememberAttempts,
  triedFingerprints,
} from "../src/appUpdate.js";
import { amPm, hora12 } from "../src/format.js";

// Así sale index.html de `vite build` con la base de GitHub Pages.
const pagesHtml = `<!doctype html><html><head>
  <link rel="icon" href="data:image/svg+xml,%3Csvg%3E" />
  <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3" rel="stylesheet" />
  <script type="module" crossorigin src="/panel-financiero/assets/index-AbC123.js"></script>
  <link rel="modulepreload" crossorigin href="/panel-financiero/assets/vendor-Zz99.js">
  <link rel="stylesheet" crossorigin href="/panel-financiero/assets/index-Css1.css">
</head><body><div id="root"></div></body></html>`;
// Lo mismo publicado en Vercel (base "/").
const vercelHtml = pagesHtml.replaceAll("/panel-financiero/assets/", "/assets/");

const expected = ["assets/index-AbC123.js", "assets/index-Css1.css", "assets/vendor-Zz99.js"];
assert.deepEqual(assetsFromHtml(pagesHtml), expected);
assert.deepEqual(assetsFromHtml(vercelHtml), expected, "la base no cambia la comparación");
assert.deepEqual(assetsFromHtml(""), []);
assert.deepEqual(assetsFromHtml(null), []);
// Modo desarrollo: no hay archivos con huella.
assert.deepEqual(assetsFromHtml('<script type="module" src="/src/main.jsx"></script>'), []);
// Texto suelto que menciona assets/ fuera de una etiqueta no cuenta.
assert.deepEqual(assetsFromHtml("<p>assets/otro-1.js</p>"), []);
// Comillas simples y sin repetir.
assert.deepEqual(
  assetsFromHtml("<script src='/assets/a-1.js'></script><script src='/assets/a-1.js'></script>"),
  ["assets/a-1.js"],
);

// Página abierta: lee del DOM (doble falso con lo justo).
const fakeDoc = {
  querySelectorAll: () => [
    { getAttribute: (n) => (n === "src" ? "/panel-financiero/assets/index-AbC123.js" : null) },
    { getAttribute: (n) => (n === "href" ? "https://panel.example/panel-financiero/assets/index-Css1.css" : null) },
    { getAttribute: (n) => (n === "href" ? "/panel-financiero/assets/vendor-Zz99.js" : null) },
    { getAttribute: (n) => (n === "href" ? "https://fonts.googleapis.com/css2" : null) },
  ],
};
assert.deepEqual(assetsFromDocument(fakeDoc), expected);
assert.deepEqual(assetsFromDocument(null), []);
// A real document is captured at bootstrap, not rescanned after visiting a
// lazy page. CSS-only removal still indicates a genuinely new version.
const bootEls = [
  { getAttribute: n => n === "src" ? "/panel-financiero/assets/index-AbC123.js" : null },
  { getAttribute: n => n === "href" ? "/panel-financiero/assets/index-Css1.css" : null },
  { getAttribute: n => n === "href" ? "/panel-financiero/assets/vendor-Zz99.js" : null },
];
const bootDoc={querySelectorAll:()=>bootEls};
globalThis.document=bootDoc;
try {
  const boot=await import("../src/appUpdate.js?lazy-asset-fixture");
  assert.deepEqual(boot.assetsFromDocument(bootDoc),expected);
  bootEls.push({getAttribute:n=>n==="href"?"/panel-financiero/assets/lazy-page-New.css":null},
    {getAttribute:n=>n==="href"?"/panel-financiero/assets/lazy-page-New.js":null});
  assert.deepEqual(boot.assetsFromDocument(bootDoc),expected);
  assert.equal(boot.compareAssets(boot.assetsFromDocument(bootDoc),expected),"same");
  assert.equal(boot.compareAssets(boot.assetsFromDocument(bootDoc),expected.filter(x=>!x.endsWith(".css"))),"new");
  assert.equal(boot.afterReloadResult(boot.fingerprint(expected),boot.assetsFromDocument(bootDoc)),"updated");
} finally { delete globalThis.document; }


assert.equal(compareAssets(expected, [...expected]), "same");
assert.equal(compareAssets(expected, ["assets/index-NUEVO.js", "assets/index-Css1.css", "assets/vendor-Zz99.js"]), "new");
// Solo cambió el CSS: también es versión nueva.
assert.equal(compareAssets(expected, ["assets/index-AbC123.js", "assets/index-Css2.css", "assets/vendor-Zz99.js"]), "new");
assert.equal(compareAssets([], expected), "unknown");
assert.equal(compareAssets(expected, []), "unknown");

assert.equal(
  documentUrl({ origin: "https://axcelsosa15.github.io", pathname: "/panel-financiero/", search: "", hash: "#/ajustes" }),
  "https://axcelsosa15.github.io/panel-financiero/",
  "el #ruta no viaja al servidor",
);
assert.equal(documentUrl({ origin: "https://x.vercel.app", pathname: "/", search: "?a=1" }), "https://x.vercel.app/?a=1");
assert.equal(documentUrl(null), "");

function fakeFetch(body, { ok = true, fail = false } = {}) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, init });
    if (fail) throw new TypeError("Failed to fetch");
    return { ok, text: async () => body };
  };
  return { impl, calls };
}

const url = "https://axcelsosa15.github.io/panel-financiero/";
{
  const { impl, calls } = fakeFetch(pagesHtml);
  const result = await checkForUpdate({ fetchImpl: impl, url, current: expected });
  assert.equal(result.status, "same");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, url);
  assert.equal(calls[0].init.cache, "reload", "salta la caché y deja la página nueva guardada para la recarga");
}
{
  const nuevo = pagesHtml.replace("index-AbC123.js", "index-Nuevo77.js");
  const { impl } = fakeFetch(nuevo);
  const result = await checkForUpdate({ fetchImpl: impl, url, current: expected });
  assert.equal(result.status, "new");
  assert.ok(result.published.includes("assets/index-Nuevo77.js"));
}
{
  const { impl } = fakeFetch("", { fail: true });
  assert.equal((await checkForUpdate({ fetchImpl: impl, url, current: expected })).status, "offline");
}
{
  const { impl } = fakeFetch("Not found", { ok: false });
  assert.equal((await checkForUpdate({ fetchImpl: impl, url, current: expected })).status, "error");
}
{
  // Un portal de wifi u otra página que no es el panel: no se recarga a ciegas.
  const { impl } = fakeFetch("<html><body>Inicia sesión en el wifi</body></html>");
  assert.equal((await checkForUpdate({ fetchImpl: impl, url, current: expected })).status, "unknown");
}

// Después de recargar.
const nuevoAssets = ["assets/index-Nuevo77.js", "assets/index-Css1.css"];
assert.equal(afterReloadResult(null, expected), null, "sin búsqueda previa no se dice nada");
assert.equal(afterReloadResult(fingerprint(nuevoAssets), nuevoAssets), "updated");
assert.equal(afterReloadResult(fingerprint(nuevoAssets), expected), "still-old");
assert.equal(afterReloadResult(fingerprint(nuevoAssets), []), null);

assert.equal(buildLabel(""), "");
assert.equal(buildLabel("no es fecha"), "");
assert.ok(buildLabel("2026-12-18T07:30:00.000Z").includes("2026"));
// Formato de 12 horas con AM/PM como el reloj, nunca 19:30 ni «p. m.».
assert.match(buildLabel("2026-12-18T19:30:00.000Z"), /\b[AP]M\b/);
assert.ok(!/[ap]\.\s?m\./.test(buildLabel("2026-12-18T19:30:00.000Z")));
assert.ok(!/\b1[3-9]:|\b2[0-3]:/.test(buildLabel("2026-12-18T19:30:00.000Z")));

// Todas las horas guardadas (HH:MM o HH:MM:SS) se muestran en 12 horas.
assert.equal(hora12("00:05"), "12:05 AM");
assert.equal(hora12("09:30:00"), "9:30 AM");
assert.equal(hora12("12:00"), "12:00 PM");
assert.equal(hora12("18:45:59"), "6:45 PM");
assert.equal(hora12("23:59"), "11:59 PM");
assert.equal(hora12(""), "");
assert.equal(hora12(null), "");
assert.equal(hora12("25:00"), "");
assert.equal(amPm("18 dic 2026, 3:05\u202fp.\u00a0m."), "18 dic 2026, 3:05\u202fPM");
assert.equal(amPm("9:30 a. m."), "9:30 AM");
assert.equal(amPm("sin hora"), "sin hora");

// Actualización automática al abrir: recarga sola solo si no hay borrador ni
// subida en curso, y nunca en círculo buscando la misma versión.
const published = ["assets/index-NUEVO.js", "assets/index-Css1.css"];
assert.equal(autoUpdateDecision({ status: "new", published }), "reload");
assert.equal(autoUpdateDecision({ status: "new", draft: true, published }), "offer");
assert.equal(autoUpdateDecision({ status: "new", syncing: true, published }), "wait");
assert.equal(autoUpdateDecision({ status: "new", draft: true, syncing: true, published }), "offer");
assert.equal(autoUpdateDecision({ status: "same", published }), "none");
assert.equal(autoUpdateDecision({ status: "offline", published }), "none");
assert.equal(autoUpdateDecision({ status: "new", published: [] }), "none");
assert.equal(autoUpdateDecision({ status: "new", tried: [fingerprint(published)], published }), "none");
assert.equal(autoUpdateDecision({ status: "new", tried: ["assets/index-VIEJO.js"], published }), "reload");

// El service worker nuevo se activa antes de recargar, para no mezclar versiones.
assert.equal(await hasWaitingWorker(null), false);
assert.equal(await hasWaitingWorker({ getRegistration: async () => null }), false);
assert.equal(await hasWaitingWorker({ getRegistration: async () => ({ waiting: {} }) }), true);
assert.equal(await hasWaitingWorker({ getRegistration: async () => ({ installing: {} }) }), true);
assert.equal(await hasWaitingWorker({ getRegistration: async () => { throw new Error("sin registro"); } }), false);
assert.deepEqual(await activateUpdatedWorker({ serviceWorker: null }), { activated: false });
assert.deepEqual(
  await activateUpdatedWorker({ serviceWorker: { getRegistration: async () => null }, timeoutMs: 20 }),
  { activated: false },
);
{
  const messages = [];
  const listeners = {};
  const worker = { state: "installed", postMessage: (msg) => messages.push(msg) };
  const serviceWorker = {
    getRegistration: async () => ({ waiting: worker, update: async () => {} }),
    addEventListener: (type, fn) => { listeners[type] = fn; },
    removeEventListener: (type) => { delete listeners[type]; },
  };
  const pending = activateUpdatedWorker({ serviceWorker, timeoutMs: 400 });
  for (let i = 0; i < 20 && !messages.length; i += 1) await Promise.resolve();
  assert.deepEqual(messages, [{ type: SW_SKIP_WAITING }]);
  listeners.controllerchange();
  assert.deepEqual(await pending, { activated: true });
  assert.equal(listeners.controllerchange, undefined, "se suelta el listener al activar");
}
{
  let onState;
  const messages = [];
  const worker = {
    state: "installing",
    postMessage: (msg) => messages.push(msg),
    addEventListener: (type, fn) => { if (type === "statechange") onState = fn; },
    removeEventListener: () => {},
  };
  const registration = { installing: worker, waiting: null, update: async () => {} };
  const pending = activateUpdatedWorker({
    serviceWorker: {
      getRegistration: async () => registration,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    timeoutMs: 80,
  });
  for (let i = 0; i < 10 && !onState; i += 1) await Promise.resolve();
  worker.state = "installed";
  registration.waiting = worker;
  onState();
  for (let i = 0; i < 20 && !messages.length; i += 1) await Promise.resolve();
  assert.deepEqual(messages, [{ type: SW_SKIP_WAITING }]);
  assert.deepEqual(await pending, { activated: false }, "si no toma el control, la recarga sigue igual");
}
{
  const serviceWorker = {
    getRegistration: async () => ({ update: async () => { throw new TypeError("offline"); } }),
  };
  assert.deepEqual(await activateUpdatedWorker({ serviceWorker, timeoutMs: 20 }), { activated: false });
}

{
  // La página ya es la publicada: activa lo que espera, sin pedir otra versión.
  let updates = 0;
  const messages = [];
  const registration = { waiting: { state: "installed", postMessage: (msg) => messages.push(msg) }, update: async () => { updates += 1; } };
  await activateUpdatedWorker({ serviceWorker: { getRegistration: async () => registration }, timeoutMs: 20, buscar: false });
  assert.equal(updates, 0);
  assert.deepEqual(messages, [{ type: SW_SKIP_WAITING }]);
}

// A same-page silent activation must prove the candidate worker actually
// cached this page, rather than a later publication racing the HTML check.
for (const [label, html, expectedSkip] of [
  ["same B", pagesHtml, true],
  ["different C", pagesHtml.replace("index-AbC123.js","index-PUBLISH-C.js"), false],
  ["missing cache", null, false],
  ["old worker with no reply", undefined, false],
]) {
  const calls=[], listeners={};
  let updates=0;
  const worker={state:"installed",postMessage(msg,ports=[]) {
    calls.push(msg.type);
    if(msg.type==="PANEL_WORKER_SHELL"&&html!==undefined)ports[0].postMessage(html);
    if(msg.type===SW_SKIP_WAITING)listeners.controllerchange?.();
  }};
  // Simulate the actual race: browser registration has only active A until
  // an explicit update discovers B (or an intervening C).
  const registration={waiting:null,installing:null,update:async()=>{updates++;registration.waiting=worker;}};
  const serviceWorker={
    getRegistration:async()=>registration,
    addEventListener:(type,fn)=>{listeners[type]=fn;},
    removeEventListener:type=>{delete listeners[type];},
  };
  const outcome=await activateUpdatedWorker({serviceWorker,timeoutMs:80,expectedAssets:assetsFromHtml(pagesHtml)});
  assert.equal(updates,1,label+" checks the worker even if native update has not started");
  assert.equal(calls.includes(SW_SKIP_WAITING),expectedSkip,label+" cannot activate a different or unproven offline shell");
  assert.equal(outcome.activated,expectedSkip,label);
  assert.equal(listeners.controllerchange,undefined,label+" leaves no listener");
}

// A verified same-page worker that finishes installing just after the first
// bounded wait must not remain waiting for the next five-minute check.
for (const [label, shell, abort, expectedSkip] of [
  ["late same B", pagesHtml, false, true],
  ["late different C", pagesHtml.replace("index-AbC123.js", "index-PUBLISH-C.js"), false, false],
  ["unmounted while waiting", pagesHtml, true, false],
]) {
  const workerEvents = new Set(), controllerEvents = new Set(), calls = [];
  const worker = {
    state: "installing",
    addEventListener(type, listener) { if (type === "statechange") workerEvents.add(listener); },
    removeEventListener(type, listener) { if (type === "statechange") workerEvents.delete(listener); },
    postMessage(msg, ports = []) {
      calls.push(msg.type);
      if (msg.type === "PANEL_WORKER_SHELL") ports[0].postMessage(shell);
      if (msg.type === SW_SKIP_WAITING) for (const listener of controllerEvents) listener();
    },
  };
  const registration = { installing: worker, waiting: null, update: async () => {} };
  const serviceWorker = {
    getRegistration: async () => registration,
    addEventListener(type, listener) { if (type === "controllerchange") controllerEvents.add(listener); },
    removeEventListener(type, listener) { if (type === "controllerchange") controllerEvents.delete(listener); },
  };
  const controller = new AbortController();
  const complete = setTimeout(() => {
    worker.state = "installed";
    registration.installing = null;
    registration.waiting = worker;
    for (const listener of workerEvents) listener();
  }, 75);
  const cancel = abort ? setTimeout(() => controller.abort(), 55) : null;
  const outcome = await activateUpdatedWorker({ serviceWorker, timeoutMs: 50, expectedAssets: assetsFromHtml(pagesHtml), signal: controller.signal });
  clearTimeout(complete);
  clearTimeout(cancel);
  assert.equal(outcome.activated, expectedSkip, label);
  assert.equal(calls.includes(SW_SKIP_WAITING), expectedSkip, label + " exact shell only");
  assert.equal(workerEvents.size, 0, label + " no install listener left");
  assert.equal(controllerEvents.size, 0, label + " no controller listener left");
}

// La PWA instalada no se queda pegada en el layout viejo: el intento de
// recarga caduca a los 30 min y al volver por la notificación se revisa.
{
  const now = 1_700_000_000_000;
  assert.deepEqual(triedFingerprints(`assets/a.js@${now - 1000}`, now), ["assets/a.js"]);
  assert.deepEqual(triedFingerprints(`assets/a.js@${now - 31 * 60 * 1000}`, now), []);
  assert.deepEqual(triedFingerprints("assets/a.js", now), ["assets/a.js"]);
  assert.deepEqual(triedFingerprints(null, now), []);
  // Mientras se publica, un servidor da la versión nueva y otro la vieja: la que
  // se deja atrás también cuenta, o la app rebota entre las dos sin parar.
  const vieja = ["assets/index-VIEJA.js"];
  const nueva = ["assets/index-NUEVA.js"];
  const guardado = rememberAttempts(null, [fingerprint(vieja), fingerprint(nueva)], now);
  const tried = triedFingerprints(guardado, now + 5000);
  assert.equal(autoUpdateDecision({ status: "new", tried, published: vieja }), "none", "no vuelve a la que acaba de dejar");
  assert.equal(autoUpdateDecision({ status: "new", tried, published: nueva }), "none", "ni insiste con la que no llegó");
  assert.equal(autoUpdateDecision({ status: "new", tried, published: ["assets/index-OTRA.js"] }), "reload", "una publicación más sí entra");
  assert.deepEqual(triedFingerprints(rememberAttempts(guardado, ["assets/z.js"], now + 31 * 60 * 1000), now + 31 * 60 * 1000), ["assets/z.js"], "lo caducado se suelta");
  assert.equal(Number(guardado.split("@").pop()), now, "vigilantes.js lee la hora del último intento al final");
  const auto = readFileSync(new URL("../src/AutoUpdate.jsx", import.meta.url), "utf8");
  assert.match(auto, /addEventListener\("focus", onFocus\)/);
  assert.match(auto, /addEventListener\("pageshow", onFocus\)/);
  assert.match(auto, /FOCUS_RECHECK_MS/);
}

console.log("PASS app-update");
