/* Imported by the generated service worker (vite.config.ts workbox.importScripts).
 * A tap on a game notification (platform/notifications/webProvider.ts): focus the game and tell it
 * which one, or open it with ?notif=<type> when it isn't running. */
self.addEventListener('notificationclick', (event) => {
  const type = event.notification.data && event.notification.data.type;
  event.notification.close();
  if (!type) return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list[0];
      if (client) {
        client.postMessage({ kind: 'notif-tap', type });
        return client.focus();
      }
      return self.clients.openWindow(new URL('./?notif=' + encodeURIComponent(type), self.registration.scope).href);
    }),
  );
});
