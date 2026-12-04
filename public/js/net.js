// 僵顶之战 · 浏览器网络层（SSE + HTTP）

export function normalizeBase(input) {
  let raw = String(input || '').trim();
  if (!raw) throw new Error('请输入房主的 IP 地址');
  raw = raw.replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('IP 地址格式不正确，例如 192.168.1.8:3000');
  }
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('只支持 HTTP / HTTPS 联机');
  if (!parsed.port) {
    parsed.port = parsed.protocol === 'https:' ? '443' : '3000';
  }
  return parsed.origin;
}

export class Net {
  constructor() {
    this.apiBase = location.origin;
    this.token = null;
    this.playerId = null;
    this.roomId = null;
    this.eventSource = null;
    this.listeners = new Map();
    this.connected = false;
    this.intentionalClose = false;
    this.lastError = '';
    this.reconnectTimer = null;
    this.reconnectCount = 0;
  }

  on(event, callback) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(callback);
    return () => this.listeners.get(event)?.delete(callback);
  }

  emit(event, payload) {
    for (const cb of this.listeners.get(event) || []) {
      try {
        cb(payload);
      } catch (error) {
        console.error('[net listener]', error);
      }
    }
  }

  async request(base, path, { method = 'GET', body = null, timeout = 6500 } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(`${base}${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
        cache: 'no-store',
      });
      let data;
      try {
        data = await res.json();
      } catch {
        throw new Error(`服务器返回了无法识别的内容（HTTP ${res.status}）`);
      }
      if (!res.ok || data.ok === false) {
        const error = new Error(data.message || `请求失败（HTTP ${res.status}）`);
        error.payload = data;
        throw error;
      }
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error('连接超时，请检查 IP、端口和防火墙');
      if (error instanceof TypeError) throw new Error('无法连接到服务器，请检查 IP、端口和局域网');
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async getNetworkInfo() {
    return this.request(location.origin, '/api/network');
  }

  async discoverLan() {
    return this.request(location.origin, '/api/discover', { timeout: 5000 });
  }

  async listRoomsOn(base) {
    return this.request(base, '/api/rooms', { timeout: 5000 });
  }

  async startSolo({ playerName, avatar, legend, difficulty, collabEnabled = false }) {
    const data = await this.request(location.origin, '/api/solo', {
      method: 'POST',
      body: { playerName, avatar, legend, difficulty, collabEnabled: Boolean(collabEnabled) },
    });
    this.apiBase = location.origin;
    this.token = data.token;
    this.playerId = data.playerId;
    this.roomId = data.roomId;
    this.connect();
    return data;
  }

  async createRoom({ playerName, avatar, legend, roomName, collabEnabled = false }) {
    const data = await this.request(location.origin, '/api/rooms', {
      method: 'POST',
      body: { playerName, avatar, legend, roomName, fillBots: true, collabEnabled: Boolean(collabEnabled) },
    });
    this.apiBase = location.origin;
    this.token = data.token;
    this.playerId = data.playerId;
    this.roomId = data.roomId;
    this.connect();
    return data;
  }

  async joinRoom({ base, roomId, playerName, avatar, legend, collabEnabled = false }) {
    const normalized = normalizeBase(base);
    const data = await this.request(normalized, `/api/rooms/${encodeURIComponent(roomId)}/join`, {
      method: 'POST',
      body: { playerName, avatar, legend, collabEnabled: Boolean(collabEnabled) },
    });
    this.apiBase = normalized;
    this.token = data.token;
    this.playerId = data.playerId;
    this.roomId = data.roomId;
    this.connect();
    return data;
  }

  async validateSession(token) {
    return this.request(this.apiBase, `/api/session?token=${encodeURIComponent(token)}`);
  }

  connect() {
    if (!this.token) throw new Error('没有可用的联机会话');
    this.closeStream();
    this.intentionalClose = false;
    this.connected = false;
    this.lastError = '';
    const url = `${this.apiBase}/api/events?token=${encodeURIComponent(this.token)}`;
    let source;
    try {
      source = new EventSource(url);
    } catch (error) {
      this.emit('connection', { status: 'error', message: '浏览器无法建立实时连接' });
      return;
    }
    this.eventSource = source;
    source.onopen = () => {
      this.connected = true;
      this.reconnectCount = 0;
      this.emit('connection', { status: 'online' });
    };
    source.onmessage = (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!data || !data.type) return;
      this.emit(data.type, data);
      this.emit('message', data);
    };
    source.onerror = () => {
      this.connected = false;
      this.reconnectCount += 1;
      this.lastError = '实时连接中断，正在尝试重连…';
      this.emit('connection', {
        status: this.intentionalClose ? 'closed' : 'reconnecting',
        message: this.lastError,
        attempt: this.reconnectCount,
      });
    };
  }

  closeStream() {
    if (this.eventSource) {
      this.eventSource.onopen = null;
      this.eventSource.onmessage = null;
      this.eventSource.onerror = null;
      this.eventSource.close();
      this.eventSource = null;
    }
    this.connected = false;
  }

  async action(action) {
    if (!this.token) throw new Error('会话已结束');
    return this.request(this.apiBase, '/api/action', {
      method: 'POST',
      body: { token: this.token, action },
    });
  }

  async leave({ notify = true } = {}) {
    this.intentionalClose = true;
    this.closeStream();
    if (notify && this.token) {
      try {
        await this.action({ type: 'leave' });
      } catch {
        // 房间可能已经关闭。
      }
    }
    this.token = null;
    this.playerId = null;
    this.roomId = null;
  }

  close() {
    this.intentionalClose = true;
    this.closeStream();
    this.token = null;
    this.playerId = null;
    this.roomId = null;
  }

  get sessionInfo() {
    if (!this.token) return null;
    return {
      token: this.token,
      apiBase: this.apiBase,
      playerId: this.playerId,
      roomId: this.roomId,
    };
  }
}
