// 关卡模式与设置数据层测试。
import assert from 'node:assert/strict';
import {
  CAMPAIGN_BOOKS,
  campaignLevelUnlocked,
  campaignConditionMet,
  campaignObjectiveText,
  campaignNextLevel,
} from '../public/js/campaign-data.js';
import { normalizeSettings, BOARD_THEMES } from '../public/js/settings-store.js';

const lawn = CAMPAIGN_BOOKS[0];
assert.equal(CAMPAIGN_BOOKS.length, 3);
assert.equal(lawn.levels.length, 10, '每册书应有十个关卡');
for (const book of CAMPAIGN_BOOKS) assert.equal(book.levels.length, 10);
assert.equal(lawn.levels.filter((level) => level.id.startsWith('lawn-')).length, 10);
assert.equal(lawn.levels[0].placement, 3);

const empty = normalizeSettings({});
assert.deepEqual(empty.unlockedLegends, ['dave', 'zomboss']);
assert.deepEqual(empty.unlockedThemes, ['lawn', 'night', 'frost', 'graveyard']);
assert.equal(empty.boardTheme, 'lawn');
assert.equal(empty.fontScale, 1);

const progressed = normalizeSettings({ campaign: { 'lawn-1': { completed: true } } });
assert.equal(campaignLevelUnlocked(progressed, lawn, lawn.levels[0]), true);
assert.equal(campaignLevelUnlocked(progressed, lawn, lawn.levels[1]), true);
assert.equal(campaignLevelUnlocked(progressed, lawn, lawn.levels[2]), false);
assert.equal(campaignNextLevel(lawn, lawn.levels[0]).id, 'lawn-2');

const level3 = lawn.levels[2];
assert.deepEqual(level3.conditions[0], { type: 'item', id: 'infinity_pea', label: '装备「无尽豌豆」' });
assert.equal(campaignConditionMet(level3.conditions[0], { items: new Set(['infinity_pea']) }), true);
assert.equal(campaignConditionMet(level3.conditions[0], { items: new Set() }), false);
assert.equal(campaignConditionMet({ type: 'trait', id: 'garden', count: 4 }, { traitCounts: { garden: 4 } }), true);
assert.equal(campaignConditionMet({ type: 'streak', count: 5 }, { maxStreak: 4 }), false);
assert.match(campaignObjectiveText(level3), /前 3 名/);
assert.equal(BOARD_THEMES.find((theme) => theme.id === 'sunset').campaignReward, true);

const lockedBook = CAMPAIGN_BOOKS[1];
assert.equal(campaignLevelUnlocked(progressed, lockedBook, lockedBook.levels[0]), false, '未开放书册不能开始');

console.log('关卡模式与设置数据测试通过。');
