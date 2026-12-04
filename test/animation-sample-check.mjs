// 开发期检查：参照 bilibili 样本（10:28–12:15）新增的动画。
// · 大招四段式：蓄力法阵 → 冲击波 → 星云漩涡 → 散逸
// · 弹道拖尾、大额伤害数字加重
// · 回合转场虹膜擦除 + 标题呼吸光
// · 选卡确认脉冲、商店发牌流光
// 只做 DOM/CSS 断言，不依赖随机战斗事件：在真实 battle 实例上直接调用对应特效方法。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9391;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-anim-${Date.now()}`);
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1280,720', 'about:blank',
], { stdio: 'ignore' });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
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
const fail = (msg) => { throw new Error(msg); };

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false, screenOrientation: { type: 'landscapePrimary', angle: 0 } });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1100);

// —— 1) 样式表：新增关键帧与特效选择器存在 ——
const css = await evaluate(`fetch('/styles-cinematic.css').then((r) => r.text())`);
const cssNeed = ['@keyframes ult-charge', '@keyframes ult-wave', '@keyframes ult-vortex', '@keyframes ult-fade',
  '@keyframes ri-iris', '@keyframes shop-deal-shine', '@keyframes augment-pick-flash',
  '.battle-ult-charge', '.battle-ult-vortex', '.battle-ult-fade', '.proj-trail', '.battle-float.is-heavy',
  '.shop-deal-shine', '.augment-pick-flash', '#round-interval .ri-veil'];
for (const token of cssNeed) if (!css.includes(token)) fail(`styles-cinematic.css missing ${token}`);

// —— 2) 回合转场：真实级联下 ri-veil/ri-card 动画生效 ——
const roundCheck = await evaluate(`(() => {
  const root = document.querySelector('#round-interval');
  if (!root) return { missing: true };
  root.hidden = false;
  root.classList.remove('is-lite');
  root.innerHTML = '<div class="ri-veil"></div><div class="ri-card tone-win"><h2 class="ri-title">测试</h2></div>';
  const veil = getComputedStyle(root.querySelector('.ri-veil'));
  const card = getComputedStyle(root.querySelector('.ri-card'));
  const title = getComputedStyle(root.querySelector('.ri-title'));
  const out = { veil: veil.animationName, card: card.animationName, title: title.animationName };
  root.innerHTML = '';
  root.hidden = true;
  return out;
})()`);
if (roundCheck.missing) fail('#round-interval missing');
if (!String(roundCheck.veil).includes('ri-iris')) fail(`ri-veil animation: ${roundCheck.veil}`);
if (!String(roundCheck.card).includes('ri-card-in')) fail(`ri-card animation: ${roundCheck.card}`);
if (!String(roundCheck.title).includes('ri-title-glow')) fail(`ri-title animation: ${roundCheck.title}`);

// —— 3) 选卡：入场动画 + 索引延迟 + 点击脉冲 ——
const augmentCheck = await evaluate(`(() => {
  const app = window.__jiangding;
  if (!app) return { missing: true };
  app.state = app.state || {};
  app.state.you = app.state.you || {};
  app.state.you.augmentOffer = { rarity: 'common', cards: ['common_rerolls', 'common_item', 'common_gold'] };
  app.openAugmentModal();
  const cards = [...document.querySelectorAll('.augment-choice')];
  if (!cards.length) return { missingCards: true };
  const computed = cards.map((c) => getComputedStyle(c));
  return {
    count: cards.length,
    animations: computed.map((cs) => cs.animationName),
    delays: computed.map((cs) => cs.animationDelay),
    flash: Boolean(document.querySelector('.augment-choice .augment-pick-flash')),
  };
})()`);
if (augmentCheck.missing || augmentCheck.missingCards) fail(`augment modal failed: ${JSON.stringify(augmentCheck)}`);
if (augmentCheck.count !== 3) fail(`expect 3 augment cards, got ${augmentCheck.count}`);
if (!augmentCheck.animations.every((name) => name.includes('augment-card-deal'))) fail(`augment entrance animations: ${augmentCheck.animations}`);
const delayMs = augmentCheck.delays.map((d) => parseFloat(d) * (d.includes('ms') ? 1 : 1000));
if (!(delayMs[1] > delayMs[0] && delayMs[2] > delayMs[1])) fail(`augment stagger delays not increasing: ${augmentCheck.delays}`);
// 点击第一张 → 出现确认脉冲
await evaluate(`(() => {
  const card = document.querySelector('.augment-choice');
  if (!card) return false;
  card.click();
  return true;
})()`);
await delay(90);
const flashAfterPick = await evaluate(`Boolean(document.querySelector('.augment-draft .augment-pick-flash'))`);
if (!flashAfterPick) fail('augment pick flash missing after click');
await evaluate(`(() => { document.querySelector('.augment-draft')?.remove(); document.body.classList.remove('modal-open'); return true; })()`);
await delay(120);

// —— 4) 真实战斗：直接驱动特效方法验证 DOM ——
await click('[data-action="open-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) fail('solo start missing');
await click('[data-action="start-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('.game-screen'))`, 12000))) fail('game screen missing');
for (let i = 0; i < 5; i += 1) {
  await click('.shop-card[data-action="buy"]');
  await delay(300);
  await click('[data-action="auto-arrange"]');
  await delay(440);
}
await click('[data-action="ready"]');
if (!(await waitFor(`Boolean(window.__jiangding?.battle?.effectsLayer)`, 30000))) fail('battle instance missing');

// 4a. 大招四段式
const ultSpawned = await evaluate(`(() => {
  const b = window.__jiangding.battle;
  b.spawnUltimateSequence({ x: 3.5, y: 4, color: '#c79cff' });
  return {
    charge: Boolean(document.querySelector('.battle-ult-charge')),
    flash: Boolean(document.querySelector('.battle-flash.ultimate-soft')),
  };
})()`);
if (!ultSpawned.charge || !ultSpawned.flash) fail(`ultimate stage1 missing: ${JSON.stringify(ultSpawned)}`);
await delay(420);
const ultMid = await evaluate(`({ wave: Boolean(document.querySelector('.battle-ult-wave')), vortex: Boolean(document.querySelector('.battle-ult-vortex')) })`);
if (!ultMid.vortex) fail(`ultimate vortex missing: ${JSON.stringify(ultMid)}`);
await delay(800);
const ultLate = await evaluate(`({ fade: Boolean(document.querySelector('.battle-ult-fade')) })`);
if (!ultLate.fade) fail(`ultimate fade missing: ${JSON.stringify(ultLate)}`);
await delay(700);

// 4b. 弹道拖尾
const trail = await evaluate(`(() => {
  const b = window.__jiangding.battle;
  b.spawnProjectile({ ranged: true, x: 1, y: 3, tx: 5, ty: 5, style: 'pea' });
  const proj = document.querySelector('.battle-projectile');
  return Boolean(proj && proj.querySelector('.proj-trail'));
})()`);
if (!trail) fail('projectile trail missing');

// 4c. 大额伤害数字
const heavy = await evaluate(`(() => {
  const b = window.__jiangding.battle;
  b.floatNumber(3, 4, 1500, 'magic', true);
  const el = document.querySelector('.battle-float.is-heavy');
  return el ? { text: el.textContent, anim: getComputedStyle(el).animationName } : null;
})()`);
if (!heavy) fail('heavy float number missing');

console.log(JSON.stringify({ roundCheck, augmentCheck, ultSpawned, ultMid, ultLate, trail, heavy, errors: errors.slice(0, 3) }, null, 2));
if (errors.length) fail(`page errors: ${errors.slice(0, 2).join(' | ')}`);
console.log('ANIMATION SAMPLE PASS');
ws.close();
edge.kill();
process.exit(0);
