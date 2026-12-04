// 开发期：验证字体大小设置、草坪书架和鼠标点击。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9344;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-campaign-${Date.now()}`);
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
async function waitFor(sel, timeout = 9000) { const start = Date.now(); while (Date.now() - start < timeout) { if (await evaluate(`Boolean(document.querySelector(${JSON.stringify(sel)}))`)) return true; await delay(160); } return false; }
async function click(sel) { const ok = await evaluate(`(() => { const el=document.querySelector(${JSON.stringify(sel)}); if(!el) return false; el.click(); return true; })()`); if (!ok) throw new Error(`missing ${sel}`); await delay(300); }
async function shot(name) { const r = await send('Page.captureScreenshot', { format: 'png', fromSurface: true }); await fs.writeFile(path.join(SHOTS, name), Buffer.from(r.data, 'base64')); }
await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1400);
await shot('campaign-title.png');
const fontBefore = await evaluate(`getComputedStyle(document.querySelector('.mode-card .mode-copy b')).fontSize`);
await click('[data-action="open-settings"]');
await waitFor('[data-setting="fontScale"]');
await evaluate(`(() => { const input=document.querySelector('[data-setting="fontScale"]'); input.value='1.2'; input.dispatchEvent(new Event('input',{bubbles:true})); })()`);
await delay(500);
const fontAfter = await evaluate(`getComputedStyle(document.querySelector('.mode-card .mode-copy b')).fontSize`);
const fontVar = await evaluate(`getComputedStyle(document.documentElement).getPropertyValue('--font-scale')`);
const cursorCount = await evaluate(`[...document.querySelectorAll('button')].filter((b) => getComputedStyle(b).cursor !== 'pointer' && !b.disabled).length`);
await shot('campaign-settings-font.png');
await click('[data-action="close-modal"]');
await delay(350);
await click('[data-action="open-campaign"]');
await waitFor('.campaign-book');
const bookCount = await evaluate(`document.querySelectorAll('.campaign-book').length`);
const bookLabel = await evaluate(`document.querySelector('.campaign-book .book-face b')?.textContent`);
await shot('campaign-bookshelf.png');
await click('.campaign-book');
await waitFor('.campaign-level');
const levelCount = await evaluate(`document.querySelectorAll('.campaign-level').length`);
const openLevels = await evaluate(`document.querySelectorAll('.campaign-level.is-open').length`);
const objective = await evaluate(`document.querySelector('.campaign-level .campaign-level-objective')?.textContent`);
await shot('campaign-levels.png');
await click('.campaign-level.is-open');
await waitFor('.game-screen', 12000);
const gameReached = await evaluate(`Boolean(document.querySelector('.game-screen'))`);
const mode = await evaluate(`document.querySelector('.game-screen')?.className`);
await shot('campaign-ingame.png');
const rankAnimation = await evaluate(`(() => {
  const app = window.__jiangding;
  const players = app.state.players || [];
  app.lastStandings = new Map(players.map((p, i) => [p.id, { rank: i + 1, hp: p.hp, eliminated: Boolean(p.eliminated) }]));
  const self = players.find((p) => p.id === app.state.you.id);
  app.lastStandings.set(self.id, { rank: 8, hp: self.hp + 20, eliminated: false });
  app.renderGame();
  const row = document.querySelector('.global-standings .standing-row.is-self');
  return { classes: row?.className || '', animated: row?.className.includes('rank-up') || false };
})()`);
// 直接模拟第一关达成，验证结算与进度记录。
const campaignResult = await evaluate(`(async () => {
  const app = window.__jiangding;
  app.state.you.placement = 1;
  app.campaign.finished = false;
  app.finishCampaign();
  await new Promise((r) => setTimeout(r, 200));
  const success = Boolean(document.querySelector('.campaign-result.is-success'));
  const stored = app.settings.campaign['lawn-1']?.completed === true;
  return { success, stored };
})()`);
await shot('campaign-result.png');
// 模拟第五关奖励，验证小小英雄解锁。
const rewardResult = await evaluate(`(async () => {
  const app = window.__jiangding;
  const mod = await import('/js/campaign-data.js');
  const level = mod.CAMPAIGN_BOOKS[0].levels[4];
  app.closeModal();
  app.campaign = { active: true, bookId: 'lawn', levelId: level.id, level, finished: false, observed: { items: new Set(), traitCounts: {}, maxStreak: 5, maxTraitKinds: 0, maxLevel: 5 } };
  app.state.you.placement = 1;
  app.finishCampaign();
  await new Promise((r) => setTimeout(r, 200));
  return {
    success: Boolean(document.querySelector('.campaign-result.is-success')),
    penny: app.settings.unlockedLegends.includes('penny'),
    stored: app.settings.campaign['lawn-5']?.completed === true,
  };
})()`);
await shot('campaign-reward.png');
console.log(JSON.stringify({ fontBefore, fontAfter, fontVar, cursorCount, bookCount, bookLabel, levelCount, openLevels, objective, gameReached, mode, rankAnimation, campaignResult, rewardResult, errors }, null, 2));
ws.close(); edge.kill(); process.exit(0);
