// 僵顶之战 · 装备数据
// 名称与用途大体参照云顶之弈，但全部换成了植物大战僵尸庭院里的东西。

export const MAX_UNIT_ITEMS = 3;
export const ITEM_INVENTORY_LIMIT = 12;

export const ITEMS = [
  {
    id: 'infinity_pea',
    name: '无尽豌豆',
    en: 'Infinity Pea',
    icon: 'infinity',
    tier: 1,
    color: '#ffd35c',
    desc: '一颗接一颗，直到防线消失。',
    effect: '攻击力 +25，暴击率 +25%，暴击伤害 +35%。',
    stats: { atk: 25, critChance: 0.25, critDamage: 0.35 },
  },
  {
    id: 'rage_dandelion',
    name: '狂暴蒲公英',
    en: 'Rageblade Dandelion',
    icon: 'rage',
    tier: 1,
    color: '#b4ec74',
    desc: '蒲公英的种子越飘越快。',
    effect: '攻速 +18%；每次普攻额外获得 5% 攻速，最多叠加 8 层。',
    stats: { asPct: 0.18 },
    passive: { kind: 'rage', perStack: 0.05, maxStacks: 8 },
  },
  {
    id: 'doomcap',
    name: '毁灭菇帽',
    en: 'Doomcap',
    icon: 'doomcap',
    tier: 1,
    color: '#c58cff',
    desc: '戴上它的人，脑子里只剩爆炸。',
    effect: '法术强度 +45%。',
    stats: { ap: 0.45 },
  },
  {
    id: 'blue_berry',
    name: '寒冰蓝莓',
    en: 'Blue Berry',
    icon: 'blueberry',
    tier: 1,
    color: '#7ee7ff',
    desc: '冻得牙疼，但技能转得飞快。',
    effect: '法术强度 +15%，技能冷却 -25%。',
    stats: { ap: 0.15, cooldownReduction: 0.25 },
  },
  {
    id: 'nut_plate',
    name: '坚果石板甲',
    en: 'Stoneplate Nut',
    icon: 'nutplate',
    tier: 1,
    color: '#d6b274',
    desc: '把坚果壳敲成板甲，还是坚果。',
    effect: '生命 +180，护甲 +35，魔抗 +35。',
    stats: { hp: 180, armor: 35, mr: 35 },
  },
  {
    id: 'fertilizer_armor',
    name: '化肥铠甲',
    en: 'Fertilizer Armor',
    icon: 'fertilizer',
    tier: 1,
    color: '#9ae05f',
    desc: '营养充足，血条也非常充足。',
    effect: '生命 +500；每秒回复 1.5% 最大生命。',
    stats: { hp: 500, regenPct: 0.015 },
  },
  {
    id: 'dave_glove',
    name: '戴夫的手套',
    en: "Dave's Glove",
    icon: 'glove',
    tier: 2,
    color: '#ffb05c',
    desc: '戴夫说这手套能修好一切，除了草坪。',
    effect: '攻击力 +18，法强 +18%，生命偷取 +15%，造成伤害 +8%。',
    stats: { atk: 18, ap: 0.18, lifesteal: 0.15, damageAmp: 0.08 },
  },
  {
    id: 'titan_nut',
    name: '泰坦坚果',
    en: "Titan's Nut",
    icon: 'titan',
    tier: 2,
    color: '#e1a965',
    desc: '每挨一下，壳就更硬一点。',
    effect: '攻击力 +12，护甲 +20；每次普攻获得 2 攻击力与 2 护甲，最多 25 层。',
    stats: { atk: 12, armor: 20 },
    passive: { kind: 'titan', maxStacks: 25 },
  },
  {
    id: 'sun_redemption',
    name: '阳光救赎',
    en: 'Solar Redemption',
    icon: 'redemption',
    tier: 2,
    color: '#ffe66d',
    desc: '阳光会迟到，但不会缺席。',
    effect: '生命 +250；每 6 秒治疗全体友军 6% 最大生命。',
    stats: { hp: 250 },
    passive: { kind: 'redemption', interval: 6, healPct: 0.06 },
  },
  {
    id: 'magnet_spark',
    name: '磁力火花',
    en: 'Magnetic Spark',
    icon: 'spark',
    tier: 2,
    color: '#78efff',
    desc: '铁制品和魔抗都会被吸走。',
    effect: '法强 +20%；战斗开始时使所有敌人魔抗 -25%。',
    stats: { ap: 0.2 },
    passive: { kind: 'mrShred', amount: 0.25 },
  },
  {
    id: 'jalapeno_cape',
    name: '火爆辣椒披风',
    en: 'Jalapeno Cape',
    icon: 'cape',
    tier: 2,
    color: '#ff7b5b',
    desc: '披上它，站在旁边都能闻到辣味。',
    effect: '生命 +320，护甲 +25；每秒灼烧附近敌人 1.5% 最大生命。',
    stats: { hp: 320, armor: 25 },
    passive: { kind: 'sunfire', radius: 1.5, burnPct: 0.015 },
  },
  {
    id: 'statikk_reed',
    name: '闪电芦苇刃',
    en: 'Statikk Reed',
    icon: 'statikk',
    tier: 2,
    color: '#8fd7ff',
    desc: '芦苇丛里藏着一条会跳的闪电。',
    effect: '攻速 +20%；每第 3 次普攻释放闪电，对 2 名敌人造成 70 魔法伤害。',
    stats: { asPct: 0.2 },
    passive: { kind: 'statikk', every: 3, targets: 2, damage: 70 },
  },
  {
    id: 'jeweled_corn',
    name: '珠光玉米',
    en: 'Jeweled Corn',
    icon: 'jeweled',
    tier: 3,
    color: '#ff9ffe',
    desc: '每一粒玉米都折射出暴击的光。',
    effect: '暴击率 +20%，暴击伤害 +35%；技能也可以暴击。',
    stats: { critChance: 0.2, critDamage: 0.35 },
    passive: { kind: 'abilityCrit' },
  },
  {
    id: 'twilight_lotus',
    name: '暮光荷叶',
    en: 'Twilight Lotus',
    icon: 'lotus',
    tier: 3,
    color: '#b58bff',
    desc: '池塘边的阴影，比僵尸更懂得偷袭。',
    effect: '生命 +220，护甲 +20；附近敌人受到的所有伤害 +10%。',
    stats: { hp: 220, armor: 20 },
    passive: { kind: 'evenshroud', radius: 2, vulnerable: 0.1 },
  },
  {
    id: 'tri_head',
    name: '三头六臂',
    en: 'Three Heads, Six Arms',
    icon: 'trihead',
    tier: 3,
    color: '#ff8a66',
    desc: '戴夫从仓库最深处翻出的禁忌园艺装置。',
    effect: '生命值变为 3 倍，攻击速度变为 600%。',
    stats: {},
    passive: { kind: 'triHead', hpMult: 3, asMult: 6 },
  },
  {
    id: 'dave_taco',
    name: '戴夫玉米卷',
    en: "Dave's Taco",
    icon: 'taco',
    tier: 3,
    color: '#ffcf57',
    desc: '吃一口，多一个上阵位。戴夫说这很合理。',
    effect: '生命 +200，造成伤害 +10%，可上阵人数 +1。',
    stats: { hp: 200, damageAmp: 0.1, boardSlots: 1 },
    passive: { kind: 'crown' },
  },
];

export const ITEM_BY_ID = Object.fromEntries(ITEMS.map((item) => [item.id, item]));

export const ITEM_TIER_LABELS = { 1: '普通装备', 2: '稀有装备', 3: '传说装备' };

export function itemStatsText(item) {
  return item?.effect || '';
}

function pick(items, rng) {
  return items[Math.floor(rng() * items.length)] || items[0];
}

export function itemPoolForStage(stage, boss = false) {
  const maxTier = boss ? 3 : stage >= 5 ? 3 : stage >= 3 ? 2 : 1;
  return ITEMS.filter((item) => item.tier <= maxTier && item.id !== 'dave_taco');
}

export function rollPveLoot({ wave, kills = 0, won = false, rng = Math.random, stage = 1 }) {
  const reward = wave?.reward || {};
  let gold = (reward.baseGold || 0) + (won ? reward.winGold || 0 : 0);
  const xp = (reward.baseXp || 0) + (won ? reward.winXp || 0 : 0);
  const freeRerolls = won ? reward.freeRerolls || 0 : 0;
  const items = [];
  const maxItems = wave?.boss ? 3 : 2;
  let killGold = 0;

  for (let i = 0; i < kills; i += 1) {
    if (rng() < 0.46 && items.length < maxItems) {
      const pool = itemPoolForStage(stage, Boolean(wave?.boss));
      const chosen = pick(pool, rng);
      if (chosen) items.push(chosen.id);
    } else {
      const coins = 1 + Math.floor(rng() * 3);
      killGold += coins;
    }
  }

  // 每个阶段的野怪宝箱至少保底一件装备，避免连续几波只掉金币。
  if (won && items.length === 0) {
    const pool = itemPoolForStage(stage, Boolean(wave?.boss));
    const chosen = pick(pool, rng);
    if (chosen) items.push(chosen.id);
  }

  if (wave?.boss) {
    // 首领额外掉落：终局首领会掉落戴夫玉米卷。
    if (stage >= 6) {
      if (!items.includes('dave_taco')) {
        if (items.length >= 3) items[2] = 'dave_taco';
        else items.push('dave_taco');
      }
    } else if (!items.some((id) => ITEM_BY_ID[id]?.tier >= 3)) {
      const high = ITEMS.filter((item) => item.tier === 3 && item.id !== 'dave_taco');
      const chosen = pick(high, rng);
      if (chosen) {
        if (items.length >= 3) items[2] = chosen.id;
        else items.push(chosen.id);
      }
    }
  }

  gold += killGold;
  return {
    gold,
    xp,
    freeRerolls,
    items: items.slice(0, 3),
    removers: 2,
    kills,
    killGold,
  };
}
