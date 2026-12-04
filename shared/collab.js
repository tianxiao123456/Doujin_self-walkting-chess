// 联动弈子数据：按原作技能意象设计的跨界角色。
// 默认不在商店牌库中，只有开启「联动弈子」后才加入牌库与图鉴。

export const COLLAB_SOURCES = {
  hok: { id: 'hok', name: '王者峡谷', icon: '⚔️', color: '#ffd45c' },
  lol: { id: 'lol', name: '符文之地', icon: '🔮', color: '#7db8ff' },
  delta: { id: 'delta', name: '战术小队', icon: '🎯', color: '#9bdc5f' },
  ninja: { id: 'ninja', name: '忍者联军', icon: '🍥', color: '#ff9d5c' },
  band: { id: 'band', name: '舞台之星', icon: '🎤', color: '#ff9bd2' },
  valorant: { id: 'valorant', name: '无畏契约', icon: '🔺', color: '#ff6464' },
  sky: { id: 'sky', name: '缘之空', icon: '🌙', color: '#8fc8e8' },
};

const ROLE_TRAIT = {
  射手: 'shooter',
  守卫: 'guard',
  斗士: 'fighter',
  术师: 'caster',
  辅助: 'support',
  爆破: 'bomber',
};

const ROLE_RANGE = { 射手: 3.9, 守卫: 1.2, 斗士: 1.25, 术师: 3.7, 辅助: 3.1, 爆破: 3.2 };
const ROLE_ARMOR = { 射手: 22, 守卫: 62, 斗士: 42, 术师: 26, 辅助: 30, 爆破: 24 };
const ROLE_HP = { 射手: 0.86, 守卫: 1.34, 斗士: 1.1, 术师: 0.9, 辅助: 0.98, 爆破: 0.88 };
const ROLE_ATK = { 射手: 1.16, 守卫: 0.72, 斗士: 1.02, 术师: 0.9, 辅助: 0.8, 爆破: 1.0 };
const ROLE_AS = { 射手: 0.78, 守卫: 0.5, 斗士: 0.7, 术师: 0.6, 辅助: 0.6, 爆破: 0.55 };

const BASE_HP = { 1: 540, 2: 700, 3: 880, 4: 1100, 5: 1420 };
const BASE_ATK = { 1: 44, 2: 56, 3: 72, 4: 90, 5: 112 };

// [id, 名称, 英文, 来源, 费用, 定位, 技能名, 技能类型, 专属羁绊?]
const CHARACTERS = [
  ['yao', '瑶', 'Yao', 'hok', 5, '辅助', '山鬼·白鹿', 'multiHeal', 'deer_bond'],
  ['lan', '澜', 'Lan', 'hok', 5, '斗士', '鲨鱼猎手', 'nuke', 'shark_hunt'],
  ['baron', '纳什男爵', 'Baron Nashor', 'lol', 5, '斗士', '男爵之怒', 'nuke', 'baron_wrath'],
  ['hexbaron', '海克斯霸龙', 'Hex Baron', 'lol', 5, '斗士', '海克斯湮灭', 'physicalNuke', 'hexbaron'],
  ['redwolf', '红狼', 'Red Wolf', 'delta', 5, '射手', '狼群战术', 'buff_as', 'wolf_pack'],
  ['naruto', '漩涡鸣人', 'Naruto Uzumaki', 'ninja', 5, '斗士', '螺旋丸', 'nuke', 'nine_tails'],
  ['miku', '初音未来', 'Hatsune Miku', 'band', 5, '辅助', '世界第一公主殿下', 'multiHeal', 'world_star'],
  ['shoko', '丰川祥子', 'Sakiko Togawa', 'band', 5, '术师', '舞台聚光', 'nuke', 'stage_light'],
  ['sage', '贤者', 'Sage', 'valorant', 5, '辅助', '凝望之珠', 'multiHealPct', 'sage_blessing'],
  ['sora', '春日野穹', 'Sora Kasugano', 'sky', 5, '辅助', '穹之泪', 'multiHeal', 'sora_bond'],
  ['yoru', '春日野悠', 'Yoru Kasugano', 'sky', 5, '斗士', '悠之誓约', 'buff_atk', 'yoru_bond'],

  ['angela', '安琪拉', 'Angela', 'hok', 4, '术师', '混沌火种', 'nuke'],
  ['marco', '马可波罗', 'Marco Polo', 'hok', 4, '射手', '狂热弹幕', 'buff_as'],
  ['taiyi', '太乙真人', 'Taiyi Zhenren', 'hok', 4, '辅助', '大变活人', 'multiHeal'],
  ['lux', '拉克丝', 'Lux', 'lol', 4, '术师', '终极闪光', 'nuke'],
  ['jarvan', '嘉文四世', 'Jarvan IV', 'lol', 4, '斗士', '天崩地裂', 'nuke'],
  ['jayce', '杰斯', 'Jayce', 'lol', 4, '斗士', '墨丘利之炮', 'physicalNuke'],
  ['diana', '黛安娜', 'Diana', 'lol', 4, '斗士', '月神冲刺', 'nuke'],
  ['kakashi', '旗木卡卡西', 'Kakashi Hatake', 'ninja', 4, '斗士', '雷切', 'nuke'],
  ['bee', '蜂医', 'Bee Medic', 'delta', 4, '辅助', '蜂群治疗', 'multiHeal'],
  ['phoenix', '不死鸟', 'Phoenix', 'valorant', 4, '术师', '燃焰火球', 'fireZone'],

  ['zhangliang', '张良', 'Zhang Liang', 'hok', 3, '术师', '言灵·操纵', 'freezeAll'],
  ['nezha', '哪吒', 'Nezha', 'hok', 3, '斗士', '乾坤·天降', 'nuke'],
  ['chengyaojin', '程咬金', 'Cheng Yaojin', 'hok', 3, '斗士', '舍生忘死', 'multiHeal'],
  ['lanling', '兰陵王', 'Lanling Wang', 'hok', 3, '斗士', '秘技·隐袭', 'buff_atk'],
  ['bard', '巴德', 'Bard', 'lol', 3, '辅助', '调和命运', 'freezeAll'],
  ['xinzhao', '赵信', 'Xin Zhao', 'lol', 3, '斗士', '无畏冲锋', 'buff_as'],
  ['ziggs', '吉格斯', 'Ziggs', 'lol', 3, '爆破', '科学的地狱火炮', 'nuke'],
  ['weilong', '威龙', 'Weilong', 'delta', 3, '射手', '龙息弹幕', 'barrage'],
  ['vi', '蔚', 'Vi', 'lol', 3, '斗士', '天霸横空烈轰', 'physicalNuke'],
  ['jinx', '金克丝', 'Jinx', 'lol', 3, '射手', '枪炮交响曲', 'jinx'],
  ['jett', '捷风', 'Jett', 'valorant', 3, '斗士', '凌空闪现', 'blink'],

  ['mundo', '蒙多', 'Mundo', 'lol', 2, '斗士', '背水一战', 'multiHeal'],
  ['lucian', '卢锡安与塞纳', 'Lucian & Senna', 'lol', 2, '射手', '圣枪洗礼', 'barrage'],
  ['garen', '盖伦', 'Garen', 'lol', 2, '守卫', '德玛西亚正义', 'nuke'],
  ['ryze', '瑞兹', 'Ryze', 'lol', 2, '术师', '符文禁锢', 'freezeAll'],
  ['hackclaw', '骇爪', 'Hackclaw', 'delta', 2, '术师', '电磁入侵', 'disarm'],
  ['sasuke', '宇智波佐助', 'Sasuke Uchiha', 'ninja', 2, '斗士', '千鸟', 'nuke'],
  ['sakura', '春野樱', 'Sakura Haruno', 'ninja', 2, '辅助', '百豪之术', 'multiHeal'],
  ['anon', '千早爱音', 'Anon Chihaya', 'band', 2, '辅助', '吉他连奏', 'buff_as'],
  ['iso', '壹决', 'Iso', 'valorant', 2, '守卫', '过压之盾', 'shield'],

  ['uluru', '乌鲁鲁', 'Uluru', 'delta', 1, '守卫', '重装压制', 'shield'],
  ['itachi', '宇智波鼬', 'Itachi Uchiha', 'ninja', 1, '术师', '天照', 'nuke'],
  ['hinata', '日向雏田', 'Hinata Hyuga', 'ninja', 1, '斗士', '柔步双狮拳', 'buff_atk'],
  ['kasumi', '户山香澄', 'Kasumi Toyama', 'band', 1, '辅助', '星之鼓动', 'buff_atk'],
  ['arisu', '市谷有咲', 'Arisa Ichigaya', 'band', 1, '辅助', '贝斯防线', 'shield'],
  ['yukina', '凑有希娜', 'Yukina Minato', 'band', 1, '术师', '主唱的和声', 'multiHeal'],
  ['uika', '三角初华', 'Uika Misumi', 'band', 1, '射手', '吉他独奏', 'buff_as'],
];

const SKILL_META = {
  nuke: { icon: 'spark', color: '#ffcf72' },
  barrage: { icon: 'pea', color: '#9dff62' },
  buff_as: { icon: 'charge', color: '#d6ff78' },
  buff_atk: { icon: 'sword', color: '#ffb078' },
  multiHeal: { icon: 'sun', color: '#ffe17a' },
  shield: { icon: 'shield', color: '#a5dcff' },
  freezeAll: { icon: 'ice', color: '#a9efff' },
  disarm: { icon: 'magnet', color: '#78efff' },
  physicalNuke: { icon: 'sword', color: '#ffb36e' },
  multiHealPct: { icon: 'sun', color: '#a5f0c0' },
  fireZone: { icon: '🔥', color: '#ff8a4c' },
  blink: { icon: '💨', color: '#9be7ff' },
};

function valuesFor(cost, kind) {
  const base = 150 + cost * 115;
  if (kind === 'multiHeal') return [180 + cost * 88, 260 + cost * 128, 380 + cost * 178];
  if (kind === 'multiHealPct') return [4, 5, 6];
  if (kind === 'fireZone') return [base * 0.32, base * 0.42, base * 0.55];
  if (kind === 'blink') return [0, 0, 0];
  if (kind === 'shield') return [260 + cost * 120, 380 + cost * 180, 560 + cost * 250];
  if (kind === 'buff_as') return [0.42 + cost * 0.08, 0.6 + cost * 0.11, 0.86 + cost * 0.15];
  if (kind === 'buff_atk') return [1.3 + cost * 0.08, 1.55 + cost * 0.1, 1.85 + cost * 0.15];
  if (kind === 'freezeAll') return [base * 0.75, base * 1.05, base * 1.45];
  if (kind === 'disarm') return [0.3 + cost * 0.02, 0.4 + cost * 0.025, 0.52 + cost * 0.03];
  return [base, base * 1.5, base * 1.95];
}

function makeAbility(cost, kind, name) {
  const meta = SKILL_META[kind] || SKILL_META.nuke;
  const values = valuesFor(cost, kind);
  const ability = {
    name,
    icon: meta.icon,
    color: meta.color,
    values,
    cooldown: Math.max(6.5, 13.5 - cost * 0.7),
    initial: Math.max(2.4, 5.4 - cost * 0.4),
  };
  if (kind === 'nuke' || kind === 'physicalNuke') {
    ability.kind = 'nuke';
    ability.damageType = kind === 'physicalNuke' ? 'physical' : 'magic';
    ability.radius = 1.2 + cost * 0.12;
    if (cost >= 4) ability.stun = [0.5, 0.6, 0.8];
    ability.desc = `对目标区域造成 ${values.map((v) => Math.round(v)).join('/')} 点${ability.damageType === 'physical' ? '物理' : '魔法'}伤害。`;
  } else if (kind === 'barrage') {
    ability.kind = 'barrage';
    ability.targets = 2 + Math.floor(cost / 2);
    ability.desc = `向 ${ability.targets} 名敌人发射弹幕，各造成 ${values.map((v) => Math.round(v)).join('/')} 点魔法伤害。`;
  } else if (kind === 'buff_as') {
    ability.kind = 'buff';
    ability.stat = 'as';
    ability.duration = 4 + cost * 0.3;
    if (cost >= 3) ability.extraTargets = 1;
    ability.extraDamagePct = 0.45;
    ability.desc = `攻速提升 ${values.map((v) => Math.round(v * 100)).join('/')}%，持续 ${ability.duration.toFixed(1)} 秒。`;
  } else if (kind === 'buff_atk') {
    ability.kind = 'buff';
    ability.stat = 'atk';
    ability.charges = 3 + cost;
    ability.duration = 6;
    ability.desc = `接下来 ${ability.charges} 次攻击造成 ${values.map((v) => Math.round(v * 100)).join('/')}% 伤害。`;
  } else if (kind === 'multiHealPct') {
    ability.kind = 'multiHeal';
    ability.targets = 99;
    ability.pctOfMax = values;
    ability.desc = `为全队友军恢复 ${values.join('/')}% 最大生命值。`;
  } else if (kind === 'multiHeal') {
    ability.kind = 'multiHeal';
    ability.targets = 1 + Math.ceil(cost / 2);
    ability.desc = `治疗生命值最低的 ${ability.targets} 名友军，各恢复 ${values.map((v) => Math.round(v)).join('/')} 点生命。`;
  } else if (kind === 'shield') {
    ability.kind = 'shield';
    ability.desc = `为自己获得 ${values.map((v) => Math.round(v)).join('/')} 点护盾。`;
  } else if (kind === 'fireZone') {
    ability.kind = 'fireZone';
    ability.radius = 1.5 + cost * 0.1;
    ability.duration = 3 + cost * 0.2;
    ability.tickEvery = 0.5;
    ability.desc = `向地面丢掷火球，形成 ${ability.duration.toFixed(1)} 秒的灼烧地带：范围内敌人每 0.5 秒受到 ${values.map((v) => Math.round(v)).join('/')} 点魔法伤害。`;
  } else if (kind === 'blink') {
    ability.kind = 'blink';
    ability.desc = '闪现到附近的安全位置，并闪避下一次受到的伤害。';
  } else if (kind === 'freezeAll') {
    ability.kind = 'freezeAll';
    ability.freeze = [0.7 + cost * 0.12, 0.9 + cost * 0.14, 1.1 + cost * 0.18];
    ability.desc = `冻结所有敌人 ${ability.freeze.map((v) => v.toFixed(1)).join('/')} 秒，并造成 ${values.map((v) => Math.round(v)).join('/')} 点魔法伤害。`;
  } else if (kind === 'disarm') {
    ability.kind = 'disarm';
    ability.targets = 2;
    ability.duration = 3;
    ability.desc = `削弱 ${ability.targets} 名敌人 ${values.map((v) => Math.round(v * 100)).join('/')}% 攻击力，持续 ${ability.duration} 秒。`;
  }
  return ability;
}

function makeUnit(row) {
  const [id, name, en, source, cost, role, skillName, kind, uniqueTrait] = row;
  const traits = [source, ROLE_TRAIT[role]];
  if (uniqueTrait) traits.push(uniqueTrait);
  if (id === 'jayce' || id === 'vi') traits.push('piltover');
  if (id === 'vi' || id === 'jinx') traits.push('sisters');
  if (id === 'kasumi' || id === 'arisu') traits.push('warehouse');
  const accent = COLLAB_SOURCES[source]?.color || '#ffd45c';
  const unit = {
    id,
    name,
    en,
    cost,
    traits,
    role,
    collab: true,
    source,
    hp: Math.round(BASE_HP[cost] * ROLE_HP[role]),
    atk: Math.round(BASE_ATK[cost] * ROLE_ATK[role]),
    as: ROLE_AS[role],
    armor: ROLE_ARMOR[role],
    mr: 20 + cost * 4 + (role === '守卫' ? 12 : 0),
    range: ROLE_RANGE[role] + (cost >= 4 ? 0.3 : 0),
    move: role === '守卫' ? 0.62 : 0.82,
    art: { kind: 'collab', source, accent, glyph: name.slice(0, 1) },
    lore: `来自${COLLAB_SOURCES[source]?.name || '联动世界'}的弈子，以「${skillName}」闻名。`,
    ability: makeAbility(cost, kind, skillName),
  };
  if (id === 'jayce') {
    unit.lore = '“皮城的未来，由海克斯科技铸成。”——杰斯手握墨丘利之锤，也握着这座城市的野心。';
  }
  if (id === 'vi') {
    unit.lore = '“先吃我一拳，再讲道理。”——蔚从不等待许可，海克斯拳套就是她的执法令。';
  }
  if (id === 'jinx') {
    unit.range = 4;
    unit.ability = {
      name: '枪炮交响曲',
      icon: 'missile',
      color: '#ff7ab8',
      kind: 'passive',
      cooldown: 0,
      initial: 0,
      values: [54, 82, 150],
      apValues: [4, 6, 9],
      desc: '被动：攻击 18/18/16 次后切换为鱼骨头火箭炮。之后每次攻击改为向随机敌人发射 3 枚火箭，每枚造成 54/82/150% 攻击力 + 4/6/9% 法术强度的物理伤害。',
    };
    unit.lore = '“规则是用来打破的，草坪也是。”——金克丝扛着鱼骨头冲进战场，蔚负责收拾她留下的烂摊子。';
  }
  if (id === 'sora') {
    unit.lore = '“有哥哥在就够了。”——穹的世界上只有悠，她的愿望也只是和悠一起看着同一片天空。';
  }
  if (id === 'yoru') {
    unit.lore = '“我会守护穹，直到最后。”——悠承担起照顾妹妹的责任，用温柔包裹脆弱。';
  }
  if (id === 'iso') {
    unit.ability.pctOfMax = 20;
    unit.ability.desc = '为自己套上一层过压护盾，护盾生命值相当于自身最大生命的 20%。';
    unit.lore = '“压力，不过是另一种弹药。”——壹决把战场的敌意压进护盾，再连本带利地还回去。';
  }
  if (id === 'hexbaron') {
    unit.requiresTrait = 'piltover';
    unit.requiresUnits = ['jayce', 'vi'];
    unit.lockText = '需先上场杰斯与蔚，激活「皮城英雄」后才会出现在商店';
    unit.lore = '海克斯核心与龙脊熔铸的战争兵器。只有杰斯与蔚同时站上草坪，皮城才会允许它苏醒。';
  }
  return unit;
}

export const COLLAB_UNITS = CHARACTERS.map(makeUnit);
export const COLLAB_BY_ID = Object.fromEntries(COLLAB_UNITS.map((unit) => [unit.id, unit]));
export const COLLAB_TRAITS = Object.keys(COLLAB_SOURCES);
export const COLLAB_UNIQUE_TRAITS = CHARACTERS.map((row) => row[8]).filter(Boolean);

export function isCollabUnit(unitId) {
  return Boolean(COLLAB_BY_ID[unitId]);
}
