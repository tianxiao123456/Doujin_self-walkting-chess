// 开发期：验证 Android 离线版的“金铲铲式”横屏布局与专用样式。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9352;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const DOCS = path.join(ROOT, 'docs');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-android-${Date.now()}`);
await fs.mkdir(SHOTS, { recursive: true });
await fs.mkdir(DOCS, { recursive: true });
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=844,390', 'about:blank'], { stdio: 'ignore' });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 40 && !page; i += 1) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    page = list.find((t) => t.type === 'page');
  } catch {}
  if (!page) await delay(250);
}
if (!page) throw new Error('no target');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
let seq = 0;
const pending = new Map();
const errors = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args?.map((a) => a.value || a.description).join(' '));
});
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
}
async function waitFor(selector, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return true;
    await delay(160);
  }
  return false;
}
async function click(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`missing ${selector}`);
  await delay(300);
}
async function shot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = path.join(SHOTS, name);
  await fs.writeFile(file, Buffer.from(result.data, 'base64'));
  return file;
}
async function markAndroid() {
  await evaluate(`document.documentElement.classList.add('android-standalone'); document.body.classList.add('android-standalone');`);
}
async function collect() {
  return evaluate(`(() => {
    const q = (s) => { const el=document.querySelector(s); if(!el) return null; const r=el.getBoundingClientRect(); return {t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),r:Math.round(r.right),w:Math.round(r.width),h:Math.round(r.height)}; };
    const css = (s) => { const el=document.querySelector(s); return el ? getComputedStyle(el).display : null; };
    const modeList = document.querySelector('.title-screen .mode-list');
    const modeStyle = modeList ? getComputedStyle(modeList) : null;
    return {
      viewport: { w: innerWidth, h: innerHeight },
      title: { lan: css('.mode-lan'), ip: css('.mode-ip'), network: css('.network-ribbon'), modeCols: modeStyle?.gridTemplateColumns || null },
      screen: q('.game-screen'),
      layout: q('.game-layout'),
      board: q('.board'),
      topbar: q('.game-topbar'),
      leftRail: q('.left-rail'),
      rightRail: q('.right-rail'),
      dock: q('.bottom-dock'),
      shop: q('.shop-shell'),
      shopCard: q('.shop-card'),
      bench: q('.bench'),
      ready: q('.dock-ready'),
      readyButton: q('.dock-ready .ready-button'),
      overflowX: document.documentElement.scrollWidth > innerWidth,
      overflowY: document.documentElement.scrollHeight > innerHeight,
      modeHidden: Boolean(modeList && [...modeList.querySelectorAll('.mode-card')].filter((el) => getComputedStyle(el).display === 'none').length >= 2),
    };
  })()`);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(900);
await markAndroid();
await delay(250);
const title = await collect();
const titleShot = await shot('android-offline-title.png');
await click('[data-action="open-solo"]');
if (!(await waitFor('[data-action="start-solo"]'))) throw new Error('solo start missing');
await click('[data-action="start-solo"]');
if (!(await waitFor('.game-screen', 12000))) throw new Error('game screen missing');
await delay(900);
await markAndroid();
await delay(250);
const game = await collect();
const gameShot = await shot('android-offline-game.png');

await fs.copyFile(titleShot, path.join(DOCS, 'android-offline-title.png'));
await fs.copyFile(gameShot, path.join(DOCS, 'android-offline-game.png'));

console.log(JSON.stringify({ title, game, errors, screenshots: [titleShot, gameShot] }, null, 2));
ws.close();
edge.kill();
