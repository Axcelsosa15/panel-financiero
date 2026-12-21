/* Service worker del panel.
   Precarga una versión completa del build (caché con nombre versionado)
   para abrir sin internet, y sigue entregando las notificaciones Web Push
   con el panel cerrado.

   No mezcla dos versiones: cada build tiene su propia caché. La versión
   nueva se instala en segundo plano y solo toma el control cuando la
   página lo pide (al abrir o al aceptar la actualización). Al activarse
   borra las cachés viejas. */

const CACHE = "panel-precache-__PANEL_CACHE__";
const PRECACHE = __PANEL_PRECACHE__;
const SKIP_WAITING = "PANEL_SKIP_WAITING";

self.addEventListener("install", (event) => {
  event.waitUntil(precache());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(activar());
});

self.addEventListener("message", (event) => {
  if (event.data?.type === SKIP_WAITING) self.skipWaiting();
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
  if (bypass && request.mode !== "navigate") return;

  event.respondWith(responder(request));
});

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
      icon: "icons/icon-192.png",
      badge: "icons/icon-192.png",
      data: { url: data.url || "./#hoy" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "./#hoy";
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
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

async function precache() {
  const cache = await caches.open(CACHE);
  await Promise.all(PRECACHE.map(async (url) => {
    const response = await fetch(new Request(url, { cache: "reload" }));
    if (!response.ok) throw new Error(`precache ${url} ${response.status}`);
    await cache.put(url, response);
  }));
  const shell = await cache.match("./index.html");
  if (shell) {
    await cache.put(new Request(new URL("./", self.registration.scope)), shell.clone());
  }
}

async function activar() {
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((key) => key.startsWith("panel-precache-") && key !== CACHE)
      .map((key) => caches.delete(key)),
  );
  await self.clients.claim();
}

async function responder(request) {
  const cache = await caches.open(CACHE);
  if (request.mode === "navigate") {
    try {
      return await fetch(request);
    } catch {
      return (await cache.match(request, { ignoreSearch: true }))
        || (await cache.match("./index.html"))
        || (await cache.match(new URL("./", self.registration.scope)))
        || Response.error();
    }
  }
  const cached = await cache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  return fetch(request);
}
