// 开发期检查：对局内按键排布（参考 TFT 客户端）。
// 桌面：顶部 阶段胶囊 + 8 人头像条 + 紧凑倒计时；左栏竖排装备栏（Q/W 键位）+ 等级徽章；
//       底部左列 等级→购买经验(E)/刷新(R)/自动布阵(A) 竖排，金币座浮于 dock 顶部中央；
//       装备栏不在 dock 内重复；页面无溢出。
// 手机横屏：同样头像条 + 阶段胶囊；装备栏回到 dock 备战席左侧；无溢出。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => {
  throw new Error(msg);
};

async function runCase({ name, width, height, mobile }) {
  const PORT = 9440 + Math.floor(Math.random() * 40);
  const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-tftlay-${name}-${Date.now()}`);
  const edge = spawn(
    EDGE,
    [
      '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
      '--no-default-browser-check', `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${PROFILE}`, `--window-size=${width},${height}`, 'about:blank',
    ],
    { stdio: 'ignore' },
  );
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
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile, screenOrientation: { type: 'landscapePrimary', angle: 0 } });
  await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
  await delay(6000);
  await evaluate(`document.querySelector('[data-action="open-solo"]')?.click()`);
  await delay(400);
  await evaluate(`document.querySelector('[data-action="start-solo"]')?.click()`);
  const start = Date.now();
  while (Date.now() - start < 15000) {
    if (await evaluate(`Boolean(document.querySelector('.game-screen .bottom-dock'))`)) break;
    await delay(300);
  }
  await delay(700);
  const probe = await evaluate(`(() => {
    const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), cx: Math.round(r.x + r.width / 2) }; };
    const over = (sel) => { const el = document.querySelector(sel); return el ? { v: el.scrollHeight - el.clientHeight, h: el.scrollWidth - el.clientWidth } : null; };
    return {
      strip: document.querySelectorAll('.strip-player').length,
      stripOut: document.querySelectorAll('.strip-player.is-out').length,
      stagePill: rect('.stage-pill'),
      clock: rect('.match-clock'),
      clockPos: (() => { const el = document.querySelector('.match-clock'); return el ? getComputedStyle(el).position : null; })(),
      edgeRail: rect('.edge-item-rail'),
      edgeVisible: (() => { const el = document.querySelector('.edge-item-rail'); return el ? getComputedStyle(el).display !== 'none' : null; })(),
      edgeKeycaps: [...document.querySelectorAll('.edge-item-rail .shelf-keycap')].map((k) => k.textContent.trim()),
      dockShelfVisible: (() => { const el = document.querySelector('.dock-item-shelf'); if (!el) return null; return getComputedStyle(el).display !== 'none'; })(),
      dockChips: document.querySelectorAll('.dock-item-shelf .item-shelf-chip').length,
      actions: [...document.querySelectorAll('.dock-actions .button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim()),
      keys: [...document.querySelectorAll('.dock-actions .btn-key')].map((k) => k.textContent.trim()),
      dock: rect('.bottom-dock'),
      sun: rect('.sun-bank'),
      sunStatic: (() => { const el = document.querySelector('.sun-bank'); return el ? getComputedStyle(el.parentElement).position : null; })(),
      levelBadge: rect('.dock-command .level-bank'),
      topOverflow: over('.game-topbar'),
      dockOverflow: over('.bottom-dock'),
      docOverflow: { x: document.documentElement.scrollWidth - innerWidth, y: document.documentElement.scrollHeight - innerHeight },
    };
  })()`);
  // 刷新一次，校验发牌动画类仍可触发（排布改动不应破坏动画挂载）。
  // 商店重渲染可能瞬间清掉类名，且刷新按钮在快照间隙可能短暂禁用，因此重试轮询。
  let dealCount = 0;
  for (let i = 0; i < 10 && dealCount < 1; i += 1) {
    await evaluate(`document.querySelector('[data-action="reroll"]:not(:disabled)')?.click()`);
    await delay(140);
    dealCount = await evaluate(`document.querySelectorAll('.shop-card.deal-in').length`);
  }
  ws.close();
  edge.kill();
  await delay(300);
  return { probe, dealCount, errors };
}

const desktop = await runCase({ name: 'desk', width: 1440, height: 900, mobile: false });
const phone = await runCase({ name: 'phone', width: 844, height: 390, mobile: true });

for (const [label, result] of [['desktop', desktop], ['phone', phone]]) {
  const { probe, dealCount, errors } = result;
  if (errors.length) fail(`${label} page errors: ${errors.slice(0, 2).join(' | ')}`);
  if (probe.strip !== 8) fail(`${label}: expect 8 strip avatars, got ${probe.strip}`);
  if (!probe.stagePill) fail(`${label}: stage pill missing`);
  if (probe.clockPos === 'absolute') fail(`${label}: match clock should be in flow`);
  if (probe.topOverflow && probe.topOverflow.v > 8) fail(`${label}: topbar overflow ${JSON.stringify(probe.topOverflow)}`);
  if (probe.docOverflow.x > 0 || probe.docOverflow.y > 0) fail(`${label}: page overflow ${JSON.stringify(probe.docOverflow)}`);
  if (probe.actions.length !== 3) fail(`${label}: expected 3 dock actions, got ${probe.actions.length}`);
  if (!probe.actions[0].includes('购买经验')) fail(`${label}: first action should be buy-xp, got ${probe.actions[0]}`);
  if (!probe.actions[1].includes('刷新')) fail(`${label}: second action should be reroll, got ${probe.actions[1]}`);
  if (!probe.actions[2].includes('自动布阵')) fail(`${label}: third action should be auto-arrange, got ${probe.actions[2]}`);
  if (probe.actions[0].includes('E') === false) fail(`${label}: buy-xp keycap E missing`);
  if (probe.actions[1].includes('R') === false) fail(`${label}: reroll keycap R missing`);
  if (probe.actions[2].includes('A') === false) fail(`${label}: auto-arrange keycap A missing`);
  if (dealCount < 1) fail(`${label}: deal-in animation broke after layout change`);
}

// 桌面专属：装备贴左上竖排（Q/W），dock 内不重复显示
if (!desktop.probe.edgeVisible) fail('desktop: edge item rail should be visible');
if (!desktop.probe.edgeKeycaps.includes('Q') || !desktop.probe.edgeKeycaps.includes('W')) fail(`desktop: Q/W keycaps missing: ${desktop.probe.edgeKeycaps}`);
if (desktop.probe.dockShelfVisible !== false) fail('desktop: dock item shelf should be hidden');
if (desktop.probe.edgeRail.x > 60) fail(`desktop: edge rail should hug left edge, x=${desktop.probe.edgeRail.x}`);
// 金币座贴着 dock 顶部中央
const dockCx = desktop.probe.dock.cx;
if (Math.abs(desktop.probe.sun.cx - dockCx) > 40) fail(`desktop: sun plaque should be centered over dock (${desktop.probe.sun.cx} vs ${dockCx})`);
if (desktop.probe.sun.y > desktop.probe.dock.y + 10) fail('desktop: sun plaque should float over dock top edge');
if (desktop.probe.dockOverflow && desktop.probe.dockOverflow.v > 8) fail(`desktop: dock overflow ${JSON.stringify(desktop.probe.dockOverflow)}`);

// 手机专属：装备栏回到 dock 内，左缘栏隐藏
if (phone.probe.edgeVisible !== false) fail('phone: edge item rail should be hidden');
if (phone.probe.dockShelfVisible !== true) fail('phone: dock item shelf should be visible');
if (phone.probe.clock.y > 56) fail(`phone: clock should sit inside topbar, y=${phone.probe.clock.y}`);

if (phone.probe.dockOverflow && phone.probe.dockOverflow.v > 8) fail(`phone: dock overflow ${JSON.stringify(phone.probe.dockOverflow)}`);

console.log(JSON.stringify({ desktop: desktop.probe, phone: phone.probe, dealCount: [desktop.dealCount, phone.dealCount] }, null, 2));
console.log('TFT LAYOUT PASS');
process.exit(0);
