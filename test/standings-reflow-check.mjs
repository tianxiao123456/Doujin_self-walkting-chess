// 排行/名次重排连续性：旧位→新位 FLIP、新行错峰入场、连点不拖影、Reduce Motion 直接到位。
// 用固定容器里的合成行验证 FLIP 语义（避免实时对局快照重渲染干扰），再对真实对局排行做烟雾检查。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9791;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-reflow-${Date.now()}`);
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
await delay(600);

// 固定容器 + 合成排行行（data-player-id），避免对局快照重渲染干扰断言。
const SETUP = `(() => {
  const app = window.__jiangding;
  const host = document.createElement('div');
  host.id = 'reflow-fixture';
  host.style.cssText = 'position:fixed;left:40px;top:120px;z-index:9999;display:flex;flex-direction:column;gap:6px';
  for (let i = 0; i < 4; i += 1) {
    const row = document.createElement('div');
    row.className = 'standing-row';
    row.dataset.playerId = 'fx' + i;
    row.style.cssText = 'height:24px;width:160px;background:#0a110c;color:#fff;display:flex;align-items:center;padding:0 6px';
    const rank = document.createElement('span');
    rank.className = 'standing-rank';
    rank.textContent = String(i + 1);
    rank.style.cssText = 'display:inline-block;margin-right:6px';
    row.appendChild(rank);
    row.appendChild(document.createTextNode('row ' + i));
    host.appendChild(row);
  }
  document.body.appendChild(host);
  return { rows: 4 };
})()`;

const setup = await evaluate(SETUP);
if (!setup) fail('fixture setup failed');

// —— 1) FLIP：旧位偏移 40px，行从旧位滑到真实位，结束后无 transform ——
const started = await evaluate(`(() => {
  const app = window.__jiangding;
  const rows = [...document.querySelectorAll('#reflow-fixture .standing-row')];
  const prev = new Map();
  rows.forEach((el) => {
    const r = el.getBoundingClientRect();
    prev.set(el.dataset.playerId, { left: r.left, top: r.top + 40 });
  });
  app.animateRowReflow('#reflow-fixture .standing-row', prev, { duration: 320 });
  return rows.map((el) => {
    const ms = el.getAnimations();
    return { animations: ms.length, frames: ms.flatMap((a) => (a.effect?.getKeyframes?.() || [])).filter((k) => k.transform && k.transform !== 'none').length };
  });
})()`);
if (started.some((r) => !r.animations || !r.frames)) fail(`reflow animations missing: ${JSON.stringify(started)}`);
await delay(120);
const reflowSettled = await waitFor(`(() => {
  const rows = [...document.querySelectorAll('#reflow-fixture .standing-row')];
  return rows.length === 4 && rows.every((el) => getComputedStyle(el).transform === 'none');
})()`, 4000);
if (!reflowSettled) fail('reflow should settle to transform none');
const rests = await evaluate(`(() => [...document.querySelectorAll('#reflow-fixture .standing-row')].map((el) => ({ id: el.dataset.playerId, top: Math.round(el.getBoundingClientRect().top) })))()`);
// 行没有被真实重排影响：位置应为原布局位置（fixture 内固定）。
if (new Set(rests.map((r) => r.top)).size !== 4) fail(`fixture rows should rest at distinct positions: ${JSON.stringify(rests)}`);

// —— 2) 动画中再次重排：新的 FLIP 从当前视觉位接管，最终仍落到真实位 ——
const chained = await evaluate(`(() => {
  const app = window.__jiangding;
  const rows = [...document.querySelectorAll('#reflow-fixture .standing-row')];
  const prev1 = new Map(rows.map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.playerId, { left: r.left, top: r.top + 24 }]; }));
  app.animateRowReflow('#reflow-fixture .standing-row', prev1, { duration: 320 });
  return rows.length;
})()`);
if (chained !== 4) fail('fixture rows missing before chained reflow');
await delay(120);
const chainedOk = await evaluate(`(() => {
  const app = window.__jiangding;
  const rows = [...document.querySelectorAll('#reflow-fixture .standing-row')];
  const prev2 = new Map(rows.map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.playerId, { left: r.left, top: r.top + 24 }]; }));
  app.animateRowReflow('#reflow-fixture .standing-row', prev2, { duration: 320 });
  return rows.every((el) => el.getAnimations().length > 0);
})()`);
if (!chainedOk) fail('chained reflow should replace running animations');
await delay(120);
const chainedSettled = await waitFor(`[...document.querySelectorAll('#reflow-fixture .standing-row')].every((el) => getComputedStyle(el).transform === 'none')`, 4000);
if (!chainedSettled) fail('chained reflow should settle');
const chainedRests = await evaluate(`(() => [...document.querySelectorAll('#reflow-fixture .standing-row')].map((el) => ({ id: el.dataset.playerId, top: Math.round(el.getBoundingClientRect().top) })))()`);
for (const rest of rests) {
  const now = chainedRests.find((r) => r.id === rest.id);
  if (!now || Math.abs(now.top - rest.top) > 1) fail(`chained row ${rest.id} resting top changed: ${rest.top} -> ${now && now.top}`);
}

// —— 2.5) 名次数字变化：同一文本节点缩放脉冲 ——
const rankPulse = await evaluate(`(() => {
  const app = window.__jiangding;
  const rows = [...document.querySelectorAll('#reflow-fixture .standing-row')];
  const prev = app.captureRowRects('#reflow-fixture .standing-row');
  const first = rows[0].querySelector('.standing-rank');
  const second = rows[1].querySelector('.standing-rank');
  first.textContent = '2';
  second.textContent = '1';
  const parent = rows[0].parentElement;
  parent.insertBefore(rows[1], rows[0]);
  app.animateRowReflow('#reflow-fixture .standing-row', prev, { duration: 420 });
  return [...document.querySelectorAll('#reflow-fixture .standing-rank')].map((span) => {
    const ms = span.getAnimations();
    const frames = ms.flatMap((a) => (a.effect?.getKeyframes?.() || []));
    return { animations: ms.length, hasScale: frames.some((k) => String(k.transform || '').includes('scale')) };
  });
})()`);
if (rankPulse.filter((r) => r.animations && r.hasScale).length < 2) fail(`rank change should pulse the number node: ${JSON.stringify(rankPulse)}`);
await delay(300);

// —— 3) 新行错峰入场：25ms 间隔 ——
const entering = await evaluate(`(() => {
  const app = window.__jiangding;
  const host = document.createElement('div');
  host.id = 'reflow-enter-fixture';
  host.style.cssText = 'position:fixed;left:40px;top:420px;z-index:9999;display:flex;flex-direction:column;gap:6px';
  for (let i = 0; i < 3; i += 1) {
    const el = document.createElement('div');
    el.className = 'trow';
    el.style.cssText = 'height:20px;width:120px;background:#0a110c;color:#fff';
    el.textContent = 'row ' + i;
    host.appendChild(el);
  }
  document.body.appendChild(host);
  app.animateRowReflow('#reflow-enter-fixture .trow', null, { duration: 240, enter: true });
  const rows = [...host.querySelectorAll('.trow')];
  const delays = rows.map((el) => {
    const a = el.getAnimations()[0];
    return a ? Math.round(a.effect?.getTiming?.().delay || 0) : null;
  });
  const anims = rows.map((el) => el.getAnimations().length);
  host.remove();
  return { anims, delays };
})()`);
if (entering.anims.some((n) => !n)) fail('enter animation missing on new rows');
if (entering.delays[0] !== 0 || entering.delays[1] !== 25 || entering.delays[2] !== 50) fail(`enter stagger should be 25ms apart: ${entering.delays}`);

// —— 4) Reduce Motion：不产生位移动画 ——
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const reduced = await evaluate(`(() => {
  const app = window.__jiangding;
  const rows = [...document.querySelectorAll('#reflow-fixture .standing-row')];
  // 清掉前面测试留下的已完成动画，避免误判。
  rows.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
  const prev = new Map(rows.map((el) => { const r = el.getBoundingClientRect(); return [el.dataset.playerId, { left: r.left, top: r.top + 40 }]; }));
  app.animateRowReflow('#reflow-fixture .standing-row', prev, { duration: 320 });
  return rows.map((el) => el.getAnimations().length);
})()`);
if (reduced.some((n) => n > 0)) fail(`reduce motion should not create reflow animations: ${reduced}`);

// —— 5) 真实路径烟雾：全屏快照重渲染后不抛错，排行行存在 ——
await evaluate(`document.getElementById('reflow-fixture')?.remove()`);
await click('.shop-card[data-action="buy"]');
await delay(800);
const realRows = await evaluate(`document.querySelectorAll('.game-screen .standing-row').length`);
if (realRows < 2) fail(`real standings rows missing after snapshot, got ${realRows}`);
if (!(await waitFor(`window.__jiangding.captureRowRects && window.__jiangding.animateRowReflow`, 3000))) fail('reflow helpers missing');
if (errors.length) fail(`page errors: ${errors.slice(0, 2).join(' | ')}`);

console.log(JSON.stringify({ started: started, rests, entering, reduced, realRows }, null, 1));
console.log('STANDINGS REFLOW PASS');
ws.close();
edge.kill();
process.exit(0);
