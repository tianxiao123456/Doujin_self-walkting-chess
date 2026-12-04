// 开发期：多尺寸界面适配审计。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9351;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-adapt-${Date.now()}`);
await fs.mkdir(SHOTS, { recursive: true });
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1024,768', 'about:blank'], { stdio: 'ignore' });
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
async function waitFor(sel, timeout = 12000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(sel)}))`)) return true; await delay(160); } return false; }
async function click(sel) { const ok = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true; })()`); if (!ok) throw new Error(`missing ${sel}`); await delay(300); }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); await fs.writeFile(path.join(SHOTS, name), Buffer.from(r.data, 'base64')); }
async function metrics(label) {
  return evaluate(`(() => {
    const q=(s)=>{const el=document.querySelector(s);if(!el)return null;const r=el.getBoundingClientRect();return {t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),r:Math.round(r.right),w:Math.round(r.width),h:Math.round(r.height),display:getComputedStyle(el).display};};
    return {label:${JSON.stringify(label)}, layoutMode:document.body.dataset.layout || '', topbarH:document.querySelector('.game-screen')?.style.getPropertyValue('--topbar-h') || '', chrome:document.querySelector('.game-screen')?.style.getPropertyValue('--compact-chrome') || '', viewport:{w:innerWidth,h:innerHeight}, body:{sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight}, screen:q('.game-screen'), layout:q('.game-layout'), board:q('.board'), dock:q('.bottom-dock'), shop:q('.shop-shell'), shopCard:q('.shop-card'), left:q('.left-rail'), right:q('.right-rail'), overflowX:document.documentElement.scrollWidth>innerWidth||document.body.scrollWidth>innerWidth, overflowY:document.documentElement.scrollHeight>innerHeight};
  })()`);
}
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1024, height: 768, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1300);
await click('[data-action="open-solo"]');
await waitFor('[data-action="start-solo"]');
await click('[data-action="start-solo"]');
await waitFor('.game-screen', 12000);
await delay(1000);
const results = {};
for (const [w, h, name] of [[1024, 768, '1024x768'], [1024, 600, '1024x600'], [1366, 600, '1366x600'], [1280, 650, '1280x650'], [640, 360, '640x360'], [768, 1024, '768x1024'], [390, 844, '390x844'], [2560, 1440, '2560x1440']]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 900, screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
  await delay(700);
  results[name] = await metrics(name);
  await shot(`adapt-${name}.png`);
}
await send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
await delay(500);
await evaluate(`(() => { const el=document.querySelector('.game-screen'); if(el) el.style.setProperty('--font-scale','1.25'); })()`);
await delay(500);
const fontScale = await evaluate(`(() => {
  const card=document.querySelector('.shop-card'); const info=card?.querySelector('.shop-info'); const title=info?.querySelector('b');
  const cr=card?.getBoundingClientRect(); const ir=info?.getBoundingClientRect(); const tr=title?.getBoundingClientRect();
  return { cardH:cr?.height||0, infoH:ir?.height||0, titleBottom:tr?.bottom||0, cardBottom:cr?.bottom||0, overflow:tr? tr.bottom>cr.bottom+1:false, bodyW:document.body.scrollWidth, bodyH:document.body.scrollHeight };
})()`);
await shot('adapt-font-125.png');
console.log(JSON.stringify({ results, fontScale, errors }, null, 2));
ws.close(); edge.kill(); process.exit(0);
