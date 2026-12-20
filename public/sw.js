/* Service worker del panel: SOLO push.
   No cachea la app a propósito: la actualización automática del panel
   (AutoUpdate.jsx) ya se encarga de traer la versión nueva, y un SW
   cacheando HTML pelearía con eso. Este SW solo existe para que iOS
   entregue la notificación inteligente con el panel cerrado. */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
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
