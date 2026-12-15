import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const origin = 'http://127.0.0.1:17653', key = 'x'.repeat(43);
function fixture() {
  const handlers = new Map(), storage = new Map(), requests = [];
  let online = true, status = 200, claimed = false;
  const fetchFn = async request => {
    requests.push(request.url);
    if (!online) throw new TypeError('Connection refused');
    return new Response(new URL(request.url).pathname === '/overlay.html' ? '<html>Widget shell</html>' : 'asset', {
      status, headers: { 'Content-Security-Policy': "default-src 'self'", 'X-Frame-Options': 'SAMEORIGIN' } });
  };
  const caches = {
    async open(name) {
      if (!storage.has(name)) storage.set(name, new Map());
      const entries = storage.get(name);
      return {
        async addAll(items) { for (const request of items) entries.set(new URL(request.url).pathname, await fetchFn(request)); },
        async match(path) { return entries.get(path)?.clone(); },
      };
    },
    async keys() { return [...storage.keys()]; }, async delete(name) { return storage.delete(name); },
  };
  const self = { location: { origin }, addEventListener(name, handler) { handlers.set(name, handler); },
    async skipWaiting() {}, clients: { async claim() { claimed = true; } } };
  class LocalRequest extends Request { constructor(path, options) { super(new URL(path, origin), options); } }
  const source = readFileSync(new URL('../public/overlay-worker.js', import.meta.url), 'utf8').replace('__ISLAND_VERSION__', 'test');
  vm.runInNewContext(source, { self, caches, fetch: fetchFn, URL, Request: LocalRequest, Response, AbortController, setTimeout, clearTimeout });
  async function lifecycle(name) { let work; handlers.get(name)({ waitUntil(task) { work = task; } }); await work; }
  function get(path, mode = 'cors', method = 'GET') {
    let response;
    handlers.get('fetch')({ request: { url: new URL(path, origin).href, mode, method }, respondWith(work) { response = work; } });
    return response;
  }
  return { storage, requests, lifecycle, get, get claimed() { return claimed; },
    offline() { online = false; }, status(value) { status = value; } };
}

test('Offline installation stores only the complete public widget shell and retires only its own old caches', async () => {
  const f = fixture();
  f.storage.set('island-overlay-shell-old', new Map()); f.storage.set('unrelated-cache', new Map());
  await f.lifecycle('install'); await f.lifecycle('activate');
  assert.equal(f.claimed, true); assert.equal(f.storage.has('island-overlay-shell-old'), false);
  assert.equal(f.storage.has('unrelated-cache'), true);
  const paths = [...f.storage.get('island-overlay-shell-test').keys()];
  assert.ok(paths.includes('/overlay.html')); assert.ok(paths.includes('/widget-polling.mjs'));
  assert.ok(paths.includes('/retro-player.mjs')); assert.ok(paths.includes('/quest-parchment.svg'));
  assert.ok(paths.every(path => !path.startsWith('/api/') && !path.includes(key)));
});

test('Cold navigation without a server restores executable shell and assets while preserving response protections', async () => {
  const f = fixture(); await f.lifecycle('install'); f.offline();
  const response = await f.get(`/overlay/${key}`, 'navigate');
  assert.equal(response.status, 200); assert.equal(await response.text(), '<html>Widget shell</html>');
  assert.equal(response.headers.get('Content-Security-Policy'), "default-src 'self'");
  assert.equal(response.headers.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal((await f.get('/widget.js')).status, 200);
});

test('Playback, accounts, covers and invalid links never receive an offline success response', async () => {
  const f = fixture(); await f.lifecycle('install'); f.offline();
  for (const path of [`/api/overlay/${key}`, `/api/cover/${key}/image`, '/api/state', '/auth/callback', '/']) assert.equal(f.get(path), undefined);
  assert.equal(f.get('https://example.com/widget.js'), undefined);
  assert.equal(f.get('/widget.js', 'cors', 'POST'), undefined);
  assert.equal(f.get('/overlay/not-a-key', 'navigate'), undefined);
  const online = fixture(); await online.lifecycle('install'); online.status(404);
  assert.equal((await online.get(`/overlay/${key}`, 'navigate')).status, 404);
});
