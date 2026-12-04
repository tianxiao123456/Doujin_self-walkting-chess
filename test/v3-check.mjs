// 开发期检查：界面复制锁定 / 弈子前排后排提示 / 对局结算页面与主页对局记录。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9361;
const ROOT = path.resolve(process.cwd());
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-v3-${Date.now()}`);
await fs.mkdir(path.join(ROOT, 'test', 'shots'), { recursive: true });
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
const pageErrors = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
  }
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
    pageErrors.push(msg.params.args?.map((a) => a.value || a.description).join(' '));
  }
});
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function waitFor(selector, timeout = 9000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return true;
    await delay(160);
  }
  return false;
}
async function click(selector) {
  const ok = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`click failed: ${selector}`);
  await delay(320);
}
const fail = (msg) => {
  throw new Error(msg);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(6500);

// —— 1) 界面复制锁定 ——
const bodySelect = await evaluate(`getComputedStyle(document.body).userSelect`);
if (bodySelect !== 'none') fail(`body user-select should be none, got ${bodySelect}`);
const copyBlocked = await evaluate(`(() => {
  const el = document.querySelector('.game-logo') || document.body;
  const ev = new Event('copy', { cancelable: true, bubbles: true });
  el.dispatchEvent(ev);
  return ev.defaultPrevented;
})()`);
if (!copyBlocked) fail('copy event on UI text should be prevented');
await click('[data-action="open-profile"]');
if (!(await waitFor('#profile-name'))) fail('profile modal missing');
const inputChecks = await evaluate(`(() => {
  const input = document.querySelector('#profile-name');
  if (!input) return null;
  const ev = new Event('copy', { cancelable: true, bubbles: true });
  input.dispatchEvent(ev);
  return { select: getComputedStyle(input).userSelect, prevented: ev.defaultPrevented };
})()`);
if (!inputChecks || inputChecks.select === 'none') fail('input user-select should stay selectable');
if (inputChecks?.prevented) fail('copy inside input should be allowed');
await click('[data-action="close-modal"]');
await delay(300);

// —— 2) 主页对局记录入口 + 空状态 ——
if (!(await waitFor('[data-action="open-match-history"]'))) fail('title history button missing');
await click('[data-action="open-match-history"]');
if (!(await waitFor('.history-modal'))) fail('history modal missing');
if (!(await waitFor('.history-empty'))) fail('history empty state missing');
await evaluate(`(() => { document.querySelector('[data-action="close-modal"]')?.click(); return true; })()`);
await delay(300);

// —— 3) 注入一条历史记录：结算页面渲染 ——
const seeded = await evaluate(`(() => {
  const match = {
    id: 'TST01',
    savedAt: Date.now(),
    selfId: 'p1',
    mode: 'solo',
    difficulty: 'normal',
    round: 18,
    roundLabel: '4-3',
    players: [
      { id: 'p1', name: '戴夫的门徒', avatar: 'dave', legend: 'dave', isBot: false, hp: 34, level: 6, placement: 2, eliminated: true, wins: 5,
        units: [
          { unitId: 'peashooter', star: 2, items: [], cell: 3 },
          { unitId: 'wallnut', star: 1, items: [], cell: 10 },
          { unitId: 'sunflower', star: 2, items: [], cell: 17 },
        ],
        traits: [ { id: 'garden', name: '庭院', icon: '🌻', color: '#9be96a', count: 3, tier: 1, text: '庭院弈子获得强化。' } ] },
      { id: 'p2', name: '机器人园丁', avatar: 'browncoat', legend: 'zomboss', isBot: true, hp: 100, level: 7, placement: 1, eliminated: false, wins: 6,
        units: [
          { unitId: 'conehead', star: 2, items: [], cell: 1 },
          { unitId: 'jinx', star: 1, items: [], cell: 15 },
        ],
        traits: [ { id: 'grave', name: '墓地', icon: '🪦', color: '#b78cff', count: 2, tier: 1, text: '墓地弈子获得强化。' } ] },
    ],
  };
  localStorage.setItem('jiangding_match_history_v1', JSON.stringify([match]));
  return true;
})()`);
if (!seeded) fail('failed to seed history');
await click('[data-action="open-match-history"]');
if (!(await waitFor('.history-row'))) fail('history row missing after seed');
const rowCount = await evaluate(`document.querySelectorAll('.history-row').length`);
if (rowCount !== 1) fail(`expected 1 history row, got ${rowCount}`);
await click('.history-row');
if (!(await waitFor('.match-summary-modal'))) fail('summary modal missing');
const summaryChecks = await evaluate(`(() => ({
  players: document.querySelectorAll('.summary-player-row').length,
  units: document.querySelectorAll('.summary-unit').length,
  chips: document.querySelectorAll('.row-hint-chip').length,
  traits: document.querySelectorAll('.summary-trait').length,
  front: document.body.innerText.includes('前排'),
  back: document.body.innerText.includes('后排'),
  selected: document.querySelector('.summary-player-row.is-selected')?.textContent || '',
}))()`);
if (summaryChecks.players !== 2) fail(`expected 2 player rows, got ${summaryChecks.players}`);
if (summaryChecks.units !== 3) fail(`expected 3 unit cards for self, got ${summaryChecks.units}`);
if (summaryChecks.chips !== 3) fail(`expected 3 row-hint chips for self, got ${summaryChecks.chips}`);
if (summaryChecks.traits < 1) fail('summary traits missing');
if (!summaryChecks.front || !summaryChecks.back) fail('front/back grouping missing');
if (!summaryChecks.selected.includes('戴夫的门徒')) fail('default selected player should be self');
// 切换到第二名玩家
const second = await evaluate(`(() => {
  const rows = [...document.querySelectorAll('.summary-player-row')];
  const target = rows.find((r) => !r.classList.contains('is-self')) || rows[1];
  target.click();
  return rows.indexOf(target);
})()`);
await delay(350);
const reselected = await evaluate(`document.querySelector('.summary-player-row.is-selected')?.textContent || ''`);
if (!reselected || reselected.includes('戴夫的门徒')) fail('summary player switch failed');
const otherUnits = await evaluate(`document.querySelectorAll('.summary-unit').length`);
if (otherUnits !== 2) fail(`expected 2 unit cards after switching, got ${otherUnits}`);
// 返回对局记录（来自历史入口时应有返回按钮）
await click('.match-summary-modal [data-action="open-match-history"]');
if (!(await waitFor('.history-modal'))) fail('back to history modal failed');
// 双写保护：同一局重复 capture 不产生重复记录
const dedup = await evaluate(`(() => {
  const before = JSON.parse(localStorage.getItem('jiangding_match_history_v1')).length;
  window.__jiangding.captureMatchSummary();
  window.__jiangding.captureMatchSummary();
  const after = JSON.parse(localStorage.getItem('jiangding_match_history_v1')).length;
  return { before, after };
})()`);
if (dedup.before !== dedup.after) fail(`duplicate summary captured: ${JSON.stringify(dedup)}`);
// 清空记录
await click('[data-action="history-clear"]');
if (!(await waitFor('.history-empty'))) fail('history clear failed');
await evaluate(`(() => { document.querySelector('[data-action="close-modal"]')?.click(); return true; })()`);
await delay(300);

// —— 4) 结算页面入口按钮（直接构造 gameover 状态渲染） ——
const resultButton = await evaluate(`(() => {
  const app = window.__jiangding;
  const base = JSON.parse(localStorage.getItem('jiangding_match_history_v1') || '[]');
  const match = {
    id: 'TST02', savedAt: Date.now(), selfId: 'p1', mode: 'solo', difficulty: 'normal',
    round: 20, roundLabel: '5-5',
    players: [
      { id: 'p1', name: '戴夫的门徒', avatar: 'dave', legend: 'dave', isBot: false, hp: 0, level: 6, placement: 2, eliminated: true, wins: 4, units: [], traits: [] },
      { id: 'p2', name: '机器人园丁', avatar: 'browncoat', legend: 'zomboss', isBot: true, hp: 3, level: 7, placement: 1, eliminated: false, wins: 7, units: [], traits: [] },
    ],
  };
  app.state = {
    you: match.players[0],
    room: { id: match.id, phase: 'gameover', round: 20, roundLabel: '5-5', difficulty: 'normal' },
    players: match.players,
  };
  app.mode = 'solo';
  app.captureMatchSummary();
  app.renderResult();
  return {
    screen: app.screen,
    button: Boolean(document.querySelector('[data-action="open-match-summary"]')),
  };
})()`);
if (resultButton.screen !== 'result') fail(`expected result screen, got ${resultButton.screen}`);
if (!resultButton.button) fail('result screen settlement button missing');
await click('[data-action="open-match-summary"]');
if (!(await waitFor('.match-summary-modal'))) fail('settlement from result missing');
await evaluate(`(() => { document.querySelector('[data-action="close-modal"]')?.click(); return true; })()`);
await delay(250);

// —— 5) 进入对局：资料面板与 tooltip 的站位提示 ——
await evaluate(`(() => { window.__jiangding.renderTitle(); return true; })()`);
await delay(500);
await click('[data-action="open-solo"]');
if (!(await waitFor('[data-action="start-solo"]'))) fail('solo modal missing');
await click('[data-action="start-solo"]');
if (!(await waitFor('.game-screen', 15000))) fail('game screen missing after solo start');
await delay(600);
// 购买一张弈子（可能需要重试：按钮有短暂 actionLock）
let benchTokens = 0;
for (let attempt = 0; attempt < 4 && benchTokens === 0; attempt += 1) {
  await evaluate(`(() => { const card = document.querySelector('.shop-card[data-action="buy"]'); if (!card) return false; card.click(); return true; })()`);
  await delay(700);
  benchTokens = await evaluate(`document.querySelectorAll('.bench-slot .unit-token').length`);
}
if (benchTokens === 0) {
  const diag = await evaluate(`(() => { const app = window.__jiangding; const you = app.state?.you || {}; return { gold: you.gold, bench: (you.bench || []).filter(Boolean).length, phase: app.state?.room?.phase }; })()`);
  fail(`bench token missing after buy: ${JSON.stringify(diag)}`);
}
let inspectorHint = '';
const hintStart = Date.now();
while (Date.now() - hintStart < 4000 && !/前排|后排/.test(inspectorHint)) {
  await evaluate(`document.querySelector('.bench-slot .unit-token')?.click()`);
  await delay(350);
  inspectorHint = await evaluate(`(() => {
    const badge = document.querySelector('.unit-inspector .row-hint-badge');
    return badge ? badge.textContent.trim() : '';
  })()`);
}
if (!/前排|后排/.test(inspectorHint)) fail(`inspector row hint missing, got "${inspectorHint}"`);
const tooltipHint = await evaluate(`(() => {
  const token = document.querySelector('.bench-slot .unit-token');
  if (!token) return '';
  token.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: 300, clientY: 300 }));
  const el = document.querySelector('#tooltip-root .ut-row-hint');
  return el ? el.textContent.trim() : '';
})()`);
if (!/站位 · (前排|后排)/.test(tooltipHint)) fail(`tooltip row hint missing, got "${tooltipHint}"`);

// —— 6) 图鉴详情站位提示 ——
await evaluate(`(() => { window.__jiangding.openCodex('units'); return true; })()`);
await delay(500);
await click('.codex-unit-card');
if (!(await waitFor('.codex-unit-detail'))) fail('codex detail missing');
const codexHint = await evaluate(`(() => {
  const el = document.querySelector('.codex-unit-detail .codex-row-hint');
  return el ? el.textContent.trim() : '';
})()`);
if (!/前排|后排/.test(codexHint)) fail(`codex row hint missing, got "${codexHint}"`);
await click('[data-action="close-modal"]');

// 汇总
if (pageErrors.length) {
  fail(`page errors: ${pageErrors.slice(0, 3).join(' | ')}`);
}
console.log('V3 FEATURES PASS');
ws.close();
edge.kill();
try {
  await fs.rm(PROFILE, { recursive: true, force: true });
} catch {}
process.exit(0);
