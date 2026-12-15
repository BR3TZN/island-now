// OBS can suspend a page without reloading its JavaScript. Keep the request loop
// restartable, and discard requests that finish after that page was suspended.
export function startWidgetPolling({ url, receive, onResume = () => {}, fetchFn = fetch,
  now = Date.now, window = globalThis.window, document = globalThis.document, timers = globalThis }) {
  let timer, request, suspended = false, stopped = false, retryAt = 0;
  const listeners = [];
  const listen = (target, name, handler) => {
    target.addEventListener(name, handler);
    listeners.push(() => target.removeEventListener(name, handler));
  };
  function cancel() {
    timers.clearTimeout(timer); timer = undefined;
    if (request) {
      const previous = request; request = undefined;
      timers.clearTimeout(previous.timeout); previous.controller.abort();
    }
  }
  function schedule(delay) {
    timers.clearTimeout(timer);
    if (!stopped && !suspended) timer = timers.setTimeout(poll, Math.min(2147483647, Math.max(delay, retryAt - now())));
  }
  async function poll() {
    if (stopped || suspended || request) return;
    if (now() < retryAt) return schedule(0);
    timers.clearTimeout(timer); timer = undefined;
    const current = { controller: new AbortController(), startedAt: now() };
    request = current;
    let delay = 2000;
    try {
      const data = await Promise.race([
        (async () => {
          const response = await fetchFn(url, { cache: 'no-store', signal: current.controller.signal });
          if (!response.ok) throw new Error('Overlay unavailable');
          const data = await response.json();
          if (!data || typeof data.status !== 'string') throw new Error('Invalid overlay response');
          return data;
        })(),
        new Promise((_, reject) => {
          current.timeout = timers.setTimeout(() => { current.controller.abort(); reject(new Error('Overlay timeout')); }, 15000);
        }),
      ]);
      if (request !== current) return;
      retryAt = Number.isFinite(data.retryAt) ? data.retryAt : 0;
      receive(data);
      if (data.status === 'idle' || data.status === 'disconnected') delay = 5000;
      else if (data.status === 'error') delay = 10000;
    } catch {
      if (request !== current) return;
      receive({ status: 'error', track: null }); delay = 5000;
    } finally {
      timers.clearTimeout(current.timeout);
      if (request === current) { request = undefined; schedule(delay); }
    }
  }
  function suspend() { suspended = true; cancel(); }
  function resume() {
    if (stopped) return;
    suspended = false; onResume();
    // Duplicate OBS/browser events must not start concurrent requests. A frozen
    // request, however, must not hold up recovery when its timeout was suspended.
    if (request && now() - request.startedAt < 15000) return;
    cancel(); poll();
  }
  listen(window, 'pagehide', suspend);
  listen(window, 'pageshow', resume);
  listen(window, 'online', resume);
  listen(document, 'visibilitychange', () => document.hidden ? suspend() : resume());
  // In Studio Mode a source may be visible without being active. Only positive
  // notifications wake the page; negative OBS events do not stop the preview.
  listen(window, 'obsSourceVisibleChanged', event => { if (event.detail?.visible) resume(); });
  listen(window, 'obsSourceActiveChanged', event => { if (event.detail?.active) resume(); });
  poll();
  return () => { stopped = true; cancel(); listeners.forEach(remove => remove()); };
}
