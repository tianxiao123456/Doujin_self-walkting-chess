// Dev check: verify chibi anime restyle across all unit renderers.
// Front: chibi-face group, chibi-eye pair, chibi-blush, dual highlights,
// chibi-head scale wrapper on humanoid units. Back: back-view class marker,
// no face components (chibi-eye/chibi-blush). Collab units are already
// anime style; only verify they still render and their back strips the face.
import { spawn } from 'node:child_process';
import path from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9392;
const PROFILE = path.join(process.env.TEMP || process.cwd(), `jd-chibi-${Date.now()}`);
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
const fail = (msg) => { throw new Error(msg); };

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:3000/' });
await delay(1200);

const report = await evaluate(`(async () => {
  const art = await import('/js/sprites.js');
  const ids = [
    'peashooter','repeater','snowpea','threepeater','gatlingpea',
    'sunflower','puffshroom','fumeshroom','doomshroom','iceshroom','magnetshroom',
    'wallnut','tallnut','potatomine','cherrybomb','chomper','cactus','melonpult',
    'cobcannon','jalapeno','icequeen','sunflowerqueen',
    'conehead','browncoat','polevaulter','buckethead','footballzombie','gargantuar',
    'flagzombie','newspaperzombie','screendoorzombie','balloonzombie','diggerzombie',
    'pogozombie','jackboxzombie','danceryeti','imp','zomboni','zomboss','dave',
  ];
  const humanoidHeadScale = ['conehead','browncoat','polevaulter','buckethead','footballzombie','gargantuar',
    'flagzombie','newspaperzombie','screendoorzombie','balloonzombie','diggerzombie','pogozombie',
    'jackboxzombie','danceryeti','imp','dave'];
  const missed = [];
  const headMissed = [];
  const backMissed = [];
  for (const id of ids) {
    const svg = art.unitArt(id);
    if (!svg || !svg.includes('<svg')) { missed.push(id + ':no-svg'); continue; }
    if (!svg.includes('chibi-face')) { missed.push(id + ':no-face'); continue; }
    if ((svg.match(/class="chibi-eye"/g) || []).length < 2) { missed.push(id + ':eyes'); continue; }
    if (!svg.includes('chibi-blush')) { missed.push(id + ':blush'); continue; }
    const highlights = (svg.match(/fill="#fff"/g) || []).length;
    if (highlights < 4) { missed.push(id + ':highlights=' + highlights); }
    if (humanoidHeadScale.includes(id) && !svg.includes('chibi-head')) { headMissed.push(id); }
    const back = art.unitArtBack(id);
    if (!back || !back.includes('<svg')) { backMissed.push(id + ':no-svg'); continue; }
    if (!back.includes('back-view')) { backMissed.push(id + ':no-mark'); continue; }
    if (back.includes('chibi-eye') || back.includes('chibi-blush')) { backMissed.push(id + ':face'); continue; }
    if (back === svg) { backMissed.push(id + ':same-as-front'); }
  }

  // —— 人物弈子（有头发）背面：后脑勺应整片被头发覆盖，配件按背面形态绘制 ——
  const collabChecks = [];
  const hairUnits = [
    ['jinx','twin'],['sage','bun'],['hinata','long'],['garen','short'],
    ['naruto','spiky'],['jett','bob'],['xinzhao','pony'],['bard','wavy'],
    ['miku','twin'],['lux','long'],['sakura','bob'],['phoenix','spiky'],
  ];
  for (const [id] of hairUnits) {
    const back = art.unitArtBack(id);
    if (!back.includes('data-part="backhair"')) collabChecks.push(id + ':no-backhair');
    if (back.includes('#263028')) collabChecks.push(id + ':eyes-in-back');
    if (!back.includes('back-view')) collabChecks.push(id + ':no-mark');
  }
  for (const id of ['mundo','ryze','baron','hexbaron']) {
    if (art.unitArtBack(id).includes('data-part="backhair"')) collabChecks.push(id + ':bald-has-backhair');
  }
  if (!art.unitArtBack('jinx').includes('data-part="goggle-strap"')) collabChecks.push('jinx:no-goggle-strap');
  if (art.unitArtBack('jinx').includes('#9fdfe8')) collabChecks.push('jinx:goggle-lenses-in-back');
  if (!art.unitArtBack('naruto').includes('data-part="headband-back"')) collabChecks.push('naruto:no-headband-back');
  if (art.unitArtBack('naruto').includes('#d8d8d0')) collabChecks.push('naruto:front-plate-in-back');
  if (!art.unitArtBack('lux').includes('data-part="crown-band"')) collabChecks.push('lux:no-crown-band');
  if (art.unitArtBack('lux').includes('#fff3ba')) collabChecks.push('lux:tiara-in-back');
  if (art.unitArtBack('kakashi').includes('#242c34')) collabChecks.push('kakashi:mask-in-back');
  if (!art.unitArtBack('uluru').includes('data-part="helmet-back"')) collabChecks.push('uluru:no-helmet-back');
  if (art.unitArtBack('lanling').includes('#1f2934')) collabChecks.push('lanling:mask-accessory-in-back');

  const jinx = art.unitArt('jinx');
  const jinxBack = art.unitArtBack('jinx');
  const dave = art.unitArt('dave');
  return {
    total: ids.length,
    missed,
    headMissed,
    backMissed,
    collabChecks,
    jinxOk: typeof jinx === 'string' && jinx.includes('<svg'),
    jinxBackOk: typeof jinxBack === 'string' && jinxBack.includes('back-view') && !jinxBack.includes('#263028'),
    daveSvgLen: dave.length,
  };
})()`);
console.log(JSON.stringify(report, null, 2));

if (report.missed.length) fail(`chibi markers missing: ${report.missed.join(', ')}`);
if (report.headMissed.length) fail(`chibi-head scale missing: ${report.headMissed.join(', ')}`);
if (report.backMissed.length) fail(`back-view markers/faces wrong: ${report.backMissed.join(', ')}`);
if (report.collabChecks.length) fail(`collab back-view hair/accessory wrong: ${report.collabChecks.join(', ')}`);
if (!report.jinxOk) fail('collab art broken');
if (!report.jinxBackOk) fail('collab back-view broken (face not stripped)');
if (errors.length) fail(`page errors: ${errors.join(' | ')}`);
console.log('CHIBI ART PASS');
ws.close();
edge.kill();
