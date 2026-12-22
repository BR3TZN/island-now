import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';
import { createStore } from '../lib/store.mjs';
import { openTestBrowser } from './browser-harness.mjs';

const root = mkdtempSync(join(tmpdir(), 'island-obs-start-'));
const openBrowser = () => openTestBrowser({ root });

let app, browser, title = 'Before reboot';
const fetchFn = async () => new Response(JSON.stringify({ is_playing: true, progress_ms: 30000,
  item: { id: title, type: 'track', name: title, artists: [{ name: 'Test Artist' }], duration_ms: 240000,
    album: { name: 'Test Album', images: [] }, external_urls: { spotify: 'https://open.spotify.com/track/test' } } }), { headers: { 'Content-Type': 'application/json' } });
try {
  const store = createStore(join(root, 'data'));
  app = createApp({ store, port: 0, fetchFn });
  const origin = await app.start(), profile = store.state.profiles[0];
  Object.assign(profile, { clientId: 'a'.repeat(32), accessToken: 'TEST', refreshToken: 'TEST', expiresAt: Date.now() + 3600000, connectedAt: Date.now() });
  profile.settings.mode = 'always'; store.save();
  const url = `${origin}/overlay/${profile.overlayKey}`;
  browser = await openBrowser(); await browser.navigate(url);
  await browser.waitFor("document.getElementById('song-title')?.textContent === 'Before reboot'");
  await browser.evaluate('navigator.serviceWorker.ready.then(() => true)');
  await browser.waitFor('!!navigator.serviceWorker.controller');
  const cached = await browser.evaluate('(async () => { const cache = await caches.open((await caches.keys())[0]); return (await cache.keys()).map(request => new URL(request.url).pathname); })()');
  assert.ok(cached.includes('/overlay.html')); assert.ok(cached.every(path => !path.startsWith('/api/')));
  await browser.stop(); browser = undefined; await app.close(); app = undefined;

  // A new browser process and no backend. Reusing the persisted profile matches
  // restarting OBS after Windows has booted, before Island Now is ready.
  browser = await openBrowser();
  assert.equal((await browser.navigate(url)).errorText, undefined);
  await browser.waitFor("!!document.getElementById('widget')");
  assert.equal(await browser.evaluate("document.getElementById('widget').classList.contains('hidden')"), true);
  title = 'After reboot - different song';
  app = createApp({ store: createStore(join(root, 'data')), port: Number(new URL(origin).port), fetchFn });
  await app.start();
  await browser.waitFor("document.getElementById('song-title')?.textContent === 'After reboot - different song'");
  await browser.waitFor("!document.getElementById('widget').classList.contains('hidden')");
  assert.equal(await browser.evaluate('location.href'), url);
  console.log('OBS-Kaltstart: neuer Browserprozess startet ohne Backend; bestehende URL zeigt nach Backend-Start den neuen Song ohne Reload oder Play.');

  // Real DOM selectors and widget rendering in the isolated test browser.
  await browser.evaluate(readFileSync(new URL('../public/youtube-extension/capture.js', import.meta.url), 'utf8'));
  const capture = await browser.evaluate(`(() => {
    const doc = new DOMParser().parseFromString('<ytmusic-player-bar><a href="https://music.youtube.com/watch?v=dQw4w9WgXcQ"><span class="title">Music title</span></a><span class="byline"><a>Music artist</a></span><img src="https://lh3.googleusercontent.com/cover"></ytmusic-player-bar><video class="html5-main-video"></video>', 'text/html');
    Object.defineProperties(doc.querySelector('video'), { paused: { value: false }, duration: { value: 200 }, currentTime: { value: 45 } });
    return IslandYouTubeCapture.read(doc, 'https://music.youtube.com/');
  })()`);
  assert.equal(capture.title, 'Music title'); assert.equal(capture.artist, 'Music artist'); assert.equal(capture.progress, 45000);
  assert.equal(capture.videoId, 'dQw4w9WgXcQ'); assert.equal(capture.isPlaying, true);
  const normal = await browser.evaluate(`(() => {
    const doc = new DOMParser().parseFromString('<ytd-watch-metadata><h1>Video title</h1><div id="owner"><div id="channel-name"><a>Video channel</a></div></div></ytd-watch-metadata><video></video>', 'text/html');
    return IslandYouTubeCapture.read(doc, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  })()`);
  assert.equal(normal.title, 'Video title'); assert.equal(normal.artist, 'Video channel');
  const currentProfile = app.store.state.profiles[0];
  currentProfile.settings.source = 'youtube'; app.store.save();
  app.youtube.pair(app.youtube.begin(currentProfile));
  app.youtube.accept(currentProfile, { ...capture, sourceId: 'browser_fixture', sequence: 1 });
  await browser.waitFor("document.getElementById('song-title')?.textContent === 'Music title'");
  assert.equal(await browser.evaluate("document.getElementById('provider-name').textContent"), 'YouTube Music');
  assert.equal(await browser.evaluate("document.getElementById('widget').getAttribute('href')"), 'https://music.youtube.com/watch?v=dQw4w9WgXcQ');
  await browser.navigate(origin + '/#connection-youtube');
  await browser.waitFor("document.getElementById('youtube-disconnect')?.hidden === false");
  assert.equal(await browser.evaluate("document.querySelector('[data-connection-panel=youtube]').hidden"), false);
  assert.equal(await browser.evaluate("document.getElementById('youtube-pair').hidden"), true);
  assert.equal(await browser.evaluate("document.getElementById('playback-source').value"), 'youtube');
  await browser.evaluate("document.getElementById('youtube-disconnect').click()");
  await browser.waitFor("document.getElementById('youtube-pair').hidden === false");
  await browser.evaluate("document.getElementById('youtube-pair').click()");
  await browser.waitFor("document.getElementById('youtube-code').value.length === 11");
  app.youtube.pair({ code: await browser.evaluate("document.getElementById('youtube-code').value") });
  await browser.waitFor("document.getElementById('youtube-pairing').hidden === true && document.getElementById('youtube-pair').hidden === true");
  await browser.evaluate("document.querySelector('[data-workspace=widget]').click(); const select = document.getElementById('playback-source'); select.value = 'auto'; select.dispatchEvent(new Event('change', { bubbles: true }));");
  await browser.waitFor("fetch('/api/state').then(r => r.json()).then(data => data.profiles[0].settings.source === 'auto')");
  assert.equal(currentProfile.settings.source, 'auto');
  await browser.navigate(url);
  await browser.waitFor("document.getElementById('provider-name')?.textContent === 'Spotify'");
  await browser.waitFor("document.getElementById('song-title')?.textContent === 'After reboot - different song'");
  console.log('YouTube: echte DOM-Abfragen, Quellenwechsel im selben Widget, Verbindungs-Tabs, Einmalcode und Speichern der automatischen Quelle geprueft.');
} finally {
  if (browser) await browser.stop();
  if (app) await app.close();
  rmSync(root, { recursive: true, force: true });
}
