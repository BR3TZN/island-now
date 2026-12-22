import { THEME_ACCENTS, themeFrameSize } from './themes.mjs';
import { dominantAccent } from './cover-colors.mjs';
import { bindSongRequests } from './song-requests.js';
import { bindYouTube } from './youtube.js';
import { bindWidgetEditor } from './widget-editor.js';
const $ = id => document.getElementById(id);
let app, activeId, settings, csrf, saveTimer, toastTimer, revision = 0, saveQueue = Promise.resolve();
let previewMode = 'demo', lastLive = null, demoIndex = 0, demoStarted = Date.now(), testingUntil = 0, previewReady = false;
let clientIdTimer;
let updateState, updateTimer, updateWasStarted = false;
let appearance = 'neutral', appearanceCover, appearanceRevision = 0;
let requestsPanel, youtubePanel, widgetEditor, editorPreviewReady = false;
const pageAccents = new Map(), neutralAccent = '#c5b6ff';
const nativeWindow = new URLSearchParams(location.search).get('desktop') === '1';
const spotifyLogins = new Map();
const workspaceRoutes = {
  '#editor': ['editor', 'Widget-Editor'],
  '#studio': ['widget', 'Widget'], '#connection': ['connection', 'Verbindungen'],
  '#connection-youtube': ['connection', 'Verbindungen'],
  '#song-requests': ['requests', 'Song Requests', 'setup'],
  '#song-requests-chat': ['requests', 'Song Requests', 'chat'],
  '#song-requests-verlauf': ['requests', 'Song Requests', 'history'],
  '#settings': ['settings', 'Einstellungen'], '#updates': ['settings', 'Einstellungen'],
};
const demos = [
  { id: 'demo-1', title: 'Night Drive', artist: 'Island Demo', duration: 228000 },
  { id: 'demo-2', title: 'A Little Longer Than Expected (Midnight Session)', artist: 'Island Demo, Studio Collective', duration: 262000 },
  { id: 'demo-3', title: 'Neon Skies', artist: 'Island Demo', duration: 194000 },
];
const active = () => app?.profiles.find(p => p.id === activeId);
function toast(message) { $('toast').textContent = message; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 3800); }
function message(text, error = false) { $('message').textContent = text; $('message').classList.toggle('error', error); $('message').hidden = !text; }
async function api(path, method = 'GET', data) {
  const res = await fetch(path, { method, cache: 'no-store', signal: AbortSignal.timeout(20000), headers: method === 'GET' ? {} : { 'Content-Type': 'application/json', 'X-Island-CSRF': csrf }, ...(data !== undefined ? { body: JSON.stringify(data) } : {}) });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || 'Die Anfrage konnte nicht verarbeitet werden.');
  return result;
}
function remember() { try { localStorage.setItem('island-profile', activeId); } catch {} }
function renderWorkspaceRoute(scroll = false) {
  const [view, title, tab = 'setup'] = workspaceRoutes[location.hash] || workspaceRoutes['#studio'];
  $('workspace-title').textContent = title;
  for (const panel of document.querySelectorAll('[data-workspace-view]')) panel.hidden = panel.dataset.workspaceView !== view;
  for (const link of document.querySelectorAll('[data-workspace]')) {
    const selected = link.dataset.workspace === view;
    link.classList.toggle('active', selected);
    if (selected) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  }
  for (const panel of document.querySelectorAll('[data-request-panel]')) panel.hidden = panel.dataset.requestPanel !== tab;
  for (const link of document.querySelectorAll('[data-request-tab]')) {
    const selected = link.dataset.requestTab === tab;
    link.setAttribute('aria-selected', selected);
    link.tabIndex = selected ? 0 : -1;
  }
  if (view !== 'connection') concealClientId();
  const connectionTab = location.hash === '#connection-youtube' ? 'youtube' : 'spotify';
  for (const panel of document.querySelectorAll('[data-connection-panel]')) panel.hidden = panel.dataset.connectionPanel !== connectionTab;
  for (const tab of document.querySelectorAll('[data-connection-tab]')) { const selected = tab.dataset.connectionTab === connectionTab; tab.setAttribute('aria-selected', selected); tab.tabIndex = selected ? 0 : -1; }
  if (view === 'widget') fitPreview();
  if (view === 'editor') widgetEditor?.refresh();
  if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
}
function navigate(hash) {
  if (location.hash !== hash) { history.pushState({}, '', hash); renderWorkspaceRoute(true); }
}
function bindWorkspaceRoutes() {
  for (const link of document.querySelectorAll('[data-workspace], [data-request-tab], [data-connection-tab], .brand')) {
    link.addEventListener('click', e => {
      if (e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); navigate(link.hash);
    });
  }
  for (const selector of ['[data-request-tab]', '[data-connection-tab]']) {
    const tabs = [...document.querySelectorAll(selector)];
    for (const [i, tab] of tabs.entries()) tab.addEventListener('keydown', e => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      const index = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : step ? (i + step + tabs.length) % tabs.length : -1;
      if (index < 0 && e.key !== ' ') return;
      e.preventDefault(); const next = tabs[index < 0 ? i : index];
      navigate(next.hash); next.focus();
    });
  }
  window.addEventListener('hashchange', () => renderWorkspaceRoute(true));
  renderWorkspaceRoute();
}
async function syncAppearance() {
  // Follow the selected source even when the widget preview shows a demo.
  const cover = appearance === 'cover' ? (lastLive?.track?.cover || (previewMode === 'demo' ? '/demo-cover.svg' : '')) : '';
  if (cover === appearanceCover) return;
  appearanceCover = cover;
  const rev = ++appearanceRevision;
  if (!cover) { document.documentElement.style.setProperty('--ui-accent', neutralAccent); return; }
  try {
    const url = new URL(cover, location.origin);
    if (url.origin !== location.origin) throw new Error('Unexpected cover origin');
    let color = pageAccents.get(url.href);
    if (!color) {
      const img = new Image(); img.src = url.href; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, 32, 32);
      color = dominantAccent(ctx.getImageData(0, 0, 32, 32), neutralAccent, { vivid: true });
      pageAccents.set(url.href, color);
      if (pageAccents.size > 32) pageAccents.delete(pageAccents.keys().next().value);
    }
    if (rev === appearanceRevision) document.documentElement.style.setProperty('--ui-accent', color);
  } catch { if (rev === appearanceRevision) document.documentElement.style.setProperty('--ui-accent', neutralAccent); }
}
function refreshProfileList() {
  $('profile-select').replaceChildren(...app.profiles.map(p => { const o = document.createElement('option'); o.value = p.id; o.textContent = p.label; return o; }));
  $('profile-select').value = activeId;
}
function renderConnection() {
  const p = active();
  concealClientId();
  renderSourceBadge();
  $('profile-label').value = p.label; $('client-id').value = p.clientId;
  $('disconnect').hidden = !p.connected;
  $('connect').lastChild.textContent = p.connected ? ' Spotify erneut verbinden' : ' Mit Spotify verbinden';
  $('overlay-url').value = p.overlayUrl; $('open-overlay').href = p.overlayUrl;
  $('redirect-uri').value = app.redirectUri;
}
function renderSourceBadge() {
  const p = active(); if (!p) return;
  const source = settings?.source || 'spotify';
  const connected = source === 'youtube' ? p.youtube?.connected : source === 'auto' ? p.connected || p.youtube?.connected : p.connected;
  const label = source === 'youtube' ? connected ? 'YouTube verbunden' : 'YouTube wartet' : source === 'auto' ? 'Automatische Quelle' : p.connected ? 'Spotify verbunden' : 'Spotify nicht verbunden';
  $('connection-badge').classList.toggle('connected', !!connected);
  $('connection-badge').replaceChildren(Object.assign(document.createElement('span'), { className: 'dot' }), document.createTextNode(label));
  $('nav-dot').classList.toggle('connected', !!connected);
}
function renderSettings() {
  $('progress-shape').value = settings.progressShape || 'straight';
  $('progress-shape').disabled = settings.theme === 'custom';
  $('progress-shape-hint').textContent = settings.theme === 'custom' ? 'Im Editor die Linienform für jedes Fortschrittselement einzeln wählen.' : 'Form der Fortschrittslinie.';
  $('playback-source').value = settings.source || 'spotify';
  $('source-hint').textContent = settings.source === 'auto' ? 'Spotify hat Vorrang, solange dort Musik läuft. Sonst übernimmt YouTube.' : settings.source === 'youtube' ? 'YouTube oder YouTube Music über die verknüpfte Browsererweiterung.' : 'Aktueller Titel des verbundenen Spotify-Kontos.';
  document.querySelectorAll('button[data-theme]').forEach(el => { const on = el.dataset.theme === settings.theme; el.classList.toggle('selected', on); el.setAttribute('aria-pressed', on); });
  document.querySelectorAll('[data-color]').forEach(el => { const on = el.dataset.color === settings.accent; el.classList.toggle('selected', on); el.setAttribute('aria-pressed', on); });
  document.querySelectorAll('[data-mode]').forEach(el => { const on = el.dataset.mode === settings.mode; el.classList.toggle('selected', on); el.setAttribute('aria-pressed', on); });
  for (const [id, key] of [['show-cover', 'showCover'], ['show-progress', 'showProgress'], ['show-time', 'showTime'], ['hide-paused', 'hidePaused']]) $(id).checked = settings[key];
  $('accent').value = settings.accent; $('accent-hex').textContent = settings.accent.toUpperCase();
  $('cover-accent').checked = settings.accentMode === 'cover';
  $('accent-source').textContent = settings.accentMode === 'cover' ? 'Wird aus dem Cover bestimmt' : 'Manuell gewählt';
  $('motion').value = settings.motion || 'fade'; $('track-transition').value = settings.trackTransition || 'fade';
  $('motion-duration').value = settings.motionDuration || 650; $('motion-duration-value').textContent = `${((settings.motionDuration || 650) / 1000).toLocaleString('de-AT')} s`;
  $('theme-hint').hidden = settings.theme !== 'linamp';
  $('width').value = settings.width; $('width-value').textContent = `${settings.width} px`;
  $('width').disabled = settings.theme === 'custom';
  if (settings.theme === 'custom') $('width-value').textContent = `${settings.customWidget?.width || 800} px · Editor`;
  $('display-seconds').value = Math.min(60, settings.displaySeconds); $('seconds-value').textContent = `${settings.displaySeconds} s`;
  $('duration-control').hidden = settings.mode === 'always';
  $('mode-hint').textContent = settings.mode === 'change' ? 'Erscheint bei einem neuen Titel und blendet sich danach wieder aus.' : 'Bleibt während der Wiedergabe sichtbar. Titelwechsel werden automatisch übernommen.';
  fitPreview(); pushPreview();
}
function selectProfile(id) {
  activeId = id; remember(); const p = active(); settings = { ...p.settings }; lastLive = null;
  testingUntil = 0; previewMode = p.connected || p.youtube?.paired ? 'live' : 'demo';
  refreshProfileList(); renderConnection(); renderSettings(); renderPreviewMode();
  requestsPanel.select(id);
  youtubePanel.select(id);
  widgetEditor.select(p.settings.customWidget);
  $('playback-status').textContent = p.connected ? 'Spotify-Verbindung wird geprüft …' : 'Noch kein Spotify-Konto verbunden.';
  $('playback-status').classList.remove('error'); pollPlayback();
}
function queueSave() {
  clearTimeout(saveTimer); revision++;
  $('save-status').textContent = 'Wird gespeichert …'; $('save-status').className = 'save-status pending';
  $('editor-save-status').textContent = 'Wird gespeichert …';
  saveTimer = setTimeout(saveSettings, 250);
}
function saveSettings() {
  clearTimeout(saveTimer); saveTimer = null;
  const id = activeId, value = { ...settings }, rev = revision;
  saveQueue = saveQueue.catch(() => {}).then(async () => {
    try {
      await api(`/api/profiles/${id}`, 'PATCH', { settings: value });
      const p = app.profiles.find(p => p.id === id); if (p) p.settings = value;
      if (id === activeId && rev === revision) { $('save-status').textContent = 'Gespeichert'; $('save-status').className = 'save-status'; $('editor-save-status').textContent = 'Gespeichert'; }
    } catch (e) {
      if (id === activeId) { $('save-status').textContent = 'Nicht gespeichert'; $('save-status').className = 'save-status failed'; message(e.message, true); }
      if (id === activeId) $('editor-save-status').textContent = 'Nicht gespeichert';
      throw e;
    }
  });
  saveQueue.catch(() => {}); return saveQueue;
}
async function flushSave() { if (saveTimer) saveSettings(); await saveQueue; }
function changeSetting(key, value) { settings[key] = value; testingUntil = 0; renderSettings(); queueSave(); }
function selectTheme(theme) {
  if (settings.accent === THEME_ACCENTS[settings.theme]) settings.accent = THEME_ACCENTS[theme];
  changeSetting('theme', theme);
  if (theme === 'custom') navigate('#editor');
}
function concealClientId() {
  clearTimeout(clientIdTimer); $('client-id').type = 'password';
  $('toggle-client-id').textContent = 'Anzeigen'; $('toggle-client-id').setAttribute('aria-pressed', 'false');
}
function fitPreview() {
  if (!settings || $('preview-stage').clientWidth <= 24) return;
  const { width: w, height, obsWidth, obsHeight } = themeFrameSize(settings);
  $('preview-stage').dataset.theme = settings.theme;
  $('preview').width = w; $('preview').height = height;
  const scale = Math.min(1, ($('preview-stage').clientWidth - 24) / w, ($('preview-stage').clientHeight - 55) / height);
  $('frame-wrap').style.width = `${w}px`; $('frame-wrap').style.height = `${height}px`;
  $('frame-wrap').style.transform = `translate(-50%,-50%) scale(${scale})`;
  $('obs-width').textContent = obsWidth; $('obs-height').textContent = obsHeight; $('obs-size-label').textContent = `${obsWidth} × ${obsHeight} px`;
}
function renderPreviewMode() {
  $('demo-mode').classList.toggle('selected', previewMode === 'demo'); $('demo-mode').setAttribute('aria-pressed', previewMode === 'demo');
  $('live-mode').classList.toggle('selected', previewMode === 'live'); $('live-mode').setAttribute('aria-pressed', previewMode === 'live');
  $('demo-badge').textContent = previewMode === 'demo' ? 'DEMO' : 'LIVE'; $('demo-next').hidden = previewMode !== 'demo';
  $('stage-caption').textContent = previewMode === 'demo' ? 'Beispieltitel · keine Verbindung nötig' : 'Aktueller Titel der gewählten Quelle';
  widgetEditor?.setPreviewMode(previewMode);
  pushPreview();
}
function pushPreview() {
  syncAppearance();
  if (!settings) return;
  let payload;
  if (previewMode === 'demo') { const t = demos[demoIndex]; payload = { status: 'playing', receivedAt: Date.now(), track: { ...t, album: 'Island Demo', cover: `${location.origin}/demo-cover.svg`, url: 'https://open.spotify.com', progress: (45000 + Date.now() - demoStarted) % t.duration, isPlaying: true } }; }
  else payload = lastLive || { status: 'disconnected', track: null };
  // Keep the design preview visible; the test button uses the actual visibility settings.
  payload = { ...payload, previewContext: `${activeId}:${previewMode}`, settings: { ...settings, ...(Date.now() < testingUntil ? {} : { mode: 'always' }) }, reveal: `preview-${testingUntil}` };
  $('stage-empty').hidden = previewMode === 'demo' || !!payload.track;
  if (previewMode === 'live' && !payload.track) $('stage-empty').textContent = payload.status === 'error' ? payload.message : settings.source === 'youtube' ? 'YouTube-Erweiterung verknüpfen und einen Titel im Browser starten.' : settings.source === 'auto' ? 'Einen Titel in Spotify oder YouTube starten.' : active().connected ? 'In Spotify einen Titel starten. Das Widget erscheint automatisch.' : 'Spotify verbinden und einen Titel abspielen.';
  if (previewReady) $('preview').contentWindow.postMessage({ type: 'island-preview', payload }, location.origin);
  if (editorPreviewReady && widgetEditor) $('editor-preview').contentWindow.postMessage({ type: 'island-preview', payload: { ...payload, settings: { ...settings, theme: 'custom', customWidget: widgetEditor.getLayout(), mode: 'always' } } }, location.origin);
}
let playbackPending = false;
async function pollPlayback() {
  const p = active(); if (!p || playbackPending) return;
  if (!p.connected && (!settings.source || settings.source === 'spotify')) { lastLive = null; pushPreview(); return; }
  const id = p.id; playbackPending = true;
  try {
    const data = await api(`/api/profiles/${id}/playback`); if (id !== activeId) return;
    lastLive = data; const el = $('playback-status'); el.classList.toggle('error', data.status === 'error');
    if (data.status === 'error') {
      el.textContent = data.message;
      if (data.code === 'reauth') { p.connected = false; renderConnection(); }
    } else if (data.status === 'disconnected') { if (data.source === 'spotify') { p.connected = false; renderConnection(); } el.textContent = data.source === 'youtube' ? 'YouTube-Erweiterung verknüpfen.' : 'Spotify erneut verbinden.'; }
    else if (data.track) el.textContent = `${data.status === 'paused' ? 'Pausiert' : 'Läuft gerade'}: ${data.track.title} · ${data.track.artist}`;
    else el.textContent = 'Momentan wird kein Titel über die gewählte Quelle abgespielt.';
    pushPreview();
  } catch { if (id === activeId) { $('playback-status').textContent = 'Die lokale Anwendung antwortet nicht. Das Startfenster prüfen und bei Bedarf neu starten.'; $('playback-status').classList.add('error'); lastLive = { status: 'error', track: null, message: 'Lokale Verbindung unterbrochen.' }; pushPreview(); } }
  finally { playbackPending = false; }
}
async function copy(id, buttonId) {
  const value = $(id).value;
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(value);
    else { $(id).select(); if (!document.execCommand('copy')) throw new Error(); }
    toast(id === 'overlay-url' ? 'OBS-URL kopiert.' : 'Redirect-URI kopiert.');
  } catch { $(id).focus(); $(id).select(); toast('Mit Strg+C kopieren.'); }
}
function renderUpdates(data) {
  updateState = data; $('update-current-version').textContent = data.currentVersion || app.version;
  $('update-status').textContent = data.message || '';
  $('update-status').dataset.state = data.status;
  const busy = ['checking', 'downloading', 'verifying', 'staged'].includes(data.status);
  $('check-updates').disabled = busy;
  $('check-updates').classList.toggle('primary', data.status !== 'available');
  $('check-updates').classList.toggle('secondary', data.status === 'available');
  $('install-update').hidden = data.status !== 'available'; $('install-update').disabled = !data.canInstall;
  $('update-install-hint').hidden = data.status !== 'available' || data.canInstall;
  $('update-release-link').hidden = !data.releaseUrl; if (data.releaseUrl) $('update-release-link').href = data.releaseUrl;
  $('update-notes').textContent = data.notes || ''; $('update-notes-details').hidden = !data.notes;
  $('update-progress').hidden = !['downloading', 'verifying', 'staged'].includes(data.status);
  if (Number.isFinite(data.progress)) $('update-progress').value = data.progress; else $('update-progress').removeAttribute('value');
  if (data.status === 'error' && updateWasStarted) { $('update-dialog').close(); updateWasStarted = false; message(data.message, true); }
}
async function checkUpdates() {
  try { renderUpdates({ ...(updateState || {}), status: 'checking', message: 'GitHub-Releases werden geprüft …' }); renderUpdates(await api('/api/updates/check', 'POST', {})); }
  catch (error) { renderUpdates({ ...(updateState || {}), status: 'error', message: error.message }); }
}
async function pollUpdate() {
  clearTimeout(updateTimer);
  if (!updateWasStarted) return;
  try {
    const fresh = await api('/api/state');
    if (fresh.version !== app.version) { location.reload(); return; }
    csrf = fresh.csrf;
    const data = await api('/api/updates'); renderUpdates(data);
    if (data.status === 'idle') { updateWasStarted = false; $('update-dialog').close(); message('Die Anwendung wurde neu gestartet. Der Update-Status steht im Tray-Protokoll.'); return; }
  } catch { $('update-dialog-status').textContent = 'Die Anwendung wird neu gestartet …'; }
  updateTimer = setTimeout(pollUpdate, 1500);
}
async function startSpotifyConnection(id, purpose) {
  const p = app.profiles.find(p => p.id === id);
  const result = await api(`/api/profiles/${id}/connect`, 'POST', { purpose, externalBrowser: nativeWindow });
  if (!result.external) { location.assign(result.url); return; }
  spotifyLogins.set(id, { connectedAt: p.connectedAt, expires: Date.now() + 600000 });
  message('Spotify-Anmeldung im Browser geöffnet. Kehre nach der Freigabe in dieses Fenster zurück.');
}
let loginCheckPending = false;
async function checkSpotifyLogins() {
  if (!spotifyLogins.size || loginCheckPending) return;
  loginCheckPending = true;
  try {
    const { profiles } = await api('/api/state');
    for (const [id, attempt] of spotifyLogins) {
      const fresh = profiles.find(p => p.id === id), p = app.profiles.find(p => p.id === id);
      if (fresh?.connected && fresh.connectedAt !== attempt.connectedAt) {
        p.connected = true; p.connectedAt = fresh.connectedAt;
        spotifyLogins.delete(id);
        if (id === activeId) {
          lastLive = null; renderConnection(); message('Spotify ist verbunden.'); pollPlayback();
        }
      } else if (Date.now() >= attempt.expires) {
        spotifyLogins.delete(id);
        if (id === activeId) message('Die Spotify-Anmeldung wurde nicht abgeschlossen. Du kannst sie erneut starten.', true);
      }
    }
  } catch { /* Retry while a login is pending. */ }
  finally { loginCheckPending = false; }
}
function renderDesktop() {
  $('desktop-settings').hidden = !app.desktop?.available;
  $('desktop-unavailable').hidden = !!app.desktop?.available;
  $('desktop-close-action').value = app.desktop?.closeAction || 'exit';
}
function bind() {
  requestsPanel = bindSongRequests({ api, connectSpotify: async id => {
    await flushSave();
    await startSpotifyConnection(id, 'song-requests');
  } });
  youtubePanel = bindYouTube({ api, onState: (id, state) => { const p = app.profiles.find(p => p.id === id); if (p) p.youtube = state; if (id === activeId) renderSourceBadge(); } });
  widgetEditor = bindWidgetEditor({ onChange: layout => { settings.customWidget = layout; settings.theme = 'custom'; renderSettings(); queueSave(); }, onNotice: toast,
    onSave: async () => { settings.customWidget = structuredClone(widgetEditor.getLayout()); settings.theme = 'custom'; renderSettings(); queueSave(); try { await flushSave(); toast('Widget gespeichert. Die bestehende OBS-URL zeigt dein eigenes Widget.'); } catch (error) { message(error.message, true); } },
    onPreviewMode: mode => { previewMode = mode; renderPreviewMode(); if (mode === 'live') pollPlayback(); },
    onNextDemo: () => { demoIndex = (demoIndex + 1) % demos.length; demoStarted = Date.now(); pushPreview(); } });
  $('playback-source').onchange = async event => {
    changeSetting('source', event.target.value); lastLive = null; previewMode = 'live'; renderSourceBadge(); renderPreviewMode();
    try { await flushSave(); pollPlayback(); } catch {}
  };
  bindWorkspaceRoutes();
  renderDesktop();
  $('desktop-close-action').onchange = async e => {
    const select = e.target; select.disabled = true;
    try {
      app.desktop = await api('/api/desktop', 'PATCH', { closeAction: select.value });
      toast(app.desktop.closeAction === 'tray' ? '„X“ blendet das Fenster ins Tray aus.' : '„X“ beendet Island Now.');
    } catch (error) { message(error.message, true); }
    finally { renderDesktop(); select.disabled = false; }
  };
  try { appearance = localStorage.getItem('island-appearance') === 'cover' ? 'cover' : 'neutral'; } catch {}
  $('appearance').value = appearance;
  document.documentElement.dataset.appearance = appearance;
  $('appearance').onchange = e => {
    appearance = e.target.value === 'cover' ? 'cover' : 'neutral';
    document.documentElement.dataset.appearance = appearance;
    try { localStorage.setItem('island-appearance', appearance); } catch {}
    syncAppearance();
  };
  $('check-updates').onclick = checkUpdates;
  $('install-update').onclick = () => { $('update-target-version').textContent = updateState.latestVersion; $('confirm-update').disabled = false; $('cancel-update').disabled = false; $('update-dialog-status').textContent = 'Das Widget wird kurz neu gestartet. Anmeldung, Einstellungen und OBS-Link bleiben erhalten.'; $('update-dialog').showModal(); };
  $('cancel-update').onclick = () => $('update-dialog').close();
  $('confirm-update').onclick = async () => {
    $('confirm-update').disabled = true; $('cancel-update').disabled = true;
    try { await flushSave(); const data = await api('/api/updates/install', 'POST', { version: updateState.latestVersion }); updateWasStarted = true; renderUpdates(data); pollUpdate(); }
    catch (error) { $('update-dialog-status').textContent = error.message; $('cancel-update').disabled = false; $('confirm-update').disabled = false; }
  };
  $('update-dialog').addEventListener('cancel', e => { if (updateWasStarted) e.preventDefault(); });
  try { $('auto-check-updates').checked = localStorage.getItem('island-auto-updates') !== 'false'; } catch {}
  $('auto-check-updates').onchange = e => { try { localStorage.setItem('island-auto-updates', String(e.target.checked)); } catch {} };
  $('toggle-client-id').onclick = () => {
    if ($('client-id').type === 'text') return concealClientId();
    $('client-id').type = 'text'; $('toggle-client-id').textContent = 'Verbergen';
    $('toggle-client-id').setAttribute('aria-pressed', 'true'); clientIdTimer = setTimeout(concealClientId, 15000);
  };
  window.addEventListener('blur', concealClientId);
  document.addEventListener('visibilitychange', () => { if (document.hidden) concealClientId(); });
  $('copy-url').onclick = () => copy('overlay-url'); $('copy-redirect').onclick = () => copy('redirect-uri');
  document.querySelectorAll('button[data-theme]').forEach(el => el.onclick = () => selectTheme(el.dataset.theme));
  document.querySelectorAll('[data-color]').forEach(el => el.onclick = () => changeSetting('accent', el.dataset.color));
  document.querySelectorAll('[data-mode]').forEach(el => el.onclick = () => changeSetting('mode', el.dataset.mode));
  for (const [id, key] of [['show-cover', 'showCover'], ['show-progress', 'showProgress'], ['show-time', 'showTime'], ['hide-paused', 'hidePaused']]) $(id).onchange = e => changeSetting(key, e.target.checked);
  $('accent').oninput = e => changeSetting('accent', e.target.value); $('width').oninput = e => changeSetting('width', Number(e.target.value)); $('display-seconds').oninput = e => changeSetting('displaySeconds', Number(e.target.value));
  $('cover-accent').onchange = e => changeSetting('accentMode', e.target.checked ? 'cover' : 'manual');
  $('motion').onchange = e => changeSetting('motion', e.target.value);
  $('track-transition').onchange = e => changeSetting('trackTransition', e.target.value);
  $('progress-shape').onchange = e => changeSetting('progressShape', e.target.value);
  $('motion-duration').oninput = e => changeSetting('motionDuration', Number(e.target.value));
  document.querySelectorAll('[data-bg]').forEach(el => el.onclick = () => { $('preview-stage').dataset.background = el.dataset.bg; document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('selected', b === el)); });
  $('demo-mode').onclick = () => { previewMode = 'demo'; testingUntil = 0; renderPreviewMode(); };
  $('live-mode').onclick = () => { previewMode = 'live'; testingUntil = 0; renderPreviewMode(); pollPlayback(); };
  $('demo-next').onclick = () => { demoIndex = (demoIndex + 1) % demos.length; demoStarted = Date.now(); pushPreview(); };
  $('preview-reveal').onclick = async () => {
    testingUntil = Date.now() + settings.displaySeconds * 1000 + 2500; pushPreview();
    if (previewMode === 'live') {
      try { await flushSave(); await api(`/api/profiles/${activeId}/reveal`, 'POST', {}); toast('Auch in OBS erneut eingeblendet.'); } catch (e) { message(e.message, true); }
    } else toast(settings.mode === 'change' ? `Demo blendet sich nach ${settings.displaySeconds} Sekunden aus.` : 'Dauerhafte Einblendung aktiv.');
  };
  $('profile-select').onchange = async e => { const id = e.target.value; try { await flushSave(); selectProfile(id); } catch { $('profile-select').value = activeId; } };
  $('add-profile').onclick = () => { $('new-profile-label').value = ''; $('profile-dialog').showModal(); };
  $('cancel-profile').onclick = () => $('profile-dialog').close();
  $('add-profile-form').onsubmit = async e => {
    e.preventDefault(); try { await flushSave(); const p = await api('/api/profiles', 'POST', { label: $('new-profile-label').value }); app.profiles.push(p); selectProfile(p.id); $('profile-dialog').close(); navigate('#connection'); $('client-id').focus(); } catch (err) { message(err.message, true); $('profile-dialog').close(); }
  };
  $('connection-form').onsubmit = async e => {
    e.preventDefault(); concealClientId(); $('connect').disabled = true;
    const profile = active(), credentials = { label: $('profile-label').value, clientId: $('client-id').value.trim() };
    try {
      await flushSave(); const p = await api(`/api/profiles/${profile.id}`, 'PATCH', credentials);
      Object.assign(profile, p); refreshProfileList(); if (p.id === activeId) renderConnection();
      await startSpotifyConnection(profile.id);
    } catch (err) { message(err.message, true); $('message').scrollIntoView({ block: 'nearest' }); }
    finally { $('connect').disabled = false; }
  };
  $('disconnect').onclick = async () => {
    $('disconnect').disabled = true;
    try { await flushSave(); const p = active(); Object.assign(p, await api(`/api/profiles/${p.id}/disconnect`, 'POST', {})); spotifyLogins.delete(p.id); if (p.id !== activeId) return; lastLive = null; renderConnection(); pushPreview(); $('playback-status').textContent = 'Verbindung getrennt. Lokal gespeicherte Spotify-Tokens wurden entfernt.'; toast('Spotify getrennt.'); }
    catch (e) { message(e.message, true); } finally { $('disconnect').disabled = false; }
  };
  $('rotate-url').onclick = async () => {
    try { Object.assign(active(), await api(`/api/profiles/${activeId}/rotate`, 'POST', {})); renderConnection(); toast('Neuen Link jetzt in OBS eintragen.'); } catch (e) { message(e.message, true); }
  };
  new ResizeObserver(fitPreview).observe($('preview-stage'));
}
window.addEventListener('message', e => {
  if (e.origin !== location.origin) return;
  if (e.source === $('editor-preview').contentWindow) { if (e.data?.type === 'island-ready') { editorPreviewReady = true; pushPreview(); } return; }
  if (e.source !== $('preview').contentWindow) return;
  if (e.data?.type === 'island-ready') { previewReady = true; pushPreview(); }
  if (e.data?.type === 'island-accent' && settings?.accentMode === 'cover' && /^#[0-9a-f]{6}$/i.test(e.data.color || '')) {
    $('accent-source').textContent = `${e.data.source === 'cover' ? 'Cover' : 'Fallback'}: ${e.data.color.toUpperCase()}`;
  }
});
$('preview').addEventListener('load', () => { previewReady = true; pushPreview(); });
$('editor-preview').addEventListener('load', () => { editorPreviewReady = true; pushPreview(); });
try {
  app = await api('/api/state'); csrf = app.csrf;
  let remembered; try { remembered = localStorage.getItem('island-profile'); } catch {}
  const query = new URLSearchParams(location.search);
  const selected = app.profiles.find(p => p.id === query.get('connected')) || app.profiles.find(p => p.id === remembered) || app.profiles[0];
  bind(); selectProfile(selected.id); $('version').textContent = app.version;
  renderUpdates(await api('/api/updates'));
  if ($('auto-check-updates').checked) setTimeout(checkUpdates, 2200);
  if (query.has('connected')) {
    if (!location.hash) navigate('#connection');
    message(location.hash === '#song-requests' ? 'Spotify-Warteschlange freigegeben.' : 'Spotify ist verbunden. Einen Titel abspielen und die Widget-URL in OBS einfügen.');
  }
  const errors = { oauth_state: 'Die Anmeldung ist abgelaufen oder gehört zu einer anderen Browser-Sitzung. Erneut auf „Mit Spotify verbinden“ drücken und denselben Browser verwenden.', oauth_denied: 'Die Spotify-Freigabe wurde abgebrochen. Du kannst die Anmeldung erneut starten.', oauth_failed: 'Spotify konnte nicht verbunden werden. Client-ID, Redirect-URI und Nutzerfreigabe im Spotify Developer Dashboard prüfen.', oauth_scope: 'Spotify hat die benötigten Berechtigungen nicht freigegeben. Anmeldung erneut starten und die Freigabe bestätigen.' };
  if (query.has('error')) message(errors[query.get('error')] || 'Die Anmeldung konnte nicht abgeschlossen werden.', true);
  if (query.size) history.replaceState({}, '', `/${nativeWindow ? '?desktop=1' : ''}${location.hash}`);
  setInterval(() => { pushPreview(); pollPlayback(); checkSpotifyLogins(); }, 2500);
} catch { message('Island Now ist nicht erreichbar. START-WINDOWS.cmd starten und diese Seite neu laden.', true); }
