// 关卡模式内容层：书架、每册十个关卡、目标和奖励。
// 目标条件全部由客户端根据对局快照记录，服务器仍负责正常的自走棋流程。

import { DIFFICULTIES } from '../../shared/data.js';

export const CAMPAIGN_BOOKS = [
  {
    id: 'lawn',
    title: '草坪试炼',
    subtitle: '戴夫的第一本战术笔记',
    author: '疯狂戴夫 著',
    color: '#8edb65',
    accent: '#d9f3a6',
    symbol: '🌻',
    unlocked: true,
    levels: [
      {
        id: 'lawn-1',
        index: 1,
        title: '第一片草坪',
        subtitle: '先学会站稳脚跟',
        story: '僵尸已经闻到了阳光的味道。戴夫把第一包种子塞给你：先活下来，再谈冠军。',
        difficulty: 'sprout',
        placement: 3,
        conditions: [],
        reward: null,
      },
      {
        id: 'lawn-2',
        index: 2,
        title: '豌豆齐射',
        subtitle: '射手要站成一排',
        story: '戴夫坚持认为，只要豌豆够多，任何问题都能被射成筛子。',
        difficulty: 'sprout',
        placement: 1,
        conditions: [{ type: 'trait', id: 'shooter', count: 2, label: '激活 2 射手' }],
        reward: null,
      },
      {
        id: 'lawn-3',
        index: 3,
        title: '无尽试炼',
        subtitle: '让每一颗豌豆都发光',
        story: '一本被翻烂的装备手册上，只写着一句话：把无尽豌豆给最会射的那位。',
        difficulty: 'normal',
        placement: 3,
        conditions: [{ type: 'item', id: 'infinity_pea', label: '装备「无尽豌豆」' }],
        reward: { type: 'theme', id: 'sunset', name: '落日草坪' },
      },
      {
        id: 'lawn-4',
        index: 4,
        title: '庭院防线',
        subtitle: '守住最后一道篱笆',
        story: '坚果树、南瓜和草坪守卫排成一线。戴夫说，这就是家的形状。',
        difficulty: 'normal',
        placement: 1,
        conditions: [{ type: 'trait', id: 'garden', count: 4, label: '激活 4 庭院' }],
        reward: null,
      },
      {
        id: 'lawn-5',
        index: 5,
        title: '五连破阵',
        subtitle: '胜利会带来更多胜利',
        story: '五场连胜之后，连僵尸都开始认真研究你的草坪。',
        difficulty: 'normal',
        placement: 1,
        conditions: [{ type: 'streak', count: 5, label: '达成 5 连胜' }],
        reward: { type: 'legend', id: 'penny', name: '小小英雄「潘妮」' },
      },
      {
        id: 'lawn-6',
        index: 6,
        title: '暮色墓园',
        subtitle: '墓地里的园丁也会种花',
        story: '暮色降临，墓园弈子从土里探出头。别害怕，他们只是想要一点阳光。',
        difficulty: 'normal',
        placement: 1,
        conditions: [{ type: 'trait', id: 'grave', count: 2, label: '激活 2 墓地' }],
        reward: null,
      },
      {
        id: 'lawn-7',
        index: 7,
        title: '钢铁壁垒',
        subtitle: '坚果也有脾气',
        story: '给坚果穿上石板甲，它会用一整场比赛来证明：慢，不代表软弱。',
        difficulty: 'normal',
        placement: 3,
        conditions: [{ type: 'item', id: 'nut_plate', label: '装备「坚果石板甲」' }],
        reward: { type: 'theme', id: 'rooftop', name: '屋顶花园' },
      },
      {
        id: 'lawn-8',
        index: 8,
        title: '菌菇风暴',
        subtitle: '小小孢子，大大麻烦',
        story: '菌菇家族在地下开了一场会，决定把整个草坪变成他们的客厅。',
        difficulty: 'normal',
        placement: 1,
        conditions: [{ type: 'trait', id: 'shroom', count: 2, label: '激活 2 菌菇' }],
        reward: null,
      },
      {
        id: 'lawn-9',
        index: 9,
        title: '百搭花园',
        subtitle: '让所有羁绊一起开花',
        story: '戴夫在笔记本上画了三朵花、两个齿轮和一颗星星，然后说：就是这样。',
        difficulty: 'legend',
        placement: 1,
        conditions: [{ type: 'traitKinds', count: 3, label: '同时激活 3 种羁绊' }],
        reward: null,
      },
      {
        id: 'lawn-10',
        index: 10,
        title: '草坪之王',
        subtitle: '最后一页留给冠军',
        story: '书页的最后一页没有战术，只有一行手写的大字：把奖杯带回草坪。',
        difficulty: 'legend',
        placement: 1,
        conditions: [
          { type: 'streak', count: 5, label: '达成 5 连胜' },
          { type: 'traitKinds', count: 4, label: '同时激活 4 种羁绊' },
        ],
        reward: { type: 'legend', id: 'sunny', name: '小小英雄「阳光小葵」' },
      },
    ],
  },
  {
    id: 'moon',
    title: '月夜秘典',
    subtitle: '雾里的第二册',
    author: '未知园丁 著',
    color: '#789dff',
    accent: '#c8d8ff',
    symbol: '🌙',
    unlocked: false,
    levels: Array.from({ length: 10 }, (_, i) => ({
      id: `moon-${i + 1}`,
      index: i + 1,
      title: `月夜第 ${i + 1} 页`,
      subtitle: '封印中',
      story: '月光太淡，书页上的字还看不清。',
      difficulty: 'legend',
      placement: 1,
      conditions: [],
      reward: null,
      locked: true,
    })),
  },
  {
    id: 'frost',
    title: '冰霜残卷',
    subtitle: '寒冬的第三册',
    author: '寒冰菇 口述',
    color: '#88d9f2',
    accent: '#d4f6ff',
    symbol: '❄',
    unlocked: false,
    levels: Array.from({ length: 10 }, (_, i) => ({
      id: `frost-${i + 1}`,
      index: i + 1,
      title: `冰霜第 ${i + 1} 页`,
      subtitle: '封印中',
      story: '书页被冻在一起，需要更多阳光才能翻开。',
      difficulty: 'legend',
      placement: 1,
      conditions: [],
      reward: null,
      locked: true,
    })),
  },
];

export function campaignBookById(id) {
  return CAMPAIGN_BOOKS.find((book) => book.id === id) || null;
}

export function campaignLevelById(id) {
  for (const book of CAMPAIGN_BOOKS) {
    const level = book.levels.find((entry) => entry.id === id);
    if (level) return { book, level };
  }
  return null;
}

export function campaignLevelUnlocked(settings, book, level) {
  if (!book?.unlocked || level?.locked) return false;
  const progress = settings?.campaign || {};
  if (level.index === 1) return true;
  const previous = book.levels[level.index - 2];
  return Boolean(previous && progress[previous.id]?.completed);
}

export function campaignNextLevel(book, level) {
  return book?.levels?.[level?.index] || null;
}

export function campaignConditionMet(condition, observed = {}) {
  if (!condition) return true;
  if (condition.type === 'item') return Boolean(observed.items?.has(condition.id));
  if (condition.type === 'trait') return (observed.traitCounts?.[condition.id] || 0) >= condition.count;
  if (condition.type === 'streak') return (observed.maxStreak || 0) >= condition.count;
  if (condition.type === 'traitKinds') return (observed.maxTraitKinds || 0) >= condition.count;
  if (condition.type === 'level') return (observed.maxLevel || 0) >= condition.count;
  return false;
}

export function campaignObjectiveText(level) {
  const placement = level.placement === 1 ? '夺得第 1 名' : `进入前 ${level.placement} 名`;
  if (!level.conditions?.length) return placement;
  return `${placement}，并${level.conditions.map((condition) => condition.label).join('、')}`;
}

export function campaignRewardText(reward) {
  return reward ? `解锁${reward.name}` : '战术笔记 +1';
}

export function campaignDifficulty(level) {
  return DIFFICULTIES[level?.difficulty] || DIFFICULTIES.normal;
}
