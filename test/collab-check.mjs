// 开发期：验证联动弈子开关、图鉴与战斗统计/死亡演出。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9345;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-collab-${Date.now()}`);
await fs.mkdir(SHOTS, { recursive: true });
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank'], { stdio: 'ignore' });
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
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result); }
  if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text);
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args?.map((a) => a.value || a.description).join(' '));
});
function send(method, params = {}) { return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result?.value; }
async function waitFor(sel, timeout = 12000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(sel)}))`)) return true; await delay(160); } return false; }
async function click(sel) { const ok = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true; })()`); if (!ok) throw new Error(`missing ${sel}`); await delay(300); }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); await fs.writeFile(path.join(SHOTS, name), Buffer.from(r.data, 'base64')); }
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1500);
// 开启联动
await click('[data-action="open-settings"]');
await waitFor('[data-setting="collabEnabled"]');
await evaluate(`(() => { const input=document.querySelector('[data-setting="collabEnabled"]'); input.click(); })()`);
await delay(450);
await shot('collab-setting.png');
await click('[data-action="close-modal"]');
await delay(300);
// 图鉴应包含 77 名弈子
await click('[data-action="open-codex"]');
await waitFor('.codex-unit-grid');
await delay(400);
const codex = await evaluate(`({ cards: document.querySelectorAll('.codex-unit-card').length, collab: document.querySelectorAll('.codex-collab-tag').length, text: document.querySelector('.codex-filter-row em')?.textContent })`);
await shot('collab-codex.png');
await evaluate(`(() => { const body=document.querySelector('.codex-body'); if(body) body.scrollTop = body.scrollHeight; })()`);
await delay(500);
await shot('collab-codex-bottom.png');
await click('[data-action="codex-cost"][data-cost="5"]');
await delay(350);
await evaluate(`(() => { const body=document.querySelector('.codex-body'); if(body) body.scrollTop = 0; })()`);
await shot('collab-five-cost.png');
await evaluate(`document.querySelector('[data-action="codex-unit"][data-unit-id="hexbaron"]')?.click()`);
await waitFor('.codex-unit-detail');
await delay(350);
const hexDetail = await evaluate(`({
  title: document.querySelector('.codex-unit-detail .modal-title')?.textContent || '',
  lock: document.querySelector('.codex-unlock-note')?.textContent?.trim() || '',
  stats: [...document.querySelectorAll('.codex-stat-grid span')].map((el) => el.textContent.trim()),
})`);
await shot('hexbaron-detail.png');
await click('[data-action="close-modal"]');
await delay(300);
await click('[data-action="open-codex"]');
await waitFor('.codex-unit-grid');
await click('[data-action="codex-cost"][data-cost="3"]');
await delay(300);
await evaluate(`document.querySelector('[data-action="codex-unit"][data-unit-id="jinx"]')?.click()`);
await waitFor('.codex-unit-detail');
await delay(350);
const jinxDetail = await evaluate(`({
  title: document.querySelector('.codex-unit-detail .modal-title')?.textContent || '',
  stats: [...document.querySelectorAll('.codex-stat-grid span')].map((el) => el.textContent.trim()),
  traits: [...document.querySelectorAll('.codex-unit-detail .trait-pill')].map((el) => el.textContent.trim()),
  ability: document.querySelector('.codex-unit-detail .codex-ability-box p')?.textContent?.trim() || '',
})`);
await shot('jinx-detail.png');
await click('[data-action="close-modal"]');
await delay(300);
// 开始人机，开启联动后服务器应把联动单位放入牌库。
await click('[data-action="open-solo"]');
await waitFor('[data-action="start-solo"]');
await click('[data-action="select-difficulty"][data-difficulty="sprout"]');
await click('[data-action="start-solo"]');
await waitFor('.game-screen', 12000);
await delay(800);
await evaluate(`(() => {
  const card = document.querySelector('.shop-card[data-action="buy"]');
  if (!card) return false;
  const r = card.getBoundingClientRect();
  card.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  return true;
})()`);
await delay(260);
await shot('unit-tooltip.png');
const solo = await evaluate(`({ collabSetting: window.__jiangding.settings.collabEnabled, room: window.__jiangding.state?.room?.collabEnabled, shop: (window.__jiangding.state?.you?.shop || []).map(s => s?.unitId).filter(Boolean) })`);
// 刷新两次，确认联动单位确实从服务端牌库进入商店。
const shops = [solo.shop];
for (let i = 0; i < 2; i += 1) {
  await click('[data-action="reroll"]');
  await delay(450);
  shops.push(await evaluate(`(window.__jiangding.state?.you?.shop || []).map(s => s?.unitId).filter(Boolean)`));
}
const collabInShop = shops.flat().filter((id) => /^(yao|lan|baron|hexbaron|redwolf|naruto|miku|shoko|angela|marco|taiyi|lux|jarvan|jayce|diana|kakashi|bee|zhangliang|nezha|chengyaojin|lanling|bard|xinzhao|ziggs|weilong|vi|jinx|mundo|lucian|garen|ryze|hackclaw|sasuke|sakura|anon|uluru|itachi|hinata|kasumi|arisu|yukina|uika)$/.test(id));
// 买一个并上阵；打一场以触发完整战斗播放和 5 秒统计。
await click('.shop-card[data-action="buy"]');
await delay(550);
await evaluate(`(() => { const u=document.querySelector('.bench-slot .unit-token'); if(u) u.click(); document.querySelector('.own-cell[data-index="10"]')?.click(); })()`);
await delay(350);
await evaluate(`document.querySelector('.own-cell .unit-token')?.click()`);
await delay(300);
await shot('unit-inspector.png');
await delay(550);
await click('[data-action="ready"]');
await waitFor('.battle-screen', 8000);
await delay(2200);
await shot('battle-action.png');
const victoryFound = await waitFor('.battle-victory-banner', 45000);
if (victoryFound) {
  await delay(300);
  await shot('battle-victory.png');
}
const statsFound = await waitFor('.battle-stats-overlay', 15000);
if (statsFound) await shot('battle-stats.png');
const stats = statsFound ? await evaluate(`({ rows: document.querySelectorAll('.combat-stat-row').length, countdown: document.querySelector('.battle-stats-countdown')?.textContent, deaths: document.querySelectorAll('.battle-unit.is-dead, .battle-death-soul').length })`) : null;
console.log(JSON.stringify({ codex, hexDetail, jinxDetail, solo, shops, collabInShop, victoryFound, statsFound, stats, errors }, null, 2));
ws.close(); edge.kill(); process.exit(0);
