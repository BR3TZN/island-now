// Browser tests use an isolated temporary profile, never a user's session.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
function browserExecutable() {
  const candidates = [process.env.ISLAND_TEST_BROWSER, '/usr/bin/google-chrome', '/usr/bin/chromium',
    ...['ProgramFiles', 'ProgramFiles(x86)'].flatMap(key => process.env[key] ? [join(process.env[key], 'Google', 'Chrome', 'Application', 'chrome.exe'), join(process.env[key], 'Microsoft', 'Edge', 'Application', 'msedge.exe')] : [])];
  const executable = candidates.find(path => path && existsSync(path));
  if (!executable) throw new Error('Chrome/Edge fehlt. ISLAND_TEST_BROWSER auf die Browser-EXE setzen.');
  return executable;
}
export async function openTestBrowser({ root, width = 1280, height = 900 } = {}) {
  const executable = browserExecutable();
  const profile = join(root, 'browser'), portFile = join(profile, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const child = spawn(executable, ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--disable-background-networking', '--disable-extensions', '--no-first-run',
    '--no-default-browser-check', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = '', launchError;
  child.stderr.on('data', chunk => { log = (log + chunk).slice(-6000); });
  child.on('error', error => { launchError = error; });
  const exited = once(child, 'exit').catch(() => {});
  let ws;
  const stop = async () => {
    if (ws?.readyState === WebSocket.OPEN) { try { ws.send(JSON.stringify({ id: 999999, method: 'Browser.close' })); } catch {} }
    const kill = setTimeout(() => child.kill(), 5000);
    try { await exited; } finally { clearTimeout(kill); ws?.close(); }
  };
  try {
    const deadline = Date.now() + 30000;
    while (!existsSync(portFile)) {
      if (launchError || child.exitCode !== null || Date.now() > deadline) throw new Error(`Testbrowser startet nicht: ${launchError || log}`);
      await pause(50);
    }
    const port = Number(readFileSync(portFile, 'utf8').split(/\r?\n/)[0]);
    let target;
    while (!target && Date.now() < deadline) {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      target = targets.find(item => item.type === 'page');
      if (!target) await pause(50);
    }
    assert.ok(target?.webSocketDebuggerUrl, 'Testseite fehlt');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
    let serial = 0;
    const pending = new Map(), errors = [];
    ws.addEventListener('message', event => {
      const message = JSON.parse(event.data), task = pending.get(message.id);
      if (task) { pending.delete(message.id); clearTimeout(task.timeout); message.error ? task.reject(new Error(JSON.stringify(message.error))) : task.resolve(message.result); }
      if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    });
    const command = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++serial;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout: ${method}. ${errors.join('; ')} ${log}`)); }, 20000);
      pending.set(id, { resolve, reject, timeout }); ws.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const result = await command('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const waitFor = async expression => {
      const deadline = Date.now() + 25000;
      while (!await evaluate(expression)) { if (Date.now() > deadline) throw new Error(`Browserbedingung fehlt: ${expression}; ${errors.join('; ')}`); await pause(100); }
    };
    await command('Page.enable'); await command('Runtime.enable');
    await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    return { stop, evaluate, waitFor, command, capture: async () => Buffer.from((await command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })).data, 'base64'), navigate: url => command('Page.navigate', { url }) };
  } catch (error) { await stop(); throw error; }
}
