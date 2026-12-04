// Dev check: round-interval interstitial — appears after combat→planning,
// auto-dismisses, click-to-skip works, stage pips render.
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9396;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-round-${Date.now()}`);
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
async function waitFor(expression, timeout = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return true;
    await delay(200);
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
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false, screenOrientation: { type: 'landscapePrimary', angle: 0 } });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1100);
await click('[data-action="open-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) throw new Error('solo start missing');
await click('[data-action="start-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('.game-screen'))`, 15000))) throw new Error('game screen missing');

// 空场直接准备：战斗瞬间分出胜负 → 回合间隔幕快速出现。
await click('[data-action="ready"]');

// —— 第一回合：间隔幕应出现并自动收起。
if (!(await waitFor(`!document.getElementById('round-interval').hidden && document.querySelector('#round-interval .ri-card')`, 20000))) fail('round interval overlay did not appear');
const shown = await evaluate(`(() => {
  const root = document.getElementById('round-interval');
  const pips = [...root.querySelectorAll('.ri-pips i')];
  return {
    tone: root.querySelector('.ri-card')?.className.match(/tone-(\\w+)/)?.[1] || null,
    title: root.querySelector('.ri-title')?.textContent?.trim() || '',
    nextLabel: root.querySelector('.ri-next b')?.textContent?.trim() || '',
    pipsTotal: pips.length,
    pipNow: pips.findIndex((i) => i.classList.contains('is-now')) + 1,
    skipHint: Boolean(root.querySelector('.ri-skip')),
  };
})()`);
if (!shown.tone) fail('overlay tone class missing');
if (!/回合|清剿/.test(shown.title)) fail(`interval title unexpected: ${shown.title}`);
if (!shown.nextLabel.startsWith('进入')) fail(`next label missing: ${shown.nextLabel}`);
if (shown.pipsTotal < 5 || shown.pipNow < 1) fail(`stage pips wrong: total=${shown.pipsTotal} now=${shown.pipNow}`);
if (!shown.skipHint) fail('skip hint missing');

// 自动收起（full 档约 2.7s，留裕量 4s）。
if (!(await waitFor(`document.getElementById('round-interval').hidden === true`, 4500))) fail('overlay did not auto-dismiss');

// —— 第二回合：验证点击跳过。
await click('[data-action="ready"]');
if (!(await waitFor(`!document.getElementById('round-interval').hidden`, 25000))) fail('second interval did not appear');
await evaluate(`document.getElementById('round-interval').click()`);
await delay(150);
const dismissedByClick = await evaluate(`document.getElementById('round-interval').hidden`);
if (!dismissedByClick) fail('click-to-skip failed');

// 回到 planning 可正常再次准备（数据未被阻塞）。
const canAct = await evaluate(`(() => { const b = document.querySelector('[data-action="ready"]'); return !!b && !b.disabled; })()`);
if (!canAct) fail('ready button unavailable after interval');

if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log(JSON.stringify({ ok: true, shown, dismissedByClick, canAct, errors }, null, 2));
console.log('ROUND INTERVAL PASS');
ws.close();
edge.kill();
