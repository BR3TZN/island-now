import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { createApp } from '../server.mjs';
import { createStore } from '../lib/store.mjs';
import { readZip } from '../lib/archive.mjs';
import { extensionPath } from '../lib/youtube.mjs';
import { APP_VERSION } from '../lib/version.mjs';

const videoId = 'dQw4w9WgXcQ', extensionOrigin = 'chrome-extension://' + 'a'.repeat(32);
const sample = (sequence = 1, extra = {}) => ({ source: 'youtube', sourceId: 'tab_1', sequence, videoId,
  title: '<b>Song title</b>', artist: 'Video channel', duration: 200000, progress: 45000, isPlaying: true, ...extra });
async function fixture(t, fetchFn) {
  const directory = mkdtempSync(join(tmpdir(), 'island-youtube-')); let now = Date.now();
  const store = createStore(directory);
  let app = createApp({ store, port: 0, now: () => now, fetchFn: fetchFn || (async () => { throw new Error('Unexpected provider request'); }) });
  let origin = await app.start(), csrf = (await (await fetch(origin + '/api/state')).json()).csrf;
  const p = store.state.profiles[0], path = `/api/profiles/${p.id}`;
  const call = (route, method = 'GET', data) => fetch(origin + route, { method, headers: method === 'GET' ? {} : { Origin: origin, 'X-Island-CSRF': csrf, 'Content-Type': 'application/json' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const bridge = (route, data, token, requestOrigin = extensionOrigin) => fetch(origin + '/api/youtube/' + route, { method: 'POST',
    headers: { ...(requestOrigin ? { Origin: requestOrigin } : {}), 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(data) });
  const pair = async () => {
    const attempt = await (await call(path + '/youtube/pair', 'POST', {})).json();
    const response = await bridge('pair', { code: attempt.code }); assert.equal(response.status, 200);
    return { ...attempt, ...await response.json() };
  };
  t.after(async () => { await app.close(); rmSync(directory, { recursive: true, force: true }); });
  return { p, path, call, bridge, pair, directory, tick(ms) { now += ms; }, get app() { return app; },
    async restart() { await app.close(); await new Promise(setImmediate); app = createApp({ store: createStore(directory), port: 0, now: () => now, fetchFn }); origin = await app.start(); csrf = (await (await fetch(origin + '/api/state')).json()).csrf; } };
}

test('YouTube pairs once, shows playback on the existing OBS URL and never exposes the bridge token', async t => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jOZkAAAAASUVORK5CYII=', 'base64');
  const f = await fixture(t, async url => { assert.equal(url, `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`); return new Response(png, { headers: { 'Content-Type': 'image/png' } }); });
  const key = f.p.overlayKey, linked = await f.pair();
  assert.equal((await f.bridge('pair', { code: linked.code })).status, 400);
  await f.call(f.path, 'PATCH', { settings: { source: 'youtube' } });
  assert.equal((await f.bridge('playback', sample(), linked.token)).status, 200);
  const data = await (await f.call(`/api/overlay/${key}`)).json();
  assert.equal(data.source, 'youtube'); assert.equal(data.status, 'playing'); assert.equal(data.track.title, '<b>Song title</b>');
  assert.equal(data.track.url, `https://www.youtube.com/watch?v=${videoId}`); assert.match(data.track.cover, /^\/api\/cover\//);
  assert.equal((await f.call(data.track.cover)).status, 200);
  assert.equal(f.p.overlayKey, key);
  for (const route of ['/api/state', f.path + '/youtube', `/api/overlay/${key}`]) {
    const text = await (await f.call(route)).text(); assert.equal(text.includes(linked.token), false); assert.equal(text.includes('tokenHash'), false);
  }
  assert.equal(readFileSync(join(f.directory, 'state.enc')).includes(Buffer.from(linked.token)), false);
  const zip = readZip(Buffer.from(await (await f.call('/api/youtube/extension.zip')).arrayBuffer()), extensionPath);
  assert.equal(JSON.parse(zip.get('manifest.json')).manifest_version, 3);
  assert.equal(JSON.parse(zip.get('manifest.json')).version, APP_VERSION);
  assert.ok(zip.has('background.js')); assert.ok(zip.has('README.md'));
  assert.ok([...zip.values()].every(bytes => !bytes.toString().includes(linked.token)));
});

test('YouTube bridge rejects unknown tokens, web-page writes, expired codes and invalid metadata', async t => {
  const f = await fixture(t);
  assert.equal((await f.bridge('playback', sample())).status, 401);
  assert.equal((await f.bridge('pair', { code: '00000-00000' }, undefined, 'https://evil.example')).status, 403);
  const attempt = await (await f.call(f.path + '/youtube/pair', 'POST', {})).json(); f.tick(300001);
  assert.equal((await f.bridge('pair', { code: attempt.code })).status, 400);
  const linked = await f.pair();
  assert.equal((await f.bridge('playback', sample(), 'b'.repeat(43))).status, 401);
  assert.equal((await f.bridge('playback', sample(1, { sourceId: '../private' }), linked.token)).status, 400);
  assert.equal((await f.bridge('playback', sample(), linked.token, 'https://www.youtube.com')).status, 403);
  const noCsrf = await f.bridge('pair', {}, undefined); assert.equal(noCsrf.status, 400);
  const bad = await fetch(f.app.origin + f.path + '/youtube/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(bad.status, 403);
  assert.equal((await f.bridge('playback', sample(), linked.token, '')).status, 200);
  await f.call(f.path + '/youtube/disconnect', 'POST', {});
  assert.equal((await f.bridge('playback', sample(2), linked.token)).status, 401);
});

test('YouTube handles seeking, pauses, ads, multiple tabs, reordered replies and missing heartbeats', async t => {
  const f = await fixture(t), linked = await f.pair();
  await f.call(f.path, 'PATCH', { settings: { source: 'youtube', hidePaused: false } });
  const read = async () => (await f.call(f.path + '/playback')).json();
  await f.bridge('playback', sample(), linked.token); f.tick(1000);
  await f.bridge('playback', sample(1, { sourceId: 'tab_2', source: 'youtube-music', title: 'Second song' }), linked.token);
  assert.equal((await read()).track.title, 'Second song');
  await f.bridge('playback', sample(2, { sourceId: 'tab_2', isPlaying: false, title: 'Second song' }), linked.token);
  assert.equal((await read()).track.title, '<b>Song title</b>');
  await f.bridge('playback', sample(3, { isPlaying: false, progress: 120000 }), linked.token);
  assert.equal((await read()).track.progress, 120000);
  await f.bridge('playback', sample(2, { progress: 1000 }), linked.token);
  assert.equal((await read()).track.progress, 120000);
  await f.bridge('playback', sample(4, { ad: true }), linked.token);
  assert.equal((await read()).track.title, 'Second song');
  f.tick(15001); assert.equal((await read()).track, null);
  await f.bridge('playback', sample(5, { cover: 'http://127.0.0.1/private' }), linked.token);
  assert.equal(f.app.youtube.playback(f.p).track.cover, `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`);
});

test('YouTube source and pairing survive an app restart while old playback data does not', async t => {
  const f = await fixture(t), linked = await f.pair();
  await f.call(f.path, 'PATCH', { settings: { source: 'youtube' } });
  await f.bridge('playback', sample(), linked.token);
  await f.restart();
  const state = await (await f.call('/api/state')).json();
  assert.equal(state.profiles[0].youtube.paired, true); assert.equal(state.profiles[0].settings.source, 'youtube');
  assert.equal((await (await f.call(f.path + '/playback')).json()).track, null);
  assert.equal((await f.bridge('playback', sample(2), linked.token)).status, 200);
  assert.equal((await (await f.call(f.path + '/playback')).json()).status, 'playing');
});

test('extension background pairs with the real local API, keeps tokens private and reconnects after service-worker and app restarts', async t => {
  const f = await fixture(t), code = await (await f.call(f.path + '/youtube/pair', 'POST', {})).json();
  const extensionId = 'a'.repeat(32), options = { id: extensionId, url: extensionOrigin + '/options.html' };
  const sender = { id: extensionId, url: 'https://www.youtube.com/watch?v=' + videoId, tab: { id: 21 } };
  let saved = {}, listener, removeTab, requests = [];
  const load = () => {
    const chrome = { storage: { local: { get: async () => saved, set: async value => { saved = structuredClone(value); }, remove: async () => { saved = {}; } } },
      runtime: { id: extensionId, getURL: path => extensionOrigin + '/' + path, onMessage: { addListener: fn => { listener = fn; } },
        onInstalled: { addListener() {} } }, tabs: { onRemoved: { addListener: fn => { removeTab = fn; } } } };
    vm.runInNewContext(readFileSync(new URL('../public/youtube-extension/background.js', import.meta.url), 'utf8'), {
      chrome, URL, AbortSignal, fetch: async (url, init) => { requests.push({ url, init }); return fetch(url, init); },
    });
  };
  const send = (message, origin = options) => new Promise(resolve => { assert.equal(listener(message, origin, resolve), true); });
  load();
  assert.equal((await send({ type: 'pair', code: code.code, port: Number(new URL(f.app.origin).port) }, sender)).ok, false);
  assert.equal((await send({ type: 'pair', code: code.code, port: 1 })).ok, false);
  const linked = await send({ type: 'pair', code: code.code, port: Number(new URL(f.app.origin).port) });
  assert.equal(linked.ok, true); assert.equal(linked.paired, true); assert.ok(saved.bridge.token);
  assert.equal(JSON.stringify(linked).includes(saved.bridge.token), false);
  const status = await send({ type: 'status' }); assert.equal(JSON.stringify(status).includes(saved.bridge.token), false);
  const event = { type: 'playback', instance: 'instance_1', ...sample() };
  assert.equal((await send(event, { ...sender, id: 'foreign-extension' })).ok, false);
  assert.equal((await send(event, { ...sender, url: 'https://evil.example' })).ok, false);
  assert.equal((await send(event, sender)).ok, true);
  assert.equal(f.app.youtube.playback(f.p).track.title, '<b>Song title</b>');
  assert.ok(requests.every(({ url }) => url.startsWith(f.app.origin + '/api/youtube/')));
  assert.equal(JSON.parse(requests.at(-1).init.body).sourceId, '21_instance_1');
  assert.match(requests.at(-1).init.headers.Authorization, /^Bearer /);
  await removeTab(sender.tab.id); assert.equal(f.app.youtube.playback(f.p).track, null);
  await f.restart();
  // The new fixture uses a different ephemeral port. Production keeps its configured port.
  saved.bridge.port = Number(new URL(f.app.origin).port); load();
  assert.equal((await send({ ...event, sequence: 3 }, sender)).ok, true);
  assert.equal(f.app.youtube.playback(f.app.store.state.profiles[0]).track.title, '<b>Song title</b>');
  await f.call(f.path + '/youtube/disconnect', 'POST', {});
  assert.equal((await send({ ...event, sequence: 4 }, sender)).ok, false);
  assert.deepEqual(saved, {}); assert.equal((await send({ type: 'status' })).paired, false);
});

test('extension heartbeat resumes after page restoration and never continues while suspended', async () => {
  const events = new Map(), timers = new Map(); let serial = 0, release, sends = 0;
  const target = { addEventListener(name, fn) { events.set(name, fn); } };
  vm.runInNewContext(readFileSync(new URL('../public/youtube-extension/content.js', import.meta.url), 'utf8'), {
    document: target, window: target, location: { href: 'https://www.youtube.com/watch?v=' + videoId },
    crypto: { randomUUID: () => 'instance-1' }, IslandYouTubeCapture: { read: () => sample() },
    chrome: { runtime: { sendMessage: () => { sends++; return new Promise(resolve => { release = resolve; }); } } },
    setTimeout: fn => { timers.set(++serial, fn); return serial; }, clearTimeout: id => timers.delete(id),
  });
  assert.equal(sends, 1); events.get('pagehide')(); release(); await new Promise(setImmediate);
  assert.equal(timers.size, 0); events.get('pageshow')(); assert.equal(timers.size, 1);
  const next = [...timers.values()][0]; timers.clear(); next(); assert.equal(sends, 2);
  release(); await new Promise(setImmediate); assert.equal(timers.size, 1);
  events.get('pagehide')(); assert.equal(timers.size, 0);
});

test('Automatic selection keeps Spotify priority and falls back to active YouTube playback', async t => {
  let isPlaying = true;
  const f = await fixture(t, async () => new Response(JSON.stringify({ is_playing: isPlaying, progress_ms: 1000,
    item: { id: 'spotify-song', type: 'track', name: 'Spotify song', artists: [{ name: 'Artist' }], duration_ms: 200000, album: { images: [] } } }), { headers: { 'Content-Type': 'application/json' } }));
  Object.assign(f.p, { clientId: 'a'.repeat(32), accessToken: 'SPOTIFY', refreshToken: 'SPOTIFY', expiresAt: Date.now() + 3600000 });
  const linked = await f.pair();
  await f.bridge('playback', sample(), linked.token); await f.call(f.path, 'PATCH', { settings: { source: 'auto' } });
  assert.equal((await (await f.call(f.path + '/playback')).json()).source, 'spotify');
  isPlaying = false; f.tick(4000);
  assert.equal((await (await f.call(f.path + '/playback')).json()).source, 'youtube');
});

test('YouTube capture reads ordinary video metadata and YouTube Music metadata without page credentials', () => {
  const context = { URL };
  vm.runInNewContext(readFileSync(new URL('../public/youtube-extension/capture.js', import.meta.url), 'utf8'), context);
  const video = { paused: false, ended: false, duration: 200, currentTime: 45 };
  const query = entries => ({ querySelector: key => entries[key] || null });
  const normal = query({ 'video.html5-main-video': video, 'ytd-watch-metadata h1': { textContent: 'Video title' }, 'ytd-watch-metadata #owner #channel-name a': { textContent: 'Channel' } });
  const data = context.IslandYouTubeCapture.read(normal, `https://www.youtube.com/watch?v=${videoId}`);
  assert.equal(data.title, 'Video title'); assert.equal(data.artist, 'Channel'); assert.equal(data.progress, 45000);
  const bar = query({ '.title': { textContent: 'Song title' }, '.byline a': { textContent: 'Artist' }, img: { src: 'https://lh3.googleusercontent.com/cover' } });
  const music = query({ 'video.html5-main-video': video, 'ytmusic-player-bar': bar, 'ytmusic-player-bar a[href*="watch?v="]': { href: `https://music.youtube.com/watch?v=${videoId}` } });
  const song = context.IslandYouTubeCapture.read(music, 'https://music.youtube.com/');
  assert.equal(song.title, 'Song title'); assert.equal(song.artist, 'Artist'); assert.equal(song.source, 'youtube-music');
  assert.equal(song.cover, 'https://lh3.googleusercontent.com/cover');
});
