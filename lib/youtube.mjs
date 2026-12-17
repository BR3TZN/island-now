import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { coverLink } from './model.mjs';

const failure = (message, status = 400) => Object.assign(new Error(message), { status });
const digest = value => createHash('sha256').update(value).digest('hex');
const text = (value, limit) => typeof value === 'string' ? value.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, limit) : '';
export const YOUTUBE_EXTENSION_FILES = ['manifest.json', 'capture.js', 'content.js', 'background.js', 'options.html', 'options.js', 'styles.css', 'README.md'];
export function extensionPath(path) { if (!YOUTUBE_EXTENSION_FILES.includes(path)) throw failure('Ungültige Erweiterungsdatei.'); return path; }

export class YouTubeBridge {
  constructor({ store, now = Date.now }) { Object.assign(this, { store, now }); this.pairings = new Map(); this.sources = new Map(); this.attempts = []; this.order = 0; }
  begin(p) {
    for (const [code, attempt] of this.pairings) if (attempt.expiresAt <= this.now() || attempt.profileId === p.id) this.pairings.delete(code);
    if (this.pairings.size >= 20) throw failure('Zu viele offene Verknüpfungen. Kurz warten.', 429);
    const code = randomBytes(5).toString('hex').toUpperCase(), expiresAt = this.now() + 300000;
    this.pairings.set(code, { profileId: p.id, expiresAt });
    return { code: code.slice(0, 5) + '-' + code.slice(5), expiresAt };
  }
  pair(input) {
    this.attempts = this.attempts.filter(at => at > this.now() - 60000);
    if (this.attempts.length >= 10) throw failure('Zu viele Versuche. Eine Minute warten.', 429);
    this.attempts.push(this.now());
    const code = typeof input.code === 'string' ? input.code.toUpperCase().replace(/[-\s]/g, '') : '';
    const attempt = this.pairings.get(code);
    const p = attempt && this.store.state.profiles.find(p => p.id === attempt.profileId);
    if (!p || attempt.expiresAt <= this.now()) throw failure('Der Verknüpfungscode ist ungültig oder abgelaufen. Einen neuen Code in Island Now erstellen.');
    this.pairings.delete(code);
    const token = randomBytes(32).toString('base64url');
    p.youtubeBridge = { tokenHash: digest(token), pairedAt: this.now() };
    this.sources.delete(p.id); this.store.save();
    return { token, profile: p.label };
  }
  authenticate(header) {
    const token = typeof header === 'string' && header.match(/^Bearer ([A-Za-z0-9_-]{43})$/)?.[1];
    if (!token) throw failure('YouTube-Erweiterung erneut verknüpfen.', 401);
    const hash = Buffer.from(digest(token));
    const p = this.store.state.profiles.find(p => {
      const saved = p.youtubeBridge?.tokenHash;
      return typeof saved === 'string' && /^[a-f0-9]{64}$/.test(saved) && timingSafeEqual(Buffer.from(saved), hash);
    });
    if (!p) throw failure('YouTube-Erweiterung erneut verknüpfen.', 401);
    return p;
  }
  disconnect(p) {
    delete p.youtubeBridge; this.sources.delete(p.id);
    for (const [code, attempt] of this.pairings) if (attempt.profileId === p.id) this.pairings.delete(code);
    this.store.save();
  }
  accept(p, input) {
    if (input.clear === true) { this.sources.delete(p.id); return; }
    if (!['youtube', 'youtube-music'].includes(input.source) || !/^[A-Za-z0-9_-]{1,90}$/.test(input.sourceId || '') || !Number.isSafeInteger(input.sequence) || input.sequence < 0)
      throw failure('Ungültige YouTube-Wiedergabe.');
    const entries = this.sources.get(p.id) || new Map();
    const before = entries.get(input.sourceId);
    if (before && input.sequence <= before.sequence) return;
    const id = /^[A-Za-z0-9_-]{11}$/.test(input.videoId || '') ? input.videoId : '';
    const title = text(input.title, 500);
    const status = !id || !title || input.ad === true || input.ended === true ? 'idle' : input.isPlaying === true ? 'playing' : 'paused';
    const duration = Number.isFinite(input.duration) ? Math.min(86400000, Math.max(0, input.duration)) : 0;
    const progress = Number.isFinite(input.progress) ? Math.min(duration, Math.max(0, input.progress)) : 0;
    const artist = text(input.artist, 500) || (input.source === 'youtube-music' ? 'YouTube Music' : 'YouTube');
    const fallback = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
    const selectedCover = coverLink(input.cover);
    const cover = selectedCover && ['i.ytimg.com', 'lh3.googleusercontent.com', 'lh3.ggpht.com'].includes(new URL(selectedCover).hostname) ? selectedCover : fallback;
    const data = { status, source: input.source, receivedAt: this.now(), track: status === 'idle' ? null : {
      id: `${input.source}:${id}`, type: 'track', source: input.source, title, artist, album: '', cover,
      url: `https://${input.source === 'youtube-music' ? 'music' : 'www'}.youtube.com/watch?v=${id}`,
      duration, progress, isPlaying: status === 'playing',
    } };
    const startedAt = status === 'playing' && (before?.data.status !== 'playing' || before?.data.track?.id !== data.track.id) ? this.now() : before?.startedAt || 0;
    entries.delete(input.sourceId); entries.set(input.sourceId, { sequence: input.sequence, seenAt: this.now(), startedAt, order: ++this.order, data });
    while (entries.size > 16) entries.delete(entries.keys().next().value);
    this.sources.set(p.id, entries);
  }
  playback(p) {
    const entries = this.sources.get(p.id);
    if (entries) for (const [id, source] of entries) if (this.now() - source.seenAt > 15000) entries.delete(id);
    const fresh = [...(entries?.values() || [])].filter(source => source.data.track);
    const playing = fresh.filter(source => source.data.status === 'playing').sort((a, b) => b.startedAt - a.startedAt || b.order - a.order);
    const current = playing[0] || fresh.sort((a, b) => b.seenAt - a.seenAt || b.order - a.order)[0];
    return current ? current.data : { status: p.youtubeBridge ? 'idle' : 'disconnected', source: 'youtube', track: null, receivedAt: this.now() };
  }
  view(p) {
    const playback = this.playback(p);
    const entries = this.sources.get(p.id);
    return { paired: !!p.youtubeBridge, connected: !!entries?.size, status: playback.status,
      title: playback.track?.title || '', source: playback.source, lastSeenAt: Math.max(0, ...[...(entries?.values() || [])].map(entry => entry.seenAt)) };
  }
}
