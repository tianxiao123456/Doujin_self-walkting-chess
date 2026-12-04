// 开发期：验证商店上阵高亮、锁商店按钮与金属棋盘。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9347;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-shop-ui-${Date.now()}`);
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
async function waitFor(sel, timeout = 12000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(sel)}))`)) return true; await delay(160); } return false; }
async function click(sel) { const ok = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true; })()`); if (!ok) throw new Error(`missing ${sel}`); await delay(300); }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); await fs.writeFile(path.join(SHOTS, name), Buffer.from(r.data, 'base64')); }
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1400);
await click('[data-action="open-solo"]');
await waitFor('[data-action="start-solo"]');
await click('[data-action="start-solo"]');
await waitFor('.game-screen', 12000);
await delay(700);
await click('.shop-card[data-action="buy"]');
await delay(500);
await evaluate(`(() => { const u=document.querySelector('.bench-slot .unit-token'); if(u) u.click(); document.querySelector('.own-cell[data-index="10"]')?.click(); })()`);
await delay(600);
const boardUnit = await evaluate(`Object.values(window.__jiangding.state.you.boardMap || {})[0]?.unitId || ''`);
// 人为在同一商店放入一张同弈子卡，验证高亮样式。
const highlight = await evaluate(`(() => {
  const app = window.__jiangding;
  const shop = app.state.you.shop || [];
  shop[0] = { unitId: ${JSON.stringify('PLACEHOLDER')} };
  app.renderGame();
  const card = document.querySelector('.shop-card.is-on-board');
  return { boardUnit: ${JSON.stringify('PLACEHOLDER')}, card: Boolean(card), badge: card?.querySelector('.shop-on-board')?.textContent || '' };
})()`.replaceAll('PLACEHOLDER', boardUnit));
await delay(300);
await shot('shop-onboard-highlight.png');
// 锁商店按钮。
await click('[data-action="toggle-shop-lock"]');
await delay(650);
const lock = await evaluate(`({ state: window.__jiangding.state.you.shopLocked, active: document.querySelector('.shop-lock-button')?.classList.contains('is-active'), ribbon: document.querySelector('.shop-locked-ribbon')?.textContent || '' })`);
await shot('shop-locked.png');
// 棋盘金属质感截图。
await evaluate(`(() => { const app=window.__jiangding; app.lastStandings = new Map(); app.renderGame(); })()`);
await delay(300);
await shot('metallic-board.png');
console.log(JSON.stringify({ boardUnit, highlight, lock, errors }, null, 2));
ws.close(); edge.kill(); process.exit(0);
