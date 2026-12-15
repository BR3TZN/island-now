import test from 'node:test';
import assert from 'node:assert/strict';
import { startWidgetPolling } from '../public/widget-polling.mjs';
import { WidgetState } from '../public/widget-state.mjs';

const flush = () => new Promise(setImmediate);
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const response = data => ({ ok: true, json: async () => data });
const playing = now => ({ status: 'playing', receivedAt: now, settings: { mode: 'change', displaySeconds: 15, hidePaused: true },
  track: { id: 'same-song', title: 'Same Song', duration: 180000, progress: 30000, isPlaying: true } });

function fixture(t, fetchFn) {
  let time = 100000, next = 0;
  const pending = new Map(), window = new EventTarget(), document = Object.assign(new EventTarget(), { hidden: false });
  const calls = [], received = [], state = new WidgetState();
  const now = () => time;
  const timers = { setTimeout(fn, delay) { const id = ++next; pending.set(id, { fn, at: time + delay }); return id; }, clearTimeout(id) { pending.delete(id); } };
  const stop = startWidgetPolling({ url: '/api/overlay/test', now, timers, window, document,
    fetchFn: async (url, options) => { calls.push({ url, options }); return fetchFn ? fetchFn(calls.length, now, options) : response(playing(now())); },
    receive(data) { received.push(data); state.update(data, now()); }, onResume() { state.reveal(now()); } });
  t.after(stop);
  const emit = (name, detail) => { const event = new Event(name); event.detail = detail; window.dispatchEvent(event); };
  const advance = async ms => {
    time += ms;
    for (const [id, task] of [...pending]) if (pending.has(id) && task.at <= time) { pending.delete(id); task.fn(); }
    await flush();
  };
  return { calls, received, state, emit, now, document, pending, stop, advance, jump(ms) { time += ms; } };
}

test('OBS pagehide/pageshow resumes polling and reveals the same playing song without pressing play or reloading', async t => {
  const f = fixture(t); await flush();
  assert.equal(f.state.frame(f.now()).visible, true);
  f.emit('pagehide'); assert.equal(f.pending.size, 0);
  await f.advance(60000);
  assert.equal(f.calls.length, 1);
  assert.equal(f.state.frame(f.now()).visible, false);
  f.emit('pageshow'); await flush();
  assert.equal(f.calls.length, 2);
  assert.equal(f.state.frame(f.now()).visible, true);
  assert.equal(f.state.data.track.id, 'same-song');
  // Ordinary polls must still let change-only mode hide after its configured time.
  await f.advance(15001);
  assert.equal(f.state.frame(f.now()).visible, false);
  assert.ok(f.calls.every(call => call.options.cache === 'no-store'));
});

test('Responses from before suspension cannot replace the restored OBS state or schedule a second poll', async t => {
  const old = deferred();
  const f = fixture(t, (n, now) => n === 1 ? old.promise : response(playing(now())));
  f.emit('pagehide'); assert.equal(f.calls[0].options.signal.aborted, true);
  f.emit('pageshow'); f.emit('obsSourceVisibleChanged', { visible: true }); f.emit('obsSourceActiveChanged', { active: true });
  await flush();
  assert.equal(f.calls.length, 2);
  old.resolve(response({ status: 'idle', track: null })); await flush();
  assert.equal(f.received.length, 1);
  assert.equal(f.state.frame(f.now()).visible, true);
  assert.equal(f.pending.size, 1);
});

test('Network failures, temporary HTTP errors, invalid JSON and hung requests all retry automatically', async t => {
  const cases = [
    () => { throw new Error('Backend restarting'); },
    () => ({ ok: false, status: 503 }),
    () => ({ ok: false, status: 404 }),
    () => ({ ok: true, json: async () => { throw new SyntaxError('Not JSON'); } }),
    () => response(null),
    () => new Promise(() => {}),
  ];
  for (const first of cases) await t.test(first.toString().slice(0, 65), async t => {
    const f = fixture(t, (n, now) => n === 1 ? first() : response(playing(now())));
    await flush();
    if (!f.received.length) await f.advance(15000);
    assert.equal(f.state.frame(f.now()).visible, false);
    await f.advance(5000);
    assert.equal(f.calls.length, 2);
    assert.equal(f.state.frame(f.now()).visible, true);
  });
});

test('OBS activation and browser lifecycle signals wake a source, without suspending Studio Mode previews', async t => {
  const f = fixture(t); await flush();
  f.emit('obsSourceActiveChanged', { active: false }); f.emit('obsSourceVisibleChanged', { visible: false });
  await f.advance(2000); assert.equal(f.calls.length, 2);
  f.document.hidden = true; f.document.dispatchEvent(new Event('visibilitychange'));
  await f.advance(30000); assert.equal(f.calls.length, 2);
  f.document.hidden = false; f.document.dispatchEvent(new Event('visibilitychange')); await flush();
  assert.equal(f.calls.length, 3); assert.equal(f.state.frame(f.now()).visible, true);
  for (const [name, detail] of [['obsSourceVisibleChanged', { visible: true }], ['obsSourceActiveChanged', { active: true }], ['online']]) {
    const before = f.calls.length;
    f.emit(name, detail); await flush(); assert.equal(f.calls.length, before + 1);
  }
  f.stop(); f.emit('pageshow'); f.emit('online'); await f.advance(30000);
  assert.equal(f.calls.length, 6); assert.equal(f.pending.size, 0);
});

test('Reactivating OBS does not bypass Spotify Retry-After or create concurrent polls', async t => {
  const f = fixture(t, (n, now) => response(n === 1 ? { status: 'error', retryAt: now() + 60000, track: null } : playing(now())));
  await flush(); f.emit('pagehide'); await f.advance(5000);
  f.emit('pageshow'); f.emit('online'); f.emit('obsSourceVisibleChanged', { visible: true });
  await flush(); assert.equal(f.calls.length, 1); assert.equal(f.pending.size, 1);
  await f.advance(54999); assert.equal(f.calls.length, 1);
  await f.advance(1); assert.equal(f.calls.length, 2); assert.equal(f.state.frame(f.now()).visible, true);
});

test('A request frozen with the OBS page is abandoned immediately when visibility returns', async t => {
  const old = deferred();
  const f = fixture(t, (n, now) => n === 1 ? old.promise : response(playing(now())));
  // Advance wall time without running browser timers, as when CEF is suspended.
  f.jump(60000); f.emit('obsSourceVisibleChanged', { visible: true }); await flush();
  assert.equal(f.calls[0].options.signal.aborted, true);
  assert.equal(f.calls.length, 2); assert.equal(f.state.frame(f.now()).visible, true);
  old.resolve(response({ status: 'paused', track: null })); await flush();
  assert.equal(f.state.frame(f.now()).visible, true);
});
