import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function launchPage({ width = 1440, height = 1000, url, port = 9350, deviceScaleFactor = 1, mobile = false } = {}) {
  const profile = await mkdtemp(path.join(tmpdir(), 'nima-cdp-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-extensions', '--no-first-run',
    '--no-default-browser-check', '--disable-component-update', '--disable-background-networking',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'
  ], { stdio: 'ignore' });

  let version = null;
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) { version = await res.json(); break; }
    } catch {}
    await sleep(100);
  }
  if (!version) {
    chrome.kill();
    throw new Error('Chrome did not start');
  }
  const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const pending = new Map();
  const errors = [];
  const logs = [];
  let loadResolve = null;
  let loadPromise = new Promise(resolve => { loadResolve = resolve; });

  ws.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const entry = pending.get(message.id);
      if (entry) {
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
        else entry.resolve(message.result);
      }
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const d = message.params.exceptionDetails;
      errors.push(`EXCEPTION ${d.text} ${d.exception?.description || ''} @${d.url || ''}:${d.lineNumber}:${d.columnNumber}`);
    } else if (message.method === 'Log.entryAdded') {
      const entry = message.params.entry;
      const line = `LOG ${entry.level}: ${entry.text} (${entry.url || ''}:${entry.lineNumber || ''})`;
      logs.push(line);
      if (entry.level === 'error') errors.push(line);
    } else if (message.method === 'Runtime.consoleAPICalled') {
      const line = `CONSOLE ${message.params.type}: ${message.params.args.map(a => a.value ?? a.description ?? '').join(' ')}`;
      logs.push(line);
      if (message.params.type === 'error') errors.push(line);
    } else if (message.method === 'Page.loadEventFired') {
      if (loadResolve) { loadResolve(); loadResolve = null; }
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
  if (url) {
    loadPromise = new Promise(resolve => { loadResolve = resolve; });
    await send('Page.navigate', { url: url.startsWith('file:') || url.startsWith('http') ? url : pathToFileURL(url).href });
    await Promise.race([loadPromise, sleep(8000)]);
    await sleep(500);
  }

  const page = {
    ws, send, evaluate, errors, logs, sleep,
    async screenshot(file, { fullPage = false } = {}) {
      let params = { format: 'png', captureBeyondViewport: fullPage };
      if (fullPage) {
        const metrics = await send('Page.getLayoutMetrics');
        const size = metrics.cssContentSize;
        params.clip = { x: 0, y: 0, width: size.width, height: size.height, scale: 1 };
      }
      const shot = await send('Page.captureScreenshot', params);
      await writeFile(file, Buffer.from(shot.data, 'base64'));
    },
    async reload() {
      loadPromise = new Promise(resolve => { loadResolve = resolve; });
      await send('Page.reload', { ignoreCache: true });
      await Promise.race([loadPromise, sleep(8000)]);
      await sleep(450);
    },
    async setViewport(newWidth, newHeight, extra = {}) {
      await send('Emulation.setDeviceMetricsOverride', { width: newWidth, height: newHeight, deviceScaleFactor: 1, mobile: false, ...extra });
      await sleep(250);
    },
    async key(key, modifiers = 0) {
      const code = key.length === 1 ? (/[a-z]/i.test(key) ? `Key${key.toUpperCase()}` : '') : key;
      const vk = key === 'Escape' ? 27 : key === 'Enter' ? 13 : key === 'Tab' ? 9 : key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0;
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, modifiers });
    },
    async realClick(selector) {
      const rect = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; el.scrollIntoView({block:'center', inline:'center'}); const r = el.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
      if (!rect) throw new Error(`No element for ${selector}`);
      await sleep(120);
      const pt = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); const r = el.getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()`);
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await sleep(160);
    },
    async mouseMove(x, y) {
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await sleep(80);
    },
    async close() {
      ws.close();
      await fetch(`http://127.0.0.1:${port}/json/close/${target.id}`).catch(() => {});
      chrome.kill();
      await sleep(250);
      await rm(profile, { recursive: true, force: true }).catch(() => {});
    }
  };
  return page;
}
