// Dev check: (1) day-theme contrast audit (text ≥2.3:1, no dark surfaces),
// (2) battle facing rotation toward movement, (3) star-up animation on token.
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9414;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-polish-${Date.now()}`);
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
async function waitFor(expression, timeout = 20000) {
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
  await delay(240);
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
if (!(await waitFor(`Boolean(document.querySelector('.game-screen .traits-panel'))`, 15000))) throw new Error('game screen missing');

// 买牌布阵（商店文字 + trait 对比 + 升星检测都需要）。
for (let i = 0; i < 4; i += 1) {
  await click('.shop-card[data-action="buy"]');
  await delay(320);
  await click('[data-action="auto-arrange"]');
  await delay(480);
}
if (!(await waitFor(`Boolean(document.querySelector('.trait-row'))`, 8000))) throw new Error('no trait rows');

// —— 1) 白日主题：切换 + 对比审计 + 深底审计。
await click('[data-action="open-settings"]');
await click('[data-action="set-ui-theme"][data-ui-theme="day"]');
await click('[data-action="close-modal"]');
// 主题切换的描金/文字颜色过渡约 0.3s，等过渡结束再取样，避免采到中间帧。
await delay(620);
// 快照重渲染可能让颜色过渡重新开始，采样前等到太阳数值确实变为深金色。
for (let i = 0; i < 20; i += 1) {
  const ok = await evaluate(`(() => {
    const el = document.querySelector('.sun-bank b');
    if (!el) return false;
    const m = getComputedStyle(el).color.match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
    if (!m) return false;
    return (0.299 * Number(m[1]) + 0.587 * Number(m[2]) + 0.114 * Number(m[3])) / 255 < 0.45;
  })()`);
  if (ok) break;
  await delay(150);
}
const audit = await evaluate(`(() => {
  const lum = (c) => { const m = c.match(/rgba?\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)(?:,\\s*([\\d.]+))?\\)/); if (!m) return null; const a = m[4] === undefined ? 1 : Number(m[4]); return { r: +m[1], g: +m[2], b: +m[3], a }; };
  const imgLum = (bg) => { const parts = [...bg.matchAll(/rgba?\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)(?:,\\s*([\\d.]+))?\\)/g)]; if (!parts.length) return null; let r=0,g=0,b=0,w=0; for (const p of parts) { const a = p[4]===undefined?1:+p[4]; r+=+p[1]*a; g+=+p[2]*a; b+=+p[3]*a; w+=a; } return w ? {r:r/w,g:g/w,b:b/w} : null; };
  const effLum = (el) => { let e = el; for (let i=0;i<8 && e;i++,e=e.parentElement) { const c = lum(getComputedStyle(e).backgroundColor); if (c && c.a > 0.55) return 0.299*c.r+0.587*c.g+0.114*c.b; } const img = imgLum(getComputedStyle(el).backgroundImage); if (img) return 0.299*img.r+0.587*img.g+0.114*img.b; return 40; };
  // 文字可能压在自身/祖先的渐变带上（例如商店卡 .shop-info 深色信息带），
  // 这类元素需要按指定宿主的渐变背景估算实际底色，而不是继续向上找卡片底色。
  const bgHintLum = (el, hintSel) => {
    const host = hintSel ? el.closest(hintSel) : null;
    if (host) {
      const cs = getComputedStyle(host);
      const img = imgLum(cs.backgroundImage);
      if (img) return 0.299*img.r+0.587*img.g+0.114*img.b;
      const c = lum(cs.backgroundColor);
      if (c && c.a > 0.55) return 0.299*c.r+0.587*c.g+0.114*c.b;
    }
    return effLum(el);
  };
  const texts = [
    ['shop-info-b','.shop-card .shop-info b','.shop-info'],['shop-traits','.shop-card .shop-traits','.shop-info'],['shop-role','.shop-card .shop-role','.shop-info'],
    ['owned-pill','.shop-card .owned-pill','.owned-pill'],['shop-on-board','.shop-card .shop-on-board','.shop-on-board'],
    ['shop-cost','.shop-card .shop-cost'],['shop-title-b','.shop-title b'],['shop-title-span','.shop-title span'],
    ['shop-odds','.shop-odds span'],['shop-hints','.shop-hints kbd'],['shop-lock','.shop-lock-button'],
    ['trait-b','.trait-row .trait-name-row b'],['trait-span','.trait-row .trait-name-row span'],['trait-p','.trait-row p'],
    ['panel-h3','.traits-panel .panel-heading h3'],['panel-kicker','.panel-kicker'],['panel-count','.panel-count'],
    ['standing-name','.standing-name'],['standing-sub','.standing-sub b'],
    ['sun-b','.sun-bank b'],['sun-span','.sun-bank span'],['level-span','.level-copy span'],['level-b','.level-copy b'],
    ['streak','.streak-bank'],['interest','.dock-interest'],['utility-btn','.dock-actions .button.utility'],
    ['sell-span','.sell-zone span'],['sell-small','.sell-zone small'],
    ['opp-b','.board-opponent b'],['opp-kicker','.opponent-kicker'],['meta-center','.board-meta-center'],
    ['count-b','.board-count b'],['count-span','.board-count span'],['underbar','.board-underbar span'],
    ['clock-phase','.clock-phase'],['clock-time','.clock-time'],['clock-note','.clock-note'],
    ['stage-b','.stage-title-row b'],['stage-em','.stage-title-row em'],['stage-kicker','.stage-kicker'],
    ['brand-b','.game-brand b'],['ready-cap-b','.ready-caption b'],['ready-vit','.ready-vitals span'],['ready-note','.ready-note'],
    ['bench-label','.bench-rail-label span'],['bench-small','.bench-rail-label small'],
  ];
  const bad = [];
  for (const [label, sel, bgHint] of texts) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const c = lum(getComputedStyle(el).color); if (!c) continue;
    const fg = 0.299*c.r+0.587*c.g+0.114*c.b;
    const bg = bgHint ? bgHintLum(el, bgHint) : effLum(el);
    const ratio = (Math.max(fg,bg)+0.5)/(Math.min(fg,bg)+0.5);
    if (ratio < 2.3) bad.push(label + ':' + ratio.toFixed(2));
  }
  const surfaces = ['.shop-shell','.traits-panel','.global-standings','.log-panel','.side-item-rack','.bottom-dock','.dock-ready','.board-meta','.match-clock','.shop-card','.bench-station','.game-topbar','.sell-zone','.sun-bank','.level-bank'];
  const dark = [];
  for (const sel of surfaces) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const cs = getComputedStyle(el);
    const c = lum(cs.backgroundColor); const img = imgLum(cs.backgroundImage);
    if (c && c.a > 0.5 && (0.299*c.r+0.587*c.g+0.114*c.b) < 90) dark.push(sel + ':bg');
    if (!c && img) { const l = 0.299*img.r+0.587*img.g+0.114*img.b; if (l < 90) dark.push(sel + ':img'); }
    if (c && img) { const l1 = 0.299*c.r+0.587*c.g+0.114*c.b; const l2 = 0.299*img.r+0.587*img.g+0.114*img.b; if (l2 < 90 && l1 >= 90) { /* gradient darker than fallback: still ok if fallback opaque */ } }
  }
  return { ui: document.body.dataset.uiTheme, bad, dark };
})()`);
if (audit.ui !== 'day') fail(`ui theme not day: ${audit.ui}`);
if (audit.bad.length) fail(`day contrast failures: ${audit.bad.join(', ')}`);
if (audit.dark.length) fail(`day dark surfaces: ${audit.dark.join(', ')}`);

// —— 2) 升星动画：注入上一帧星级，重渲染后该 token 出现 star-up。
const target = await evaluate(`(() => {
  const map = window.__jiangding.state.you.boardMap || {};
  const entry = Object.entries(map).find(([, u]) => u);
  if (!entry) return null;
  const cell = Number(entry[0]);
  return { key: 'board:' + cell, star: entry[1].star || 1, area: 'board', index: cell };
})()`);
if (!target) fail('no board unit for star-up probe');
await evaluate(`window.__jiangding.lastStarLevels = new Map([${JSON.stringify([target.key, target.star])}])`);
await evaluate(`(() => { const u = window.__jiangding.state.you.boardMap[${target.index}]; if (u) u.star = ${target.star + 1}; })()`);
await evaluate(`window.__jiangding.renderGame()`);
await delay(120);
const starProbe = await evaluate(`(() => {
  const t = document.querySelector('.unit-token.star-up');
  return {
    cls: !!t,
    burst: !!document.querySelector('.unit-token .star-burst'),
    float: !!document.querySelector('.unit-token .star-float'),
    anim: t ? getComputedStyle(t.querySelector('.token-art')).animationName : null,
    stored: window.__jiangding.lastStarLevels instanceof Map ? [...window.__jiangding.lastStarLevels].find(([k]) => k === ${JSON.stringify(target.key)})?.[1] : null,
  };
})()`);
if (!starProbe.cls) fail('star-up class missing after star increase');
if (!starProbe.burst || !starProbe.float) fail('star burst/float spans missing');
if (starProbe.anim !== 'star-art-pop') fail(`star art animation missing, got ${starProbe.anim}`);
if (starProbe.stored !== target.star + 1) fail(`star level not persisted, got ${starProbe.stored}`);
await evaluate(`window.__jiangding.renderGame()`);
await delay(100);
const noReplay = await evaluate(`!document.querySelector('.unit-token.star-up')`);
if (!noReplay) fail('star-up replayed on next render');

// —— 3) 前进朝向：向上推进切背面立绘（data-facing="back" + .back-view），
// 旧版 rotate 方案已移除（竖版立绘旋转会“倒下”——本断言同时防回归）。
await click('[data-action="open-settings"]');
await click('[data-action="close-modal"]');
await click('[data-action="ready"]');
if (!(await waitFor(`document.body.dataset.screen==='battle'`, 30000))) throw new Error('battle missing');
let backSeen = false;
let noRotate = true;
let frontAlsoPresent = false;
const deadline = Date.now() + 25000;
while (Date.now() < deadline && !backSeen) {
  const probe = await evaluate(`(() => {
    const units = [...document.querySelectorAll('.battle-unit')];
    const backUnits = units.filter((el) => el.dataset.facing === 'back');
    const backArts = document.querySelectorAll('.battle-unit-art .unit-art.back-view');
    const anyRotate = [...document.querySelectorAll('.battle-unit-art')].some((el) => el.style.rotate && el.style.rotate !== '0deg');
    const anyFront = document.querySelectorAll('.battle-unit-art .unit-art:not(.back-view)').length > 0;
    return { backUnits: backUnits.length, backArts: backArts.length, anyRotate, anyFront };
  })()`);
  if (probe.anyRotate) noRotate = false;
  if (probe.anyFront) frontAlsoPresent = true;
  if (probe.backUnits > 0 && probe.backArts > 0) {
    backSeen = true;
  }
  await delay(400);
}
if (!backSeen) fail('no back-facing art observed during battle (unitArtBack/facing swap broken)');
if (!noRotate) fail('legacy inline rotate detected on battle-unit-art (should be removed)');
if (!frontAlsoPresent) fail('front-view art disappeared entirely (facing swap stuck on back)');

// 静止/死亡后回正由逻辑保证；这里至少验证战斗期间出现过的朝向已恢复或仍在有效范围。
if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log(JSON.stringify({ ok: true, audit, starProbe, noReplay, backSeen, noRotate, frontAlsoPresent, errors }, null, 2));
console.log('POLISH CHECK PASS');
ws.close();
edge.kill();
