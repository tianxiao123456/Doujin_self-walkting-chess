// 开发期：检查设置、图鉴、新手教程、小小英雄、装备栏与新战斗 UI。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9338;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-feature-${Date.now()}`);
await fs.mkdir(SHOTS, { recursive: true });
const edge = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--no-default-browser-check', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`, '--window-size=1440,900', 'about:blank',
], { stdio: 'ignore' });
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
async function getTarget() {
  for (let i = 0; i < 40; i += 1) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) return page;
    } catch {}
    await delay(250);
  }
  throw new Error('no target');
}
const page = await getTarget();
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', reject, { once: true }); });
let seq = 0; const pending = new Map();
const pageErrors = [];
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); if (msg.error) reject(new Error(JSON.stringify(msg.error))); else resolve(msg.result); }
  if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'exception');
  if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') pageErrors.push(msg.params.args?.map((a) => a.value || a.description).join(' '));
});
function send(method, params = {}) { return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); }); }
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function waitFor(selector, timeout = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`)) return true;
    await delay(160);
  }
  return false;
}
async function shot(name) {
  const result = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await fs.writeFile(path.join(SHOTS, name), Buffer.from(result.data, 'base64'));
}
async function click(selector) {
  const ok = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(selector)}); if(!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error(`click failed: ${selector}`);
  await delay(280);
}
async function state() {
  return evaluate(`window.__jdState ? window.__jdState() : (globalThis.__app?.state || null)`);
}
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1500);
await shot('feature-title.png');
await click('[data-action="open-profile"]');
await waitFor('.legend-choice-grid');
await delay(250);
await shot('feature-profile.png');
await click('.legend-choice[data-legend="zomboss"]');
await click('[data-action="save-profile"]');
await delay(400);
await shot('feature-title-zomboss.png');

await click('[data-action="open-settings"]');
await waitFor('.settings-modal');
await delay(300);
await shot('feature-settings.png');
await click('[data-action="run-network-check"]');
await delay(1000);
await shot('feature-settings-network.png');
// 修改主题与界面缩放，验证实时应用。
await evaluate(`(() => { const input=document.querySelector('[data-setting="uiScale"]'); input.value='1.06'; input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
await delay(200);
await click('[data-action="select-board-theme"][data-theme="frost"]');
await delay(300);
await shot('feature-settings-frost.png');
await click('.settings-modal [data-action="close-modal"]');
await delay(250);

await click('[data-action="open-codex"]');
await waitFor('.codex-modal');
await delay(300);
await shot('feature-codex-units.png');
await click('[data-action="codex-tab"][data-tab="items"]');
await delay(300);
await shot('feature-codex-items.png');
await click('.codex-modal [data-action="close-modal"]');
await delay(200);

await click('[data-action="open-tutorial"]');
await waitFor('.tutorial-modal');
await delay(250);
await shot('feature-tutorial.png');
await click('.tutorial-actions [data-action="tutorial-page"][data-page="1"]');
await delay(240);
await shot('feature-tutorial-2.png');
await click('[data-action="tutorial-skip"]');
await delay(200);

// 开始一局，检查小小英雄与装备栏。
await click('[data-action="open-solo"]');
await waitFor('[data-action="start-solo"]');
await click('[data-action="start-solo"]');
await waitFor('.game-screen');
await delay(700);
await shot('feature-game-empty.png');
// 买下第一张牌并放到棋盘中央。
const bought = await evaluate(`(() => { const el=document.querySelector('.shop-card[data-action="buy"]'); if(!el) return false; el.click(); return true; })()`);
await delay(700);
await shot('feature-game-bought.png');
const ownedHighlighted = await evaluate(`(() => {
  const app = window.__jiangding;
  const you = app.state?.you;
  const owned = (you?.bench || []).find(Boolean)?.unitId;
  if (!owned) return false;
  const slot = (you.shop || []).find((entry) => entry?.unitId && entry.unitId !== owned);
  if (!slot) return false;
  slot.unitId = owned;
  app.renderGame();
  return true;
})()`);
await delay(350);
await shot('feature-shop-owned.png');
const ownedCards = await evaluate(`[...document.querySelectorAll('.shop-card.is-owned')].map((el) => ({ name: el.querySelector('.shop-info b')?.textContent, classes: el.className, border: getComputedStyle(el).borderColor, pill: el.querySelector('.owned-pill')?.textContent.trim() }))`);
const placed = await evaluate(`(() => {
  const unit = document.querySelector('.bench-slot .unit-token');
  if(!unit) return false;
  unit.click();
  return true;
})()`);
await delay(200);
const cellOk = await evaluate(`(() => { const c=document.querySelector('.own-cell[data-index="10"]'); if(!c) return false; c.click(); return true; })()`);
await delay(700);
await shot('feature-game-placed.png');
// 起始装备：选中装备，再点击棋盘上的弈子。
const itemSelected = await evaluate(`(() => { const el=document.querySelector('.item-shelf-chip'); if(!el) return false; el.click(); return true; })()`);
await delay(350);
await shot('feature-game-item-selected.png');
const equipClick = await evaluate(`(() => { const el=document.querySelector('.own-cell.has-unit .unit-token'); if(!el) return false; el.click(); return true; })()`);
await delay(800);
await shot('feature-game-item-equipped.png');
const itemState = await evaluate(`(() => ({ shelf: document.querySelectorAll('.item-shelf-chip').length, unitPips: document.querySelectorAll('.own-cell.has-unit .token-items > span').length, inspectorItems: document.querySelectorAll('.unit-inspector .unit-item-pill').length }))()`);
const metrics = await evaluate(`(() => {
  const q=(s)=>document.querySelector(s); const get=(s)=>{const e=q(s);if(!e)return null;const r=e.getBoundingClientRect();return {t:+r.top.toFixed(1),b:+r.bottom.toFixed(1),l:+r.left.toFixed(1),r:+r.right.toFixed(1),w:+r.width.toFixed(1),h:+r.height.toFixed(1)}};
  return {viewport:{w:innerWidth,h:innerHeight}, scale:getComputedStyle(document.documentElement).getPropertyValue('--ui-scale'), theme:document.body.dataset.boardTheme, legend:get('.legend-presence'), itemShelf:get('.item-shelf'), shop:get('.dock-shop'), dock:get('.bottom-dock')};
})()`);
console.log(JSON.stringify({ bought, ownedHighlighted, ownedCards, placed, cellOk, itemSelected, equipClick, itemState, metrics }, null, 2));
console.log('PAGE_ERRORS', JSON.stringify(pageErrors));
ws.close(); edge.kill(); process.exit(0);
