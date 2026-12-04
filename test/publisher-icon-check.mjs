// Dev check: new game icon (favicon markers) + publisher 天晓 placement
// (title footer + settings about row + meta tags).
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9404;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-brand-${Date.now()}`);
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1280,720', 'about:blank'], { stdio: 'ignore' });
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
async function waitFor(expression, timeout = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return true;
    await delay(160);
  }
  return false;
}
async function click(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`missing ${selector}`);
  await delay(260);
}
const fail = (msg) => { throw new Error(msg); };

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1200);

// favicon：新图标标记（黄铜环渐变 / 太阳 / 豌豆渐变 / 512 视口）。
const fav = await (await fetch('http://127.0.0.1:3000/favicon.svg')).text();
const faviconOk = fav.includes('viewBox="0 0 512 512"') && fav.includes('#e8961f') && fav.includes('#6bd348') && fav.includes('#cfa452');

// meta 署名。
const meta = await evaluate(`({ author: document.querySelector('meta[name="author"]')?.content || null, publisher: document.querySelector('meta[name="publisher"]')?.content || null })`);

// 开始界面页脚署名。
const titleLine = await evaluate(`[...document.querySelectorAll('.title-footer .publisher-line')].map((el) => el.textContent.trim()).join('|')`);

// 设置弹窗署名。
await click('[data-action="open-settings"]');
if (!(await waitFor(`Boolean(document.querySelector('.settings-bottom .publisher-line'))`))) fail('settings publisher line missing');
const settingsLine = await evaluate(`document.querySelector('.settings-bottom .publisher-line')?.textContent?.trim()`);
await click('[data-action="close-modal"]');

console.log(JSON.stringify({ faviconOk, meta, titleLine, settingsLine, errors }, null, 2));
if (!faviconOk) fail('favicon missing new icon markers');
if (meta.author !== '天晓' || meta.publisher !== '天晓') fail(`meta author/publisher wrong: ${JSON.stringify(meta)}`);
if (!titleLine.includes('天晓')) fail(`title footer missing publisher, got ${titleLine}`);
if (!settingsLine.includes('天晓')) fail(`settings missing publisher, got ${settingsLine}`);
if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log('PUBLISHER ICON PASS');
ws.close();
edge.kill();
