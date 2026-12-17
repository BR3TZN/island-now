const $ = id => document.getElementById(id);
export function bindYouTube({ api, onState }) {
  let id, revision = 0, pending = false, expiresAt = 0;
  function notice(text, error = false) { $('youtube-notice').textContent = text; $('youtube-notice').classList.toggle('error', error); }
  function render(state) {
    $('youtube-state').textContent = state.connected ? 'Verbunden' : state.paired ? 'Wartet auf YouTube' : 'Nicht verbunden';
    $('youtube-state').classList.toggle('connected', state.connected);
    $('youtube-disconnect').hidden = !state.paired;
    $('youtube-pair').hidden = state.paired;
    $('youtube-detail').textContent = state.title ? `${state.status === 'playing' ? 'Läuft gerade' : 'Pausiert'}: ${state.title}`
      : state.paired ? 'Erweiterung ist verknüpft. YouTube oder YouTube Music in diesem Browser öffnen und abspielen.' : 'Erweiterung installieren und mit diesem Profil verknüpfen.';
    if (state.paired || expiresAt && Date.now() >= expiresAt) { expiresAt = 0; $('youtube-pairing').hidden = true; $('youtube-code').value = ''; }
    onState(id, state);
  }
  async function poll() {
    if (!id || pending) return;
    const selected = id, rev = revision; pending = true;
    try { const state = await api(`/api/profiles/${selected}/youtube`); if (rev === revision) render(state); }
    catch { if (rev === revision) $('youtube-state').textContent = 'App nicht erreichbar'; }
    finally { pending = false; }
  }
  $('youtube-pair').onclick = async () => {
    const selected = id, rev = revision; $('youtube-pair').disabled = true; notice('');
    try {
      const state = await api(`/api/profiles/${selected}/youtube/pair`, 'POST', {});
      if (rev !== revision) return;
      expiresAt = state.expiresAt; $('youtube-code').value = state.code; $('youtube-pairing').hidden = false;
      notice('Code in der YouTube-Erweiterung eingeben. Er gilt fünf Minuten und einmalig.');
    } catch (error) { if (rev === revision) notice(error.message, true); }
    finally { $('youtube-pair').disabled = false; }
  };
  $('youtube-disconnect').onclick = async () => {
    const selected = id, rev = revision; $('youtube-disconnect').disabled = true;
    try { const state = await api(`/api/profiles/${selected}/youtube/disconnect`, 'POST', {}); if (rev === revision) { render(state); notice('YouTube-Verbindung getrennt.'); } }
    catch (error) { if (rev === revision) notice(error.message, true); }
    finally { $('youtube-disconnect').disabled = false; }
  };
  $('youtube-copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('youtube-code').value); notice('Code kopiert. In der Erweiterung einfügen.'); }
    catch { $('youtube-code').select(); notice('Code mit Strg+C kopieren.'); }
  };
  setInterval(poll, 2500);
  return { select(profileId) { id = profileId; revision++; expiresAt = 0; $('youtube-pairing').hidden = true; $('youtube-code').value = ''; notice(''); poll(); } };
}
