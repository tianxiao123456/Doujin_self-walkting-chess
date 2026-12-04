// 开发期：在指定分辨率下检查游戏排版与商店完整性。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9337;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-layout-${Date.now()}`);
await fs.mkdir(SHOTS, { recursive: true });
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function getTarget() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await delay(250);
  }
  throw new Error('no target');
}
const page = await getTarget();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
let seq = 0; const pending = new Map();
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result); }
});
function send(method, params = {}) { return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function waitFor(selector, timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return true;
    await delay(160);
  }
  return false;
}
async function shot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await fs.writeFile(path.join(SHOTS, name), Buffer.from(result.data, 'base64'));
}
async function measure(title) {
  const data = await evaluate(`(() => {
    const sels = ['.game-screen','.game-topbar','.game-layout','.center-rail','.board-meta','.board-scene','.board','.bottom-dock','.dock-play','.bench','.shop-shell','.shop-head','.shop-row','.shop-card','.dock-command','.dock-ready','.roster-panel','.standing-row','.matchup-panel','.log-panel','.log-list','.traits-panel','.quick-help-card'];
    const out={viewport:{w:innerWidth,h:innerHeight}, media:{height820:matchMedia('(max-height: 820px)').matches,min901:matchMedia('(min-width: 901px)').matches}, items:{}};
    for(const sel of sels){const el=document.querySelector(sel);if(!el)continue;const r=el.getBoundingClientRect();const cs=getComputedStyle(el);out.items[sel]={top:+r.top.toFixed(1),bottom:+r.bottom.toFixed(1),h:+r.height.toFixed(1),w:+r.width.toFixed(1),minH:cs.minHeight,font:cs.fontSize,display:cs.display,overflow:cs.overflow}}
    return out;
  })()`);
  console.log(title, JSON.stringify(data));
}
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1400);
await evaluate(`document.querySelector('[data-action="open-solo"]')?.click()`);
await delay(250);
await evaluate(`document.querySelector('[data-action="start-solo"]')?.click()`);
await waitFor('.game-screen');
await delay(800);
await measure('1920x1080');
await shot('layout-1920x1080.png');

await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
await delay(700);
await measure('1366x768');
await shot('layout-1366x768.png');

await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await delay(700);
await measure('1280x720');
await shot('layout-1280x720.png');
ws.close(); edge.kill(); process.exit(0);
