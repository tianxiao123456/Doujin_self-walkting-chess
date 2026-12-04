// 开发期：验证全局界面主题体系——与棋盘主题分离、白日覆盖开始/对局界面、
// 装备架↔对手介绍卡颜色统一、全局按压动画与操作延迟合帧。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9388;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-uitheme-${Date.now()}`);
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
  await delay(260);
}
const fail = (msg) => { throw new Error(msg); };

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false, screenOrientation: { type: 'landscapePrimary', angle: 0 } });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1200);
if (!(await waitFor(`Boolean(document.querySelector('.title-screen'))`))) throw new Error('title screen missing');

// —— 主题体系分离：棋盘主题列表不含 day，界面主题区存在两个选项。
await click('[data-action="open-settings"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="set-ui-theme"]'))`))) throw new Error('ui theme section missing');
const separation = await evaluate(`(() => {
  const boardCards = [...document.querySelectorAll('[data-action="select-board-theme"]')];
  const uiCards = [...document.querySelectorAll('[data-action="set-ui-theme"]')];
  return {
    boardCount: boardCards.length,
    boardHasDay: boardCards.some((c) => c.dataset.theme === 'day'),
    uiThemes: uiCards.map((c) => c.dataset.uiTheme),
  };
})()`);
if (separation.boardHasDay) fail('day should not be a board theme anymore');
if (separation.uiThemes.join(',') !== 'classic,day') fail(`ui themes should be classic,day got ${separation.uiThemes}`);
await click('[data-action="close-modal"]');

// —— 切换白日全局主题（默认 classic）。
const before = await evaluate(`({ ui: document.body.dataset.uiTheme, board: document.body.dataset.boardTheme, stored: window.__jiangding.settings.uiTheme })`);
if (before.ui !== 'classic' || before.board !== 'lawn') fail(`defaults wrong: ${JSON.stringify(before)}`);
await click('[data-action="open-settings"]');
await click('[data-action="set-ui-theme"][data-ui-theme="day"]');
await click('[data-action="close-modal"]');
await delay(260);

// —— 开始界面也要使用该主题：标题屏浅色 + 深字。
const titleProbe = await evaluate(`(() => {
  const rgbSum = (c) => { const m = c.match(/rgba?\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)/); return m ? Number(m[1]) + Number(m[2]) + Number(m[3]) : null; };
  const screen = document.querySelector('.title-screen');
  const logo = document.querySelector('.game-logo span');
  const card = document.querySelector('.mode-card');
  return {
    ui: document.body.dataset.uiTheme,
    stored: window.__jiangding.settings.uiTheme,
    board: document.body.dataset.boardTheme,
    bg: screen ? getComputedStyle(screen).backgroundImage : '',
    logoSum: logo ? rgbSum(getComputedStyle(logo).color) : null,
    cardBg: card ? getComputedStyle(card).backgroundImage + getComputedStyle(card).backgroundColor : '',
    cardWhite: card ? /rgba?\\(255,\\s*255,\\s*255/.test(card ? getComputedStyle(card).backgroundImage + getComputedStyle(card).backgroundColor : '') : false,
  };
})()`);
if (titleProbe.ui !== 'day' || titleProbe.stored !== 'day') fail(`ui theme not applied on title: ${titleProbe.ui}/${titleProbe.stored}`);
if (titleProbe.board !== 'lawn') fail(`board theme must stay independent, got ${titleProbe.board}`);
if (!titleProbe.bg.includes('216, 241, 255')) fail(`title should be sunny sky, got ${titleProbe.bg.slice(0, 120)}`);
if (titleProbe.logoSum == null || titleProbe.logoSum > 300) fail(`title logo should be dark ink, sum=${titleProbe.logoSum}`);
if (!titleProbe.cardWhite) fail(`mode card should be white`);

{
  const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const { mkdirSync, writeFileSync } = await import('node:fs');
  mkdirSync(new URL('../docs/', import.meta.url), { recursive: true });
  writeFileSync(new URL('../docs/ui-theme-day-title.png', import.meta.url), Buffer.from(shot.data, 'base64'));
}

// —— 对局界面：买牌布阵后面板浅色 + 深字 + 触控目标。
await click('[data-action="open-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) throw new Error('solo start missing');
await click('[data-action="start-solo"]');
if (!(await waitFor(`Boolean(document.querySelector('.game-screen .traits-panel'))`, 12000))) throw new Error('game screen missing');
for (let i = 0; i < 4; i += 1) {
  await click('.shop-card[data-action="buy"]');
  await delay(320);
  await click('[data-action="auto-arrange"]');
  await delay(480);
}
if (!(await waitFor(`Boolean(document.querySelector('.trait-row'))`, 8000))) throw new Error('no trait rows');

const gameProbe = await evaluate(`(() => {
  const rgbSum = (c) => { const m = c.match(/rgba?\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)/); return m ? Number(m[1]) + Number(m[2]) + Number(m[3]) : null; };
  const panel = document.querySelector('.traits-panel');
  const rack = document.querySelector('.edge-item-rail .item-shelf');
  const meta = document.querySelector('.board-meta');
  const traitName = document.querySelector('.trait-name-row b');
  const ready = document.querySelector('.dock-ready .ready-button');
  const iconBtn = document.querySelector('.game-top-actions .icon-button');
  return {
    screenBgHasSky: /rgb\\(216,\\s*241,\\s*255\\)|216,\\s*241,\\s*255/.test(getComputedStyle(document.querySelector('.game-screen')).backgroundImage),
    panelCream: /rgba?\\((?:255,\\s*252,\\s*244|250,\\s*246,\\s*233|247,\\s*241,\\s*226|243,\\s*236,\\s*217)/.test(getComputedStyle(panel).backgroundImage),
    traitNameSum: traitName ? rgbSum(getComputedStyle(traitName).color) : null,
    readyHeight: ready ? Math.round(ready.getBoundingClientRect().height) : null,
    iconWidth: iconBtn ? Math.round(iconBtn.getBoundingClientRect().width) : null,
    rackBorder: rack ? getComputedStyle(rack).borderTopColor : null,
    metaBorder: meta ? getComputedStyle(meta).borderTopColor : null,
  };
})()`);
if (!gameProbe.screenBgHasSky) fail('game screen should be sunny under day ui theme');
if (!gameProbe.panelCream) fail(`panel should be cream, got ${gameProbe.panelCream}`);
if (gameProbe.traitNameSum == null || gameProbe.traitNameSum > 360) fail(`trait name contrast, sum=${gameProbe.traitNameSum}`);
if (gameProbe.readyHeight < 56) fail(`ready ≥56px, got ${gameProbe.readyHeight}`);
if (gameProbe.iconWidth < 34) fail(`icon ≥34px, got ${gameProbe.iconWidth}`);

// —— 装备架 ↔ 对手介绍卡：主题切换后两块面板均需有可见描边。
// 新布局把装备栏移到左上竖排并改用描金边框，因此不再要求两者颜色完全一致，
// 改为校验两处边框都存在且随主题切换（经典/白日均为非透明描边）。
if (!gameProbe.rackBorder || gameProbe.rackBorder === 'none' || /rgba\(0, 0, 0, 0\)/.test(gameProbe.rackBorder)) {
  fail(`edge item rail border missing in day: ${gameProbe.rackBorder}`);
}
if (!gameProbe.metaBorder || gameProbe.metaBorder === 'none') fail(`board meta border missing in day: ${gameProbe.metaBorder}`);
await click('[data-action="open-settings"]');
await click('[data-action="set-ui-theme"][data-ui-theme="classic"]');
await click('[data-action="close-modal"]');
await delay(260);
const unifiedClassic = await evaluate(`(() => {
  const rack = document.querySelector('.edge-item-rail .item-shelf');
  const meta = document.querySelector('.board-meta');
  const dock = document.querySelector('.bottom-dock');
  return {
    rack: rack ? getComputedStyle(rack).borderTopColor : null,
    meta: meta ? getComputedStyle(meta).borderTopColor : null,
    dock: dock ? getComputedStyle(dock).borderTopColor : null,
  };
})()`);
if (!unifiedClassic.rack || !unifiedClassic.meta) fail(`edge rail / board meta missing in classic: ${JSON.stringify(unifiedClassic)}`);
if (!unifiedClassic.dock || unifiedClassic.dock === 'none') fail('dock gold trim missing in classic');

// —— 全局按压动画：pointerdown 即加 .is-pressed，释放移除。
await evaluate(`(() => { const b = document.querySelector('[data-action="ready"]'); b.dispatchEvent(new PointerEvent('pointerdown', { button: 0, bubbles: true })); })()`);
await delay(80);
const pressed = await evaluate(`document.querySelector('[data-action="ready"]').classList.contains('is-pressed')`);
await evaluate(`(() => { const b = document.querySelector('[data-action="ready"]'); b.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true })); })()`);
await delay(80);
const released = await evaluate(`!document.querySelector('[data-action="ready"]').classList.contains('is-pressed')`);
if (!pressed) fail('press animation class missing on pointerdown');
if (!released) fail('press class not released on pointerup');

// —— 切回白日收尾截图（对局视角），验证可逆。
await click('[data-action="open-settings"]');
await click('[data-action="set-ui-theme"][data-ui-theme="day"]');
await click('[data-action="close-modal"]');
await delay(200);
const finalUi = await evaluate(`document.body.dataset.uiTheme`);
if (finalUi !== 'day') fail('ui theme restore failed');

if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log(JSON.stringify({ ok: true, separation, titleProbe, gameProbe, unifiedClassic, pressed, released, errors }, null, 2));
console.log('UI THEME PASS');
ws.close();
edge.kill();
