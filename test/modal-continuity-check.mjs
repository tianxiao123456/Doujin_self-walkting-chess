// 弹窗连续性：从触发元素展开/收回、内容错峰淡入、焦点归还、Reduce Motion 降级。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9760;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-modalmotion-${Date.now()}`);
const fail = (msg) => { throw new Error(msg); };

const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });
let page;
for (let i = 0; i < 40 && !page; i += 1) {
  try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); page = list.find((t) => t.type === 'page'); } catch {}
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
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};
const click = async (selector) => {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`missing ${selector}`);
};
const waitFor = async (expression, timeout = 12000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return true;
    await delay(160);
  }
  return false;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
if (!(await waitFor(`Boolean(document.querySelector('[data-action="open-settings"]'))`, 15000))) fail('title screen not ready');

// —— 1) 打开：面板从触发按钮位置展开（transform 动画），不透明；焦点进入弹窗 ——
await click('[data-action="open-settings"]');
await delay(60);
const opening = await evaluate(`(() => {
  const panel = document.querySelector('.modal-panel');
  if (!panel) return null;
  const ms = panel.getAnimations();
  const keyframes = ms.flatMap((a) => (a.effect?.getKeyframes?.() || []));
  const transformFrames = keyframes.filter((k) => k.transform && k.transform !== 'none');
  const rect = panel.getBoundingClientRect();
  return {
    animations: ms.length,
    durations: ms.map((a) => Math.round(a.effect?.getTiming?.().duration || 0)),
    transformFrames: transformFrames.length,
    opacityStart: keyframes.length ? keyframes[0].opacity : null,
  };
})()`);
if (!opening) fail('settings panel missing right after open');
if (!opening.animations) fail('modal open should animate (WAAPI)');
if (!opening.transformFrames) fail('modal open should carry a transform (expand from trigger)');
await delay(320);
const focused = await evaluate(`(() => {
  const active = document.activeElement;
  const panel = document.querySelector('.modal-panel');
  const input = panel?.querySelector('input:not([type="checkbox"]):not([type="range"])');
  const rect = panel ? panel.getBoundingClientRect() : null;
  return {
    inside: Boolean(panel && active && panel.contains(active)),
    inputFocused: Boolean(input && input === active),
    inViewport: Boolean(rect && rect.left >= -2 && rect.top >= -2 && rect.right <= innerWidth + 2 && rect.bottom <= innerHeight + 2),
  };
})()`);
if (!focused.inside) fail('focus should move into opened dialog');
if (!focused.inViewport) fail('modal panel should end inside viewport');

// —— 2) 关闭：面板收回动画结束后才移除，焦点回到触发按钮 ——
await click('[data-action="close-modal"]');
await delay(80);
const closing = await evaluate(`(() => {
  const panel = document.querySelector('.modal-panel');
  if (!panel) return { alive: false };
  return { alive: true, animations: panel.getAnimations().length };
})()`);
if (!closing.alive) fail('modal should remain visible while closing animation runs');
if (!closing.animations) fail('modal close should animate');
await delay(420);
const closed = await evaluate(`(() => ({
  removed: !document.querySelector('.modal-panel'),
  modalOpen: document.body.classList.contains('modal-open'),
  focusAction: document.activeElement?.dataset?.action || null,
}))()`);
if (!closed.removed) fail('modal should be removed after close animation');
if (closed.modalOpen) fail('body.modal-open should be cleared');
if (closed.focusAction !== 'open-settings') fail(`focus should return to trigger, got ${closed.focusAction}`);

// —— 3) Reduce Motion：只做 150ms 淡入淡出，不做位移缩放 ——
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await click('[data-action="open-settings"]');
await delay(40);
const reduced = await evaluate(`(() => {
  const panel = document.querySelector('.modal-panel');
  if (!panel) return null;
  const ms = panel.getAnimations();
  const frames = ms.flatMap((a) => (a.effect?.getKeyframes?.() || []));
  return {
    durations: ms.map((a) => Math.round(a.effect?.getTiming?.().duration || 0)),
    hasTransform: frames.some((k) => k.transform && k.transform !== 'none'),
  };
})()`);
if (!reduced) fail('reduced-motion modal missing');
if (reduced.hasTransform) fail('reduced motion should not move/scale the modal');
if (!reduced.durations.every((d) => d <= 160)) fail(`reduced motion durations should be ~150ms, got ${reduced.durations}`);
await click('[data-action="close-modal"]');
await delay(260);
const reducedClosed = await evaluate(`!document.querySelector('.modal-panel')`);
if (!reducedClosed) fail('reduced-motion modal should close quickly');

if (errors.length) fail(`page errors: ${errors.slice(0, 2).join(' | ')}`);
console.log(JSON.stringify({ opening, focused, closing, closed, reduced }, null, 1));
console.log('MODAL CONTINUITY PASS');
ws.close();
edge.kill();
process.exit(0);
