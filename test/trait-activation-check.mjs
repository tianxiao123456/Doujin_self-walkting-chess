// 开发期：验证羁绊点亮动画——首亮 just-activated / 升档 just-tiered / 不重播。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9372;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-trait-${Date.now()}`);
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

// 买牌 + 自动布阵，直到棋盘上出现至少一个激活羁绊。
for (let i = 0; i < 8; i += 1) {
  const has = await evaluate(`Boolean(window.__jiangding?.state?.you?.traits?.some((t) => t.active))`);
  if (has) break;
  await click('.shop-card[data-action="buy"]');
  await delay(360);
  await click('[data-action="auto-arrange"]');
  await delay(520);
}
const activeInfo = await evaluate(`(() => {
  const t = (window.__jiangding?.state?.you?.traits || []).find((x) => x.active);
  if (!t) return null;
  return { id: t.id, level: (t.thresholds || []).filter((th) => th <= t.count).length };
})()`);
if (!activeInfo) throw new Error('no active trait after buying/placing');

const probe = () => evaluate(`(() => {
  const pick = (sel, pseudo) => { const el = document.querySelector(sel); return el ? getComputedStyle(el, pseudo || null).animationName : null; };
  return {
    rowClass: document.querySelector('.trait-row')?.className || '',
    justActivated: pick('.trait-row.just-activated'),
    glyph: pick('.trait-row.just-activated .trait-glyph'),
    glyphRing: pick('.trait-row.just-activated .trait-glyph', '::after'),
    glyphHalo: pick('.trait-row.just-activated .trait-glyph', '::before'),
    rowSweep: pick('.trait-row.just-activated', '::after'),
    nameGlow: pick('.trait-row.just-activated .trait-name-row b'),
    countBump: pick('.trait-row.just-activated .trait-name-row span'),
    pip: pick('.trait-row.just-activated .trait-pips i.lit'),
    tieredRow: pick('.trait-row.just-tiered'),
    tieredGlyph: pick('.trait-row.just-tiered .trait-glyph'),
    stored: window.__jiangding.lastTraitLevels instanceof Map ? [...window.__jiangding.lastTraitLevels] : null,
  };
})()`);

// —— 首亮路径：把上一帧档位注入为 0 → renderGame 后该行应带 just-activated。
await evaluate(`window.__jiangding.lastTraitLevels = new Map([${JSON.stringify([activeInfo.id, 0])}])`);
await evaluate(`window.__jiangding.renderGame()`);
await delay(80);
const ignited = await probe();
if (!ignited.rowClass.includes('just-activated')) fail(`just-activated class missing: ${ignited.rowClass}`);
if (ignited.justActivated !== 'trait-row-ignite') fail(`row ignite animation missing, got ${ignited.justActivated}`);
if (ignited.glyph !== 'trait-glyph-ignite') fail(`glyph ignite missing, got ${ignited.glyph}`);
if (ignited.glyphRing !== 'trait-glyph-ring') fail(`glyph ring missing, got ${ignited.glyphRing}`);
if (ignited.glyphHalo !== 'trait-glyph-halo') fail(`glyph halo missing, got ${ignited.glyphHalo}`);
if (ignited.rowSweep !== 'trait-row-sweep') fail(`row sweep missing, got ${ignited.rowSweep}`);
if (ignited.nameGlow !== 'trait-name-glow') fail(`name glow missing, got ${ignited.nameGlow}`);
if (ignited.countBump !== 'trait-count-bump') fail(`count bump missing, got ${ignited.countBump}`);
if (ignited.pip !== 'trait-pip-ignite') fail(`pip ignite missing, got ${ignited.pip}`);

// —— 升档路径：注入 level-1（≥1）→ 应带 just-tiered（仅当该羁绊 level ≥ 2）。
if (activeInfo.level >= 2) {
  await evaluate(`window.__jiangding.lastTraitLevels = new Map([${JSON.stringify([activeInfo.id, activeInfo.level - 1])}])`);
  await evaluate(`window.__jiangding.renderGame()`);
  await delay(80);
  const tiered = await probe();
  if (!tiered.rowClass.includes('just-tiered')) fail(`just-tiered class missing: ${tiered.rowClass}`);
  if (tiered.tieredGlyph !== 'trait-glyph-ignite') fail(`tiered glyph animation missing, got ${tiered.tieredGlyph}`);
}

// —— 不重播：lastTraitLevels 已随上次渲染更新，再渲染一次应无点亮类。
await evaluate(`window.__jiangding.renderGame()`);
await delay(80);
const settled = await probe();
if (settled.rowClass.includes('just-activated') || settled.rowClass.includes('just-tiered')) fail(`activation replayed on rerender: ${settled.rowClass}`);
if (!settled.stored) fail('lastTraitLevels not persisted as Map');

if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log(JSON.stringify({ ok: true, activeTrait: activeInfo, stored: settled.stored, errors }, null, 2));
console.log('TRAIT ACTIVATION PASS');
ws.close();
edge.kill();

function fail(msg) {
  throw new Error(msg);
}
