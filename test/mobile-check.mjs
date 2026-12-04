// 开发期：验证手机横屏布局（844×390、915×412）。
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9350;
const ROOT = path.resolve(process.cwd());
const SHOTS = path.join(ROOT, 'test', 'shots');
const PROFILE = path.join(process.env.TEMP || ROOT, `jd-mobile-${Date.now()}`);
await fs.mkdir(SHOTS, { recursive: true });
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=844,390', 'about:blank'], { stdio: 'ignore' });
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
async function setup(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
  await delay(1300);
}
await send('Page.enable'); await send('Runtime.enable');
await setup(844, 390);
await delay(400);
await shot('mobile-title-844x390.png');
await click('[data-action="open-solo"]');
await waitFor('[data-action="start-solo"]');
await click('[data-action="start-solo"]');
await waitFor('.game-screen', 12000);
await delay(1000);
const metrics = await evaluate(`(() => {
  const q = (s) => { const el=document.querySelector(s); if(!el) return null; const r=el.getBoundingClientRect(); return {t:Math.round(r.top),b:Math.round(r.bottom),l:Math.round(r.left),r:Math.round(r.right),w:Math.round(r.width),h:Math.round(r.height),scrollH:el.scrollHeight,scrollW:el.scrollWidth}; };
  return {
    viewport:{w:innerWidth,h:innerHeight},
    screen:q('.game-screen'),
    layout:q('.game-layout'),
    topbar:q('.game-topbar'),
    board:q('.board'),
    dock:q('.bottom-dock'),
    shop:q('.shop-shell'),
    shopCard:q('.shop-card'),
    bench:q('.bench'),
    ready:q('.dock-ready'),
    command:q('.dock-command'),
    readyButton:q('.dock-ready .ready-button'),
    readyStyle:(()=>{const el=document.querySelector('.dock-ready'),s=getComputedStyle(el);return {display:s.display,width:s.width,overflow:s.overflow,padding:s.padding,cols:s.gridTemplateColumns,rows:s.gridTemplateRows};})(),
    readyButtonStyle:(()=>{const el=document.querySelector('.dock-ready .ready-button'),s=el?getComputedStyle(el):null;return s?{display:s.display,width:s.width,height:s.height,font:s.fontSize,color:s.color,overflow:s.overflow,whiteSpace:s.whiteSpace,writingMode:s.writingMode}:null;})(),
    dockStyle:(()=>{const el=document.querySelector('.bottom-dock'),s=getComputedStyle(el);return {pos:s.position,display:s.display,rows:s.gridTemplateRows,cols:s.gridTemplateColumns,align:s.alignItems,justify:s.justifyItems,pad:s.padding,gap:s.gap,height:s.height,overflow:s.overflow};})(),
    playStyle:(()=>{const el=document.querySelector('.dock-play'),s=getComputedStyle(el);return {pos:s.position,display:s.display,height:s.height,minHeight:s.minHeight,flex:s.flex,gridRow:s.gridRow,alignSelf:s.alignSelf,transform:s.transform,top:s.top,bottom:s.bottom,overflow:s.overflow};})(),
    commandStyle:(()=>{const el=document.querySelector('.dock-command'),s=getComputedStyle(el);return {pos:s.position,display:s.display,height:s.height,gridRow:s.gridRow,alignSelf:s.alignSelf,transform:s.transform,top:s.top,bottom:s.bottom};})(),
    overflowX:document.documentElement.scrollWidth > innerWidth,
    overflowY:document.documentElement.scrollHeight > innerHeight,
    enemyCells:document.querySelectorAll('.board-cell.enemy-cell').length,
    visibleEnemy: [...document.querySelectorAll('.board-cell.enemy-cell')].filter((el)=>getComputedStyle(el).display!=='none').length,
  };
})()`);
await shot('mobile-844x390.png');
// 触屏流程：点商店购买 → 点备战席选中 → 点棋盘空格上阵。
const buy = await evaluate(`(() => { const card=document.querySelector('.shop-card[data-action="buy"]'); if(!card) return false; card.click(); return true; })()`);
await delay(700);
const beforeBench = await evaluate(`document.querySelectorAll('.bench-slot.has-unit').length`);
await evaluate(`document.querySelector('.bench-slot.has-unit .unit-token')?.click()`);
await delay(350);
await evaluate(`document.querySelector('.own-cell[data-index="10"]')?.click()`);
await delay(700);
const touchFlow = await evaluate(`(() => ({ buy:${buy}, benchBefore:${beforeBench}, boardCount:document.querySelectorAll('.own-cell.has-unit').length, boardMap:Object.keys(window.__jiangding.state?.you?.boardMap||{}).length, bench:document.querySelectorAll('.bench-slot.has-unit').length }))()`);
// 点击棋盘弈子，检查资料抽屉。
await evaluate(`document.querySelector('.own-cell.has-unit .unit-token')?.click()`);
await delay(500);
const inspector = await evaluate(`(() => { const el=document.querySelector('.unit-inspector'); if(!el) return null; const r=el.getBoundingClientRect(); return {t:Math.round(r.top),b:Math.round(r.bottom),w:Math.round(r.width),visible:r.top>=0&&r.bottom<=innerHeight}; })()`);
await shot('mobile-inspector-844x390.png');
// 进入战斗，检查战斗界面在手机横屏下是否可用。
await evaluate(`document.querySelector('[data-action="clear-selection"]')?.click()`);
await delay(200);
await evaluate(`document.querySelector('.dock-ready .ready-button')?.click()`);
await waitFor('.battle-screen', 12000);
await delay(1200);
let walkMax = 0;
for (let i = 0; i < 14; i += 1) {
  walkMax = Math.max(walkMax, await evaluate(`document.querySelectorAll('.battle-unit.is-walking').length`));
  await delay(100);
}
const battle = await evaluate(`(() => { const el=document.querySelector('.battle-screen'); const unit=document.querySelector('.battle-unit'); if(!el) return null; const r=el.getBoundingClientRect(); const s=unit?getComputedStyle(unit):null; return {t:Math.round(r.top),b:Math.round(r.bottom),h:Math.round(r.height),scrollH:el.scrollHeight,board:document.querySelector('.battle-board')?.getBoundingClientRect().width||0,walkMax:${walkMax},unitTranslate:s?.translate||'',unitLeft:s?.left||''}; })()`);
await shot('mobile-battle-844x390.png');
// 915×412 复查。
await send('Emulation.setDeviceMetricsOverride', { width: 915, height: 412, deviceScaleFactor: 1, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
await delay(600);
await shot('mobile-915x412.png');
console.log(JSON.stringify({ metrics, touchFlow, inspector, battle, errors }, null, 2));
ws.close(); edge.kill(); process.exit(0);
