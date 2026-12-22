import { normalizeWidget, normalizeElement, widgetPreset, exportWidget, importWidget, TEXT_FIELDS } from './custom-widget.mjs';
import { PROGRESS_SHAPES } from './themes.mjs';
const $ = id => document.getElementById(id);
const labels = { cover: 'Albumcover', text: 'Text', progress: 'Fortschrittslinie', ring: 'Fortschrittsring', rectangle: 'Rechteck', circle: 'Kreis', image: 'Bild', icon: 'Symbol' };
const shapes = { straight: 'Gerade', wave: 'Welle', zigzag: 'Zickzack', dots: 'Punkte', steps: 'Stufen' };
const clone = value => structuredClone(value);
function node(tag, className, text) { const e = document.createElement(tag); if (className) e.className = className; if (text !== undefined) e.textContent = text; return e; }
function button(text, label, action) { const e = node('button', 'editor-icon-button', text); e.type = 'button'; e.title = label; e.setAttribute('aria-label', label); e.onclick = action; return e; }
export function bindWidgetEditor({ onChange, onNotice, onSave, onPreviewMode, onNextDemo }) {
  let layout = widgetPreset(), selected = '', undo = [], redo = [], zoom = 1, revision = 0, drag, lastEditKey = '', lastEditAt = 0, space = false;
  const stage = $('editor-stage'), surface = $('editor-surface'), overlay = $('editor-overlay'), inspector = $('editor-inspector');
  const current = () => layout.elements.find(e => e.id === selected);
  function remember(key) {
    if (!key || key !== lastEditKey || Date.now() - lastEditAt > 1000) { undo.push(clone(layout)); if (undo.length > 40) undo.shift(); }
    lastEditKey = key; lastEditAt = Date.now(); redo = [];
  }
  function change(mutator, key, rebuild = false) { remember(key); mutator(layout); layout = normalizeWidget(layout); render(rebuild); onChange(clone(layout)); }
  function fit() {
    const available = Math.max(100, stage.clientWidth - 64), maxHeight = Math.max(120, stage.clientHeight - 80);
    const scale = Math.min(available / layout.width, maxHeight / layout.height, 1) * zoom;
    surface.style.width = `${layout.width}px`; surface.style.height = `${layout.height}px`;
    surface.style.transform = `scale(${scale})`; $('editor-surface-wrap').style.width = `${layout.width * scale}px`; $('editor-surface-wrap').style.height = `${layout.height * scale}px`;
    $('editor-preview').width = layout.width; $('editor-preview').height = layout.height;
    $('editor-zoom-label').textContent = `${Math.round(scale * 100)} %`;
    surface.classList.toggle('show-grid', layout.grid); surface.style.setProperty('--editor-grid', `${layout.gridSize}px`);
    $('editor-canvas-size').textContent = `${layout.width} × ${layout.height} px`;
    $('editor-obs-size').textContent = `${layout.width} × ${layout.height} px`;
  }
  function select(id) { selected = id || ''; lastEditKey = ''; render(true); }
  function layers() {
    const fragment = document.createDocumentFragment();
    for (const e of [...layout.elements].reverse()) {
      const row = node('div', `editor-layer${e.id === selected ? ' selected' : ''}`); row.dataset.layerId = e.id;
      const choose = button(e.name || labels[e.type], `Ebene auswählen: ${e.name}`, () => select(e.id)); choose.className = 'editor-layer-name'; choose.setAttribute('aria-pressed', String(e.id === selected));
      const icon = node('span', 'editor-layer-type', e.type === 'text' ? 'T' : e.type === 'progress' ? '∿' : e.type === 'ring' || e.type === 'circle' ? '○' : '□'); choose.prepend(icon);
      row.append(choose, button(e.visible ? '◉' : '○', e.visible ? `Ausblenden: ${e.name}` : `Einblenden: ${e.name}`, () => change(() => { e.visible = !e.visible; }, undefined, true)),
        button(e.locked ? '●' : '·', e.locked ? `Entsperren: ${e.name}` : `Sperren: ${e.name}`, () => change(() => { e.locked = !e.locked; }, undefined, true)));
      fragment.append(row);
    }
    if (!layout.elements.length) fragment.append(node('p', 'editor-empty', 'Füge links ein Element hinzu oder lade eine Vorlage.'));
    $('editor-layers').replaceChildren(fragment); $('editor-layer-count').textContent = `${layout.elements.length}/40`;
  }
  function boxes() {
    const fragment = document.createDocumentFragment();
    for (const e of layout.elements) {
      if (!e.visible) continue;
      const box = node('div', `editor-hitbox${e.id === selected ? ' selected' : ''}${e.locked ? ' locked' : ''}`); box.dataset.layer = e.id;
      Object.assign(box.style, { left: `${e.x}px`, top: `${e.y}px`, width: `${e.width}px`, height: `${e.height}px`, transform: `rotate(${e.rotation}deg)` });
      if (e.id === selected) {
        box.append(node('span', 'editor-selection-label', `${e.name} · ${Math.round(e.width)} × ${Math.round(e.height)}`));
        if (!e.locked) { const handle = node('span', 'editor-resize'); handle.dataset.resize = 'se'; box.append(handle); }
      }
      fragment.append(box);
    }
    overlay.replaceChildren(fragment);
  }
  function field(parent, title, key, options = {}) {
    const { choices, min, max, step = 1 } = options, type = options.type || (choices ? 'text' : 'number');
    const label = node('label', 'editor-field'); label.append(node('span', '', title));
    const target = () => current() || layout, value = target()[key]; let input;
    if (choices) {
      input = node('select');
      for (const [value, name] of choices) { const option = node('option', '', name); option.value = value; input.append(option); }
    } else { input = node(type === 'textarea' ? 'textarea' : 'input'); if (type !== 'textarea') input.type = type; }
    input.dataset.property = key; input.setAttribute('aria-label', title);
    if (min !== undefined) input.min = min; if (max !== undefined) input.max = max; if (type === 'number' || type === 'range') input.step = step;
    if (type === 'checkbox') input.checked = !!value; else input.value = value ?? '';
    const apply = () => {
      const next = type === 'checkbox' ? input.checked : type === 'number' || type === 'range' ? Number(input.value) : input.value;
      change(() => { target()[key] = next; }, `${selected}:${key}`);
    };
    input.addEventListener(choices || type === 'checkbox' ? 'change' : 'input', apply);
    label.append(input); parent.append(label); return input;
  }
  function section(title, columns = false) { const block = node('section', 'editor-property-section'); block.append(node('h3', '', title)); const body = node('div', columns ? 'editor-property-grid' : 'editor-property-stack'); block.append(body); inspector.append(block); return body; }
  function paint(parent, title, key) {
    const e = current() || layout, row = node('div', 'editor-paint-row');
    const choices = [['custom', 'Eigene Farbe'], ['accent', 'Akzent / Cover'], ['transparent', 'Transparent']];
    const label = node('label', 'editor-field'); label.append(node('span', '', title));
    const mode = node('select'); mode.setAttribute('aria-label', title + ' – Farbquelle');
    for (const [value, name] of choices) { const option = node('option', '', name); option.value = value; mode.append(option); }
    mode.value = e[key] === 'accent' || e[key] === 'transparent' ? e[key] : 'custom';
    const picker = node('input'); picker.type = 'color'; picker.value = /^#[a-f0-9]{6}$/i.test(e[key]) ? e[key] : '#c5b6ff'; picker.setAttribute('aria-label', title + ' – Farbe'); picker.disabled = mode.value !== 'custom';
    mode.onchange = () => change(() => { (current() || layout)[key] = mode.value === 'custom' ? picker.value : mode.value; }, undefined, true);
    picker.oninput = () => change(() => { (current() || layout)[key] = picker.value; }, `${selected}:${key}`);
    row.append(mode, picker); label.append(row); parent.append(label);
  }
  function properties() {
    inspector.replaceChildren(); const e = current();
    $('editor-selection-title').textContent = e ? labels[e.type] : 'Arbeitsfläche';
    $('editor-selection-subtitle').textContent = e ? e.name : 'Größe, Hintergrund und Raster';
    let body = section(e ? 'Ebene' : 'Widget'); field(body, 'Name', 'name', { type: 'text' });
    if (!e) {
      body = section('Größe', true); field(body, 'Breite', 'width', { min: 160, max: 1920 }); field(body, 'Höhe', 'height', { min: 80, max: 1080 });
      body = section('Hintergrund'); paint(body, 'Fläche', 'background');
      body = section('Raster & Ausrichtung'); field(body, 'Raster anzeigen', 'grid', { type: 'checkbox' }); field(body, 'Am Raster einrasten', 'snap', { type: 'checkbox' }); field(body, 'Rasterabstand', 'gridSize', { min: 2, max: 100 });
      body.append(node('p', 'editor-help', 'Elemente ziehen oder mit den Pfeiltasten bewegen. Umschalt: 10 px. Entf: löschen. Strg+D: duplizieren. Strg+Z: rückgängig. Leertaste + Ziehen: Arbeitsfläche verschieben.'));
      return;
    }
    field(body, 'Sichtbar', 'visible', { type: 'checkbox' }); field(body, 'Gesperrt', 'locked', { type: 'checkbox' });
    field(body, 'Anzeigen', 'showWhen', { choices: [['always', 'Immer'], ['playing', 'Bei Wiedergabe'], ['paused', 'Bei Pause'], ['request', 'Bei Songwunsch']] });
    body = section('Position & Größe', true);
    for (const [key, title, max] of [['x', 'X', 1920], ['y', 'Y', 1080], ['width', 'Breite', 1920], ['height', 'Höhe', 1080], ['rotation', 'Drehung', 180]]) field(body, title, key, { min: key === 'rotation' ? -180 : key === 'width' || key === 'height' ? 8 : 0, max });
    const align = node('div', 'editor-align-row');
    for (const [label, title, key, edge] of [['←', 'Links ausrichten', 'x', 0], ['↔', 'Horizontal zentrieren', 'x', .5], ['→', 'Rechts ausrichten', 'x', 1], ['↑', 'Oben ausrichten', 'y', 0], ['↕', 'Vertikal zentrieren', 'y', .5], ['↓', 'Unten ausrichten', 'y', 1]]) align.append(button(label, title, () => change(() => { const item = current(); item[key] = Math.max(0, ((key === 'x' ? layout.width - item.width : layout.height - item.height)) * edge); }, undefined, true)));
    body.append(align);
    if (e.type === 'text') {
      body = section('Text'); const content = field(body, 'Inhalt', 'text', { type: 'textarea' });
      const insert = node('select'); insert.setAttribute('aria-label', 'Musikfeld einfügen'); const empty = node('option', '', 'Musikfeld einfügen …'); empty.value = ''; insert.append(empty);
      for (const [key, title] of Object.entries(TEXT_FIELDS)) { const option = node('option', '', title); option.value = key; insert.append(option); }
      insert.onchange = () => { if (!insert.value) return; change(() => { current().text = content.value.slice(0, content.selectionStart) + `{${insert.value}}` + content.value.slice(content.selectionEnd); }, undefined, true); };
      body.append(insert); field(body, 'Schrift', 'font', { choices: [['sans', 'Sans Serif'], ['serif', 'Serif'], ['mono', 'Monospace'], ['hand', 'Handschrift']] });
      field(body, 'Schriftgröße', 'fontSize', { min: 8, max: 160 }); field(body, 'Stärke', 'weight', { type: 'number', choices: [['400', 'Normal'], ['500', 'Medium'], ['650', 'Halbfett'], ['750', 'Fett'], ['900', 'Extra fett']] });
      paint(body, 'Textfarbe', 'color'); field(body, 'Ausrichtung', 'align', { choices: [['left', 'Links'], ['center', 'Zentriert'], ['right', 'Rechts']] }); field(body, 'Kursiv', 'italic', { type: 'checkbox' }); field(body, 'Zeilen umbrechen', 'wrap', { type: 'checkbox' });
    }
    if (e.type === 'image' || e.type === 'cover') { body = section('Bild'); if (e.type === 'image') { field(body, 'HTTPS-Bildadresse', 'image', { type: 'url' }); body.append(node('p', 'editor-help', 'Die Bildadresse wird mit der Widget-Datei weitergegeben.')); } else body.append(node('p', 'editor-help', 'Zeigt das Cover der gewählten Musikquelle.'));
      field(body, 'Einpassen', 'fit', { choices: [['contain', 'Vollständig zeigen'], ['cover', 'Fläche füllen']] }); }
    if (e.type === 'progress' || e.type === 'ring') { body = section('Fortschritt'); if (e.type === 'progress') field(body, 'Linienform', 'shape', { choices: PROGRESS_SHAPES.map(key => [key, shapes[key]]) }); field(body, 'Linienstärke', 'strokeWidth', { min: 1, max: 24 }); paint(body, 'Linienfarbe', 'color'); }
    if (e.type === 'icon') { body = section('Symbol'); field(body, 'Motiv', 'icon', { choices: [['music', 'Musik'], ['play', 'Play'], ['pause', 'Pause'], ['heart', 'Herz'], ['star', 'Stern']] }); paint(body, 'Symbolfarbe', 'color'); }
    body = section('Fläche & Rahmen'); paint(body, 'Füllfarbe', 'fill'); field(body, 'Farbverlauf', 'gradient', { type: 'checkbox' }); paint(body, 'Zweite Farbe', 'fillEnd'); field(body, 'Verlaufswinkel', 'angle', { min: 0, max: 360 }); field(body, 'Eckenradius', 'radius', { min: 0, max: 999 }); field(body, 'Rahmenbreite', 'borderWidth', { min: 0, max: 12 }); paint(body, 'Rahmenfarbe', 'borderColor');
    body = section('Effekte'); field(body, 'Deckkraft', 'opacity', { min: 0, max: 100 }); field(body, 'Schatten', 'shadow', { type: 'checkbox' });
    const actions = node('div', 'editor-layer-actions'); actions.append(button('Duplizieren', 'Ebene duplizieren', duplicate), button('Löschen', 'Ebene löschen', remove), button('Nach vorn', 'Ebene nach vorn', () => reorder(1)), button('Nach hinten', 'Ebene nach hinten', () => reorder(-1))); body.append(actions);
  }
  function render(rebuild = false) { fit(); boxes(); layers(); $('editor-undo').disabled = !undo.length; $('editor-redo').disabled = !redo.length; if (rebuild) properties(); }
  function duplicate() { const e = current(); if (!e || layout.elements.length >= 40) return; change(() => { const copy = { ...clone(e), id: crypto.randomUUID(), name: e.name + ' Kopie', x: Math.min(Math.max(0, layout.width - e.width), e.x + 16), y: Math.min(Math.max(0, layout.height - e.height), e.y + 16), locked: false }; layout.elements.push(copy); selected = copy.id; }, undefined, true); }
  function remove() { if (!current() || current().locked) return; change(() => { layout.elements = layout.elements.filter(e => e.id !== selected); selected = ''; }, undefined, true); }
  function reorder(direction) { const index = layout.elements.findIndex(e => e.id === selected), next = index + direction; if (index < 0 || next < 0 || next >= layout.elements.length) return; change(() => { [layout.elements[index], layout.elements[next]] = [layout.elements[next], layout.elements[index]]; }, undefined, true); }
  function travel(back) { const from = back ? undo : redo, to = back ? redo : undo; if (!from.length) return; to.push(clone(layout)); layout = from.pop(); selected = layout.elements.some(e => e.id === selected) ? selected : ''; lastEditKey = ''; render(true); onChange(clone(layout)); }
  for (const item of document.querySelectorAll('[data-editor-add]')) item.onclick = () => {
    if (layout.elements.length >= 40) return onNotice('Maximal 40 Elemente pro Widget.');
    const type = item.dataset.editorAdd;
    change(() => { const e = normalizeElement({ type, id: crypto.randomUUID(), name: labels[type], x: 24, y: 24, width: type === 'progress' ? Math.min(300, layout.width - 48) : type === 'text' ? Math.min(360, layout.width - 48) : Math.min(120, layout.width - 48), height: Math.min(layout.height - 48, type === 'progress' ? 16 : type === 'text' ? 50 : 120), text: '{title}' }); layout.elements.push(e); selected = e.id; }, undefined, true);
  };
  overlay.onpointerdown = event => {
    if (space || event.button !== 0) return; event.preventDefault(); const target = event.target.closest('[data-layer]');
    select(target?.dataset.layer); overlay.focus(); const e = current(); if (!e || e.locked) return;
    const scale = surface.getBoundingClientRect().width / layout.width; remember();
    drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, scale, before: clone(e), resize: !!event.target.dataset.resize, moved: false };
    overlay.setPointerCapture(event.pointerId);
  };
  overlay.onpointermove = event => {
    if (!drag || drag.id !== event.pointerId) return; const e = current(); if (!e) return;
    let dx = (event.clientX - drag.startX) / drag.scale, dy = (event.clientY - drag.startY) / drag.scale;
    if (event.shiftKey && !drag.resize) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    const snap = value => layout.snap ? Math.round(value / layout.gridSize) * layout.gridSize : Math.round(value);
    if (drag.resize) {
      const angle = drag.before.rotation * Math.PI / 180, localX = dx * Math.cos(angle) + dy * Math.sin(angle), localY = -dx * Math.sin(angle) + dy * Math.cos(angle);
      let width = Math.max(8, Math.min(1920, snap(drag.before.width + localX))), height = Math.max(8, Math.min(1080, snap(drag.before.height + localY)));
      if (event.shiftKey) height = Math.max(8, Math.min(1080, width * drag.before.height / drag.before.width));
      const dw = width - drag.before.width, dh = height - drag.before.height;
      Object.assign(e, { width, height, x: Math.max(0, drag.before.x + (dw * Math.cos(angle) - dh * Math.sin(angle) - dw) / 2), y: Math.max(0, drag.before.y + (dw * Math.sin(angle) + dh * Math.cos(angle) - dh) / 2) });
    } else { e.x = Math.min(Math.max(0, layout.width - e.width), Math.max(0, snap(drag.before.x + dx))); e.y = Math.min(Math.max(0, layout.height - e.height), Math.max(0, snap(drag.before.y + dy))); }
    drag.moved = true; boxes(); onChange(clone(layout));
  };
  const endDrag = () => { if (!drag) return; if (!drag.moved) undo.pop(); drag = undefined; layout = normalizeWidget(layout); render(true); onChange(clone(layout)); };
  overlay.onpointerup = endDrag; overlay.onpointercancel = endDrag;
  stage.addEventListener('pointerdown', event => {
    if (!space || event.button !== 0) return; event.preventDefault(); const start = { x: event.clientX, y: event.clientY, left: stage.scrollLeft, top: stage.scrollTop };
    stage.setPointerCapture(event.pointerId); const move = e => { stage.scrollLeft = start.left - (e.clientX - start.x); stage.scrollTop = start.top - (e.clientY - start.y); };
    const done = () => { stage.removeEventListener('pointermove', move); stage.removeEventListener('pointerup', done); stage.removeEventListener('pointercancel', done); };
    stage.addEventListener('pointermove', move); stage.addEventListener('pointerup', done); stage.addEventListener('pointercancel', done);
  });
  stage.addEventListener('wheel', event => { if (!event.ctrlKey && !event.metaKey) return; event.preventDefault(); zoom = Math.min(4, Math.max(.25, zoom + (event.deltaY < 0 ? .1 : -.1))); fit(); }, { passive: false });
  document.addEventListener('keydown', event => {
    if ($('editor-view').hidden) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); onSave(); return; }
    if (event.target.closest('input,textarea,select,[contenteditable=true]')) return;
    if (event.code === 'Space') { event.preventDefault(); space = true; stage.classList.add('panning'); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); travel(!event.shiftKey); return; }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') { event.preventDefault(); duplicate(); return; }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(); return; }
    const vector = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (vector && current() && !current().locked) { event.preventDefault(); change(() => { const e = current(), step = event.shiftKey ? 10 : 1; e.x = Math.max(0, Math.min(Math.max(0, layout.width - e.width), e.x + vector[0] * step)); e.y = Math.max(0, Math.min(Math.max(0, layout.height - e.height), e.y + vector[1] * step)); }, 'nudge', true); }
  });
  document.addEventListener('keyup', event => { if (event.code === 'Space') { space = false; stage.classList.remove('panning'); } });
  window.addEventListener('blur', () => { space = false; stage.classList.remove('panning'); endDrag(); });
  $('editor-undo').onclick = () => travel(true); $('editor-redo').onclick = () => travel(false);
  $('editor-canvas-settings').onclick = () => select(''); $('editor-save').onclick = onSave;
  $('editor-zoom-in').onclick = () => { zoom = Math.min(4, zoom + .2); fit(); }; $('editor-zoom-out').onclick = () => { zoom = Math.max(.25, zoom - .2); fit(); }; $('editor-fit').onclick = () => { zoom = 1; fit(); };
  $('editor-load-preset').onclick = () => change(() => { layout = widgetPreset($('editor-preset').value); selected = ''; zoom = 1; }, undefined, true);
  $('editor-export').onclick = () => {
    const blob = new Blob([exportWidget(layout)], { type: 'application/json' }), url = URL.createObjectURL(blob), a = node('a');
    a.href = url; a.download = (layout.name.replace(/[^\p{L}\p{N}_-]+/gu, '-').slice(0, 60) || 'Mein-Widget') + '.island-widget.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  $('editor-import').onclick = () => $('editor-import-file').click();
  $('editor-import-file').onchange = async event => {
    const file = event.target.files[0], rev = revision; event.target.value = ''; if (!file) return;
    try { if (file.size > 262144) throw new Error('Die Widget-Datei ist zu groß.'); const imported = importWidget(await file.text()); if (rev !== revision) return; change(() => { layout = imported; selected = ''; zoom = 1; }, undefined, true); onNotice('Widget importiert.'); }
    catch (error) { onNotice(error.message); }
  };
  $('editor-demo').onclick = () => onPreviewMode('demo'); $('editor-live').onclick = () => onPreviewMode('live'); $('editor-next').onclick = onNextDemo;
  new ResizeObserver(fit).observe(stage);
  return { select(value) { revision++; layout = value ? normalizeWidget(value) : widgetPreset(); selected = ''; undo = []; redo = []; lastEditKey = ''; zoom = 1; drag = undefined; render(true); },
    getLayout: () => layout, refresh: () => fit(), setPreviewMode(mode) { for (const key of ['demo', 'live']) { const e = $('editor-' + key); e.setAttribute('aria-pressed', String(mode === key)); e.classList.toggle('selected', mode === key); } } };
}
