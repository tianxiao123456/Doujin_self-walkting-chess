// 新手教程内容层：页面文案与演示图形，不包含步骤控制和游戏状态。

import { avatarArt, unitArt, itemArt } from './sprites.js';

export const TUTORIAL_PAGES = [
  {
    kicker: 'STEP 01 · TACTICIAN',
    title: '先选一位小小英雄',
    copy: '小小英雄就是你在棋盘上的化身。目前开放疯狂戴夫和僵王博士，他们只改变外观和台词，不影响数值。',
    art: `<div class="tutorial-duo">${avatarArt('dave')}${avatarArt('zomboss')}</div>`,
    tips: ['点击标题页的「小小英雄」更换', '生命值归零时，小小英雄会退场'],
  },
  {
    kicker: 'STEP 02 · SHOP & BOARD',
    title: '招募、上阵、三合一',
    copy: '每回合从戴夫商店购买弈子。点击卡牌购买，再把备战席上的弈子拖到草坪。三个同名同星弈子会自动升星。',
    art: `<div class="tutorial-shop-demo">${unitArt('peashooter')}<span>+</span>${unitArt('peashooter')}<span>+</span>${unitArt('peashooter')}<b>→ ★★</b></div>`,
    tips: ['守卫/斗士放前排，射手/术师放后排', '等级越高，上阵位越多，高费卡概率越高'],
  },
  {
    kicker: 'STEP 03 · ITEMS & SYNERGY',
    title: '凑羁绊，给核心抢装备',
    copy: '野怪回合击杀僵尸会掉金币或装备。把左侧装备栏里的装备直接拖到弈子身上即可装备。每个弈子最多三件。',
    art: `<div class="tutorial-items-demo">${['infinity_pea', 'rage_dandelion', 'doomcap'].map((id) => itemArt(id)).join('')}</div>`,
    tips: ['羁绊只计算不同弈子', '装备效果会直接改变战斗数值', '每轮野怪额外掉落 2 个装备拆卸器', '把弈子拖到商店或左下角出售区可以快速出售'],
  },
  {
    kicker: 'STEP 04 · WILD ROUNDS',
    title: '野怪回合不扣生命',
    copy: '开局第一回合和每个阶段末都是野怪回合；失败不会损失生命，但清剿僵尸可以获得阳光、经验和装备。',
    art: `<div class="tutorial-wild-demo">${unitArt('flagzombie')}${unitArt('balloonzombie')}${unitArt('jackboxzombie')}</div>`,
    tips: ['首领波次必定掉落高级装备', '野怪掉落的免费刷新会优先消耗'],
  },
  {
    kicker: 'STEP 05 · READY',
    title: '准备好，守住最后一缕阳光',
    copy: '点击「迎战野怪」或「进入战斗」，弈子会自动战斗。玩家对战失败会损失生命，活到最后就是草坪之王。',
    art: `<div class="tutorial-ready-demo"><span class="tutorial-ready-glyph">⚔</span><b>进入战斗</b></div>`,
    tips: ['空格键快速准备', '按 R 刷新，按 E 买经验，按 A 自动布阵'],
  },
];
