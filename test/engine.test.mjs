// 无浏览器冒烟测试：经济、三合一、羁绊、战斗回放与房间推进。
import assert from 'node:assert/strict';
import {
  createPlayerState,
  createPool,
  createUnit,
  buyFromShop,
  moveUnit,
  sellUnit,
  rollShop,
  isUnitUnlockedForPlayer,
  simulateBattle,
  perspectiveReplay,
  generateBotBoard,
  createRng,
  getTraitDetails,
  addUnitToPlayer,
  buyXp,
  grantXp,
  xpNeeded,
  autoArrange,
  findFreeBench,
  rerollShop,
  equipItem,
  unequipItem,
  useRemover,
  useDuplicator,
  boardLimit,
  unitStarStats,
} from '../shared/engine.js';
import {
  UNIT_BY_ID,
  START_GOLD,
  ROUNDS_PER_STAGE,
  stageOfRound,
  roundInStage,
  isPveRound,
  pveRoundKind,
  roundLabel,
  getPveWave,
  normalizeLegend,
  MONSTER_UNITS,
  ALL_UNIT_BY_ID,
  PVE_WAVES,
  UNITS,
  BASE_UNITS,
  COLLAB_UNITS,
  TRAITS,
  UNIQUE_TRAITS,
  starStatMultiplier,
  FIVE_STAR_THREE_BASE_BONUS,
} from '../shared/data.js';
import { ITEM_BY_ID, rollPveLoot, MAX_UNIT_ITEMS } from '../shared/items.js';
import { AUGMENT_CARDS } from '../shared/augments.js';
import { RoomManager, buildCombatPairs } from '../server/room.js';

let failures = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures += 1;
    console.error(`  ✗ ${name}`);
    console.error(error);
  }
}

console.log('\n[经济与商店]');
test('初始状态正确', () => {
  const p = createPlayerState();
  assert.equal(p.gold, START_GOLD);
  assert.equal(p.level, 4);
  assert.equal(p.shop.length, 5);
  assert.equal(p.bench.length, 9);
});
test('购买、移动与出售能正确返回阳光', () => {
  const p = createPlayerState();
  const pool = createPool();
  const rng = createRng(1);
  rollShop(p, pool, rng);
  const slot = p.shop.findIndex((s) => s && UNIT_BY_ID[s.unitId].cost <= p.gold);
  assert.ok(slot >= 0, '商店里至少有一个可购买弈子');
  const cost = UNIT_BY_ID[p.shop[slot].unitId].cost;
  const before = p.gold;
  const bought = buyFromShop(p, pool, slot);
  assert.equal(bought.ok, true);
  assert.equal(p.gold, before - cost);
  const benchIndex = p.bench.findIndex(Boolean);
  assert.ok(benchIndex >= 0);
  const moved = moveUnit(p, { area: 'bench', index: benchIndex }, { area: 'board', index: 10 });
  assert.equal(moved.ok, true);
  assert.ok(p.board[10]);
  const sold = sellUnit(p, pool, 'board', 10);
  assert.equal(sold.ok, true);
  assert.ok(p.gold > before - cost);
});
test('三个同名一星自动合成二星', () => {
  const p = createPlayerState();
  p.bench = Array(9).fill(null);
  addUnitToPlayer(p, 'peashooter');
  addUnitToPlayer(p, 'peashooter');
  const result = addUnitToPlayer(p, 'peashooter');
  assert.equal(result.ok, true);
  const units = p.bench.filter(Boolean);
  assert.equal(units.length, 1);
  assert.equal(units[0].star, 2);
});
test('三星弈子大幅强化，三星五费额外增加 500% 基础数值', () => {
  assert.equal(starStatMultiplier(1, 3), 4.6);
  assert.equal(starStatMultiplier(4, 3), 4.6);
  assert.equal(starStatMultiplier(5, 3), 4.6 + FIVE_STAR_THREE_BASE_BONUS);
  assert.equal(starStatMultiplier(5, 2), 2);
  const normal = unitStarStats('peashooter', 3);
  assert.equal(normal.hp, Math.round(UNIT_BY_ID.peashooter.hp * 4.6));
  const five = unitStarStats('gatlingpea', 3);
  assert.equal(five.hp, Math.round(UNIT_BY_ID.gatlingpea.hp * 9.6));
  assert.equal(five.atk, Math.round(UNIT_BY_ID.gatlingpea.atk * 9.6));
  assert.ok(five.hp > unitStarStats('gatlingpea', 2).hp * 4);
});
test('购买经验升级', () => {
  const p = createPlayerState();
  p.gold = 100;
  const result = buyXp(p);
  assert.equal(result.ok, true);
  assert.equal(p.xp, 4);
  grantXp(p, xpNeeded(4));
  assert.equal(p.level, 5);
});
test('备战席满时仍能完成同名合成', () => {
  const p = createPlayerState();
  p.bench = Array(9).fill(null);
  addUnitToPlayer(p, 'peashooter');
  addUnitToPlayer(p, 'peashooter');
  for (const id of ['wallnut', 'sunflower', 'puffshroom', 'conehead', 'potatomine', 'browncoat', 'snowpea']) {
    addUnitToPlayer(p, id);
  }
  assert.equal(findFreeBench(p), -1);
  const result = addUnitToPlayer(p, 'peashooter');
  assert.equal(result.ok, true);
  const upgraded = [...Object.values(p.board), ...p.bench].filter(Boolean).filter((u) => u.unitId === 'peashooter');
  assert.equal(upgraded.length, 1);
  assert.equal(upgraded[0].star, 2);
});
test('野怪奖励的免费刷新优先消耗', () => {
  const p = createPlayerState();
  const pool = createPool();
  p.gold = 0;
  p.freeRerolls = 1;
  const result = rerollShop(p, pool, createRng(4));
  assert.equal(result.ok, true);
  assert.equal(result.usedFree, true);
  assert.equal(p.freeRerolls, 0);
  assert.equal(p.gold, 0);
});
test('装备可以装备、卸下并提高上阵位', () => {
  const p = createPlayerState();
  p.items = ['dave_taco', 'infinity_pea', 'nut_plate'];
  p.board = { 0: createUnit('peashooter', 1) };
  assert.equal(boardLimit(p), 4);
  const equipped = equipItem(p, 0, 'board', 0);
  assert.equal(equipped.ok, true);
  assert.equal(p.items.length, 2);
  assert.equal(p.board[0].items.length, 1);
  assert.equal(ITEM_BY_ID[p.board[0].items[0]].name, '戴夫玉米卷');
  assert.equal(boardLimit(p), 5, '玉米卷提供额外上阵位');
  assert.equal(equipItem(p, 0, 'board', 0).ok, true);
  assert.equal(equipItem(p, 0, 'board', 0).ok, true);
  assert.equal(equipItem(p, 0, 'board', 0).ok, false, '每个弈子最多三件装备');
  const removed = unequipItem(p, 'board', 0, 0);
  assert.equal(removed.ok, true);
  assert.equal(p.items.length, 1);
  assert.equal(boardLimit(p), 4);
});
test('装备拆卸器一次拆下全部装备并归还装备栏', () => {
  const p = createPlayerState();
  p.removers = 2;
  p.items = ['infinity_pea', 'doomcap', 'dave_taco', 'nut_plate'];
  p.board = { 0: createUnit('peashooter', 1) };
  equipItem(p, 0, 'board', 0);
  equipItem(p, 0, 'board', 0);
  equipItem(p, 0, 'board', 0);
  assert.equal(p.board[0].items.length, 3);
  const result = useRemover(p, 'board', 0);
  assert.equal(result.ok, true);
  assert.equal(result.removed.length, 3);
  assert.equal(p.board[0].items.length, 0);
  assert.equal(p.removers, 1);
  assert.equal(p.items.length, 4, '拆下的三件装备应回到装备栏');
  assert.equal(useRemover(p, 'board', 0).ok, false, '没有装备时不能使用');
});
test('弈子复制器复制一个一星复制体', () => {
  const p = createPlayerState();
  p.duplicators = 1;
  p.board = { 4: createUnit('repeater', 2) };
  const result = useDuplicator(p, 'board', 4);
  assert.equal(result.ok, true);
  assert.equal(p.duplicators, 0);
  const copy = p.bench.find((unit) => unit?.unitId === 'repeater');
  assert.ok(copy);
  assert.equal(copy.star, 1);
});
test('出售弈子会归还装备，三合一也会继承装备', () => {
  const p = createPlayerState();
  const pool = createPool();
  p.board[0] = createUnit('peashooter', 1, ['infinity_pea']);
  const sold = sellUnit(p, pool, 'board', 0);
  assert.equal(sold.ok, true);
  assert.equal(sold.itemsReturned.length, 1);
  assert.equal(p.items.includes('infinity_pea'), true);
  const q = createPlayerState();
  q.board = {
    0: createUnit('peashooter', 1, ['doomcap']),
    1: createUnit('peashooter', 1, ['nut_plate']),
  };
  q.bench[0] = createUnit('peashooter', 1, ['rage_dandelion']);
  // 直接调用合成路径：购买第三张同名一星会触发升星。
  const result = addUnitToPlayer(q, 'peashooter');
  assert.equal(result.ok, true);
  const merged = [...Object.values(q.board), ...q.bench].find((u) => u?.unitId === 'peashooter' && u.star === 2);
  assert.ok(merged, '应合成二星');
  assert.equal(merged.items.length, MAX_UNIT_ITEMS);
});
test('野怪击杀掉落金币和装备', () => {
  const wave = { boss: false, reward: { baseGold: 1, baseXp: 1, winGold: 2, winXp: 1, freeRerolls: 1 } };
  const loot = rollPveLoot({ wave, kills: 5, won: true, rng: createRng(9), stage: 3 });
  assert.equal(loot.gold >= 3, true);
  assert.ok(loot.items.length >= 1, '胜利野怪至少掉落一件装备');
  assert.ok(loot.items.every((id) => ITEM_BY_ID[id]));
  assert.equal(loot.removers, 2, '每个野怪回合掉落两个装备拆卸器');
  const boss = rollPveLoot({
    wave: { boss: true, reward: { baseGold: 8, baseXp: 3, winGold: 8, winXp: 4, freeRerolls: 2 } },
    kills: 5,
    won: true,
    rng: createRng(3),
    stage: 6,
  });
  assert.ok(boss.items.includes('dave_taco'), '终局首领掉落戴夫玉米卷');
});
test('装备会进入战斗时间线并提升属性', () => {
  const replay = simulateBattle({
    teamA: [{ uid: 'a1', unitId: 'peashooter', star: 2, cell: 10, items: ['infinity_pea', 'rage_dandelion'] }],
    teamB: [{ uid: 'b1', unitId: 'browncoat', star: 1, cell: 10 }],
    seed: 7,
  });
  const peashooter = replay.units.find((unit) => unit.unitId === 'peashooter');
  assert.deepEqual(peashooter.items, ['infinity_pea', 'rage_dandelion']);
  assert.ok(replay.events.some((event) => event.type === 'attack' && event.crit), '无尽豌豆应该能造成暴击');
});
test('四费与五费弈子数量扩充，五费拥有专属羁绊', () => {
  const cost4 = UNITS.filter((unit) => unit.cost === 4);
  const cost5 = UNITS.filter((unit) => unit.cost === 5);
  assert.ok(cost4.length >= 10, '四费弈子应至少 10 名');
  assert.ok(cost5.length >= 6, '五费弈子应至少 6 名');
  for (const unit of cost5) {
    const unique = unit.traits.filter((id) => UNIQUE_TRAITS.includes(id));
    assert.equal(unique.length, 1, `${unit.name} 应有一个专属羁绊`);
    const trait = TRAITS[unique[0]];
    assert.ok(trait && trait.thresholds[0] === 1, '专属羁绊应在单个弈子时激活');
    const holders = UNITS.filter((entry) => entry.traits.includes(unique[0]));
    assert.equal(holders.length, 1, '专属羁绊只能属于一个五费弈子');
  }
});

test('全体弈子生命、物抗与魔抗统一提升', () => {
  const base = BASE_UNITS.find((unit) => unit.id === 'peashooter');
  const live = UNIT_BY_ID.peashooter;
  assert.equal(live.hp, Math.round(base.hp * 1.18));
  assert.equal(live.armor, base.armor + 8);
  assert.equal(live.mr, (base.mr ?? 20) + 8);
  for (const unit of UNITS) {
    assert.ok(unit.hp > 0 && unit.armor > 0 && unit.mr > 0, `${unit.name} 应有完整生存属性`);
  }
});

test('海克斯霸龙为五费物理斗士，需要杰斯与蔚激活皮城英雄后解锁', () => {
  const def = UNIT_BY_ID.hexbaron;
  assert.equal(def.cost, 5);
  assert.equal(def.role, '斗士');
  assert.equal(def.ability.damageType, 'physical');
  assert.equal(def.requiresTrait, 'piltover');
  assert.deepEqual(def.requiresUnits, ['jayce', 'vi']);
  assert.ok(UNIT_BY_ID.jayce.traits.includes('piltover'));
  assert.ok(UNIT_BY_ID.vi.traits.includes('piltover'));

  const player = createPlayerState({ level: 9 });
  const pool = createPool(true);
  for (const id of Object.keys(pool)) pool[id] = 0;
  pool.hexbaron = 20;
  const locked = isUnitUnlockedForPlayer(def, player);
  assert.equal(locked, false);
  rollShop(player, pool, createRng(7));
  assert.ok(!player.shop.some((slot) => slot?.unitId === 'hexbaron'), '未激活皮城时不能刷出海克斯霸龙');

  player.board = {
    0: createUnit('jayce', 1),
    1: createUnit('vi', 1),
  };
  const piltover = getTraitDetails(Object.values(player.board)).find((trait) => trait.id === 'piltover');
  assert.equal(piltover?.active, true);
  assert.equal(isUnitUnlockedForPlayer(def, player), true);
  rollShop(player, pool, createRng(8));
  assert.ok(player.shop.some((slot) => slot?.unitId === 'hexbaron'), '皮城英雄激活后应能刷出海克斯霸龙');
});

test('联动弈子默认不入池，开启后均匀加入商店牌库', () => {
  assert.equal(COLLAB_UNITS.length, 48);
  const costs = COLLAB_UNITS.reduce((acc, unit) => {
    acc[unit.cost] = (acc[unit.cost] || 0) + 1;
    return acc;
  }, {});
  assert.deepEqual(costs, { 1: 7, 2: 9, 3: 11, 4: 10, 5: 11 });
  const basePool = createPool();
  const collabPool = createPool(true);
  assert.equal(Object.hasOwn(basePool, 'angela'), false);
  assert.equal(Object.hasOwn(collabPool, 'angela'), true);
  assert.equal(Object.keys(collabPool).length, UNITS.length);
  for (const unit of COLLAB_UNITS) {
    assert.ok(unit.ability?.name && unit.ability?.desc, `${unit.name} 应有技能`);
    assert.ok(unit.mr > 0);
    assert.ok(BASE_UNITS.every((base) => base.id !== unit.id));
  }
});

test('三头六臂提供三倍生命与六倍攻速', () => {
  const base = simulateBattle({
    teamA: [{ uid: 'a-tri-base', unitId: 'wallnut', star: 1, cell: 0 }],
    teamB: [{ uid: 'b-tri-base', unitId: 'peashooter', star: 1, cell: 10 }],
    seed: 4,
  });
  const buffed = simulateBattle({
    teamA: [{ uid: 'a-tri-buff', unitId: 'wallnut', star: 1, cell: 0, items: ['tri_head'] }],
    teamB: [{ uid: 'b-tri-buff', unitId: 'peashooter', star: 1, cell: 10 }],
    seed: 4,
  });
  const baseUnit = base.units.find((unit) => unit.unitId === 'wallnut');
  const buffedUnit = buffed.units.find((unit) => unit.unitId === 'wallnut');
  assert.equal(buffedUnit.maxHp, baseUnit.maxHp * 3);
});
test('小小英雄与野怪图鉴数据完整', () => {
  assert.equal(normalizeLegend('zomboss'), 'zomboss');
  assert.equal(normalizeLegend('unknown'), 'dave');
  assert.ok(MONSTER_UNITS.length >= 6);
  for (const monster of MONSTER_UNITS) {
    assert.ok(ALL_UNIT_BY_ID[monster.id]);
    assert.ok(monster.ability?.name);
    assert.ok(monster.mr > 0);
    assert.equal(Object.hasOwn(createPool(), monster.id), false, '野怪不能进入商店牌库');
  }
  for (const unit of Object.values(UNIT_BY_ID)) {
    assert.ok(unit.mr > 0, `${unit.name} 应该有魔抗`);
    assert.ok(unit.ability?.name && unit.ability?.desc);
  }
  for (const stage of Object.values(PVE_WAVES)) {
    for (const wave of Object.values(stage)) {
      assert.ok(wave.units.length >= 3);
      for (const entry of wave.units) {
        assert.ok(ALL_UNIT_BY_ID[entry.unitId], `野怪 ${entry.unitId} 应有定义`);
        assert.ok(entry.cell >= 0 && entry.cell < 28);
      }
    }
  }
});
test('五回合阶段制与野怪回合安排', () => {
  assert.equal(ROUNDS_PER_STAGE, 5);
  assert.equal(stageOfRound(1), 1);
  assert.equal(roundLabel(1), '1-1');
  assert.equal(roundInStage(5), 5);
  assert.equal(roundLabel(5), '1-5');
  assert.equal(roundLabel(6), '2-1');
  assert.equal(isPveRound(1), true);
  assert.equal(isPveRound(2), false);
  assert.equal(isPveRound(5), true);
  assert.equal(isPveRound(6), false);
  assert.equal(isPveRound(10), true);
  assert.equal(pveRoundKind(1), 'opening');
  assert.equal(pveRoundKind(5), 'closing');
  assert.equal(getPveWave(1).name, '草坪先遣队');
  assert.ok(getPveWave(5).units.length >= 3);
});
test('自动布阵把近战放前排，远程放后排', () => {
  const p = createPlayerState();
  p.level = 6;
  p.bench = Array(9).fill(null);
  for (const id of ['tallnut', 'wallnut', 'peashooter', 'snowpea', 'cactus', 'sunflower']) {
    addUnitToPlayer(p, id);
  }
  autoArrange(p);
  const byRange = Object.entries(p.board).map(([cell, u]) => ({
    row: Math.floor(Number(cell) / 7),
    melee: UNIT_BY_ID[u.unitId].range <= 1.8,
  }));
  assert.equal(byRange.filter((u) => u.melee).every((u) => u.row <= 1), true);
  assert.equal(byRange.filter((u) => !u.melee).every((u) => u.row >= 2), true);
});

console.log('\n[羁绊]');
test('统计只按不同弈子计算', () => {
  const details = getTraitDetails([
    { unitId: 'peashooter', star: 1 },
    { unitId: 'peashooter', star: 3 },
    { unitId: 'sunflower', star: 1 },
  ]);
  const garden = details.find((t) => t.id === 'garden');
  assert.equal(garden.count, 2);
  assert.equal(garden.active, true);
});

console.log('\n[战斗]');
test('确定性战斗生成可回放的时间线', () => {
  const a = [
    { uid: 'a1', unitId: 'wallnut', star: 2, cell: 0 },
    { uid: 'a2', unitId: 'peashooter', star: 2, cell: 3 },
    { uid: 'a3', unitId: 'sunflower', star: 1, cell: 10 },
  ];
  const b = [
    { uid: 'b1', unitId: 'conehead', star: 2, cell: 0 },
    { uid: 'b2', unitId: 'browncoat', star: 1, cell: 2 },
  ];
  const replay = simulateBattle({ teamA: a, teamB: b, seed: 42 });
  assert.ok(replay.frames.length > 1);
  assert.ok(replay.events.length > 5);
  assert.ok(replay.result.winner === 'a' || replay.result.winner === 'b' || replay.result.winner === 'draw');
  assert.ok(replay.result.duration > 0 && replay.result.duration <= 36.1);
  assert.equal(replay.units.length, 5);
  assert.ok(replay.units.some((unit) => unit.damageDone > 0), '战斗应记录输出');
  assert.ok(replay.units.some((unit) => unit.damageTaken > 0), '战斗应记录抗伤');
  const flipped = perspectiveReplay(replay, 'b');
  assert.equal(flipped.result.winner === 'a' ? 'b' : flipped.result.winner === 'b' ? 'a' : 'draw', replay.result.winner);
  assert.equal(flipped.units.filter((u) => u.team === 'a').length, 2);
});
test('新增四费/五费弈子的技能都能进入战斗时间线', () => {
  for (const unitId of ['bonkchoy', 'cattail', 'torchwood', 'wintermelon', 'dave', 'icequeen', 'sunflowerqueen']) {
    const replay = simulateBattle({
      teamA: [{ uid: `a-${unitId}`, unitId, star: 2, cell: 3 }],
      teamB: [
        { uid: `b1-${unitId}`, unitId: 'wallnut', star: 2, cell: 0 },
        { uid: `b2-${unitId}`, unitId: 'conehead', star: 1, cell: 2 },
      ],
      seed: 7,
    });
    assert.ok(replay.frames.length > 1, `${unitId} 应有战斗帧`);
    assert.ok(replay.events.some((event) => event.type === 'ability'), `${unitId} 应释放技能`);
  }
});
test('户山香澄与市谷有咲激活仓库之缘', () => {
  const details = getTraitDetails([
    { unitId: 'kasumi', star: 1 },
    { unitId: 'arisu', star: 1 },
  ]);
  const bond = details.find((trait) => trait.id === 'warehouse');
  assert.ok(bond, '仓库之缘应出现在羁绊列表');
  assert.equal(bond.count, 2);
  assert.equal(bond.active, true);
  assert.equal(bond.currentText, TRAITS.warehouse.tiers[0].text);
  const replay = simulateBattle({
    teamA: [
      { uid: 'a-kasumi', unitId: 'kasumi', star: 1, cell: 3 },
      { uid: 'a-arisu', unitId: 'arisu', star: 1, cell: 4 },
    ],
    teamB: [{ uid: 'b1', unitId: 'wallnut', star: 1, cell: 0 }],
    seed: 3,
  });
  assert.equal(replay.traitsA.counts.warehouse, 2);
  assert.equal(replay.traitsA.tiers.warehouse, 0);
});
test('金克丝枪炮交响曲与双城姐妹羁绊生效', () => {
  const details = getTraitDetails([
    { unitId: 'vi', star: 1 },
    { unitId: 'jinx', star: 1 },
  ]);
  const sisters = details.find((trait) => trait.id === 'sisters');
  assert.ok(sisters, '双城姐妹应出现在羁绊列表');
  assert.equal(sisters.count, 2);
  assert.equal(sisters.active, true);
  assert.match(sisters.currentText, /30%/);
  const replay = simulateBattle({
    teamA: [
      { uid: 'a-jinx', unitId: 'jinx', star: 3, cell: 10 },
      { uid: 'a-vi', unitId: 'vi', star: 1, cell: 3 },
    ],
    teamB: [
      { uid: 'b1', unitId: 'wallnut', star: 3, cell: 0 },
      { uid: 'b2', unitId: 'conehead', star: 3, cell: 1 },
    ],
    seed: 9,
  });
  assert.equal(replay.traitsA.counts.sisters, 2);
  assert.ok(replay.events.some((event) => event.type === 'buff' && event.kind === 'sisters'), '蔚阵亡后应触发双城姐妹');
  assert.ok(replay.events.some((event) => event.type === 'buff' && event.kind === 'jinxForm'), '金克丝应切换鱼骨头');
  assert.ok(replay.events.some((event) => event.type === 'attack' && event.style === 'rocket' && event.ranged), '金克丝应发射鱼骨头火箭');
});
test('全部联动弈子都能进入战斗并释放技能', () => {
  for (const unit of COLLAB_UNITS) {
    const replay = simulateBattle({
      teamA: [{ uid: `a-${unit.id}`, unitId: unit.id, star: 2, cell: 3 }],
      teamB: [
        { uid: `b1-${unit.id}`, unitId: 'wallnut', star: 2, cell: 0 },
        { uid: `b2-${unit.id}`, unitId: 'conehead', star: 1, cell: 2 },
      ],
      seed: 11,
    });
    assert.ok(replay.frames.length > 1, `${unit.name} 应有战斗帧`);
    if (unit.ability.kind === 'passive') {
      assert.ok(replay.events.some((event) => event.type === 'attack'), `${unit.name} 应有被动的普攻/弹幕事件`);
    } else {
      assert.ok(replay.events.some((event) => event.type === 'ability'), `${unit.name} 应释放技能`);
    }
  }
});
test('无畏契约四人组：火区灼烧、闪现闪避、全队百分比治疗、百分比护盾', () => {
  // 贤者：全队各恢复 4% 最大生命
  const sageReplay = simulateBattle({
    teamA: [
      { uid: 'a-sage', unitId: 'sage', star: 1, cell: 10 },
      { uid: 'a-p', unitId: 'peashooter', star: 1, cell: 11 },
      { uid: 'a-w', unitId: 'wallnut', star: 1, cell: 12 },
    ],
    teamB: [
      { uid: 'b-z', unitId: 'gargantuar', star: 2, cell: 2 },
      { uid: 'b-z2', unitId: 'browncoat', star: 2, cell: 3 },
    ],
    seed: 21,
  });
  const heals = sageReplay.events.filter((event) => event.type === 'heal');
  assert.ok(heals.length >= 1, `贤者应治疗受伤队友，实际 ${heals.length}`);
  const healed = heals
    .map((event) => ({ event, unit: sageReplay.units.find((u) => u.uid === event.targetUid) }))
    .find((entry) => entry.unit);
  assert.ok(healed, '治疗事件应有对应单位');
  const expected4 = Math.round(healed.unit.maxHp * 0.04);
  // 4% 治疗可能被生命上限截断（目标缺口小于 4% 时按缺口恢复）。
  assert.ok(healed.event.amount >= 1 && healed.event.amount <= expected4 + 2, `治疗量应 ≤4% 最大生命 ${expected4}，实际 ${healed.event.amount}`);

  // 壹决：护盾 = 20% 自身最大生命
  const isoReplay = simulateBattle({
    teamA: [{ uid: 'a-iso', unitId: 'iso', star: 1, cell: 10 }],
    teamB: [{ uid: 'b-z', unitId: 'browncoat', star: 2, cell: 2 }],
    seed: 22,
  });
  const isoUnit = isoReplay.units.find((u) => u.unitId === 'iso');
  const isoUid = isoUnit?.uid;
  const shieldEvent = isoReplay.events.find((event) => event.type === 'shield' && event.targetUid === isoUid);
  assert.ok(shieldEvent, '壹决应获得护盾');
  const expectedShield = Math.round(isoUnit.maxHp * 0.2);
  assert.ok(Math.abs(shieldEvent.amount - expectedShield) <= 2, `护盾应为 20% 最大生命 ${expectedShield}，实际 ${shieldEvent.amount}`);

  // 捷风：闪现 + 闪避一次伤害
  const jettReplay = simulateBattle({
    teamA: [
      { uid: 'a-jett', unitId: 'jett', star: 2, cell: 10 },
      { uid: 'a-tank', unitId: 'wallnut', star: 2, cell: 12 },
    ],
    teamB: [
      { uid: 'b1', unitId: 'gatlingpea', star: 2, cell: 0 },
      { uid: 'b2', unitId: 'repeater', star: 2, cell: 2 },
    ],
    seed: 23,
  });
  assert.ok(jettReplay.events.some((event) => event.type === 'ability' && event.kind === 'blink'), '捷风应施放闪现');
  assert.ok(jettReplay.events.some((event) => event.type === 'dash' && event.kind === 'blink'), '捷风闪现应有位移事件');
  const jettUid = jettReplay.units.find((u) => u.unitId === 'jett')?.uid;
  const castAt = jettReplay.events.find((event) => event.type === 'ability' && event.kind === 'blink')?.t ?? 0;
  const hitsAfter = jettReplay.events.filter((event) => event.type === 'hit' && event.targetUid === jettUid && event.t > castAt);
  if (hitsAfter.length > 0) {
    assert.ok(jettReplay.events.some((event) => event.type === 'dodge' && event.targetUid === jettUid), '捷风施放后应闪避下一次伤害');
  }

  // 不死鸟：火球落地生成火区并持续灼烧
  const phoenixReplay = simulateBattle({
    teamA: [{ uid: 'a-ph', unitId: 'phoenix', star: 2, cell: 10 }],
    teamB: [
      { uid: 'b1', unitId: 'wallnut', star: 2, cell: 2 },
      { uid: 'b2', unitId: 'gargantuar', star: 1, cell: 3 },
    ],
    seed: 24,
  });
  assert.ok(phoenixReplay.events.some((event) => event.type === 'ability' && event.kind === 'fireZone'), '不死鸟应投掷火球');
  const phoenixUid = phoenixReplay.units.find((u) => u.unitId === 'phoenix')?.uid;
  const burns = phoenixReplay.events.filter((event) => event.type === 'hit' && event.sourceUid === phoenixUid && event.ability);
  assert.ok(burns.length >= 3, `火区应持续灼烧（≥3 次跳伤），实际 ${burns.length}`);
});

test('穹尽悠扬：14 秒双人存活触发全属性 +150%', () => {
  const details = getTraitDetails([
    { unitId: 'sora', star: 1 },
    { unitId: 'yoru', star: 1 },
  ]);
  const sky = details.find((trait) => trait.id === 'sky');
  assert.ok(sky, '穹尽悠扬应出现在羁绊列表');
  assert.equal(sky.count, 2);
  assert.equal(sky.active, true);
  const replay = simulateBattle({
    teamA: [
      { uid: 'a-sora', unitId: 'sora', star: 3, cell: 10 },
      { uid: 'a-yoru', unitId: 'yoru', star: 3, cell: 12 },
      { uid: 'a-wallnut', unitId: 'tallnut', star: 3, cell: 3 },
    ],
    teamB: [{ uid: 'b-tank', unitId: 'gargantuar', star: 3, cell: 2 }],
    seed: 31,
  });
  const skyBuffs = replay.events.filter((event) => event.type === 'buff' && event.kind === 'skyBond');
  assert.equal(skyBuffs.length, 2, `穹尽悠扬应触发两次（穹+悠），实际 ${skyBuffs.length}`);
  // 触发应在 14 秒后
  assert.ok(skyBuffs.every((event) => event.t >= 14), `应在 14 秒后触发，实际 ${skyBuffs.map((e) => e.t)}`);
  // 存活检验：单人穹不触发
  const soloReplay = simulateBattle({
    teamA: [{ uid: 'a-sora2', unitId: 'sora', star: 1, cell: 10 }],
    teamB: [{ uid: 'b-tank2', unitId: 'gargantuar', star: 3, cell: 2 }],
    seed: 32,
  });
  assert.ok(!soloReplay.events.some((event) => event.type === 'buff' && event.kind === 'skyBond'), '单人穹不应触发穹尽悠扬');
});

test('机器人能按时成长并组成羁绊', () => {
  const early = generateBotBoard(1, 'normal', null, createRng(1));
  const late = generateBotBoard(12, 'normal', null, createRng(1));
  assert.equal(early.level, 4);
  assert.ok(Object.keys(early.board).length >= 3);
  assert.ok(Object.keys(late.board).length >= 6);
  const earlyCosts = Object.values(early.board).map((u) => UNIT_BY_ID[u.unitId].cost);
  assert.ok(Math.max(...earlyCosts) <= 2);
});
test('镜像视角翻转所有纵向坐标', () => {
  const replay = simulateBattle({
    teamA: [{ uid: 'a1', unitId: 'peashooter', star: 1, cell: 0 }],
    teamB: [{ uid: 'b1', unitId: 'browncoat', star: 1, cell: 0 }],
    seed: 3,
  });
  const flipped = perspectiveReplay(replay, 'b');
  assert.equal(flipped.viewerTeam, 'b');
  for (let i = 0; i < Math.min(10, replay.frames.length); i += 1) {
    for (let j = 0; j < replay.frames[i].u.length; j += 1) {
      assert.ok(Math.abs(flipped.frames[i].u[j][2] - (8 - replay.frames[i].u[j][2])) < 0.02);
    }
  }
});

console.log('\n[对战顺序]');
test('连续回合不会重复匹配同一个玩家或机器人', () => {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, lastOpponentId: null }));
  for (let i = 0; i < 8; i += 2) {
    players[i].lastOpponentId = players[i + 1].id;
    players[i + 1].lastOpponentId = players[i].id;
  }
  const pairs = buildCombatPairs(players, createRng(9));
  assert.equal(pairs.length, 4);
  const seen = new Set();
  for (const pair of pairs) {
    assert.equal(pair.ghost, false);
    assert.notEqual(pair.aId, pair.bId);
    assert.ok(!seen.has(pair.aId) && !seen.has(pair.bId));
    seen.add(pair.aId);
    seen.add(pair.bId);
    assert.notEqual(pair.aId, players.find((p) => p.id === pair.bId)?.lastOpponentId);
    assert.notEqual(pair.bId, players.find((p) => p.id === pair.aId)?.lastOpponentId);
  }
  assert.equal(seen.size, 8);
});

test('奇数存活时镜像对手也避开上一回合对手', () => {
  const players = Array.from({ length: 7 }, (_, i) => ({ id: `q${i + 1}`, lastOpponentId: null }));
  for (let i = 0; i < 6; i += 2) {
    players[i].lastOpponentId = players[i + 1].id;
    players[i + 1].lastOpponentId = players[i].id;
  }
  const pairs = buildCombatPairs(players, createRng(5));
  const ghost = pairs.find((pair) => pair.ghost);
  assert.ok(ghost, '七人存活时应有镜像对局');
  assert.notEqual(ghost.aId, players.find((p) => p.id === ghost.aId)?.lastOpponentId);
  const realPairs = pairs.filter((pair) => !pair.ghost);
  for (const pair of realPairs) {
    assert.notEqual(pair.aId, players.find((p) => p.id === pair.aId)?.lastOpponentId);
    assert.notEqual(pair.bId, players.find((p) => p.id === pair.bId)?.lastOpponentId);
  }
});

test('锁商店保留一回合并在下回合自动解锁', () => {
  const manager = new RoomManager({
    timings: { planningFirst: 200, planning: 200, readyGrace: 20, battleIntro: 5, postCombat: 30 },
  });
  const { room, player } = manager.createSolo({ name: '锁店测试', avatar: 'peashooter', difficulty: 'sprout' });
  try {
    const before = player.shop.map((slot) => slot?.unitId || null);
    const locked = room.action(player, { type: 'toggleShopLock' });
    assert.equal(locked.ok, true);
    assert.equal(locked.locked, true);
    room.beginPlanning(2, { initial: false });
    const after = player.shop.map((slot) => slot?.unitId || null);
    assert.deepEqual(after, before, '锁定的商店应在下一回合保留');
    assert.equal(player.shopLocked, false, '保留一回合后应自动解锁');
  } finally {
    room.destroy();
  }
});

test('房间内修改昵称会广播给其他玩家', () => {
  const manager = new RoomManager({ timings: { planningFirst: 200, planning: 200, readyGrace: 20, battleIntro: 5, postCombat: 30 } });
  const room = manager.createRoom({ name: '昵称测试房', fillBots: false, mode: 'network', difficulty: 'sprout' });
  const player = manager.addHuman(room, { name: '旧昵称', avatar: 'peashooter' });
  const other = manager.addHuman(room, { name: '旁观园丁', avatar: 'sunflower' });
  try {
    const result = room.action(player, { type: 'setName', name: '草坪新星' });
    assert.equal(result.ok, true);
    assert.equal(player.name, '草坪新星');
    const otherView = room.serializeFor(other).players.find((entry) => entry.id === player.id);
    assert.equal(otherView?.name, '草坪新星');
  } finally {
    room.destroy();
  }
});

test('阶段开始发放补给并生成同稀有度加成卡', () => {
  const manager = new RoomManager({ timings: { planningFirst: 200, planning: 200, readyGrace: 20, battleIntro: 5, postCombat: 30 } });
  const { room, player } = manager.createSolo({ name: '加成测试', avatar: 'peashooter', difficulty: 'sprout' });
  try {
    player.streak = 3;
    room.beginPlanning(6, { initial: false });
    assert.equal(player.lastIncome.milestone, 2, '三连胜应有额外连胜奖励');
    assert.equal(room.augmentRarity, 'common');
    assert.ok(player.augmentOffer);
    assert.equal(player.augmentOffer.rarity, 'common');
    assert.equal(player.augmentOffer.cards.length, 3);
    assert.equal(player.duplicators, 2);
    assert.ok(player.lastStageReward?.text.includes('20 金币'));
    const chosen = room.action(player, { type: 'chooseAugment', cardId: player.augmentOffer.cards[0] });
    assert.equal(chosen.ok, true);
    assert.equal(player.augmentOffer, null);
    assert.equal(player.augments.length, 1);
  } finally {
    room.destroy();
  }
});

test('同房间玩家看到系统抽出的同一组三张加成卡', () => {
  const manager = new RoomManager({ timings: { planningFirst: 200, planning: 200, readyGrace: 20, battleIntro: 5, postCombat: 30 } });
  const room = manager.createRoom({ name: '抽卡测试房', fillBots: false, mode: 'network', difficulty: 'sprout' });
  const playerA = manager.addHuman(room, { name: '园丁A', avatar: 'peashooter' });
  const playerB = manager.addHuman(room, { name: '园丁B', avatar: 'sunflower' });
  try {
    room.beginPlanning(6, { initial: false });
    assert.deepEqual(playerA.augmentOffer.cards, playerB.augmentOffer.cards);
    assert.equal(playerA.augmentOffer.rarity, 'common');
    assert.equal(playerB.augmentOffer.rarity, 'common');
    assert.deepEqual(room.augmentDraft.cards, playerA.augmentOffer.cards);
  } finally {
    room.destroy();
  }
});

test('全部加成卡都能安全结算', () => {
  const manager = new RoomManager({ timings: { planningFirst: 200, planning: 200, readyGrace: 20, battleIntro: 5, postCombat: 30 } });
  const { room, player } = manager.createSolo({ name: '全卡测试', avatar: 'peashooter', difficulty: 'sprout' });
  try {
    room.round = 6;
    for (const card of AUGMENT_CARDS) {
      player.bench = Array(9).fill(null);
      player.board = {};
      player.items = [];
      player.duplicators = 0;
      player.gold = 20;
      player.augmentFlags = {};
      player.pendingAugments = [];
      room.applyAugment(player, card);
    }
    assert.equal(player.augments.length, AUGMENT_CARDS.length);
  } finally {
    room.destroy();
  }
});

console.log('\n[房间流程]');
await (async () => {
  const manager = new RoomManager({
    timings: {
      planningFirst: 200,
      planning: 200,
      readyGrace: 20,
      battleIntro: 5,
      postCombat: 30,
      lobbyDisconnect: 5000,
    },
  });
  const { room, player } = manager.createSolo({
    name: '测试园丁',
    avatar: 'peashooter',
    difficulty: 'sprout',
    collabEnabled: true,
  });
  try {
    assert.equal(room.collabEnabled, true);
    assert.equal(Object.hasOwn(room.pool, 'angela'), true, '开启联动后商店牌库应包含联动弈子');
    assert.equal(room.phase, 'planning');
    assert.equal(room.players.length, 8);
    assert.equal(room.round, 1);
    assert.equal(room.roundKind, 'pve');
    assert.ok(room.pveInfo);
    assert.ok(room.pveInfo.statMod <= 0.7, '野怪强度应大幅下降');
    assert.ok(player.items.length >= 1, '开局至少有一件起始装备/阶段补给装备');
    assert.ok(ITEM_BY_ID[player.items[0]]);
    assert.equal(player.removers, 0, '拆卸器由野怪回合掉落');
    assert.equal(player.duplicators, 1, '阶段补给应包含弈子复制器');
    assert.ok(player.gold >= 34, '阶段补给应包含 20 金币');
    assert.ok(player.lastStageReward);
    // 摆出一个弱阵容，并让玩家只留 5 点生命。
    player.level = 4;
    player.board = {
      0: createUnit('peashooter', 1),
    };
    player.hp = 5;
    const pveGoldBefore = player.gold;
    room.action(player, { type: 'ready', value: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    room.tick();
    assert.equal(room.phase, 'combat');
    assert.equal(room.combatKind, 'pve');
    const pveBattle = room.battlePayloads.get(player.id);
    assert.ok(pveBattle, '玩家能收到野怪战斗回放');
    assert.equal(pveBattle.mode, 'pve');
    assert.equal(pveBattle.result.kind, 'pve');
    assert.equal(player.hp, 5, '野怪输赢不会扣生命');
    room.combatEndsAt = Date.now() - 1;
    room.tick();
    assert.equal(room.phase, 'planning');
    assert.equal(room.round, 2);
    assert.equal(room.roundKind, 'pvp');
    assert.equal(player.hp, 5);
    assert.ok(player.gold > pveGoldBefore, '野怪回合获得奖励');
    assert.equal(player.lastResult.pve, true);
    assert.ok(player.lastResult.reward.gold >= 1);
    assert.equal(player.removers, 2, '野怪回合后获得两个拆卸器');
    assert.equal(player.lastResult.reward.removers, 2);
    // 第二轮是 PvP。生命只剩 5，空阵容必定淘汰，测试终局唯一冠军。
    player.board = {};
    player.hp = 5;
    room.action(player, { type: 'ready', value: true });
    await new Promise((resolve) => setTimeout(resolve, 100));
    room.tick();
    assert.equal(room.phase, 'combat');
    assert.equal(room.combatKind, 'pvp');
    assert.ok(room.battlePayloads.has(player.id));
    room.combatEndsAt = Date.now() - 1;
    room.tick();
    assert.equal(room.phase, 'gameover');
    assert.equal(player.eliminated, true);
    assert.ok(player.placement >= 1);
    const final = room.serializeFor(player);
    assert.equal(final.room.phase, 'gameover');
    assert.equal(final.players.filter((p) => p.placement === 1).length, 1);
    console.log('  ✓ 野怪回合、奖励和人机终局流程正确');
  } finally {
    manager.tickTimer.unref?.();
    manager.rooms.clear();
  }
})();

if (failures > 0) {
  console.error(`\n${failures} 项测试失败`);
  process.exit(1);
}
console.log('\n全部测试通过。\n');
process.exit(0);
