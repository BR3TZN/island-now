import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server.mjs';
import { createStore } from '../lib/store.mjs';
import { THEME_IDS, THEME_ACCENTS, PROGRESS_SHAPES } from '../public/themes.mjs';
import { widgetPreset, importWidget } from '../public/custom-widget.mjs';
import { openTestBrowser } from './browser-harness.mjs';

const root = mkdtempSync(join(tmpdir(), 'island-design-check-')), pictures = process.env.ISLAND_TEST_SCREENSHOTS;
if (pictures) mkdirSync(pictures, { recursive: true });
let app, browser;
const fetchFn = async () => new Response(JSON.stringify({ is_playing: true, progress_ms: 114000, item: { id: 'real-song', type: 'track', name: 'Midnight City', artists: [{ name: 'M83' }], duration_ms: 243000, album: { images: [] }, external_urls: { spotify: 'https://open.spotify.com/track/test' } } }), { headers: { 'Content-Type': 'application/json' } });
const reports = [];
async function screenshot(name, clip) {
  if (!pictures) return;
  const result = await browser.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, ...(clip ? { clip: { ...clip, scale: 1 } } : {}) });
  writeFileSync(join(pictures, name + '.png'), Buffer.from(result.data, 'base64'));
}
async function value(selector, value, event = 'input') {
  await browser.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) throw new Error('Control missing: ' + ${JSON.stringify(selector)}); ${typeof value === 'boolean' ? `e.checked = ${value};` : `e.value = ${JSON.stringify(value)};`} e.dispatchEvent(new Event(${JSON.stringify(event)}, { bubbles: true })); })()`);
}
async function click(selector) { await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`); }
async function drag(selector, dx, dy) {
  const point = await browser.evaluate(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await browser.command('Input.dispatchMouseEvent', { type: 'mousePressed', x: point.x, y: point.y, button: 'left', buttons: 1, clickCount: 1 });
  await browser.command('Input.dispatchMouseEvent', { type: 'mouseMoved', x: point.x + dx, y: point.y + dy, button: 'left', buttons: 1 });
  await browser.command('Input.dispatchMouseEvent', { type: 'mouseReleased', x: point.x + dx, y: point.y + dy, button: 'left', buttons: 0, clickCount: 1 });
}
try {
  const store = createStore(join(root, 'data'));
  app = createApp({ store, port: 0, fetchFn, updateOptions: { fetchFn: async () => new Response('{}', { status: 404 }) } });
  const origin = await app.start(), profile = store.state.profiles[0];
  Object.assign(profile, { clientId: 'a'.repeat(32), accessToken: 'NOT-A-REAL-TOKEN', refreshToken: 'NOT-A-REAL-TOKEN', expiresAt: Date.now() + 3600000, connectedAt: Date.now() }); store.save();
  browser = await openTestBrowser({ root, width: 900, height: 900 });
  await browser.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.addEventListener('message', event => { if (event.origin === location.origin && event.data?.type === 'island-ready') document.documentElement.dataset.testReady = 'true'; });" });
  await browser.command('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
  await browser.navigate(origin + '/overlay.html?preview=1');
  await browser.waitFor("document.documentElement?.dataset.testReady === 'true'");
  const track = { id: 'visual-song', title: 'Nightcall', artist: 'Kavinsky', album: 'Nightcall', cover: origin + '/demo-cover.svg', url: 'https://open.spotify.com/track/test', duration: 243000, progress: 114000, isPlaying: false };
  for (const theme of THEME_IDS) {
    for (const width of [320, 600, 720]) {
      const settings = { theme, width, accent: THEME_ACCENTS[theme], accentMode: 'manual', mode: 'always', hidePaused: false, showCover: true, showProgress: true, showTime: true, motion: 'none', trackTransition: 'none', progressShape: 'wave', ...(theme === 'custom' ? { customWidget: widgetPreset('bar') } : {}) };
      await browser.evaluate(`window.postMessage({ type: 'island-preview', payload: ${JSON.stringify({ status: 'paused', receivedAt: Date.now(), track, settings })} }, location.origin)`);
      await browser.waitFor(`document.getElementById('widget')?.dataset.theme === ${JSON.stringify(theme)} && !document.getElementById('widget').classList.contains('hidden')`);
      await browser.evaluate('document.fonts.ready');
      const rect = await browser.evaluate(`(() => { const w = document.getElementById('widget'), r = w.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, transparent: getComputedStyle(document.body).backgroundColor, title: document.getElementById('song-title').textContent }; })()`);
      assert.equal(rect.width, theme === 'custom' ? 800 : width, `${theme}: width`); assert.ok(rect.height > 50 && rect.height < 750, `${theme}: height ${rect.height}`); assert.equal(rect.transparent, 'rgba(0, 0, 0, 0)');
      const overflow = await browser.evaluate(`(() => { const root = document.getElementById('widget').getBoundingClientRect(); return [...document.querySelectorAll('#widget .title-window,#widget .artist-window,#widget .progress-row')].filter(e => getComputedStyle(e).display !== 'none' && e.getClientRects().length).map(e => { const r = e.getBoundingClientRect(); return { cls: e.className, left: r.left, right: r.right, bottom: r.bottom, rootRight: root.right, rootBottom: root.bottom }; }).filter(r => r.left < root.left - 1 || r.right > root.right + 1 || r.bottom > root.bottom + 1); })()`);
      assert.deepEqual(overflow, [], `${theme} ${width}: content exceeds widget bounds`);
      reports.push({ theme, width, height: rect.height });
      if (width === 600 && ['bar', 'dynamic', 'note', 'cards', 'window', 'custom'].includes(theme)) {
        await browser.waitFor("document.getElementById('cover').complete");
        await browser.evaluate("Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {})))");
        await screenshot(theme, { x: Math.max(0, rect.x - 8), y: Math.max(0, rect.y - 8), width: rect.width + 16, height: rect.height + 16 });
      }
    }
  }
  for (const shape of PROGRESS_SHAPES) {
    const settings = { theme: 'island', width: 600, accent: '#c4bfd8', progressShape: shape, mode: 'always', hidePaused: false, motion: 'none', trackTransition: 'none' };
    await browser.evaluate(`window.postMessage({ type: 'island-preview', payload: ${JSON.stringify({ status: 'paused', receivedAt: Date.now(), track, settings })} }, location.origin)`);
    await browser.waitFor(`document.getElementById('widget').dataset.progressShape === ${JSON.stringify(shape)}`);
    const ratio = await browser.evaluate("parseFloat(document.getElementById('progress-fill').style.width)"); assert.ok(Math.abs(ratio - 114000 / 243000 * 100) < .1);
    if (shape !== 'straight') assert.equal(await browser.evaluate("getComputedStyle(document.querySelector('.progress-track')).backgroundColor"), 'rgba(0, 0, 0, 0)');
  }
  for (const theme of THEME_IDS) {
    const settings = { theme, width: 600, mode: 'always', hidePaused: false, showCover: false, showProgress: false, showTime: false, motion: 'none', trackTransition: 'none' };
    await browser.evaluate(`window.postMessage({ type: 'island-preview', payload: ${JSON.stringify({ status: 'paused', receivedAt: Date.now(), track, settings })} }, location.origin)`);
    await browser.waitFor(`document.getElementById('widget')?.dataset.theme === ${JSON.stringify(theme)}`);
    assert.equal(await browser.evaluate("!!document.querySelector('.progress-row').getClientRects().length"), false, `${theme}: hidden progress`);
    if (theme === 'custom') { assert.equal(await browser.evaluate("document.querySelector('.custom-cover').hidden"), true); assert.equal(await browser.evaluate("document.querySelector('.custom-progress').hidden"), true); }
  }

  await browser.command('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  await browser.navigate(origin + '/#editor');
  await browser.waitFor("document.querySelectorAll('#editor-layers .editor-layer').length === 7");
  await click('#editor-demo');
  await browser.waitFor("document.getElementById('editor-preview')?.contentDocument?.querySelector('.custom-text')?.textContent === 'Night Drive'");
  await click('[data-editor-add=progress]'); await value('#editor-inspector [data-property=shape]', 'wave', 'change');
  await browser.waitFor("fetch('/api/state').then(r=>r.json()).then(s=>s.profiles[0].settings.customWidget?.elements.at(-1).shape === 'wave')");
  await click('[aria-label="Ebene auswählen: Songtitel"]');
  await value('#editor-inspector [data-property=text]', '{title} — {artist}');
  await value('#editor-inspector [data-property=font]', 'hand', 'change'); await value('#editor-inspector [data-property=weight]', '750', 'change');
  await value('#editor-inspector [data-property=x]', '180');
  await browser.waitFor("document.getElementById('editor-preview')?.contentDocument?.querySelector('[data-element-id=preset_2]').textContent === 'Night Drive — Island Demo'");
  const scale = await browser.evaluate("document.getElementById('editor-surface').getBoundingClientRect().width / 800");
  await drag('.editor-hitbox.selected', 20 * scale, 10 * scale);
  assert.equal(await browser.evaluate("Number(document.querySelector('#editor-inspector [data-property=x]').value)"), 200);
  await drag('.editor-resize', 30 * scale, 10 * scale);
  assert.equal(await browser.evaluate("Number(document.querySelector('#editor-inspector [data-property=width]').value)"), 590);
  await click('#editor-undo'); assert.equal(await browser.evaluate("Number(document.querySelector('#editor-inspector [data-property=width]').value)"), 560);
  await click('#editor-redo'); assert.equal(await browser.evaluate("Number(document.querySelector('#editor-inspector [data-property=width]').value)"), 590);
  await value('#editor-inspector [data-property=locked]', true, 'change');
  await drag('.editor-hitbox.selected', 20 * scale, 10 * scale);
  assert.equal(await browser.evaluate("Number(document.querySelector('#editor-inspector [data-property=x]').value)"), 200);
  await value('#editor-inspector [data-property=locked]', false, 'change');
  await browser.evaluate("document.getElementById('editor-overlay').focus(); document.getElementById('editor-overlay').dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true }))");
  assert.equal(await browser.evaluate("document.querySelectorAll('#editor-layers .editor-layer').length"), 9);
  await browser.evaluate("document.getElementById('editor-overlay').dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))");
  assert.equal(await browser.evaluate("document.querySelectorAll('#editor-layers .editor-layer').length"), 8);
  await click('#editor-save');
  await browser.waitFor("document.getElementById('editor-save-status').textContent === 'Gespeichert'");
  const saved = app.store.state.profiles[0].settings.customWidget;
  assert.equal(saved.elements.find(e => e.id === 'preset_2').x, 200); assert.equal(saved.elements.find(e => e.id === 'preset_2').font, 'hand'); assert.equal(saved.elements.find(e => e.id === 'preset_2').weight, 750);
  const downloads = join(root, 'downloads'); mkdirSync(downloads);
  await browser.command('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads }); await click('#editor-export');
  const deadline = Date.now() + 10000; let exported;
  while (!exported && Date.now() < deadline) { exported = readdirSync(downloads).find(name => name.endsWith('.island-widget.json')); if (!exported) await new Promise(resolve => setTimeout(resolve, 50)); }
  assert.ok(exported, 'Export download missing'); assert.deepEqual(importWidget(readFileSync(join(downloads, exported), 'utf8')), saved);
  await browser.waitFor("document.getElementById('toast').hidden");
  await screenshot('editor-desktop');
  await browser.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
  assert.equal(await browser.evaluate('document.body.scrollWidth <= innerWidth + 1'), true, 'Editor overflows mobile viewport');
  await screenshot('editor-mobile');

  // Persisted settings feed the real OBS page, not just the editor iframe.
  const url = `${origin}/overlay/${profile.overlayKey}`;
  await browser.command('Emulation.setDeviceMetricsOverride', { width: 900, height: 900, deviceScaleFactor: 1, mobile: false });
  await browser.navigate(url);
  await browser.waitFor("document.getElementById('widget')?.dataset.theme === 'custom'");
  await browser.waitFor("document.querySelector('[data-element-id=preset_2]')?.textContent === 'Midnight City — M83'");
  assert.equal(await browser.evaluate('getComputedStyle(document.body).padding'), '0px');
  assert.equal(await browser.evaluate("document.getElementById('widget').getBoundingClientRect().width"), saved.width);
  await app.close(); app = createApp({ store: createStore(join(root, 'data')), port: Number(new URL(origin).port), fetchFn }); await app.start();
  await browser.navigate(origin + '/#editor');
  await browser.waitFor("document.querySelectorAll('#editor-layers .editor-layer').length === 8");
  await click('[aria-label="Ebene auswählen: Songtitel"]');
  assert.equal(await browser.evaluate("document.querySelector('#editor-inspector [data-property=text]').value"), '{title} — {artist}');
  assert.equal(JSON.stringify(saved).includes('NOT-A-REAL-TOKEN'), false);
  if (pictures) writeFileSync(join(pictures, 'layout-report.json'), JSON.stringify(reports, null, 2));
  console.log('Widget-Editor: alle Designs bei drei Breiten, Linienformen, echte Drag-/Resize-Ereignisse, Ebenensperre, Textfelder, Undo/Redo, Export, mobile Ansicht, Speichern und OBS nach App-Neustart geprueft.');
} catch (error) {
  if (browser && pictures) { try { await screenshot('failure'); } catch {} }
  throw error;
} finally {
  if (browser) await browser.stop(); if (app) await app.close(); rmSync(root, { recursive: true, force: true });
}
