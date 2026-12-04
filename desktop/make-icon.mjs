// Generate desktop/icon.ico from public/favicon.svg using headless Edge
// (render at 256px, capture PNG, pack single-image ICO). Zero npm deps.
// Usage: node desktop/make-icon.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const svgPath = path.join(root, 'public', 'favicon.svg');
const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'icon.ico');
const svg = fs.readFileSync(svgPath, 'utf8');
const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#000}svg{width:100vw;height:100vh;display:block}</style></head><body>${svg}</body></html>`;
const dataUrl = `data:text/html;base64,${Buffer.from(html).toString('base64')}`;

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9402;
const PROFILE = path.join(process.env.TEMP || root, `jd-icon-${Date.now()}`);
const edge = spawn(EDGE, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, '--window-size=256,256', 'about:blank'], { stdio: 'ignore' });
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
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    if (msg.error) reject(new Error(JSON.stringify(msg.error)));
    else resolve(msg.result);
  }
});
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 256, height: 256, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: dataUrl });
await delay(700);
const shot = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
const png = Buffer.from(shot.data, 'base64');
ws.close();
edge.kill();

// PNG sanity: signature + IHDR dimensions 256x256.
if (png.readUInt32BE(0) !== 0x89504e47) throw new Error('capture is not a PNG');
const w = png.readUInt32BE(16);
const h = png.readUInt32BE(20);
if (w !== 256 || h !== 256) throw new Error(`unexpected size ${w}x${h}`);

// Pack single-image ICO (PNG-in-ICO, valid since Vista).
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(1, 4);
const entry = Buffer.alloc(16);
entry.writeUInt8(0, 0); // 256 -> 0
entry.writeUInt8(0, 1);
entry.writeUInt8(0, 2); // colors
entry.writeUInt8(0, 3);
entry.writeUInt16LE(1, 4); // planes
entry.writeUInt16LE(32, 6); // bpp
entry.writeUInt32LE(png.length, 8);
entry.writeUInt32LE(22, 12); // offset
fs.writeFileSync(outPath, Buffer.concat([header, entry, png]));
console.log(`icon.ico written: ${fs.statSync(outPath).size} bytes (256x256 PNG-in-ICO)`);
