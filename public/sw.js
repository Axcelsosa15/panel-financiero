/* Service worker del panel.
   Precarga completa de cada build, incluso los módulos diferidos de Excel
   y los demás recursos de la app, para abrir y trabajar sin internet.
   Los archivos inmutables y de la misma huella pueden copiarse de la
   caché anterior; no se vuelven a bajar si su evidencia es válida.
   Sigue entregando Web Push con el panel cerrado.

   No mezcla dos versiones: cada build tiene su propia caché. La versión
   nueva se instala en segundo plano y solo toma el control cuando la
   página lo pide (al abrir o al aceptar la actualización). Al activarse
   conserva la caché anterior, para que otra pestaña que sigue en el
   build viejo pueda cargar sus propios archivos, y borra las más viejas. */

const CACHE = "panel-precache-__PANEL_CACHE__";
const PRECACHE = __PANEL_PRECACHE__;
const SKIP_WAITING = "PANEL_SKIP_WAITING";
const WORKER_SHELL = "PANEL_WORKER_SHELL";
// Guarda el nombre de la caché anterior: otra pestaña puede seguir con el
// build viejo y todavía pedir un trozo que esa versión ya tenía precargado.
const META = "panel-shell-meta";

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(activar());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === SKIP_WAITING) self.skipWaiting();
  // A visible page may already run the published build while its offline
  // worker is catching up. Reply with ONLY this worker's public cached
  // entry shell, so it can refuse a different intervening publication.
  if (event.data?.type === WORKER_SHELL && event.ports?.[0]) {
    const port = event.ports[0];
    event.waitUntil((async () => {
      let html = null;
      try {
        const response = await (await caches.open(CACHE)).match("./index.html");
        if (response?.ok) html = await response.text();
      } catch { /* No verified offline shell. */ }
      port.postMessage(html);
    })());
  }
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith("/sw.js")) return;
  if (url.pathname.includes("/api/")) return;
  // La búsqueda de actualizaciones pide la página con cache: "reload"
  // (no es una navegación). Si la respondemos desde caché, el panel no ve
  // que no hay red ni que hay una versión nueva. Una recarga de la página
  // sí es navegación: sin red se sirve la versión guardada.
  const bypass = request.cache === "reload" || request.cache === "no-store" || request.cache === "no-cache";
  // Una recarga normal del navegador también marca los JS/CSS/fuentes con
  // reload/no-cache. Son archivos inmutables con huella, ya precargados:
  // saltarse su caché deja el HTML offline pero la app en blanco. La consulta
  // de versión (HTML), los no-store explícitos, APIs y activos sin huella
  // siguen yendo a la red como antes.
  const scope = new URL(self.registration.scope);
  const immutableAsset = url.pathname.startsWith(`${scope.pathname}assets/`)
    && /-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(url.pathname);
  if (bypass && request.mode !== "navigate" && (!immutableAsset || request.cache === "no-store")) return;

  event.respondWith(responder(request));
});

// La notificación debe llevar directo al panel móvil instalado, en Hoy.
// La función manda una ruta relativa («./#hoy»): se resuelve contra el
// scope real del service worker (subruta en Pages, raíz en Vercel) para
// que el toque abra la app instalada y no resuelva fuera de su scope.
function urlDelPanel(destino) {
  const scope = new URL(self.registration.scope);
  const hoy = new URL("#hoy", scope).href;
  try {
    const url = new URL(destino || "#hoy", scope);
    if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) {
      return hoy;
    }
    return url.href;
  } catch {
    return hoy;
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Panel · tu día";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      // tag por regla+fecha: reemplaza en vez de apilar.
      tag: data.tag || "ritmo",
      icon: new URL("icons/icon-192.png", self.registration.scope).href,
      badge: new URL("icons/icon-192.png", self.registration.scope).href,
      data: { url: urlDelPanel(data.url) },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = urlDelPanel(event.notification.data?.url);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        // Solo ventanas del propio panel (dentro del scope): enfocar y
        // llevar a Hoy; una ventana ajena no se toca.
        if (!client.url.startsWith(self.registration.scope)) continue;
        if ("focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(url).catch(() => {});
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// Reuse ONLY the exact hashed, successful public build response. Never
// copy HTML/API/nonhashed responses, redirects, opaque/error or unsafe Vary
// responses. A miss always downloads the actual candidate version.
function hashedBuildUrl(url, scope) {
  return url.origin === scope.origin && url.pathname.startsWith(`${scope.pathname}assets/`)
    && /-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(url.pathname);
}
function reusablePrecache(response, url, scope) {
  if (!response?.ok || !response.url || response.redirected || !hashedBuildUrl(url, scope)) return false;
  const source = new URL(response.url);
  if (source.href !== url.href) return false;
  const vary = response.headers.get("Vary")?.split(",").map(name => name.trim().toLowerCase()).filter(Boolean) || [];
  if (vary.some(name => name !== "origin")) return false;
  return !/\b(?:no-store|private)\b/i.test(response.headers.get("Cache-Control") || "");
}

async function precache() {
  const cache = await caches.open(CACHE);
  const meta = await caches.open(META);
  const outgoingResponse = await meta.match("current");
  const outgoing = outgoingResponse ? await outgoingResponse.text() : "";
  let previous = null;
  if (outgoing.startsWith("panel-precache-")) {
    try { previous = await caches.open(outgoing); } catch { /* Re-download if the previous cache cannot be read. */ }
  }
  const scope = new URL(self.registration.scope);
  // Install still waits for every resource, just as before. A failed fetch
  // rejects installation without altering the previous active cache.
  await Promise.all(PRECACHE.map(async (url) => {
    const absolute = new URL(url, scope);
    const request = new Request(absolute, { cache: "reload" });
    let old = null;
    if (previous && hashedBuildUrl(absolute, scope)) {
      try { old = await previous.match(request); } catch { /* Safe miss: retrieve candidate bytes. */ }
    }
    const response = reusablePrecache(old, absolute, scope) ? old : await fetch(request);
    if (!response.ok) throw new Error(`precache ${url} ${response.status}`);
    await cache.put(url, response);
  }));
  const shell = await cache.match("./index.html");
  if (shell) {
    await cache.put(new Request(new URL("./", self.registration.scope)), shell.clone());
  }
}

async function activar() {
  const meta = await caches.open(META);
  const currentResponse = await meta.match("current");
  const outgoing = currentResponse ? await currentResponse.text() : "";
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith("panel-precache-") && key !== CACHE && key !== outgoing)
      .map((key) => caches.delete(key)),
  );
  if (outgoing && outgoing !== CACHE) await meta.put("previous", new Response(outgoing));
  await meta.put("current", new Response(CACHE));
  await self.clients.claim();
}

// Vite's immutable build files may carry Vary: Origin. The precache is
// fetched without Origin, while same-origin module, style and font requests
// can carry it. Only that known mismatch can be ignored for static assets.
async function matchBuildCache(cache, request) {
  const exact = await cache.match(request, { ignoreSearch: true });
  if (exact) return exact;
  const scope = new URL(self.registration.scope);
  const url = new URL(request.url);
  if (url.origin !== scope.origin || request.headers.get("Origin") !== scope.origin
      || !url.pathname.startsWith(`${scope.pathname}assets/`)
      || !/-[A-Za-z0-9_-]{8,}\.[A-Za-z0-9]+$/.test(url.pathname)) return null;
  const candidate = await cache.match(request, { ignoreSearch: true, ignoreVary: true });
  if (!candidate?.ok || !candidate.url) return null;
  const source = new URL(candidate.url);
  if (source.origin !== scope.origin || source.pathname !== url.pathname) return null;
  const vary = candidate.headers.get("Vary")?.split(",").map((name) => name.trim().toLowerCase());
  return vary?.length && vary.every((name) => name === "origin") ? candidate : null;
}

async function matchCached(request) {
  const cache = await caches.open(CACHE);
  const hit = await matchBuildCache(cache, request);
  if (hit) return hit;
  const meta = await caches.open(META);
  const previousResponse = await meta.match("previous");
  if (!previousResponse) return null;
  const previousName = await previousResponse.text();
  if (!previousName.startsWith("panel-precache-") || previousName === CACHE) return null;
  const previous = await caches.open(previousName);
  return matchBuildCache(previous, request);
}

async function responder(request) {
  if (request.mode === "navigate") {
    try {
      return await fetch(request);
    } catch {
      try {
        const cache = await caches.open(CACHE);
        return (await matchCached(request))
          || (await cache.match("./index.html"))
          || (await cache.match(new URL("./", self.registration.scope)))
          || Response.error();
      } catch {
        return Response.error();
      }
    }
  }
  // A temporary CacheStorage read failure must not block an otherwise
  // healthy network. The network receives the exact original request.
  try {
    const cached = await matchCached(request);
    if (cached) return cached;
  } catch { /* Cache unavailable: try the original resource on the network. */ }
  return fetch(request);
}
