// 开发期：验证拖动出售、拖动装备和左侧装备栏。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9342;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-drag-${Date.now()}`);
await fs.mkdir(SHOTS, { recursive: true });
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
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
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result); }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args?.map((a) => a.value || a.description).join(' '));
});
function send(method, params = {}) { return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
async function waitFor(sel, timeout = 9000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(sel)}))`)) return true; await delay(160); } return false; }
async function click(sel) { const ok = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true; })()`); if (!ok) throw new Error(`missing ${sel}`); await delay(280); }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); await fs.writeFile(path.join(SHOTS, name), Buffer.from(r.data, 'base64')); }
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1400);
await click('[data-action="open-solo"]');
await waitFor('[data-action="start-solo"]');
await click('[data-action="start-solo"]');
await waitFor('.game-screen');
await delay(700);
// 买两个，放一个，留一个在备战席。
await evaluate(`document.querySelector('.shop-card[data-action="buy"]')?.click()`);
await delay(650);
await evaluate(`document.querySelector('.shop-card[data-action="buy"]')?.click()`);
await delay(650);
await evaluate(`(() => { const u=document.querySelector('.bench-slot .unit-token'); if(!u) return; u.click(); const c=document.querySelector('.own-cell[data-index="10"]'); c?.click(); })()`);
await delay(700);
const benchBefore = await evaluate(`document.querySelectorAll('.bench-slot .unit-token').length`);
const goldBefore = await evaluate(`document.querySelector('.sun-bank b')?.textContent`);
// 拖动备战席弈子到商店。
await evaluate(`(() => {
  const token=document.querySelector('.bench-slot .unit-token');
  if(!token) return false;
  token.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));
  return true;
})()`);
await delay(250);
await shot('drag-sell-overlay.png');
const overlayVisible = await evaluate(`getComputedStyle(document.querySelector('.sell-zone')).opacity`);
await evaluate(`(() => {
  const shop=document.querySelector('.dock-shop');
  shop?.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));
  shop?.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));
})()`);
await delay(900);
const benchAfter = await evaluate(`document.querySelectorAll('.bench-slot .unit-token').length`);
const goldAfter = await evaluate(`document.querySelector('.sun-bank b')?.textContent`);
await shot('drag-sold.png');
// 把左侧装备拖到棋盘弈子。
const itemBefore = await evaluate(`document.querySelectorAll('.item-shelf-chip').length`);
const dragged = await evaluate(`(() => {
  const item=document.querySelector('.item-shelf-chip');
  const unit=document.querySelector('.own-cell.has-unit .unit-token');
  if(!item || !unit) return false;
  item.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));
  unit.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));
  unit.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()}));
  return true;
})()`);
await delay(1000);
const itemAfter = await evaluate(`document.querySelectorAll('.item-shelf-chip').length`);
const pips = await evaluate(`document.querySelectorAll('.own-cell.has-unit .token-items > span').length`);
await shot('drag-item-equipped.png');
console.log(JSON.stringify({ benchBefore, benchAfter, goldBefore, goldAfter, overlayVisible, itemBefore, itemAfter, pips, dragged, errors }, null, 2));
ws.close(); edge.kill(); process.exit(0);
