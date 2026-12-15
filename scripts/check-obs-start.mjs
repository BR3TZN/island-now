// Runs against an isolated Chromium/Edge profile, never a user's browser.
// Node standard library only; CI runners already provide Chrome or Edge.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';
import { createStore } from '../lib/store.mjs';

const root = mkdtempSync(join(tmpdir(), 'island-obs-start-'));
const candidates = [process.env.ISLAND_TEST_BROWSER, '/usr/bin/google-chrome', '/usr/bin/chromium',
  ...['ProgramFiles', 'ProgramFiles(x86)'].flatMap(key => process.env[key] ? [
    join(process.env[key], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    join(process.env[key], 'Microsoft', 'Edge', 'Application', 'msedge.exe')] : [])];
const executable = candidates.find(path => path && existsSync(path));
if (!executable) { rmSync(root, { recursive: true, force: true }); throw new Error('Chrome/Edge fehlt. ISLAND_TEST_BROWSER auf die Browser-EXE setzen.'); }
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function openBrowser() {
  const profile = join(root, 'browser'), portFile = join(profile, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const child = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--disable-background-networking', '--disable-extensions', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '', launchError;
  child.stderr.on('data', chunk => { log = (log + chunk).slice(-6000); });
  child.on('error', error => { launchError = error; });
  const exited = once(child, 'exit').catch(() => {});
  let ws;
  const stop = async () => {
    if (ws?.readyState === WebSocket.OPEN) { try { ws.send(JSON.stringify({ id: 999999, method: 'Browser.close' })); } catch {} }
    const kill = setTimeout(() => child.kill(), 5000);
    try { await exited; } finally { clearTimeout(kill); ws?.close(); }
  };
  try {
    const deadline = Date.now() + 30000;
    while (!existsSync(portFile)) {
      if (launchError || child.exitCode !== null || Date.now() > deadline) throw new Error(`Testbrowser startet nicht: ${launchError || log}`);
      await pause(50);
    }
    const port = Number(readFileSync(portFile, 'utf8').split(/\r?\n/)[0]);
    let target;
    while (!target && Date.now() < deadline) {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = targets.find(item => item.type === 'page');
      if (!target) await pause(50);
    }
    assert.ok(target?.webSocketDebuggerUrl, 'Testseite fehlt');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
    let serial = 0;
    const pending = new Map(), errors = [];
    ws.addEventListener('message', event => {
      const message = JSON.parse(event.data), task = pending.get(message.id);
      if (task) { pending.delete(message.id); clearTimeout(task.timeout); message.error ? task.reject(new Error(JSON.stringify(message.error))) : task.resolve(message.result); }
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    });
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++serial;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}. ${errors.join('; ')} ${log}`)); }, 20000);
      pending.set(id, { resolve, reject, timeout }); ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const waitFor = async expression => {
      const deadline = Date.now() + 25000;
      while (!await evaluate(expression)) { if (Date.now() > deadline) throw new Error(`Browserbedingung fehlt: ${expression}; ${errors.join('; ')}`); await pause(100); }
    };
    await command('Page.enable'); await command('Runtime.enable');
    return { stop, evaluate, waitFor, navigate: url => command('Page.navigate', { url }) };
  } catch (error) { await stop(); throw error; }
}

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
} finally {
  if (browser) await browser.stop();
  if (app) await app.close();
  rmSync(root, { recursive: true, force: true });
}
