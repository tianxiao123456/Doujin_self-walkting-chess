// 设置数据层：只负责默认值、持久化和展示文案，不直接操作游戏界面。

export const SETTINGS_KEY = 'jiangding_settings';

export const DEFAULT_SETTINGS = {
  soundEnabled: true,
  soundVolume: 0.72,
  uiScale: 1,
  fontScale: 1,
  offsetX: 0,
  offsetY: 0,
  boardTheme: 'lawn',
  collabEnabled: false,
  unlockedThemes: ['lawn', 'night', 'frost', 'graveyard'],
  unlockedLegends: ['dave', 'zomboss'],
  campaign: {},
  calibrationGuides: false,
  tutorialDone: false,
  windowMode: 'windowed',
  motionQuality: 'standard',
  uiTheme: 'classic',
};

export const WINDOW_MODES = ['windowed', 'borderless', 'fullscreen'];

export const MOTION_QUALITIES = ['performance', 'standard', 'ultra'];

/** 全局界面主题：独立于棋盘主题，覆盖开始/大厅/对局/结算/弹窗的界面 chrome。 */
export const UI_THEMES = [
  { id: 'classic', name: '暮夜经典', desc: '深森林夜色，金辉描边。' },
  { id: 'day', name: '白日明亮', desc: '晴空奶油面板，休闲简洁。' },
];

export const UI_THEME_IDS = UI_THEMES.map((t) => t.id);

export function uiThemeLabel(value) {
  return UI_THEMES.find((t) => t.id === value)?.name || '暮夜经典';
}

export const BOARD_THEMES = [
  { id: 'lawn', name: '经典草坪', desc: '白日庭院，熟悉的绿色条纹。', color: '#82d95b', defaultUnlocked: true },
  { id: 'night', name: '月夜草坪', desc: '月光、雾气和更深的阴影。', color: '#7ca7ff', defaultUnlocked: true },
  { id: 'frost', name: '冰霜庭院', desc: '寒冰菇留下的蓝白霜纹。', color: '#8fd7ff', defaultUnlocked: true },
  { id: 'graveyard', name: '暮色墓园', desc: '墓地弈子最爱的紫色暮光。', color: '#b58bff', defaultUnlocked: true },
  { id: 'sunset', name: '落日草坪', desc: '关卡模式奖励：金色余晖洒在草坪上。', color: '#ffb35c', campaignReward: true },
  { id: 'rooftop', name: '屋顶花园', desc: '关卡模式奖励：在屋顶搭起的迷你草坪。', color: '#79d8c4', campaignReward: true },
];

export const DEFAULT_THEMES = BOARD_THEMES.filter((theme) => theme.defaultUnlocked).map((theme) => theme.id);
export const DEFAULT_LEGENDS = ['dave', 'zomboss'];

export function normalizeSettings(input = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...input };
  merged.uiScale = Math.max(0.85, Math.min(1.15, Number(merged.uiScale) || 1));
  const fontScale = Number(merged.fontScale);
  merged.fontScale = Number.isFinite(fontScale) ? Math.max(0.9, Math.min(1.25, fontScale)) : 1;
  merged.offsetX = Math.max(-40, Math.min(40, Math.round(Number(merged.offsetX) || 0)));
  merged.offsetY = Math.max(-30, Math.min(30, Math.round(Number(merged.offsetY) || 0)));
  const volume = Number(merged.soundVolume);
  merged.soundVolume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.72;
  if (!BOARD_THEMES.some((theme) => theme.id === merged.boardTheme)) merged.boardTheme = 'lawn';
  const unlockedThemes = Array.isArray(merged.unlockedThemes) ? merged.unlockedThemes : [];
  merged.unlockedThemes = [...new Set([...DEFAULT_THEMES, ...unlockedThemes.filter((id) => BOARD_THEMES.some((theme) => theme.id === id))])];
  const unlockedLegends = Array.isArray(merged.unlockedLegends) ? merged.unlockedLegends : [];
  merged.unlockedLegends = [...new Set(['dave', 'zomboss', ...unlockedLegends])];
  merged.campaign = merged.campaign && typeof merged.campaign === 'object' ? merged.campaign : {};
  if (!merged.unlockedThemes.includes(merged.boardTheme)) merged.boardTheme = 'lawn';
  merged.calibrationGuides = Boolean(merged.calibrationGuides);
  merged.collabEnabled = Boolean(merged.collabEnabled);
  merged.soundEnabled = merged.soundEnabled !== false;
  merged.tutorialDone = Boolean(merged.tutorialDone);
  if (!WINDOW_MODES.includes(merged.windowMode)) merged.windowMode = 'windowed';
  if (!MOTION_QUALITIES.includes(merged.motionQuality)) merged.motionQuality = 'standard';
  if (!UI_THEME_IDS.includes(merged.uiTheme)) merged.uiTheme = 'classic';
  return merged;
}

export function loadStoredSettings(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage?.getItem(SETTINGS_KEY) || '{}') || {};
    return normalizeSettings(saved);
  } catch {
    return normalizeSettings();
  }
}

export function saveStoredSettings(settings, storage = globalThis.localStorage) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
    storage?.setItem('jiangding_sound', settings.soundEnabled ? 'on' : 'off');
    return true;
  } catch {
    return false;
  }
}

export function motionQualityLabel(value) {
  if (value === 'performance') return '性能';
  if (value === 'ultra') return '高画质';
  return '标准';
}

export function settingLabel(key, value) {
  const labels = {
    volume: `${Math.round(value * 100)}%`,
    uiScale: `${Math.round(value * 100)}%`,
    fontScale: `${Math.round(value * 100)}%`,
    offsetX: `${Math.round(value)}px`,
    offsetY: `${Math.round(value)}px`,
  };
  return labels[key] || value;
}
