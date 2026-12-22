import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { normalizeWidget, widgetPreset, exportWidget, importWidget, bindText, widgetFields, imageUrl } from '../public/custom-widget.mjs';
import { linePath, lineY, progressRatio } from '../public/progress-shapes.mjs';
import { PROGRESS_SHAPES, THEME_IDS, themeFrameSize } from '../public/themes.mjs';
import { createApp } from '../server.mjs';
import { createStore } from '../lib/store.mjs';

test('Widget files round-trip all five starter layouts, keep dynamic fields and omit application credentials', () => {
  for (const name of ['bar', 'dynamic', 'note', 'cards', 'window', 'blank']) {
    const widget = widgetPreset(name), bytes = exportWidget({ ...widget, accessToken: 'SECRET', clientId: 'SECRET', elements: widget.elements.map(e => ({ ...e, onclick: 'alert(1)' })) });
    assert.deepEqual(importWidget(bytes), widget); assert.equal(bytes.includes('SECRET'), false); assert.equal(bytes.includes('onclick'), false);
    const size = themeFrameSize({ theme: 'custom', customWidget: widget }); assert.equal(size.obsWidth, widget.width); assert.equal(size.obsHeight, widget.height);
  }
  assert.throws(() => importWidget('{"schema":2,"type":"island-now-widget","widget":{}}'));
  assert.throws(() => importWidget('{"type":"unrelated"}')); assert.throws(() => importWidget('x'.repeat(262145)));
});

test('Widget import bounds canvas and layers and rejects executable properties, unsafe fills and image URLs', () => {
  const widget = normalizeWidget({ width: Infinity, height: -30, background: 'url(javascript:1)', elements: Array.from({ length: 60 }, (_, i) => ({
    id: 'x'.repeat(60), type: i === 0 ? 'script' : 'image', x: -100, width: 90000, font: 'url(evil)', fill: 'expression(evil)', image: 'javascript:alert(1)', text: '<img src=x onerror=alert(1)>', onclick: 'secret', opacity: -20,
  })) });
  assert.equal(widget.width, 800); assert.equal(widget.height, 80); assert.equal(widget.background, 'transparent');
  assert.equal(widget.elements.length, 40); assert.equal(new Set(widget.elements.map(e => e.id)).size, 40);
  assert.equal(widget.elements[0].type, 'text');
  for (const e of widget.elements) { assert.equal(e.x, 0); assert.equal(e.width, 1920); assert.equal(e.font, 'sans'); assert.equal(e.image, ''); assert.equal(e.opacity, 0); assert.equal(Object.hasOwn(e, 'onclick'), false); }
  for (const url of ['http://example.org/a.png', 'file:///local', 'https://user:pass@example.org/a.png', 'https://example.org:444/a.png', 'data:image/svg+xml,test']) assert.equal(imageUrl(url), '');
  assert.equal(imageUrl('https://example.org/image.webp'), 'https://example.org/image.webp');
});

test('Text fields show the current source, exact time values and optional requester without evaluating text', () => {
  const fields = widgetFields({ source: 'youtube-music', status: 'playing', track: { title: '<script>literal</script>', artist: '{title}', duration: 243000 } }, 114000);
  assert.equal(bindText('{title} · {artist} · {elapsed} / {duration} · {remaining} · {source}', fields), '<script>literal</script> · {title} · 1:54 / 4:03 · 2:09 · YouTube Music');
  assert.equal(fields.requester, ''); assert.equal(bindText('{unknown}', fields), '{unknown}'); assert.equal(widgetFields({}, 0).elapsed, '0:00');
});

test('All progress shapes preserve actual progress, finite geometry, seek limits and minimum canvas sizes', () => {
  for (const shape of PROGRESS_SHAPES) {
    for (const width of [1, 25, 320, 720, 1920]) {
      const path = linePath(shape, width); assert.match(path, /^M/); assert.doesNotMatch(path, /NaN|Infinity|undefined/);
      for (let x = 0; x <= width; x += 3) assert.ok(lineY(shape, x) >= 0 && lineY(shape, x) <= 16);
    }
  }
  assert.equal(progressRatio(50, 200), .25); assert.equal(progressRatio(-10, 200), 0); assert.equal(progressRatio(999, 200), 1); assert.equal(progressRatio(1, 0), 0); assert.equal(progressRatio(NaN, 10), 0);
  for (const width of [320, 600, 720]) assert.ok(themeFrameSize({ theme: 'note', width }).obsHeight >= width * .88 + 60);
});

async function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), 'island-editor-')), store = createStore(directory); let now = Date.now(), title = 'Current song', id = 'song-one';
  const app = createApp({ store, port: 0, now: () => now, fetchFn: async () => new Response(JSON.stringify({ is_playing: true, progress_ms: 45000, item: { id, type: 'track', name: title, duration_ms: 200000, artists: [{ name: 'Artist' }], album: { images: [] } } }), { headers: { 'Content-Type': 'application/json' } }) });
  const origin = await app.start(), p = store.state.profiles[0], state = await (await fetch(origin + '/api/state')).json();
  Object.assign(p, { clientId: 'a'.repeat(32), accessToken: 'SECRET', refreshToken: 'SECRET', expiresAt: now + 3600000 });
  const call = (path, method = 'GET', value) => fetch(origin + path, { method, headers: method === 'GET' ? {} : { Origin: origin, 'X-Island-CSRF': state.csrf, 'Content-Type': 'application/json' }, ...(value === undefined ? {} : { body: JSON.stringify(value) }) });
  t.after(async () => { await app.close(); rmSync(directory, { recursive: true, force: true }); });
  return { app, store, p, call, directory, next(track) { id = track; title = track; now += 4000; }, now: () => now };
}
test('Custom widgets persist per profile, reach OBS on the same URL and keep untrusted input normalized', async t => {
  const f = await fixture(t), path = `/api/profiles/${f.p.id}`, url = f.p.overlayKey;
  const widget = widgetPreset('note'); widget.elements.push({ type: 'text', id: 'unsafe', text: '{title}', onclick: 'SECRET', fill: 'url(secret)' });
  const response = await f.call(path, 'PATCH', { settings: { theme: 'custom', customWidget: widget, progressShape: 'wave' } }); assert.equal(response.status, 200);
  const data = await (await f.call(`/api/overlay/${url}`)).json(); assert.equal(data.settings.theme, 'custom'); assert.equal(data.settings.progressShape, 'wave');
  assert.equal(JSON.stringify(data).includes('SECRET'), false); assert.equal(data.settings.customWidget.elements.at(-1).fill, 'transparent');
  assert.deepEqual(createStore(f.directory).state.profiles[0].settings.customWidget, data.settings.customWidget);
  const another = await (await f.call('/api/profiles', 'POST', { label: 'Second profile' })).json(); assert.equal(another.settings.customWidget, undefined); assert.equal(another.settings.theme, 'island');
  assert.equal((await f.call(path, 'PATCH', { padding: 'x'.repeat(280000) })).status, 413);
  for (const asset of ['/widget-editor.js', '/custom-widget.mjs', '/custom-renderer.mjs', '/progress-shapes.mjs', '/editor.css', '/fonts/caveat.ttf']) assert.equal((await f.call(asset)).status, 200);
});
test('Requester labels use only successfully queued matching Spotify tracks and do not leak across songs or profiles', async t => {
  const f = await fixture(t); f.p.songRequests = { history: [{ at: f.now(), status: 'queued', trackUri: 'spotify:track:song-one', user: 'viewer' }, { at: f.now(), status: 'rejected', trackUri: 'spotify:track:rejected', user: 'wrong' }] };
  const read = async () => (await f.call(`/api/overlay/${f.p.overlayKey}`)).json();
  assert.equal((await read()).requester, 'viewer'); assert.ok(f.p.songRequests.history[0].playedAt);
  assert.equal((await read()).requester, 'viewer'); f.next('different'); assert.equal((await read()).requester, '');
  f.next('song-one'); assert.equal((await read()).requester, ''); f.next('rejected'); assert.equal((await read()).requester, '');
});
