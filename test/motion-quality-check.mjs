// 开发期：验证画质三档（性能 2D / 标准 3D / 高画质 抗锯齿+材质+拉丝）。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9360;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-quality-${Date.now()}`);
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
  await delay(240);
}
async function setQuality(mode) {
  await click('[data-action="open-settings"]');
  if (!(await waitFor(`Boolean(document.querySelector('[data-action="set-motion-quality"][data-motion-quality="${mode}"]'))`))) throw new Error('motion quality buttons missing');
  await click(`[data-action="set-motion-quality"][data-motion-quality="${mode}"]`);
  await click('[data-action="close-modal"]');
  await delay(160);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false, screenOrientation: { type: 'landscapePrimary', angle: 0 } });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1100);
await click('[data-action="open-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) throw new Error('solo start missing');
await click('[data-action="start-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('.game-screen'))`, 12000))) throw new Error('game screen missing');
await click('[data-action="auto-arrange"]');
if (!(await waitFor(`Boolean(document.querySelector('.board-cell.own-cell .unit-token'))`, 6000))) {
  await click('.shop-card[data-action="buy"]');
  await delay(500);
  await click('[data-action="auto-arrange"]');
  if (!(await waitFor(`Boolean(document.querySelector('.board-cell.own-cell .unit-token'))`, 6000))) throw new Error('no board token for quality probe');
}
await delay(300);

const probe = () => evaluate(`(() => {
  const token = document.querySelector('.board-cell.own-cell .unit-token');
  const topbar = document.querySelector('.game-topbar');
  const board = document.querySelector('.board');
  return {
    dataset: document.body.dataset.motionQuality || null,
    tokenTransform: token ? getComputedStyle(token).transform : null,
    tokenFilter: token ? getComputedStyle(token).filter : null,
    topbarBackdrop: topbar ? getComputedStyle(topbar).backdropFilter : null,
    topbarBackground: topbar ? getComputedStyle(topbar).backgroundImage : '',
    boardBackground: board ? getComputedStyle(board).backgroundImage : '',
    stored: window.__jiangding?.settings?.motionQuality || null,
    buttonsActive: [...document.querySelectorAll('[data-motion-quality].is-active')].map((el) => el.dataset.motionQuality),
  };
})()`);

const results = {};
results.standard = await probe();
if (results.standard.dataset !== 'standard') throw new Error(`default quality should be standard, got ${results.standard.dataset}`);
if (!/matrix/.test(results.standard.tokenTransform || '')) throw new Error(`standard token should stay 3D matrix, got ${results.standard.tokenTransform}`);

// 切档后 token 存在 0.28s 的压平过渡，轮询等待落定再断言。
const until = async (fn, timeout = 1600) => {
  const start = Date.now();
  let v = await probe();
  while (Date.now() - start < timeout) {
    if (fn(v)) return v;
    await delay(120);
    v = await probe();
  }
  return v;
};

await setQuality('performance');
results.performance = await until((r) => r.tokenTransform === 'none');
if (results.performance.dataset !== 'performance') throw new Error('performance dataset not applied');
if (results.performance.tokenTransform !== 'none') throw new Error(`performance token should flatten to none, got ${results.performance.tokenTransform}`);
if (results.performance.topbarBackdrop !== 'none') throw new Error(`performance should drop backdrop-filter, got ${results.performance.topbarBackdrop}`);

await setQuality('ultra');
results.ultra = await probe();
if (results.ultra.dataset !== 'ultra') throw new Error('ultra dataset not applied');
if (!/matrix/.test(results.ultra.tokenTransform || '')) throw new Error(`ultra token should be 3D matrix, got ${results.ultra.tokenTransform}`);
if (!/drop-shadow/.test(results.ultra.tokenFilter || '')) throw new Error('ultra token missing anti-aliasing drop-shadow');
if (!results.ultra.topbarBackground.includes('repeating-linear-gradient')) throw new Error('ultra topbar missing brushed metal');
if (!results.ultra.boardBackground.includes('data:image/svg')) throw new Error('ultra board missing theme material noise');

await setQuality('standard');
results.restored = await until((r) => /matrix/.test(r.tokenTransform || ''));
if (results.restored.dataset !== 'standard' || results.restored.stored !== 'standard') throw new Error('standard not restored/persisted');
if (!/matrix/.test(results.restored.tokenTransform || '')) throw new Error('standard 3D not restored');

console.log(JSON.stringify({
  ok: true,
  checks: {
    standardMatrix: /matrix/.test(results.standard.tokenTransform || ''),
    performanceFlat: results.performance.tokenTransform === 'none' && results.performance.topbarBackdrop === 'none',
    ultraAntiAlias: /drop-shadow/.test(results.ultra.tokenFilter || ''),
    ultraBrushedMetal: results.ultra.topbarBackground.includes('repeating-linear-gradient'),
    ultraThemeMaterial: results.ultra.boardBackground.includes('data:image/svg'),
    persisted: results.restored.stored,
  },
  errors,
}, null, 2));
ws.close();
edge.kill();
