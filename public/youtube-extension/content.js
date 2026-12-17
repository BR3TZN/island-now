(() => {
  const instance = crypto.randomUUID();
  let sequence = 0, pending = false, timer, suspended = false;
  async function send() {
    clearTimeout(timer);
    if (pending || suspended) return;
    pending = true;
    try { await chrome.runtime.sendMessage({ type: 'playback', instance, sequence: ++sequence, ...IslandYouTubeCapture.read(document, location.href) }); }
    catch { /* The next heartbeat also reconnects after an app or extension restart. */ }
    finally { pending = false; if (!suspended) timer = setTimeout(send, 2000); }
  }
  const soon = () => { if (!pending && !suspended) { clearTimeout(timer); timer = setTimeout(send, 150); } };
  for (const name of ['play', 'pause', 'seeked', 'ended', 'loadedmetadata', 'durationchange']) document.addEventListener(name, soon, true);
  document.addEventListener('yt-navigate-finish', soon);
  window.addEventListener('pageshow', () => { suspended = false; soon(); });
  window.addEventListener('online', soon);
  window.addEventListener('pagehide', () => { suspended = true; clearTimeout(timer); });
  send();
})();
