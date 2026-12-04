// 僵顶之战 · HTTP / SSE / 局域网发现服务器
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import dgram from 'node:dgram';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { RoomManager, getLanAddresses, sanitizeName } from './room.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const SHARED_DIR = path.join(ROOT, 'shared');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const DISCOVERY_PORT = Number(process.env.DISCOVERY_PORT || 47821);
const INSTANCE_ID = crypto.randomUUID();
const APP_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version || '1.7.0';
  } catch {
    return '1.7.0';
  }
})();
const GAME_NAME = '僵顶之战';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const manager = new RoomManager();
const sseConnections = new Set();

// ———————————————————————— 工具 ————————————————————————

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { ok: false, message });
}

async function readJson(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('JSON 格式错误'));
      }
    });
    req.on('error', reject);
  });
}

function safeResolve(base, relativePath) {
  const resolved = path.resolve(base, relativePath);
  if (resolved !== base && !resolved.startsWith(base + path.sep)) return null;
  return resolved;
}

function localUrl() {
  const lan = getLanAddresses();
  return `http://${lan[0]?.address || '127.0.0.1'}:${PORT}`;
}

// ———————————————————————— 局域网发现 ————————————————————————

const peers = new Map();
let udpSocket = null;
let udpReady = false;

function currentBeacon(type = 'beacon') {
  return {
    magic: 'jiangding-lan-v1',
    type,
    instanceId: INSTANCE_ID,
    game: GAME_NAME,
    httpPort: PORT,
    host: os.hostname(),
    rooms: manager.summarizeAllRooms(),
    at: Date.now(),
  };
}

function handleUdpMessage(message, rinfo) {
  let payload;
  try {
    payload = JSON.parse(message.toString('utf8'));
  } catch {
    return;
  }
  if (!payload || payload.magic !== 'jiangding-lan-v1' || payload.instanceId === INSTANCE_ID) return;
  if (payload.type === 'query') {
    if (udpSocket && udpReady) {
      const reply = Buffer.from(JSON.stringify(currentBeacon('beacon')));
      udpSocket.send(reply, rinfo.port, rinfo.address, () => {});
    }
    return;
  }
  if (payload.type !== 'beacon') return;
  peers.set(payload.instanceId, {
    instanceId: payload.instanceId,
    address: rinfo.address,
    httpPort: Number(payload.httpPort) || 3000,
    game: payload.game || GAME_NAME,
    host: payload.host || '',
    rooms: Array.isArray(payload.rooms) ? payload.rooms : [],
    lastSeen: Date.now(),
  });
}

function broadcastQuery() {
  if (!udpSocket || !udpReady) return;
  const payload = Buffer.from(JSON.stringify(currentBeacon('query')));
  const targets = new Set(['255.255.255.255']);
  for (const item of getLanAddresses()) {
    const parts = item.address.split('.');
    if (parts.length === 4) targets.add([parts[0], parts[1], parts[2], '255'].join('.'));
  }
  for (const address of targets) {
    try {
      udpSocket.send(payload, DISCOVERY_PORT, address, () => {});
    } catch {
      // 某些网络接口禁止广播，忽略即可，IP 联机仍然可用。
    }
  }
  // 同时向本机回环端口发一份，便于一台机器开多个测试实例时发现。
  try {
    udpSocket.send(payload, DISCOVERY_PORT, '127.0.0.1', () => {});
  } catch {
    // ignore
  }
}

function startDiscovery() {
  try {
    udpSocket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    udpSocket.on('message', handleUdpMessage);
    udpSocket.on('error', (error) => {
      console.warn(`[局域网发现] UDP 错误：${error.message}。IP 联机仍然可用。`);
    });
    udpSocket.bind(DISCOVERY_PORT, '0.0.0.0', () => {
      udpReady = true;
      udpSocket.setBroadcast(true);
      console.log(`[局域网发现] UDP ${DISCOVERY_PORT} 已就绪，本机地址 ${lanAddressesText()}`);
      const beaconInterval = setInterval(() => {
        if (!udpReady) return;
        const payload = Buffer.from(JSON.stringify(currentBeacon('beacon')));
        const targets = new Set(['255.255.255.255']);
        for (const item of getLanAddresses()) {
          const parts = item.address.split('.');
          if (parts.length === 4) targets.add([parts[0], parts[1], parts[2], '255'].join('.'));
        }
        for (const address of targets) {
          try {
            udpSocket.send(payload, DISCOVERY_PORT, address, () => {});
          } catch {
            // ignore
          }
        }
      }, 3500);
      beaconInterval.unref?.();
    });
  } catch (error) {
    console.warn(`[局域网发现] 无法启动：${error.message}。IP 联机仍然可用。`);
  }
}

function lanAddressesText() {
  const addresses = getLanAddresses();
  return addresses.length ? addresses.map((a) => a.address).join(', ') : '未检测到局域网 IP';
}

function discoverRooms() {
  broadcastQuery();
  return new Promise((resolve) => {
    setTimeout(() => {
      const now = Date.now();
      const list = [];
      // 本机房间也列出，方便同屏测试。
      for (const room of manager.listRooms()) {
        list.push({
          source: 'local',
          instanceId: INSTANCE_ID,
          address: '127.0.0.1',
          port: PORT,
          url: `http://127.0.0.1:${PORT}`,
          host: os.hostname(),
          room,
        });
      }
      for (const peer of peers.values()) {
        if (now - peer.lastSeen > 15000) continue;
        for (const room of peer.rooms || []) {
          list.push({
            source: 'lan',
            instanceId: peer.instanceId,
            address: peer.address,
            port: peer.httpPort,
            url: `http://${peer.address}:${peer.httpPort}`,
            host: peer.host,
            room,
          });
        }
      }
      // 去掉重复的本地发现条目。
      const seen = new Set();
      const unique = list.filter((entry) => {
        const key = `${entry.instanceId}:${entry.room.id}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      resolve({
        peers: [...peers.values()]
          .filter((peer) => now - peer.lastSeen <= 15000)
          .map((p) => ({ instanceId: p.instanceId, address: p.address, port: p.httpPort, host: p.host })),
        rooms: unique,
        localAddresses: getLanAddresses(),
      });
    }, 420);
  });
}

// ———————————————————————— API ————————————————————————

async function handleApi(req, res, url) {
  const pathname = url.pathname;
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return true;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      game: GAME_NAME,
      version: APP_VERSION,
      instanceId: INSTANCE_ID,
      port: PORT,
      uptime: Math.round(process.uptime()),
    });
    return true;
  }

  if (pathname === '/api/network' && req.method === 'GET') {
    const addresses = getLanAddresses();
    sendJson(res, 200, {
      ok: true,
      port: PORT,
      hostname: os.hostname(),
      addresses,
      localUrl: `http://127.0.0.1:${PORT}`,
      lanUrl: addresses[0] ? `http://${addresses[0].address}:${PORT}` : null,
      discoveryPort: DISCOVERY_PORT,
    });
    return true;
  }

  if (pathname === '/api/rooms' && req.method === 'GET') {
    sendJson(res, 200, {
      ok: true,
      game: GAME_NAME,
      instanceId: INSTANCE_ID,
      rooms: manager.listRooms(),
    });
    return true;
  }

  if (pathname === '/api/discover' && req.method === 'GET') {
    const discovery = await discoverRooms();
    sendJson(res, 200, {
      ok: true,
      ...discovery,
      network: {
        port: PORT,
        addresses: getLanAddresses(),
      },
    });
    return true;
  }

  if (pathname === '/api/rooms' && req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendError(res, 400, error.message);
      return true;
    }
    let room;
    try {
      room = manager.createRoom({
        name: body.roomName || '我的草坪',
        fillBots: body.fillBots !== false,
        mode: 'network',
        difficulty: 'normal',
      });
      const player = manager.addHuman(room, {
        name: body.playerName,
        avatar: body.avatar,
        legend: body.legend,
        collabEnabled: Boolean(body.collabEnabled),
      });
      sendJson(res, 200, {
        ok: true,
        token: player.token,
        playerId: player.id,
        roomId: room.id,
        room: room.summary(),
        apiBase: '',
      });
    } catch (error) {
      if (room) {
        room.destroy();
        manager.rooms.delete(room.id);
      }
      sendError(res, 400, error.message || '创建房间失败');
    }
    return true;
  }

  const joinMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9-]+)\/join$/);
  if (joinMatch && req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendError(res, 400, error.message);
      return true;
    }
    const room = manager.rooms.get(joinMatch[1].toUpperCase()) || manager.rooms.get(joinMatch[1]);
    if (!room) {
      sendError(res, 404, '房间不存在或已关闭');
      return true;
    }
    try {
      const player = manager.addHuman(room, {
        name: body.playerName,
        avatar: body.avatar,
        legend: body.legend,
        collabEnabled: Boolean(body.collabEnabled),
      });
      sendJson(res, 200, {
        ok: true,
        token: player.token,
        playerId: player.id,
        roomId: room.id,
        room: room.summary(),
      });
    } catch (error) {
      sendError(res, 400, error.message || '加入房间失败');
    }
    return true;
  }

  if (pathname === '/api/solo' && req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendError(res, 400, error.message);
      return true;
    }
    try {
      const { room, player } = manager.createSolo({
        name: sanitizeName(body.playerName, '疯狂戴夫的门徒'),
        avatar: body.avatar,
        legend: body.legend,
        difficulty: body.difficulty || 'normal',
        collabEnabled: Boolean(body.collabEnabled),
      });
      sendJson(res, 200, {
        ok: true,
        token: player.token,
        playerId: player.id,
        roomId: room.id,
        room: room.summary(),
      });
    } catch (error) {
      sendError(res, 400, error.message || '开始人机对战失败');
    }
    return true;
  }

  if (pathname === '/api/action' && req.method === 'POST') {
    let body;
    try {
      body = await readJson(req);
    } catch (error) {
      sendError(res, 400, error.message);
      return true;
    }
    const resolved = manager.resolveToken(body.token);
    if (!resolved) {
      sendError(res, 401, '连接已失效，请重新进入房间');
      return true;
    }
    const { room, player } = resolved;
    const result = room.action(player, body.action || {});
    sendJson(res, result.ok ? 200 : 400, { ...result, serverNow: Date.now() });
    return true;
  }

  if (pathname === '/api/session' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const resolved = manager.resolveToken(token);
    if (!resolved) {
      sendError(res, 401, '会话不存在或已失效');
      return true;
    }
    sendJson(res, 200, {
      ok: true,
      state: resolved.room.serializeFor(resolved.player),
    });
    return true;
  }

  if (pathname === '/api/events' && req.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const resolved = manager.resolveToken(token);
    if (!resolved) {
      res.writeHead(401, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      });
      res.end('会话已失效');
      return true;
    }
    const { room, player } = resolved;
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });
    res.write('retry: 1500\n\n');
    res.flushHeaders?.();
    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        // ignore
      }
    }, 15000);
    sseConnections.add(res);
    room.addClient(player.id, res);
    // 广播一次会让所有客户端拿到包括当前玩家在内的最新状态。
    room.broadcast();
    room.sendBattleTo(player.id);
    const cleanup = () => {
      clearInterval(heartbeat);
      sseConnections.delete(res);
      room.removeClient(player.id, res);
      if (room.phase !== 'closed') room.broadcast();
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
    return true;
  }

  return false;
}

// ———————————————————————— 静态文件 ————————————————————————

async function serveStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    sendError(res, 400, '无效路径');
    return;
  }
  if (pathname === '/') pathname = '/index.html';
  const isShared = pathname.startsWith('/shared/');
  const base = isShared ? SHARED_DIR : PUBLIC_DIR;
  const relative = isShared ? pathname.slice('/shared/'.length) : pathname.slice(1);
  const filePath = safeResolve(base, relative);
  if (!filePath) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    // 静态资源不存在时返回 index.html，让单页界面仍能载入。
    if (!path.extname(pathname)) {
      await serveFile(path.join(PUBLIC_DIR, 'index.html'), res);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 · 这片草坪什么也没有');
    return;
  }
  if (!stat.isFile()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  await serveFile(filePath, res);
}

async function serveFile(filePath, res) {
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  const stream = fs.createReadStream(filePath);
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
  });
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

// ———————————————————————— 启动 ————————————————————————

const server = http.createServer(async (req, res) => {
  setCors(res);
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || `127.0.0.1:${PORT}`}`);
  } catch {
    sendError(res, 400, '无效请求');
    return;
  }
  try {
    if (url.pathname.startsWith('/api/')) {
      const handled = await handleApi(req, res, url);
      if (!handled) sendError(res, 404, '接口不存在');
      return;
    }
    await serveStatic(req, res, url);
  } catch (error) {
    console.error('[http]', error);
    if (!res.headersSent) sendError(res, 500, '服务器内部错误');
    else res.end();
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\n端口 ${PORT} 已被占用。请关闭占用程序，或使用 PORT=另一个端口 npm start。`);
    process.exit(1);
  }
  console.error(error);
});

server.listen(PORT, HOST, () => {
  const addresses = getLanAddresses();
  console.log('');
  console.log('  🌻  僵顶之战 · JIANGDING AUTO BATTLE  🧟');
  console.log('  ─────────────────────────────────────────────');
  console.log(`  本机访问   http://127.0.0.1:${PORT}`);
  for (const item of addresses) {
    console.log(`  局域网     http://${item.address}:${PORT}`);
  }
  console.log(`  联机方式   局域网房间 / 填入 IP / 人机对战`);
  console.log('  按 Ctrl+C 关闭服务器');
  console.log('  ─────────────────────────────────────────────');
  console.log('');
  startDiscovery();
});

// 定期清理已经断开很久的发现记录。
setInterval(() => {
  const now = Date.now();
  for (const [id, peer] of peers) {
    if (now - peer.lastSeen > 30000) peers.delete(id);
  }
}, 10000).unref();

// 让 SSE 连接保持心跳并支持优雅退出。
function shutdown() {
  console.log('\n正在关闭僵顶之战服务器…');
  for (const res of sseConnections) {
    try {
      res.end();
    } catch {
      // ignore
    }
  }
  try {
    udpSocket?.close();
  } catch {
    // ignore
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
