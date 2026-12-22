import { progressShape } from './progress-shapes.mjs';
export const ELEMENT_TYPES = Object.freeze(['cover', 'text', 'progress', 'ring', 'rectangle', 'circle', 'image', 'icon']);
export const FONT_FAMILIES = Object.freeze({ sans: 'Inter, "Segoe UI", Arial, sans-serif', serif: 'Georgia, serif', mono: 'Consolas, monospace', hand: 'Caveat, "Segoe Print", cursive' });
export const TEXT_FIELDS = Object.freeze({ title: 'Songtitel', artist: 'Künstler', album: 'Album', elapsed: 'Vergangene Zeit', duration: 'Gesamtdauer', remaining: 'Restzeit', source: 'Musikquelle', status: 'Wiedergabestatus', requester: 'Songwunsch von' });
const numeric = (value, fallback, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value * 10) / 10)) : fallback;
const clean = (value, fallback = '', max = 600) => typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, max) : fallback;
const color = (value, fallback) => /^(#[\da-f]{6}|transparent|accent)$/i.test(value || '') ? value.toLowerCase() : fallback;
export function imageUrl(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.port ? u.href.slice(0, 1800) : ''; } catch { return ''; }
}
export function normalizeElement(input = {}, index = 0) {
  const type = ELEMENT_TYPES.includes(input.type) ? input.type : 'text';
  return { id: /^[a-zA-Z0-9_-]{1,60}$/.test(input.id || '') ? input.id : `layer_${index}`, type,
    name: clean(input.name, type === 'cover' ? 'Albumcover' : type === 'text' ? 'Text' : 'Element', 60),
    x: numeric(input.x, 24, 0, 1920), y: numeric(input.y, 24, 0, 1080), width: numeric(input.width, type === 'text' ? 300 : 120, 8, 1920), height: numeric(input.height, type === 'text' ? 48 : 120, 8, 1080),
    visible: input.visible !== false, locked: input.locked === true, showWhen: ['always', 'playing', 'paused', 'request'].includes(input.showWhen) ? input.showWhen : 'always',
    rotation: numeric(input.rotation, 0, -180, 180), opacity: numeric(input.opacity, 100, 0, 100),
    fill: color(input.fill, ['rectangle', 'circle'].includes(type) ? '#22252c' : 'transparent'), gradient: input.gradient === true, fillEnd: color(input.fillEnd, '#514476'), angle: numeric(input.angle, 135, 0, 360),
    color: color(input.color, type === 'progress' || type === 'ring' ? 'accent' : '#ffffff'), radius: numeric(input.radius, type === 'cover' || type === 'image' ? 16 : type === 'circle' ? 999 : 0, 0, 999),
    borderWidth: numeric(input.borderWidth, 0, 0, 12), borderColor: color(input.borderColor, '#ffffff'), shadow: input.shadow === true,
    text: clean(input.text, '{title}'), font: Object.hasOwn(FONT_FAMILIES, input.font) ? input.font : 'sans', fontSize: numeric(input.fontSize, 28, 8, 160), weight: numeric(input.weight, 650, 300, 900),
    align: ['left', 'center', 'right'].includes(input.align) ? input.align : 'left', wrap: input.wrap === true, italic: input.italic === true,
    shape: progressShape(input.shape), strokeWidth: numeric(input.strokeWidth, 4, 1, 24),
    image: imageUrl(input.image), fit: input.fit === 'contain' ? 'contain' : 'cover', icon: ['music', 'play', 'pause', 'heart', 'star'].includes(input.icon) ? input.icon : 'music',
  };
}
export function normalizeWidget(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) input = {};
  const used = new Set();
  return { schema: 1, name: clean(input.name, 'Mein Widget', 64), width: numeric(input.width, 800, 160, 1920), height: numeric(input.height, 200, 80, 1080),
    background: color(input.background, 'transparent'), gridSize: numeric(input.gridSize, 10, 2, 100), snap: input.snap === true, grid: input.grid !== false,
    elements: (Array.isArray(input.elements) ? input.elements : []).slice(0, 40).map((value, i) => {
      const e = normalizeElement(value && typeof value === 'object' ? value : {}, i);
      let suffix = 0;
      while (used.has(e.id)) e.id = `layer_${i}_${suffix++}`;
      used.add(e.id); return e;
    }) };
}
const element = (type, name, x, y, width, height, props = {}) => ({ type, name, x, y, width, height, ...props });
export function widgetPreset(name = 'bar') {
  const bg = (fill, radius) => element('rectangle', 'Hintergrund', 0, 0, 800, 200, { fill, radius });
  let height = 200, elements;
  if (name === 'dynamic') {
    height = 112; elements = [element('rectangle', 'Kapsel', 0, 0, 800, height, { fill: '#030303', radius: 99, borderWidth: 2, borderColor: '#777777' }),
      element('cover', 'Albumcover', 16, 16, 80, 80, { radius: 99 }), element('text', 'Künstler', 116, 22, 590, 25, { text: '{artist}', fontSize: 18, color: '#b5b5bc' }),
      element('text', 'Songtitel', 116, 48, 590, 32, { text: '{title}', fontSize: 27 }), element('progress', 'Fortschritt', 116, 83, 570, 12, { shape: 'wave' }), element('icon', 'Musik', 732, 39, 28, 28, { color: 'accent' })];
  } else if (name === 'note') {
    height = 620; elements = [element('rectangle', 'Papier', 0, 0, 800, height, { fill: '#f5edd8', radius: 6 }), element('rectangle', 'Randlinie', 85, 0, 2, height, { fill: '#d8a09d' }),
      element('text', 'Überschrift', 120, 35, 560, 60, { text: 'setlist', font: 'hand', fontSize: 48, color: '#969b91' }),
      ...[160, 260, 360, 460, 560].map((y, i) => element('rectangle', `Linie ${i + 1}`, 116, y, 630, 1, { fill: '#cad6cc' })),
      element('text', 'Songtitel', 120, 106, 610, 60, { text: '{title}', font: 'hand', fontSize: 49, color: '#284a60' }), element('text', 'Künstler', 120, 184, 610, 55, { text: '{artist}', font: 'hand', fontSize: 36, color: '#546a75' }),
      element('progress', 'Fortschritt', 120, 578, 540, 16, { color: '#365575', shape: 'wave' }), element('text', 'Restzeit', 675, 570, 75, 28, { text: '{remaining}', font: 'hand', fontSize: 24, color: '#365575', align: 'right' })];
  } else if (name === 'cards') {
    height = 160; elements = [element('cover', 'Albumcover', 0, 0, 160, 160, { radius: 28 }), element('rectangle', 'Titelkarte', 178, 0, 372, 160, { fill: '#291913', radius: 28 }), element('rectangle', 'Zeitkarte', 568, 0, 232, 160, { fill: '#291913', radius: 28 }),
      element('text', 'Songtitel', 201, 28, 326, 46, { text: '{title}', fontSize: 32, color: 'accent' }), element('text', 'Künstler', 201, 85, 326, 32, { text: '{artist}', fontSize: 23 }),
      element('text', 'Vergangene Zeit', 591, 48, 85, 30, { text: '{elapsed}', color: 'accent', fontSize: 20 }), element('text', 'Gesamtdauer', 686, 48, 90, 30, { text: '{duration}', color: 'accent', fontSize: 20, align: 'right' }),
      element('progress', 'Fortschritt', 591, 99, 185, 16)];
  } else if (name === 'window') {
    height = 300; elements = [element('rectangle', 'Fenster', 0, 0, 800, height, { fill: '#24292a', radius: 36 }),
      ...['#ff6059', '#ffbd2e', '#28c840'].map((fill, i) => element('circle', `Fensterpunkt ${i + 1}`, 30 + i * 27, 24, 18, 18, { fill })),
      element('cover', 'Albumcover', 30, 75, 190, 190, { radius: 24 }), element('text', 'Songtitel', 248, 88, 520, 52, { text: '{title}', fontSize: 38, color: '#f2cb85' }),
      element('text', 'Künstler', 248, 148, 520, 36, { text: '{artist}', fontSize: 25, color: '#c2c7c5' }), element('text', 'Vergangene Zeit', 248, 214, 100, 28, { text: '{elapsed}', color: '#e7ca94', fontSize: 19 }),
      element('text', 'Gesamtdauer', 650, 214, 118, 28, { text: '{duration}', color: '#e7ca94', align: 'right', fontSize: 19 }), element('progress', 'Fortschritt', 248, 247, 520, 16)];
  } else if (name === 'blank') {
    elements = [];
  } else {
    elements = [bg('#15171e', 32), element('cover', 'Albumcover', 24, 24, 152, 152), element('text', 'Songtitel', 204, 34, 560, 48, { text: '{title}', fontSize: 37, weight: 750 }),
      element('text', 'Künstler', 204, 92, 560, 36, { text: '{artist}', fontSize: 25, color: '#bfc1cb' }), element('progress', 'Fortschritt', 204, 145, 560, 16),
      element('text', 'Vergangene Zeit', 204, 168, 130, 25, { text: '{elapsed}', fontSize: 18, color: '#a5a9b5' }), element('text', 'Gesamtdauer', 634, 168, 130, 25, { text: '{duration}', fontSize: 18, color: '#a5a9b5', align: 'right' })];
  }
  return normalizeWidget({ name: ({ dynamic: 'Dynamic Island', note: 'Notizzettel', cards: 'Adaptive Karten', window: 'Fenster', blank: 'Leeres Widget' })[name] || 'Meine Musikbar', width: 800, height,
    elements: elements.map((e, i) => ({ ...e, id: `preset_${i}` })) });
}
export function exportWidget(value) { return JSON.stringify({ type: 'island-now-widget', schema: 1, widget: normalizeWidget(value) }, null, 2); }
export function importWidget(text) {
  if (typeof text !== 'string' || text.length > 262144) throw new Error('Die Widget-Datei ist zu groß.');
  const data = JSON.parse(text);
  if (data?.type !== 'island-now-widget' || data.schema !== 1 || !data.widget || !Array.isArray(data.widget.elements)) throw new Error('Keine unterstützte Island-Now-Widget-Datei.');
  return normalizeWidget(data.widget);
}
export const formatTime = ms => { const s = Math.floor(Math.max(0, Number(ms) || 0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function widgetFields(data, progress) {
  const t = data?.track;
  return { title: t?.title || '', artist: t?.artist || '', album: t?.album || '', elapsed: formatTime(progress), duration: formatTime(t?.duration), remaining: formatTime(Math.max(0, (t?.duration || 0) - progress)),
    source: data?.source === 'youtube-music' ? 'YouTube Music' : data?.source === 'youtube' ? 'YouTube' : 'Spotify', status: data?.status === 'playing' ? 'Läuft gerade' : data?.status === 'paused' ? 'Pausiert' : 'Bereit', requester: data?.requester || '' };
}
export const bindText = (text, fields) => text.replace(/\{([a-z]+)\}/g, (original, name) => Object.hasOwn(fields, name) ? fields[name] : original);
