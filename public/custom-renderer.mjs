import { normalizeWidget, widgetPreset, FONT_FAMILIES, widgetFields, bindText } from './custom-widget.mjs';
import { createProgressLine, progressRatio } from './progress-shapes.mjs';
const NS = 'http://www.w3.org/2000/svg';
const ink = value => value === 'accent' ? 'var(--accent)' : value;
const icons = { music: 'M9 18V5l12-2v13M9 9l12-2M9 18a3 3 0 1 1-3-3c1.7 0 3 1.3 3 3Zm12-2a3 3 0 1 1-3-3c1.7 0 3 1.3 3 3Z', play: 'm7 4 14 8-14 8V4Z', pause: 'M7 4v16M17 4v16', heart: 'M12 21 3 12C-3 5 7-2 12 6c5-8 15-1 9 6l-9 9Z', star: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1 3-6Z' };
function svg(tag, attrs = {}) { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; }
export function createCustomRenderer(host) {
  let layout = widgetPreset(), signature, elements = new Map(), lastTrack = '';
  function make(element) {
    const root = document.createElement('div'); root.className = `custom-element custom-${element.type}`; root.dataset.elementId = element.id;
    const view = { root, type: element.type };
    if (['image', 'cover'].includes(element.type)) {
      view.fallback = document.createElement('span'); view.fallback.className = 'custom-image-fallback'; root.append(view.fallback);
    } else if (element.type === 'text') { view.text = document.createElement('span'); root.append(view.text); }
    else if (element.type === 'progress') view.line = createProgressLine(root);
    else if (element.type === 'ring') {
      const circle = svg('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
      view.trail = svg('circle', { cx: '50', cy: '50', r: '44', fill: 'none', class: 'line-trail' });
      view.ring = svg('circle', { cx: '50', cy: '50', r: '44', fill: 'none', class: 'line-fill', transform: 'rotate(-90 50 50)' });
      circle.append(view.trail, view.ring); root.append(circle);
    } else if (element.type === 'icon') { const image = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }); view.path = svg('path', { fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); image.append(view.path); root.append(image); }
    host.append(root); return view;
  }
  function configure(value) {
    const next = JSON.stringify(value || null); if (next === signature) return;
    signature = next; layout = value ? normalizeWidget(value) : widgetPreset();
    host.style.width = `${layout.width}px`; host.style.height = `${layout.height}px`; host.style.background = ink(layout.background);
    const keep = new Set(layout.elements.map(e => e.id));
    for (const [id, view] of elements) if (!keep.has(id)) { view.root.remove(); elements.delete(id); }
    for (const [index, e] of layout.elements.entries()) {
      let view = elements.get(e.id);
      if (view?.type !== e.type) { view?.root.remove(); view = make(e); elements.set(e.id, view); }
      Object.assign(view.root.style, { left: `${e.x}px`, top: `${e.y}px`, width: `${e.width}px`, height: `${e.height}px`, zIndex: String(index), opacity: String(e.opacity / 100),
        transform: `rotate(${e.rotation}deg)`, borderRadius: e.type === 'circle' ? '50%' : `${e.radius}px`, border: `${e.borderWidth}px solid ${ink(e.borderColor)}`,
        background: e.gradient ? `linear-gradient(${e.angle}deg,${ink(e.fill)},${ink(e.fillEnd)})` : ink(e.fill), color: ink(e.color), boxShadow: e.shadow ? '0 8px 24px #0006' : 'none',
        fontFamily: FONT_FAMILIES[e.font], fontSize: `${e.fontSize}px`, fontWeight: String(e.weight), fontStyle: e.italic ? 'italic' : 'normal', textAlign: e.align, '--custom-stroke': String(e.strokeWidth) });
      if (view.text) Object.assign(view.text.style, { whiteSpace: e.wrap ? 'pre-wrap' : 'nowrap', overflowWrap: e.wrap ? 'anywhere' : 'normal', textShadow: e.shadow ? '0 2px 8px #0008' : 'none' });
      if (view.path) view.path.setAttribute('d', icons[e.icon]);
      if (view.ring) { const radius = 48 - e.strokeWidth / 2; view.circumference = Math.PI * radius * 2; for (const circle of [view.trail, view.ring]) { circle.setAttribute('r', radius); circle.setAttribute('stroke-width', e.strokeWidth); } view.ring.setAttribute('stroke-dasharray', String(view.circumference)); }
    }
  }
  function picture(view, source, e, transition, duration) {
    if (view.source === source) { if (view.image) view.image.style.objectFit = e.fit; return; }
    view.source = source; const old = view.image; view.image = undefined;
    if (!source) { for (const image of view.root.querySelectorAll('img')) image.remove(); return; }
    const image = new Image(); image.alt = ''; image.referrerPolicy = 'no-referrer'; image.style.objectFit = e.fit;
    image.onload = () => {
      if (view.source !== source || !view.root.isConnected) return;
      const previous = [...view.root.querySelectorAll('img')]; view.image = image; view.root.append(image);
      if (transition !== 'none') image.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: 'ease-out' }).finished.catch(() => {}).then(() => previous.forEach(item => item.remove())); else previous.forEach(item => item.remove());
    };
    image.onerror = () => { if (view.source === source) for (const image of view.root.querySelectorAll('img')) image.remove(); };
    image.src = source;
  }
  function draw(data, progress, { transition = 'fade', duration = 650 } = {}) {
    const fields = widgetFields(data, progress), ratio = progressRatio(progress, data?.track?.duration);
    const trackKey = data?.track ? `${data.track.source || data.source}:${data.track.id}` : '', changed = trackKey !== lastTrack;
    for (const e of layout.elements) {
      const v = elements.get(e.id); if (!v) continue;
      const settings = data?.settings || {};
      const clockOnly = e.type === 'text' && /\{(elapsed|duration|remaining)\}/.test(e.text) && !/\{(title|artist|album|source|status|requester)\}/.test(e.text);
      v.root.hidden = !e.visible || e.type === 'cover' && settings.showCover === false || ['progress', 'ring'].includes(e.type) && settings.showProgress === false || clockOnly && settings.showTime === false
        || e.showWhen === 'playing' && data?.status !== 'playing' || e.showWhen === 'paused' && data?.status !== 'paused' || e.showWhen === 'request' && !fields.requester;
      if (v.text) {
        const text = bindText(e.text, fields);
        if (v.text.textContent !== text) {
          v.text.textContent = text;
          if (changed && lastTrack && transition !== 'none' && /\{(title|artist|album)\}/.test(e.text)) v.text.animate([{ opacity: 0, transform: transition === 'slide' ? 'translateX(12px)' : 'none' }, { opacity: 1, transform: 'none' }], { duration, easing: 'ease-out' });
        }
      }
      if (v.fallback) { v.fallback.textContent = e.type === 'cover' ? fields.title.slice(0, 1) : ''; picture(v, e.type === 'cover' ? data?.track?.cover || '' : e.image, e, transition, duration); }
      if (v.line) v.line(e.shape, ratio);
      if (v.ring) v.ring.setAttribute('stroke-dashoffset', String(v.circumference * (1 - ratio)));
    }
    lastTrack = trackKey;
  }
  configure(); return { configure, draw };
}
