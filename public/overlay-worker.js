// Only the public widget shell is stored. Playback, covers, profiles and tokens
// always come from the live server and must never be restored from this cache.
const CACHE = 'island-overlay-shell-__ISLAND_VERSION__';
const ASSETS = ['/overlay.html', '/widget.js', '/widget-state.mjs', '/widget-polling.mjs',
  '/themes.mjs', '/cover-colors.mjs', '/retro-player.mjs', '/widget.css', '/quest-parchment.svg',
  '/custom-widget.mjs', '/custom-renderer.mjs', '/progress-shapes.mjs', '/fonts/caveat.ttf'];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('island-overlay-shell-') && name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const page = request.mode === 'navigate' && /^\/overlay\/[A-Za-z0-9_-]{43}$/.test(url.pathname);
  if (!page && !ASSETS.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Use one complete version of the JavaScript and CSS, including when a page
    // is restored before the application has started after a PC reboot.
    if (!page) return await cache.match(url.pathname) || fetch(request);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 2500);
    try { return await fetch(request, { signal: controller.signal }); }
    catch {
      const shell = await cache.match('/overlay.html');
      if (shell) return shell;
      return Response.error();
    } finally { clearTimeout(timeout); }
  })());
});
