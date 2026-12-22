// Serves private games out of this browser's cache, where src/private/package.js unpacks them: a request
// for private/<id>/<path> is that file of the package. Everything else goes to the network untouched.
addEventListener("install", () => skipWaiting());
addEventListener("activate", e => e.waitUntil(clients.claim()));
addEventListener("fetch", e => {
  const url = new URL(e.request.url), scope = registration.scope;
  const id = url.href.startsWith(scope) && url.href.slice(scope.length).match(/^([0-9a-f]{8})\//)?.[1];
  if (!id) return;
  e.respondWith((async () => {
    const file = await caches.match(url.origin + url.pathname, { cacheName: "private-" + id });
    if (file) return file;
    // Not on this device (any more): the hub, which asks for the password.
    return e.request.mode === "navigate" ? Response.redirect(scope + url.search) : new Response("Not in the package", { status: 404 });
  })());
});
