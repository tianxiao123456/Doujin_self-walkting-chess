// 僵顶之战 · 共享经济、羁绊与战斗引擎
// 经济与商店逻辑由服务端调用；战斗模拟是确定性的，便于生成可回放的时间线。

import {
  UNITS,
  UNIT_BY_ID,
  ALL_UNITS,
  ALL_UNIT_BY_ID,
  TRAITS,
  ORIGIN_TRAITS,
  CLASS_TRAITS,
  BOARD_COLS,
  BOARD_ROWS,
  BENCH_SIZE,
  SHOP_SIZE,
  SHOP_ODDS,
  XP_TABLE,
  XP_PER_BUY,
  XP_PER_ROUND,
  starStatMultiplier,
  starAbilityMultiplier,
  STAR_COPIES,
  POOL_COPIES,
  MAX_STARS,
  MAX_LEVEL,
  START_LEVEL,
  START_GOLD,
  COMBAT_MAX_TIME,
  BOT_COMPS,
  BOT_PROFILES,
  STAGE_BASE_DAMAGE,
  stageOfRound,
} from './data.js';
import {
  ITEM_BY_ID,
  ITEMS,
  MAX_UNIT_ITEMS,
  ITEM_INVENTORY_LIMIT,
} from './items.js';

// ———————————————————————— 基础工具 ————————————————————————

export function createRng(seed) {
  let a = (seed >>> 0) || 0x9e3779b9;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0;
}

let UID_COUNTER = 0;
export function makeUid(prefix = 'u') {
  UID_COUNTER = (UID_COUNTER + 1) % 1e9;
  return `${prefix}${Date.now().toString(36)}${UID_COUNTER.toString(36)}`;
}

export function shuffle(array, rng) {
  const out = array.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function pick(array, rng) {
  return array[Math.floor(rng() * array.length)];
}

export const cellIndex = (row, col) => row * BOARD_COLS + col;
export const cellRow = (index) => Math.floor(index / BOARD_COLS);
export const cellCol = (index) => index % BOARD_COLS;
export const allCells = () => Array.from({ length: BOARD_COLS * BOARD_ROWS }, (_, i) => i);

// ———————————————————————— 玩家与弈子状态 ————————————————————————

export function createPlayerState(overrides = {}) {
  return {
    gold: START_GOLD,
    level: START_LEVEL,
    xp: 0,
    hp: 100,
    streak: 0,
    freeRerolls: 0,
    shopLocked: false,
    items: [],
    removers: 0,
    duplicators: 0,
    augments: [],
    augmentFlags: {},
    pendingAugments: [],
    goldPerRound: 0,
    augmentOffer: null,
    lastStageReward: null,
    itemLimit: ITEM_INVENTORY_LIMIT,
    shop: Array(SHOP_SIZE).fill(null),
    bench: Array(BENCH_SIZE).fill(null),
    board: {},
    ...overrides,
  };
}

export function createUnit(unitId, star = 1, items = []) {
  return { uid: makeUid('u'), unitId, star, items: items.filter(Boolean).slice(0, MAX_UNIT_ITEMS) };
}

export function unitItems(unit) {
  return Array.isArray(unit?.items) ? unit.items.filter(Boolean) : [];
}

export function itemSlotCount(unit) {
  return unitItems(unit).length;
}

export function boardSlotBonus(player) {
  let bonus = 0;
  for (const { unit } of iterPlayerUnits(player)) {
    for (const itemId of unitItems(unit)) {
      if (ITEM_BY_ID[itemId]?.stats?.boardSlots) bonus += ITEM_BY_ID[itemId].stats.boardSlots;
    }
  }
  return bonus;
}

export function addItemToInventory(player, itemId) {
  if (!ITEM_BY_ID[itemId]) return { ok: false, overflow: false };
  if (!Array.isArray(player.items)) player.items = [];
  if (player.items.length < (player.itemLimit || ITEM_INVENTORY_LIMIT)) {
    player.items.push(itemId);
    return { ok: true, overflow: false };
  }
  // 装备栏满了就换成阳光，避免战利品凭空消失。
  player.gold += 3;
  return { ok: false, overflow: true, gold: 3 };
}

export function grantPveItems(player, itemIds = []) {
  const gained = [];
  let gold = 0;
  for (const itemId of itemIds) {
    const result = addItemToInventory(player, itemId);
    if (result.ok) gained.push(itemId);
    if (result.overflow) gold += result.gold || 0;
  }
  return { gained, overflowGold: gold };
}

export function equipItem(player, itemIndex, area, index) {
  if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= (player.items || []).length) {
    return { ok: false, message: '装备不存在' };
  }
  const unit = getUnitAt(player, area, index);
  if (!unit) return { ok: false, message: '请选择一个弈子来装备' };
  const items = unitItems(unit);
  if (items.length >= MAX_UNIT_ITEMS) return { ok: false, message: `每个弈子最多装备 ${MAX_UNIT_ITEMS} 件装备` };
  const [itemId] = player.items.splice(itemIndex, 1);
  unit.items = [...items, itemId];
  return { ok: true, itemId, unit, area, index };
}

export function useRemover(player, area, index) {
  if (!player.removers || player.removers <= 0) {
    return { ok: false, message: '没有装备拆卸器' };
  }
  const unit = getUnitAt(player, area, index);
  if (!unit) return { ok: false, message: '请选择一个弈子' };
  const removed = unitItems(unit);
  if (!removed.length) return { ok: false, message: '这个弈子没有装备' };
  player.removers -= 1;
  unit.items = [];
  let overflowGold = 0;
  for (const itemId of removed) {
    const added = addItemToInventory(player, itemId);
    if (added.overflow) overflowGold += added.gold || 0;
  }
  return { ok: true, removed, overflowGold, removers: player.removers };
}

export function useDuplicator(player, area, index) {
  if (!player.duplicators || player.duplicators <= 0) {
    return { ok: false, message: '没有弈子复制器' };
  }
  const unit = getUnitAt(player, area, index);
  if (!unit) return { ok: false, message: '请选择一个弈子' };
  const result = addUnitToPlayer(player, unit.unitId, 1);
  if (!result.ok) return result;
  player.duplicators -= 1;
  return { ok: true, unit: result.unit, unitId: unit.unitId, duplicators: player.duplicators };
}

export function unequipItem(player, area, index, itemIndex = 0) {
  const unit = getUnitAt(player, area, index);
  if (!unit) return { ok: false, message: '这里没有弈子' };
  const items = unitItems(unit);
  if (!Number.isInteger(itemIndex) || itemIndex < 0 || itemIndex >= items.length) {
    return { ok: false, message: '这个弈子没有该装备' };
  }
  if ((player.items || []).length >= (player.itemLimit || ITEM_INVENTORY_LIMIT)) {
    return { ok: false, message: '装备栏已满，无法卸下' };
  }
  const [itemId] = items.splice(itemIndex, 1);
  unit.items = items;
  player.items.push(itemId);
  return { ok: true, itemId };
}

export function xpNeeded(level) {
  return XP_TABLE[level] ?? Infinity;
}

export function boardLimit(player) {
  return Math.min(MAX_LEVEL + 2, player.level + boardSlotBonus(player));
}

export function boardUnitCount(player) {
  return Object.keys(player.board || {}).length;
}

export function getUnitAt(player, area, index) {
  if (area === 'board') return player.board[index] || null;
  if (area === 'bench') return player.bench[index] || null;
  return null;
}

export function takeUnitAt(player, area, index) {
  const unit = getUnitAt(player, area, index);
  if (!unit) return null;
  if (area === 'board') delete player.board[index];
  else player.bench[index] = null;
  return unit;
}

export function putUnitAt(player, area, index, unit) {
  if (area === 'board') player.board[index] = unit;
  else player.bench[index] = unit;
}

export function iterPlayerUnits(player) {
  const list = [];
  for (const [key, unit] of Object.entries(player.board || {})) {
    if (unit) list.push({ unit, area: 'board', index: Number(key) });
  }
  (player.bench || []).forEach((unit, index) => {
    if (unit) list.push({ unit, area: 'bench', index });
  });
  return list;
}

export function findFreeBench(player) {
  return player.bench.findIndex((slot) => !slot);
}

export function locateUnit(player, uid) {
  for (const [key, unit] of Object.entries(player.board || {})) {
    if (unit?.uid === uid) return { area: 'board', index: Number(key), unit };
  }
  for (let i = 0; i < player.bench.length; i += 1) {
    if (player.bench[i]?.uid === uid) return { area: 'bench', index: i, unit: player.bench[i] };
  }
  return null;
}

export function unitSellValue(unit) {
  const def = UNIT_BY_ID[unit?.unitId];
  if (!def) return 0;
  return def.cost * (unit.star === 3 ? 9 : unit.star === 2 ? 3 : 1);
}

export function unitTraitIds(unitId) {
  return UNIT_BY_ID[unitId]?.traits || [];
}

export function unitStarStats(unitId, star = 1) {
  const def = UNIT_BY_ID[unitId];
  if (!def) return null;
  const mult = starStatMultiplier(def.cost, star);
  return {
    hp: Math.round(def.hp * mult),
    atk: Math.round(def.atk * mult),
    as: def.as,
    armor: def.armor,
    range: def.range,
    move: def.move,
    cost: def.cost,
    star,
  };
}

export function unitBoardPower(unit) {
  const def = UNIT_BY_ID[unit?.unitId];
  if (!def) return 0;
  return def.cost * 10 + unit.star * 16;
}

// ———————————————————————— 牌库与商店 ————————————————————————

export function createPool(includeCollab = false) {
  const pool = {};
  for (const unit of UNITS) {
    if (!includeCollab && unit.collab) continue;
    pool[unit.id] = POOL_COPIES[unit.cost] || 0;
  }
  return pool;
}

function returnShopCopies(player, pool) {
  if (!player?.shop) return;
  for (const slot of player.shop) {
    if (slot?.unitId && Object.hasOwn(pool, slot.unitId)) pool[slot.unitId] += 1;
  }
}

function oddsForLevel(level) {
  return SHOP_ODDS[Math.min(MAX_LEVEL, Math.max(4, level))] || SHOP_ODDS[4];
}

function chooseCost(level, rng, pool) {
  const odds = oddsForLevel(level);
  const availableCosts = [1, 2, 3, 4, 5].filter((cost) =>
    UNITS.some((unit) => unit.cost === cost && (pool[unit.id] || 0) > 0),
  );
  if (!availableCosts.length) return null;
  let roll = rng();
  let picked = null;
  for (let i = 0; i < odds.length; i += 1) {
    if (roll < odds[i] && availableCosts.includes(i + 1)) {
      picked = i + 1;
      break;
    }
    roll -= odds[i];
  }
  if (!picked) {
    // 应用等级概率后牌库可能暂时枯竭，从仍然有牌的阶级里补一个。
    picked = pick(availableCosts, rng);
  }
  return picked;
}

export function isUnitUnlockedForPlayer(unit, player) {
  if (!unit?.requiresTrait) return true;
  if (!player) return false;
  const boardUnits = Object.values(player.board || {})
    .filter(Boolean)
    .map((entry) => ({ unitId: entry.unitId, star: entry.star }));
  const traitActive = getTraitDetails(boardUnits).some(
    (trait) => trait.id === unit.requiresTrait && trait.active,
  );
  if (!traitActive) return false;
  return (unit.requiresUnits || []).every((id) => boardUnits.some((entry) => entry.unitId === id));
}

function drawUnitId(player, level, rng, pool) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const cost = chooseCost(level, rng, pool);
    if (!cost) break;
    const candidates = UNITS.filter(
      (unit) => unit.cost === cost && (pool[unit.id] || 0) > 0 && isUnitUnlockedForPlayer(unit, player),
    );
    if (candidates.length) {
      const unit = pick(candidates, rng);
      pool[unit.id] -= 1;
      return unit.id;
    }
  }
  const remaining = UNITS.filter(
    (unit) => (pool[unit.id] || 0) > 0 && isUnitUnlockedForPlayer(unit, player),
  );
  if (!remaining.length) return null;
  const unit = pick(remaining, rng);
  pool[unit.id] -= 1;
  return unit.id;
}

export function rollShop(player, pool, rng) {
  returnShopCopies(player, pool);
  const next = [];
  for (let i = 0; i < SHOP_SIZE; i += 1) {
    const unitId = drawUnitId(player, player.level, rng, pool);
    next.push(unitId ? { unitId } : null);
  }
  player.shop = next;
  return next;
}

export function rerollShop(player, pool, rng) {
  const usedFree = (player.freeRerolls || 0) > 0;
  const cost = usedFree ? 0 : 2;
  if (!usedFree && player.gold < cost) return { ok: false, message: '阳光不足，无法刷新' };
  if (usedFree) player.freeRerolls -= 1;
  else player.gold -= cost;
  rollShop(player, pool, rng);
  return { ok: true, player, usedFree, freeRerolls: player.freeRerolls || 0 };
}

export function buyXp(player) {
  if (player.level >= MAX_LEVEL) return { ok: false, message: '已达到最高等级' };
  const cost = 4;
  if (player.gold < cost) return { ok: false, message: '阳光不足，无法购买经验' };
  player.gold -= cost;
  return grantXp(player, XP_PER_BUY);
}

export function grantXp(player, amount) {
  if (player.level >= MAX_LEVEL) {
    player.xp = 0;
    return { ok: true, levelUp: false, message: '已达到最高等级' };
  }
  player.xp += amount;
  let levelUp = false;
  while (player.level < MAX_LEVEL && player.xp >= xpNeeded(player.level)) {
    player.xp -= xpNeeded(player.level);
    player.level += 1;
    levelUp = true;
  }
  if (player.level >= MAX_LEVEL) player.xp = 0;
  return { ok: true, levelUp, player };
}

export function grantRoundXp(player, amount = XP_PER_ROUND) {
  if (player.level < MAX_LEVEL) grantXp(player, amount);
}

function unitsByIdAndStar(player, unitId, star) {
  return iterPlayerUnits(player).filter(
    ({ unit }) => unit.unitId === unitId && unit.star === star,
  );
}

function resolveCombinesFor(player, unitId) {
  let merged = 0;
  let guard = 0;
  while (guard < 5) {
    guard += 1;
    let didMerge = false;
    for (let star = 1; star < MAX_STARS; star += 1) {
      const matches = unitsByIdAndStar(player, unitId, star);
      if (matches.length < 3) continue;
      // 优先保留在场上的弈子，否则保留备战席里最靠前的一个。
      matches.sort((a, b) => {
        if (a.area !== b.area) return a.area === 'board' ? -1 : 1;
        return a.index - b.index;
      });
      const keep = matches[0];
      const carriedItems = matches.slice(0, 3).flatMap((match) => unitItems(match.unit));
      for (const extra of matches.slice(1, 3)) takeUnitAt(player, extra.area, extra.index);
      keep.unit.star += 1;
      keep.unit.items = carriedItems.slice(0, MAX_UNIT_ITEMS);
      for (const overflow of carriedItems.slice(MAX_UNIT_ITEMS)) addItemToInventory(player, overflow);
      didMerge = true;
      merged += 1;
      break;
    }
    if (!didMerge) break;
  }
  return merged;
}

export function canAddUnit(player, unitId) {
  if (findFreeBench(player) >= 0) return true;
  if (unitsByIdAndStar(player, unitId, 1).length >= 2) return true;
  if (unitsByIdAndStar(player, unitId, 2).length >= 2) return true;
  return false;
}

export function addUnitToPlayer(player, unitId, star = 1) {
  let target = findFreeBench(player);
  if (target < 0) {
    // 备战席满时，如果场上或备战席已有两张同名同星，可以直接合成。
    for (const mergeStar of [1, 2]) {
      const matches = unitsByIdAndStar(player, unitId, mergeStar);
      if (matches.length < 2) continue;
      matches.sort((a, b) => (a.area === 'board' ? -1 : 1) - (b.area === 'board' ? -1 : 1));
      const [a, b] = matches;
      const carriedItems = [...unitItems(a.unit), ...unitItems(b.unit)];
      takeUnitAt(player, a.area, a.index);
      takeUnitAt(player, b.area, b.index);
      const upgraded = createUnit(unitId, mergeStar + 1, carriedItems.slice(0, MAX_UNIT_ITEMS));
      for (const overflow of carriedItems.slice(MAX_UNIT_ITEMS)) addItemToInventory(player, overflow);
      // 放回其中位置：优先棋盘格；找不到空位就放到对应棋盘格。
      if (a.area === 'board') putUnitAt(player, 'board', a.index, upgraded);
      else if (b.area === 'board') putUnitAt(player, 'board', b.index, upgraded);
      else putUnitAt(player, 'bench', a.index, upgraded);
      const extra = resolveCombinesFor(player, unitId);
      return { ok: true, unit: upgraded, merged: extra + 1 };
    }
    return { ok: false, message: '备战席已满，先出售或上场一个弈子吧' };
  }
  const unit = createUnit(unitId, star);
  player.bench[target] = unit;
  const merged = resolveCombinesFor(player, unitId);
  return { ok: true, unit, merged };
}

export function buyFromShop(player, pool, index) {
  if (!Number.isInteger(index) || index < 0 || index >= SHOP_SIZE) {
    return { ok: false, message: '无效的商店位置' };
  }
  const slot = player.shop[index];
  if (!slot?.unitId) return { ok: false, message: '这个格子已经空了' };
  const def = UNIT_BY_ID[slot.unitId];
  if (!def) return { ok: false, message: '未知弈子' };
  if (player.gold < def.cost) return { ok: false, message: `需要 ${def.cost} 阳光` };
  if (!canAddUnit(player, slot.unitId)) return { ok: false, message: '备战席已满' };
  player.gold -= def.cost;
  player.shop[index] = null;
  const result = addUnitToPlayer(player, slot.unitId);
  if (!result.ok) {
    player.gold += def.cost;
    player.shop[index] = slot;
    return result;
  }
  return { ok: true, unit: result.unit, merged: result.merged || 0, cost: def.cost };
}

export function sellUnit(player, pool, area, index) {
  const unit = getUnitAt(player, area, index);
  if (!unit) return { ok: false, message: '这里没有弈子' };
  const value = unitSellValue(unit);
  const returnedItems = unitItems(unit);
  takeUnitAt(player, area, index);
  if (Object.hasOwn(pool, unit.unitId)) {
    pool[unit.unitId] += STAR_COPIES[unit.star] || 1;
  }
  player.gold += value;
  let overflowGold = 0;
  for (const itemId of returnedItems) {
    const added = addItemToInventory(player, itemId);
    if (added.overflow) overflowGold += added.gold || 0;
  }
  return { ok: true, value, unit, itemsReturned: returnedItems, overflowGold };
}

export function moveUnit(player, from, to) {
  if (!from || !to || !['board', 'bench'].includes(from.area) || !['board', 'bench'].includes(to.area)) {
    return { ok: false, message: '无效的位置' };
  }
  if (to.area === 'board' && (to.index < 0 || to.index >= BOARD_COLS * BOARD_ROWS)) {
    return { ok: false, message: '无效的棋盘格' };
  }
  if (to.area === 'bench' && (to.index < 0 || to.index >= BENCH_SIZE)) {
    return { ok: false, message: '无效的备战席' };
  }
  const unit = getUnitAt(player, from.area, from.index);
  if (!unit) return { ok: false, message: '没有可移动的弈子' };
  if (from.area === to.area && from.index === to.index) return { ok: true };
  const targetUnit = getUnitAt(player, to.area, to.index);
  if (to.area === 'board' && !targetUnit && from.area === 'bench' && boardUnitCount(player) >= boardLimit(player)) {
    return { ok: false, message: `当前等级最多上阵 ${boardLimit(player)} 个弈子` };
  }
  takeUnitAt(player, from.area, from.index);
  if (targetUnit) takeUnitAt(player, to.area, to.index);
  putUnitAt(player, to.area, to.index, unit);
  if (targetUnit) putUnitAt(player, from.area, from.index, targetUnit);
  return { ok: true };
}

const CENTER_OUT_COLUMNS = [3, 2, 4, 1, 5, 0, 6];
const CENTER_OUT_CELLS = [
  ...CENTER_OUT_COLUMNS.map((c) => cellIndex(0, c)),
  ...CENTER_OUT_COLUMNS.map((c) => cellIndex(1, c)),
  ...CENTER_OUT_COLUMNS.map((c) => cellIndex(2, c)),
  ...CENTER_OUT_COLUMNS.map((c) => cellIndex(3, c)),
];

export function autoArrange(player) {
  const units = iterPlayerUnits(player).map(({ unit }) => unit);
  for (const key of Object.keys(player.board)) delete player.board[key];
  player.bench = Array(BENCH_SIZE).fill(null);
  const limit = boardLimit(player);
  const sorted = units.slice().sort((a, b) => {
    const pa = unitBoardPower(a);
    const pb = unitBoardPower(b);
    if (pa !== pb) return pb - pa;
    return a.uid.localeCompare(b.uid);
  });
  const onBoard = sorted.slice(0, limit);
  const remaining = sorted.slice(limit);
  const melee = onBoard.filter((u) => (UNIT_BY_ID[u.unitId]?.range || 1) <= 1.8);
  const ranged = onBoard.filter((u) => (UNIT_BY_ID[u.unitId]?.range || 1) > 1.8);
  const used = new Set();
  const placeAt = (unit, index) => {
    if (used.has(index)) return;
    player.board[index] = unit;
    used.add(index);
  };
  const meleeCells = [
    ...CENTER_OUT_COLUMNS.map((c) => cellIndex(0, c)),
    ...CENTER_OUT_COLUMNS.map((c) => cellIndex(1, c)),
  ];
  const rangedCells = [
    ...CENTER_OUT_COLUMNS.map((c) => cellIndex(3, c)),
    ...CENTER_OUT_COLUMNS.map((c) => cellIndex(2, c)),
  ];
  melee.forEach((unit, i) => placeAt(unit, meleeCells[i]));
  ranged.forEach((unit, i) => placeAt(unit, rangedCells[i]));
  for (const unit of onBoard) {
    if (!Object.values(player.board).includes(unit)) {
      const free = [...meleeCells, ...rangedCells].find((c) => !used.has(c));
      if (free != null) placeAt(unit, free);
    }
  }
  remaining.forEach((unit, i) => {
    player.bench[i] = unit;
  });
  return { ok: true };
}

export function autoPlaceUnit(player, from, preferredIndex = null) {
  const unit = getUnitAt(player, from.area, from.index);
  if (!unit) return { ok: false, message: '没有可移动的弈子' };
  if (boardUnitCount(player) >= boardLimit(player) && from.area !== 'board') {
    return { ok: false, message: '上阵数量已满' };
  }
  const candidates = preferredIndex != null ? [preferredIndex, ...allCells()] : allCells();
  const free = candidates.find((idx) => !player.board[idx]);
  if (free == null) return { ok: false, message: '棋盘已满' };
  return moveUnit(player, from, { area: 'board', index: free });
}

// ———————————————————————— 羁绊计算 ————————————————————————

export function computeTraitCounts(units) {
  const seen = new Set();
  const counts = {};
  for (const entry of units) {
    const unitId = entry.unitId || entry.unit?.unitId;
    if (!unitId || seen.has(unitId)) continue;
    seen.add(unitId);
    const def = ALL_UNIT_BY_ID[unitId];
    if (!def) continue;
    for (const trait of def.traits) counts[trait] = (counts[trait] || 0) + 1;
  }
  return counts;
}

export function traitTier(trait, count) {
  let tier = -1;
  for (let i = 0; i < trait.thresholds.length; i += 1) {
    if (count >= trait.thresholds[i]) tier = i;
  }
  return tier;
}

export function getTraitDetails(units) {
  const counts = computeTraitCounts(units);
  const details = [];
  for (const trait of Object.values(TRAITS)) {
    const count = counts[trait.id] || 0;
    if (!count) continue;
    const tier = traitTier(trait, count);
    const next = trait.thresholds.find((t) => t > count) ?? null;
    details.push({
      id: trait.id,
      name: trait.name,
      icon: trait.icon,
      color: trait.color,
      category: trait.category,
      count,
      tier,
      active: tier >= 0,
      next,
      thresholds: trait.thresholds,
      currentText: tier >= 0 ? trait.tiers[tier].text : '',
      summary: trait.summary,
      tiers: trait.tiers,
    });
  }
  details.sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (a.category !== b.category) return a.category === 'origin' ? -1 : 1;
    if (a.count !== b.count) return b.count - a.count;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
  return details;
}

export function getActiveTraitIds(units) {
  const details = getTraitDetails(units);
  return details.filter((d) => d.active).map((d) => d.id);
}

export function traitsForBoard(boardObject) {
  const units = Object.values(boardObject || {}).filter(Boolean).map((u) => ({ unitId: u.unitId, star: u.star }));
  return getTraitDetails(units);
}

// ———————————————————————— 战斗模拟 ————————————————————————

const COMBAT_DT = 0.05;
const FRAME_INTERVAL = 0.2;
const MAGIC_RESIST = 20;
// 自走棋的战斗需要足够紧凑；该系数只影响战斗结算，不改变面板上的基础攻击力。
const DAMAGE_SCALE = 1.62;

function round2(n) {
  return Math.round(n * 100) / 100;
}

function starValue(values, star) {
  if (!Array.isArray(values)) return values;
  return values[clamp(star - 1, 0, values.length - 1)];
}

function applyItemStats(unit, itemIds = []) {
  const passives = new Set();
  for (const itemId of itemIds) {
    const item = ITEM_BY_ID[itemId];
    if (!item) continue;
    const stats = item.stats || {};
    unit.maxHp += stats.hp || 0;
    unit.atk += stats.atk || 0;
    if (stats.asPct) unit.as *= 1 + stats.asPct;
    unit.armor += stats.armor || 0;
    unit.magicResist += stats.mr || 0;
    unit.ap += stats.ap || 0;
    unit.lifesteal += stats.lifesteal || 0;
    unit.critChance += stats.critChance || 0;
    unit.critDamage += stats.critDamage || 0;
    unit.damageAmp += stats.damageAmp || 0;
    unit.cooldownReduction = Math.min(0.5, unit.cooldownReduction + (stats.cooldownReduction || 0));
    unit.regenPct += stats.regenPct || 0;
    if (item.passive) passives.add(item.passive.kind);
  }
  unit.itemPassives = passives;
  unit.itemIds = itemIds.slice(0, MAX_UNIT_ITEMS);
  if (passives.has('triHead')) {
    unit.maxHp *= 3;
    unit.as *= 6;
  }
  unit.maxHp = Math.round(unit.maxHp);
  unit.hp = unit.maxHp;
  unit.atk = Math.round(unit.atk);
  unit.armor = Math.round(unit.armor);
  unit.magicResist = Math.round(unit.magicResist);
  unit.abilityCooldown = Math.max(1.2, unit.ability.cooldown * (1 - unit.cooldownReduction));
  return unit;
}

function createCombatUnit(instance, team, statMod = 1) {
  const def = ALL_UNIT_BY_ID[instance.unitId];
  const star = instance.star || 1;
  const mult = starStatMultiplier(def.cost, star);
  const row = cellRow(instance.cell);
  const col = cellCol(instance.cell);
  const x = col + 0.5;
  const y = team === 'a' ? 4 + row + 0.5 : 3 - row + 0.5;
  const statBoost = Number(instance.statBoost) || 1;
  const hp = Math.round(def.hp * mult * statMod * statBoost + (instance.bonusHp || 0));
  const unit = {
    uid: `combat_${team}_${instance.uid}`,
    sourceUid: instance.uid,
    unitId: def.id,
    name: def.name,
    star,
    team,
    cost: def.cost,
    cell: instance.cell,
    x,
    y,
    hp,
    maxHp: hp,
    atk: Math.round(def.atk * mult * statMod * statBoost),
    baseAs: def.as,
    as: def.as * statBoost,
    armor: Math.round(def.armor * statBoost),
    magicResist: Math.round((def.mr ?? MAGIC_RESIST) * statBoost),
    range: def.range,
    move: def.move,
    ability: def.ability,
    abilityReadyAt: 0,
    abilityTimer: 0,
    abilityCooldown: def.ability.cooldown,
    attackTimer: 0.15,
    alive: true,
    shield: 0,
    shieldMax: 0,
    dr: 0,
    lifesteal: 0,
    ap: 1,
    abilityAmp: 1,
    abilityStarMult: starAbilityMultiplier(star),
    radiusMul: 1,
    splash: 0,
    slowPct: 0,
    slowDuration: 0,
    asBuffValue: 0,
    asBuffUntil: 0,
    atkBuffValue: 1,
    atkBuffCharges: 0,
    atkBuffUntil: 0,
    extraTargets: 0,
    extraDamagePct: 0,
    extraTargetsUntil: 0,
    freezeUntil: 0,
    stunUntil: 0,
    slowUntil: 0,
    disarmUntil: 0,
    disarmPct: 0,
    poisonDps: 0,
    poisonUntil: 0,
    tauntRadius: 0,
    reviveUsed: false,
    revivePct: 0,
    damageDone: 0,
    damageTaken: 0,
    healingDone: 0,
    targetUid: null,
    lastCastName: '',
    critChance: 0,
    critDamage: 0,
    abilityCritChance: 0,
    abilityCritDamage: 0,
    damageAmp: 1 + (instance.bonusDamageAmp || 0),
    cooldownReduction: 0,
    regenPct: 0,
    vulnerable: 0,
    itemPassives: new Set(),
    itemIds: [],
    rageStacks: 0,
    titanStacks: 0,
    attackCount: 0,
    itemBurnTimer: 0,
    redemptionTimer: 5.5,
  };
  return applyItemStats(unit, Array.isArray(instance.items) ? instance.items : []);
}

function applyTeamTraits(teamUnits, statMod) {
  const traitUnits = teamUnits.map((u) => ({ unitId: u.unitId, star: u.star }));
  const counts = computeTraitCounts(traitUnits);
  const tierOf = (id) => (counts[id] ? traitTier(TRAITS[id], counts[id]) : -1);

  const T = {
    garden: tierOf('garden'),
    grave: tierOf('grave'),
    shroom: tierOf('shroom'),
    mech: tierOf('mech'),
    shooter: tierOf('shooter'),
    guard: tierOf('guard'),
    bomber: tierOf('bomber'),
    fighter: tierOf('fighter'),
    caster: tierOf('caster'),
    support: tierOf('support'),
    pult: tierOf('pult'),
    frost: tierOf('frost'),
    bulletstorm: tierOf('bulletstorm'),
    colossus: tierOf('colossus'),
    overlord: tierOf('overlord'),
    dave_aura: tierOf('dave_aura'),
    permafrost: tierOf('permafrost'),
    sunbloom: tierOf('sunbloom'),
    hok: tierOf('hok'),
    lol: tierOf('lol'),
    delta: tierOf('delta'),
    ninja: tierOf('ninja'),
    band: tierOf('band'),
    valorant: tierOf('valorant'),
    sky: tierOf('sky'),
    sora_bond: tierOf('sora_bond'),
    yoru_bond: tierOf('yoru_bond'),
    sage_blessing: tierOf('sage_blessing'),
    deer_bond: tierOf('deer_bond'),
    shark_hunt: tierOf('shark_hunt'),
    baron_wrath: tierOf('baron_wrath'),
    wolf_pack: tierOf('wolf_pack'),
    nine_tails: tierOf('nine_tails'),
    world_star: tierOf('world_star'),
    stage_light: tierOf('stage_light'),
    warehouse: tierOf('warehouse'),
    piltover: tierOf('piltover'),
    hexbaron: tierOf('hexbaron'),
    sisters: tierOf('sisters'),
  };

  // 先把全队效果应用到每个单位。
  for (const unit of teamUnits) {
    const traits = ALL_UNIT_BY_ID[unit.unitId].traits;
    const has = (id) => traits.includes(id);
    unit.hpMul = 1;
    unit.atkMul = 1;

    // 庭院：按最高档位提供开局护盾。
    if (T.garden === 0 && has('garden')) unit.shield += 180;
    if (T.garden === 1) {
      if (has('garden')) unit.shield += 420;
      else unit.shield += 140;
    }
    if (T.garden >= 2) unit.shield += 780;

    // 墓地：生命偷取与复活。
    if (T.grave >= 0 && has('grave')) {
      unit.lifesteal = Math.max(unit.lifesteal, T.grave === 0 ? 0.16 : T.grave === 1 ? 0.26 : 0.35);
      if (T.grave >= 1) unit.revivePct = T.grave >= 2 ? 0.5 : 0.3;
    }
    if (T.grave >= 2) unit.lifesteal = Math.max(unit.lifesteal, 0.15);

    // 菌菇：攻击附毒；三件套提供全队法强。
    if (T.shroom >= 0 && has('shroom')) {
      unit.poisonOnHit = T.shroom >= 1 ? 38 : 22;
      unit.poisonOnHitDuration = 3;
    }
    if (T.shroom >= 1) unit.ap += 0.2;

    // 机械：护盾和减伤。
    if (T.mech >= 0) {
      if (has('mech')) {
        unit.shield += T.mech >= 1 ? 720 : 320;
        unit.dr = Math.max(unit.dr, T.mech >= 1 ? 0.18 : 0.1);
      }
      if (T.mech >= 1) unit.shield += 260;
    }

    // 职业加成。
    if (has('shooter') && T.shooter >= 0) {
      unit.as *= T.shooter >= 1 ? 1.38 : 1.18;
      if (T.shooter >= 1) unit.range += 0.3;
    }
    if (has('guard') && T.guard >= 0) {
      unit.armor += T.guard >= 1 ? 70 : 30;
      unit.tauntRadius = T.guard >= 1 ? 3.4 : 2.4;
      if (T.guard >= 1) unit.hpMul += 0.25;
    }
    if (has('fighter') && T.fighter >= 0) {
      unit.hpMul += T.fighter >= 1 ? 0.38 : 0.18;
      unit.atkMul += T.fighter >= 1 ? 0.32 : 0.15;
    }
    if (has('caster') && T.caster >= 0) {
      unit.ap += T.caster >= 1 ? 0.7 : 0.3;
    }
    if (has('bomber') && T.bomber >= 0) {
      unit.abilityAmp *= T.bomber >= 1 ? 1.9 : 1.4;
      if (T.bomber >= 1) unit.radiusMul = 1.2;
    }
    if (has('pult') && T.pult >= 0) {
      unit.splash = 0.5;
    }
    if (has('frost') && T.frost >= 0) {
      unit.slowPct = Math.max(unit.slowPct, T.frost >= 1 ? 0.45 : 0.26);
      unit.slowDuration = T.frost >= 1 ? 2.5 : 2;
    }
    if (has('support') && T.support >= 0) {
      unit.supportPower = 1.3;
    }

    // 五费弈子的专属羁绊：只对自己所属的五费单位生效一次，但提供全队光环。
    if (T.bulletstorm >= 0) unit.as *= 1.15;
    if (T.colossus >= 0) unit.hpMul += 0.12;
    if (T.overlord >= 0) {
      unit.armor += 16;
      unit.magicResist += 16;
    }
    if (T.dave_aura >= 0) {
      unit.atkMul += 0.1;
      unit.dr = Math.max(unit.dr, 0.06);
    }
    if (T.permafrost >= 0) {
      unit.slowPct = Math.max(unit.slowPct, 0.12);
      unit.slowDuration = Math.max(unit.slowDuration, 2.2);
    }

    // 联动来源羁绊。
    if (has('hok') && T.hok >= 0) {
      unit.as *= T.hok >= 1 ? 1.28 : 1.12;
      if (T.hok >= 1) unit.armor += 10;
    }
    if (has('lol') && T.lol >= 0) {
      unit.ap += T.lol >= 1 ? 0.5 : 0.2;
      if (T.lol >= 1) unit.magicResist += 10;
    }
    if (has('delta') && T.delta >= 0) {
      unit.atkMul += T.delta >= 1 ? 0.3 : 0.15;
      if (T.delta >= 1) unit.armor += 12;
    }
    if (has('ninja') && T.ninja >= 0) {
      unit.lifesteal = Math.max(unit.lifesteal, T.ninja >= 1 ? 0.22 : 0.12);
      if (T.ninja >= 1) unit.as *= 1.15;
    }
    if (has('band') && T.band >= 0) {
      unit.ap += T.band >= 1 ? 0.35 : 0.15;
    }
    if (has('valorant') && T.valorant >= 0) {
      unit.atkMul += T.valorant >= 1 ? 0.28 : 0.15;
      if (T.valorant >= 1) unit.abilityCritChance = (unit.abilityCritChance || 0) + 0.15;
    }
    if (has('sky') && T.sky >= 0 && (unit.unitId === 'sora' || unit.unitId === 'yoru')) {
      unit.skyBond = true;
    }
    if (has('sora_bond') && T.sora_bond >= 0 && unit.unitId === 'sora') {
      unit.as *= 1.12;
    }
    if (has('yoru_bond') && T.yoru_bond >= 0 && unit.unitId === 'yoru') {
      const oldMax = unit.maxHp;
      unit.maxHp *= 1.08;
      unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp - oldMax);
    }

    // 联动五费专属光环。
    if (T.deer_bond >= 0) unit.shield += unit.maxHp * 0.12;
    if (T.sage_blessing >= 0) unit.shield += unit.maxHp * 0.06;
    if (T.shark_hunt >= 0) unit.damageAmp = (unit.damageAmp || 1) * 1.08;
    if (T.baron_wrath >= 0) {
      unit.armor += 15;
      unit.magicResist += 15;
    }
    if (T.wolf_pack >= 0) unit.as *= 1.12;
    if (T.nine_tails >= 0) unit.atkMul += 0.12;
    if (T.stage_light >= 0) unit.ap += 0.15;
    if (T.warehouse >= 0) {
      unit.abilityCritChance += 0.25;
      unit.abilityCritDamage += 0.35;
    }
    if (T.piltover >= 0 && (unit.unitId === 'jayce' || unit.unitId === 'vi')) {
      unit.atkMul += 0.15;
    }
    if (T.sisters >= 0 && (unit.unitId === 'vi' || unit.unitId === 'jinx')) {
      unit.sistersBond = true;
      unit.sisterBonusApplied = false;
    }
    if (T.hexbaron >= 0) {
      unit.armor += 10;
      unit.magicResist += 10;
      if (unit.unitId === 'hexbaron') unit.damageAmp = (unit.damageAmp || 1) * 1.12;
    }
  }

  // 全队生命回复。
  const regenPct =
    (T.support >= 0 ? 0.012 : 0) +
    (T.sunbloom >= 0 ? 0.012 : 0) +
    (T.band >= 1 ? 0.01 : 0) +
    (T.world_star >= 0 ? 0.012 : 0) +
    (T.nine_tails >= 0 ? 0.01 : 0);
  // 射手/术师/斗士等生命与攻击倍率最后结算。
  for (const unit of teamUnits) {
    unit.maxHp = Math.round(unit.maxHp * (unit.hpMul || 1));
    unit.hp = unit.maxHp;
    unit.atk = Math.round(unit.atk * (unit.atkMul || 1));
    unit.shield = Math.round(unit.shield);
    unit.shieldMax = unit.shield;
  }

  // 把初始护盾记录为开局护盾，供 UI 显示。
  return { counts, tiers: T, regenPct };
}

function statusBits(unit, atTime) {
  let bits = unit.alive ? 1 : 0;
  if (unit.slowUntil > atTime) bits |= 2;
  if (unit.freezeUntil > atTime) bits |= 4;
  if (unit.stunUntil > atTime) bits |= 8;
  if (unit.asBuffUntil > atTime || (unit.atkBuffCharges > 0 && unit.atkBuffUntil > atTime)) bits |= 16;
  if (unit.poisonUntil > atTime) bits |= 32;
  return bits;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function abilityValues(unit) {
  return unit.ability.values || [];
}

function applyMagicReduction(amount, target) {
  return amount * (100 / (100 + target.magicResist));
}

export function simulateBattle(options) {
  const {
    teamA = [],
    teamB = [],
    seed = 1,
    statModA = 1,
    statModB = 1,
    labelA = '你',
    labelB = '对手',
  } = options;
  const rng = createRng(seed);
  const unitATemplates = [...teamA].sort((a, b) => a.cell - b.cell || a.uid.localeCompare(b.uid));
  const unitBTemplates = [...teamB].sort((a, b) => a.cell - b.cell || a.uid.localeCompare(b.uid));
  const units = [
    ...unitATemplates.map((u, i) => createCombatUnit({ ...u, uid: `a${i}_${u.uid}` }, 'a', statModA)),
    ...unitBTemplates.map((u, i) => createCombatUnit({ ...u, uid: `b${i}_${u.uid}` }, 'b', statModB)),
  ];
  const unitsByUid = new Map(units.map((u) => [u.uid, u]));
  for (const unit of units) unit.attackTimer = 0.15 + rng() * 0.15;

  const traitsA = applyTeamTraits(units.filter((u) => u.team === 'a'), statModA);
  const traitsB = applyTeamTraits(units.filter((u) => u.team === 'b'), statModB);

  // 装备光环：磁力火花削弱敌方魔抗，暮光荷叶让附近敌人更脆弱。
  for (const side of ['a', 'b']) {
    const enemies = units.filter((u) => u.team !== side);
    const holders = units.filter((u) => u.team === side && u.itemPassives?.has('mrShred'));
    if (holders.length) {
      for (const enemy of enemies) enemy.magicResist *= 0.75;
    }
  }
  for (const holder of units.filter((u) => u.itemPassives?.has('evenshroud'))) {
    for (const enemy of units) {
      if (enemy.team === holder.team) continue;
      if (dist(holder, enemy) <= 2) enemy.vulnerable = Math.max(enemy.vulnerable, 0.1);
    }
  }

  // 给技能冷却加入随机但可复现的错峰。
  for (const unit of units) {
    const casterTier = unit.team === 'a' ? traitsA.tiers.caster : traitsB.tiers.caster;
    const reduction = casterTier >= 1 && ALL_UNIT_BY_ID[unit.unitId].traits.includes('caster') ? 0.25 : 0;
    unit.abilityTimer = Math.max(
      0.5,
      unit.ability.initial * (1 - reduction) * (1 - unit.cooldownReduction) + rng() * 0.35,
    );
    unit.abilityReadyAt = unit.abilityTimer;
  }

  const frames = [];
  const events = [];
  let time = 0;
  let frameAt = 0;
  let nextEventId = 1;
  let ended = false;
  let winner = null;

  const emit = (type, payload) => {
    events.push({ id: nextEventId++, t: round2(time), type, ...payload });
  };

  const aliveEnemies = (team) => units.filter((u) => u.team !== team && u.alive);
  const aliveAllies = (team) => units.filter((u) => u.team === team && u.alive);

  const findNearest = (from, list) => {
    let best = null;
    let bestD = Infinity;
    for (const candidate of list) {
      if (!candidate.alive) continue;
      const d = dist(from, candidate);
      if (d < bestD) {
        bestD = d;
        best = candidate;
      }
    }
    return best;
  };

  const acquireTarget = (unit) => {
    if (unit.targetUid) {
      const current = unitsByUid.get(unit.targetUid);
      if (current?.alive && current.team !== unit.team) return current;
    }
    const enemies = aliveEnemies(unit.team);
    if (!enemies.length) return null;
    const taunters = enemies.filter(
      (e) => e.tauntRadius > 0 && dist(unit, e) <= e.tauntRadius,
    );
    const target = nearestTarget(unit, taunters.length ? taunters : enemies);
    unit.targetUid = target?.uid || null;
    return target;
  };

  function nearestTarget(from, list) {
    let best = null;
    let bestD = Infinity;
    for (const candidate of list) {
      if (!candidate.alive) continue;
      const d = dist(from, candidate);
      if (d < bestD) {
        bestD = d;
        best = candidate;
      }
    }
    return best;
  }

  const lowestHpAlly = (team, requireWounded = false) => {
    let best = null;
    let ratio = Infinity;
    for (const unit of units) {
      if (!unit.alive || unit.team !== team) continue;
      if (requireWounded && unit.hp >= unit.maxHp - 0.5) continue;
      const r = unit.hp / unit.maxHp;
      if (r < ratio) {
        ratio = r;
        best = unit;
      }
    }
    return best;
  };

  const lowestHpEnemy = (unit) => {
    const enemies = aliveEnemies(unit.team);
    if (!enemies.length) return null;
    let best = enemies[0];
    let bestRatio = best.hp / best.maxHp;
    for (const e of enemies.slice(1)) {
      const ratio = e.hp / e.maxHp;
      if (ratio < bestRatio) {
        best = e;
        bestRatio = ratio;
      }
    }
    return best;
  };

  const healUnit = (target, amount, source = null) => {
    if (!target?.alive) return 0;
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    const healed = target.hp - before;
    if (source) source.healingDone += healed;
    if (healed > 0.5) {
      emit('heal', {
        targetUid: target.uid,
        x: round2(target.x),
        y: round2(target.y),
        amount: Math.round(healed),
        sourceUid: source?.uid || null,
      });
    }
    return healed;
  };

  const grantShield = (target, amount, duration = 5) => {
    if (!target?.alive) return;
    target.shield += amount;
    target.shieldMax = Math.max(target.shieldMax, target.shield);
    emit('shield', {
      targetUid: target.uid,
      x: round2(target.x),
      y: round2(target.y),
      amount: Math.round(amount),
    });
  };

  const killUnit = (unit, source = null) => {
    if (!unit.alive) return;
    unit.alive = false;
    unit.hp = 0;
    unit.shield = 0;
    unit.targetUid = null;
    emit('death', {
      targetUid: unit.uid,
      x: round2(unit.x),
      y: round2(unit.y),
      team: unit.team,
      sourceUid: source?.uid || null,
    });
    // 墓地高羁绊的复活。
    if (unit.revivePct > 0 && !unit.reviveUsed) {
      unit.reviveUsed = true;
      unit.alive = true;
      unit.hp = Math.max(1, Math.round(unit.maxHp * unit.revivePct));
      unit.shield = 0;
      unit.stunUntil = 0;
      unit.freezeUntil = 0;
      unit.poisonUntil = 0;
      emit('revive', {
        targetUid: unit.uid,
        x: round2(unit.x),
        y: round2(unit.y),
        team: unit.team,
        hp: unit.hp,
      });
    }
    // 双城姐妹：蔚真正阵亡后，同队金克丝获得 30% 攻击速度（每名金克丝只触发一次）。
    if (!unit.alive && unit.sistersBond && unit.unitId === 'vi') {
      for (const ally of units) {
        if (!ally.alive || ally.team !== unit.team) continue;
        if (ally.unitId !== 'jinx' || !ally.sistersBond || ally.sisterBonusApplied) continue;
        ally.sisterBonusApplied = true;
        ally.as *= 1.3;
        if (ally.attackTimer > 0) ally.attackTimer /= 1.3;
        emit('buff', {
          kind: 'sisters',
          targetUid: ally.uid,
          name: '双城姐妹',
          text: '金克丝攻速 +30%',
          icon: 'spark',
          color: '#ff7aa8',
          x: round2(ally.x),
          y: round2(ally.y),
          radius: 0.6,
          team: ally.team,
          star: ally.star,
        });
      }
    }
  };

  const dealDamage = (source, target, rawAmount, options = {}) => {
    if (!target?.alive || rawAmount <= 0) return 0;
    // 捷风/闪现：闪避下一次受到的伤害（消耗一次标记）。
    if (target.dodgeNext) {
      target.dodgeNext = false;
      emit('dodge', { targetUid: target.uid, x: round2(target.x), y: round2(target.y), name: target.name });
      return 0;
    }
    const { type = 'physical', ability = false, canSplash = true, isPoison = false } = options;
    let amount = rawAmount * DAMAGE_SCALE * (source?.damageAmp || 1);
    if (target.vulnerable) amount *= 1 + target.vulnerable;
    if (type === 'physical') {
      amount *= 100 / (100 + Math.max(0, target.armor));
    } else {
      amount = applyMagicReduction(amount, target);
    }
    amount *= 1 - clamp(target.dr || 0, 0, 0.8);
    amount = Math.max(1, amount);
    let remaining = amount;
    let absorbed = 0;
    if (target.shield > 0) {
      absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
    }
    const hpDamage = Math.min(target.hp, remaining);
    target.hp = Math.max(0, target.hp - remaining);
    const effective = absorbed + hpDamage;
    target.damageTaken += effective;
    if (source) {
      source.damageDone += effective;
      if (source.lifesteal > 0 && effective > 0) {
        healUnit(source, effective * source.lifesteal, source);
      }
    }
    if (target.hp <= 0) killUnit(target, source);
    if (!isPoison) {
      emit('hit', {
        targetUid: target.uid,
        sourceUid: source?.uid || null,
        x: round2(target.x),
        y: round2(target.y),
        amount: Math.round(amount),
        damageType: type,
        ability,
      });
    }
    return effective;
  };

  const applyStatuses = (target, ability, star, options = {}) => {
    if (!target?.alive) return;
    if (Array.isArray(ability.freeze)) {
      const duration = starValue(ability.freeze, star);
      target.freezeUntil = Math.max(target.freezeUntil, time + duration);
      target.slowUntil = Math.max(target.slowUntil, time + duration);
      target.slowPct = Math.max(target.slowPct, 0.35);
    }
    if (Array.isArray(ability.stun)) {
      const duration = starValue(ability.stun, star);
      target.stunUntil = Math.max(target.stunUntil, time + duration);
    }
    if (Array.isArray(ability.slow)) {
      target.slowPct = Math.max(target.slowPct, starValue(ability.slow, star));
      target.slowUntil = Math.max(
        target.slowUntil,
        time + (Array.isArray(ability.slowDuration) ? starValue(ability.slowDuration, star) : ability.slowDuration || 2),
      );
    }
    if (ability.poison) {
      target.poisonDps = Math.max(target.poisonDps, ability.poison.dps);
      target.poisonUntil = Math.max(target.poisonUntil, time + ability.poison.duration);
    }
    if (options.disarmPct) {
      target.disarmPct = Math.max(target.disarmPct, options.disarmPct);
      target.disarmUntil = Math.max(target.disarmUntil, time + (options.disarmDuration || 3));
    }
  };

  const castAbility = (unit) => {
    const ability = unit.ability;
    if (ability.kind === 'passive') return false;
    const star = unit.star;
    const enemies = aliveEnemies(unit.team);
    if (!enemies.length) return false;
    const target = unit.targetUid ? unitsByUid.get(unit.targetUid) : acquireTarget(unit);
    const starIdx = clamp(star - 1, 0, 2);
    const baseValue = Array.isArray(ability.values) ? ability.values[starIdx] : ability.values;
    const center = target ? { x: target.x, y: target.y } : { x: unit.x, y: unit.y };
    const radius = (ability.radius || 1.5) * unit.radiusMul;

    const castEvent = (x, y, r = 0) => {
      emit('ability', {
        from: unit.uid,
        name: ability.name,
        kind: ability.kind,
        icon: ability.icon,
        color: ability.color,
        x: round2(x),
        y: round2(y),
        radius: round2(r),
        team: unit.team,
        star,
      });
    };

    const abilityDamage = (raw) => {
      let amount = raw * unit.ap * unit.abilityAmp * (unit.abilityStarMult || 1);
      const critChance =
        (unit.abilityCritChance || 0) +
        (unit.itemPassives?.has('abilityCrit') ? unit.critChance : 0);
      if (critChance > 0 && rng() < critChance) {
        amount *= 1.5 + unit.critDamage + (unit.abilityCritDamage || 0);
      }
      return amount;
    };

    switch (ability.kind) {
      case 'buff': {
        if (!enemies.length) return false;
        if (ability.stat === 'as') {
          unit.asBuffValue = Math.max(unit.asBuffValue, baseValue);
          unit.asBuffUntil = Math.max(unit.asBuffUntil, time + (ability.duration || 4));
          if (ability.extraTargets) {
            unit.extraTargets = ability.extraTargets;
            unit.extraDamagePct = ability.extraDamagePct || 0.5;
            unit.extraTargetsUntil = Math.max(unit.extraTargetsUntil, time + (ability.duration || 4));
          }
        } else if (ability.stat === 'atk') {
          unit.atkBuffValue = Math.max(unit.atkBuffValue, baseValue);
          unit.atkBuffCharges = Math.max(unit.atkBuffCharges, ability.charges || 1);
          unit.atkBuffUntil = time + (ability.duration || 8);
        }
        castEvent(unit.x, unit.y, 0.65);
        emit('buff', { targetUid: unit.uid, x: round2(unit.x), y: round2(unit.y), name: ability.name });
        return true;
      }
      case 'heal': {
        const ally = lowestHpAlly(unit.team, true);
        if (!ally) return false;
        const amount = baseValue * (unit.supportPower || 1) * (unit.abilityStarMult || 1);
        castEvent(ally.x, ally.y, 0.7);
        healUnit(ally, amount, unit);
        return true;
      }
      case 'multiHeal': {
        const pctArr = Array.isArray(ability.pctOfMax) ? ability.pctOfMax : null;
        const targets = aliveAllies(unit.team)
          .slice()
          .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.uid.localeCompare(b.uid))
          .slice(0, ability.targets || 2);
        const damaged = targets.filter((ally) => ally.hp < ally.maxHp - 1);
        if (!damaged.length) return false;
        castEvent(damaged[0].x, damaged[0].y, 1.0);
        for (const ally of damaged) {
          const amount = pctArr
            ? (ally.maxHp * starValue(pctArr, star)) / 100
            : baseValue * (unit.supportPower || 1) * (unit.abilityStarMult || 1);
          healUnit(ally, amount, unit);
        }
        return true;
      }
      case 'shield': {
        const pctOfMax = Array.isArray(ability.pctOfMax)
          ? starValue(ability.pctOfMax, star)
          : typeof ability.pctOfMax === 'number'
            ? ability.pctOfMax
            : null;
        const amount = pctOfMax != null
          ? unit.maxHp * pctOfMax / 100
          : baseValue * (unit.supportPower || 1) * (unit.abilityStarMult || 1);
        castEvent(unit.x, unit.y, 0.8);
        grantShield(unit, amount, ability.duration || 5);
        if (ability.damageReduction) {
          const dr = starValue(ability.damageReduction, star);
          unit.dr = Math.max(unit.dr || 0, dr);
        }
        if (ability.taunt) {
          unit.tauntRadius = Math.max(unit.tauntRadius || 0, unit.tauntRadius + 0.2);
          unit.tauntUntil = time + ability.taunt;
          // 嘲讽期间让敌人重新索敌即可。
        }
        return true;
      }
      case 'fireZone': {
        if (!target) return false;
        const cx = target.x;
        const cy = target.y;
        const radius = ability.radius || 1.5;
        castEvent(cx, cy, radius);
        for (const enemy of enemies) {
          if (Math.hypot(enemy.x - cx, enemy.y - cy) <= radius) {
            dealDamage(unit, enemy, abilityDamage(baseValue * 0.6), { type: 'magic', ability: true });
          }
        }
        unit.fireZones = unit.fireZones || [];
        unit.fireZones.push({
          x: round2(cx),
          y: round2(cy),
          radius,
          dmg: abilityDamage(baseValue),
          until: time + (ability.duration || 3.2),
          nextTick: time + (ability.tickEvery || 0.5),
        });
        return true;
      }
      case 'blink': {
        castEvent(unit.x, unit.y, 0.5);
        const away = unit.team === 'a' ? 1 : -1;
        const spots = [];
        for (let attempt = 0; attempt < 10 && spots.length < 2; attempt += 1) {
          const ang = (Math.PI / 5) * attempt - Math.PI / 2 + (unit.team === 'b' ? Math.PI : 0);
          const nx = clamp(unit.x + Math.cos(ang) * 1.6, 0.4, 6.6);
          const ny = clamp(unit.y + Math.sin(ang) * 1.6 * away + away * 0.6, 0.4, 7.6);
          let blocked = false;
          for (const other of units) {
            if (!other.alive || other === unit) continue;
            if (Math.hypot(other.x - nx, other.y - ny) < 0.85) { blocked = true; break; }
          }
          if (!blocked) spots.push({ x: round2(nx), y: round2(ny) });
        }
        const spot = spots[0] || { x: round2(unit.x), y: round2(clamp(unit.y + away * 1.6, 0.4, 7.6)) };
        const oldX = unit.x;
        const oldY = unit.y;
        unit.x = spot.x;
        unit.y = spot.y;
        unit.dodgeNext = true;
        emit('dash', { from: unit.uid, x: round2(oldX), y: round2(oldY), kind: 'blink' });
        return true;
      }
      case 'nuke': {
        if (!target) return false;
        let cx = target.x;
        let cy = target.y;
        if (ability.targetMode === 'densest') {
          let bestCount = -1;
          for (const e of enemies) {
            let count = 0;
            for (const other of enemies) if (dist(e, other) <= radius) count += 1;
            if (count > bestCount) {
              bestCount = count;
              cx = e.x;
              cy = e.y;
            }
          }
        }
        castEvent(cx, cy, radius);
        for (const enemy of enemies.slice()) {
          if (!enemy.alive) continue;
          if (Math.hypot(enemy.x - cx, enemy.y - cy) <= radius + 0.15) {
            const amount = abilityDamage(starValue(ability.values, star));
            dealDamage(unit, enemy, amount, { type: ability.damageType || 'magic', ability: true });
            if (enemy.alive) applyStatuses(enemy, ability, star);
          }
        }
        if (ability.shieldSelf) {
          grantShield(unit, starValue(ability.shieldSelf, star) * (unit.supportPower || 1), 6);
        }
        return true;
      }
      case 'selfNuke': {
        const nearby = enemies.filter((e) => dist(e, unit) <= radius + 0.2);
        if (!nearby.length) return false;
        castEvent(unit.x, unit.y, radius);
        for (const enemy of nearby.slice()) {
          if (!enemy.alive) continue;
          const amount = abilityDamage(starValue(ability.values, star));
          dealDamage(unit, enemy, amount, { type: 'magic', ability: true });
          if (enemy.alive) applyStatuses(enemy, ability, star);
        }
        if (ability.shieldSelf) grantShield(unit, starValue(ability.shieldSelf, star), 5);
        return true;
      }
      case 'barrage': {
        if (!target) return false;
        const targets = enemies
          .slice()
          .sort((a, b) => dist(unit, a) - dist(unit, b) || a.uid.localeCompare(b.uid))
          .slice(0, ability.targets || 3);
        castEvent(target.x, target.y, 1.0);
        for (const enemy of targets) {
          if (!enemy.alive) continue;
          const amount = abilityDamage(starValue(ability.values, star));
          dealDamage(unit, enemy, amount, { type: 'magic', ability: true });
          if (ability.splashRadius) {
            for (const other of enemies) {
              if (other.uid === enemy.uid || !other.alive) continue;
              if (dist(other, enemy) <= ability.splashRadius) {
                dealDamage(unit, other, abilityDamage(starValue(ability.values, star)) * 0.45, {
                  type: 'magic',
                  ability: true,
                });
              }
            }
          }
        }
        return true;
      }
      case 'dash': {
        const victim = lowestHpEnemy(unit);
        if (!victim) return false;
        const oldX = unit.x;
        const oldY = unit.y;
        const angle = Math.atan2(unit.y - victim.y, unit.x - victim.x);
        unit.x = clamp(victim.x + Math.cos(angle) * 0.82, 0.25, BOARD_COLS - 0.25);
        unit.y = clamp(victim.y + Math.sin(angle) * 0.82, 0.25, 7.75);
        unit.targetUid = victim.uid;
        emit('dash', {
          from: unit.uid,
          fromX: round2(oldX),
          fromY: round2(oldY),
          x: round2(unit.x),
          y: round2(unit.y),
        });
        castEvent(victim.x, victim.y, 0.9);
        const amount = abilityDamage(starValue(ability.values, star));
        dealDamage(unit, victim, amount, { type: 'magic', ability: true });
        if (victim.alive) {
          victim.stunUntil = Math.max(victim.stunUntil, time + starValue(ability.stun, star));
        }
        if (ability.selfBuff?.stat === 'as') {
          unit.asBuffValue = Math.max(unit.asBuffValue, starValue(ability.selfBuff.value, star));
          unit.asBuffUntil = Math.max(unit.asBuffUntil, time + (ability.selfBuff.duration || 4));
        }
        return true;
      }
      case 'execute': {
        if (!target) return false;
        castEvent(target.x, target.y, 0.9);
        const amount = abilityDamage(starValue(ability.values, star));
        const killed = dealDamage(unit, target, amount, { type: 'magic', ability: true });
        if (target.alive && target.hp / target.maxHp <= starValue(ability.threshold, star)) {
          dealDamage(unit, target, target.hp + target.maxHp * 0.1, { type: 'magic', ability: true });
        }
        if (!target.alive && ability.healOnKillPct) {
          healUnit(unit, unit.maxHp * ability.healOnKillPct, unit);
        }
        return true;
      }
      case 'freezeAll': {
        castEvent(3.5, 4, 5.2);
        for (const enemy of enemies.slice()) {
          if (!enemy.alive) continue;
          dealDamage(unit, enemy, abilityDamage(starValue(ability.values, star)), {
            type: 'magic',
            ability: true,
          });
          if (enemy.alive) {
            enemy.freezeUntil = Math.max(enemy.freezeUntil, time + starValue(ability.freeze, star));
            enemy.slowUntil = Math.max(enemy.slowUntil, time + starValue(ability.freeze, star));
            enemy.slowPct = Math.max(enemy.slowPct, 0.3);
          }
        }
        return true;
      }
      case 'disarm': {
        const targets = enemies
          .slice()
          .sort((a, b) => dist(unit, a) - dist(unit, b))
          .slice(0, ability.targets || 2);
        if (!targets.length) return false;
        castEvent(unit.x, unit.y, 2.6);
        const percent = starValue(ability.values, star);
        for (const enemy of targets) {
          applyStatuses(enemy, ability, star, {
            disarmPct: percent,
            disarmDuration: ability.duration || 3,
          });
          emit('disarm', {
            targetUid: enemy.uid,
            x: round2(enemy.x),
            y: round2(enemy.y),
            amount: percent,
          });
        }
        const shieldAmount = starValue(ability.allyShield, star);
        for (const ally of aliveAllies(unit.team)) {
          grantShield(ally, shieldAmount);
        }
        return true;
      }
      case 'strike': {
        if (!target) return false;
        castEvent(target.x, target.y, 0.7);
        dealDamage(unit, target, abilityDamage(starValue(ability.values, star)), {
          type: 'magic',
          ability: true,
        });
        if (ability.healPct) {
          healUnit(unit, unit.atk * ability.healPct * 2.2, unit);
        }
        return true;
      }
      default:
        return false;
    }
  };

  const attackStyle = (unit) => {
    const id = unit.unitId;
    if (id === 'snowpea') return 'ice';
    if (id === 'cactus') return 'spike';
    if (id === 'melonpult') return 'melon';
    if (id === 'cobcannon') return 'corn';
    if (id === 'jinx') return 'rocket';
    if (id === 'peashooter' || id === 'repeater' || id === 'threepeater' || id === 'gatlingpea') return 'pea';
    if (id === 'sunflower') return 'sun';
    if (['puffshroom', 'fumeshroom', 'doomshroom', 'iceshroom', 'magnetshroom'].includes(id)) return 'spore';
    if (id === 'zomboss') return 'laser';
    if (id === 'potatomine' || id === 'cherrybomb' || id === 'jalapeno') return 'toss';
    if (unit.range > 1.8) return 'magic';
    if (id === 'chomper') return 'bite';
    return 'claw';
  };

  const performAttack = (unit, target) => {
    if (!target?.alive) return;
    const attackMult = unit.atkBuffCharges > 0 && time <= unit.atkBuffUntil ? unit.atkBuffValue : 1;
    if (unit.unitId === 'jinx' && unit.jinxFishbones) {
      const enemies = aliveEnemies(unit.team);
      if (!enemies.length) return;
      const pct = [0.54, 0.82, 1.5][Math.min(2, unit.star - 1)] || 0.54;
      const apPct = [0.04, 0.06, 0.09][Math.min(2, unit.star - 1)] || 0.04;
      for (let i = 0; i < 3; i += 1) {
        const living = aliveEnemies(unit.team);
        if (!living.length) break;
        const rocketTarget = living[Math.floor(rng() * living.length)] || living[0];
        const crit = unit.critChance > 0 && rng() < unit.critChance;
        const rocketDamage = (unit.atk * pct + unit.ap * apPct * 100) * attackMult * (crit ? 1.5 + unit.critDamage : 1);
        emit('attack', {
          from: unit.uid,
          targetUid: rocketTarget.uid,
          x: round2(unit.x),
          y: round2(unit.y),
          tx: round2(rocketTarget.x),
          ty: round2(rocketTarget.y),
          style: 'rocket',
          ranged: true,
          crit,
          amount: Math.round(rocketDamage),
        });
        dealDamage(unit, rocketTarget, rocketDamage, { type: 'physical' });
      }
      unit.attackCount = (unit.attackCount || 0) + 1;
      if (unit.itemPassives?.has('rage') && (unit.rageStacks || 0) < 8) {
        unit.rageStacks += 1;
        unit.as *= 1.05;
      }
      if (unit.itemPassives?.has('titan') && (unit.titanStacks || 0) < 25) {
        unit.titanStacks += 1;
        unit.atk += 2;
        unit.armor += 2;
      }
      if (unit.atkBuffCharges > 0) {
        unit.atkBuffCharges -= 1;
        if (unit.atkBuffCharges <= 0) unit.atkBuffValue = 1;
      }
      const volleyAs = 1 + (time <= unit.asBuffUntil ? unit.asBuffValue : 0);
      const volleyChill = time <= unit.slowUntil ? Math.max(0.3, 1 - unit.slowPct) : 1;
      unit.attackTimer = Math.max(0.16, 1 / (unit.as * volleyAs * volleyChill));
      return;
    }
    const crit = unit.critChance > 0 && rng() < unit.critChance;
    const damage = unit.atk * attackMult * (crit ? 1.5 + unit.critDamage : 1);
    const style = attackStyle(unit);
    const ranged = unit.range > 1.8;
    emit('attack', {
      from: unit.uid,
      targetUid: target.uid,
      x: round2(unit.x),
      y: round2(unit.y),
      tx: round2(target.x),
      ty: round2(target.y),
      style,
      ranged,
      crit,
      amount: Math.round(damage),
    });

    if (unit.poisonOnHit) {
      target.poisonDps = Math.max(target.poisonDps, unit.poisonOnHit);
      target.poisonUntil = Math.max(target.poisonUntil, time + (unit.poisonOnHitDuration || 3));
    }
    if (unit.slowPct > 0) {
      target.slowPct = Math.max(target.slowPct, unit.slowPct);
      target.slowUntil = Math.max(target.slowUntil, time + (unit.slowDuration || 2));
    }

    dealDamage(unit, target, damage, { type: 'physical' });

    // 投手溅射。
    if (unit.splash > 0 && target.alive) {
      for (const other of aliveEnemies(unit.team)) {
        if (other.uid === target.uid) continue;
        if (dist(other, target) <= 1.2) {
          dealDamage(unit, other, damage * unit.splash, { type: 'physical' });
        }
      }
    }

    // 加特林弹幕额外目标。
    if (unit.extraTargets > 0 && time <= unit.extraTargetsUntil) {
      const extras = aliveEnemies(unit.team)
        .filter((e) => e.uid !== target.uid)
        .sort((a, b) => dist(unit, a) - dist(unit, b))
        .slice(0, unit.extraTargets);
      for (const extra of extras) {
        emit('attack', {
          from: unit.uid,
          targetUid: extra.uid,
          x: round2(unit.x),
          y: round2(unit.y),
          tx: round2(extra.x),
          ty: round2(extra.y),
          style: 'pea',
          ranged: true,
          amount: Math.round(damage * unit.extraDamagePct),
        });
        dealDamage(unit, extra, damage * unit.extraDamagePct, { type: 'physical' });
      }
    }

    unit.attackCount = (unit.attackCount || 0) + 1;
    if (unit.unitId === 'jinx' && !unit.jinxFishbones) {
      unit.jinxHits = (unit.jinxHits || 0) + 1;
      const need = unit.star >= 3 ? 16 : 18;
      if (unit.jinxHits >= need) {
        unit.jinxFishbones = true;
        emit('buff', {
          kind: 'jinxForm',
          targetUid: unit.uid,
          name: '枪炮交响曲',
          text: '切换鱼骨头火箭炮',
          icon: 'missile',
          color: '#ff7ab8',
          x: round2(unit.x),
          y: round2(unit.y),
          radius: 0.7,
          team: unit.team,
          star: unit.star,
        });
      }
    }
    if (unit.itemPassives?.has('rage') && (unit.rageStacks || 0) < 8) {
      unit.rageStacks += 1;
      unit.as *= 1.05;
    }
    if (unit.itemPassives?.has('titan') && (unit.titanStacks || 0) < 25) {
      unit.titanStacks += 1;
      unit.atk += 2;
      unit.armor += 2;
    }
    if (unit.itemPassives?.has('statikk') && unit.attackCount % 3 === 0) {
      const victims = aliveEnemies(unit.team)
        .filter((enemy) => enemy.uid !== target.uid)
        .sort((a, b) => dist(unit, a) - dist(unit, b))
        .slice(0, 2);
      if (victims.length) {
        emit('ability', {
          from: unit.uid,
          name: '闪电芦苇',
          kind: 'chain',
          icon: 'spike',
          color: '#d9ff72',
          x: round2(victims[0].x),
          y: round2(victims[0].y),
          radius: 0.7,
          team: unit.team,
          star: unit.star,
        });
        for (const enemy of victims) {
          dealDamage(unit, enemy, 70, { type: 'magic', ability: true });
        }
      }
    }

    if (unit.atkBuffCharges > 0) {
      unit.atkBuffCharges -= 1;
      if (unit.atkBuffCharges <= 0) unit.atkBuffValue = 1;
    }
    const asMult = 1 + (time <= unit.asBuffUntil ? unit.asBuffValue : 0);
    const chill = time <= unit.slowUntil ? Math.max(0.3, 1 - unit.slowPct) : 1;
    unit.attackTimer = Math.max(0.16, 1 / (unit.as * asMult * chill));
  };

  const moveUnitToward = (unit, target, dt) => {
    if (!target) return;
    const dx = target.x - unit.x;
    const dy = target.y - unit.y;
    const d = Math.hypot(dx, dy) || 0.001;
    const slow = time < unit.slowUntil ? 1 - unit.slowPct : 1;
    const speed = unit.move * Math.max(0.18, slow) * dt;
    if (d > unit.range + 0.08) {
      unit.x = clamp(unit.x + (dx / d) * speed, 0.25, BOARD_COLS - 0.25);
      unit.y = clamp(unit.y + (dy / d) * speed, 0.25, 7.75);
    }
  };

  const snapshot = () => {
    frames.push({
      t: round2(time),
      u: units.map((u) => [
        u.uid,
        round2(u.x),
        round2(u.y),
        Math.max(0, Math.round(u.hp)),
        Math.round(u.shield),
        statusBits(u, time),
      ]),
    });
  };

  snapshot();
  frameAt = FRAME_INTERVAL;

  const checkEnd = () => {
    const aAlive = units.some((u) => u.team === 'a' && u.alive);
    const bAlive = units.some((u) => u.team === 'b' && u.alive);
    if (!aAlive || !bAlive) {
      ended = true;
      if (aAlive && !bAlive) winner = 'a';
      else if (bAlive && !aAlive) winner = 'b';
      else winner = 'draw';
      return true;
    }
    return false;
  };

  let skyBondDone = false;
  while (time < COMBAT_MAX_TIME && !ended) {
    time += COMBAT_DT;
    const step = time;

    // 状态与持续伤害 / 回复。
    for (const unit of units) {
      if (!unit.alive) continue;
      if (unit.freezeUntil > step) unit.freezeUntil = unit.freezeUntil;
      if (unit.slowUntil <= step) unit.slowPct *= 0.98;
      if (unit.disarmUntil <= step) unit.disarmPct = 0;
      if (unit.asBuffUntil <= step) unit.asBuffValue = 0;
      if (unit.extraTargetsUntil <= step) unit.extraTargets = 0;
      if (unit.poisonUntil > step) {
        const dmg = unit.poisonDps * COMBAT_DT;
        unit.hp -= dmg;
        if (unit.hp <= 0) killUnit(unit, null);
      }
      if (unit.fireZones?.length) {
        for (const zone of unit.fireZones) {
          if (zone.until <= step || step < zone.nextTick) continue;
          zone.nextTick = step + 0.5;
          for (const enemy of units) {
            if (!enemy.alive || enemy.team === unit.team) continue;
            if (Math.hypot(enemy.x - zone.x, enemy.y - zone.y) <= zone.radius) {
              dealDamage(unit, enemy, zone.dmg, { type: 'magic', ability: true });
            }
          }
        }
        unit.fireZones = unit.fireZones.filter((z) => z.until > step);
      }
      const teamInfo = unit.team === 'a' ? traitsA : traitsB;
      const totalRegen = (teamInfo.regenPct || 0) + (unit.regenPct || 0);
      if (totalRegen > 0 && unit.hp > 0 && unit.hp < unit.maxHp) {
        unit.hp = Math.min(unit.maxHp, unit.hp + unit.maxHp * totalRegen * COMBAT_DT);
      }
      if (unit.itemPassives?.has('sunfire')) {
        unit.itemBurnTimer = (unit.itemBurnTimer || 0) - COMBAT_DT;
        if (unit.itemBurnTimer <= 0) {
          unit.itemBurnTimer = 0.5;
          for (const enemy of units) {
            if (!enemy.alive || enemy.team === unit.team) continue;
            if (dist(unit, enemy) <= 1.5) {
              dealDamage(unit, enemy, enemy.maxHp * 0.015 * 0.5, {
                type: 'magic',
                ability: true,
                isPoison: true,
              });
            }
          }
        }
      }
      if (unit.itemPassives?.has('redemption')) {
        unit.redemptionTimer = (unit.redemptionTimer || 0) - COMBAT_DT;
        if (unit.redemptionTimer <= 0) {
          unit.redemptionTimer = 6;
          for (const ally of units) {
            if (ally.alive && ally.team === unit.team) {
              healUnit(ally, ally.maxHp * 0.06, unit);
            }
          }
        }
      }
      if (!unit.alive) continue;
      if (unit.abilityTimer > 0) unit.abilityTimer -= COMBAT_DT;
      if (unit.attackTimer > 0) unit.attackTimer -= COMBAT_DT;
    }

    // 穹尽悠扬：战斗第 14 秒且穹/悠都存活时，两人全属性 +150%。
    if (!skyBondDone && time >= 14) {
      const sora = units.find((u) => u.alive && u.unitId === 'sora');
      const yoru = units.find((u) => u.alive && u.unitId === 'yoru');
      if (sora && yoru && sora.team === yoru.team) {
        skyBondDone = true;
        for (const twin of [sora, yoru]) {
          twin.maxHp *= 2.5;
          twin.hp *= 2.5;
          twin.atk *= 2.5;
          twin.ap *= 2.5;
          twin.armor *= 2.5;
          twin.magicResist *= 2.5;
          twin.as *= 2.5;
          emit('buff', {
            kind: 'skyBond',
            targetUid: twin.uid,
            name: '穹尽悠扬',
            text: '穹尽悠扬 · 全属性 +150%',
            icon: 'moon',
            color: '#8fc8e8',
            x: round2(twin.x),
            y: round2(twin.y),
            radius: 0.8,
            team: twin.team,
            star: twin.star,
          });
        }
      }
    }

    if (checkEnd()) break;

    for (const unit of units) {
      if (!unit.alive) continue;
      const frozen = unit.freezeUntil > step;
      const stunned = unit.stunUntil > step;
      if (frozen || stunned) continue;
      const target = acquireTarget(unit);
      if (!target) continue;

      const d = dist(unit, target);
      if (d <= unit.range + 0.3) {
        if (unit.ability.kind !== 'passive' && unit.abilityTimer <= 0) {
          const cast = castAbility(unit);
          if (cast) {
            unit.abilityTimer = unit.abilityCooldown || unit.ability.cooldown;
            continue;
          }
        }
        if (unit.attackTimer <= 0) {
          performAttack(unit, target);
        }
      } else {
        if (unit.ability.kind !== 'passive' && unit.abilityTimer <= 0) {
          // 某些技能可以在接近过程中释放；不满足条件时保留冷却。
          const cast = castAbility(unit);
          if (cast) {
            unit.abilityTimer = unit.abilityCooldown || unit.ability.cooldown;
            continue;
          }
        }
        moveUnitToward(unit, target, COMBAT_DT);
      }
    }

    // 轻微的同阵营分离，避免所有棋子叠在同一个像素上。
    for (let i = 0; i < units.length; i += 1) {
      const a = units[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < units.length; j += 1) {
        const b = units[j];
        if (!b.alive || a.team !== b.team) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= 0.52 || d < 0.001) continue;
        const push = (0.52 - d) * 0.018;
        const nx = dx / d;
        const ny = dy / d;
        a.x = clamp(a.x - nx * push, 0.25, BOARD_COLS - 0.25);
        a.y = clamp(a.y - ny * push, 0.25, 7.75);
        b.x = clamp(b.x + nx * push, 0.25, BOARD_COLS - 0.25);
        b.y = clamp(b.y + ny * push, 0.25, 7.75);
      }
    }

    if (checkEnd()) break;

    if (time >= frameAt) {
      snapshot();
      frameAt += FRAME_INTERVAL;
    }
  }

  // 结束帧。
  if (!frames.length || frames[frames.length - 1].t < round2(time)) snapshot();
  if (winner === null) {
    const aAlive = units.some((u) => u.team === 'a' && u.alive);
    const bAlive = units.some((u) => u.team === 'b' && u.alive);
    const aHp = units.filter((u) => u.team === 'a' && u.alive).reduce((s, u) => s + u.hp, 0);
    const bHp = units.filter((u) => u.team === 'b' && u.alive).reduce((s, u) => s + u.hp, 0);
    if (aHp > bHp + 0.01) winner = 'a';
    else if (bHp > aHp + 0.01) winner = 'b';
    else if (aAlive && !bAlive) winner = 'a';
    else if (bAlive && !aAlive) winner = 'b';
    else winner = 'draw';
  }

  const timedOut = !ended;
  const survivorsA = units.filter((u) => u.team === 'a' && u.alive);
  const survivorsB = units.filter((u) => u.team === 'b' && u.alive);
  emit('end', { winner, timedOut });

  const metaUnits = units.map((u) => ({
    uid: u.uid,
    team: u.team,
    unitId: u.unitId,
    name: u.name,
    star: u.star,
    cell: u.cell,
    cost: u.cost,
    maxHp: u.maxHp,
    atk: u.atk,
    armor: u.armor,
    magicResist: u.magicResist,
    range: u.range,
    items: u.itemIds || [],
    abilityName: u.ability.name,
    abilityIcon: u.ability.icon,
    abilityDesc: u.ability.desc,
    damageDone: Math.round(u.damageDone || 0),
    damageTaken: Math.round(u.damageTaken || 0),
    healingDone: Math.round(u.healingDone || 0),
  }));

  const result = {
    winner,
    duration: round2(time),
    survivorsA: survivorsA.map((u) => ({
      uid: u.uid,
      unitId: u.unitId,
      name: u.name,
      star: u.star,
      cost: u.cost,
    })),
    survivorsB: survivorsB.map((u) => ({
      uid: u.uid,
      unitId: u.unitId,
      name: u.name,
      star: u.star,
      cost: u.cost,
    })),
    totalHpA: Math.round(survivorsA.reduce((s, u) => s + u.hp, 0)),
    totalHpB: Math.round(survivorsB.reduce((s, u) => s + u.hp, 0)),
    teamStatModA: statModA,
    teamStatModB: statModB,
    reason: timedOut ? (winner === 'draw' ? 'even' : 'timeout') : winner === 'draw' ? 'even' : 'wipe',
    timedOut,
  };

  return {
    seed,
    labelA,
    labelB,
    duration: round2(time),
    units: metaUnits,
    frames,
    events,
    result,
    traitsA: {
      counts: traitsA.counts,
      tiers: traitsA.tiers,
    },
    traitsB: {
      counts: traitsB.counts,
      tiers: traitsB.tiers,
    },
  };
}

export function perspectiveReplay(replay, viewerTeam = 'a') {
  if (viewerTeam === 'a') {
    return { ...replay, viewerTeam: 'a', opponentTeam: 'b' };
  }
  const flipTeam = (team) => (team === 'a' ? 'b' : 'a');
  const flipY = (y) => (typeof y === 'number' ? round2(8 - y) : y);
  const mappedUnits = replay.units.map((u) => ({ ...u, team: flipTeam(u.team) }));
  const mappedFrames = replay.frames.map((frame) => ({
    t: frame.t,
    u: frame.u.map((row) => {
      const copy = row.slice();
      copy[2] = flipY(copy[2]);
      return copy;
    }),
  }));
  const mappedEvents = replay.events.map((event) => {
    const mapped = { ...event };
    if (mapped.team) mapped.team = flipTeam(mapped.team);
    for (const key of ['x', 'y', 'tx', 'ty']) {
      if (typeof mapped[key] === 'number') {
        if (key === 'y' || key === 'ty') mapped[key] = flipY(mapped[key]);
      }
    }
    return mapped;
  });
  const result = {
    ...replay.result,
    winner: replay.result.winner === 'draw' ? 'draw' : flipTeam(replay.result.winner),
    survivorsA: replay.result.survivorsB,
    survivorsB: replay.result.survivorsA,
    totalHpA: replay.result.totalHpB,
    totalHpB: replay.result.totalHpA,
    teamStatModA: replay.result.teamStatModB,
    teamStatModB: replay.result.teamStatModA,
  };
  return {
    ...replay,
    units: mappedUnits,
    frames: mappedFrames,
    events: mappedEvents,
    result,
    traitsA: replay.traitsB,
    traitsB: replay.traitsA,
    viewerTeam: 'b',
    opponentTeam: 'a',
  };
}

export function battleDamageForLoser(result, losingSide, round) {
  const winners = losingSide === 'a' ? result.survivorsB : result.survivorsA;
  const base = STAGE_BASE_DAMAGE[stageOfRound(round)] || 12;
  let bonus = 0;
  for (const unit of winners) {
    bonus += 1 + (unit.star - 1) + Math.floor((unit.cost || 1) / 3);
  }
  return {
    damage: Math.min(28, base + bonus),
    base,
    bonus,
    survivors: winners.length,
  };
}

// ———————————————————————— 机器人阵容 ————————————————————————

const BOT_PROFILE_ORDER = BOT_PROFILES.map((p) => p.id);

export function botProfileForIndex(index) {
  return BOT_PROFILES[index % BOT_PROFILES.length];
}

export function botCompForProfile(profile) {
  const compKey =
    profile.comp ||
    Object.keys(BOT_COMPS)[
      BOT_PROFILE_ORDER.indexOf(profile.id) % Object.keys(BOT_COMPS).length
    ];
  return BOT_COMPS[compKey] || BOT_COMPS.pea;
}

function botStarCounts(round, difficulty, count) {
  let twoStars = 0;
  let threeStars = 0;
  if (round >= 3) twoStars = Math.min(count, 1 + Math.floor((round - 3) / 1.5));
  if (round >= 7) threeStars = Math.min(2, Math.floor((round - 7) / 2.5) + 1);
  if (difficulty === 'sprout') {
    twoStars = Math.max(0, twoStars - 1);
    threeStars = Math.max(0, threeStars - 1);
  }
  if (difficulty === 'legend') {
    twoStars += 1;
    if (round >= 9) threeStars += 1;
  }
  // 三星也算一个已经升级的单位，避免超出阵容总人数。
  twoStars = Math.min(count, twoStars + threeStars);
  return { twoStars, threeStars };
}

function botLevelForRound(round, difficulty) {
  let level = Math.min(MAX_LEVEL, START_LEVEL + Math.floor((Math.max(1, round) - 1) / 2));
  if (difficulty === 'sprout') level = Math.max(4, level - 1);
  if (difficulty === 'legend') level = Math.min(MAX_LEVEL, level + 1);
  return level;
}

function allowedMaxCost(round) {
  if (round <= 1) return 2;
  if (round <= 3) return 3;
  if (round <= 5) return 4;
  return 5;
}

function placeBotUnits(selected) {
  const centerCols = [3, 2, 4, 1, 5, 0, 6];
  const rowsForRange = (range) => (range <= 1.8 ? [0, 1] : [3, 2]);
  const used = new Set();
  const board = {};
  const sorted = selected.slice().sort((a, b) => {
    const ra = UNIT_BY_ID[a.unitId].range <= 1.8 ? 0 : 1;
    const rb = UNIT_BY_ID[b.unitId].range <= 1.8 ? 0 : 1;
    if (ra !== rb) return ra - rb;
    return UNIT_BY_ID[b.unitId].cost - UNIT_BY_ID[a.unitId].cost;
  });
  for (const entry of sorted) {
    const def = UNIT_BY_ID[entry.unitId];
    const rows = rowsForRange(def.range);
    let placed = false;
    for (const row of rows) {
      for (const col of centerCols) {
        const idx = cellIndex(row, col);
        if (used.has(idx)) continue;
        board[idx] = {
          uid: makeUid('bot'),
          unitId: entry.unitId,
          star: entry.star,
        };
        used.add(idx);
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
  return board;
}

export function generateBotBoard(round, difficulty = 'normal', profile = null, rng = createRng(round)) {
  const chosenProfile = profile || pick(BOT_PROFILES, rng);
  const comp = botCompForProfile(chosenProfile);
  const level = botLevelForRound(round, difficulty);
  const maxCost = allowedMaxCost(round);
  const available = comp.order
    .map((id) => UNIT_BY_ID[id])
    .filter((def) => def && def.cost <= maxCost);
  // 优先按成长顺序，再用阵容核心补足。
  const extras = comp.core
    .map((id) => UNIT_BY_ID[id])
    .filter((def) => def && def.cost <= maxCost && !available.some((u) => u.id === def.id));
  const candidates = [...available, ...extras];
  const count = Math.min(level, candidates.length);
  const selected = [];
  for (let i = 0; i < count; i += 1) {
    const def = candidates[i % candidates.length];
    selected.push({ unitId: def.id, star: 1 });
  }
  // 星级按棋子费用从高到低分配，让核心更容易升星。
  const { twoStars, threeStars } = botStarCounts(round, difficulty, selected.length);
  const upgradeOrder = selected
    .map((entry, index) => ({ ...entry, index, cost: UNIT_BY_ID[entry.unitId].cost }))
    .sort((a, b) => b.cost - a.cost || a.index - b.index);
  upgradeOrder.slice(0, threeStars).forEach((entry) => {
    selected[entry.index].star = 3;
  });
  upgradeOrder.slice(threeStars, threeStars + twoStars).forEach((entry) => {
    selected[entry.index].star = 2;
  });

  const board = placeBotUnits(selected);
  return {
    level,
    board,
    profile: chosenProfile,
    comp,
  };
}

export function makeBot(index, difficulty = 'normal', round = 1, seed = 1) {
  const profile = botProfileForIndex(index);
  const rng = createRng(seed + index * 7919);
  const generated = generateBotBoard(round, difficulty, profile, rng);
  return {
    id: `bot_${profile.id}_${index}`,
    name: profile.name,
    avatar: profile.avatar,
    isBot: true,
    difficulty,
    profile,
    comp: generated.comp,
    level: generated.level,
    hp: 100,
    board: generated.board,
    botIndex: index,
  };
}

export function refreshBotForRound(bot, round, difficulty = 'normal', seed = 1) {
  const rng = createRng(seed + round * 104729 + bot.botIndex * 7919);
  const generated = generateBotBoard(round, difficulty, bot.profile, rng);
  bot.level = generated.level;
  bot.board = generated.board;
  return bot;
}

// 简单的阵容强度评分，供服务端 UI 与调试使用。
export function boardStrength(board) {
  let total = 0;
  for (const unit of Object.values(board || {})) {
    if (!unit) continue;
    const def = UNIT_BY_ID[unit.unitId];
    if (!def) continue;
    total += def.cost * unit.star * unit.star;
  }
  return total;
}

export {
  UNITS,
  UNIT_BY_ID,
  TRAITS,
  ORIGIN_TRAITS,
  CLASS_TRAITS,
  BOARD_COLS,
  BOARD_ROWS,
  BENCH_SIZE,
  SHOP_SIZE,
  POOL_COPIES,
  BOT_COMPS,
  BOT_PROFILES,
  randNumber,
};

function randNumber(rng, min, max) {
  return min + rng() * (max - min);
}
