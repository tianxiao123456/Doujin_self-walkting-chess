// 开发期：验证 per-kind 技能特效——施法姿态类与专属特效元素在真实战斗中按类出现。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9374;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-fx-${Date.now()}`);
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
if (!(await waitFor(`Boolean(document.querySelector('.game-screen'))`, 12000))) throw new Error('game screen missing');

// 先买牌布阵：空场野怪回合不会产生任何战斗事件。
for (let i = 0; i < 5; i += 1) {
  await click('.shop-card[data-action="buy"]');
  await delay(320);
  await click('[data-action="auto-arrange"]');
  await delay(480);
}

// 准备并进入战斗（bot 会立即准备，服务器很快切换到 combat）。
await click('[data-action="ready"]');

// battle 实例一出现就装 hook（轮询重试，规避实例重建竞态），逐次记录 spawnAbility 的 kind 与对应特效。
if (!(await waitFor(`Boolean(window.__jiangding?.battle)`, 30000))) throw new Error('battle instance missing');
let hookInstalled = false;
for (let i = 0; i < 12 && !hookInstalled; i += 1) {
  hookInstalled = await evaluate(`(() => {
    const b = window.__jiangding && window.__jiangding.battle;
    if (!b) return false;
    if (b.__fxHook) return true;
    b.__fxHook = true;
    window.__fxLog = [];
    const orig = b.spawnAbility.bind(b);
    b.spawnAbility = function (ev) {
      orig(ev);
      try {
        const kind = ev.kind || 'nuke';
        const wanted = FX_MAP[kind] || [];
        const present = wanted.filter((sel) => document.querySelector(sel));
        const caster = document.querySelector('.battle-unit.cast-' + kind) ? true : false;
        window.__fxLog.push({ kind, caster, present, wanted });
      } catch {}
    };
    return true;
  })()`);
  if (!hookInstalled) await delay(300);
}
// FX 映射挂到页面全局（hook 内引用）。
await evaluate(`(() => {
  window.FX_MAP = {
    nuke: ['.battle-pillar', '.battle-shockwave', '.battle-decal.decal-scorch', '.battle-smoke'],
    selfNuke: ['.battle-pillar', '.battle-shockwave', '.battle-decal.decal-scorch'],
    strike: ['.battle-pillar', '.battle-shockwave', '.battle-decal.decal-crack'],
    execute: ['.battle-pillar', '.battle-decal.decal-crack', '.battle-wisp', '.battle-slash.slash-dark'],
    freezeAll: ['.battle-decal.decal-frost'],
    chain: ['.battle-chainseg'],
    barrage: ['.battle-shockwave'],
    buff: ['.battle-streak-up'],
    buffAll: ['.battle-streak-up'],
    heal: ['.battle-decal.decal-bloom'],
    multiHeal: ['.battle-decal.decal-bloom'],
    shield: ['.battle-decal.decal-rune'],
    disarm: ['.battle-dizzy'],
  };
})()`);
if (!hookInstalled) throw new Error('fx hook not installed');
// 后续重建的战斗实例也要接上 hook（prototype 级兜底）。
await evaluate(`(() => {
  const BP = window.__jiangding.battle.constructor;
  if (BP.__protoHook) return;
  BP.__protoHook = true;
  const orig = BP.prototype.spawnAbility;
  BP.prototype.spawnAbility = function (ev) {
    orig.call(this, ev);
    try {
      const kind = ev.kind || 'nuke';
      const wanted = (window.FX_MAP || {})[kind] || [];
      const present = wanted.filter((sel) => document.querySelector(sel));
      const caster = document.querySelector('.battle-unit.cast-' + kind) ? true : false;
      (window.__fxLog = window.__fxLog || []).push({ kind, caster, present, wanted });
    } catch {}
  };
})()`);

// 收集 ≥2 类技能特效：跨多个回合（野怪战 → planning → PvP 战）持续收集。
const deadline = Date.now() + 75000;
let kindsSeen = [];
while (Date.now() < deadline) {
  const log = await evaluate(`window.__fxLog || []`);
  kindsSeen = [...new Set((log || []).map((e) => e.kind))];
  if (kindsSeen.length >= 2) break;
  // 战斗结束回到 planning 时再次准备，进入下一回合（bot 阵容更完整）。
  const screen = await evaluate(`document.body.dataset.screen`);
  if (screen === 'game') {
    const canReady = await evaluate(`(() => { const b = document.querySelector('[data-action="ready"]'); return !!b && !b.disabled; })()`);
    if (canReady) await click('[data-action="ready"]');
  }
  await delay(600);
}
const log = await evaluate(`window.__fxLog || []`);
const callouts = await evaluate(`document.querySelectorAll('.battle-skill-callout').length`);

const bad = (log || []).filter((e) => !e.caster || !e.present.length);
console.log(JSON.stringify({ kindsSeen, samples: (log || []).slice(0, 6), callouts, errors }, null, 2));

const fail = (msg) => { throw new Error(msg); };
if (kindsSeen.length < 2) fail(`expected ≥2 distinct ability kinds with fx, got: ${kindsSeen.join(',') || 'none'}`);
if (bad.length) fail(`fx missing on ${bad.length} casts, e.g. ${JSON.stringify(bad[0])}`);
if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log('ABILITY FX PASS');
ws.close();
edge.kill();
