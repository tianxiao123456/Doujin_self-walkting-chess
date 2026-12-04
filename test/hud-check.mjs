// 开发期检查：对局内 HUD 精修层（参考 TFT）。
// 1) styles-hud.css 已加载并生效（描金面板 / 主题变体）；2) dock 每回合入场动画；
// 3) 商店发牌动画（R 刷新触发）；4) 羁绊行置于名字上方；5) 准备键呼吸光；6) 血条平滑过渡。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9421;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-hud-${Date.now()}`);
const edge = spawn(
  EDGE,
  [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--no-default-browser-check', `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank',
  ],
  { stdio: 'ignore' },
);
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
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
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
async function waitFor(expression, timeout = 15000) {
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
  await delay(260);
}
const fail = (msg) => {
  throw new Error(msg);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1100);
if (!(await waitFor(`Boolean(document.querySelector('.title-screen'))`))) throw new Error('title missing');

// —— 1) HUD 精修层已加载 ——
const hudLoaded = await evaluate(
  `[...document.styleSheets].some((s) => (s.href || '').includes('styles-hud.css'))`,
);
if (!hudLoaded) fail('styles-hud.css not loaded');

// —— 2) 进入对局（经典夜间主题）：dock 入场 + 描金面板 ——
await click('[data-action="open-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) throw new Error('solo start missing');
await click('[data-action="start-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('.game-screen .bottom-dock'))`, 15000))) throw new Error('game dock missing');
await delay(150);
const dockProbe = await evaluate(`(() => {
  const dock = document.querySelector('.game-screen .bottom-dock');
  const cs = dock ? getComputedStyle(dock) : null;
  const btn = document.querySelector('.game-screen .ready-button.primary');
  const bar = document.querySelector('.game-screen .standing-hpbar i');
  return {
    dockClass: dock?.classList.contains('dock-enter') ?? false,
    dockBorder: cs ? cs.borderTopColor : '',
    dockAnim: cs ? cs.animationName : '',
    readyAnim: btn ? getComputedStyle(btn).animationName : '',
    hpTransition: bar ? getComputedStyle(bar).transitionDuration : '',
  };
})()`);
if (!dockProbe.dockClass) fail('dock-enter class missing on first planning render');
if (!dockProbe.dockBorder.includes('224')) fail(`gold trim border missing: ${dockProbe.dockBorder}`);
if (dockProbe.dockAnim !== 'hud-dock-in') fail(`dock entrance animation missing: ${dockProbe.dockAnim}`);
if (!/ready|glow/i.test(dockProbe.readyAnim)) fail(`ready glow missing: ${dockProbe.readyAnim}`);
if (dockProbe.hpTransition === '0s') fail('hp bar transition missing');

// —— 3) 商店发牌动画：R 刷新触发 deal-in（快照重渲染会清掉类，需原子采样抓窗口） ——
await click('[data-action="reroll"]');
let dealProbe = { count: 0, anim: '' };
const dealStart = Date.now();
while (Date.now() - dealStart < 2500 && dealProbe.count === 0) {
  dealProbe = await evaluate(`(() => {
    const cards = [...document.querySelectorAll('.game-screen .shop-card.deal-in')];
    return { count: cards.length, anim: cards[0] ? getComputedStyle(cards[0]).animationName : '' };
  })()`);
  if (dealProbe.count === 0) await delay(25);
}
if (dealProbe.count < 1) fail(`deal-in cards missing after reroll`);
if (dealProbe.anim !== 'hud-card-deal') fail(`deal animation missing: ${dealProbe.anim}`);
const dealCount = dealProbe.count;

// —— 4) 羁绊行位于名字上方（参考 TFT 卡面结构） ——
const orderCheck = await evaluate(`(() => {
  const traits = document.querySelector('.game-screen .shop-card .shop-traits');
  const name = document.querySelector('.game-screen .shop-card .shop-info b');
  if (!traits || !name) return null;
  return { traitsTop: traits.getBoundingClientRect().top, nameTop: name.getBoundingClientRect().top, order: getComputedStyle(traits).order };
})()`);
if (!orderCheck || orderCheck.traitsTop >= orderCheck.nameTop) fail(`traits should sit above name: ${JSON.stringify(orderCheck)}`);

// —— 5) 日间主题变体：奶油面板 + 描金，商店卡回浅色 ——
await evaluate(`window.__jiangding.setUiTheme('day')`);
await delay(350);
const dayProbe = await evaluate(`(() => {
  const card = document.querySelector('.game-screen .shop-card');
  const bank = document.querySelector('.game-screen .sun-bank b');
  const dock = document.querySelector('.game-screen .bottom-dock');
  return {
    cardBg: card ? getComputedStyle(card).backgroundImage + getComputedStyle(card).backgroundColor : '',
    bankColor: bank ? getComputedStyle(bank).color : '',
    dockBorder: dock ? getComputedStyle(dock).borderTopColor : '',
  };
})()`);
const lightCard = dayProbe.cardBg.includes('255, 255, 255') || dayProbe.cardBg.includes('250, 246, 233') || dayProbe.cardBg.includes('243, 236, 217');
if (!lightCard) fail(`day shop card should be light: ${dayProbe.cardBg.slice(0, 120)}`);
if (!dayProbe.bankColor.includes('107, 76') && !dayProbe.bankColor.includes('122, 90') && !dayProbe.bankColor.includes('138, 100')) fail(`day sun value should be dark gold: ${dayProbe.bankColor}`);
if (!dayProbe.dockBorder.includes('140, 112') && !dayProbe.dockBorder.includes('146, 116')) fail(`day dock trim missing: ${dayProbe.dockBorder}`);

// —— 6) 切回夜间：深色牌面回归 ——
await evaluate(`window.__jiangding.setUiTheme('classic')`);
await delay(350);
const classicCard = await evaluate(`(() => {
  const card = document.querySelector('.game-screen .shop-card');
  return card ? getComputedStyle(card).backgroundImage : '';
})()`);
if (!classicCard.includes('22, 34, 26')) fail(`classic shop card should be dark: ${classicCard.slice(0, 120)}`);

if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log(JSON.stringify({ ok: true, dockProbe, dealCount, orderCheck, dayProbe }, null, 2));
console.log('HUD CHECK PASS');
ws.close();
edge.kill();
process.exit(0);
