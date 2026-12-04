// 浮层连续性：从悬停锚点展开、条目 25ms 错峰淡入、移出收回、Reduce Motion 降级。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9770;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-tooltipmotion-${Date.now()}`);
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
await delay(500);

// 等待视口内出现可悬停的商店卡（快照可能稍晚补上商店）。
const cardReady = await waitFor(`(() => [...document.querySelectorAll('.game-screen .shop-card[data-tip-unit]')].some((c) => { const r = c.getBoundingClientRect(); return r.width > 30 && r.top > 0 && r.bottom < innerHeight && r.left >= 0 && r.right <= innerWidth; }))()`, 12000);
if (!cardReady) fail('no visible shop card to hover');

// 悬停第一张商店卡（带 data-tip-unit）
const hoverPoint = await evaluate(`(() => {
  // 只在视口内的可见商店卡上悬停，避免匹配到其它屏幕/离屏副本。
  const cards = [...document.querySelectorAll('.game-screen .shop-card[data-tip-unit]')];
  const el = cards.find((c) => {
    const r = c.getBoundingClientRect();
    return r.width > 30 && r.top > 0 && r.bottom < innerHeight && r.left >= 0 && r.right <= innerWidth;
  });
  if (!el) return null;
  el.setAttribute('data-test-tip', '1');
  const r = el.getBoundingClientRect();
  const x = Math.round(r.left + r.width / 2);
  const y = Math.round(r.top + r.height / 2);
  el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: x, clientY: y, pointerType: 'mouse' }));
  return { x, y };
})()`);
if (!hoverPoint) fail('shop card with tooltip data missing');
await delay(70);
const opening = await evaluate(`(() => {
  const tip = document.querySelector('.unit-tooltip-card');
  if (!tip) return null;
  const ms = tip.getAnimations();
  const frames = ms.flatMap((a) => (a.effect?.getKeyframes?.() || []));
  return {
    animations: ms.length,
    durations: ms.map((a) => Math.round(a.effect?.getTiming?.().duration || 0)),
    transformFrames: frames.filter((k) => k.transform && k.transform !== 'none').length,
    childAnims: tip.getAnimations({ subtree: true }).length,
  };
})()`);
if (!opening) fail('tooltip did not open');
if (!opening.animations) fail('tooltip open should animate (WAAPI)');
if (!opening.transformFrames) fail('tooltip open should carry an anchor transform');
if (opening.childAnims <= opening.animations) fail('tooltip content should stagger in');
const settledOk = await waitFor(`(() => {
  const tip = document.querySelector('.unit-tooltip-card');
  if (!tip) return false;
  const r = tip.getBoundingClientRect();
  const anims = tip.getAnimations();
  const allDone = anims.every((a) => a.playState === 'finished' || (a.currentTime || 0) >= (a.effect?.getTiming?.().duration || 0));
  return allDone && Number(getComputedStyle(tip).opacity) > 0.99 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
})()`, 1800);
if (!settledOk) {
  const diag = await evaluate(`(() => { const tip = document.querySelector('.unit-tooltip-card'); if (!tip) return null; const r = tip.getBoundingClientRect(); const cs = getComputedStyle(tip); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), opacity: cs.opacity, anims: tip.getAnimations().map((a) => ({ state: a.playState, t: Math.round(a.currentTime || 0) })) }; })()`);
  fail(`tooltip did not settle: ${JSON.stringify(diag)}`);
}
const settled = await evaluate(`(() => {
  const tip = document.querySelector('.unit-tooltip-card');
  if (!tip) return null;
  const r = tip.getBoundingClientRect();
  const cs = getComputedStyle(tip);
  return {
    inViewport: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
    opacity: cs.opacity,
    left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom),
    cssLeft: cs.left, cssTop: cs.top, transform: cs.transform,
  };
})()`);
if (!settled.inViewport) fail(`tooltip should settle inside viewport: ${JSON.stringify({ settled, vw: 1440, vh: 900 })}`);
if (Number(settled.opacity) < 0.99) fail(`tooltip opacity should settle at 1, got ${settled.opacity}`);

// 指针移动时继续跟随（保持同一个节点）
await evaluate(`document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 620, clientY: 420, pointerType: 'mouse' }))`);
await delay(80);
const followed = await evaluate(`(() => {
  const tip = document.querySelector('.unit-tooltip-card');
  return { exists: Boolean(tip), left: tip ? Math.round(tip.getBoundingClientRect().left) : null, count: document.querySelectorAll('.unit-tooltip-card').length };
})()`);
if (!followed.exists || followed.count !== 1) fail('tooltip should follow pointer without duplicating');

// 移出：先播放收回动画，再移除
await evaluate(`(() => {
  const el = document.querySelector('[data-test-tip="1"]') || document.querySelector('.game-screen .shop-card[data-tip-unit]');
  el.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body, pointerType: 'mouse' }));
  return true;
})()`);
await delay(60);
const closing = await evaluate(`Boolean(document.querySelector('.unit-tooltip-card'))`);
if (!closing) fail('tooltip should remain while close animation runs');
const removed = await waitFor(`!document.querySelector('.unit-tooltip-card')`, 2000);
if (!removed) fail('tooltip should be removed after close animation');

// Reduce Motion：只淡入淡出，无 transform
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await evaluate(`(() => {
  const el = document.querySelector('[data-test-tip="1"]') || document.querySelector('.game-screen .shop-card[data-tip-unit]');
  const r = el.getBoundingClientRect();
  el.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2), pointerType: 'mouse' }));
  return true;
})()`);
await delay(50);
const reduced = await evaluate(`(() => {
  const tip = document.querySelector('.unit-tooltip-card');
  if (!tip) return null;
  const ms = tip.getAnimations();
  const frames = ms.flatMap((a) => (a.effect?.getKeyframes?.() || []));
  return {
    durations: ms.map((a) => Math.round(a.effect?.getTiming?.().duration || 0)),
    hasTransform: frames.some((k) => k.transform && k.transform !== 'none'),
  };
})()`);
if (!reduced) fail('reduced-motion tooltip missing');
if (reduced.hasTransform) fail('reduced motion tooltip should not move/scale');
if (!reduced.durations.every((d) => d <= 130)) fail(`reduced motion tooltip durations ~120ms expected, got ${reduced.durations}`);
await evaluate(`(() => { const el = document.querySelector('[data-test-tip="1"]') || document.querySelector('.game-screen .shop-card[data-tip-unit]'); el.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, relatedTarget: document.body, pointerType: 'mouse' })); return true; })()`);
const reducedRemoved = await waitFor(`!document.querySelector('.unit-tooltip-card')`, 1200);
if (!reducedRemoved) fail('reduced-motion tooltip should close quickly');

if (errors.length) fail(`page errors: ${errors.slice(0, 2).join(' | ')}`);
console.log(JSON.stringify({ opening, settled, followed, reduced }, null, 1));
console.log('TOOLTIP CONTINUITY PASS');
ws.close();
edge.kill();
process.exit(0);
