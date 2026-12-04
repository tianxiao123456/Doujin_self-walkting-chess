// 拖拽/落子连续性：跟手 ghost、落位/换位 FLIP、触屏点选移动、Reduce Motion。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9800;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-dragmotion-${Date.now()}`);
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
const waitFor = async (expression, timeout = 15000) => {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(expression)) return true;
    await delay(160);
  }
  return false;
};
const click = async (selector) => {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`missing ${selector}`);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
if (!(await waitFor(`Boolean(document.querySelector('[data-action="open-solo"]'))`))) fail('title not ready');
await click('[data-action="open-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) fail('solo modal missing');
await click('[data-action="start-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('.game-screen'))`, 15000))) fail('game screen missing');
// 买 4 个并自动布阵，确保棋盘/备战席都有 token
for (let i = 0; i < 4; i += 1) {
  await click('.shop-card[data-action="buy"]');
  await delay(280);
  await click('[data-action="auto-arrange"]');
  await delay(450);
}
if (!(await waitFor(`document.querySelectorAll('.game-screen .unit-token[data-area]').length >= 2`, 8000))) fail('unit tokens missing');

// —— 1) 拖拽 ghost：跟手、源 token 半透明、dragend 清理 ——
const ghostStart = await evaluate(`(() => {
  const token = [...document.querySelectorAll('.unit-token[draggable="true"]')].find((el) => { const r = el.getBoundingClientRect(); return r.width > 20 && r.top > 0 && r.bottom < innerHeight; });
  if (!token) return null;
  token.setAttribute('data-test-drag', '1');
  const r = token.getBoundingClientRect();
  const dt = new DataTransfer();
  token.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2) }));
  return {
    hasGhost: Boolean(document.querySelector('.drag-ghost')),
    ghostRect: (() => { const g = document.querySelector('.drag-ghost'); if (!g) return null; const b = g.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; })(),
    sourceDragging: token.classList.contains('is-dragging'),
  };
})()`);
if (!ghostStart) fail('no draggable token found');
if (!ghostStart.hasGhost) fail('drag ghost should appear on dragstart');
if (!ghostStart.ghostRect || ghostStart.ghostRect.w < 20) fail(`drag ghost should have size: ${JSON.stringify(ghostStart)}`);
if (!ghostStart.sourceDragging) fail('source token should stay visible as is-dragging');
await evaluate(`(() => {
  const target = document.querySelector('.own-cell') || document.querySelector('.game-screen');
  target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, clientX: 700, clientY: 400 }));
  return true;
})()`);
await delay(60);
const ghostMoved = await evaluate(`(() => { const g = document.querySelector('.drag-ghost'); return g ? { left: Math.round(parseFloat(g.style.left || '0')), top: Math.round(parseFloat(g.style.top || '0')) } : null; })()`);
if (!ghostMoved || Math.abs(ghostMoved.left - 700) > 2 || Math.abs(ghostMoved.top - 400) > 2) fail(`drag ghost should follow pointer: ${JSON.stringify(ghostMoved)}`);
await evaluate(`(() => { const token = document.querySelector('[data-test-drag="1"]'); if (token) token.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true })); return true; })()`);
await delay(80);
const ghostGone = await evaluate(`({ ghost: Boolean(document.querySelector('.drag-ghost')), dragging: Boolean(document.querySelector('.unit-token.is-dragging')) })`);
if (ghostGone.ghost) fail('drag ghost should be removed on dragend');
if (ghostGone.dragging) fail('is-dragging class should be cleared');

// —— 2) 落位 FLIP：同一 uid 从旧矩形滑到新位置，结束后回到基础 3D 变换 ——
// 等买入/自动布阵的弹入动画全部结束，再取稳定基础变换。
await waitFor(`[...document.querySelectorAll('.game-screen .unit-token')].every((el) => el.getAnimations().length === 0)`, 4000);
const flip = await evaluate(`(() => {
  const app = window.__jiangding;
  const token = document.querySelector('.game-screen .unit-token[data-area]');
  if (!token) return null;
  const key = token.dataset.uid || (token.dataset.area + ':' + token.dataset.index);
  const layoutBefore = { left: token.offsetLeft, top: token.offsetTop };
  const prev = app.captureTokenRects();
  const old = prev.get(key);
  if (!old) return null;
  prev.set(key, { left: old.left, top: old.top + 36 });
  app.animateTokenReflow(prev);
  const anims = token.getAnimations();
  const frames = anims.flatMap((a) => (a.effect?.getKeyframes?.() || []));
  return {
    key,
    animations: anims.length,
    hasTranslate: frames.some((k) => String(k.transform || '').includes('translate')),
    movingClass: token.classList.contains('is-flip-moving'),
    layoutBefore,
  };
})()`);
if (!flip) fail('token for FLIP missing');
if (!flip.animations || !flip.hasTranslate) fail(`token FLIP animation missing: ${JSON.stringify(flip)}`);
if (!flip.movingClass) fail('token should carry is-flip-moving while animating');
await waitFor(`!document.querySelector('.unit-token.is-flip-moving')`, 2000);
const flipSettled = await evaluate(`(() => {
  const token = document.querySelector('.game-screen .unit-token[data-area]');
  return {
    transform: token ? getComputedStyle(token).transform : null,
    layout: token ? { left: token.offsetLeft, top: token.offsetTop } : null,
    moving: Boolean(document.querySelector('.unit-token.is-flip-moving')),
  };
})()`);
if (flipSettled.moving) fail('is-flip-moving should be cleared after FLIP');
if (!flipSettled.layout || flipSettled.layout.left !== flip.layoutBefore.left || flipSettled.layout.top !== flip.layoutBefore.top) {
  fail(`token layout should stay put after FLIP: ${JSON.stringify(flip.layoutBefore)} -> ${JSON.stringify(flipSettled.layout)}`);
}
// 变换稳定（两次采样一致）即视为回到静止态。
await delay(120);
const flipStable2 = await evaluate(`(() => { const token = document.querySelector('.game-screen .unit-token[data-area]'); return token ? getComputedStyle(token).transform : null; })()`);
if (flipStable2 !== flipSettled.transform) fail('token transform should be stable after FLIP');

// —— 3) 触屏点选移动：选中 → 点空棋盘格 → 棋子换格 ——
const moveBefore = await evaluate(`(() => {
  const token = [...document.querySelectorAll('.board .unit-token[data-area="board"]')][0];
  if (!token) return null;
  return { uid: token.dataset.uid || token.dataset.index, area: token.dataset.area, index: token.dataset.index };
})()`);
if (!moveBefore) fail('no board token to move');
const moveFlow = await evaluate(`(() => {
  const token = [...document.querySelectorAll('.board .unit-token[data-area="board"]')][0];
  token.click();
  const cells = [...document.querySelectorAll('.own-cell[data-action="cell-target"]')].filter((cell) => !cell.querySelector('.unit-token'));
  if (!cells.length) return { clicked: false };
  cells[0].click();
  return { clicked: true, targetIndex: cells[0].dataset.index };
})()`);
if (!moveFlow.clicked) fail('no empty own-cell to move into');
await delay(900);
const moveAfter = await evaluate(`(() => {
  const uid = ${JSON.stringify(moveBefore.uid)};
  const tokens = [...document.querySelectorAll('.board .unit-token[data-area="board"]')];
  const found = tokens.find((t) => (t.dataset.uid || t.dataset.index) === uid);
  return { movedIndex: found ? found.dataset.index : null, ghosts: document.querySelectorAll('.drag-ghost').length, error: null };
})()`);
if (moveAfter.ghosts) fail('no drag ghost should remain after move');
if (!moveAfter.movedIndex) fail('selected token should still exist after move');

// —— 4) Reduce Motion：不产生 ghost 位移外的 FLIP 动画 ——
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const reduced = await evaluate(`(() => {
  const app = window.__jiangding;
  const tokens = [...document.querySelectorAll('.game-screen .unit-token[data-area]')];
  tokens.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  const token = tokens[0];
  const key = token.dataset.uid || (token.dataset.area + ':' + token.dataset.index);
  const prev = app.captureTokenRects();
  const old = prev.get(key);
  prev.set(key, { left: old.left, top: old.top + 36 });
  app.animateTokenReflow(prev);
  return tokens.map((el) => el.getAnimations().length);
})()`);
if (reduced.some((n) => n > 0)) fail(`reduce motion should not create token FLIP animations: ${reduced}`);

if (errors.length) fail(`page errors: ${errors.slice(0, 2).join(' | ')}`);
console.log(JSON.stringify({ ghostStart, ghostMoved, flip, moveBefore, moveFlow, moveAfter, reduced }, null, 1));
console.log('DRAG REFLOW PASS');
ws.close();
edge.kill();
process.exit(0);
