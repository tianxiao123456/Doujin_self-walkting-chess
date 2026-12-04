// 僵顶之战 · 房间与对局服务端逻辑
// 服务端权威：经济、商店、战斗、回合推进都在这里计算，客户端只负责展示与操作。

import os from 'node:os';
import crypto from 'node:crypto';
import {
  createPlayerState,
  createPool,
  rollShop,
  buyFromShop,
  sellUnit,
  moveUnit,
  autoArrange,
  autoPlaceUnit,
  rerollShop,
  buyXp,
  grantRoundXp,
  grantXp,
  xpNeeded,
  boardLimit,
  unitSellValue,
  getTraitDetails,
  traitsForBoard,
  computeTraitCounts,
  simulateBattle,
  perspectiveReplay,
  battleDamageForLoser,
  createRng,
  randomSeed,
  makeUid,
  generateBotBoard,
  refreshBotForRound,
  botProfileForIndex,
  grantPveItems,
  equipItem,
  unequipItem,
  useRemover,
  useDuplicator,
  unitItems,
  isUnitUnlockedForPlayer,
  addItemToInventory,
  addUnitToPlayer,
  takeUnitAt,
  createUnit,
  BOT_PROFILES,
} from '../shared/engine.js';
import {
  AVATAR_BY_ID,
  DIFFICULTIES,
  START_HP,
  MAX_LEVEL,
  INCOME_BASE,
  MAX_INTEREST,
  ROUNDS_PER_STAGE,
  stageOfRound,
  roundInStage,
  isPveRound,
  pveRoundKind,
  roundLabel,
  getPveWave,
  ALL_UNIT_BY_ID,
  UNITS,
  TRAITS,
  LEGEND_BY_ID,
  normalizeLegend,
} from '../shared/data.js';
import { rollPveLoot, ITEM_BY_ID, ITEMS, MAX_UNIT_ITEMS } from '../shared/items.js';
import {
  AUGMENT_BY_ID,
  augmentCardsByRarity,
  augmentRarityForRound,
} from '../shared/augments.js';

const MAX_PLAYERS = 8;
const MAX_ROUNDS = 30;
const MAX_LOG = 40;
// 野怪回合整体强度大幅下调，让野怪更接近“补给回合”。
const PVE_ENEMY_SCALE = 0.6;

const TIMINGS = {
  planningFirst: Number(process.env.PLANNING_FIRST_MS || 60000),
  planning: Number(process.env.PLANNING_MS || 36000),
  readyGrace: Number(process.env.READY_GRACE_MS || 1800),
  battleIntro: Number(process.env.BATTLE_INTRO_MS || 1200),
  postCombat: Number(process.env.POST_COMBAT_MS || 5000),
  lobbyDisconnect: Number(process.env.LOBBY_DISCONNECT_MS || 25000),
};

export function sanitizeName(raw, fallback = '无名园丁') {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 14);
  return cleaned || fallback;
}

export function sanitizeRoomName(raw, fallback = '草坪对局') {
  const cleaned = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 26);
  return cleaned || fallback;
}

export function normalizeAvatar(avatar) {
  return AVATAR_BY_ID[avatar] ? avatar : 'peashooter';
}

export function makeRoomId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 5; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `JD-${out}`;
}

function now() {
  return Date.now();
}

function sseWrite(res, payload) {
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // 断开连接时忽略写入错误。
  }
}

function safeAvatarOf(player) {
  return AVATAR_BY_ID[player.avatar] ? player.avatar : 'peashooter';
}

// 为 PvP 回合生成配对：优先保证连续两回合不会遇到同一个对手。
// 人数为奇数时会复制一名玩家的镜像；仅剩两人且上一回合已经交过手时，才允许重复。
export function buildCombatPairs(alive, random = Math.random) {
  if (!alive.length) return [];
  const players = alive.map((player) => player);
  const byId = new Map(players.map((player) => [player.id, player]));
  const shuffle = (items) => {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };
  const repeated = (aId, bId) => {
    const a = byId.get(aId);
    const b = byId.get(bId);
    return a?.lastOpponentId === bId || b?.lastOpponentId === aId;
  };
  const findPerfect = (ids, allowRepeat) => {
    if (!ids.length) return [];
    const [first, ...rest] = ids;
    const candidates = shuffle(rest);
    for (const partner of candidates) {
      if (!allowRepeat && repeated(first, partner)) continue;
      const remaining = rest.filter((id) => id !== partner);
      const sub = findPerfect(remaining, allowRepeat);
      if (sub) return [[first, partner], ...sub];
    }
    return null;
  };

  const ids = players.map((player) => player.id);
  if (ids.length % 2 === 0) {
    const matching = findPerfect(shuffle(ids), false) || findPerfect(shuffle(ids), true);
    return (matching || []).map(([aId, bId]) => ({ aId, bId, ghost: false }));
  }

  for (const allowRepeat of [false, true]) {
    for (const loneId of shuffle(ids)) {
      const remaining = ids.filter((id) => id !== loneId);
      const matching = findPerfect(remaining, allowRepeat);
      if (!matching) continue;
      const ghostCandidates = players.filter(
        (player) => player.id !== loneId && player.id !== byId.get(loneId)?.lastOpponentId,
      );
      const fallback = players.filter((player) => player.id !== loneId);
      const ghostOwner = shuffle(ghostCandidates.length ? ghostCandidates : fallback)[0];
      if (!ghostOwner) continue;
      return [
        ...matching.map(([aId, bId]) => ({ aId, bId, ghost: false })),
        { aId: loneId, bId: ghostOwner.id, ghost: true },
      ];
    }
  }
  return [];
}

function publicUnit(unit) {
  if (!unit) return null;
  return {
    uid: unit.uid,
    unitId: unit.unitId,
    star: unit.star,
    items: unitItems(unit).slice(),
    bonusHp: unit.bonusHp || 0,
    bonusDamageAmp: unit.bonusDamageAmp || 0,
    statBoost: unit.statBoost || 1,
  };
}

export class RoomManager {
  constructor(options = {}) {
    this.rooms = new Map();
    this.sessions = new Map();
    this.timings = { ...TIMINGS, ...(options.timings || {}) };
    this.maxPlayers = options.maxPlayers || MAX_PLAYERS;
    this.startedAt = Date.now();
    this.tickTimer = setInterval(() => this.tick(), 500);
    this.tickTimer.unref?.();
  }

  createRoom({ name, hostName, avatar, fillBots = true, mode = 'network', difficulty = 'normal' }) {
    let id = makeRoomId();
    let attempts = 0;
    while (this.rooms.has(id) && attempts < 50) {
      id = makeRoomId();
      attempts += 1;
    }
    const room = new Room(this, {
      id,
      name: sanitizeRoomName(name),
      fillBots: Boolean(fillBots),
      mode,
      difficulty: DIFFICULTIES[difficulty] ? difficulty : 'normal',
    });
    this.rooms.set(id, room);
    return room;
  }

  addHuman(room, { name, avatar, legend, collabEnabled = false }) {
    if (room.phase !== 'lobby') throw new Error('对局已经开始，无法加入');
    if (room.humanCount() >= room.maxPlayers) throw new Error('房间已满');
    const legendId = normalizeLegend(legend || avatar);
    const player = room.addHuman({
      name: sanitizeName(name),
      avatar: LEGEND_BY_ID[legendId].avatar,
      legend: legendId,
      collabEnabled: Boolean(collabEnabled),
    });
    const token = crypto.randomBytes(24).toString('hex');
    player.token = token;
    this.sessions.set(token, { roomId: room.id, playerId: player.id });
    return player;
  }

  createSolo({ name, avatar, legend, difficulty = 'normal', collabEnabled = false }) {
    const room = this.createRoom({
      name: '人机对战',
      fillBots: true,
      mode: 'solo',
      difficulty,
    });
    const player = this.addHuman(room, { name, avatar, legend, collabEnabled });
    room.forceStart({ hostPlayerId: player.id, solo: true });
    return { room, player };
  }

  resolveToken(token) {
    const session = this.sessions.get(token);
    if (!session) return null;
    const room = this.rooms.get(session.roomId);
    if (!room) return null;
    const player = room.getPlayer(session.playerId);
    if (!player) return null;
    return { room, player };
  }

  tick() {
    for (const room of [...this.rooms.values()]) {
      try {
        room.tick();
      } catch (error) {
        console.error('[room tick]', room.id, error);
        room.addLog(`服务器打了个喷嚏：${error.message}`, 'warn');
        room.broadcast();
      }
      // 房间没有人类且已经结束，或者空置太久，自动回收。
      const hasClients = [...room.clients.values()].some((set) => set.size > 0);
      const idleSince = room.lastHumanActivity || room.createdAt;
      const emptyLobby = room.phase === 'lobby' && room.humanCount() === 0;
      const idleLimit = room.phase === 'gameover' ? 10 * 60 * 1000 : 45 * 60 * 1000;
      const stale = !hasClients && Date.now() - idleSince > idleLimit;
      if (emptyLobby || stale) {
        room.destroy();
        this.rooms.delete(room.id);
      }
    }
  }

  listRooms() {
    return [...this.rooms.values()]
      .filter((room) => room.phase === 'lobby' && room.humanCount() < room.maxPlayers)
      .map((room) => room.summary());
  }

  summarizeAllRooms() {
    return [...this.rooms.values()].map((room) => room.summary()).filter((room) => room.phase === 'lobby');
  }

  removeRoomTokens(room) {
    for (const [token, session] of this.sessions) {
      if (session.roomId === room.id) this.sessions.delete(token);
    }
  }
}

export class Room {
  constructor(manager, { id, name, fillBots = true, mode = 'network', difficulty = 'normal' }) {
    this.manager = manager;
    this.id = id;
    this.name = name;
    this.fillBots = fillBots;
    this.mode = mode;
    this.difficulty = difficulty;
    this.createdAt = now();
    this.lastHumanActivity = now();
    this.phase = 'lobby';
    this.round = 0;
    this.hostId = null;
    this.players = [];
    this.clients = new Map(); // playerId -> Set<ServerResponse>
    this.log = [];
    this.rng = createRng(randomSeed());
    this.collabEnabled = false;
    this.augmentRarity = null;
    this.augmentDraft = null;
    this.pool = createPool(false);
    this.planningEndsAt = 0;
    this.readyLocked = false;
    this.battlePayloads = new Map();
    this.combatPlan = null;
    this.pvePlan = null;
    this.combatKind = null;
    this.roundKind = 'pvp';
    this.pveInfo = null;
    this.lastMatchups = [];
    this.combatStartedAt = 0;
    this.combatEndsAt = 0;
    this.gameOverAt = 0;
    this.maxPlayers = manager.maxPlayers;
    this.timings = manager.timings;
    this.usedBotProfiles = new Set();
    this.addLog(`房间 ${this.id} 创建成功，等待园丁们就位。`, 'info');
  }

  summary() {
    return {
      id: this.id,
      name: this.name,
      hostName: this.getHost()?.name || '等待房主',
      collabEnabled: Boolean(this.collabEnabled),
      humanCount: this.humanCount(),
      botCount: this.players.filter((p) => p.isBot).length,
      maxPlayers: this.maxPlayers,
      phase: this.phase,
      fillBots: this.fillBots,
      difficulty: this.difficulty,
      mode: this.mode,
      createdAt: this.createdAt,
    };
  }

  getPlayer(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  getHost() {
    return this.getPlayer(this.hostId);
  }

  humanCount() {
    return this.players.filter((p) => !p.isBot).length;
  }

  alivePlayers() {
    return this.players.filter((p) => !p.eliminated && p.hp > 0);
  }

  addHuman({ name, avatar, legend, collabEnabled = false }) {
    if (this.phase !== 'lobby') throw new Error('对局已经开始');
    if (this.humanCount() >= this.maxPlayers) throw new Error('房间已满');
    if (this.players.some((p) => !p.isBot && p.name === name)) {
      name = `${name}·2`;
    }
    const legendId = normalizeLegend(legend || avatar);
    const base = createPlayerState({ hp: START_HP, gold: 0 });
    const player = {
      ...base,
      id: makeUid('p'),
      token: null,
      name,
      avatar: LEGEND_BY_ID[legendId].avatar,
      legend: legendId,
      maxHp: START_HP,
      isBot: false,
      joinedAt: now(),
      ready: false,
      eliminated: false,
      placement: null,
      connected: false,
      lastSeen: now(),
      lastResult: null,
      lastOpponentId: null,
      wins: 0,
      losses: 0,
      botLevel: 0,
      collabEnabled: Boolean(collabEnabled),
    };
    this.players.push(player);
    if (!this.hostId) this.hostId = player.id;
    this.lastHumanActivity = now();
    this.addLog(`${name} 走进了草坪。`, 'join');
    this.broadcast();
    return player;
  }

  addBots(count) {
    const profiles = BOT_PROFILES.filter((p) => !this.usedBotProfiles.has(p.id));
    let botIndex = 0;
    for (let i = 0; i < count; i += 1) {
      const profile =
        profiles[i] ||
        botProfileForIndex(this.players.filter((p) => p.isBot).length + i);
      this.usedBotProfiles.add(profile.id);
      const generated = generateBotBoard(1, this.difficulty, profile, createRng(randomSeed()));
      const base = createPlayerState({ hp: START_HP, gold: 0 });
      const bot = {
        ...base,
        id: makeUid('b'),
        token: null,
        name: profile.name,
        avatar: profile.avatar,
        maxHp: START_HP,
        isBot: true,
        profile,
        comp: generated.comp,
        botIndex,
        joinedAt: now(),
        ready: true,
        eliminated: false,
        placement: null,
        connected: true,
        lastSeen: now(),
        lastResult: null,
        lastOpponentId: null,
        wins: 0,
        losses: 0,
        botLevel: generated.level,
        level: generated.level,
        board: generated.board,
      };
      this.players.push(bot);
      botIndex += 1;
    }
  }

  forceStart({ hostPlayerId = null, solo = false } = {}) {
    if (this.phase !== 'lobby') throw new Error('对局已经开始');
    const host = this.getPlayer(this.hostId);
    const humans = this.players.filter((p) => !p.isBot);
    if (!humans.length) throw new Error('房间里还没有玩家');
    if (this.fillBots) {
      const missing = this.maxPlayers - this.players.length;
      if (missing > 0) this.addBots(missing);
    } else if (humans.length < 2) {
      throw new Error('至少需要 2 名玩家，或开启机器人补位');
    }
    if (this.players.length < 2) throw new Error('至少需要 2 名参战者');
    this.collabEnabled = Boolean(host?.collabEnabled);
    this.pool = createPool(this.collabEnabled);
    this.phase = 'planning';
    this.startedAt = now();
    this.round = 0;
    for (const player of this.players) {
      player.hp = START_HP;
      player.maxHp = START_HP;
      player.eliminated = false;
      player.placement = null;
      player.ready = false;
      player.streak = 0;
      player.wins = 0;
      player.losses = 0;
      player.lastResult = null;
      player.lastOpponentId = null;
    }
    this.roundKind = 'pvp';
    this.pveInfo = null;
    this.combatKind = null;
    this.pvePlan = null;
    for (const human of humans) {
      human.gold = 14;
      human.level = 4;
      human.xp = 0;
      human.freeRerolls = 0;
      human.shopLocked = false;
      human.items = [];
      human.removers = 0;
      human.duplicators = 0;
      human.augments = [];
      human.augmentFlags = {};
      human.pendingAugments = [];
      human.goldPerRound = 0;
      human.augmentOffer = null;
      human.lastStageReward = null;
      human.lastPveReward = null;
      // 每位园丁的起始装备，保证第一回合就能体验装备系统。
      const starterPool = ['infinity_pea', 'rage_dandelion', 'doomcap', 'blue_berry', 'nut_plate', 'fertilizer_armor'];
      human.items.push(starterPool[Math.floor(this.rng() * starterPool.length)]);
      human.shop = Array(5).fill(null);
      human.bench = Array(9).fill(null);
      human.board = {};
      rollShop(human, this.pool, this.rng);
    }
    this.addLog(
      solo
        ? '人机对战开始。戴夫已经把玉米卷放在旁边了。'
        : `对局开始，${this.players.length} 位指挥官进入草坪。`,
      'phase',
    );
    this.addLog('每位园丁都获得了一件起始装备，可以在下方装备栏查看。', 'item');
    this.beginPlanning(1, { initial: true });
    return true;
  }

  activeGrantUnits(player = null) {
    return UNITS.filter(
      (unit) => (!unit.collab || this.collabEnabled) && isUnitUnlockedForPlayer(unit, player),
    );
  }

  randomActiveUnit(filter = () => true, player = null) {
    const pool = this.activeGrantUnits(player).filter(filter);
    return pool.length ? pool[Math.floor(this.rng() * pool.length)] : null;
  }

  grantItem(player, itemId = null) {
    const pool = ITEMS;
    const chosen = itemId ? ITEM_BY_ID[itemId] : pool[Math.floor(this.rng() * pool.length)];
    if (!chosen) return null;
    const result = addItemToInventory(player, chosen.id);
    if (result?.overflow) player.gold += result.gold || 0;
    return chosen;
  }

  grantUnit(player, unitId, star = 1, items = []) {
    const def = ALL_UNIT_BY_ID[unitId];
    if (!def) return null;
    const result = addUnitToPlayer(player, unitId, star);
    if (!result.ok) {
      player.gold += Math.max(2, (def.cost || 1) * 2);
      return null;
    }
    const unit = result.unit;
    if (items.length && unit) unit.items = items.slice(0, MAX_UNIT_ITEMS);
    return unit;
  }

  grantRandomUnit(player, { cost = null, maxCost = null, star = 1, exclude = null, items = [] } = {}) {
    const def = this.randomActiveUnit(
      (unit) => (!cost || unit.cost === cost) && (!maxCost || unit.cost <= maxCost) && unit.id !== exclude,
      player,
    );
    if (!def) return null;
    return this.grantUnit(player, def.id, star, items);
  }

  grantStageRewards(round) {
    const label = roundLabel(round);
    const lines = [];
    for (const player of this.players) {
      if (player.isBot || player.eliminated) continue;
      player.gold += 20;
      player.duplicators = (player.duplicators || 0) + 1;
      const item = this.grantItem(player);
      const four = this.grantRandomUnit(player, { cost: 4 });
      const five = this.grantRandomUnit(player, { cost: 5 });
      const text = `阶段补给：20 金币、1 个弈子复制器、${item?.name || '随机装备'}、${ALL_UNIT_BY_ID[four?.unitId]?.name || '四费弈子'}、${ALL_UNIT_BY_ID[five?.unitId]?.name || '五费弈子'}`;
      player.lastStageReward = { round, text };
      lines.push(text);
    }
    if (lines.length) this.addLog(`第 ${label} 阶段开始，全体玩家获得${lines[0]}。`, 'phase');
  }

  makeAugmentOffer(round) {
    const rarity = augmentRarityForRound(round);
    if (!rarity) return;
    const pool = augmentCardsByRarity(rarity).slice();
    for (let i = pool.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    // 系统先从同稀有度卡池抽三张，全房间展示同一组卡，再由每位玩家各选一张。
    const cards = pool.slice(0, 3).map((card) => card.id);
    this.augmentDraft = { round, rarity, cards };
    for (const player of this.players) {
      if (player.isBot || player.eliminated) continue;
      player.augmentOffer = { round, rarity, cards: cards.slice() };
    }
    this.augmentRarity = rarity;
    this.addLog(`第 ${roundLabel(round)} 回合：系统抽出了三张${rarity === 'common' ? '普通' : rarity === 'rare' ? '稀有' : '炫彩'}加成卡，请选择一张。`, 'phase');
  }

  applyAugment(player, card) {
    const effect = card.effect || {};
    const active = this.activeGrantUnits(player);
    const flags = (player.augmentFlags ||= {});
    const grantSameTraitFour = () => {
      const traitEntry = Object.values(TRAITS)
        .map((trait) => ({ trait, units: active.filter((unit) => unit.traits.includes(trait.id)) }))
        .filter((entry) => entry.units.length >= 4)
        .sort(() => this.rng() - 0.5)[0];
      if (!traitEntry) return;
      const chosen = traitEntry.units.slice(0, 4);
      for (const unit of chosen) this.grantUnit(player, unit.id, 1);
    };
    switch (effect.type) {
      case 'gold':
        player.gold += effect.value || 0;
        break;
      case 'rerolls':
        player.freeRerolls += effect.value || 0;
        break;
      case 'xp':
        grantXp(player, effect.value || 0);
        break;
      case 'items':
        for (let i = 0; i < (effect.count || 0); i += 1) this.grantItem(player);
        player.removers = (player.removers || 0) + (effect.removers || 0);
        break;
      case 'randomUnits':
        for (let i = 0; i < (effect.count || 0); i += 1) {
          this.grantRandomUnit(player, { maxCost: effect.maxCost || 4 });
        }
        break;
      case 'randomStarUnit': {
        const def = this.randomActiveUnit((unit) => unit.cost === effect.cost, player);
        if (def) this.grantUnit(player, def.id, effect.star || 2);
        break;
      }
      case 'sellBench': {
        let earned = 0;
        for (let i = (player.bench || []).length - 1; i >= 0; i -= 1) {
          const unit = player.bench[i];
          if (!unit) continue;
          const unitObj = takeUnitAt(player, 'bench', i);
          if (!unitObj) continue;
          earned += Math.floor(unitSellValue(unitObj) * (effect.multiplier || 1.5));
          for (const itemId of unitItems(unitObj)) this.grantItem(player, itemId);
        }
        player.gold += earned;
        break;
      }
      case 'sameTraitUnits':
        grantSameTraitFour();
        break;
      case 'goldPerRound':
        player.goldPerRound = (player.goldPerRound || 0) + (effect.value || 0);
        break;
      case 'rerollsGold':
        player.freeRerolls += effect.rerolls || 0;
        player.gold += effect.gold || 0;
        break;
      case 'sameFiveCost': {
        const def = this.randomActiveUnit((unit) => unit.cost === 5, player);
        if (def) {
          for (let i = 0; i < (effect.count || 2); i += 1) this.grantUnit(player, def.id, 1);
        }
        break;
      }
      case 'delayedUnit':
        player.pendingAugments.push({
          dueRound: this.round + (effect.rounds || 0),
          type: 'unit',
          cost: effect.cost,
          star: effect.star || 2,
          items: effect.items || 0,
          label: card.name,
        });
        break;
      case 'loseAllDelayed': {
        player.gold += effect.gold || 0;
        for (const area of ['board', 'bench']) {
          const entries = area === 'board'
            ? Object.entries(player.board || {})
            : (player.bench || []).map((unit, index) => [index, unit]);
          for (const [index, unit] of entries) {
            if (!unit) continue;
            const removed = area === 'board' ? player.board[index] : player.bench[index];
            for (const itemId of unitItems(removed)) this.grantItem(player, itemId);
            if (area === 'board') delete player.board[index];
            else player.bench[index] = null;
          }
        }
        player.pendingAugments.push({
          dueRound: this.round + (effect.rounds || 4),
          type: 'unit',
          cost: effect.cost,
          star: effect.star || 3,
          gold: effect.laterGold || 0,
          label: card.name,
        });
        break;
      }
      case 'afterWinStreak':
        flags.winStreak = { streak: effect.streak || 7, gold: effect.gold || 0 };
        break;
      case 'afterLossStreak':
        flags.lossHeal = { streak: effect.streak || 3 };
        break;
      case 'beatFirst':
        flags.beatFirst = { gold: effect.value || 0 };
        break;
      case 'maxHp':
        player.maxHp = (player.maxHp || START_HP) + (effect.value || 0);
        player.hp = Math.min(player.maxHp, player.hp + (effect.value || 0));
        break;
      case 'teamBuff':
        for (const unit of Object.values(player.board || {})) {
          if (!unit) continue;
          unit.bonusHp = (unit.bonusHp || 0) + (effect.hp || 0);
          unit.bonusDamageAmp = (unit.bonusDamageAmp || 0) + (effect.damageAmp || 0);
        }
        break;
      case 'triHeadItem':
        this.grantItem(player, 'tri_head');
        break;
      case 'fiveAndTraitThree': {
        const five = this.randomActiveUnit((unit) => unit.cost === 5, player);
        if (!five) break;
        this.grantUnit(player, five.id, 2);
        const trait = five.traits[Math.floor(this.rng() * five.traits.length)];
        const partners = this.activeGrantUnits(player).filter(
          (unit) => unit.id !== five.id && unit.traits.includes(trait),
        );
        if (partners.length) {
          this.grantUnit(player, partners[Math.floor(this.rng() * partners.length)].id, 3);
        }
        break;
      }
      case 'warehouseBoost': {
        const before = traitsForBoard(player.board).find((trait) => trait.id === 'warehouse' && trait.active);
        this.grantUnit(player, 'arisu', 1);
        for (const unit of [...Object.values(player.board || {}), ...(player.bench || [])]) {
          if (unit?.unitId === 'arisu') unit.statBoost = before ? 9 : unit.statBoost;
        }
        break;
      }
      case 'rerollsGoldPerRound':
        player.freeRerolls += effect.rerolls || 0;
        player.goldPerRound = (player.goldPerRound || 0) + (effect.goldPerRound || 0);
        break;
      default:
        break;
    }
    player.augments = [...(player.augments || []), card.id];
  }

  processRoundStartAugments(player) {
    for (const pending of [...(player.pendingAugments || [])]) {
      if (pending.dueRound > this.round) continue;
      if (pending.type === 'unit') {
        const items = [];
        for (let i = 0; i < (pending.items || 0); i += 1) {
          const item = ITEMS[Math.floor(this.rng() * ITEMS.length)];
          if (item) items.push(item.id);
        }
        this.grantRandomUnit(player, { cost: pending.cost, star: pending.star, items });
        if (pending.gold) player.gold += pending.gold;
      }
      player.pendingAugments = player.pendingAugments.filter((entry) => entry !== pending);
      this.addLog(`${player.name} 的「${pending.label}」延迟奖励已到账。`, 'augment');
    }
    if (player.goldPerRound) player.gold += player.goldPerRound;
    if (player.augmentFlags?.winStreak && player.streak >= player.augmentFlags.winStreak.streak) {
      player.gold += player.augmentFlags.winStreak.gold;
      this.addLog(`${player.name} 达成 ${player.augmentFlags.winStreak.streak} 连胜，获得 ${player.augmentFlags.winStreak.gold} 金币！`, 'augment');
      delete player.augmentFlags.winStreak;
    }
    if (player.augmentFlags?.lossHeal && player.streak <= -player.augmentFlags.lossHeal.streak) {
      player.hp = player.maxHp || START_HP;
      this.addLog(`${player.name} 的连败重启生效，生命值回满！`, 'augment');
      delete player.augmentFlags.lossHeal;
    }
  }

  resolvePendingAugments() {
    for (const player of this.players) {
      if (player.isBot || !player.augmentOffer || player.augmentOffer.chosen) continue;
      const cardId = player.augmentOffer.cards[0];
      const card = AUGMENT_BY_ID[cardId];
      if (card) this.applyAugment(player, card);
      player.augmentOffer = null;
      this.addLog(`${player.name} 超时未选择，自动获得「${card?.name || '加成卡'}」。`, 'augment');
    }
  }

  beginPlanning(round, { initial = false } = {}) {
    if (this.phase === 'gameover') return;
    this.round = round;
    this.roundKind = isPveRound(round) ? 'pve' : 'pvp';
    this.pveInfo = this.roundKind === 'pve' ? this.makePveInfo(round) : null;
    if (this.roundKind === 'pve') this.lastMatchups = [];
    this.phase = 'planning';
    this.planningEndsAt = now() + (initial ? this.timings.planningFirst : this.timings.planning);
    this.readyLocked = false;
    this.battlePayloads.clear();
    this.combatPlan = null;
    this.pvePlan = null;
    this.combatKind = null;
    this.combatStartedAt = 0;
    this.combatEndsAt = 0;
    this.augmentRarity = null;
    this.augmentDraft = null;
    if (roundInStage(round) === 1) {
      this.grantStageRewards(round);
    }

    for (const player of this.players) {
      if (player.isBot) {
        if (!player.eliminated) {
          refreshBotForRound(player, round, this.difficulty, randomSeed());
          player.level = Math.max(player.level, 4);
        }
        player.ready = true;
        continue;
      }
      player.ready = false;
      if (player.eliminated) continue;
      if (!initial) {
        const interest = Math.min(MAX_INTEREST, Math.floor(player.gold / 10));
        const streakBonus = Math.min(3, Math.floor(Math.abs(player.streak) / 2));
        const streakMilestone = Math.abs(player.streak) >= 5 ? 4 : Math.abs(player.streak) >= 3 ? 2 : 0;
        const income = INCOME_BASE + interest + streakBonus + streakMilestone;
        player.gold += income;
        if (Math.abs(player.streak) >= 5) player.freeRerolls += 1;
        grantRoundXp(player, 2);
        this.processRoundStartAugments(player);
        player.lastIncome = {
          base: INCOME_BASE,
          interest,
          streak: streakBonus,
          milestone: streakMilestone,
          total: income + (player.goldPerRound || 0),
        };
        if (player.shopLocked) {
          player.shopLocked = false;
        } else {
          rollShop(player, this.pool, this.rng);
        }
      } else {
        player.lastIncome = { base: 14, interest: 0, streak: 0, total: 14 };
        player.shopLocked = false;
      }
    }
    if (!initial) this.makeAugmentOffer(round);
    if (this.pveInfo) {
      this.addLog(
        `第 ${roundLabel(round)} 回合 · 野怪回合「${this.pveInfo.name}」即将来袭。${initial ? '先招募弈子，准备第一场试炼。' : ''}`,
        'pve',
      );
    } else {
      this.addLog(
        `第 ${roundLabel(round)} 回合 · 准备阶段。${initial ? '购买弈子，拖到草坪上。' : ''}`,
        'round',
      );
    }
    this.broadcast();
  }

  makePveInfo(round) {
    const wave = getPveWave(round);
    if (!wave) return null;
    const traits = getTraitDetails(wave.units).filter((t) => t.active).map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon,
      color: t.color,
      count: t.count,
      tier: t.tier,
      text: t.currentText,
    }));
    return {
      id: wave.id,
      name: wave.name,
      subtitle: wave.subtitle,
      description: wave.description,
      avatar: wave.avatar,
      boss: Boolean(wave.boss),
      statMod: wave.statMod * PVE_ENEMY_SCALE,
      stage: wave.stage,
      round,
      kind: wave.kind,
      reward: { ...wave.reward, removers: 2 },
      lootHint: '每次击杀都会掉落金币或装备；阶段首领必掉高级装备，每轮野怪额外掉落 2 个装备拆卸器。',
      units: wave.units.map((unit) => ({
        unitId: unit.unitId,
        star: unit.star,
        cell: unit.cell,
        name: ALL_UNIT_BY_ID[unit.unitId]?.name || unit.unitId,
      })),
      traits,
    };
  }

  setReady(player, value) {
    if (player.isBot || player.eliminated) return { ok: false, message: '当前无法准备' };
    if (this.phase === 'lobby') {
      player.ready = Boolean(value);
      player.lastSeen = now();
      this.lastHumanActivity = now();
      this.broadcast();
      return { ok: true };
    }
    if (this.phase !== 'planning') return { ok: false, message: '现在不是准备阶段' };
    player.ready = Boolean(value);
    player.lastSeen = now();
    this.lastHumanActivity = now();
    this.maybeAcceleratePlanning();
    this.broadcast();
    return { ok: true };
  }

  maybeAcceleratePlanning() {
    if (this.phase !== 'planning' || this.readyLocked) return;
    const humans = this.players.filter((p) => !p.isBot && !p.eliminated);
    if (!humans.length) return;
    if (humans.every((p) => p.ready)) {
      this.readyLocked = true;
      this.planningEndsAt = Math.min(this.planningEndsAt, now() + this.timings.readyGrace);
      this.addLog('所有园丁都准备好了，战斗即将开始。', 'phase');
    }
  }

  startCombat() {
    if (this.phase !== 'planning') return;
    this.resolvePendingAugments();
    if (this.roundKind === 'pve') {
      this.startPveCombat();
      return;
    }
    const alive = this.alivePlayers();
    if (alive.length < 2) {
      this.finalize();
      return;
    }
    this.phase = 'combat';
    this.combatKind = 'pvp';
    this.readyLocked = true;
    const introAt = now() + this.timings.battleIntro;
    this.combatStartedAt = introAt;
    this.battlePayloads.clear();

    const pairs = buildCombatPairs(alive, () => this.rng());
    if (!pairs.length) {
      // 极端情况下（例如只剩两人且必须重赛）退回旧配对，保证对局能继续。
      const order = this.shuffle(alive.map((p) => p.id));
      for (let i = 0; i + 1 < order.length; i += 2) {
        pairs.push({ aId: order[i], bId: order[i + 1], ghost: false });
      }
    }

    const combatResults = [];
    let maxDuration = 0;
    let maxHumanDuration = 0;
    let index = 0;
    for (const pair of pairs) {
      index += 1;
      const a = this.getPlayer(pair.aId);
      const b = this.getPlayer(pair.bId);
      if (!a || !b) continue;
      const seed = randomSeed();
      const teamA = this.teamArray(a);
      const teamB = this.teamArray(b);
      const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
      const statModA = a.isBot ? diff.statMod : 1;
      const statModB = b.isBot ? diff.statMod : 1;
      let replay;
      try {
        replay = simulateBattle({
          teamA,
          teamB,
          seed,
          statModA,
          statModB,
          labelA: a.name,
          labelB: b.name,
        });
      } catch (error) {
        console.error('[battle simulate]', error);
        this.addLog(`战斗模拟失败：${error.message}`, 'warn');
        continue;
      }
      maxDuration = Math.max(maxDuration, replay.duration);
      const baseResult = replay.result;
      const aWon = baseResult.winner === 'a';
      const bWon = baseResult.winner === 'b';
      const draw = baseResult.winner === 'draw';
      const damageInfo = aWon
        ? battleDamageForLoser(baseResult, 'b', this.round)
        : bWon
          ? battleDamageForLoser(baseResult, 'a', this.round)
          : { damage: 0, base: 0, bonus: 0, survivors: 0 };
      const record = {
        id: `combat_${this.round}_${index}`,
        aId: a.id,
        bId: b.id,
        ghost: pair.ghost,
        a,
        b,
        replay,
        aWon,
        bWon,
        draw,
        winnerId: aWon ? a.id : !pair.ghost && bWon ? b.id : null,
        loserId: bWon ? a.id : !pair.ghost && aWon ? b.id : null,
        damageInfo,
        damageApplied: false,
      };
      combatResults.push(record);

      const aMeta = this.publicPlayer(a);
      const bMeta = this.publicPlayer(b);
      const opponentForA = {
        ...bMeta,
        name: pair.ghost ? `镜像·${b.name}` : b.name,
        ghost: pair.ghost,
      };
      const makePayload = (viewer, opponent, side) => {
        const normalized = perspectiveReplay(replay, side);
        const won = normalized.result.winner === 'a';
        const draw = normalized.result.winner === 'draw';
        const predictedDamage =
          side === 'a' ? (record.bWon ? damageInfo.damage : 0) : record.aWon ? damageInfo.damage : 0;
        return {
          combatId: record.id,
          startsAt: introAt,
          serverNow: now(),
          side,
          viewer: {
            id: viewer.id,
            name: viewer.name,
            avatar: safeAvatarOf(viewer),
            hp: viewer.hp,
            isBot: viewer.isBot,
          },
          opponent: {
            id: opponent.id,
            name: opponent.name,
            avatar: opponent.avatar,
            isBot: opponent.isBot,
            ghost: Boolean(opponent.ghost),
            hp: opponent.hp,
          },
          replay: normalized,
          result: {
            winner: normalized.result.winner,
            won,
            draw,
            reason: normalized.result.reason,
            duration: normalized.result.duration,
            predictedDamage,
            damageInfo,
          },
        };
      };
      if (a.isBot === false) {
        this.battlePayloads.set(a.id, makePayload(a, opponentForA, 'a'));
      }
      if (!pair.ghost && b.isBot === false) {
        this.battlePayloads.set(b.id, makePayload(b, aMeta, 'b'));
      }
      const humanViewer = pair.ghost ? !a.isBot : !a.isBot || !b.isBot;
      if (humanViewer) maxHumanDuration = Math.max(maxHumanDuration, replay.duration);
    }

    // 战斗显示期间不公开胜负，等到结算时再写入摘要。
    this.lastMatchups = combatResults.map((record) => ({
      id: record.id,
      a: this.matchupPlayer(record.a, false),
      b: this.matchupPlayer(record.b, record.ghost),
      ghost: record.ghost,
    }));
    this.combatPlan = combatResults;
    const totalMs = Math.max(maxHumanDuration || maxDuration, 4) * 1000;
    this.combatEndsAt = introAt + totalMs + this.timings.postCombat;
    this.battleDurationMs = totalMs;
    this.addLog(
      `战斗开始！${this.lastMatchups.map((m) => `${m.a.name} vs ${m.b.name}`).join(' · ')}`,
      'combat',
    );
    this.broadcast();
    this.broadcastBattles();
  }

  startPveCombat() {
    if (this.phase !== 'planning') return;
    const alive = this.alivePlayers();
    if (alive.length <= 1) {
      this.finalize();
      return;
    }
    const wave = getPveWave(this.round);
    if (!wave) {
      this.beginPlanning(this.round + 1, { initial: false });
      return;
    }
    this.phase = 'combat';
    this.combatKind = 'pve';
    this.readyLocked = true;
    const introAt = now() + this.timings.battleIntro;
    this.combatStartedAt = introAt;
    this.battlePayloads.clear();
    this.combatPlan = null;
    this.pvePlan = [];
    const pveInfo = this.pveInfo || this.makePveInfo(this.round);
    const records = [];
    let maxHumanDuration = 0;
    let index = 0;
    for (const player of alive) {
      if (player.isBot) continue;
      index += 1;
      const monsters = wave.units.map((unit, unitIndex) => ({
        uid: `pve_${this.round}_${index}_${unitIndex}`,
        unitId: unit.unitId,
        star: unit.star,
        cell: unit.cell,
      }));
      let replay;
      try {
        replay = simulateBattle({
          teamA: this.teamArray(player),
          teamB: monsters,
          seed: randomSeed(),
          statModA: 1,
          statModB: wave.statMod * PVE_ENEMY_SCALE,
          labelA: player.name,
          labelB: wave.name,
        });
      } catch (error) {
        console.error('[pve simulate]', error);
        this.addLog(`野怪战斗模拟失败：${error.message}`, 'warn');
        continue;
      }
      maxHumanDuration = Math.max(maxHumanDuration, replay.duration);
      const won = replay.result.winner === 'a';
      const draw = replay.result.winner === 'draw';
      const kills = replay.events.filter((event) => event.type === 'death' && event.team === 'b').length;
      const reward = rollPveLoot({
        wave,
        kills,
        won,
        rng: createRng(randomSeed()),
        stage: stageOfRound(this.round),
      });
      const record = {
        player,
        wave,
        replay,
        won,
        draw,
        kills,
        reward,
        pve: true,
      };
      records.push(record);
      this.battlePayloads.set(player.id, {
        combatId: `pve_${this.round}`,
        mode: 'pve',
        startsAt: introAt,
        serverNow: now(),
        side: 'a',
        viewer: {
          id: player.id,
          name: player.name,
          avatar: safeAvatarOf(player),
          hp: player.hp,
          isBot: false,
        },
        opponent: {
          id: 'pve_wave',
          name: wave.name,
          avatar: wave.avatar,
          isBot: true,
          isMonster: true,
          hp: null,
          ghost: false,
          traits: pveInfo?.traits || [],
        },
        pve: pveInfo,
        replay,
        result: {
          kind: 'pve',
          winner: replay.result.winner,
          won,
          draw,
          reason: replay.result.reason,
          duration: replay.result.duration,
          predictedDamage: 0,
          reward,
          waveName: wave.name,
          waveSubtitle: wave.subtitle,
          boss: Boolean(wave.boss),
        },
      });
    }
    this.pvePlan = records;
    this.lastMatchups = [];
    const totalMs = Math.max(maxHumanDuration || 5, 4) * 1000;
    this.combatEndsAt = introAt + totalMs + this.timings.postCombat;
    this.battleDurationMs = totalMs;
    this.addLog(
      `野怪回合开始！${wave.name} 出现在草坪上，${alive.filter((p) => !p.isBot).length} 位园丁正在迎战。`,
      'pve',
    );
    this.broadcast();
    this.broadcastBattles();
  }

  finishPveCombat() {
    const records = this.pvePlan || [];
    const levelBefore = new Map();
    for (const record of records) {
      const { player, wave, replay, won, draw, reward: rolledReward } = record;
      if (!player) continue;
      const itemGrant = grantPveItems(player, rolledReward.items || []);
      const reward = {
        ...rolledReward,
        gold: rolledReward.gold + itemGrant.overflowGold,
        items: itemGrant.gained,
        overflowGold: itemGrant.overflowGold,
      };
      player.gold += reward.gold;
      player.removers = (player.removers || 0) + (reward.removers || 0);
      player.freeRerolls = (player.freeRerolls || 0) + reward.freeRerolls;
      levelBefore.set(player.id, player.level);
      if (reward.xp > 0) grantRoundXp(player, reward.xp);
      const leveled = player.level > (levelBefore.get(player.id) || player.level);
      player.lastPveReward = reward;
      player.lastResult = {
        round: this.round,
        pve: true,
        kind: 'pve',
        won,
        draw,
        damage: 0,
        ghost: false,
        opponentId: 'pve_wave',
        opponentName: wave.name,
        opponentAvatar: wave.avatar,
        waveName: wave.name,
        boss: Boolean(wave.boss),
        survivors: won ? replay.result.survivorsA.length : 0,
        kills: record.kills || 0,
        reward,
      };
      const itemNames = reward.items.map((id) => ITEM_BY_ID[id]?.name).filter(Boolean);
      const extra = `获得 ${reward.gold} 阳光、${reward.xp} 经验${reward.freeRerolls ? `、${reward.freeRerolls} 次免费刷新` : ''}${itemNames.length ? `、${itemNames.join('、')}` : ''}${reward.removers ? `、${reward.removers} 个装备拆卸器` : ''}`;
      const outcome = won
        ? `击退了 ${wave.name}`
        : draw
          ? `与 ${wave.name} 战平`
          : `未能清剿 ${wave.name}`;
      this.addLog(`${player.name} ${outcome}，${extra}。`, won ? 'win' : 'pve');
      if (leveled) this.addLog(`${player.name} 在野怪奖励中升到了 ${player.level} 级！`, 'level');
    }
    this.pvePlan = null;
    this.combatKind = null;
    this.combatPlan = null;
    this.phase = 'between';
    this.combatEndsAt = now();
    if (this.round >= MAX_ROUNDS || this.shouldEndGame()) {
      this.finalize();
      return;
    }
    this.beginPlanning(this.round + 1, { initial: false });
  }

  finishCombat() {
    if (this.phase !== 'combat') return;
    if (this.combatKind === 'pve') {
      this.finishPveCombat();
      return;
    }
    const preAlive = this.alivePlayers();
    const preHp = new Map(preAlive.map((p) => [p.id, p.hp]));
    const preLeader = [...preAlive].sort((a, b) => b.hp - a.hp || b.level - a.level)[0] || null;
    const damageByPlayer = new Map();
    const roundResults = new Map();

    for (const record of this.combatPlan || []) {
      const { a, b, aWon, bWon, draw, damageInfo, ghost, replay } = record;
      if (!draw) {
        if (ghost) {
          // 与镜像战斗只影响挑战者 A 的连胜/连败，镜像本体不受影响。
          if (aWon) {
            a.wins += 1;
            a.streak = a.streak > 0 ? a.streak + 1 : 1;
          } else if (bWon) {
            a.losses += 1;
            a.streak = a.streak < 0 ? a.streak - 1 : -1;
          }
        } else {
          const winner = aWon ? a : b;
          const loser = aWon ? b : a;
          winner.wins += 1;
          loser.losses += 1;
          winner.streak = winner.streak > 0 ? winner.streak + 1 : 1;
          loser.streak = loser.streak < 0 ? loser.streak - 1 : -1;
          if (preLeader && loser.id === preLeader.id && winner.augmentFlags?.beatFirst) {
            winner.gold += winner.augmentFlags.beatFirst.gold;
            this.addLog(`${winner.name} 击败了当前第一名，冠军悬赏 ${winner.augmentFlags.beatFirst.gold} 金币到账！`, 'augment');
            delete winner.augmentFlags.beatFirst;
          }
        }
      }
      let damageToA = 0;
      let damageToB = 0;
      if (bWon) {
        // 镜像胜利时同样只伤害挑战者 A。
        damageToA = damageInfo.damage;
        damageByPlayer.set(a.id, (damageByPlayer.get(a.id) || 0) + damageToA);
      } else if (aWon && !ghost) {
        damageToB = damageInfo.damage;
        damageByPlayer.set(b.id, (damageByPlayer.get(b.id) || 0) + damageToB);
      }
      const aResult = {
        round: this.round,
        won: aWon,
        draw,
        ghost,
        damage: damageToA,
        opponentId: b.id,
        opponentName: ghost ? `镜像·${b.name}` : b.name,
        opponentAvatar: b.avatar,
        survivors: aWon ? replay.result.survivorsA.length : 0,
      };
      const bResult = {
        round: this.round,
        won: bWon,
        draw,
        ghost: false,
        damage: damageToB,
        opponentId: a.id,
        opponentName: a.name,
        opponentAvatar: a.avatar,
        survivors: bWon ? replay.result.survivorsB.length : 0,
      };
      if (!ghost) {
        roundResults.set(b.id, bResult);
        a.lastOpponentId = b.id;
        b.lastOpponentId = a.id;
      }
      roundResults.set(a.id, aResult);
      a.lastResult = aResult;
      if (!ghost) b.lastResult = bResult;
    }

    for (const [playerId, damage] of damageByPlayer) {
      const player = this.getPlayer(playerId);
      if (!player) continue;
      player.hp = Math.max(0, player.hp - damage);
    }

    const newlyEliminated = this.players.filter(
      (p) => !p.eliminated && p.hp <= 0 && preHp.has(p.id),
    );
    const survivors = this.players.filter((p) => !p.eliminated && p.hp > 0);
    newlyEliminated.sort((a, b) => (preHp.get(b.id) || 0) - (preHp.get(a.id) || 0));
    newlyEliminated.forEach((player, i) => {
      player.eliminated = true;
      player.ready = false;
      player.placement = survivors.length + i + 1;
      this.addLog(
        `${player.name} 被抬出了草坪，获得第 ${player.placement} 名。`,
        'eliminate',
      );
    });

    this.lastMatchups = (this.combatPlan || []).map((record) => ({
      id: record.id,
      a: this.matchupPlayer(record.a, false),
      b: this.matchupPlayer(record.b, record.ghost),
      ghost: record.ghost,
      result: record.aWon ? 'a' : record.bWon ? 'b' : 'draw',
      damage: record.damageInfo.damage,
      damageToA: record.bWon ? record.damageInfo.damage : 0,
      damageToB: record.aWon && !record.ghost ? record.damageInfo.damage : 0,
      duration: record.replay.duration,
    }));

    // 为每个参战者补上“本回合结果”的对手信息。
    for (const player of this.players) {
      if (player.isBot) continue;
      const result = roundResults.get(player.id);
      if (result) {
        player.lastResult = result;
        const tag = result.draw ? '平局' : result.won ? '胜利' : '败北';
        const extra = result.damage > 0 ? `，损失 ${result.damage} 生命` : '';
        this.addLog(
          `${player.name} 对阵 ${result.opponentName}：${tag}${extra}。`,
          result.won ? 'win' : result.draw ? 'draw' : 'lose',
        );
      }
    }

    this.combatPlan = null;
    this.phase = 'between';
    this.combatEndsAt = now();

    if (this.shouldEndGame()) {
      this.finalize();
      return;
    }
    this.beginPlanning(this.round + 1, { initial: false });
  }

  shouldEndGame() {
    const alive = this.alivePlayers();
    const humansAlive = alive.filter((p) => !p.isBot);
    if (alive.length <= 1) return true;
    if (humansAlive.length === 0) return true;
    if (this.round >= MAX_ROUNDS) return true;
    return false;
  }

  finalize() {
    if (this.phase === 'gameover') return;
    const alive = this.alivePlayers().sort((a, b) => b.hp - a.hp || b.level - a.level);
    alive.forEach((player, i) => {
      player.placement = i + 1;
      player.eliminated = false;
    });
    // 确保所有未淘汰玩家都有名次；已经淘汰的保持原有名次。
    for (const player of this.players) {
      if (!player.placement) {
        player.placement = this.players.filter((p) => p.placement).length + 1;
      }
    }
    const winner = this.players.find((p) => p.placement === 1);
    this.phase = 'gameover';
    this.gameOverAt = now();
    this.planningEndsAt = 0;
    this.combatEndsAt = 0;
    this.addLog(
      winner
        ? `${winner.name} 赢得了僵顶之战！草坪暂时恢复了平静。`
        : '对局结束。',
      'victory',
    );
    this.broadcast();
  }

  tick() {
    if (this.phase === 'gameover') return;
    if (this.phase === 'lobby') {
      const stale = this.players.filter(
        (p) =>
          !p.isBot &&
          !this.clients.get(p.id)?.size &&
          now() - (p.lastSeen || p.joinedAt) > this.timings.lobbyDisconnect,
      );
      if (stale.length) {
        for (const player of stale) this.removePlayer(player.id, { silent: true });
      }
      return;
    }
    if (this.phase === 'planning') {
      this.maybeAcceleratePlanning();
      if (now() >= this.planningEndsAt) this.startCombat();
      return;
    }
    if (this.phase === 'combat') {
      if (now() >= this.combatEndsAt) this.finishCombat();
    }
  }

  teamArray(player) {
    return Object.entries(player.board || {})
      .filter(([, unit]) => unit)
      .map(([cell, unit]) => ({
        uid: unit.uid,
        unitId: unit.unitId,
        star: unit.star,
        cell: Number(cell),
        items: unitItems(unit).slice(),
      }));
  }

  shuffle(array) {
    const out = array.slice();
    for (let i = out.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  matchupPlayer(player, ghost = false) {
    return {
      id: player.id,
      name: ghost ? `镜像·${player.name}` : player.name,
      avatar: player.avatar,
      isBot: player.isBot,
      hp: player.hp,
      level: player.level,
      ghost,
    };
  }

  action(player, action) {
    if (!action || typeof action.type !== 'string') {
      return { ok: false, message: '无效操作' };
    }
    player.lastSeen = now();
    this.lastHumanActivity = now();
    if (action.type === 'ready') {
      return this.setReady(player, action.value !== false);
    }
    if (action.type === 'startGame') {
      if (player.id !== this.hostId) return { ok: false, message: '只有房主可以开始对局' };
      if (this.phase !== 'lobby') return { ok: false, message: '对局已经开始了' };
      const humans = this.players.filter((p) => !p.isBot);
      if (!humans.every((p) => p.ready)) {
        return { ok: false, message: '还有园丁没有准备好' };
      }
      try {
        this.forceStart();
      } catch (error) {
        return { ok: false, message: error.message };
      }
      return { ok: true };
    }
    if (action.type === 'leave') {
      return this.removePlayer(player.id);
    }
    if (action.type === 'setName') {
      const nextName = sanitizeName(action.name, player.name);
      if (!nextName) return { ok: false, message: '昵称不能为空' };
      if (nextName === player.name) return { ok: true, name: nextName, unchanged: true };
      const previous = player.name;
      player.name = nextName;
      this.addLog(`${previous} 将昵称改为「${nextName}」。`, 'info');
      this.broadcast();
      return { ok: true, name: nextName };
    }
    if (player.eliminated) return { ok: false, message: '你已被淘汰，只能观战' };
    if (this.phase !== 'planning') return { ok: false, message: '现在不能调整阵容' };

    switch (action.type) {
      case 'enableCollab': {
        if (this.mode !== 'solo') {
          return { ok: false, message: '联机模式的联动牌库由房主在开局时决定' };
        }
        if (this.collabEnabled) return { ok: true, already: true };
        this.collabEnabled = true;
        this.pool = createPool(true);
        for (const human of this.players.filter((p) => !p.isBot && !p.eliminated)) {
          rollShop(human, this.pool, this.rng);
        }
        this.addLog('联动牌库已加入本局，商店已刷新。', 'info');
        this.broadcast();
        return { ok: true };
      }
      case 'chooseAugment': {
        const offer = player.augmentOffer;
        if (!offer || offer.chosen) return { ok: false, message: '当前没有可选择的加成卡' };
        const cardId = String(action.cardId || '');
        if (!offer.cards.includes(cardId)) return { ok: false, message: '无效的加成卡' };
        const card = AUGMENT_BY_ID[cardId];
        if (!card) return { ok: false, message: '加成卡不存在' };
        this.applyAugment(player, card);
        player.augmentOffer = null;
        this.addLog(`${player.name} 选择了${card.rarity === 'common' ? '普通' : card.rarity === 'rare' ? '稀有' : '炫彩'}加成卡「${card.name}」。`, 'augment');
        this.sendSnapshotTo(player.id);
        return { ok: true, cardId };
      }
      case 'toggleShopLock': {
        player.shopLocked = !player.shopLocked;
        this.sendSnapshotTo(player.id);
        return { ok: true, locked: player.shopLocked };
      }
      case 'buy': {
        const result = buyFromShop(player, this.pool, action.index);
        if (result.ok) {
          this.addLog(`${player.name} 招募了 ${this.unitNameAt(player, result.unit)}。`, 'buy');
          this.sendSnapshotTo(player.id);
        }
        return result;
      }
      case 'sell': {
        const result = sellUnit(player, this.pool, action.area, action.index);
        if (result.ok) {
          this.addLog(`${player.name} 出售了一个弈子，回收 ${result.value} 阳光。`, 'sell');
          this.sendSnapshotTo(player.id);
        }
        return result;
      }
      case 'move': {
        const result = moveUnit(player, action.from, action.to);
        if (result.ok) this.sendSnapshotTo(player.id);
        return result;
      }
      case 'autoPlace': {
        const result = autoPlaceUnit(player, action.from, action.index);
        if (result.ok) this.sendSnapshotTo(player.id);
        return result;
      }
      case 'autoArrange': {
        const result = autoArrange(player);
        if (result.ok) {
          this.addLog(`${player.name} 使用了自动布阵。`, 'info');
          this.sendSnapshotTo(player.id);
        }
        return result;
      }
      case 'equipItem': {
        const result = equipItem(player, Number(action.itemIndex), action.area, Number(action.index));
        if (result.ok) {
          const itemName = ITEM_BY_ID[result.itemId]?.name || '装备';
          this.addLog(`${player.name} 给弈子装备了「${itemName}」。`, 'item');
          this.sendSnapshotTo(player.id);
          return { ok: true, itemId: result.itemId };
        }
        return result;
      }
      case 'unequipItem': {
        const result = unequipItem(
          player,
          action.area,
          Number(action.index),
          Number(action.itemIndex || 0),
        );
        if (result.ok) {
          const itemName = ITEM_BY_ID[result.itemId]?.name || '装备';
          this.addLog(`${player.name} 卸下了「${itemName}」。`, 'item');
          this.sendSnapshotTo(player.id);
          return { ok: true, itemId: result.itemId };
        }
        return result;
      }
      case 'useDuplicator': {
        const result = useDuplicator(player, action.area, Number(action.index));
        if (result.ok) {
          this.addLog(`${player.name} 使用了弈子复制器，复制了 ${ALL_UNIT_BY_ID[result.unitId]?.name || '一个弈子'}。`, 'item');
          this.sendSnapshotTo(player.id);
          return { ok: true, unitId: result.unitId, duplicators: result.duplicators };
        }
        return result;
      }
      case 'useRemover': {
        const result = useRemover(player, action.area, Number(action.index));
        if (result.ok) {
          const names = result.removed.map((id) => ITEM_BY_ID[id]?.name).filter(Boolean);
          this.addLog(`${player.name} 使用装备拆卸器，拆下了 ${names.join('、') || '全部装备'}。`, 'item');
          this.sendSnapshotTo(player.id);
          return {
            ok: true,
            removed: result.removed,
            removers: result.removers,
            overflowGold: result.overflowGold,
          };
        }
        return result;
      }
      case 'reroll': {
        const result = rerollShop(player, this.pool, this.rng);
        if (result.ok) this.sendSnapshotTo(player.id);
        return result.ok
          ? { ok: true, usedFree: Boolean(result.usedFree), freeRerolls: result.freeRerolls }
          : result;
      }
      case 'buyXp': {
        const result = buyXp(player);
        if (result.ok) {
          if (result.levelUp) this.addLog(`${player.name} 升到了 ${player.level} 级！`, 'level');
          this.sendSnapshotTo(player.id);
        }
        return result.ok
          ? { ok: true, levelUp: Boolean(result.levelUp), message: result.message }
          : result;
      }
      case 'ready': {
        return this.setReady(player, action.value !== false);
      }
      default:
        return { ok: false, message: '未知操作' };
    }
  }

  unitNameAt(_player, unit) {
    if (!unit) return '一个弈子';
    return ALL_UNIT_BY_ID[unit.unitId]?.name || '一个弈子';
  }

  removePlayer(playerId, { silent = false } = {}) {
    const player = this.getPlayer(playerId);
    if (!player) return { ok: false, message: '玩家不存在' };
    if (this.phase === 'lobby') {
      this.players = this.players.filter((p) => p.id !== playerId);
      this.clients.delete(playerId);
      this.manager.sessions.delete(player.token);
      if (this.hostId === playerId) {
        const next = this.players.find((p) => !p.isBot);
        this.hostId = next?.id || null;
      }
      if (!silent) this.addLog(`${player.name} 离开了房间。`, 'leave');
      if (this.humanCount() === 0) {
        this.destroy();
        this.manager.rooms.delete(this.id);
      } else {
        this.broadcast();
      }
      return { ok: true };
    }
    // 对局中主动离开：视为淘汰，并从后续匹配中移除。
    if (!player.eliminated) {
      const aliveBefore = this.alivePlayers();
      player.eliminated = true;
      player.hp = 0;
      player.ready = false;
      player.placement = aliveBefore.length;
      player.left = true;
      this.addLog(`${player.name} 退出了对局。`, 'leave');
      this.manager.sessions.delete(player.token);
      this.clients.delete(playerId);
      if (this.shouldEndGame()) this.finalize();
      else this.broadcast();
    }
    return { ok: true };
  }

  destroy() {
    this.phase = 'closed';
    for (const [playerId, set] of this.clients) {
      for (const res of [...set]) {
        try {
          res.end();
        } catch {
          // ignore
        }
      }
      this.clients.delete(playerId);
    }
    this.manager.removeRoomTokens(this);
  }

  addClient(playerId, res) {
    if (!this.clients.has(playerId)) this.clients.set(playerId, new Set());
    this.clients.get(playerId).add(res);
    const player = this.getPlayer(playerId);
    if (player) {
      player.connected = true;
      player.lastSeen = now();
    }
    this.lastHumanActivity = now();
  }

  removeClient(playerId, res) {
    const set = this.clients.get(playerId);
    if (!set) return;
    set.delete(res);
    if (set.size === 0) this.clients.delete(playerId);
    const player = this.getPlayer(playerId);
    if (player) {
      player.connected = this.clients.get(playerId)?.size > 0;
      player.lastSeen = now();
    }
    this.lastHumanActivity = now();
  }

  sendTo(playerId, payload) {
    const set = this.clients.get(playerId);
    if (!set) return;
    for (const res of [...set]) sseWrite(res, payload);
  }

  sendSnapshotTo(playerId) {
    const player = this.getPlayer(playerId);
    if (!player) return;
    this.sendTo(playerId, {
      type: 'snapshot',
      state: this.serializeFor(player),
    });
  }

  sendBattleTo(playerId) {
    const payload = this.battlePayloads.get(playerId);
    if (!payload) return;
    this.sendTo(playerId, {
      type: 'battle',
      battle: {
        ...payload,
        combatStartedAt: this.combatStartedAt,
        combatEndsAt: this.combatEndsAt,
      },
    });
  }

  broadcastBattles() {
    if (this.phase !== 'combat') return;
    for (const playerId of this.battlePayloads.keys()) {
      this.sendBattleTo(playerId);
    }
  }

  broadcast() {
    for (const playerId of this.clients.keys()) {
      const player = this.getPlayer(playerId);
      if (!player) continue;
      this.sendTo(playerId, {
        type: 'snapshot',
        state: this.serializeFor(player),
      });
    }
  }

  broadcastToAll(payload) {
    for (const set of this.clients.values()) {
      for (const res of [...set]) sseWrite(res, payload);
    }
  }

  serializeFor(viewer) {
    const publicPlayers = this.players.map((p) => this.publicPlayer(p));
    const you = this.privatePlayer(viewer);
    const state = {
      type: 'snapshot',
      serverNow: now(),
      room: {
        id: this.id,
        name: this.name,
        mode: this.mode,
        difficulty: this.difficulty,
        fillBots: this.fillBots,
        collabEnabled: Boolean(this.collabEnabled),
        augmentRarity: this.augmentRarity || null,
        augmentDraft: this.augmentDraft ? { ...this.augmentDraft, cards: this.augmentDraft.cards.slice() } : null,
        phase: this.phase,
        combatKind: this.combatKind,
        roundKind: this.roundKind,
        round: this.round,
        roundLabel: roundLabel(this.round || 1),
        stage: stageOfRound(this.round || 1),
        roundInStage: roundInStage(this.round || 1),
        roundsPerStage: ROUNDS_PER_STAGE,
        isPve: this.roundKind === 'pve',
        pve: this.roundKind === 'pve' ? this.pveInfo : null,
        hostId: this.hostId,
        maxPlayers: this.maxPlayers,
        planningEndsAt: this.phase === 'planning' ? this.planningEndsAt : 0,
        combatStartedAt: this.phase === 'combat' ? this.combatStartedAt : 0,
        combatEndsAt: this.phase === 'combat' ? this.combatEndsAt : 0,
        gameOverAt: this.gameOverAt,
        readyLocked: this.readyLocked,
        humanCount: this.humanCount(),
      },
      players: publicPlayers,
      you,
      matchups: this.lastMatchups,
      log: this.log.slice(-14),
      readyCount: this.players.filter((p) => !p.isBot && !p.eliminated && p.ready).length,
      humanAlive: this.players.filter((p) => !p.isBot && !p.eliminated && p.hp > 0).length,
      hasBattle: this.phase === 'combat' && this.battlePayloads.has(viewer.id),
    };
    return state;
  }

  publicPlayer(player) {
    const board = Object.entries(player.board || {})
      .filter(([, unit]) => unit)
      .map(([cell, unit]) => ({
        cell: Number(cell),
        uid: unit.uid,
        unitId: unit.unitId,
        star: unit.star,
        items: unitItems(unit).slice(),
      }))
      .sort((a, b) => a.cell - b.cell);
    const traits = getTraitDetails(board.map((u) => ({ unitId: u.unitId, star: u.star })))
      .filter((t) => t.active)
      .map((t) => ({
        id: t.id,
        name: t.name,
        icon: t.icon,
        color: t.color,
        count: t.count,
        tier: t.tier,
        text: t.currentText,
      }));
    return {
      id: player.id,
      name: player.name,
      avatar: safeAvatarOf(player),
      legend: player.legend || null,
      isBot: Boolean(player.isBot),
      hp: Math.max(0, Math.round(player.hp)),
      maxHp: player.maxHp || START_HP,
      level: player.level,
      streak: player.streak,
      wins: player.wins,
      losses: player.losses,
      ready: Boolean(player.ready),
      eliminated: Boolean(player.eliminated),
      placement: player.placement || null,
      connected: player.isBot || Boolean(this.clients.get(player.id)?.size),
      isHost: player.id === this.hostId,
      board,
      traits,
      lastResult: player.lastResult || null,
      style: player.profile?.style || (player.isBot ? '机器人' : '草坪指挥官'),
      botStyle: player.profile?.style || null,
      left: Boolean(player.left),
    };
  }

  privatePlayer(player) {
    const publicData = this.publicPlayer(player);
    const boardMap = {};
    for (const [cell, unit] of Object.entries(player.board || {})) {
      if (unit) boardMap[cell] = publicUnit(unit);
    }
    const shop = (player.shop || []).map((slot) => (slot?.unitId ? { unitId: slot.unitId } : null));
    const bench = (player.bench || []).map((unit) => publicUnit(unit));
    const traitDetails = traitsForBoard(player.board).map((t) => ({
      id: t.id,
      name: t.name,
      icon: t.icon,
      color: t.color,
      category: t.category,
      count: t.count,
      tier: t.tier,
      active: t.active,
      next: t.next,
      thresholds: t.thresholds,
      currentText: t.currentText,
      summary: t.summary,
      tiers: t.tiers,
    }));
    return {
      ...publicData,
      gold: player.gold,
      xp: player.xp,
      xpNeeded: player.level >= MAX_LEVEL ? null : xpNeeded(player.level),
      boardLimit: boardLimit(player),
      boardMap,
      bench,
      shop,
      items: (player.items || []).slice(),
      itemLimit: player.itemLimit || 12,
      removers: player.removers || 0,
      duplicators: player.duplicators || 0,
      augments: (player.augments || []).slice(),
      augmentFlags: { ...(player.augmentFlags || {}) },
      augmentOffer: player.augmentOffer || null,
      lastStageReward: player.lastStageReward || null,
      freeRerolls: player.freeRerolls || 0,
      shopLocked: Boolean(player.shopLocked),
      lastPveReward: player.lastPveReward || null,
      ready: Boolean(player.ready),
      canAct: this.phase === 'planning' && !player.eliminated,
      traits: traitDetails,
      lastIncome: player.lastIncome || null,
      isHost: player.id === this.hostId,
      canStart:
        player.id === this.hostId &&
        this.phase === 'lobby' &&
        this.players.filter((p) => !p.isBot).every((p) => p.ready),
      rerollCost: 2,
      xpCost: 4,
    };
  }

  addLog(text, kind = 'info') {
    this.log.push({ text, kind, at: now() });
    if (this.log.length > MAX_LOG) this.log = this.log.slice(-MAX_LOG);
  }
}

export function getLanAddresses() {
  const addresses = [];
  const interfaces = os.networkInterfaces();
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries || []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        addresses.push({ name, address: entry.address });
      }
    }
  }
  return addresses;
}

export { TIMINGS, sseWrite };
