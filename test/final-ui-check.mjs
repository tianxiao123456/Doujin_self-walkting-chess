// 最终界面检查：严格照图排版 + 主页联动提示 + 白日主题浅色化 + 圆角规格。
// 覆盖：桌面/手机结构、主页提示跳转设置、白日无深色 UI 块与文字对比、16/12/8 圆角。
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (msg) => { throw new Error(msg); };

async function openBrowser({ width, height, mobile }) {
  const PORT = 9710 + Math.floor(Math.random() * 30);
  const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-finalui-${Date.now()}-${Math.floor(Math.random() * 1000)}`);
  const edge = spawn(EDGE, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });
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
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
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
    await delay(280);
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile, screenOrientation: { type: 'landscapePrimary', angle: 0 } });
  await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
  await delay(1800);
  return { evaluate, waitFor, click, errors, close: () => { ws.close(); edge.kill(); } };
}

// —— 1) 主页：联动提示 + 点击跳转设置聚焦 ——
const desk = await openBrowser({ width: 1440, height: 900, mobile: false });
const hint = await desk.evaluate(`(() => {
  const el = document.querySelector('.collab-ribbon');
  if (!el) return null;
  const text = el.textContent.replace(/\\s+/g, ' ').trim();
  return { text, hasLine: text.includes('现有超 30 款联动弈子'), hasPath: text.includes('设置中启用'), radius: getComputedStyle(el).borderTopLeftRadius };
})()`);
if (!hint) fail('home collab hint missing');
if (!hint.hasLine) fail(`home hint text missing: ${hint.text}`);
if (!hint.hasPath) fail(`home hint path missing: ${hint.text}`);
if (hint.radius !== '16px') fail(`home hint radius should be 16px, got ${hint.radius}`);
await desk.click('.collab-ribbon');
if (!(await desk.waitFor(`Boolean(document.querySelector('.settings-section.collab-setting'))`))) fail('settings collab section missing');
const focus = await desk.evaluate(`(() => {
  const s = document.querySelector('.settings-section.collab-setting');
  return { focused: s ? s.classList.contains('settings-focus-flash') : false, toggle: Boolean(document.querySelector('input[data-setting="collabEnabled"]')) };
})()`);
if (!focus.focused) fail('collab settings section should be highlighted after hint click');
if (!focus.toggle) fail('collab toggle missing');
await desk.click('[data-action="close-modal"]');

// —— 2) 对局内严格照图排版 ——
await desk.click('[data-action="open-solo"]');
if (!(await desk.waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) fail('solo start missing');
await desk.click('[data-action="start-solo"]');
if (!(await desk.waitFor(`Boolean(document.querySelector('.game-screen .bottom-dock'))`, 15000))) fail('game screen missing');
for (let i = 0; i < 5; i += 1) {
  await desk.click('.shop-card[data-action="buy"]');
  await delay(280);
  await desk.click('[data-action="auto-arrange"]');
  await delay(420);
}
await delay(600);
// 弈子常驻血条（参照参考图）与羁绊停留展开
const hpAndTip = await desk.evaluate(`(() => {
  const bars = document.querySelectorAll('.unit-token .token-hpbar');
  const firstBar = bars[0] ? getComputedStyle(bars[0]) : null;
  const trait = document.querySelector('.trait-row');
  if (trait) trait.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
  return { bars: bars.length, barHeight: firstBar ? firstBar.height : null, hasTrait: Boolean(trait) };
})()`);
if (hpAndTip.bars < 1) fail('unit tokens should show TFT-style hp bars');
if (hpAndTip.barHeight !== '6px') fail(`unit hp bar height expected 6px, got ${hpAndTip.barHeight}`);
if (hpAndTip.hasTrait) {
  await delay(520);
  const tip = await desk.evaluate(`(() => {
    const t = document.querySelector('.trait-float-tip');
    if (!t) return null;
    const text = t.textContent.replace(/\\s+/g, ' ').trim();
    t.remove();
    return text;
  })()`);
  if (!tip || tip.length < 4) fail('trait hover detail should expand on hover');
}
const layout = await desk.evaluate(`(() => {
  const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), cx: Math.round(b.x + b.width / 2) }; };
  const style = (sel, prop) => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
  const actions = [...document.querySelectorAll('.dock-actions .button')].map((b) => b.textContent.replace(/\\s+/g, ' ').trim());
  const dock = r('.bottom-dock');
  const sun = r('.sun-bank');
  return {
    brand: Boolean(document.querySelector('.game-brand')),
    log: Boolean(document.querySelector('.log-panel')),
    strip: document.querySelectorAll('.strip-player').length,
    stagePill: Boolean(document.querySelector('.stage-pill')),
    clock: r('.match-clock'),
    clockPos: style('.match-clock', 'position'),
    topbar: r('.game-topbar'),
    edgeKeycaps: [...document.querySelectorAll('.edge-item-rail .shelf-keycap')].map((k) => k.textContent.trim()),
    traits: r('.traits-panel'),
    dock, sun,
    sunCenterDelta: sun && dock ? Math.abs(sun.cx - dock.cx) : null,
    dockShelf: style('.dock-item-shelf', 'display'),
    actions,
    radius: {
      panel: style('.traits-panel', 'borderTopLeftRadius'),
      card: style('.shop-card', 'borderTopLeftRadius'),
      button: style('.dock-actions .button', 'borderTopLeftRadius'),
    },
    docOverflow: { x: Math.max(0, document.documentElement.scrollWidth - innerWidth), y: Math.max(0, document.documentElement.scrollHeight - innerHeight) },
  };
})()`);
if (layout.brand) fail('strict layout: topbar brand should be removed');
if (layout.log) fail('strict layout: garden log panel should be removed');
if (layout.strip !== 8) fail(`expect 8 player avatars, got ${layout.strip}`);
if (!layout.stagePill) fail('stage pill missing');
if (layout.clockPos === 'absolute') fail('clock should be inline in the top strip');
if (!layout.clock || layout.clock.y > 76) fail(`clock should sit in topbar, y=${layout.clock && layout.clock.y}`);
if (!layout.edgeKeycaps.includes('Q') || !layout.edgeKeycaps.includes('W')) fail(`Q/W keycaps missing: ${layout.edgeKeycaps}`);
if (!layout.traits) fail('traits strip missing');
if (layout.dockShelf !== 'none') fail(`desktop dock item shelf should be hidden, got ${layout.dockShelf}`);
if (layout.actions[0] && !layout.actions[0].includes('购买经验')) fail(`dock action order: ${layout.actions.join(' / ')}`);
if (layout.actions[1] && !layout.actions[1].includes('刷新')) fail(`dock action order: ${layout.actions.join(' / ')}`);
if (layout.sunCenterDelta != null && layout.sunCenterDelta > 40) fail(`sun plaque should be centered over dock, delta=${layout.sunCenterDelta}`);
if (!layout.dock || layout.dock.y < 500) fail(`dock should sit at bottom, y=${layout.dock && layout.dock.y}`);
if (layout.radius.panel !== '16px') fail(`panel radius 16px expected, got ${layout.radius.panel}`);
if (layout.radius.card !== '12px') fail(`card radius 12px expected, got ${layout.radius.card}`);
if (layout.radius.button !== '8px') fail(`button radius 8px expected, got ${layout.radius.button}`);
if (layout.docOverflow.x > 0 || layout.docOverflow.y > 0) fail(`page overflow ${JSON.stringify(layout.docOverflow)}`);

// —— 3) 白日主题：无深色 UI 块 + 文字对比度 ——
await desk.click('[data-action="open-settings"]');
await desk.click('[data-action="set-ui-theme"][data-ui-theme="day"]');
await desk.click('[data-action="close-modal"]');
await delay(600);
// 等白日主题样式真正生效（避免主题过渡帧造成误报）。
if (!(await desk.waitFor(`(() => {
  const el = document.querySelector('.item-shelf.is-edge');
  if (!el) return false;
  const m = getComputedStyle(el).backgroundColor.match(/rgb\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
  return Boolean(m) && Number(m[1]) > 200;
})()`, 6000))) fail('day theme did not apply to game surfaces');
const day = await desk.evaluate(`(() => {
  const scene = '.title-bg, .board-grid, .battle-board, .game-bg, .diorama, canvas, svg, .title-sky, .title-lawn, .title-hills, .title-fence, .board-lawn, .lawn, .moon, .cloud, .firefly, .board-frame .board';
  const parseStops = (img) => {
    const out = [];
    const re = /rgba?\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)(?:,\\s*([\\d.]+))?\\)/g;
    let m;
    while ((m = re.exec(img))) {
      const a = m[4] === undefined ? 1 : Number(m[4]);
      if (a < 0.35) continue;
      out.push({ r: +m[1], g: +m[2], b: +m[3], a });
    }
    return out;
  };
  const lumOf = (stops) => {
    if (!stops.length) return null;
    let r = 0, g = 0, b = 0, w = 0;
    for (const s of stops) { r += s.r * s.a; g += s.g * s.a; b += s.b * s.a; w += s.a; }
    if (!w) return null;
    return (0.299 * (r / w) + 0.587 * (g / w) + 0.114 * (b / w)) / 255;
  };
  const dark = [];
  for (const el of document.querySelectorAll('.game-screen *')) {
    if (el.closest(scene)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 24 || rect.width * rect.height < 3000) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.3) continue;
    let L = lumOf(parseStops(cs.backgroundColor));
    if (L === null) L = lumOf(parseStops(cs.backgroundImage));
    if (L === null || L > 0.4) continue;
    dark.push({ cls: (el.className || '').toString().slice(0, 60), w: Math.round(rect.width), h: Math.round(rect.height), L: +L.toFixed(2) });
  }
  const effLum = (el) => {
    let e = el;
    for (let i = 0; i < 10 && e; i += 1, e = e.parentElement) {
      const cs = getComputedStyle(e);
      const c = lumOf(parseStops(cs.backgroundColor));
      if (c !== null && c > 0.45) return c;
      const img = lumOf(parseStops(cs.backgroundImage));
      if (img !== null && img > 0.45) return img;
    }
    return 0.92;
  };
  const labels = [
    ['shop', '.shop-card .shop-info b'],
    ['shop-traits', '.shop-card .shop-traits'],
    ['trait', '.trait-row .trait-name-row b'],
    ['standing', '.standing-name'],
    ['clock', '.clock-time'],
    ['sun', '.sun-bank b'],
    ['level', '.level-copy b'],
    ['bench', '.bench-rail-label span'],
    ['utility', '.dock-actions .button.utility'],
  ];
  const badContrast = [];
  for (const [label, sel] of labels) {
    const el = document.querySelector(sel);
    if (!el) continue;
    const c = getComputedStyle(el).color.match(/rgba?\\(([\\d.]+),\\s*([\\d.]+),\\s*([\\d.]+)/);
    if (!c) continue;
    const fg = (0.299 * +c[1] + 0.587 * +c[2] + 0.114 * +c[3]) / 255;
    const bg = effLum(el);
    const ratio = (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05);
    if (ratio < 2.5) badContrast.push(label + ':' + ratio.toFixed(2));
  }
  return { dark, badContrast };
})()`);
if (day.dark.length) fail(`day theme dark UI blocks: ${JSON.stringify(day.dark.slice(0, 6))}`);
if (day.badContrast.length) fail(`day theme contrast: ${day.badContrast.join(', ')}`);

// —— 4) 手机横屏：同构压缩、无溢出 ——
const phone = await openBrowser({ width: 844, height: 390, mobile: true });
await phone.click('[data-action="open-solo"]');
if (!(await phone.waitFor(`Boolean(document.querySelector('[data-action="start-solo"]'))`))) fail('phone solo start missing');
await phone.click('[data-action="start-solo"]');
if (!(await phone.waitFor(`Boolean(document.querySelector('.game-screen .bottom-dock'))`, 15000))) fail('phone game screen missing');
for (let i = 0; i < 4; i += 1) {
  await phone.click('.shop-card[data-action="buy"]');
  await delay(260);
  await phone.click('[data-action="auto-arrange"]');
  await delay(420);
}
await delay(600);
const phoneLayout = await phone.evaluate(`(() => {
  const r = (sel) => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
  const dock = document.querySelector('.bottom-dock');
  const over = (sel) => { const el = document.querySelector(sel); return el ? { v: el.scrollHeight - el.clientHeight, h: el.scrollWidth - el.clientWidth } : null; };
  return {
    topbar: r('.game-topbar'),
    clock: r('.match-clock'),
    strip: document.querySelectorAll('.strip-player').length,
    dock: r('.bottom-dock'),
    traits: r('.traits-panel'),
    docOverflow: { x: Math.max(0, document.documentElement.scrollWidth - innerWidth), y: Math.max(0, document.documentElement.scrollHeight - innerHeight) },
    dockOverflow: over('.bottom-dock'),
    dockH: dock ? Math.round(getComputedStyle(dock).height ? parseFloat(getComputedStyle(dock).height) : 0) : null,
  };
})()`);
if (phoneLayout.strip !== 8) fail(`phone expect 8 avatars, got ${phoneLayout.strip}`);
if (!phoneLayout.topbar || phoneLayout.topbar.h > 56) fail(`phone topbar too tall: ${JSON.stringify(phoneLayout.topbar)}`);
if (!phoneLayout.clock || phoneLayout.clock.y > 56) fail(`phone clock should be inline in topbar, y=${phoneLayout.clock && phoneLayout.clock.y}`);
if (!phoneLayout.traits) fail('phone traits strip missing');
if (phoneLayout.docOverflow.x > 0 || phoneLayout.docOverflow.y > 0) fail(`phone page overflow ${JSON.stringify(phoneLayout.docOverflow)}`);
if (phoneLayout.dockOverflow && phoneLayout.dockOverflow.v > 10) fail(`phone dock overflow ${JSON.stringify(phoneLayout.dockOverflow)}`);

const allErrors = [...desk.errors, ...phone.errors];
if (allErrors.length) fail(`page errors: ${allErrors.slice(0, 2).join(' | ')}`);

console.log(JSON.stringify({ hint: hint.text, focus, layout, dayCounts: { dark: day.dark.length, badContrast: day.badContrast }, phoneLayout }, null, 1));
console.log('FINAL UI PASS');
desk.close();
phone.close();
process.exit(0);
