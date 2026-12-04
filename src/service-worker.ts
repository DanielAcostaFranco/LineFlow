/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

// Only used to show "it's your turn" notifications (Android needs a service worker for them).
// It caches nothing, so the app always loads fresh from the server.

const sw = self as unknown as ServiceWorkerGlobalScope;

sw.addEventListener('install', () => { void sw.skipWaiting(); });
sw.addEventListener('activate', (event) => { event.waitUntil(sw.clients.claim()); });

// Tapping the notification brings the ticket page back.
sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url ?? '/', sw.location.origin);
  event.waitUntil((async () => {
    const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).pathname === url.pathname);
    if (open) return open.focus();
    return sw.clients.openWindow(url.href);
  })());
});
