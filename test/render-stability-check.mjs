// 开发期：验证渲染稳定性——快照重渲染不重播挂载动画，条件动画不受影响。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9370;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-stable-${Date.now()}`);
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

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false, screenOrientation: { type: 'landscapePrimary', angle: 0 } });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1100);
await click('[data-action="open-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) throw new Error('solo start missing');
await click('[data-action="start-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('.game-screen .traits-panel'))`, 12000))) throw new Error('game screen missing');
await delay(400);

// —— 真实路径冒烟：手动触发一次快照渲染（与 SSE 同路径），enter 应为 0，面板无入场动画。
await evaluate(`window.__jiangding.renderGame()`);
await delay(120);
const afterRerender = await evaluate(`(() => {
  const screen = document.querySelector('.screen');
  const pick = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).animationName : null; };
  return {
    enter: screen?.dataset.enter ?? null,
    panel: pick('.traits-panel'),
    shopCard: pick('.shop-card'),
    inspector: pick('.unit-inspector'),
    readyButton: pick('.dock-ready .ready-button'),
    hasSchedule: typeof window.__jiangding.scheduleGameRender === 'function',
  };
})()`);

// —— 条件动画豁免：value-pop / xp-gain 在刷新帧仍应生效。
await evaluate(`(() => { document.querySelector('.sun-bank b')?.classList.add('value-pop'); document.querySelector('.xp-track')?.classList.add('is-gain'); })()`);
await delay(60);
const conditional = await evaluate(`(() => {
  const pick = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).animationName : null; };
  return { valuePop: pick('.sun-bank b.value-pop'), xpGain: pick('.xp-track.is-gain i') };
})()`);

// —— 入场帧豁免：enter=1 时挂载动画恢复播放。
await evaluate(`document.querySelector('.screen').dataset.enter = '1'`);
await delay(60);
const entrance = await evaluate(`(() => {
  const pick = (sel) => { const el = document.querySelector(sel); return el ? getComputedStyle(el).animationName : null; };
  return { panel: pick('.traits-panel'), shopCard: pick('.shop-card'), readyButton: pick('.dock-ready .ready-button') };
})()`);

console.log(JSON.stringify({ afterRerender, conditional, entrance, errors }, null, 2));

const fail = (msg) => { throw new Error(msg); };
if (afterRerender.enter !== '0') fail(`rerender enter should be 0, got ${afterRerender.enter}`);
if (afterRerender.panel !== 'none') fail(`panel animation should be muted on rerender, got ${afterRerender.panel}`);
if (afterRerender.shopCard !== 'none') fail(`shop card animation should be muted on rerender, got ${afterRerender.shopCard}`);
if (afterRerender.inspector !== null && afterRerender.inspector !== 'none') fail(`inspector animation should be muted, got ${afterRerender.inspector}`);
if (afterRerender.readyButton !== 'none') fail(`ready breathe should be muted on rerender, got ${afterRerender.readyButton}`);
if (afterRerender.hasSchedule !== true) fail('scheduleGameRender missing');
if (!/pop/.test(conditional.valuePop || '')) fail(`value-pop should stay, got ${conditional.valuePop}`);
if (conditional.xpGain !== 'xp-gain') fail(`xp-gain should stay, got ${conditional.xpGain}`);
if (entrance.panel !== 'art-rise') fail(`entrance panel should replay art-rise, got ${entrance.panel}`);
if (entrance.shopCard !== 'shop-card-3d-in') fail(`entrance shop card should replay, got ${entrance.shopCard}`);
if (entrance.readyButton === 'none' || !entrance.readyButton) fail(`entrance ready breathe should replay, got ${entrance.readyButton}`);
if (errors.length) fail(`page errors: ${errors.join(' | ')}`);

console.log('RENDER STABILITY PASS');
ws.close();
edge.kill();
