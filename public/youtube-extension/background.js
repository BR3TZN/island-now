let bridge;
const tabs = new Map();
const ready = chrome.storage.local.get('bridge').then(saved => { bridge = saved.bridge; });
const site = value => { try { const url = new URL(value); return url.protocol === 'https:' && ['www.youtube.com', 'music.youtube.com'].includes(url.hostname); } catch { return false; } };
async function request(path, data, selected = bridge) {
  if (!selected) throw new Error('Zuerst mit Island Now verbinden.');
  const response = await fetch(`http://127.0.0.1:${selected.port}${path}`, { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(6000),
    headers: { 'Content-Type': 'application/json', ...(selected.token ? { Authorization: `Bearer ${selected.token}` } : {}) }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && selected === bridge) { bridge = undefined; await chrome.storage.local.remove('bridge'); }
    throw new Error(result.error || 'Island Now ist nicht erreichbar.');
  }
  return result;
}
const summary = () => ({ paired: !!bridge?.token, profile: bridge?.profile || '', port: bridge?.port || 17653 });
async function handle(message, sender) {
  await ready;
  if (sender.id !== chrome.runtime.id) throw new Error('Unbekannter Absender.');
  if (message.type === 'playback' && Number.isInteger(sender.tab?.id) && site(sender.url) && /^[a-zA-Z0-9_-]{1,60}$/.test(message.instance || '')) {
    if (!bridge) return { paired: false };
    const sourceId = `${sender.tab.id}_${message.instance}`;
    const data = { sourceId, sequence: message.sequence, source: message.source, videoId: message.videoId,
      title: message.title, artist: message.artist, cover: message.cover, duration: message.duration, progress: message.progress,
      isPlaying: message.isPlaying, ended: message.ended, ad: message.ad };
    tabs.set(sender.tab.id, data);
    await request('/api/youtube/playback', data);
    return { paired: true };
  }
  if (sender.url !== chrome.runtime.getURL('options.html')) throw new Error('Diese Aktion ist nur in den Erweiterungs-Einstellungen verfügbar.');
  if (message.type === 'status') return summary();
  if (message.type === 'pair') {
    const port = Number(message.port);
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Gültigen lokalen Port eingeben.');
    const result = await request('/api/youtube/pair', { code: message.code }, { port });
    bridge = { port, token: result.token, profile: result.profile }; tabs.clear();
    await chrome.storage.local.set({ bridge }); return summary();
  }
  if (message.type === 'disconnect') {
    try { if (bridge) await request('/api/youtube/disconnect', {}); } catch {}
    bridge = undefined; tabs.clear(); await chrome.storage.local.remove('bridge'); return summary();
  }
  throw new Error('Unbekannte Aktion.');
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handle(message || {}, sender).then(result => sendResponse({ ok: true, ...result }), error => sendResponse({ ok: false, error: error.message }));
  return true;
});
chrome.tabs.onRemoved.addListener(async id => {
  await ready; const last = tabs.get(id); tabs.delete(id);
  if (last && bridge) { try { await request('/api/youtube/playback', { ...last, sequence: last.sequence + 1, ended: true }); } catch {} }
});
chrome.runtime.onInstalled.addListener(details => { if (details.reason === 'install') chrome.runtime.openOptionsPage(); });
