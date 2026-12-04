// 加成卡（海克斯）数据：2-1、3-1、4-1 各选一张。
// 同一回合所有玩家从同一稀有度中抽三张，卡片效果由服务端结算。

export const AUGMENT_RARITIES = {
  common: { id: 'common', name: '普通', color: '#b8c8aa', glow: 'rgba(184,200,170,0.22)' },
  rare: { id: 'rare', name: '稀有', color: '#7cc8ff', glow: 'rgba(124,200,255,0.25)' },
  prismatic: { id: 'prismatic', name: '炫彩', color: '#ffd76e', glow: 'rgba(255,215,110,0.3)' },
};

export const AUGMENT_ROUNDS = { 6: 'common', 11: 'rare', 16: 'prismatic' };

export function augmentRarityForRound(round) {
  return AUGMENT_ROUNDS[round] || null;
}

export const AUGMENT_CARDS = [
  // ———————————————————————— 普通 ————————————————————————
  { id: 'common_rerolls', name: '刷新风暴', rarity: 'common', icon: 'refresh', effect: { type: 'rerolls', value: 10 }, desc: '获得 10 次免费刷新。' },
  { id: 'common_item', name: '戴夫的快递', rarity: 'common', icon: 'spark', effect: { type: 'items', count: 1 }, desc: '获得随机一件装备。' },
  { id: 'common_gold', name: '阳光零钱', rarity: 'common', icon: 'sun', effect: { type: 'gold', value: 9 }, desc: '获得 9 金币。' },
  { id: 'common_two_units', name: '邻居来串门', rarity: 'common', icon: 'users', effect: { type: 'randomUnits', count: 2, maxCost: 4 }, desc: '获得两个随机弈子（不包含 5 费）。' },
  { id: 'common_beat_first', name: '冠军悬赏', rarity: 'common', icon: 'crown', effect: { type: 'beatFirst', value: 67 }, desc: '在打败当前第一名后，获得 67 金币。' },
  { id: 'common_xp', name: '成长笔记', rarity: 'common', icon: 'book', effect: { type: 'xp', value: 12 }, desc: '获得 12 经验。' },
  { id: 'common_sell_bench', name: '清仓大甩卖', rarity: 'common', icon: 'shop', effect: { type: 'sellBench', multiplier: 1.5 }, desc: '将备战席上所有弈子以 1.5 倍价格卖出。' },
  { id: 'common_two_star_two', name: '二星来客', rarity: 'common', icon: 'star', effect: { type: 'randomStarUnit', count: 1, star: 2, cost: 2 }, desc: '获得一个随机两星二费弈子。' },

  // ———————————————————————— 稀有 ————————————————————————
  { id: 'rare_four_trait', name: '同门四杰', rarity: 'rare', icon: 'users2', effect: { type: 'sameTraitUnits', count: 4 }, desc: '获得同一个羁绊的四个一星弈子。' },
  { id: 'rare_gold', name: '阳光金库', rarity: 'rare', icon: 'sun', effect: { type: 'gold', value: 24 }, desc: '获得 24 金币。' },
  { id: 'rare_gold_round', name: '阳光利息', rarity: 'rare', icon: 'sun', effect: { type: 'goldPerRound', value: 2 }, desc: '从现在开始每回合获得 2 金币。' },
  { id: 'rare_xp', name: '戴夫的日记', rarity: 'rare', icon: 'book', effect: { type: 'xp', value: 34 }, desc: '获得 34 经验。' },
  { id: 'rare_items', name: '军火补给', rarity: 'rare', icon: 'spark', effect: { type: 'items', count: 2, removers: 1 }, desc: '获得随机两件装备和一个装备拆卸器。' },
  { id: 'rare_rerolls', name: '疯狂购物', rarity: 'rare', icon: 'refresh', effect: { type: 'rerolls', value: 22 }, desc: '获得 22 次免费刷新。' },
  { id: 'rare_rerolls_gold', name: '购物返现', rarity: 'rare', icon: 'refresh', effect: { type: 'rerollsGold', rerolls: 10, gold: 16 }, desc: '获得 10 次免费刷新和 16 金币。' },
  { id: 'rare_two_five', name: '双王降临', rarity: 'rare', icon: 'crown', effect: { type: 'sameFiveCost', count: 2 }, desc: '获得两个同样的五费弈子。' },
  { id: 'rare_delayed_four', name: '五年计划', rarity: 'rare', icon: 'clock', effect: { type: 'delayedUnit', rounds: 5, star: 2, cost: 4, items: 3 }, desc: '在五回合后获得一个拥有三件装备的两星四费弈子。' },
  { id: 'rare_win_streak', name: '连胜金库', rarity: 'rare', icon: 'crown', effect: { type: 'afterWinStreak', streak: 7, gold: 140 }, desc: '在七连胜后，获得 140 金币。' },
  { id: 'rare_max_hp', name: '草坪扩容', rarity: 'rare', icon: 'shield', effect: { type: 'maxHp', value: 10 }, desc: '增加 10 点玩家生命值。' },
  { id: 'rare_team_buff', name: '全员动员', rarity: 'rare', icon: 'users', effect: { type: 'teamBuff', hp: 100, damageAmp: 0.04 }, desc: '所有登场的弈子增加 100 生命值和 4% 伤害增幅。' },

  // ———————————————————————— 炫彩 ————————————————————————
  { id: 'prismatic_gold', name: '阳光瀑布', rarity: 'prismatic', icon: 'sun', effect: { type: 'gold', value: 80 }, desc: '获得 80 金币。' },
  { id: 'prismatic_xp', name: '满级笔记', rarity: 'prismatic', icon: 'book', effect: { type: 'xp', value: 78 }, desc: '获得 78 经验。' },
  { id: 'prismatic_items', name: '军火库', rarity: 'prismatic', icon: 'spark', effect: { type: 'items', count: 4, removers: 2 }, desc: '获得随机四件装备和两个装备拆卸器。' },
  { id: 'prismatic_rerolls_gold', name: '商业帝国', rarity: 'prismatic', icon: 'refresh', effect: { type: 'rerollsGoldPerRound', rerolls: 40, goldPerRound: 2 }, desc: '获得 40 次免费刷新，并在接下来每回合获得 2 金币。' },
  { id: 'prismatic_five_plus_three', name: '王者与追随者', rarity: 'prismatic', icon: 'crown', effect: { type: 'fiveAndTraitThree' }, desc: '获得一个随机两星五费弈子，并同时获得与这个弈子同羁绊的三星弈子。' },
  { id: 'prismatic_lose_all', name: '破釜沉舟', rarity: 'prismatic', icon: 'skull', effect: { type: 'loseAllDelayed', gold: 5, rounds: 4, star: 3, cost: 4, laterGold: 14 }, desc: '获得 5 金币、失去所有弈子；在四个回合后获得一个随机三星四费弈子和 14 金币。' },
  { id: 'prismatic_tri_head', name: '三头六臂', rarity: 'prismatic', icon: 'sword', effect: { type: 'triHeadItem' }, desc: '获得「三头六臂」装备：装备者获得三倍生命值和 600% 攻速。' },
  { id: 'prismatic_warehouse', name: '仓库的主人', rarity: 'prismatic', icon: 'users2', effect: { type: 'warehouseBoost' }, desc: '获得一个市谷有咲。若已激活「仓库之缘」，市谷有咲所有属性提升 800%。' },
  { id: 'prismatic_loss_heal', name: '连败重启', rarity: 'prismatic', icon: 'shield', effect: { type: 'afterLossStreak', streak: 3, heal: true }, desc: '在连败三场后，立刻将玩家生命值回满。' },
];

export const AUGMENT_BY_ID = Object.fromEntries(AUGMENT_CARDS.map((card) => [card.id, card]));
export function augmentCardsByRarity(rarity) {
  return AUGMENT_CARDS.filter((card) => card.rarity === rarity);
}
