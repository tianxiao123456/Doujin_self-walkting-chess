// 僵顶之战 · 前端主程序
import {
  TRAITS,
  UNITS,
  UNIT_BY_ID,
  ALL_UNIT_BY_ID,
  MONSTER_UNITS,
  DIFFICULTIES,
  COST_COLORS,
  starStatMultiplier,
  FIVE_STAR_THREE_BASE_BONUS,
  MAX_LEVEL,
  ROUNDS_PER_STAGE,
  SHOP_ODDS,
  BOARD_COLS,
  BOARD_CELLS,
  stageOfRound,
  roundInStage,
  roundLabel,
  LEGENDS,
  LEGEND_IDS,
  LEGEND_BY_ID,
  UNIQUE_TRAITS,
  normalizeLegend,
  unitRowHint,
} from '/shared/data.js';
import { ITEMS, ITEM_BY_ID, ITEM_TIER_LABELS } from '/shared/items.js';
import { unitArt, avatarArt, abilityEmoji, itemArt } from './sprites.js';
import { SoundEngine } from './audio.js';
import { Net, normalizeBase } from './net.js';
import { BattlePlayer } from './battle.js';
import {
  BOARD_THEMES,
  MOTION_QUALITIES,
  UI_THEME_IDS,
  WINDOW_MODES,
  loadStoredSettings,
  motionQualityLabel,
  saveStoredSettings,
  settingLabel,
  uiThemeLabel,
} from './settings-store.js';
import { itemTooltipMarkup, itemPill, itemShelfHTML, removerArt, duplicatorArt } from './ui-items.js';
import { AUGMENT_BY_ID, AUGMENT_RARITIES } from '/shared/augments.js';
import { legendPresenceHTML } from './ui-legend.js';
import { TUTORIAL_PAGES } from './tutorial-content.js';
import {
  CAMPAIGN_BOOKS,
  campaignBookById,
  campaignLevelById,
  campaignLevelUnlocked,
  campaignNextLevel,
  campaignConditionMet,
  campaignObjectiveText,
  campaignRewardText,
  campaignDifficulty,
} from './campaign-data.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];



function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function stars(count) {
  return `<span class="star-row">${'★'.repeat(count)}</span>`;
}

function sunIcon(extra = '') {
  return `<span class="sun-orb ${extra}" aria-hidden="true"><i></i></span>`;
}

function traitName(id) {
  return TRAITS[id]?.name || id;
}

function traitIcon(id) {
  return TRAITS[id]?.icon || '✦';
}

function legendOf(value) {
  return LEGEND_BY_ID[normalizeLegend(value)] || LEGENDS.dave;
}

function formatTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function formatDuration(seconds) {
  return `${Math.max(0, Math.ceil(seconds))}s`;
}

// ——— 对局记录（本地保存最近若干场结算快照） ———

const MATCH_HISTORY_KEY = 'jiangding_match_history_v1';
const MATCH_HISTORY_LIMIT = 12;
const MATCH_MODE_LABELS = {
  solo: '人机对战',
  network: '联机房间',
  campaign: '关卡模式',
};

function loadMatchHistory() {
  try {
    const raw = localStorage.getItem(MATCH_HISTORY_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function saveMatchHistory(list) {
  try {
    localStorage.setItem(MATCH_HISTORY_KEY, JSON.stringify(list.slice(0, MATCH_HISTORY_LIMIT)));
  } catch {
    // 本地存储失败时静默放弃，不影响对局。
  }
}

function buildMatchSummary(state, mode) {
  if (!state?.room || !Array.isArray(state.players)) return null;
  return {
    id: state.room.id,
    savedAt: Date.now(),
    selfId: state.you?.id || null,
    mode: mode || 'solo',
    difficulty: state.room.difficulty || null,
    round: state.room.round,
    roundLabel: state.room.roundLabel || roundLabel(state.room.round || 1),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      legend: p.legend || null,
      isBot: Boolean(p.isBot),
      hp: Math.max(0, Math.round(p.hp || 0)),
      level: p.level || 1,
      placement: p.placement || null,
      eliminated: Boolean(p.eliminated),
      wins: p.wins || 0,
      units: (p.board || []).map((u) => ({
        unitId: u.unitId,
        star: u.star || 1,
        items: (u.items || []).slice(),
        cell: u.cell,
      })),
      traits: (p.traits || []).map((t) => ({
        id: t.id,
        name: t.name,
        icon: t.icon,
        color: t.color,
        count: t.count,
        tier: t.tier,
        text: t.text || '',
      })),
    })),
  };
}

function rowHintBadge(def) {
  const hint = unitRowHint(def);
  if (!hint) return '';
  return `<span class="row-hint-badge ${hint.row}" title="${esc(hint.tip)}">站位 · ${hint.label}</span>`;
}

function unitTipMarkup(unitId, star = 1) {
  const def = ALL_UNIT_BY_ID[unitId];
  if (!def) return '';
  const stats = {
    hp: Math.round(def.hp * starStatMultiplier(def.cost, star)),
    atk: Math.round(def.atk * starStatMultiplier(def.cost, star)),
    as: def.as,
    range: def.range,
    armor: def.armor,
    mr: def.mr ?? 20,
  };
  const traits = def.traits
    .map((id) => `<span class="trait-pill" style="--pill:${TRAITS[id]?.color || '#aaa'}">${traitIcon(id)} ${esc(traitName(id))}</span>`)
    .join('');
  const rowHint = unitRowHint(def);
  return `
    <div class="unit-tooltip-card" style="--cost:${COST_COLORS[def.cost]}">
      <div class="ut-head">
        <div class="ut-art"><span class="ut-cost" style="--cost:${COST_COLORS[def.cost]}">${def.cost}</span>${unitArt(def.id)}</div>
        <div class="ut-title">
          <div class="ut-eyebrow"><span>${esc(def.role)}</span><em>${def.cost} 费</em></div>
          <h3>${esc(def.name)}</h3>
          <div class="ut-stars">${stars(star)}</div>
          <div class="ut-traits">${traits}</div>
          ${rowHint ? `<div class="ut-row-hint ${rowHint.row}"><b>站位 · ${rowHint.label}</b><em>${esc(rowHint.tip)}</em></div>` : ''}
        </div>
      </div>
      <div class="ut-stats">
        <span><b>${stats.hp}</b>生命</span>
        <span><b>${stats.atk}</b>攻击</span>
        <span><b>${stats.as.toFixed(2)}/秒</b>攻速</span>
        <span><b>${stats.range}</b>射程</span>
        <span><b>${stats.armor}</b>物抗</span>
        <span><b>${stats.mr}</b>魔抗</span>
      </div>
      <div class="ut-ability">
        <span class="ability-icon">${abilityEmoji(def.ability.icon)}</span>
        <div>
          <b>${esc(def.ability.name)}</b>
          <p>${esc(def.ability.desc)}</p>
        </div>
      </div>
      <p class="ut-lore">${esc(def.lore)}</p>
    </div>
  `;
}

function icon(name, cls = '') {
  const paths = {
    sound: '<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 8c1.2 1 1.2 7 0 8M19 5c3 2.5 3 11.5 0 14"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="m16 9 5 5m0-5-5 5"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.8 9a2.4 2.4 0 1 1 3.4 2.2c-.9.4-1.2 1-1.2 2.1"/><path d="M12 17h.01"/>',
    leave: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
    wifi: '<path d="M2.5 8.5a15 15 0 0 1 19 0M5.5 12a10.5 10.5 0 0 1 13 0M8.7 15.4a5.5 5.5 0 0 1 6.6 0"/><circle cx="12" cy="19" r="1.2"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.2 1.2"/><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.2-1.2"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
    bot: '<rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M8 12h.01M16 12h.01M9 15.5h6"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M2.8 19c.4-3.2 2.8-5 6.2-5s5.8 1.8 6.2 5"/><path d="M16 5.2a3.2 3.2 0 0 1 0 6M18 14c2 .5 3.2 2.2 3.5 4.5"/>',
    arrow: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.5-4L3 10M3 4v6h6M4 13a8 8 0 0 0 14.5 4L21 14m0 6v-6h-6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    history: '<path d="M3.2 12a8.8 8.8 0 1 0 2.6-6.3L3.2 8.2"/><path d="M3.2 3.2v5h5"/><path d="M12 7.4V12l3 1.9"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    crown: '<path d="m3 7 4 4 5-7 5 7 4-4-2 11H5L3 7Z"/>',
    copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    sword: '<path d="m4 20 5-5m0 0L19 5h-3l-8 8m1 2-3 3m0 0 1 2 2 1 1-2-2-2Z"/>',
    users2: '<circle cx="12" cy="8" r="3"/><path d="M6 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><circle cx="19" cy="8" r="2"/><path d="M19 13c2 .6 3 2.2 3 4"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
    shop: '<path d="M4 9h16l-1 11H5L4 9Z"/><path d="M8 9V6a4 4 0 0 1 8 0v3"/>',
    spark: '<path d="m12 2 1.8 7.2L22 12l-8.2 1.8L12 22l-1.8-8.2L2 12l8.2-2.8L12 2Z"/>',
    shield: '<path d="M12 3 20 6v5c0 5-3.4 8.6-8 10-4.6-1.4-8-5-8-10V6l8-3Z"/><path d="m8.5 12 2.3 2.3 4.7-4.8"/>',
    skull: '<path d="M5 10a7 7 0 1 1 14 0c0 2.3-1 3.8-2.5 4.8L16 20H8l-.5-5.2C6 13.8 5 12.3 5 10Z"/><circle cx="9" cy="10" r="1.4"/><circle cx="15" cy="10" r="1.4"/><path d="M10 21v-2m4 2v-2M9.5 14h5"/>',
    leaf: '<path d="M20 4C10 4 4 9 4 16c0 2 1 4 1 4s2-1 4-1c8 0 11-7 11-15Z"/><path d="M4 20C7 14 11 10 17 7"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4v-.2a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.6v-.2h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H11v16H6.5A2.5 2.5 0 0 0 4 21.5Z"/><path d="M20 5.5A2.5 2.5 0 0 0 17.5 3H13v16h4.5a2.5 2.5 0 0 1 2.5 2.5Z"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/>',
    play: '<path d="m8 5 11 7-11 7Z"/>',
  };
  return `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.spark}</svg>`;
}

function renderStarsField(count = 42) {
  let html = '';
  for (let i = 0; i < count; i += 1) {
    const x = (Math.random() * 100).toFixed(2);
    const y = (Math.random() * 70).toFixed(2);
    const size = (Math.random() * 2 + 1).toFixed(1);
    const delay = (Math.random() * 5).toFixed(2);
    const duration = (Math.random() * 4 + 2.5).toFixed(2);
    html += `<i class="star" style="left:${x}%;top:${y}%;width:${size}px;height:${size}px;animation-delay:${delay}s;animation-duration:${duration}s"></i>`;
  }
  return html;
}

function avatarHTML(avatarId, cls = '') {
  return `<span class="avatar-frame ${cls}">${avatarArt(avatarId)}</span>`;
}

class App {
  constructor() {
    this.settings = this.loadSettings();
    this.profile = this.loadProfile();
    this.net = new Net();
    this.sound = new SoundEngine();
    this.sound.enabled = this.settings.soundEnabled;
    this.sound.setVolume(this.settings.soundVolume, { silent: true });
    this.state = null;
    this.screen = 'boot';
    this.mode = null;
    this.difficulty = 'normal';
    this.networkInfo = null;
    this.modal = null;
    this.modalData = {};
    this.selected = null;
    this.selectedItemIndex = null;
    this.selectedTool = null;
    this.scoutedId = null;
    this.battle = null;
    this.latestBattle = null;
    this.lastPhase = null;
    this.clockOffset = 0;
    this.eliminationShown = false;
    this.lastResultKey = null;
    this.resultSoundKey = null;
    this.loadingText = '';
    this.ticker = null;
    this.tooltip = null;
    this.tooltipAnchor = null;
    this.tooltipAnim = null;
    this.tooltipHideTimer = null;
    this.toastTimer = null;
    this.connection = 'offline';
    this.dragging = null;
    this.draggingItem = null;
    this.draggingTool = null;
    this.sessionRestored = false;
    this.bound = false;
    this.actionLock = false;
    this.lastToast = { message: '', at: 0 };
    this.networkCheck = null;
    this.codexTab = 'units';
    this.codexCost = 0;
    this.tutorial = null;
    this.tutorialStep = 0;
    this.lastHp = null;
    this.hurtAt = 0;
    this.resizeRaf = null;
    this.lastStandings = null;
    this.lastRoomId = null;
    this.lastInspectorKey = null;
    this.campaign = null;
    this.campaignView = 'shelf';
    this.campaignBookId = 'lawn';
    this.campaignResult = null;
    this.campaignCompletedThisRun = false;
    this.shownAugmentKey = null;
    this.lastStageRewardKey = null;
    this.routeLoaderTimer = null;
    this.routeLoaderHideTimer = null;
    this.lastGoldValue = null;
    this.lastXpValue = null;
    this.lastLevelValue = null;
    this.lastSelfHpValue = null;
    this.lastTraitLevels = null;
    this.layoutMode = null;
    this.layoutRaf = null;
    this.lastPlacedTarget = null;
    this.lastMatchSummary = null;
    this.lastSummaryGuard = null;
    this.summaryMatch = null;
    this.summaryPlayerId = null;
    this.lastShopKey = null;
    this.lastShopCount = 0;
    this.lastDockRoundKey = null;
  }

  // ———————————————————————— 初始化与持久化 ————————————————————————

  loadProfile() {
    try {
      const saved = JSON.parse(localStorage.getItem('jiangding_profile') || 'null');
      if (saved?.name) {
        const savedLegend = normalizeLegend(saved.legend || saved.avatar);
        const legend = this.settings?.unlockedLegends?.includes(savedLegend) ? savedLegend : 'dave';
        return {
          name: String(saved.name).slice(0, 14),
          legend,
          avatar: legendOf(legend).avatar,
        };
      }
    } catch {
      // ignore
    }
    return { name: '戴夫的门徒', legend: 'dave', avatar: 'dave' };
  }

  saveProfile() {
    try {
      localStorage.setItem('jiangding_profile', JSON.stringify(this.profile));
    } catch {
      // 无痕模式下无法持久化，不影响本局游戏。
    }
  }

  loadSettings() {
    return loadStoredSettings();
  }

  saveSettings() {
    saveStoredSettings(this.settings);
  }

  checkNewStageReward() {
    const reward = this.state?.you?.lastStageReward;
    if (!reward?.text) return;
    const key = `${reward.round}:${reward.text}`;
    if (this.lastStageRewardKey === key) return;
    this.lastStageRewardKey = key;
    this.showToast(reward.text, 'success', 6200);
  }

  maybeShowAugmentOffer() {
    const offer = this.state?.you?.augmentOffer;
    if (!this.state?.you?.canAct || !offer?.cards?.length) return;
    const key = `${this.state.room.id}:${offer.round}`;
    if (this.shownAugmentKey === key) return;
    this.shownAugmentKey = key;
    if (this.modal && this.modal !== 'augment') this.closeModal();
    this.openAugmentModal();
  }

  openAugmentModal() {
    const offer = this.state?.you?.augmentOffer;
    if (!offer?.cards?.length) {
      this.showToast('当前没有待选的加成卡。', 'info');
      return;
    }
    const rarity = AUGMENT_RARITIES[offer.rarity] || AUGMENT_RARITIES.common;
    const icons = {
      refresh: '↻', sun: '☀', spark: '✦', users: '👥', users2: '👥',
      crown: '♛', book: '▤', shop: '▣', star: '★', clock: '◷',
      shield: '⬢', skull: '☠', sword: '⚔',
    };
    const cards = offer.cards
      .map((cardId) => AUGMENT_BY_ID[cardId])
      .filter(Boolean)
      .map(
        (card, index) => `
          <button class="augment-choice" data-action="choose-augment" data-card-id="${card.id}" style="--augment-color:${rarity.color};--augment-glow:${rarity.glow};--augment-i:${index}">
            <span class="augment-choice-rarity">${rarity.name}</span>
            <span class="augment-choice-icon">${icons[card.icon] || '✦'}</span>
            <b>${esc(card.name)}</b>
            <p>${esc(card.desc)}</p>
            <span class="augment-choice-pick">点击抽取</span>
          </button>
        `,
      )
      .join('');
    this.modal = 'augment';
    this.openModal(`
      <div class="augment-modal augment-draft" style="--augment-color:${rarity.color};--augment-glow:${rarity.glow}">
        <div class="augment-draft-kicker"><span></span>AUGMENT DRAFT · ${rarity.name}<span></span></div>
        <h2 class="augment-draft-title">选择一张加成卡</h2>
        <p class="augment-draft-copy">系统已从同难度「${rarity.name}」卡池抽出了三张卡。点击其中一张，即完成抽取并立即生效。</p>
        ${this.state?.you?.lastStageReward?.text ? `<div class="augment-supply-note">${icon('spark')} ${esc(this.state.you.lastStageReward.text)}</div>` : ''}
        <div class="augment-choice-grid">${cards}</div>
        <div class="augment-draft-foot">${icon('clock')} 备战结束时仍未选择，系统会自动选择第一张。</div>
      </div>
    `, 'augment-modal-wrap augment-draft-wrap');
  }

  campaignCompletedCount(bookId = 'lawn') {
    const book = campaignBookById(bookId);
    return (book?.levels || []).filter((level) => this.settings.campaign?.[level.id]?.completed).length;
  }

  applySettings({ silent = true } = {}) {
    const s = this.settings;
    document.documentElement.style.setProperty('--ui-scale', String(s.uiScale));
    document.documentElement.style.setProperty('--font-scale', String(s.fontScale || 1));
    document.body.dataset.fontScale = String(s.fontScale || 1);
    document.documentElement.style.setProperty('--ui-offset-x', `${s.offsetX}px`);
    document.documentElement.style.setProperty('--ui-offset-y', `${s.offsetY}px`);
    document.body.dataset.boardTheme = s.boardTheme;
    document.body.dataset.windowMode = s.windowMode || 'windowed';
    document.body.dataset.motionQuality = s.motionQuality || 'standard';
    document.body.dataset.uiTheme = s.uiTheme || 'classic';
    document.body.classList.toggle(
      'ui-calibrated',
      Math.abs(s.uiScale - 1) > 0.001 || Math.abs(s.offsetX) > 0.1 || Math.abs(s.offsetY) > 0.1,
    );
    document.body.classList.toggle('show-calibration', s.calibrationGuides);
    if (this.sound) {
      this.sound.enabled = s.soundEnabled;
      this.sound.setVolume(s.soundVolume, { silent });
    }
    $$('[data-action="toggle-sound"]').forEach((button) => {
      button.innerHTML = icon(s.soundEnabled ? 'sound' : 'mute');
      button.title = s.soundEnabled ? '关闭声音' : '开启声音';
    });
    this.saveSettings();
    if (this.screen === 'game') {
      this.scheduleLayoutAdaptation();
    }
  }

  registerDesktopHost() {
    const bridge = window.chrome?.webview;
    if (!bridge) return;
    bridge.addEventListener('message', (event) => {
      const data = event?.data;
      if (!data || data.type !== 'window-mode-changed') return;
      const mode = String(data.mode || '');
      if (!WINDOW_MODES.includes(mode)) return;
      this.settings.windowMode = mode;
      document.body.dataset.windowMode = mode;
      this.saveSettings();
      this.updateWindowModeControls();
    });
    this.postDesktopMessage({ type: 'window-ready' });
    this.syncDesktopWindowMode(this.settings?.windowMode || 'windowed');
  }

  postDesktopMessage(payload) {
    const bridge = window.chrome?.webview;
    if (!bridge?.postMessage) return false;
    try {
      bridge.postMessage(payload);
      return true;
    } catch {
      return false;
    }
  }

  syncDesktopWindowMode(mode = this.settings.windowMode) {
    document.body.dataset.windowMode = mode;
    return this.postDesktopMessage({ type: 'window-mode', mode });
  }

  setWindowMode(mode) {
    if (!WINDOW_MODES.includes(mode)) return;
    this.settings.windowMode = mode;
    this.saveSettings();
    document.body.dataset.windowMode = mode;
    const sent = this.syncDesktopWindowMode(mode);
    this.updateWindowModeControls();
    if (!sent) {
      this.showToast('窗口模式偏好已保存，将在桌面版启动时生效。', 'info');
    }
    this.sound?.click?.();
  }

  updateWindowModeControls() {
    const mode = this.settings.windowMode || 'windowed';
    $$('.window-mode-button[data-window-mode]').forEach((button) => {
      const active = button.dataset.windowMode === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const label = $('[data-window-mode-label]');
    if (label) {
      label.textContent = mode === 'fullscreen' ? '全屏' : mode === 'borderless' ? '无边框窗口' : '窗口化';
    }
  }

  setMotionQuality(mode) {
    if (!MOTION_QUALITIES.includes(mode)) return;
    this.settings.motionQuality = mode;
    this.saveSettings();
    document.body.dataset.motionQuality = mode;
    this.updateMotionQualityControls();
    this.sound?.click?.();
  }

  updateMotionQualityControls() {
    const mode = this.settings.motionQuality || 'standard';
    $$('[data-motion-quality]').forEach((button) => {
      const active = button.dataset.motionQuality === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const label = $('[data-motion-quality-label]');
    if (label) {
      label.textContent = motionQualityLabel(mode);
    }
  }

  /** 全局界面主题：即时生效（CSS 按 body 属性驱动），与棋盘主题互不影响。 */
  setUiTheme(theme) {
    if (!UI_THEME_IDS.includes(theme)) return;
    this.settings.uiTheme = theme;
    this.saveSettings();
    document.body.dataset.uiTheme = theme;
    this.updateUiThemeControls();
    this.sound?.click?.();
  }

  updateUiThemeControls() {
    const mode = this.settings.uiTheme || 'classic';
    $$('[data-ui-theme]').forEach((button) => {
      const active = button.dataset.uiTheme === mode;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const label = $('[data-ui-theme-label]');
    if (label) {
      label.textContent = uiThemeLabel(mode);
    }
  }

  updateSetting(key, rawValue, { rerender = false } = {}) {
    const previousCollab = this.settings.collabEnabled;
    if (key === 'soundEnabled') {
      this.settings.soundEnabled = Boolean(rawValue);
    } else if (key === 'soundVolume') {
      this.settings.soundVolume = Math.max(0, Math.min(1, Number(rawValue)));
    } else if (key === 'uiScale') {
      this.settings.uiScale = Math.max(0.85, Math.min(1.15, Number(rawValue)));
    } else if (key === 'fontScale') {
      this.settings.fontScale = Math.max(0.9, Math.min(1.25, Number(rawValue) || 1));
    } else if (key === 'offsetX') {
      this.settings.offsetX = Math.max(-40, Math.min(40, Math.round(Number(rawValue))));
    } else if (key === 'offsetY') {
      this.settings.offsetY = Math.max(-30, Math.min(30, Math.round(Number(rawValue))));
    } else if (key === 'boardTheme') {
      this.settings.boardTheme = this.settings.unlockedThemes.includes(rawValue)
        ? rawValue
        : 'lawn';
    } else if (key === 'calibrationGuides') {
      this.settings.calibrationGuides = Boolean(rawValue);
    } else if (key === 'collabEnabled') {
      this.settings.collabEnabled = Boolean(rawValue);
    }
    this.applySettings({ silent: key !== 'soundVolume' && key !== 'soundEnabled' });
    if (key === 'collabEnabled' && Boolean(rawValue) && !previousCollab) {
      if (this.state?.room?.phase === 'planning' && (this.mode === 'solo' || this.mode === 'campaign')) {
        this.sendAction({ type: 'enableCollab' }).then((result) => {
          if (result?.ok) {
            this.showToast('联动牌库已加入本局，商店已刷新。', 'success', 3200);
            if (this.screen === 'game') this.renderGame();
          }
        });
      } else if (this.state) {
        this.showToast('联动牌库将在下一局生效；联机模式由房主开局时决定。', 'info', 3600);
      }
    }
    if (rerender) this.renderSettingsModal();
    else this.refreshSettingLabels();
  }

  refreshSettingLabels() {
    $$('[data-setting-label]').forEach((el) => {
      const key = el.dataset.settingLabel;
      const value = key === 'volume' ? this.settings.soundVolume : this.settings[key];
      el.textContent = settingLabel(key, value);
    });
    $$('[data-setting]').forEach((input) => {
      const key = input.dataset.setting;
      if (input.type === 'checkbox') input.checked = Boolean(this.settings[key]);
      else if (document.activeElement !== input) input.value = this.settings[key];
    });
    $$('[data-theme-choice]').forEach((button) => {
      button.classList.toggle('is-selected', button.dataset.themeChoice === this.settings.boardTheme);
    });
  }

  loadSession() {
    try {
      return JSON.parse(sessionStorage.getItem('jiangding_session') || 'null');
    } catch {
      return null;
    }
  }

  saveSession() {
    const info = this.net.sessionInfo;
    if (!info) return;
    try {
      sessionStorage.setItem(
        'jiangding_session',
        JSON.stringify({
          ...info,
          mode: this.mode,
          difficulty: this.difficulty,
          campaign: this.campaign?.active
            ? {
                bookId: this.campaign.bookId,
                levelId: this.campaign.levelId,
                observed: {
                  items: [...this.campaign.observed.items],
                  traitCounts: this.campaign.observed.traitCounts,
                  maxStreak: this.campaign.observed.maxStreak,
                  maxTraitKinds: this.campaign.observed.maxTraitKinds,
                  maxLevel: this.campaign.observed.maxLevel,
                },
              }
            : null,
          savedAt: Date.now(),
        }),
      );
    } catch {
      // 无痕模式不保存续局信息。
    }
  }

  clearSession() {
    try {
      sessionStorage.removeItem('jiangding_session');
    } catch {
      // ignore
    }
  }

  async init() {
    this.bindEvents();
    this.registerDesktopHost();
    this.applySettings();
    this.registerNet();
    this.ticker = setInterval(() => this.updateTimers(), 220);
    const stored = this.loadSession();
    if (stored?.token && stored?.apiBase) {
      this.net.apiBase = stored.apiBase;
      this.net.token = stored.token;
      this.net.playerId = stored.playerId;
      this.net.roomId = stored.roomId;
      this.mode = stored.mode || null;
      this.difficulty = stored.difficulty || 'normal';
      if (stored.campaign?.levelId) {
        const found = campaignLevelById(stored.campaign.levelId);
        if (found) {
          this.campaign = {
            active: true,
            bookId: found.book.id,
            levelId: found.level.id,
            level: found.level,
            finished: false,
            observed: {
              items: new Set(stored.campaign.observed?.items || []),
              traitCounts: { ...(stored.campaign.observed?.traitCounts || {}) },
              maxStreak: Number(stored.campaign.observed?.maxStreak) || 0,
              maxTraitKinds: Number(stored.campaign.observed?.maxTraitKinds) || 0,
              maxLevel: Number(stored.campaign.observed?.maxLevel) || 0,
            },
          };
        }
      } else {
        this.campaign = null;
      }
      this.loadingText = '正在找回你的草坪…';
      this.renderLoading();
      try {
        const { state } = await this.net.validateSession(stored.token);
        this.state = state;
        this.clockOffset = state.serverNow - Date.now();
        this.net.connect();
        this.onSnapshot(state, { initial: true });
        this.saveSession();
      } catch {
        this.net.close();
        this.clearSession();
        this.renderTitle();
      }
    } else {
      this.renderTitle();
    }
    this.loadNetworkInfo();
    if (!this.settings.tutorialDone) {
      setTimeout(() => {
        if (this.screen === 'title') {
          this.showToast('第一次来草坪？点击「新手教程」，2 分钟学会招募、装备和野怪回合。', 'info', 5200);
        }
      }, 1200);
    }
  }

  bindEvents() {
    if (this.bound) return;
    this.bound = true;
    document.addEventListener('click', (event) => {
      if (event.target.classList?.contains('modal-backdrop')) {
        if (this.modal !== 'augment') this.closeModal();
        return;
      }
      const target = event.target.closest('[data-action]');
      if (!target || target.disabled || target.dataset.disabled === 'true') return;
      this.sound.ensure();
      this.handleAction(target.dataset.action, target, event);
    });
    document.addEventListener('keydown', (event) => this.handleKeydown(event));
    // 全局按压反馈：任何可点元素按下立即播放按键动画（不等 click/服务器往返）。
    // 羁绊停留展开：悬停 260ms 后显示完整名称/层数/效果，移出即收起。
    let traitTipTimer = null;
    const hideTraitTip = () => {
      clearTimeout(traitTipTimer);
      document.querySelector('.trait-float-tip')?.remove();
    };
    document.addEventListener('pointerover', (event) => {
      const row = event.target.closest?.('.trait-row');
      if (!row) return;
      clearTimeout(traitTipTimer);
      traitTipTimer = setTimeout(() => {
        document.querySelector('.trait-float-tip')?.remove();
        const rect = row.getBoundingClientRect();
        const thresholds = (row.dataset.traitThresholds || '').split('/').filter(Boolean);
        const count = Number(row.dataset.traitCount || 0);
        const pips = thresholds.map((th) => `<i class="${count >= Number(th) ? 'lit' : ''}"></i>`).join('');
        const tip = document.createElement('div');
        tip.className = 'trait-float-tip';
        tip.innerHTML = `<b>${esc(row.dataset.traitName || '')} <span>${count}</span></b>`
          + `<div class="trait-float-pips">${pips}</div>`
          + `<p>${esc(row.dataset.traitCurrent || row.dataset.traitNext || '凑齐更多同羁绊弈子以激活。')}</p>`;
        tip.style.left = `${Math.round(rect.right + 10)}px`;
        tip.style.top = `${Math.round(rect.top - 4)}px`;
        document.body.appendChild(tip);
        const box = tip.getBoundingClientRect();
        if (box.right > window.innerWidth - 8) tip.style.left = `${Math.round(rect.left - box.width - 10)}px`;
        if (box.bottom > window.innerHeight - 8) tip.style.top = `${Math.max(8, window.innerHeight - box.height - 8)}px`;
      }, 260);
    });
    document.addEventListener('pointerout', (event) => {
      if (event.target.closest?.('.trait-row')) hideTraitTip();
    });
    window.addEventListener('scroll', hideTraitTip, { passive: true });

    document.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const target = event.target.closest('button, [data-action]');
      if (!target || target.disabled || target.dataset.disabled === 'true') return;
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      target.classList.add('is-pressed');
      const release = () => target.classList.remove('is-pressed');
      target.addEventListener('pointerup', release, { once: true });
      target.addEventListener('pointercancel', release, { once: true });
      target.addEventListener('pointerleave', release, { once: true });
      setTimeout(release, 700);
    });
    document.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !window.chrome?.webview) return;
      const mode = document.body.dataset.windowMode || 'windowed';
      if (mode === 'windowed') return;
      const handle = event.target.closest('[data-window-drag]');
      if (!handle || event.target.closest('button, a, input, select, textarea, [data-action]')) return;
      event.preventDefault();
      this.postDesktopMessage({ type: 'drag-window' });
    });
    document.addEventListener('visibilitychange', () => {
      document.body.classList.toggle('is-page-hidden', document.hidden);
      document.body.dataset.visibility = document.hidden ? 'hidden' : 'visible';
    });
    document.addEventListener('dragstart', (event) => this.handleDragStart(event));
    document.addEventListener('dragend', () => this.clearDragState());
    document.addEventListener('dragover', (event) => this.handleDragOver(event));
    document.addEventListener('dragleave', (event) => this.handleDragLeave(event));
    document.addEventListener('drop', (event) => this.handleDrop(event));
    document.addEventListener('input', (event) => {
      const input = event.target.closest('[data-setting]');
      if (!input) return;
      const key = input.dataset.setting;
      const value = input.type === 'checkbox' ? input.checked : input.value;
      this.updateSetting(key, value);
    });
    document.addEventListener('pointerover', (event) => {
      const unitTarget = event.target.closest('[data-tip-unit]');
      const itemTarget = event.target.closest('[data-tip-item]');
      if (itemTarget) {
        this.showItemTooltip(itemTarget, event);
        return;
      }
      if (!unitTarget) return;
      this.showUnitTooltip(unitTarget, event);
    });
    document.addEventListener('pointermove', (event) => {
      if (this.tooltip) this.positionTooltip(event.clientX, event.clientY);
    });
    document.addEventListener('pointerout', (event) => {
      const from = event.target.closest('[data-tip-unit], [data-tip-item]');
      if (!from) return;
      const to = event.relatedTarget?.closest?.('[data-tip-unit], [data-tip-item]');
      if (to === from) return;
      this.hideTooltip();
    });
    window.addEventListener('blur', () => this.hideTooltip());
    window.addEventListener('offline', () => {
      this.showConnectionBanner('网络已断开，请检查 Wi-Fi 或网线。');
    });
    window.addEventListener('online', () => {
      if (this.state) this.showConnectionBanner('网络已恢复，正在确认连接…');
    });
    window.addEventListener('resize', () => {
      this.scheduleLayoutAdaptation();
    }, { passive: true });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.scheduleLayoutAdaptation(), 120);
    }, { passive: true });
    window.visualViewport?.addEventListener('resize', () => {
      this.scheduleLayoutAdaptation();
    }, { passive: true });
    // 关闭界面复制：禁止选中文本与复制/剪切（输入框与 .allow-select 除外）。
    document.addEventListener('selectstart', (event) => this.handleUiSelect(event));
    document.addEventListener('copy', (event) => this.handleUiCopy(event));
    document.addEventListener('cut', (event) => this.handleUiCopy(event));
  }

  registerNet() {
    this.net.on('snapshot', (msg) => {
      if (msg?.state) this.onSnapshot(msg.state);
    });
    this.net.on('battle', (msg) => {
      if (msg?.battle) this.onBattle(msg.battle);
    });
    this.net.on('connection', (status) => {
      this.connection = status.status;
      if (status.status === 'online') {
        this.hideConnectionBanner();
      } else if (status.status === 'reconnecting') {
        if (this.state) this.showConnectionBanner('连接中断，正在重连草坪…');
        else this.showConnectionBanner('实时连接失败，正在重试…请确认服务器仍在运行。');
      } else if (status.status === 'closed') {
        this.hideConnectionBanner();
      }
    });
  }

  async loadNetworkInfo() {
    try {
      this.networkInfo = await this.net.getNetworkInfo();
      if (this.screen === 'title') this.refreshTitleNetwork();
    } catch {
      // 标题画面仍可使用，只是不显示联机地址。
    }
  }

  // ———————————————————————— 页面骨架与通用组件 ————————————————————————

  setScreen(name) {
    const changed = this.screen !== name;
    this.screen = name;
    document.body.dataset.screen = name;
    if (changed) {
      // 标记一次真实的界面切换：只有下一次 setApp 会播放入场动画，
      // 之后同屏的数据快照渲染（data-enter="0"）不再重播，消除闪屏。
      this.screenEnterPending = true;
      clearTimeout(this.screenTransitionTimer);
      document.body.classList.remove('screen-enter');
      // 强制重排，让再次进入同类页面时过渡也能重新播放。
      void document.body.offsetWidth;
      document.body.classList.add('screen-enter');
      this.screenTransitionTimer = setTimeout(() => {
        document.body.classList.remove('screen-enter');
      }, 520);
      this.showScreenLoader(name);
      this.scheduleLayoutAdaptation();
    }
  }

  showScreenLoader(name) {
    const loader = $('#screen-loader');
    if (!loader) return;
    clearTimeout(this.routeLoaderTimer);
    clearTimeout(this.routeLoaderHideTimer);
    if (name === 'loading' || name === 'boot') {
      loader.classList.remove('is-visible');
      this.routeLoaderHideTimer = setTimeout(() => {
        loader.hidden = true;
      }, 180);
      return;
    }
    const labels = {
      title: '正在点亮草坪灯…',
      lobby: '正在布置等候区…',
      game: '正在铺设战术棋盘…',
      battle: '正在载入战斗…',
      spectator: '正在接入观战…',
      result: '正在结算本局…',
    };
    const label = labels[name] || '正在准备…';
    const text = loader.querySelector('[data-screen-loader-text]');
    if (text) text.textContent = label;
    loader.dataset.screen = name;
    loader.hidden = false;
    loader.classList.remove('is-visible');
    void loader.offsetWidth;
    loader.classList.add('is-visible');
    this.routeLoaderTimer = setTimeout(() => {
      loader.classList.remove('is-visible');
      this.routeLoaderHideTimer = setTimeout(() => {
        loader.hidden = true;
      }, 220);
    }, 620);
  }

  setApp(html) {
    const app = $('#app');
    if (!app) return;
    app.innerHTML = html;
    const screenEl = app.firstElementChild;
    if (screenEl?.classList?.contains('screen')) {
      // 同步盖章（同一次任务内、绘制前生效）：真实切屏=1 播入场，快照刷新=0 零动画。
      screenEl.dataset.enter = this.screenEnterPending ? '1' : '0';
    }
    this.screenEnterPending = false;
  }

  scheduleGameRender(delay = 80) {
    if (this.gameRenderTimer) return;
    this.gameRenderTimer = setTimeout(() => {
      this.gameRenderTimer = null;
      const phase = this.state?.room?.phase;
      // 不校验 screen：loading→game 的首次进场也走这里，由 renderGame 完成切屏。
      if (phase === 'planning' && this.state?.you && !this.state.you.eliminated) {
        this.renderGame();
      }
    }, delay);
  }

  tooltipMotionDuration() {
    const phone = window.matchMedia?.('(orientation: landscape) and (max-height: 680px) and (max-width: 1400px)').matches;
    return phone ? 200 : 160;
  }

  /** 浮层从锚点展开（仅 transform），内容 25ms 错峰淡入。 */
  showTooltipMarkup(anchor, markup, event) {
    const root = $('#tooltip-root');
    if (!root) return;
    clearTimeout(this.tooltipHideTimer);
    this.tooltipHideTimer = null;
    this.tooltipAnim?.animations?.forEach?.((a) => { try { a.cancel(); } catch {} });
    root.innerHTML = markup;
    const tip = root.firstElementChild;
    this.tooltip = tip;
    this.tooltipAnchor = anchor || null;
    if (!tip) return;
    this.positionTooltip(event.clientX, event.clientY);
    const reduced = !this.motionAllows();
    const duration = reduced ? 120 : this.tooltipMotionDuration();
    const anchorRect = anchor?.getBoundingClientRect?.();
    const finalRect = tip.getBoundingClientRect();
    let from = 'scale(.96)';
    if (!reduced && anchorRect && anchorRect.width && finalRect.width) {
      const scale = Math.max(0.3, Math.min(
        anchorRect.width / finalRect.width,
        anchorRect.height / finalRect.height,
        0.92,
      ));
      const dx = (anchorRect.left + anchorRect.width / 2) - (finalRect.left + finalRect.width / 2);
      const dy = (anchorRect.top + anchorRect.height / 2) - (finalRect.top + finalRect.height / 2);
      from = `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${scale.toFixed(3)})`;
    }
    const animations = [];
    if (reduced) {
      animations.push(tip.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing: 'ease-out', fill: 'both' }));
    } else {
      animations.push(tip.animate([
        { transform: from, opacity: 0.55 },
        { transform: 'none', opacity: 1 },
      ], { duration, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both' }));
      [...tip.children].slice(0, 8).forEach((child, index) => {
        animations.push(child.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: 140,
          delay: Math.round(duration * 0.35) + index * 25,
          easing: 'ease-out',
          fill: 'both',
        }));
      });
    }
    this.tooltipAnim = { animations, tip };
    // 展开动画结束后再贴边校正一次，避免入场期间尺寸缩放导致定位偏差。
    clearTimeout(this.tooltipFitTimer);
    this.tooltipFitTimer = setTimeout(() => {
      if (this.tooltip === tip && this.tooltipPoint) this.positionTooltip(this.tooltipPoint.x, this.tooltipPoint.y);
    }, duration + 30);
  }

  hideTooltip({ instant = false } = {}) {
    const root = $('#tooltip-root');
    const tip = this.tooltip;
    if (!root || !tip) {
      if (root) root.innerHTML = '';
      this.tooltip = null;
      this.tooltipAnchor = null;
      return;
    }
    if (instant || this.tooltipHideTimer) {
      if (instant) {
        clearTimeout(this.tooltipHideTimer);
        this.tooltipHideTimer = null;
        root.innerHTML = '';
        this.tooltip = null;
        this.tooltipAnchor = null;
      }
      return;
    }
    const reduced = !this.motionAllows();
    const duration = reduced ? 100 : 120;
    if (reduced) {
      tip.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in', fill: 'both' });
    } else {
      const anchorRect = this.tooltipAnchor?.getBoundingClientRect?.();
      const rect = tip.getBoundingClientRect();
      let to = 'scale(.96)';
      if (anchorRect && anchorRect.width && rect.width) {
        const scale = Math.max(0.3, Math.min(anchorRect.width / rect.width, anchorRect.height / rect.height, 0.92));
        const dx = (anchorRect.left + anchorRect.width / 2) - (rect.left + rect.width / 2);
        const dy = (anchorRect.top + anchorRect.height / 2) - (rect.top + rect.height / 2);
        to = `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${scale.toFixed(3)})`;
      }
      tip.animate([{ transform: 'none', opacity: 1 }, { transform: to, opacity: 0 }], {
        duration, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both',
      });
    }
    this.tooltipHideTimer = setTimeout(() => {
      if (this.tooltip === tip) {
        root.innerHTML = '';
        this.tooltip = null;
        this.tooltipAnchor = null;
      }
      this.tooltipHideTimer = null;
    }, duration + 10);
  }

  showUnitTooltip(target, event) {
    const unitId = target.dataset.tipUnit;
    if (!unitId || !UNIT_BY_ID[unitId]) return;
    const star = Number(target.dataset.tipStar || 1);
    this.showTooltipMarkup(target, unitTipMarkup(unitId, star), event);
  }

  showItemTooltip(target, event) {
    const itemId = target.dataset.tipItem;
    if (!itemId || !ITEM_BY_ID[itemId]) return;
    this.showTooltipMarkup(target, itemTooltipMarkup(itemId), event);
  }

  positionTooltip(x, y) {
    if (!this.tooltip || this.tooltipHideTimer) return;
    this.tooltipPoint = { x, y };
    const pad = 14;
    const rect = this.tooltip.getBoundingClientRect();
    // 用 offset 尺寸（忽略入场 transform）保证首帧就按最终尺寸贴边，不依赖动画结束后的补算。
    const width = this.tooltip.offsetWidth || rect.width;
    const height = this.tooltip.offsetHeight || rect.height;
    let left = x + 18;
    let top = y - 20;
    if (left + width > window.innerWidth - pad) left = x - width - 18;
    if (top + height > window.innerHeight - pad) top = window.innerHeight - height - pad;
    if (top < pad) top = pad;
    if (left < pad) left = pad;
    // 最终夹紧：任何情况下都不超出视口。
    left = Math.min(left, Math.max(pad, window.innerWidth - width - pad));
    top = Math.min(top, Math.max(pad, window.innerHeight - height - pad));
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }

  showToast(message, kind = 'info', duration = 3200) {
    const root = $('#toast-root');
    if (!root) return;
    const now = performance.now();
    if (message === this.lastToast.message && now - this.lastToast.at < 900) return;
    this.lastToast = { message, at: now };
    clearTimeout(this.toastTimer);
    root.innerHTML = `<div class="toast toast-${kind}"><span class="toast-mark">${kind === 'error' ? '!' : kind === 'success' ? '✓' : '✦'}</span><span>${esc(message)}</span></div>`;
    this.toastTimer = setTimeout(() => {
      root.innerHTML = '';
    }, duration);
  }

  showConnectionBanner(message) {
    let el = $('#connection-banner');
    if (!el) return;
    el.hidden = false;
    el.innerHTML = `<span class="conn-dot"></span><span>${esc(message)}</span>`;
  }

  hideConnectionBanner() {
    const el = $('#connection-banner');
    if (el) {
      el.hidden = true;
      el.innerHTML = '';
    }
  }

  showLoading(text = '正在整理草坪…') {
    this.loadingText = text;
    this.renderLoading(text);
  }

  renderLoading(text = '正在整理草坪…') {
    this.setScreen('loading');
    this.setApp(`
      <div class="screen loading-screen">
        <div class="loading-moon"></div>
        <div class="loading-stars">${renderStarsField(30)}</div>
        <div class="loading-card">
          <div class="loading-art"><span class="loading-orbit"></span>${unitArt('sunflower')}<span class="loading-pea">${unitArt('peashooter')}</span></div>
          <div class="loading-spinner"><i></i><i></i><i></i></div>
          <h2>${esc(text)}</h2>
          <p>正在连接草坪网络，请稍候。</p>
          <div class="loading-progress"><i></i></div>
          <button class="button ghost loading-back" data-action="loading-back">返回主界面</button>
        </div>
      </div>
    `);
  }

  networkDisplayUrl() {
    if (!this.networkInfo) return '';
    if (this.net.apiBase && this.net.apiBase !== location.origin) return this.net.apiBase;
    return this.networkInfo.lanUrl || this.networkInfo.localUrl || '';
  }

  // ———————————————————————— 标题画面 ————————————————————————

  renderTitle() {
    this.destroyBattle();
    this.setScreen('title');
    const profile = this.profile;
    const soundIcon = this.sound.enabled ? 'sound' : 'mute';
    this.setApp(`
      <div class="screen title-screen">
        <div class="title-bg">
          <div class="title-sky"></div>
          <div class="title-stars">${renderStarsField(58)}</div>
          <div class="moon"><span></span><i></i></div>
          <div class="cloud cloud-a"></div>
          <div class="cloud cloud-b"></div>
          <div class="title-hills hill-back"></div>
          <div class="title-hills hill-front"></div>
          <div class="title-fence"></div>
          <div class="title-lawn"><i></i><i></i><i></i><i></i></div>
          <div class="firefly f1"></div>
          <div class="firefly f2"></div>
          <div class="firefly f3"></div>
          <div class="firefly f4"></div>
        </div>
        <header class="site-top" data-window-drag>
          <div class="mini-brand"><span class="brand-leaf">🌿</span><b>僵顶之战</b><em>LAWN OF LEGENDS</em></div>
          <div class="site-actions">
            <button class="text-button" data-action="open-codex">${icon('spark')} 图鉴</button>
            <button class="text-button" data-action="open-settings">${icon('settings')} 设置</button>
            <button class="text-button" data-action="open-help">${icon('help')} 玩法</button>
            <button class="text-button" data-action="open-match-history">${icon('history')} 对局记录</button>
            <button class="icon-button" data-action="toggle-sound" title="${this.sound.enabled ? '关闭声音' : '开启声音'}">${icon(soundIcon)}</button>
          </div>
        </header>
        <main class="title-main">
          <section class="title-left">
            <div class="eyebrow"><span class="eyebrow-dot"></span> PLANTS · ZOMBIES · AUTO BATTLE</div>
            <div class="logo-wrap">
              <div class="logo-glow"></div>
              <h1 class="game-logo"><span>僵顶</span><span>之战</span></h1>
              <div class="logo-tagline">种下阵容，守住最后一缕阳光。</div>
            </div>
            <p class="title-intro">来自庭院的弈子们已经就位。带上你的小小英雄，招募、升星、凑羁绊、抢装备，在自动战斗中活到最后。</p>
            <button class="player-chip" data-action="open-profile">
              ${avatarHTML(profile.avatar)}
              <span class="player-chip-copy"><small>你的小小英雄 · ${esc(legendOf(profile.legend).title)}</small><b>${esc(profile.name)}</b></span>
              <span class="player-edit">更换 ${icon('arrow')}</span>
            </button>
            <div class="mode-heading"><span>选择玩法</span><em>SOLO · LAN · STORY</em></div>
            <div class="mode-list">
              <button class="mode-card mode-solo" data-action="open-solo">
                <span class="mode-icon">${unitArt('zomboss')}</span>
                <span class="mode-copy">
                  <span class="mode-kicker">OFFLINE · 1 VS 7</span>
                  <b>人机对战</b>
                  <small>与七位机器人园丁打一场完整的僵顶之战</small>
                </span>
                <span class="mode-arrow">${icon('arrow')}</span>
              </button>
              <button class="mode-card mode-lan" data-action="open-lan">
                <span class="mode-icon mode-glyph">${icon('wifi')}</span>
                <span class="mode-copy">
                  <span class="mode-kicker">LAN · AUTO DISCOVER</span>
                  <b>局域网联机</b>
                  <small>同一 Wi-Fi 下自动发现房间，和朋友开一局</small>
                </span>
                <span class="mode-arrow">${icon('arrow')}</span>
              </button>
              <button class="mode-card mode-ip" data-action="open-ip">
                <span class="mode-icon mode-glyph">${icon('globe')}</span>
                <span class="mode-copy">
                  <span class="mode-kicker">DIRECT · HOST IP</span>
                  <b>填入 IP 联机</b>
                  <small>输入房主的 IP 地址，直接加入对方的草坪</small>
                </span>
                <span class="mode-arrow">${icon('arrow')}</span>
              </button>
              <button class="mode-card mode-campaign" data-action="open-campaign">
                <span class="mode-icon mode-glyph">${icon('book')}</span>
                <span class="mode-copy">
                  <span class="mode-kicker">STORY · 10 LEVELS</span>
                  <b>关卡模式</b>
                  <small>翻开草坪书架，用目标阵容挑战十页故事</small>
                </span>
                <span class="mode-arrow">${icon('arrow')}</span>
              </button>
            </div>
            <div class="title-ribbon-row">
              <button class="campaign-ribbon" data-action="open-campaign">
                <span class="campaign-ribbon-icon">${icon('book')}</span>
                <span class="campaign-ribbon-copy"><small>STORY MODE · 10 LEVELS</small><b>关卡模式 · 草坪书架</b><em>每册十关 · 通关解锁新棋盘与小小英雄</em></span>
                <span class="campaign-ribbon-progress">${this.campaignCompletedCount()}/10 ${icon('arrow')}</span>
              </button>
              <button class="tutorial-ribbon" data-action="open-tutorial">
                <span class="tutorial-ribbon-icon">${icon('play')}</span>
                <span><b>第一次来到草坪？</b><small>用 2 分钟学会招募、升星、装备和野怪回合</small></span>
                <span class="tutorial-ribbon-arrow">${icon('arrow')}</span>
              </button>
              <button class="tutorial-ribbon collab-ribbon" data-action="open-settings-focus" data-focus="collab" title="打开设置中的联动弈子开关">
                <span class="tutorial-ribbon-icon">${icon('users')}</span>
                <span class="collab-ribbon-copy"><b>联动弈子 · 超 30 款</b><small>现有超 30 款联动弈子，可在设置中启用</small></span>
                <span class="tutorial-ribbon-arrow">${icon('arrow')}</span>
              </button>
            </div>
            <div class="title-meta">
              <span>${icon('users')} 8 人混战</span>
              <span>${icon('clock')} 12–18 分钟</span>
              <span>${icon('spark')} 野怪掉装备</span>
              <span>${icon('crown')} 小小英雄</span>
            </div>
          </section>
          <section class="title-right">
            <div class="diorama">
              <div class="diorama-stars">${renderStarsField(22)}</div>
              <div class="diorama-aurora"></div>
              <div class="diorama-moon"></div>
              <div class="diorama-hedge hedge-back"></div>
              <div class="diorama-hedge hedge-front"></div>
              <div class="diorama-house">
                <div class="house-roof"></div>
                <div class="house-body"><span></span><span></span><i></i></div>
                <div class="house-chimney"></div>
              </div>
              <div class="diorama-fence"></div>
              <div class="diorama-lawn">
                <div class="diorama-stripes"></div>
                <div class="diorama-glow"></div>
                <div class="scene-char scene-sunflower">${unitArt('sunflower')}<span class="char-label">阳光</span></div>
                <div class="scene-char scene-pea">${unitArt('repeater')}<span class="char-label">火力</span></div>
                <div class="scene-char scene-zombie">${unitArt('conehead')}<span class="char-label">不速之客</span></div>
                <div class="scene-char scene-chomper">${unitArt('chomper')}</div>
                <div class="scene-projectile"><i></i><i></i><i></i></div>
                <div class="scene-sun s1"></div>
                <div class="scene-sun s2"></div>
                <div class="scene-sun s3"></div>
              </div>
              <div class="diorama-foreground"></div>
              <div class="diorama-motes"><i></i><i></i><i></i><i></i><i></i><i></i></div>
              <div class="diorama-badge">
                <span>GARDEN CHAMPIONSHIP</span>
                <b>第 8 赛季</b>
                <small>“阳光充足，脑子紧缺。”</small>
              </div>
            </div>
            <div class="network-ribbon" data-network-ribbon>
              <span class="ribbon-icon">${icon('wifi')}</span>
              <span class="ribbon-copy">
                <small>本机联机地址</small>
                <b data-local-url>${this.networkInfo?.lanUrl ? esc(this.networkInfo.lanUrl.replace('http://', '')) : '正在获取…'}</b>
              </span>
              <button class="mini-icon" data-action="copy-local-url" title="复制地址">${icon('copy')}</button>
            </div>
          </section>
        </main>
        <footer class="title-footer">
          <span>🌻 非官方同人作品 · 以《植物大战僵尸》角色为灵感的自走棋</span>
          <span>服务器已就绪 · 本地联机无需互联网</span>
          <span class="publisher-line">发行者 · 天晓</span>
        </footer>
      </div>
    `);
    this.hideTooltip();
  }

  refreshTitleNetwork() {
    if (this.screen !== 'title') return;
    const el = $('[data-local-url]');
    if (!el) return;
    const raw = this.networkInfo?.lanUrl || this.networkInfo?.localUrl || '';
    el.textContent = raw ? raw.replace('http://', '') : '仅本机可访问';
  }

  // ———————————————————————— 网络/联机界面 ————————————————————————

  /** 动效可用：系统 Reduce Motion 或性能档关闭位移/缩放。 */
  motionAllows() {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    return document.body.dataset.motionQuality !== 'performance';
  }

  /** 弹窗/面板类过渡时长：桌面 240ms，手机 330ms（规范：桌面为手机 2/3）。 */
  modalMotionDuration() {
    const phone = window.matchMedia?.('(orientation: landscape) and (max-height: 680px) and (max-width: 1400px)').matches;
    return phone ? 330 : 240;
  }

  /** 拖拽跟手 ghost：复用弈子立绘节点，不新增美术。 */
  startDragGhost(token, event) {
    this.removeDragGhost();
    const art = token?.querySelector('.token-art');
    if (!art) return;
    const rect = token.getBoundingClientRect();
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';
    ghost.style.width = `${Math.round(Math.min(72, Math.max(42, rect.width)))}px`;
    ghost.style.height = `${Math.round(Math.min(72, Math.max(42, rect.height)))}px`;
    ghost.style.left = `${Math.round(event.clientX || 0)}px`;
    ghost.style.top = `${Math.round(event.clientY || 0)}px`;
    const inner = document.createElement('div');
    inner.className = 'drag-ghost-inner';
    inner.appendChild(art.cloneNode(true));
    ghost.appendChild(inner);
    document.body.appendChild(ghost);
    this.dragGhost = ghost;
    this.dragGhostEl = ghost;
    // 隐藏原生拖拽缩略图，只保留自定义 ghost。
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 1; canvas.height = 1;
      const img = new Image();
      img.src = canvas.toDataURL();
      event.dataTransfer?.setDragImage?.(canvas, 0, 0);
    } catch { /* ignore */ }
  }

  moveDragGhost(event) {
    if (!this.dragGhost) return;
    this.dragGhost.style.left = `${Math.round(event.clientX || 0)}px`;
    this.dragGhost.style.top = `${Math.round(event.clientY || 0)}px`;
  }

  removeDragGhost() {
    this.dragGhost?.remove();
    this.dragGhost = null;
  }

  /** 记录所有棋盘/备战席弈子 token 的视口矩形（按 uid 归属，FLIP 起点）。 */
  captureTokenRects() {
    const map = new Map();
    $$('.game-screen .unit-token[data-area]').forEach((el) => {
      const key = el.dataset.uid || `${el.dataset.area}:${el.dataset.index}`;
      if (!key) return;
      const rect = el.getBoundingClientRect();
      map.set(key, { left: rect.left, top: rect.top });
    });
    return map;
  }

  /**
   * 落子/换位 FLIP：同一弈子从旧格滑到新格，换位弈子同步让位。
   * 与 token 自身的 3D 透视基础变换组合（旧位变换 + 基础变换 → 基础变换），仅动 transform。
   */
  animateTokenReflow(prevRects) {
    if (!this.motionAllows() || !prevRects?.size) return;
    $$('.game-screen .unit-token[data-area]').forEach((el) => {
      const key = el.dataset.uid || `${el.dataset.area}:${el.dataset.index}`;
      const prev = key ? prevRects.get(key) : null;
      if (!prev) return;
      const rect = el.getBoundingClientRect();
      const dx = prev.left - rect.left;
      const dy = prev.top - rect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      const base = getComputedStyle(el).transform;
      const baseTransform = base && base !== 'none' ? base : 'none';
      const from = `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(0.96)${baseTransform === 'none' ? '' : ` ${baseTransform}`}`;
      const to = baseTransform;
      el.classList.add('is-flip-moving');
      const anim = el.animate([
        { transform: from },
        { transform: to },
      ], { duration: 260, easing: 'cubic-bezier(.2,.72,.35,1)' });
      const done = () => el.classList.remove('is-flip-moving');
      anim.onfinish = done;
      anim.oncancel = done;
      setTimeout(done, 320);
    });
  }

  /** 记录一组行的视口矩形（FLIP 起点），按 data-player-id 归属。 */
  captureRowRects(selector, keyAttr = 'data-player-id') {
    const map = new Map();
    $$(selector).forEach((el) => {
      const key = keyAttr ? el.getAttribute(keyAttr) : null;
      if (!key) return;
      const rect = el.getBoundingClientRect();
      const rankEl = el.querySelector('.standing-rank, .result-rank');
      map.set(key, { left: rect.left, top: rect.top, rank: rankEl ? rankEl.textContent.trim() : '' });
    });
    return map;
  }

  /**
   * 列表重排（FLIP）：已有行从旧坐标 transform 滑到新坐标；新行做 25ms 错峰入场。
   * 仅动 transform/opacity；Reduce Motion/性能档直接到位。
   */
  animateRowReflow(selector, prevRects, { duration = 320, enter = true, stagger = 25 } = {}) {
    if (!this.motionAllows()) return;
    let index = 0;
    $$(selector).forEach((el) => {
      const key = el.getAttribute('data-player-id');
      const prev = key && prevRects ? prevRects.get(key) : null;
      if (!prev) {
        if (!enter) return;
        const anim = el.animate([
          { transform: 'translateY(10px)', opacity: 0 },
          { transform: 'none', opacity: 1 },
        ], { duration: 240, delay: Math.min(index, 8) * stagger, easing: 'ease-out', fill: 'both' });
        anim.onfinish = () => { try { anim.cancel(); } catch {} };
        index += 1;
        return;
      }
      // 名次数字变化强调：同一文本节点做轻微缩放脉冲（不复制节点、不改字号）。
      const rankEl = el.querySelector('.standing-rank, .result-rank');
      const rankNow = rankEl ? rankEl.textContent.trim() : '';
      if (rankEl && prev.rank && rankNow && prev.rank !== rankNow) {
        rankEl.animate([
          { transform: 'scale(1)' },
          { transform: 'scale(1.24)', offset: 0.35 },
          { transform: 'scale(1)' },
        ], { duration: 220, easing: 'ease-out' });
      }
      const rect = el.getBoundingClientRect();
      const dx = prev.left - rect.left;
      const dy = prev.top - rect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) { index += 1; return; }
      // 无 delay，不需要 fill：动画结束自动回到真实布局，避免残留 transform。
      el.animate([
        { transform: `translate(${Math.round(dx)}px, ${Math.round(dy)}px)` },
        { transform: 'none' },
      ], { duration, easing: 'ease-in-out' });
      index += 1;
    });
  }

  /** 面板相对触发元素的原点变换（仅 transform，避免触发布局）。 */
  modalOriginTransform(panelRect, triggerRect) {
    if (!panelRect || !triggerRect || !triggerRect.width || !triggerRect.height) return null;
    const scale = Math.max(0.12, Math.min(
      panelRect.width / triggerRect.width,
      panelRect.height / triggerRect.height,
      1,
    ));
    const dx = (triggerRect.left + triggerRect.width / 2) - (panelRect.left + panelRect.width / 2);
    const dy = (triggerRect.top + triggerRect.height / 2) - (panelRect.top + panelRect.height / 2);
    return `translate(${Math.round(dx)}px, ${Math.round(dy)}px) scale(${scale.toFixed(3)})`;
  }

  openModal(content, className = '') {
    const root = $('#modal-root');
    if (!root) return;
    // 记录触发元素：优先 activeElement，其次最近一次点击的控件（JS .click() 不移动焦点）。
    const active = document.activeElement;
    const freshClick = this.lastActionTarget
      && (!this.lastActionTime || performance.now() - this.lastActionTime < 900)
      && !root.contains(this.lastActionTarget)
      ? this.lastActionTarget
      : null;
    const trigger = (!this.modal && active instanceof HTMLElement && active !== document.body && !root.contains(active))
      ? active
      : (freshClick || this.modalTrigger);
    this.modalTrigger = trigger && !root.contains(trigger) ? trigger : null;
    const triggerRect = trigger?.getBoundingClientRect?.();
    this.modalClosing = false;
    this.modalAnim?.animations?.forEach?.((a) => { try { a.cancel(); } catch {} });
    if (root.querySelector('.modal-panel')) {
      // 嵌套/切换弹窗：旧面板仍在，直接替换内容，避免闪现空白。
    }
    root.innerHTML = `
      <div class="modal-backdrop ${className}" data-modal-backdrop>
        <div class="modal-panel" role="dialog" aria-modal="true">
          ${content}
        </div>
      </div>
    `;
    document.body.classList.add('modal-open');
    const toastRoot = $('#toast-root');
    if (toastRoot) toastRoot.replaceChildren();
    const panel = root.querySelector('.modal-panel');
    const backdrop = root.querySelector('.modal-backdrop');
    const reduced = !this.motionAllows();
    const duration = this.modalMotionDuration();
    this.modalAnim = null;
    if (panel) {
      const animations = [];
      if (reduced) {
        animations.push(panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out', fill: 'both' }));
        if (backdrop) animations.push(backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out', fill: 'both' }));
      } else {
        const from = this.modalOriginTransform(panel.getBoundingClientRect(), triggerRect);
        if (from) {
          animations.push(panel.animate([
            { transform: from, opacity: 1 },
            { transform: 'none', opacity: 1 },
          ], { duration, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both' }));
        } else {
          animations.push(panel.animate([
            { transform: 'scale(.965)', opacity: 0 },
            { transform: 'none', opacity: 1 },
          ], { duration, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both' }));
        }
        const contentDelay = Math.round(duration * 0.45);
        [...panel.children].slice(0, 6).forEach((child, index) => {
          animations.push(child.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: 180, delay: contentDelay + index * 25, easing: 'ease-out', fill: 'both',
          }));
        });
        if (backdrop) animations.push(backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: Math.round(duration * 0.7), easing: 'ease-out', fill: 'both' }));
      }
      this.modalAnim = { animations, panel, duration };
    }
    // 打开后焦点进入弹窗标题或首个控件（规范：新状态打开时焦点移入）。
    setTimeout(() => {
      if (!root.querySelector('.modal-panel')) return;
      const input = root.querySelector('.modal-panel input:not([type="checkbox"]):not([type="range"])');
      if (input) {
        input.focus();
        input.select?.();
        return;
      }
      const first = root.querySelector('.modal-panel button, .modal-panel [tabindex], .modal-panel a[href]');
      first?.focus?.({ preventScroll: true });
    }, reduced ? 20 : Math.round(duration * 0.5));
  }

  closeModal({ instant = false } = {}) {
    const root = $('#modal-root');
    if (!root) return;
    const panel = root.querySelector('.modal-panel');
    const backdrop = root.querySelector('.modal-backdrop');
    const restore = this.modalTrigger;
    const originTransform = panel ? (() => {
      const rect = panel.getBoundingClientRect();
      const triggerRect = restore?.getBoundingClientRect?.();
      return this.modalOriginTransform(rect, triggerRect);
    })() : null;
    const finish = () => {
      // 若动画期间又打开了新弹窗，不要清掉新内容。
      if (panel && root.querySelector('.modal-panel') !== panel) return;
      root.innerHTML = '';
      document.body.classList.remove('modal-open');
      this.modal = null;
      this.modalData = {};
      this.modalClosing = false;
      this.modalAnim = null;
      restore?.focus?.({ preventScroll: true });
      this.modalTrigger = null;
    };
    if (this.modalClosing) return;
    this.modalClosing = true;
    const reduced = !this.motionAllows();
    if (instant || !panel || !this.modalAnim) {
      if (!instant && panel && reduced) {
        const animations = [panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-in', fill: 'both' })];
        if (backdrop) animations.push(backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, easing: 'ease-in', fill: 'both' }));
        setTimeout(finish, 160);
        return;
      }
      finish();
      return;
    }
    const duration = reduced ? 150 : Math.round(this.modalMotionDuration() * 0.85);
    const animations = [];
    if (reduced || !originTransform) {
      animations.push(panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in', fill: 'both' }));
    } else {
      animations.push(panel.animate([
        { transform: 'none', opacity: 1 },
        { transform: originTransform, opacity: 0.85 },
      ], { duration, easing: 'cubic-bezier(.32,.72,0,1)', fill: 'both' }));
    }
    if (backdrop) animations.push(backdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration, easing: 'ease-in', fill: 'both' }));
    setTimeout(finish, duration + 20);
  }

  // ——— 界面复制锁定 ———

  isEditableTarget(target) {
    return Boolean(target?.closest?.('input, textarea, select, [contenteditable="true"], .allow-select'));
  }

  handleUiSelect(event) {
    if (this.isEditableTarget(event.target)) return;
    event.preventDefault();
  }

  handleUiCopy(event) {
    if (this.isEditableTarget(event.target)) return;
    event.preventDefault();
  }

  // ——— 对局结算快照与对局记录 ———

  captureMatchSummary() {
    const guard = this.state?.room ? `${this.state.room.id}:${this.state.room.round}` : null;
    if (!guard || this.lastSummaryGuard === guard) return;
    const match = buildMatchSummary(this.state, this.mode);
    if (!match) return;
    this.lastSummaryGuard = guard;
    this.lastMatchSummary = match;
    const list = loadMatchHistory().filter((entry) => entry.id !== match.id);
    list.unshift(match);
    saveMatchHistory(list);
  }

  openMatchHistory() {
    this.modal = 'match-history';
    this.modalData = {};
    this.renderMatchHistoryModal();
  }

  renderMatchHistoryModal() {
    const list = loadMatchHistory();
    const rows = list
      .map((match, index) => {
        const self = match.players.find((p) => p.id === match.selfId);
        const winner = [...match.players].sort((a, b) => (a.placement || 99) - (b.placement || 99))[0];
        const placement = self?.placement ? `#${self.placement}` : '—';
        const when = new Date(match.savedAt).toLocaleString('zh-CN', {
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        });
        const modeLabel = MATCH_MODE_LABELS[match.mode] || '对局';
        const difficultyLabel = match.difficulty ? DIFFICULTIES[match.difficulty]?.label || '' : '';
        return `
          <button class="history-row ${index === 0 ? 'is-latest' : ''}" data-action="history-open" data-history-id="${esc(match.id)}">
            <span class="history-when">${esc(when)}</span>
            <span class="history-mode">${esc(modeLabel)}${difficultyLabel ? ` · ${esc(difficultyLabel)}` : ''}</span>
            <span class="history-place">${placement}</span>
            <span class="history-meta">${self ? `${esc(self.name)} · ${esc(legendOf(self.legend).name)}` : '—'}</span>
            <span class="history-winner">${icon('crown')} ${esc(winner?.name || '—')}</span>
            <span class="history-arrow">${icon('arrow')}</span>
          </button>
        `;
      })
      .join('');
    const body = list.length
      ? `<div class="history-list">${rows}</div>
         <div class="history-foot">
           <span>本地保存最近 ${MATCH_HISTORY_LIMIT} 场 · 仅保存在这台设备上</span>
           <button class="button small ghost danger-text" data-action="history-clear">清空记录</button>
         </div>`
      : `<div class="history-empty">
           <span class="history-empty-icon">${icon('history')}</span>
           <p>还没有对局记录。</p>
           <small>完成一局人机或联机后，这里会自动保存最近 ${MATCH_HISTORY_LIMIT} 场的结算快照，随时回看所有玩家的弈子与羁绊。</small>
         </div>`;
    this.openModal(
      `
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">MATCH ARCHIVE</div>
      <h2 class="modal-title">对局记录</h2>
      <p class="modal-copy">回看最近对局的最终阵容与羁绊，点击任意一场查看完整结算页面。</p>
      ${body}
      `,
      'modal-wide history-modal',
    );
  }

  openMatchSummary(match) {
    if (!match?.players?.length) return;
    this.modal = 'match-summary';
    this.summaryMatch = match;
    this.summaryPlayerId =
      match.players.find((p) => p.id === match.selfId)?.id || match.players[0].id;
    this.renderMatchSummaryModal();
  }

  renderMatchSummaryModal() {
    const match = this.summaryMatch;
    if (!match) return;
    const players = [...match.players].sort(
      (a, b) => (a.placement || 99) - (b.placement || 99) || b.hp - a.hp,
    );
    const selected =
      players.find((p) => p.id === this.summaryPlayerId) || players[0];
    const playerRows = players
      .map(
        (p) => `
        <button class="summary-player-row ${p.id === selected?.id ? 'is-selected' : ''} ${p.id === match.selfId ? 'is-self' : ''} ${p.placement === 1 ? 'is-winner' : ''}" data-action="summary-select" data-player-id="${esc(p.id)}">
          <span class="summary-rank">${p.placement || '-'}</span>
          ${avatarHTML(p.avatar, 'small-avatar')}
          <span class="summary-player-copy">
            <span class="summary-player-name">${esc(p.name)}${p.id === match.selfId ? '<em>你</em>' : ''}${p.isBot ? '<em class="bot-tag">BOT</em>' : ''}</span>
            <span class="summary-player-meta">${esc(legendOf(p.legend).name)} · Lv.${p.level}</span>
          </span>
          <span class="summary-player-hp">${p.hp} HP</span>
        </button>
      `,
      )
      .join('');
    const units = selected?.units || [];
    const split = BOARD_CELLS / 2;
    const front = units.filter((u) => (u.cell ?? 0) < split).sort((a, b) => a.cell - b.cell);
    const back = units.filter((u) => (u.cell ?? 0) >= split).sort((a, b) => a.cell - b.cell);
    const unitCard = (u) => {
      const def = ALL_UNIT_BY_ID[u.unitId];
      if (!def) return '';
      const hint = unitRowHint(def);
      const itemPips = (u.items || [])
        .map((id) => `<i data-tip-item="${id}" style="--item-color:${ITEM_BY_ID[id]?.color || '#aaa'}">${itemArt(id)}</i>`)
        .join('');
      return `
        <div class="summary-unit" style="--cost:${COST_COLORS[def.cost] || '#aaa'}">
          <span class="summary-unit-cost">${def.cost}</span>
          <div class="summary-unit-art">${unitArt(def.id)}</div>
          <span class="summary-unit-stars">${'★'.repeat(u.star || 1)}</span>
          <b class="summary-unit-name">${esc(def.name)}</b>
          ${itemPips ? `<span class="summary-unit-items">${itemPips}</span>` : ''}
          ${hint ? `<span class="row-hint-chip ${hint.row}" title="${esc(hint.tip)}">${hint.label}</span>` : ''}
        </div>
      `;
    };
    const groups = [
      ['前排 · 第 1–2 排', front],
      ['后排 · 第 3–4 排', back],
    ]
      .filter(([, list]) => list.length)
      .map(
        ([label, list]) => `
        <div class="summary-row-group">
          <span class="summary-group-label">${label} <em>${list.length}</em></span>
          <div class="summary-units">${list.map(unitCard).join('')}</div>
        </div>
      `,
      )
      .join('') || '<p class="summary-empty-board">该玩家的草坪已经清空。</p>';
    const traitRows = (selected?.traits || [])
      .map(
        (t) => `
        <div class="summary-trait" style="--trait-color:${esc(t.color || '#9eb58e')}">
          <span class="summary-trait-icon">${esc(t.icon || traitIcon(t.id))}</span>
          <b>${esc(t.name || traitName(t.id))}</b>
          <span class="summary-trait-count">×${t.count}</span>
          ${t.tier ? `<em>阶段 ${t.tier}</em>` : ''}
          ${t.text ? `<p>${esc(t.text)}</p>` : ''}
        </div>
      `,
      )
      .join('') || '<p class="summary-empty-traits">没有激活的羁绊。</p>';
    const when = new Date(match.savedAt).toLocaleString('zh-CN', {
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    this.openModal(
      `
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">MATCH SETTLEMENT · ${esc(match.roundLabel || '')} · ${esc(MATCH_MODE_LABELS[match.mode] || '对局')}</div>
      <h2 class="modal-title">对局结算 <small>${esc(when)}</small></h2>
      <div class="summary-layout">
        <aside class="summary-players">
          <div class="summary-players-head"><span>最终排名</span><span>${esc(match.roundLabel || '')}</span></div>
          <div class="summary-player-list">${playerRows}</div>
        </aside>
        <section class="summary-detail">
          <div class="summary-detail-head">
            ${avatarHTML(selected?.avatar)}
            <div>
              <b>${esc(selected?.name || '—')}</b>
              <small>${esc(legendOf(selected?.legend).name)} · ${selected?.placement ? `第 ${selected.placement} 名` : '无排名'} · ${selected?.hp ?? 0} HP · ${selected?.wins || 0} 胜</small>
            </div>
          </div>
          ${groups}
          <div class="summary-detail-section-label">激活羁绊 <span>${selected?.traits?.length || 0} 个</span></div>
          <div class="summary-traits">${traitRows}</div>
        </section>
      </div>
      <div class="modal-actions">
        ${this.modalData?.fromHistory ? `<button class="button ghost" data-action="open-match-history">${icon('arrow')} 返回对局记录</button>` : ''}
        <button class="button ghost" data-action="close-modal">关闭</button>
      </div>
      `,
      'modal-wide match-summary-modal',
    );
  }

  openProfileModal() {
    this.modal = 'profile';
    const currentLegend = normalizeLegend(this.profile.legend);
    const legends = LEGEND_IDS.map((id) => LEGENDS[id])
      .map((legend) => {
        const unlocked = this.settings.unlockedLegends.includes(legend.id);
        return `
          <button class="legend-choice ${legend.id === currentLegend ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}" style="--legend-color:${legend.color}" data-action="select-legend" data-legend="${legend.id}" aria-disabled="${unlocked ? 'false' : 'true'}">
            <span class="legend-choice-art">${avatarArt(legend.avatar)}</span>
            <span class="legend-choice-copy">
              <small>${esc(legend.title)}</small>
              <b>${esc(legend.name)}</b>
              <em>${esc(unlocked ? legend.quote : legend.campaignReward || '完成关卡后解锁')}</em>
            </span>
            <span class="legend-choice-check">${unlocked ? (legend.id === currentLegend ? icon('check') : '') : icon('lock')}</span>
          </button>
        `;
      })
      .join('');
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">TACTICIAN PROFILE</div>
      <h2 class="modal-title">小小英雄档案</h2>
      <p class="modal-copy">取一个让僵尸记住的名字，再选择陪你上棋盘的小小英雄。戴夫与僵王博士初始可用，潘妮和阳光小葵可通过关卡模式解锁。</p>
      <label class="field-label" for="profile-name">指挥官名字</label>
      <input id="profile-name" class="text-input" maxlength="14" value="${esc(this.profile.name)}" placeholder="例如：戴夫的门徒" />
      <label class="field-label">选择小小英雄</label>
      <div class="legend-choice-grid">${legends}</div>
      <div class="legend-locked-note">${icon('lock')} 上锁的小小英雄需要完成《草坪试炼》对应关卡。</div>
      <div class="modal-actions">
        <button class="button ghost" data-action="close-modal">取消</button>
        <button class="button primary" data-action="save-profile">${icon('check')} 保存</button>
      </div>
    `);
  }

  saveNicknameFromSettings() {
    const input = $('#settings-name');
    const raw = String(input?.value ?? '').trim().replace(/\s+/g, ' ');
    if (!raw) {
      this.showToast('昵称不能为空，请输入 1–14 个字符。', 'info', 2800);
      input?.focus();
      return;
    }
    const name = raw.slice(0, 14);
    this.profile = { ...this.profile, name };
    this.saveProfile();
    if (input) input.value = name;
    this.syncNicknameToRoom(name);
    if (this.screen === 'title') {
      const titleName = $('.player-chip-copy b');
      if (titleName) titleName.textContent = name;
    }
    this.showToast(`昵称已保存为「${name}」，同房间玩家会立即看到。`, 'success', 3200);
  }

  syncNicknameToRoom(name) {
    if (!this.state?.you || !this.net?.token) return;
    if (name === this.state.you.name) return;
    this.sendAction({ type: 'setName', name }).then((result) => {
      if (result?.ok && result.name && result.name !== this.profile.name) {
        this.profile = { ...this.profile, name: result.name };
        this.saveProfile();
        const field = $('#settings-name');
        if (field) field.value = result.name;
      }
    });
  }

  saveProfileFromModal() {
    const name = $('#profile-name')?.value?.trim().slice(0, 14) || this.profile.name;
    const selected = $('.legend-choice.is-selected');
    const legend = normalizeLegend(selected?.dataset.legend || this.profile.legend);
    this.profile = { name, legend, avatar: legendOf(legend).avatar };
    this.saveProfile();
    this.syncNicknameToRoom(name);
    this.closeModal();
    if (this.profileReturn === 'solo') {
      this.profileReturn = null;
      this.openSoloModal();
    } else {
      this.profileReturn = null;
      this.renderTitle();
    }
    this.showToast(`名片已更新，${legendOf(legend).name} 会陪你上棋盘。`, 'success');
  }

  openSoloModal() {
    this.modal = 'solo';
    const diff = DIFFICULTIES[this.difficulty] || DIFFICULTIES.normal;
    const cards = Object.values(DIFFICULTIES)
      .map(
        (d) => `
        <button class="difficulty-card ${d.id === this.difficulty ? 'is-selected' : ''}" style="--diff:${d.color}" data-action="select-difficulty" data-difficulty="${d.id}">
          <span class="difficulty-badge">${d.label}</span>
          <b>${esc(d.name)}</b>
          <p>${esc(d.desc)}</p>
          <span class="diff-check">${d.id === this.difficulty ? icon('check') : ''}</span>
        </button>
      `,
      )
      .join('');
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">SOLO MATCH</div>
      <h2 class="modal-title">人机对战</h2>
      <p class="modal-copy">你与七位机器人园丁同场竞技。开局与每阶段末会迎来野怪回合，清剿僵尸潮可以获得战利品。购买弈子、凑出羁绊，活到最后一轮。</p>
      <div class="modal-player">
        ${avatarHTML(this.profile.avatar)}
        <div><small>小小英雄 · ${esc(legendOf(this.profile.legend).title)}</small><b>${esc(this.profile.name)}</b></div>
        <button class="link-button" data-action="open-profile" data-return="solo">更换</button>
      </div>
      <div class="difficulty-grid">${cards}</div>
      <div class="modal-actions">
        <button class="button ghost" data-action="close-modal">先不种</button>
        <button class="button primary big" data-action="start-solo">${unitArt('peashooter')}<span>开始对局</span></button>
      </div>
    `);
  }

  async openLanModal() {
    this.modal = 'lan';
    this.modalData = { loading: true, error: '', rooms: null };
    this.renderLanModal();
    try {
      const data = await this.net.discoverLan();
      this.modalData = { loading: false, error: '', ...data };
      this.renderLanModal();
    } catch (error) {
      this.modalData = { loading: false, error: error.message, rooms: [] };
      this.renderLanModal();
    }
  }

  renderLanModal() {
    if (this.modal !== 'lan') return;
    const data = this.modalData;
    const roomCards = data.loading
      ? `<div class="modal-loading"><span class="spinner"></span>正在扫描同一 Wi-Fi 下的草坪…</div>`
      : data.error
        ? `<div class="inline-error">${icon('wifi')}<span>${esc(data.error)}</span></div>`
        : data.rooms?.length
          ? data.rooms
              .map((entry) => {
                const base = entry.source === 'local' ? location.origin : entry.url;
                return `
                  <div class="room-list-card">
                    <div class="room-avatar">${unitArt(entry.room.hostName?.includes('僵尸') ? 'zomboss' : 'sunflower')}</div>
                    <div class="room-list-copy">
                      <b>${esc(entry.room.name)}</b>
                      <span>${esc(entry.room.hostName)} · ${entry.room.humanCount}/${entry.room.maxPlayers} 位园丁${entry.room.fillBots ? ' · 机器人补位' : ''}</span>
                      <small>${entry.source === 'local' ? '本机房间' : esc(entry.address)}:${entry.port}</small>
                    </div>
                    <button class="button small primary" data-action="join-room" data-room-id="${esc(entry.room.id)}" data-base="${esc(base)}">加入</button>
                  </div>
                `;
              })
              .join('')
          : `<div class="empty-rooms">${icon('users')}<b>还没有开着的房间</b><span>创建一个，等朋友来敲门。</span></div>`;
    const localUrl = this.networkInfo?.lanUrl?.replace('http://', '') || '本机地址获取中…';
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">LAN PARTY</div>
      <h2 class="modal-title">局域网联机</h2>
      <p class="modal-copy">同一 Wi-Fi 下，运行本游戏的两台电脑会自动发现彼此。也可以直接在浏览器里打开房主地址。</p>
      <div class="lan-address">
        <span class="ribbon-icon">${icon('wifi')}</span>
        <span><small>你的局域网地址</small><b>${esc(localUrl)}</b></span>
        <button class="mini-icon" data-action="copy-local-url">${icon('copy')}</button>
      </div>
      <div class="section-row">
        <h3>发现的房间</h3>
        <button class="text-button tiny" data-action="refresh-lan">${icon('refresh')} 刷新</button>
      </div>
      <div class="room-list">${roomCards}</div>
      <div class="divider-label"><span>或者创建你的草坪</span></div>
      <label class="field-label" for="lan-room-name">房间名</label>
      <input id="lan-room-name" class="text-input" maxlength="26" value="${esc(this.profile.name)}的草坪" />
      <div class="modal-actions">
        <button class="button ghost" data-action="open-ip">用 IP 加入</button>
        <button class="button primary" data-action="create-room">${icon('plus')} 创建房间</button>
      </div>
    `, 'modal-wide');
  }

  openIpModal(prefill = '') {
    this.modal = 'ip';
    let lastIp = prefill;
    if (!lastIp) {
      try {
        lastIp = localStorage.getItem('jiangding_last_ip');
      } catch {
        lastIp = '';
      }
    }
    lastIp = lastIp || '192.168.1.8:3000';
    this.modalData = { ipError: '', rooms: null, base: '', loading: false, query: lastIp };
    this.renderIpModal();
  }

  renderIpModal() {
    if (this.modal !== 'ip') return;
    const data = this.modalData;
    const rooms = data.loading
      ? `<div class="modal-loading"><span class="spinner"></span>正在敲门…</div>`
      : data.rooms
        ? data.rooms.length
          ? data.rooms
              .map(
                (room) => `
                <div class="room-list-card">
                  <div class="room-avatar">${unitArt(room.hostName?.includes('僵尸') ? 'zomboss' : 'sunflower')}</div>
                  <div class="room-list-copy">
                    <b>${esc(room.name)}</b>
                    <span>${esc(room.hostName)} · ${room.humanCount}/${room.maxPlayers} 位园丁${room.fillBots ? ' · 机器人补位' : ''}</span>
                    <small>房间码 ${esc(room.id)}</small>
                  </div>
                  <button class="button small primary" data-action="join-room" data-room-id="${esc(room.id)}" data-base="${esc(data.base)}">加入</button>
                </div>
              `,
              )
              .join('')
          : `<div class="empty-rooms">${icon('lock')}<b>主机在线，但没有开放房间</b><span>请让房主先创建房间，再来输入 IP。</span></div>`
        : '';
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">DIRECT CONNECT</div>
      <h2 class="modal-title">填入 IP 联机</h2>
      <p class="modal-copy">输入房主启动游戏时显示的局域网地址。房主需要先创建房间。默认端口 3000，也可以带上端口。</p>
      <label class="field-label" for="ip-address">房主 IP 地址</label>
      <div class="input-with-icon">
        ${icon('globe')}
        <input id="ip-address" class="text-input" value="${esc(data.query || '')}" placeholder="例如 192.168.1.8:3000" autocomplete="off" />
      </div>
      <p class="field-help">提示：房主可在标题页右下角找到自己的联机地址。</p>
      ${data.ipError ? `<div class="inline-error">${icon('wifi')}<span>${esc(data.ipError)}</span></div>` : ''}
      <div class="modal-actions">
        <button class="button ghost" data-action="open-lan">${icon('wifi')} 扫描局域网</button>
        <button class="button primary" data-action="connect-ip" ${data.loading ? 'disabled' : ''}>${data.loading ? '<span class="spinner small"></span> 连接中' : `${icon('arrow')} 连接`}</button>
      </div>
      <div id="ip-rooms">${rooms}</div>
      <div class="ip-tip"><b>还是连不上？</b><span>确认房主已经启动服务器、两台设备在同一网络，并允许 Windows 防火墙放行 3000 端口。</span></div>
    `);
  }

  async connectToIp() {
    const input = $('#ip-address');
    const raw = input?.value?.trim();
    if (!raw) {
      this.showToast('请输入房主的 IP 地址', 'error');
      return;
    }
    let base;
    try {
      base = normalizeBase(raw);
    } catch (error) {
      this.modalData.ipError = error.message;
      this.renderIpModal();
      return;
    }
    try {
      localStorage.setItem('jiangding_last_ip', raw);
    } catch {
      // ignore
    }
    this.modalData = { ...this.modalData, loading: true, ipError: '', rooms: null, base, query: raw };
    this.renderIpModal();
    try {
      const data = await this.net.listRoomsOn(base);
      this.modalData = { loading: false, ipError: '', rooms: data.rooms || [], base, query: raw };
      this.renderIpModal();
      this.sound.click();
    } catch (error) {
      this.modalData = {
        loading: false,
        ipError: `${error.message}。确认地址、端口、防火墙和房主是否已创建房间。`,
        rooms: [],
        base,
        query: raw,
      };
      this.renderIpModal();
    }
  }

  async refreshLan() {
    if (this.modal === 'lan') {
      this.modalData = { ...this.modalData, loading: true, error: '' };
      this.renderLanModal();
      try {
        const data = await this.net.discoverLan();
        this.modalData = { loading: false, error: '', ...data };
      } catch (error) {
        this.modalData = { loading: false, error: error.message, rooms: [] };
      }
      this.renderLanModal();
    }
  }

  async createNetworkRoom() {
    const name = $('#lan-room-name')?.value?.trim() || `${this.profile.name}的草坪`;
    const button = $('[data-action="create-room"]');
    if (button) {
      button.disabled = true;
      button.innerHTML = `<span class="spinner small"></span> 创建中`;
    }
    try {
      await this.net.createRoom({
        playerName: this.profile.name,
        avatar: this.profile.avatar,
        legend: this.profile.legend,
        roomName: name,
        collabEnabled: this.settings.collabEnabled,
      });
      this.mode = 'network';
      this.closeModal();
      this.saveSession();
      this.showLoading('正在铺设你的草坪…');
    } catch (error) {
      if (button) {
        button.disabled = false;
        button.innerHTML = `${icon('plus')} 创建房间`;
      }
      this.showToast(error.message, 'error');
      this.sound.error();
    }
  }

  async joinRoom(base, roomId) {
    if (this.actionLock) return;
    this.actionLock = true;
    const buttons = $$('[data-action="join-room"]');
    buttons.forEach((b) => {
      if (b.dataset.roomId === roomId) {
        b.disabled = true;
        b.innerHTML = '<span class="spinner small"></span> 加入中';
      }
    });
    try {
      await this.net.joinRoom({
        base,
        roomId,
        playerName: this.profile.name,
        avatar: this.profile.avatar,
        legend: this.profile.legend,
        collabEnabled: this.settings.collabEnabled,
      });
      this.mode = 'network';
      this.closeModal();
      this.saveSession();
      this.showLoading('正在进入朋友的草坪…');
    } catch (error) {
      this.showToast(error.message, 'error');
      this.sound.error();
      buttons.forEach((b) => {
        if (b.dataset.roomId === roomId) {
          b.disabled = false;
          b.textContent = '加入';
        }
      });
    } finally {
      this.actionLock = false;
    }
  }

  async startTutorial() {
    if (this.state) {
      this.showToast('实战教程需要从标题页开始；当前对局不会被打断。', 'info');
      this.closeModal();
      return;
    }
    this.closeModal();
    this.difficulty = 'sprout';
    this.mode = 'solo';
    this.tutorial = { active: true, step: 0 };
    this.settings.tutorialDone = false;
    this.saveSettings();
    this.showLoading('戴夫正在准备新手草坪…');
    try {
      await this.net.startSolo({
        playerName: this.profile.name,
        avatar: this.profile.avatar,
        legend: this.profile.legend,
        difficulty: 'sprout',
        collabEnabled: this.settings.collabEnabled,
      });
      this.saveSession();
    } catch (error) {
      this.tutorial = null;
      this.state = null;
      this.showToast(error.message, 'error');
      this.renderTitle();
    }
  }

  async startSolo() {
    const button = $('[data-action="start-solo"]');
    if (button) {
      button.disabled = true;
      button.innerHTML = '<span class="spinner small"></span> <span>正在种植…</span>';
    }
    try {
      await this.net.startSolo({
        playerName: this.profile.name,
        avatar: this.profile.avatar,
        legend: this.profile.legend,
        difficulty: this.difficulty,
        collabEnabled: this.settings.collabEnabled,
      });
      this.mode = 'solo';
      this.closeModal();
      this.saveSession();
      this.showLoading('戴夫正在摆放玉米卷…');
    } catch (error) {
      if (button) {
        button.disabled = false;
        button.innerHTML = `${unitArt('peashooter')}<span>开始对局</span>`;
      }
      this.showToast(error.message, 'error');
      this.sound.error();
    }
  }

  // ———————————————————————— 状态处理 ————————————————————————

  onSnapshot(state, options = {}) {
    const previousPhase = this.lastPhase;
    this.state = state;
    if (this.lastRoomId !== state.room.id) {
      this.lastRoomId = state.room.id;
      this.lastStandings = null;
      this.lastGoldValue = null;
      this.lastXpValue = null;
      this.lastLevelValue = null;
      this.lastSelfHpValue = null;
      this.lastTraitLevels = null;
      this.lastSummaryGuard = null;
      this.lastMatchSummary = null;
      this.lastShopKey = null;
      this.lastShopCount = 0;
      this.lastDockRoundKey = null;
    }
    if (state.you) {
      if (this.lastHp != null && state.you.hp < this.lastHp) this.hurtAt = Date.now();
      this.lastHp = state.you.hp;
    }
    this.clockOffset = (state.serverNow || Date.now()) - Date.now();
    this.observeCampaign(state);
    this.saveSession();
    if (!state.you) return;
    const phase = state.room.phase;
    const isNewScreen = this.screen === 'loading' || this.screen === 'title';
    if (this.modal === 'augment' && phase !== 'planning') this.closeModal();

    if (phase === 'lobby') {
      if (this.screen !== 'lobby' || !this.battle) {
        this.destroyBattle();
        this.renderLobby();
      } else {
        this.renderLobby();
      }
      this.lastPhase = phase;
      return;
    }

    if (phase === 'gameover') {
      this.destroyBattle();
      if (previousPhase !== 'gameover') this.captureMatchSummary();
      this.renderResult();
      if (this.campaign?.active) this.finishCampaign();
      this.lastPhase = phase;
      return;
    }

    if (phase === 'planning') {
      if (state.you.eliminated) {
        this.destroyBattle();
        this.renderSpectator();
        this.lastPhase = phase;
        return;
      }
      const wasCombat = previousPhase === 'combat' || this.screen === 'battle';
      this.destroyBattle();
      this.checkNewStageReward();
      this.maybeShowAugmentOffer();
      if (wasCombat) {
        // 回合过渡：立即渲染，保证结算浮层挂在新棋盘之上。
        this.renderGame();
        this.showRoundOutcome();
      } else {
        // 常规快照：合帧节流，短时间内多次同步只整屏替换一次。
        this.scheduleGameRender();
      }
      this.lastPhase = phase;
      return;
    }

    if (phase === 'combat') {
      if (state.you.eliminated) {
        this.destroyBattle();
        this.renderSpectator();
        this.lastPhase = phase;
        return;
      }
      const sameBattle = this.battle && this.state?.room?.phase === 'combat';
      if (this.screen !== 'battle') {
        this.enterCombat();
      } else if (!this.battle && this.latestBattle) {
        this.mountBattle(this.latestBattle);
      }
      this.advanceTutorialFromState();
      this.lastPhase = phase;
      return;
    }

    if (isNewScreen) {
      if (phase === 'planning' || phase === 'combat') this.renderGame();
    }
  }

  onBattle(battle) {
    this.latestBattle = battle;
    if (!this.state || this.state.room.phase !== 'combat') return;
    if (this.state.you?.eliminated) return;
    if (this.battle?.battle?.combatId === battle.combatId) return;
    this.mountBattle(battle);
  }

  enterCombat() {
    const pendingBattle = this.latestBattle;
    this.destroyBattle();
    this.latestBattle = pendingBattle;
    this.setScreen('battle');
    if (pendingBattle) {
      this.mountBattle(pendingBattle);
      return;
    }
    const self = this.state.players.find((p) => p.id === this.state.you.id);
    const roomPve = this.state.room?.isPve ? this.state.room.pve : null;
    const matchup = this.state.matchups?.find(
      (m) => m.a?.id === this.state.you.id || m.b?.id === this.state.you.id,
    );
    const opponent = roomPve
      ? { name: roomPve.name, avatar: roomPve.avatar, ghost: false, isMonster: true }
      : matchup
        ? matchup.a.id === this.state.you.id
          ? matchup.b
          : matchup.a
        : null;
    this.setApp(`
      <div class="screen battle-waiting-screen ${roomPve ? 'is-pve-wait' : ''}">
        <div class="battle-wait-bg"></div>
        <div class="battle-wait-card">
          <div class="waiting-vs">
            <div class="waiting-avatar">${avatarArt(this.state.you.avatar)}</div>
            <span class="vs-mark">${roomPve ? '☠' : 'VS'}</span>
            <div class="waiting-avatar enemy">${opponent ? avatarArt(opponent.avatar) : avatarArt('browncoat')}</div>
          </div>
          <div class="waiting-spinner"><span></span><span></span><span></span></div>
          <div class="modal-eyebrow">${roomPve ? 'WILD WAVE INCOMING' : 'BATTLE IN PROGRESS'}</div>
          <h2>${opponent ? `${roomPve ? '正在迎击' : '正在迎战'} ${esc(opponent.name)}` : '正在进入战场'}</h2>
          <p>${roomPve ? '僵尸潮已经踏入草坪，清剿战即将开始。野怪回合不会损失生命。' : opponent?.ghost ? '这一轮你遇见了上一位指挥官的镜像。' : '双方弈子已经入场，战斗数据正在同步。'}</p>
          <div class="waiting-tip">${self ? `当前生命 ${self.hp} · 第 ${roundLabel(this.state.room.round)} 回合` : ''}</div>
        </div>
      </div>
    `);
  }

  mountBattle(battle) {
    if (!battle || !this.state || this.state.room.phase !== 'combat') return;
    if (this.battle?.battle?.combatId === battle.combatId) return;
    this.destroyBattle();
    this.setScreen('battle');
    this.setApp('<div id="battle-host" class="battle-host"></div>');
    const host = $('#battle-host');
    // 将服务器的绝对时间换算成本机时钟，避免两台电脑系统时间不一致。
    const localNow = Date.now();
    const serverNow = localNow + (this.clockOffset || 0);
    const localStartsAt = localNow + (battle.startsAt - serverNow);
    const adjustedBattle = { ...battle, startsAt: localStartsAt };
    this.battle = new BattlePlayer({
      battle: adjustedBattle,
      state: this.state,
      sound: this.sound,
      onLog: () => {},
      motionQuality: this.settings.motionQuality || 'standard',
    });
    this.battle.mount(host);
  }

  destroyBattle() {
    if (this.battle) {
      this.battle.destroy();
      this.battle = null;
    }
    this.latestBattle = null;
    // 切出战斗（结算/回大厅/标题）时收起回合间隔幕；planning 分支会在
    // destroyBattle 之后重新调用 showRoundOutcome，间隔不受影响。
    this.hideRoundInterval(true);
  }

  showRoundOutcome() {
    const result = this.state.you.lastResult;
    if (!result) return;
    const key = `${result.round}:${result.won}:${result.damage}:${result.opponentName}:${result.pve ? 'pve' : 'pvp'}`;
    if (this.lastResultKey === key) return;
    this.lastResultKey = key;

    // 回合间隔幕：战斗结束 → 结算卡（胜负/生命/连胜/奖励）→ 进入下一回合 → 淡出。
    // 点击任意处可跳过；reduced-motion 或性能画质档缩短停留并简化动画。
    const you = this.state.you;
    const room = this.state.room;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const lite = reduced || this.settings.motionQuality === 'performance';
    const root = $('#round-interval');
    if (!root) return;

    const won = result.won;
    const draw = Boolean(result.draw);
    const tone = result.pve ? 'pve' : draw ? 'draw' : won ? 'win' : 'lose';
    const title = result.pve
      ? won ? '清剿成功' : '清剿失败'
      : draw
        ? '战成平手'
        : won ? '击败对手' : '防线告急';
    const opponent = result.pve ? '野生僵尸潮' : result.opponentName || '未知对手';

    let rewardLine = '';
    if (result.pve) {
      const reward = result.reward || {};
      const itemNames = (reward.items || []).map((id) => ITEM_BY_ID[id]?.name).filter(Boolean);
      const bits = [
        reward.gold ? `+${reward.gold} 阳光` : '',
        reward.xp ? `+${reward.xp} 经验` : '',
        reward.freeRerolls ? `${reward.freeRerolls} 次免费刷新` : '',
        itemNames.length ? itemNames.join('、') : '',
        reward.removers ? `${reward.removers} 个拆卸器` : '',
      ].filter(Boolean);
      if (bits.length) rewardLine = `战利品：${bits.join(' · ')}`;
    }

    const hpDelta = !won && !draw && !result.pve && result.damage
      ? `<i class="ri-hp-delta">-${result.damage}</i>`
      : '';
    const streak = you.streak > 0
      ? `<span class="ri-streak hot">🔥 连胜 ${you.streak}</span>`
      : you.streak < 0
        ? `<span class="ri-streak cold">💧 连败 ${Math.abs(you.streak)}</span>`
        : '';
    const stageUp = room.roundInStage === 1 ? '<em class="ri-stage-up">新阶段</em>' : '';
    const pips = Array.from({ length: ROUNDS_PER_STAGE }, (_, i) => {
      const n = i + 1;
      const cls = n === room.roundInStage ? 'is-now' : n < room.roundInStage ? 'is-done' : '';
      return `<i class="${cls}"></i>`;
    }).join('');
    const nextKind = room.roundKind === 'pve' || room.isPve ? 'WILD ROUND' : 'PLAYER VS PLAYER';

    root.innerHTML = `
      <div class="ri-veil"></div>
      <div class="ri-card tone-${tone}">
        <span class="ri-kicker">ROUND COMPLETE</span>
        <h2 class="ri-title">${won && !result.pve ? icon('crown') : result.pve && won ? icon('spark') : icon('shield')} ${esc(title)}</h2>
        <p class="ri-sub">${esc(result.pve ? `第 ${roundLabel(result.round)} 回合 · 野怪来袭` : `第 ${roundLabel(result.round)} 回合 · VS ${esc(opponent)}`)}</p>
        <div class="ri-row">
          <span class="ri-hp">生命 <b>${you.hp}</b>${hpDelta}</span>
          ${streak}
        </div>
        ${rewardLine ? `<p class="ri-reward">${esc(rewardLine)}</p>` : ''}
        <div class="ri-next">
          <b>进入 ${esc(roundLabel(room.round))} 回合</b>
          <em>${nextKind}</em>
          ${stageUp}
          <div class="ri-pips">${pips}</div>
        </div>
      </div>
      <span class="ri-skip">点击任意处继续</span>
    `;
    root.hidden = false;
    root.classList.add('is-show', lite ? 'is-lite' : 'is-full');
    if (won) this.sound.ready();

    const dismiss = () => this.hideRoundInterval(true);
    root.onclick = dismiss;
    clearTimeout(this.roundIntervalTimer1);
    clearTimeout(this.roundIntervalTimer2);
    this.roundIntervalTimer1 = setTimeout(() => {
      root.classList.add('is-out');
      if (lite) dismiss();
    }, lite ? 1000 : 2100);
    this.roundIntervalTimer2 = setTimeout(dismiss, lite ? 1400 : 2700);
  }

  hideRoundInterval(instant = false) {
    clearTimeout(this.roundIntervalTimer1);
    clearTimeout(this.roundIntervalTimer2);
    const root = $('#round-interval');
    if (!root || root.hidden) return;
    if (instant) {
      root.hidden = true;
      root.classList.remove('is-show', 'is-out', 'is-full', 'is-lite');
      root.innerHTML = '';
      root.onclick = null;
      return;
    }
    root.classList.add('is-out');
    setTimeout(() => {
      root.hidden = true;
      root.classList.remove('is-show', 'is-out', 'is-full', 'is-lite');
      root.innerHTML = '';
      root.onclick = null;
    }, 420);
  }

  // ———————————————————————— 房间大厅 ————————————————————————

  renderLobby() {
    if (!this.state) return;
    this.setScreen('lobby');
    this.destroyBattle();
    const { room, players, you } = this.state;
    const humans = players.filter((p) => !p.isBot);
    const empties = Math.max(0, room.maxPlayers - humans.length);
    const isHost = you.isHost;
    const allReady = humans.every((p) => p.ready);
    const address = this.net.apiBase === location.origin
      ? (this.networkInfo?.lanUrl || this.networkInfo?.localUrl || `http://127.0.0.1:${this.networkInfo?.port || 3000}`)
      : this.net.apiBase;
    const slots = [
      ...humans.map((p) => ({ type: 'player', player: p })),
      ...Array.from({ length: empties }, (_, index) => ({ type: 'empty', index })),
    ]
      .slice(0, room.maxPlayers)
      .map((entry, index) => {
        if (entry.type === 'empty') {
          return `
            <div class="lobby-slot empty">
              <span class="slot-number">${String(index + 1).padStart(2, '0')}</span>
              <div class="empty-slot-art">${icon('plus')}</div>
              <div class="empty-slot-copy"><b>等待园丁</b><span>开始后由机器人补位</span></div>
            </div>
          `;
        }
        const p = entry.player;
        return `
          <div class="lobby-slot ${p.eliminated ? 'is-eliminated' : ''}">
            <span class="slot-number">${String(index + 1).padStart(2, '0')}</span>
            ${avatarHTML(p.avatar, p.isHost ? 'host-avatar' : '')}
            <div class="lobby-slot-copy">
              <b>${esc(p.name)}${p.id === you.id ? '<em class="you-tag">你</em>' : ''}</b>
              <span>${p.isHost ? `${icon('crown')} 房主` : '草坪指挥官'}${p.legend ? ` · ${esc(legendOf(p.legend).name)}` : ''}</span>
            </div>
            <span class="ready-badge ${p.ready ? 'is-ready' : ''}">${p.ready ? icon('check') + ' 准备好了' : '等待准备'}</span>
          </div>
        `;
      })
      .join('');

    this.setApp(`
      <div class="screen lobby-screen">
        <div class="lobby-bg">
          <div class="lobby-sky"></div>
          <div class="title-stars">${renderStarsField(35)}</div>
          <div class="moon small"><span></span><i></i></div>
          <div class="lobby-hills"></div>
          <div class="lobby-lawn"></div>
          <div class="lobby-fireflies"><i></i><i></i><i></i><i></i><i></i></div>
        </div>
        <header class="site-top" data-window-drag>
          <div class="mini-brand"><span class="brand-leaf">🌿</span><b>僵顶之战</b><em>WAITING ROOM</em></div>
          <div class="site-actions">
            <button class="text-button" data-action="open-settings">${icon('settings')} 设置</button>
            <button class="text-button" data-action="open-help">${icon('help')} 玩法</button>
            <button class="icon-button" data-action="toggle-sound">${icon(this.sound.enabled ? 'sound' : 'mute')}</button>
            <button class="text-button danger" data-action="open-leave">${icon('leave')} 离开</button>
          </div>
        </header>
        <main class="lobby-main">
          <section class="lobby-hero">
            <div class="lobby-title-row">
              <div>
                <div class="eyebrow"><span class="eyebrow-dot"></span> LOBBY · ${esc(room.mode === 'solo' ? 'SOLO' : 'MULTIPLAYER')}</div>
                <h1>${esc(room.name)}</h1>
                <p>把朋友叫到草坪上。空位会由机器人园丁补齐，凑满八人后开战。</p>
              </div>
              <div class="room-code-block">
                <small>房间码</small>
                <b>${esc(room.id)}</b>
              </div>
            </div>
            <div class="lobby-address-card">
              <span class="address-icon">${icon('wifi')}</span>
              <div>
                <small>朋友在“填入 IP 联机”中输入这个地址</small>
                <b>${esc(address.replace('http://', '').replace('https://', ''))}</b>
              </div>
              <button class="button small ghost" data-action="copy-address" data-copy="${esc(address.replace('http://', ''))}">${icon('copy')} 复制地址</button>
            </div>
            <div class="lobby-section-head">
              <h2>草坪上的指挥官</h2>
              <span class="muted"><b>${humans.length}</b> / ${room.maxPlayers} 人类 · 其他位置由机器人填充</span>
            </div>
            <div class="lobby-slots">${slots}</div>
            <div class="lobby-tip-row">
              <span>${icon('bot')} 人机补位</span>
              <span>${icon('users')} 最多 8 人</span>
              <span>${icon('clock')} 每回合 36 秒备战</span>
            </div>
          </section>
          <aside class="lobby-side">
            <div class="lobby-side-card status-card">
              <div class="modal-eyebrow">READY CHECK</div>
              <h2>${allReady ? '全员就绪' : isHost ? '等待大家准备' : '等待房主发令'}</h2>
              <p>${allReady ? '房主随时可以开始对局。' : '所有园丁准备后，房主才能开始对局。'}</p>
              <div class="ready-progress">
                <span>${this.state.readyCount} / ${humans.length} 已准备</span>
                <div class="ready-track"><i style="width:${humans.length ? (this.state.readyCount / humans.length) * 100 : 0}%"></i></div>
              </div>
              <div class="lobby-actions">
                <button class="button ${you.ready ? 'ghost' : 'primary'} wide" data-action="ready" data-value="${you.ready ? 'false' : 'true'}">
                  ${you.ready ? icon('check') + ' 取消准备' : icon('spark') + ' 我准备好了'}
                </button>
                ${
                  isHost
                    ? `<button class="button gold wide" data-action="start-game" ${this.state.you.canStart ? '' : 'disabled'}>${icon('sword')} 开始对局</button>`
                    : `<div class="waiting-host">${icon('clock')} 等待房主开始…</div>`
                }
              </div>
              <button class="link-button leave-link" data-action="open-leave">${icon('leave')} 离开房间</button>
            </div>
            <div class="lobby-side-card rules-card">
              <h3>${icon('spark')} 快速规则</h3>
              <ul>
                <li><b>招募</b> 每回合从商店购买弈子，拖到下方草坪。</li>
                <li><b>升星</b> 三个同名同星弈子自动合成，最高三星。</li>
                <li><b>野怪</b> 开局与每个阶段末迎战僵尸潮，不扣生命，击杀会掉金币或装备。</li>
                <li><b>装备</b> 每个弈子最多 3 件；点击装备栏，再点弈子即可装备。</li>
                <li><b>生存</b> 玩家对战失败才会损失生命，小小英雄活到最后就是胜利。</li>
              </ul>
              <div class="rules-note">所有玩家共享牌库。野怪战利品提供阳光、经验、装备和免费刷新。</div>
            </div>
            <div class="lobby-side-card host-note">
              <span class="mini-avatar">${avatarHTML(this.profile.avatar)}</span>
              <div><small>你的身份</small><b>${esc(this.profile.name)}</b></div>
              <span class="host-pill">${isHost ? icon('crown') + ' 房主' : '园丁'}</span>
            </div>
          </aside>
        </main>
        <footer class="title-footer"><span>${esc(room.id)} · 草坪已准备好</span><span>本地联机 · 无需互联网</span></footer>
      </div>
    `);
  }

  // ———————————————————————— 游戏主界面 ————————————————————————

  getSelectedUnit() {
    if (!this.selected || !this.state?.you) return null;
    const { area, index } = this.selected;
    if (area === 'board') {
      const unit = this.state.you.boardMap?.[String(index)] || null;
      if (!unit) return null;
      return { unit, area, index };
    }
    if (area === 'bench') {
      const unit = this.state.you.bench?.[index] || null;
      if (!unit) return null;
      return { unit, area, index };
    }
    return null;
  }

  renderGame() {
    if (!this.state?.you) return;
    this.setScreen('game');
    this.hideTooltip();
    const { room, you, players } = this.state;
    const sel = this.getSelectedUnit();
    if (this.selected && !sel) this.selected = null;
    if (this.selectedItemIndex != null && this.selectedItemIndex >= (you.items || []).length) {
      this.selectedItemIndex = null;
    }
    if (this.selectedTool === 'remover' && !(you.removers > 0)) this.selectedTool = null;
    if (this.selectedTool === 'duplicator' && !(you.duplicators > 0)) this.selectedTool = null;
    const activeTraits = (you.traits || []).filter((t) => t.active);
    // 点亮检测升级：记录每个激活羁绊的「已点亮档位」，首次点亮与升档都能触发动画。
    const traitLevels = new Map(
      activeTraits.map((t) => [t.id, (t.thresholds || []).filter((th) => th <= t.count).length]),
    );
    const justActivatedTraits = [];
    const justTieredTraits = [];
    if (this.lastTraitLevels) {
      for (const [id, level] of traitLevels) {
        const previous = this.lastTraitLevels.get(id) || 0;
        if (level > previous) {
          if (previous === 0) justActivatedTraits.push(id);
          else justTieredTraits.push(id);
        }
      }
    }
    if (justActivatedTraits.length || justTieredTraits.length) {
      this.sound?.trait?.(justTieredTraits.length > 0);
    }
    const goldChanged = this.lastGoldValue != null && you.gold !== this.lastGoldValue;
    const goldClass = goldChanged ? (you.gold > this.lastGoldValue ? 'value-pop' : 'value-spend') : '';
    const levelChanged = this.lastLevelValue != null && you.level !== this.lastLevelValue;
    const xpGained = this.lastXpValue != null && (you.xp > this.lastXpValue || levelChanged);
    const hpChanged = this.lastSelfHpValue != null && you.hp !== this.lastSelfHpValue;
    const hpClass = hpChanged ? (you.hp < this.lastSelfHpValue ? 'value-hit' : 'value-pop') : '';
    this.lastGoldValue = you.gold;
    this.lastXpValue = you.xp;
    this.lastLevelValue = you.level;
    this.lastSelfHpValue = you.hp;
    this.lastTraitLevels = traitLevels;
    const isPve = Boolean(room.isPve || room.roundKind === 'pve');
    const pve = isPve ? room.pve : null;
    if (isPve) this.scoutedId = null;
    const stage = room.stage || stageOfRound(room.round || 1);
    const currentStageRound = room.roundInStage || roundInStage(room.round || 1);
    const previewId = this.scoutedId || you.lastResult?.opponentId;
    const previewPlayer =
      players.find((p) => p.id === previewId && p.id !== you.id) ||
      players.find((p) => p.id !== you.id && !p.eliminated && p.board?.length) ||
      players.find((p) => p.id !== you.id);
    const previewLabel = pve
      ? `野怪 · ${pve.name}`
      : this.scoutedId
        ? `侦察 · ${previewPlayer?.name || '未知'}`
        : you.lastResult && previewPlayer
          ? `上轮对手 · ${previewPlayer.name}`
          : previewPlayer
            ? `潜在对手 · ${previewPlayer.name}`
            : '迷雾草坪';
    const sortedPlayers = [...players].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (a.eliminated) return (a.placement || 99) - (b.placement || 99);
      return b.hp - a.hp || b.level - a.level;
    });
    const selfRank = sortedPlayers.findIndex((p) => p.id === you.id) + 1;
    const boardUnits = you.boardMap || {};
    const boardUnitIds = new Set(Object.values(boardUnits).map((unit) => unit.unitId));
    const boardCount = Object.keys(boardUnits).length;
    const ownedCounts = {};
    [...Object.values(boardUnits), ...(you.bench || []).filter(Boolean)].forEach((u) => {
      ownedCounts[u.unitId] = (ownedCounts[u.unitId] || 0) + 1;
    });
    const canAct = Boolean(you.canAct) && !you.eliminated;
    const readyLocked = room.readyLocked;
    const opponentBoard = previewPlayer?.board || [];
    const enemyByCell = pve
      ? new Map(pve.units.map((u) => [u.cell, { ...u, uid: `preview_${u.cell}` }]))
      : new Map(opponentBoard.map((u) => [u.cell, u]));
    const stagePips = Array.from({ length: ROUNDS_PER_STAGE }, (_, i) => {
      const position = i + 1;
      const pvePosition = position === ROUNDS_PER_STAGE || (stage === 1 && position === 1);
      const current = position === currentStageRound;
      const done = position < currentStageRound;
      return `<span class="stage-pip ${pvePosition ? 'is-pve' : ''} ${current ? 'is-current' : ''} ${done ? 'is-done' : ''}" title="${pvePosition ? '野怪回合：不损失生命，赢取战利品' : '玩家对战回合'}">${pvePosition ? '☠' : position}</span>`;
    }).join('');
    const phaseLabel = isPve ? '野怪来袭' : '准备阶段';
    const rerollEnabled = canAct && ((you.freeRerolls || 0) > 0 || you.gold >= 2);
    const canBuyXp = canAct && you.level < MAX_LEVEL && you.gold >= you.xpCost;
    const interest = Math.min(5, Math.floor(you.gold / 10));
    const odds = SHOP_ODDS[you.level] || SHOP_ODDS[4];
    const shopOdds = odds
      .map(
        (chance, i) =>
          `<span class="odds-pill odds-${i + 1}" title="${i + 1} 费弈子出现率 ${Math.round(chance * 100)}%"><i></i>${Math.round(chance * 100)}<em>%</em></span>`,
      )
      .join('');
    const wavePanel = pve ? this.renderPvePanel(pve) : '';
    const roundReport = !pve ? this.renderRoundReport(you) : '';
    const tutorialTarget = this.tutorial?.active
      ? ['shop', 'board', 'ready', 'items'][Math.min(this.tutorial.step || 0, 3)]
      : null;
    const traitHTML = (you.traits || [])
      .map((t) => {
        const active = t.active;
        const count = t.count;
        const thresholdHTML = t.thresholds
          .map((th) => `<i class="${count >= th ? 'lit' : ''}"></i>`)
          .join('');
        const tieredUp = justTieredTraits.includes(t.id);
        return `
          <div class="trait-row ${active ? 'is-active' : 'is-inactive'} ${justActivatedTraits.includes(t.id) ? 'just-activated' : ''} ${tieredUp ? 'just-tiered' : ''}" style="--trait-color:${esc(t.color)}" data-trait-name="${esc(t.name)}" data-trait-count="${count}" data-trait-current="${esc(t.currentText || '')}" data-trait-next="${esc(t.nextText || '')}" data-trait-thresholds="${esc((t.thresholds || []).join('/'))}" title="${esc(t.summary || '')}">
            <span class="trait-glyph">${esc(t.icon)}</span>
            <div class="trait-body">
              <div class="trait-name-row"><b>${esc(t.name)}</b><span>${count}</span></div>
              <div class="trait-pips">${thresholdHTML}</div>
              ${active ? `<p>${esc(t.currentText)}</p>` : `<p class="muted">还差 ${Math.max(0, (t.next || 99) - count)} 个激活</p>`}
            </div>
          </div>
        `;
      })
      .join('');

    const boardHTML = this.renderBoard(boardUnits, enemyByCell, canAct, sel);
    const benchHTML = this.renderBench(you.bench || [], canAct, sel);
    const shopHTML = this.renderShop(you, ownedCounts, canAct, boardUnitIds);
    const shelfOptions = {
      items: you.items || [],
      itemLimit: you.itemLimit || 12,
      selectedIndex: this.selectedTool || this.selectedItemIndex,
      tutorialTarget,
      removers: you.removers || 0,
      duplicators: you.duplicators || 0,
    };
    const itemShelfMarkup = itemShelfHTML(shelfOptions);
    const edgeItemShelfMarkup = itemShelfHTML({ ...shelfOptions, edge: true });
    const standingMotion = new Map();
    if (this.lastStandings) {
      sortedPlayers.forEach((p, index) => {
        const previous = this.lastStandings.get(p.id);
        if (!previous) return;
        const classes = [];
        if (index + 1 < previous.rank) classes.push('rank-up');
        if (index + 1 > previous.rank) classes.push('rank-down');
        if (p.hp < previous.hp) classes.push('hp-hit');
        if (p.eliminated && !previous.eliminated) classes.push('just-eliminated');
        if (classes.length) standingMotion.set(p.id, classes.join(' '));
      });
    }
    this.lastStandings = new Map(
      sortedPlayers.map((p, index) => [
        p.id,
        { rank: index + 1, hp: p.hp, eliminated: Boolean(p.eliminated) },
      ]),
    );
    const playerRows = sortedPlayers
      .map((p, playerIndex) => {
        const isSelf = p.id === you.id;
        const hpPct = Math.max(0, Math.min(100, p.hp));
        const isScouted = this.scoutedId === p.id;
        const motion = standingMotion.get(p.id) || '';
        const readyTag = room.phase === 'planning' && !p.eliminated ? `<span class="row-ready ${p.ready ? 'on' : ''}">${p.ready ? '✓' : '·'}</span>` : '';
        return `
          <button class="standing-row ${isSelf ? 'is-self' : ''} ${p.eliminated ? 'is-out' : ''} ${isScouted ? 'is-scouted' : ''} ${motion}" data-action="scout-player" data-player-id="${p.id}" ${isSelf ? 'data-self="true"' : ''} title="${esc(p.name)} · 生命 ${p.hp} · 等级 ${p.level}${p.eliminated ? ' · 已淘汰' : p.ready ? ' · 已准备' : ' · 准备中'}">
            <span class="standing-rank">${p.eliminated ? (p.placement || '-') : playerIndex + 1}</span>
            ${avatarHTML(p.avatar, 'small-avatar')}
            <span class="standing-main">
              <span class="standing-name">${esc(p.name)}${isSelf ? '<em>你</em>' : ''}${p.isBot ? `<em class="bot-tag">${p.botStyle || 'BOT'}</em>` : ''}${p.isHost && room.phase === 'lobby' ? '<em class="host-tag">房主</em>' : ''}</span>
              <span class="standing-sub"><span class="standing-hpbar"><i style="width:${hpPct}%;${p.hp < 35 ? 'background:linear-gradient(90deg,#ff7d61,#ffbf5c)' : ''}"></i></span><b>${p.hp}</b></span>
            </span>
            <span class="standing-level">Lv.${p.level}</span>
            ${readyTag}
            ${p.eliminated ? `<span class="out-label">${p.placement ? `第${p.placement}名` : '淘汰'}</span>` : ''}
          </button>
        `;
      })
      .join('');

    const logHTML = (this.state.log || [])
      .slice(-7)
      .reverse()
      .map((entry) => `<div class="log-row log-${esc(entry.kind)}"><i></i><span>${esc(entry.text)}</span></div>`)
      .join('');

    const inspector = sel ? this.renderInspector(sel) : '';
    // 名次/生命变化前记录排行行位置，渲染后做 FLIP（模式 h）。
    const prevStandingRects = this.captureRowRects('.game-screen .standing-row');
    const prevTokenRects = this.captureTokenRects();

    this.setApp(`
      <div class="screen game-screen ${isPve ? 'is-pve-round' : ''}" data-phase="${room.phase}">
        <div class="game-bg">
          <div class="game-bg-sky"></div>
          <div class="game-bg-aurora"></div>
          <div class="game-bg-moon"></div>
          <div class="game-bg-hedge hedge-back"></div>
          <div class="game-bg-hedge hedge-front"></div>
          <div class="game-bg-mist"></div>
          <div class="game-bg-glow"></div>
          <div class="game-bg-vines"></div>
          <div class="game-bg-dust"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
          <div class="game-fireflies"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        </div>
        <header class="game-topbar" data-window-drag>
          <div class="topbar-center">
            <div class="top-player-row">
              <span class="stage-pill ${isPve ? 'is-pve' : ''}" title="STAGE ${stage} · ${isPve ? '野怪回合' : '玩家对战'}"><b>${esc(room.roundLabel)}</b><em>${isPve ? '野怪' : '对战'}</em></span>
              <div class="stage-track">${stagePips}</div>
              <div class="match-clock ${isPve ? 'is-pve' : ''}" data-match-clock>
                <div class="clock-phase"><span class="clock-live"></span>${phaseLabel}</div>
                <b class="clock-time" data-timer-text>--:--</b>
                <div class="clock-progress"><i data-timer-bar></i></div>
                <span class="clock-note">${isPve ? '不扣生命 · 野怪战利品' : '排兵布阵 · 自动战斗'}</span>
              </div>
            </div>
          </div>
          <div class="game-top-actions">
            <div class="top-actions-copy">
              <span>ROUND ${currentStageRound}/${ROUNDS_PER_STAGE}</span>
              <b>${readyLocked ? '战斗即将开始' : isPve ? '清剿准备中' : '博弈进行中'}</b>
            </div>
            <button class="icon-button" data-action="open-settings" title="设置与校正">${icon('settings')}</button>
            <button class="icon-button" data-action="open-help" title="玩法说明">${icon('help')}</button>
            <button class="icon-button" data-action="toggle-sound" title="声音">${icon(this.sound.enabled ? 'sound' : 'mute')}</button>
            <button class="icon-button danger" data-action="open-leave" title="离开对局">${icon('leave')}</button>
          </div>
        </header>

        <main class="game-layout">
          <aside class="left-rail">
            <div class="edge-item-rail ${tutorialTarget === 'items' ? 'tutorial-highlight' : ''}">
              ${edgeItemShelfMarkup}
              <div class="edge-level-badge" title="等级 / 经验">Lv.<b>${you.level}</b><span>${you.xpNeeded ? `${you.xp}/${you.xpNeeded}` : 'MAX'}</span></div>
              <div class="edge-key-hints"><span><kbd>Q</kbd><kbd>W</kbd> 装备</span></div>
            </div>
            <div class="left-rail-panels">
              <section class="traits-panel">
                <div class="panel-heading">
                  <div><span class="panel-kicker">SYNERGY MATRIX</span><h3>羁绊</h3></div>
                  <span class="panel-count">${activeTraits.length} 已激活</span>
                </div>
                <div class="traits-scroll">${traitHTML || '<div class="empty-panel-copy">购买弈子后，这里会显示可激活的羁绊。</div>'}</div>
              </section>
            </div>
          </aside>

          <section class="center-rail">
            <div class="board-shell">
              <div class="board-meta">
                <div class="board-opponent ${pve ? 'is-pve' : ''}">
                  <span class="opponent-kicker">${pve ? (pve.boss ? 'BOSS WAVE' : 'WILD WAVE') : this.scoutedId ? 'SCOUTING' : 'NEXT BATTLE'}</span>
                  <b>${esc(previewLabel)}</b>
                  ${pve?.boss ? '<em class="boss-chip">首领</em>' : ''}
                  ${this.scoutedId && !pve ? `<button class="clear-scout" data-action="clear-scout" title="取消侦察">×</button>` : ''}
                </div>
                <div class="board-meta-center">${isPve ? '野怪清剿' : '草坪战场'} <span>·</span> ROUND ${esc(room.roundLabel)}</div>
                <div class="board-count"><b>${boardCount}</b><span>/ ${you.boardLimit}</span> 上阵</div>
              </div>
              <div class="board-scene ${tutorialTarget === 'board' ? 'tutorial-highlight' : ''}">
                <div class="board-aura"></div>
                <div class="board-frame">
                  <div class="board-shine"></div>
                  <div class="board-corner left"></div>
                  <div class="board-corner right"></div>
                  <div class="board" data-board>
                    ${boardHTML}
                  </div>
                  <div class="board-front-edge"></div>
                  ${
                    boardCount === 0
                      ? `<div class="board-empty-hint">
                          <span class="hint-kicker">${pve ? 'MONSTERS APPROACHING' : 'YOUR LAWN IS EMPTY'}</span>
                          <b>${pve ? '野怪已经露头，先招募弈子上阵' : '从戴夫商店招募你的第一队弈子'}</b>
                          <div class="hint-steps"><span><i>1</i> 点击商店</span><span><i>2</i> 拖上草坪</span><span><i>3</i> ${pve ? '迎战僵尸' : '准备战斗'}</span></div>
                        </div>`
                      : ''
                  }
                </div>
                <div class="board-orbit pve-orbit">${pve ? '☠' : 'VS'}</div>
                ${legendPresenceHTML(you, this.hurtAt)}
              </div>
              <div class="board-underbar">
                <span>${icon('spark')} 拖动弈子调整站位</span>
                <span>前排 ↑ 接敌 <i></i> 后排 ↓ 输出</span>
              </div>
            </div>
          </section>

          <aside class="right-rail">
            <section class="standings-panel roster-panel global-standings">
              <div class="panel-heading">
                <div><span class="panel-kicker">LIVE STANDINGS</span><h3>对局排行</h3></div>
                <span class="panel-count">${players.filter((p) => !p.eliminated).length} 人存活</span>
              </div>
              <div class="standings-list">${playerRows}</div>
              <div class="roster-summary">
                <span>你当前排名</span>
                <b>#${selfRank}</b>
                <i>${selfRank === 1 ? '领跑草坪' : selfRank <= 4 ? '晋级区' : '需要一场胜利'}</i>
              </div>
            </section>
            <div class="right-scroll">
              ${inspector}
              ${wavePanel}
              ${roundReport}
              <section class="quick-help-card">
                <div><kbd>空格</kbd><span>准备</span></div>
                <div><kbd>R</kbd><span>刷新</span></div>
                <div><kbd>E</kbd><span>经验</span></div>
                <div><kbd>A</kbd><span>布阵</span></div>
              </section>
            </div>
          </aside>
        </main>

        <footer class="game-footer bottom-dock" data-phase="${room.phase}">
          <div class="dock-play">
            <div class="dock-bench-row">
              <div class="bench-station">
                <div class="bench-rail-label">
                  <span>${icon('users2')} 备战席 <b>${you.bench.filter(Boolean).length}/9</b></span>
                  <small>拖动弈子上阵 · 拖到商店或左侧出售</small>
                </div>
                <div class="bench">${benchHTML}</div>
              </div>
            </div>
            <section class="shop-shell dock-shop ${you.shopLocked ? 'is-locked' : ''} ${tutorialTarget === 'shop' ? 'tutorial-highlight' : ''}">
              <div class="shop-head">
                <div class="shop-title-wrap">
                  <div class="shop-title">${icon('shop')} <b>戴夫商店</b><span>LEVEL ${you.level}</span></div>
                  <div class="shop-odds" title="当前等级的各费弈子出现概率">${shopOdds}</div>
                </div>
                <div class="shop-head-right">
                  ${you.freeRerolls > 0 ? `<span class="free-reroll-chip">${icon('refresh')} 免费刷新 <b>×${you.freeRerolls}</b></span>` : ''}
                  <span class="shop-hints"><kbd>点击</kbd> 购买 <kbd>R</kbd> 刷新</span>
                </div>
              </div>
              ${you.shopLocked ? '<div class="shop-locked-ribbon">商店已锁定 · 下回合保留并自动解锁</div>' : ''}
              <div class="shop-row">${shopHTML}</div>
            </section>
          </div>
          <div class="dock-command dock-economy">
            <div class="level-bank">
              <div class="level-copy"><span>等级 <b class="${levelChanged ? 'value-pop' : ''}">${you.level}</b></span><span>${you.xpNeeded ? `${you.xp} / ${you.xpNeeded}` : 'MAX'}</span></div>
              <div class="xp-track ${xpGained ? 'is-gain' : ''}"><i style="width:${you.xpNeeded ? Math.min(100, (you.xp / you.xpNeeded) * 100) : 100}%"></i></div>
            </div>
            <div class="dock-econ">
              <div class="sun-bank" title="每回合基础收入 6 + 利息，最多 +5；连胜/连败也有额外收入">
                ${sunIcon('large')}
                <div><b class="${goldClass}">${you.gold}</b><span>阳光</span></div>
                ${you.lastIncome ? `<em>+${you.lastIncome.total}</em>` : ''}
              </div>
            </div>
            <div class="game-actions dock-actions">
              <button class="button utility" data-action="buy-xp" ${canBuyXp ? '' : 'disabled'} title="购买经验（E）：花费 ${you.xpCost} 阳光，获得 4 经验；升级提升商店高费刷新概率">${icon('plus')} 购买经验 <kbd class="btn-key">E</kbd> <span class="sun-mini">${sunIcon()}</span>${you.xpCost}</button>
              <button class="button utility ${you.freeRerolls > 0 ? 'has-free' : ''}" data-action="reroll" ${rerollEnabled ? '' : 'disabled'} title="刷新商店（R）：${you.freeRerolls > 0 ? `剩余 ${you.freeRerolls} 次免费刷新` : '花费 2 阳光换一批弈子'}">
                ${icon('refresh')} ${you.freeRerolls > 0 ? `免费刷新 ×${you.freeRerolls}` : `刷新 <kbd class="btn-key">R</kbd> <span class="sun-mini">${sunIcon()}</span>2`}
              </button>
              <button class="button utility" data-action="auto-arrange" ${canAct ? '' : 'disabled'} title="自动布阵">${icon('spark')} 自动布阵 <kbd class="btn-key">A</kbd></button>
            </div>
            <button class="shop-lock-button ${you.shopLocked ? 'is-active' : ''}" data-action="toggle-shop-lock" ${canAct ? '' : 'disabled'} title="${you.shopLocked ? '商店已锁定：下回合保留并自动解锁' : '锁住商店一回合，下回合自动解锁'}">
              ${icon('lock')} ${you.shopLocked ? '已锁定' : '锁商店'}
            </button>
            <div class="dock-badges">
              <div class="streak-bank">${you.streak > 0 ? `🔥 连胜 ${you.streak}` : you.streak < 0 ? `💧 连败 ${Math.abs(you.streak)}` : '首次交战'}</div>
              ${you.freeRerolls > 0 ? `<div class="free-reroll-bank">${icon('refresh')} 免费刷新 <b>×${you.freeRerolls}</b></div>` : ''}
              <span class="dock-interest">利息 +${interest}</span>
              ${you.augmentOffer ? `<button class="augment-pending-badge" data-action="open-augment">${icon('spark')} 加成卡待选</button>` : ''}
              ${you.augments?.length ? `<span class="augment-count">${icon('crown')} 加成 ${you.augments.length}</span>` : ''}
            </div>
            <div class="sell-zone" data-sell-zone>
              <span>${icon('leave')} 松手出售</span>
              <small>返还阳光与已装备物品</small>
            </div>
            <div class="dock-ready ${tutorialTarget === 'ready' ? 'tutorial-highlight' : ''}">
              <div class="ready-caption">
                <span>${isPve ? 'WILD ROUND' : 'YOUR TURN'}</span>
                <b>${isPve ? `第 ${stage} 阶段野怪` : `第 ${esc(room.roundLabel)} 回合`}</b>
              </div>
              <div class="ready-vitals">
                <span>生命 <b class="${hpClass}">${you.hp}</b></span>
                <span>排名 <b>#${selfRank}</b></span>
              </div>
              <button class="button ${you.ready ? 'ready-on' : 'primary'} ready-button" data-action="ready" data-value="${you.ready ? 'false' : 'true'}" ${canAct && !readyLocked ? '' : 'disabled'}>
                ${you.ready ? icon('check') + ' 准备就绪' : icon('sword') + (isPve ? ' 迎战野怪' : ' 进入战斗')}
              </button>
              <span class="ready-note">${readyLocked ? '战斗即将开始…' : canAct ? '空格键快速准备' : '等待战斗结束'}</span>
            </div>
          </div>
          <div class="dock-gear-row">
            ${edgeItemShelfMarkup}
            <span class="gear-key-hint"><kbd>Q</kbd><kbd>W</kbd> 装备</span>
          </div>
        </footer>
        ${this.tutorialCoachMarkup()}
      </div>
    `);
    this.animateRowReflow('.game-screen .standing-row', prevStandingRects, { duration: 420 });
    this.animateTokenReflow(prevTokenRects);
    if (this.lastPlacedTarget) {
      const placedToken = $(`.unit-token[data-area="${this.lastPlacedTarget.area}"][data-index="${this.lastPlacedTarget.index}"]`);
      // 已由 FLIP 从旧格滑入的弈子，不再叠加原地弹入动画，避免双重动效。
      if (placedToken && !placedToken.classList.contains('is-flip-moving')) placedToken.classList.add('placed');
      this.lastPlacedTarget = null;
    }
    // —— 升星检测：星级相对上一帧提升时，在该棋子 token 上播放点亮动画 ——
    const starLevels = new Map();
    const starUpTokens = [];
    const scanStar = (unit, area, index) => {
      if (!unit) return;
      const key = `${area}:${index}`;
      const star = unit.star || 1;
      starLevels.set(key, star);
      const prev = this.lastStarLevels?.get(key);
      if (prev != null && star > prev) {
        const token = $(`.unit-token[data-area="${area}"][data-index="${index}"]`);
        if (token) starUpTokens.push(token);
      }
    };
    Object.entries(you.boardMap || {}).forEach(([cell, unit]) => scanStar(unit, 'board', Number(cell)));
    (you.bench || []).forEach((unit, index) => scanStar(unit, 'bench', index));
    this.lastStarLevels = starLevels;
    if (starUpTokens.length) {
      starUpTokens.forEach((token) => {
        token.classList.add('star-up');
        token.insertAdjacentHTML('beforeend', '<span class="star-burst"></span><span class="star-float">★</span>');
      });
      this.sound?.star?.();
      setTimeout(() => {
        starUpTokens.forEach((token) => {
          if (!token.isConnected) return;
          token.classList.remove('star-up');
          token.querySelectorAll('.star-burst, .star-float').forEach((n) => n.remove());
        });
      }, 1500);
    }

    // —— HUD 动效（参考 TFT，精简版）：商店发牌 & 底部座每回合入场 ——
    const hudShopIds = (you.shop || []).map((slot) => slot?.unitId || '');
    const hudFilled = hudShopIds.filter(Boolean).length;
    const hudKey = hudShopIds.join('|');
    const hudChanged = this.lastShopKey !== null && hudKey !== this.lastShopKey;
    const hudIsDeal = hudChanged && (hudFilled === this.lastShopCount || hudFilled > this.lastShopCount);
    if (hudIsDeal) {
      $$('.shop-row .shop-card').forEach((card, index) => {
        card.style.setProperty('--deal-delay', `${Math.min(index * 45, 220)}ms`);
        card.classList.add('deal-in');
      });
    }
    if (hudKey !== this.lastShopKey) {
      this.lastShopKey = hudKey;
      this.lastShopCount = hudFilled;
    }
    const hudDockKey = `${room.id}:${room.round}:${room.phase}`;
    if (this.lastDockRoundKey !== hudDockKey) {
      const dockEl = $('.bottom-dock');
      if (dockEl && room.phase === 'planning') {
        dockEl.classList.remove('dock-enter');
        void dockEl.offsetWidth;
        dockEl.classList.add('dock-enter');
      }
      this.lastDockRoundKey = hudDockKey;
    }
    this.scheduleLayoutAdaptation();
    this.fitBoardToViewport();
    requestAnimationFrame(() => {
      this.fitBoardToViewport();
      if (this.selected) {
        const key = `${this.selected.area}:${this.selected.index}`;
        if (this.lastInspectorKey !== key) {
          this.lastInspectorKey = key;
          const scroller = $('.right-scroll');
          const inspectorEl = $('.right-scroll .unit-inspector');
          if (scroller && inspectorEl) {
            const top = inspectorEl.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
            scroller.scrollTop = Math.max(0, scroller.scrollTop + top - 4);
          }
        }
      } else {
        this.lastInspectorKey = null;
      }
    });
    this.advanceTutorialFromState();
  }

  detectLayoutMode() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (height > width && width <= 1000) return 'portrait';
    if (width <= 1400 && height <= 680) return height <= 480 ? 'phone-landscape' : 'compact';
    if (width <= 900) return 'narrow';
    if (width >= 2200) return 'ultrawide';
    if (width >= 1600) return 'wide';
    if (width <= 1120) return 'tablet';
    return 'desktop';
  }

  isFluidLayout(mode = this.detectLayoutMode()) {
    return ['portrait', 'phone-landscape', 'compact', 'narrow'].includes(mode);
  }

  adaptLayout() {
    const mode = this.detectLayoutMode();
    const changed = this.layoutMode !== mode;
    this.layoutMode = mode;
    document.body.dataset.layout = mode;
    document.body.classList.toggle('is-fluid-layout', this.isFluidLayout(mode));
    const screenEl = $('.game-screen');
    if (!screenEl) return;
    const topbar = $('.game-topbar');
    const dock = $('.bottom-dock');
    const meta = $('.board-meta');
    const topbarH = topbar?.offsetHeight || 43;
    const dockH = dock?.offsetHeight || 134;
    const metaH = meta?.offsetHeight || 20;
    screenEl.style.setProperty('--topbar-h', `${topbarH}px`);
    screenEl.style.setProperty('--dock-h', `${dockH}px`);
    // 紧凑布局的棋盘宽度使用实际上下栏高度，避免字体/安全区变化后重叠。
    screenEl.style.setProperty('--compact-chrome', `${topbarH + dockH + metaH + 9}px`);
    if (changed || this.isFluidLayout(mode)) this.fitBoardToViewport();
  }

  scheduleLayoutAdaptation() {
    cancelAnimationFrame(this.layoutRaf);
    this.layoutRaf = requestAnimationFrame(() => this.adaptLayout());
  }

  fitBoardToViewport() {
    if (this.screen !== 'game') return;
    const mode = this.detectLayoutMode();
    const screenEl = $('.game-screen');
    if (!screenEl) return;
    if (this.isFluidLayout(mode)) {
      // 交给响应式 CSS 的宽度公式；清除上一次窗口留下的内联值。
      if (screenEl.style.getPropertyValue('--board-w')) screenEl.style.removeProperty('--board-w');
      return;
    }
    const center = $('.center-rail');
    if (!center) return;
    const metaEl = $('.board-meta');
    const under = $('.board-underbar');
    if (!metaEl || !under) return;
    const availableScene = center.clientHeight - metaEl.offsetHeight - under.offsetHeight - 8;
    const maxByWidth = center.clientWidth - 58;
    const byHeight = Math.max(0, (availableScene - 39) * (7 / 8));
    const target = Math.max(220, Math.min(maxByWidth, byHeight, 760));
    const previous = Number.parseFloat(screenEl.style.getPropertyValue('--board-w'));
    if (!Number.isFinite(previous) || Math.abs(previous - target) > 1) {
      screenEl.style.setProperty('--board-w', `${Math.floor(target)}px`);
    }
  }

  renderPvePanel(pve) {
    const reward = pve.reward || {};
    const units = (pve.units || [])
      .map(
        (unit) => `
          <span class="wave-unit" data-tip-unit="${esc(unit.unitId)}" data-tip-star="${unit.star}" title="${esc(unit.name)} ${'★'.repeat(unit.star)}">
            ${unitArt(unit.unitId)}
            <b>${'★'.repeat(unit.star)}</b>
          </span>
        `,
      )
      .join('');
    const traits = (pve.traits || [])
      .map(
        (trait) =>
          `<span class="trait-pill" style="--pill:${esc(trait.color)}">${esc(trait.icon)} ${esc(trait.name)} <b>${trait.count}</b></span>`,
      )
      .join('');
    const winGold = (reward.baseGold || 0) + (reward.winGold || 0);
    const winXp = (reward.baseXp || 0) + (reward.winXp || 0);
    return `
      <section class="wave-panel ${pve.boss ? 'is-boss' : ''}">
        <div class="wave-glow"></div>
        <div class="wave-topline">
          <span class="wave-label">${pve.boss ? icon('skull') + ' BOSS WAVE' : icon('bot') + ' WILD ROUND'}</span>
          <span class="wave-subtitle">${esc(pve.subtitle)}</span>
        </div>
        <div class="wave-hero">
          <div class="wave-avatar">${avatarArt(pve.avatar)}</div>
          <div>
            <h3>${esc(pve.name)}</h3>
            <p>${esc(pve.description)}</p>
          </div>
        </div>
        <div class="wave-units">${units}</div>
        <div class="wave-traits">${traits || '<span class="mini-trait muted">无羁绊加成</span>'}</div>
        <div class="wave-reward">
          <span class="wave-reward-label">战利品</span>
          <div class="wave-loot"><b>${sunIcon()}${winGold}</b><span>阳光</span></div>
          <div class="wave-loot"><b>+${winXp}</b><span>经验</span></div>
          <div class="wave-loot"><b>×${reward.freeRerolls || 0}</b><span>免费刷新</span></div>
          <div class="wave-loot"><b>×${reward.removers || 2}</b><span>拆卸器</span></div>
        </div>
        <div class="wave-foot">
          <span>${icon('shield')} 野怪回合不扣除生命</span>
          <span>${icon('spark')} 每次击杀掉落金币或装备${pve.boss ? ' · 首领必掉高级装备' : ''}</span>
          <span>${icon('refresh')} 每轮野怪额外掉落 ${reward.removers || 2} 个装备拆卸器</span>
          <span>胜利额外获得 ${reward.winGold || 0} 阳光 · ${reward.winXp || 0} 经验</span>
        </div>
      </section>
    `;
  }

  renderRoundReport(you) {
    const last = you.lastResult;
    if (!last) return '';
    if (last.pve) {
      const reward = last.reward || {};
      return `
        <section class="round-report is-pve ${last.won ? 'is-win' : 'is-loss'}">
          <div class="report-head">
            <span><i class="report-dot"></i> 野怪战报</span>
            <b>${esc(roundLabel(last.round))}</b>
          </div>
          <div class="report-main">
            <strong>${last.won ? '清剿成功' : last.draw ? '野怪撤退' : '清剿失败'}</strong>
            <span>${esc(last.opponentName || '僵尸潮')}</span>
          </div>
          <div class="report-loot">
            <span>${sunIcon()} +${reward.gold || 0}</span>
            <span>+${reward.xp || 0} XP</span>
            ${reward.freeRerolls ? `<span>${icon('refresh')} ×${reward.freeRerolls}</span>` : ''}
            ${(reward.items || []).map((id) => itemPill(id)).join('')}
            ${reward.removers ? `<span class="report-remover">${removerArt()} ×${reward.removers}</span>` : ''}
          </div>
          <div class="report-foot">${last.won ? '战利品已收入装备栏' : '没有生命损失，下回合继续'}</div>
        </section>
      `;
    }
    return `
      <section class="round-report ${last.won ? 'is-win' : last.draw ? 'is-draw' : 'is-loss'}">
        <div class="report-head">
          <span><i class="report-dot"></i> 上轮战报</span>
          <b>${esc(roundLabel(last.round))}</b>
        </div>
        <div class="report-main">
          <strong>${last.won ? '胜利' : last.draw ? '平局' : '败北'}</strong>
          <span>vs ${esc(last.opponentName || '未知对手')}</span>
        </div>
        <div class="report-damage">${
          last.won
            ? `<span class="good">零封 / 压制</span>`
            : last.draw
              ? `<span class="neutral">双方平手</span>`
              : `<span class="bad">-${last.damage || 0} 生命</span>`
        }</div>
      </section>
    `;
  }

  renderBoard(boardUnits, enemyByCell, canAct, selected) {
    let html = '';
    for (let globalRow = 0; globalRow < 8; globalRow += 1) {
      const isEnemy = globalRow < 4;
      const localRow = isEnemy ? 3 - globalRow : globalRow - 4;
      for (let col = 0; col < 7; col += 1) {
        const cell = localRow * 7 + col;
        const own = !isEnemy;
        const unit = own ? boardUnits[String(cell)] : enemyByCell.get(cell);
        const isSelected = own && selected?.area === 'board' && selected.index === cell;
        const classes = [
          'board-cell',
          own ? 'own-cell' : 'enemy-cell',
          globalRow === 3 ? 'front-row-enemy' : '',
          globalRow === 4 ? 'front-row-ally' : '',
          globalRow % 2 === 0 ? 'row-even' : 'row-odd',
          col % 2 === 0 ? 'col-even' : 'col-odd',
          unit ? 'has-unit' : '',
          isSelected ? 'is-selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const cellInner = unit
          ? this.unitToken(unit, own ? 'board' : 'enemy', cell, own ? canAct : false, isSelected)
          : own
            ? `<span class="cell-plus">${selected ? icon('plus') : ''}</span>`
            : '';
        if (own) {
          html += `<div class="${classes}" data-action="cell-target" data-area="board" data-index="${cell}" data-col="${col}" data-row="${globalRow}">${cellInner}</div>`;
        } else {
          html += `<div class="${classes}" data-col="${col}" data-row="${globalRow}">${cellInner}</div>`;
        }
      }
    }
    return html;
  }

  unitToken(unit, area, index, draggable, selected) {
    const def = ALL_UNIT_BY_ID[unit.unitId];
    if (!def) return '';
    const isEnemy = area === 'enemy';
    const itemPips = (unit.items || [])
      .slice(0, 3)
      .map((itemId) => `<span style="--item-color:${ITEM_BY_ID[itemId]?.color || '#aaa'}" data-tip-item="${itemId}">${itemArt(itemId)}</span>`)
      .join('');
    return `
      <div class="unit-token ${selected ? 'is-selected' : ''} ${isEnemy ? 'enemy-token' : ''}" ${draggable && !isEnemy ? 'draggable="true"' : ''} data-tip-unit="${unit.unitId}" data-tip-star="${unit.star}" data-uid="${esc(unit.uid || '')}" data-action="${isEnemy ? '' : 'select-unit'}" data-area="${area}" data-index="${index}" style="--cost-color:${COST_COLORS[def.cost]}">
        <span class="unit-cost">${def.cost}</span>
        <div class="token-art">${unitArt(unit.unitId)}</div>
        <span class="token-hpbar ${isEnemy ? 'is-enemy' : ''}" aria-hidden="true"><i style="width:100%"></i></span>
        <span class="token-stars">${'★'.repeat(unit.star)}</span>
        <span class="token-name">${esc(def.name)}</span>
        ${itemPips ? `<span class="token-items">${itemPips}</span>` : ''}
      </div>
    `;
  }

  renderBench(bench, canAct, selected) {
    return Array.from({ length: 9 }, (_, index) => {
      const unit = bench[index];
      const isSelected = selected?.area === 'bench' && selected.index === index;
      return `
        <div class="bench-slot ${unit ? 'has-unit' : ''} ${isSelected ? 'is-selected' : ''}" data-action="bench-target" data-index="${index}">
          ${unit ? this.unitToken(unit, 'bench', index, canAct, isSelected) : `<span class="bench-empty">${icon('plus')}</span>`}
        </div>
      `;
    }).join('');
  }

  renderShop(you, ownedCounts, canAct, boardUnitIds = new Set()) {
    const shop = you.shop || [];
    return Array.from({ length: 5 }, (_, index) => {
      const slot = shop[index];
      if (!slot?.unitId) {
        return `<div class="shop-card shop-empty" style="--delay:${index * 55}ms"><span class="empty-shop-icon">${icon('shop')}</span><small>空位</small></div>`;
      }
      const def = UNIT_BY_ID[slot.unitId];
      if (!def) return `<div class="shop-card shop-empty"></div>`;
      const owned = ownedCounts[def.id] || 0;
      const affordable = you.gold >= def.cost;
      const uniqueTrait = def.traits.find((id) => UNIQUE_TRAITS.includes(id));
      const bondTrait = def.traits.includes('warehouse');
      const onBoard = boardUnitIds.has(def.id);
      const traits = def.traits.filter((id) => !UNIQUE_TRAITS.includes(id) && id !== 'warehouse').map((id) => `<span>${traitIcon(id)} ${esc(traitName(id))}</span>`).join('');
      return `
        <button class="shop-card rarity-${def.cost} ${owned > 0 ? 'is-owned' : ''} ${!canAct ? 'is-disabled' : ''} ${!affordable ? 'is-poor' : ''} ${onBoard ? 'is-on-board' : ''}" style="--delay:${index * 55}ms" data-action="buy" data-index="${index}" data-owned="${owned}" ${!canAct ? 'disabled' : ''} data-tip-unit="${def.id}" data-tip-star="1" aria-label="${esc(def.name)}，${def.cost} 费，${owned > 0 ? `当前已持有 ${owned} 个` : '尚未持有'}" title="${owned > 0 ? `已持有 ${owned} 个 · 再购买可继续合成升星` : `招募 ${def.name}`}">
          <div class="shop-card-glow"></div>
          <i class="shop-deal-shine" aria-hidden="true"></i>
          <span class="shop-cost">${sunIcon()}${def.cost}</span>
          ${onBoard ? `<span class="shop-on-board">${icon('check')} 已上阵</span>` : ''}
          ${uniqueTrait ? `<span class="shop-unique-flag" title="${esc(TRAITS[uniqueTrait]?.summary || '五费专属羁绊')}">${icon('spark')} 专属</span>` : ''}
          ${bondTrait ? `<span class="shop-bond-flag" title="仓库之缘：同时上场香澄与有咲，提高全队技能暴击伤害">${icon('spark')} 仓库之缘</span>` : ''}
          ${owned ? `<span class="owned-pill">${icon('check')} 已持有 ${owned}</span>` : ''}
          <div class="shop-art">${unitArt(def.id)}</div>
          <div class="shop-info">
            <b>${esc(def.name)}</b>
            <span class="shop-traits">${traits}</span>
          </div>
          <span class="shop-role">${esc(def.role)}</span>
          <span class="shop-buy-cue">${icon('plus')}</span>
        </button>
      `;
    }).join('');
  }

  renderInspector(selected) {
    const { unit } = selected;
    const def = ALL_UNIT_BY_ID[unit.unitId];
    if (!def) return '';
    const itemIds = unit.items || [];
    const sellValue = def.cost * (unit.star === 3 ? 9 : unit.star === 2 ? 3 : 1);
    const mult = starStatMultiplier(def.cost, unit.star);
    const boost = Number(unit.statBoost) || 1;
    const stats = {
      hp: def.hp * mult * boost + (unit.bonusHp || 0),
      atk: def.atk * mult * boost,
      as: def.as * boost,
      armor: def.armor * boost,
      mr: (def.mr ?? 20) * boost,
      critChance: 0,
      critDamage: 0,
      damageAmp: 1 + (unit.bonusDamageAmp || 0),
      lifesteal: 0,
      ap: 1,
      cdr: 0,
    };
    for (const itemId of itemIds) {
      const itemStats = ITEM_BY_ID[itemId]?.stats || {};
      stats.hp += itemStats.hp || 0;
      stats.atk += itemStats.atk || 0;
      stats.as *= 1 + (itemStats.asPct || 0);
      stats.armor += itemStats.armor || 0;
      stats.mr += itemStats.mr || 0;
      stats.critChance += itemStats.critChance || 0;
      stats.critDamage += itemStats.critDamage || 0;
      stats.damageAmp += itemStats.damageAmp || 0;
      stats.lifesteal += itemStats.lifesteal || 0;
      stats.ap += itemStats.ap || 0;
      stats.cdr += itemStats.cooldownReduction || 0;
    }
    if (itemIds.includes('tri_head')) {
      stats.hp *= 3;
      stats.as *= 6;
    }
    const pct = (value, digits = 0) => `${(value * 100).toFixed(digits)}%`;
    const num = (value) => Math.round(value).toLocaleString('zh-CN');
    const statCells = [
      ['生命', num(stats.hp)],
      ['攻击', num(stats.atk)],
      ['攻速', `${stats.as.toFixed(2)}/秒`],
      ['物抗', num(stats.armor)],
      ['魔抗', num(stats.mr)],
      ['射程', `${def.range}`],
      ['暴击', pct(stats.critChance)],
      ['暴伤', `+${pct(stats.critDamage)}`],
      ['增伤', `+${pct(stats.damageAmp - 1)}`],
      ['吸血', pct(stats.lifesteal)],
      ['法强', `×${stats.ap.toFixed(2)}`],
      ['急速', pct(stats.cdr)],
    ];
    const statsHtml = statCells
      .map(([label, value]) => `<div class="inspector-stat" title="${label}：${value}"><span>${label}</span><b>${value}</b></div>`)
      .join('');
    const liveTraits = new Map((this.state?.you?.traits || []).map((trait) => [trait.id, trait]));
    const traitPills = def.traits
      .map((id) => {
        const live = liveTraits.get(id);
        const thresholds = TRAITS[id]?.thresholds || [];
        const countText = thresholds.length ? ` ${live?.count || 0}/${thresholds.join('/')}` : '';
        return `<span class="trait-pill ${live?.active ? 'is-active' : ''}" style="--pill:${TRAITS[id]?.color || '#aaa'}">${traitIcon(id)} ${esc(traitName(id))}${countText}</span>`;
      })
      .join('');
    const traitRows = def.traits.map((id) => {
      const info = TRAITS[id] || {};
      const live = liveTraits.get(id);
      const count = live?.count || 0;
      const thresholds = info.thresholds || live?.thresholds || [];
      const active = Boolean(live?.active);
      const currentText =
        live?.currentText ||
        info.tiers?.find((tier) => tier.count <= count)?.text ||
        info.summary ||
        '暂无描述';
      const categoryLabel = info.category === 'origin' ? '种族' : info.category === 'class' ? '职业' : info.category === 'bond' ? '组合' : '专属';
      return `
        <div class="inspector-trait-row ${active ? 'is-active' : ''}" style="--trait-accent:${info.color || '#9eb58e'}">
          <div class="inspector-trait-head">
            <span class="inspector-trait-icon">${traitIcon(id)}</span>
            <b>${esc(traitName(id))}</b>
            <span class="inspector-trait-category">${categoryLabel}</span>
            <span class="inspector-trait-count">${count}/${thresholds.join('/')}</span>
            <em>${active ? '已激活' : '未激活'}</em>
          </div>
          <p>${esc(currentText)}</p>
        </div>
      `;
    }).join('');
    const abilityValueText = (value) => (def.ability.kind === 'buff' ? `×${value}` : num(value));
    const abilityValues = (def.ability.values || []).slice(0, 3).map(abilityValueText).join(' / ');
    const currentAbilityValue = def.ability.values?.[unit.star - 1] != null
      ? abilityValueText(def.ability.values[unit.star - 1])
      : '';
    const abilityCooldown = Math.max(1.2, def.ability.cooldown * (1 - Math.min(0.5, stats.cdr)));
    const equipped = itemIds
      .map((itemId, index) => itemPill(itemId, {
        removable: true,
        area: selected.area,
        index: selected.index,
        unitIndex: index,
      }))
      .join('');
    return `
      <section class="unit-inspector" style="--cost:${COST_COLORS[def.cost]}">
        <button class="inspector-close" data-action="clear-selection" title="关闭">×</button>
        <div class="inspector-head">
          <div class="inspector-art"><span class="inspector-cost-badge">${def.cost}</span>${unitArt(def.id)}</div>
          <div class="inspector-title">
            <span class="tiny-label">${selected.area === 'board' ? '已在草坪' : '备战席'} · 点击弈子查看完整资料</span>
            <h3>${esc(def.name)}</h3>
            <div class="inspector-stars">${stars(unit.star)} <span>${def.cost} 费 · ${esc(def.role || '')}</span>${rowHintBadge(def)}</div>
            ${unit.star === 3 ? `<span class="three-star-badge">${def.cost === 5 ? `三星五费 · 基础数值 +${FIVE_STAR_THREE_BASE_BONUS * 100}%` : '三星强化 · 技能效果 +35%'}</span>` : ''}
            <div class="inspector-traits">${traitPills}</div>
          </div>
        </div>
        <div class="inspector-section-label">完整数值 <span>含星级 / 装备 / 加成</span></div>
        <div class="inspector-stat-grid">${statsHtml}</div>
        <div class="inspector-section-label">所属羁绊 <span>向下滚动查看完整羁绊与技能</span></div>
        <div class="inspector-trait-list">${traitRows}</div>
        <div class="inspector-ability">
          <b>${abilityEmoji(def.ability.icon)} ${esc(def.ability.name)}</b>
          <p>${esc(def.ability.desc)}</p>
          <div class="inspector-ability-meta">
            ${def.ability.kind === 'passive'
              ? '<span>被动 · 攻击 18/18/16 次后切换鱼骨头</span>'
              : `<span>冷却 ${abilityCooldown.toFixed(1)} 秒</span><span>初始 ${def.ability.initial ?? '—'} 秒</span>`}
            ${abilityValues ? `<span>数值 ${abilityValues}</span>` : ''}
            ${currentAbilityValue ? `<span>当前 ${unit.star} 星 ${currentAbilityValue}</span>` : ''}
          </div>
        </div>
        ${def.lore ? `<p class="inspector-lore">${esc(def.lore)}</p>` : ''}
        <div class="inspector-items">
          <span class="tiny-label">装备 ${equipped ? `${itemIds.length}/3` : '空'}</span>
          <div class="equipped-items">${equipped || `<span class="equipped-empty">${icon('spark')} 从下方装备栏选择装备，再点击这个弈子</span>`}</div>
        </div>
        <div class="inspector-actions">
          <button class="button small ghost danger-text" data-action="sell-selected">${icon('leave')} 出售 +${sellValue}</button>
          <span>点击空格移动 · 拖动可换位</span>
        </div>
      </section>
    `;
  }

  // ———————————————————————— 战斗与结算画面 ————————————————————————

  renderSpectator() {
    if (!this.state) return;
    this.destroyBattle();
    this.setScreen('spectator');
    const { you, room, players } = this.state;
    const sorted = [...players].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      return (a.placement || 99) - (b.placement || 99) || b.hp - a.hp;
    });
    const standings = sorted
      .map((p, i) => `
        <div class="spectate-row ${p.id === you.id ? 'is-self' : ''} ${p.eliminated ? 'is-out' : ''}">
          <span class="standing-rank">${p.eliminated ? p.placement || '-' : i + 1}</span>
          ${avatarHTML(p.avatar, 'small-avatar')}
          <b>${esc(p.name)}</b>
          <span>Lv.${p.level}</span>
          <span class="spectate-hp">${p.hp} HP</span>
          <span>${p.eliminated ? '已淘汰' : '仍在战斗'}</span>
        </div>
      `)
      .join('');
    this.setApp(`
      <div class="screen spectator-screen">
        <div class="spectator-bg"></div>
        <header class="site-top" data-window-drag>
          <div class="mini-brand"><span class="brand-leaf">🌿</span><b>僵顶之战</b><em>SPECTATOR</em></div>
          <div class="site-actions">
            <button class="text-button" data-action="open-help">${icon('help')} 玩法</button>
            <button class="text-button danger" data-action="open-leave">${icon('leave')} 离开</button>
          </div>
        </header>
        <main class="spectator-main">
          <div class="spectator-card">
            <div class="spectator-avatar">${avatarArt(you.avatar)}</div>
            <div class="modal-eyebrow">ELIMINATED · 第 ${you.placement || '?'} 名</div>
            <h1>你的草坪暂时安静了。</h1>
            <p>${esc(you.name)}，你已离开本局。其他园丁还在战斗，你可以留在这里等待最终结果。</p>
            <div class="spectator-stats">
              <span><small>坚持回合</small><b>${roundLabel(room.round)}</b></span>
              <span><small>最终名次</small><b>#${you.placement || '?'}</b></span>
              <span><small>当前等级</small><b>Lv.${you.level}</b></span>
            </div>
            <div class="spectator-inventory">
              <span>装备栏</span>
              <div>${(you.items || []).map((id) => `<i data-tip-item="${id}">${itemArt(id)}</i>`).join('') || '<small>暂无装备</small>'}</div>
              <em>${removerArt()} 拆卸器 ×${you.removers || 0}</em>
            </div>
            <div class="spectator-actions">
              <button class="button ghost" data-action="back-title">返回主界面</button>
              <button class="button primary" data-action="stay-spectate">继续观战</button>
            </div>
          </div>
          <aside class="spectator-board">
            <h3>实时战况</h3>
            <div class="spectate-list">${standings}</div>
            <p class="modal-copy">观战模式下无法操作阵容。对局结束后会显示最终排名。</p>
          </aside>
        </main>
      </div>
    `);
  }

  renderResult() {
    if (!this.state) return;
    this.destroyBattle();
    this.setScreen('result');
    const { you, players, room } = this.state;
    const sorted = [...players].sort((a, b) => (a.placement || 99) - (b.placement || 99));
    const winner = sorted.find((p) => p.placement === 1) || sorted[0];
    const selfPlacement = you.placement || sorted.findIndex((p) => p.id === you.id) + 1;
    const isWin = selfPlacement === 1;
    const isTopThree = selfPlacement <= 3;
    const soundKey = `${room.id}:${selfPlacement}`;
    if (this.resultSoundKey !== soundKey) {
      this.resultSoundKey = soundKey;
      if (isWin) this.sound.victory();
      else if (isTopThree) this.sound.ready();
      else this.sound.elimination();
    }
    const confetti = isWin
      ? Array.from({ length: 24 }, (_, i) => {
          const left = Math.random() * 100;
          const delay = Math.random() * 2;
          const duration = 2.5 + Math.random() * 2.5;
          const color = ['#ffd75a', '#9cf06f', '#ff9a63', '#d5a1ff', '#8fe8ff'][i % 5];
          return `<i style="left:${left}%;animation-delay:${delay}s;animation-duration:${duration}s;background:${color}"></i>`;
        }).join('')
      : '';
    const rows = sorted
      .map(
        (p) => `
        <div class="result-row ${p.id === you.id ? 'is-self' : ''} ${p.placement === 1 ? 'is-winner' : ''}">
          <span class="result-rank">${p.placement || '-'}</span>
          ${avatarHTML(p.avatar, 'small-avatar')}
          <b>${esc(p.name)}${p.id === you.id ? '<em>你</em>' : ''}${p.isBot ? '<em class="bot-tag">BOT</em>' : ''}</b>
          <span>Lv.${p.level}</span>
          <span>${p.eliminated ? `${p.hp} HP` : `存活 · ${p.hp} HP`}</span>
          <span class="result-wins">${p.wins || 0} 胜</span>
        </div>
      `,
      )
      .join('');
    this.setApp(`
      <div class="screen result-screen ${isWin ? 'is-champion' : ''}">
        <div class="result-bg"></div>
        <div class="result-confetti">${confetti}</div>
        <main class="result-main">
          <div class="result-hero">
            <div class="result-crest">${isWin ? icon('crown') : isTopThree ? icon('spark') : icon('leaf')}</div>
            <div class="modal-eyebrow">${isWin ? 'CHAMPION OF THE LAWN' : isTopThree ? 'TOP THREE FINISH' : 'MATCH COMPLETE'}</div>
            <h1>${isWin ? '草坪之王' : isTopThree ? '光荣退场' : '下一局，再种回来'}</h1>
            <p>${isWin ? '你守住了最后一缕阳光，所有僵尸和园丁都记住了你的名字。' : isTopThree ? `你打进了前三，最终获得第 ${selfPlacement} 名。草坪会记住这场战斗。` : `你最终获得第 ${selfPlacement} 名。调整阵容，再来一局吧。`}</p>
            <div class="result-your-rank">
              <span class="result-legend">${avatarArt(you.avatar)}</span>
              <span class="result-place">#${selfPlacement}</span>
              <span><small>${esc(legendOf(you.legend).name)} · 你的最终排名</small><b>${esc(you.name)}</b><span>${room.roundLabel} 回合 · ${room.difficulty ? (DIFFICULTIES[room.difficulty]?.label || '标准') : '标准'}</span></span>
            </div>
            <div class="result-actions">
              ${this.mode === 'solo' ? `<button class="button primary big" data-action="play-again">${icon('refresh')} 再种一局</button>` : ''}
              <button class="button ghost big" data-action="open-match-summary">${icon('users2')} 对局结算</button>
              <button class="button ${this.mode === 'solo' ? 'ghost' : 'primary'} big" data-action="back-title">${icon('leave')} 返回主界面</button>
            </div>
          </div>
          <aside class="result-board">
            <div class="result-board-head">
              <div><span class="panel-kicker">FINAL STANDINGS</span><h2>最终排名</h2></div>
              <div class="winner-chip">${icon('crown')} ${esc(winner?.name || '未知')}</div>
            </div>
            <div class="result-list">${rows}</div>
            <div class="result-footer-copy">对局共 ${room.round} 个回合 · 服务器生成 · 每个弈子都尽力了</div>
          </aside>
        </main>
        <footer class="title-footer"><span>僵顶之战 · LAWN OF LEGENDS</span><span>非官方同人作品</span></footer>
      </div>
    `);
    // 结算页排名：名次行从下往上错峰落位（模式 h 入场）。
    this.animateRowReflow('.result-screen .result-row', null, { duration: 260, enter: true });
  }

  // ———————————————————————— 交互 ————————————————————————

  handleAction(action, target, event) {
    // 记录最近一次真实触发元素：JS .click() 不会移动焦点，弹窗需要它作为展开原点与焦点归还目标。
    this.lastActionTarget = target instanceof HTMLElement ? target : null;
    this.lastActionTime = performance.now();
    switch (action) {
      case 'open-profile':
      case 'edit-profile':
        this.profileReturn = target.dataset.return || null;
        this.openProfileModal();
        break;
      case 'select-legend':
        if (!this.settings.unlockedLegends.includes(target.dataset.legend)) {
          this.showToast('这位小小英雄还在关卡奖励里，先去草坪书架翻开对应的书页吧。', 'info');
          break;
        }
        $$('.legend-choice').forEach((b) => {
          b.classList.toggle('is-selected', b === target);
          const check = $('.legend-choice-check', b);
          if (check) check.innerHTML = b === target ? icon('check') : (b.classList.contains('is-locked') ? icon('lock') : '');
        });
        this.sound.click();
        break;
      case 'save-profile':
        this.saveProfileFromModal();
        break;
      case 'save-nickname':
        this.saveNicknameFromSettings();
        break;
      case 'open-augment':
        this.openAugmentModal();
        break;
      case 'choose-augment': {
        const cardId = target.dataset.cardId;
        const choices = $$('.augment-choice');
        if (!cardId || choices.some((choice) => choice.disabled)) break;
        choices.forEach((choice) => {
          choice.disabled = true;
          choice.classList.toggle('is-picked', choice === target);
        });
        const draft = target.closest('.augment-draft');
        draft?.classList.add('is-picking');
        if (draft && !draft.querySelector('.augment-pick-flash')) {
          const pickFlash = document.createElement('i');
          pickFlash.className = 'augment-pick-flash';
          pickFlash.setAttribute('aria-hidden', 'true');
          draft.appendChild(pickFlash);
        }
        this.sound.click();
        this.sendAction({ type: 'chooseAugment', cardId }).then((result) => {
          if (result?.ok) {
            const cardName = AUGMENT_BY_ID[cardId]?.name || '加成卡';
            setTimeout(() => {
              this.closeModal();
              this.sound.success?.();
              this.showToast(`抽取完成：「${cardName}」已生效。`, 'success', 2600);
              if (this.state?.you) this.renderGame();
            }, 260);
          } else {
            choices.forEach((choice) => {
              choice.disabled = false;
              choice.classList.remove('is-picked');
            });
            target.closest('.augment-draft')?.classList.remove('is-picking');
          }
        });
        break;
      }
      case 'open-campaign':
        this.openCampaign();
        break;
      case 'campaign-book':
        this.openCampaignBook(target.dataset.book);
        break;
      case 'campaign-back':
        this.backToCampaignShelf();
        break;
      case 'campaign-start':
        this.startCampaignLevel(target.dataset.level);
        break;
      case 'campaign-shelf':
        this.exitCampaignToShelf();
        break;
      case 'campaign-retry':
        this.retryCampaignLevel(target.dataset.level);
        break;
      case 'campaign-next':
        this.nextCampaignLevel(target.dataset.level);
        break;
      case 'campaign-title':
        this.exitCampaignToTitle();
        break;
      case 'open-settings':
        this.openSettingsModal();
        break;
      case 'open-settings-focus':
        this.openSettingsModal();
        setTimeout(() => {
          const section = document.querySelector('.settings-section.collab-setting');
          if (!section) return;
          section.scrollIntoView({ block: 'center', behavior: 'smooth' });
          section.classList.add('settings-focus-flash');
          setTimeout(() => section.classList.remove('settings-focus-flash'), 2000);
        }, 260);
        break;
      case 'set-window-mode':
        this.setWindowMode(target.dataset.windowMode);
        break;
      case 'set-motion-quality':
        this.setMotionQuality(target.dataset.motionQuality);
        break;
      case 'set-ui-theme':
        this.setUiTheme(target.dataset.uiTheme);
        break;
      case 'open-match-history':
        this.openMatchHistory();
        break;
      case 'open-match-summary': {
        const summaryMatch = this.lastMatchSummary || loadMatchHistory()[0];
        if (!summaryMatch) {
          this.showToast('还没有可查看的对局结算。', 'info');
          break;
        }
        this.modalData = {};
        this.openMatchSummary(summaryMatch);
        break;
      }
      case 'summary-select':
        this.summaryPlayerId = target.dataset.playerId;
        this.renderMatchSummaryModal();
        break;
      case 'history-open': {
        const historyMatch = loadMatchHistory().find((entry) => entry.id === target.dataset.historyId);
        if (!historyMatch) {
          this.showToast('这条记录不存在或已被清理。', 'info');
          this.renderMatchHistoryModal();
          break;
        }
        this.modalData = { fromHistory: true };
        this.openMatchSummary(historyMatch);
        break;
      }
      case 'history-clear':
        saveMatchHistory([]);
        this.showToast('对局记录已清空。', 'success');
        this.renderMatchHistoryModal();
        break;
      case 'open-codex':
        this.openCodex(target.dataset.tab || 'units');
        break;
      case 'codex-tab':
        this.codexTab = target.dataset.tab || 'units';
        this.renderCodex();
        break;
      case 'codex-cost':
        this.codexCost = Number(target.dataset.cost) || 0;
        this.renderCodex();
        break;
      case 'codex-unit':
        this.openCodexUnit(target.dataset.unitId);
        break;
      case 'select-board-theme':
        if (!this.settings.unlockedThemes.includes(target.dataset.theme)) {
          this.showToast('这块棋盘还在关卡奖励里，先去草坪书架完成挑战吧。', 'info');
          break;
        }
        this.updateSetting('boardTheme', target.dataset.theme, { rerender: true });
        break;
      case 'reset-ui-calibration':
        this.settings.uiScale = 1;
        this.settings.offsetX = 0;
        this.settings.offsetY = 0;
        this.settings.calibrationGuides = false;
        this.applySettings();
        this.renderSettingsModal();
        this.showToast('界面校正已重置。', 'success');
        break;
      case 'run-network-check':
        this.runNetworkCheck();
        break;
      case 'open-tutorial':
        this.openTutorialModal(0);
        break;
      case 'tutorial-page':
        this.openTutorialModal(Number(target.dataset.page) || 0);
        break;
      case 'tutorial-skip':
        if (this.tutorial?.active) {
          this.tutorial = null;
          this.settings.tutorialDone = true;
          this.saveSettings();
          if (this.screen === 'game') this.renderGame();
          this.showToast('已跳过实战教程，可以自由练习。', 'info');
        } else {
          this.settings.tutorialDone = true;
          this.saveSettings();
          this.closeModal();
        }
        break;
      case 'start-tutorial':
        this.startTutorial();
        break;
      case 'select-item': {
        const nextIndex = Number(target.dataset.itemIndex);
        this.selectedItemIndex = this.selectedItemIndex === nextIndex ? null : nextIndex;
        this.selectedTool = null;
        this.selected = null;
        this.renderGame();
        if (this.selectedItemIndex != null) {
          const item = ITEM_BY_ID[this.state?.you?.items?.[this.selectedItemIndex]];
          if (item) {
            this.showToast(`已选择「${item.name}」，点击棋盘或备战席上的弈子即可装备。`, 'info', 2600);
          }
        }
        this.sound.click();
        break;
      }
      case 'select-remover': {
        this.selectedTool = this.selectedTool === 'remover' ? null : 'remover';
        this.selectedItemIndex = null;
        this.selected = null;
        this.renderGame();
        if (this.selectedTool === 'remover') {
          this.showToast('已选择装备拆卸器，点击一个弈子拆下它的全部装备。', 'info', 2800);
        }
        this.sound.click();
        break;
      }
      case 'select-duplicator': {
        this.selectedTool = this.selectedTool === 'duplicator' ? null : 'duplicator';
        this.selectedItemIndex = null;
        this.selected = null;
        this.renderGame();
        if (this.selectedTool === 'duplicator') {
          this.showToast('已选择弈子复制器，点击一个弈子复制一个一星复制体。', 'info', 2800);
        }
        this.sound.click();
        break;
      }
      case 'unequip-item':
        this.sendAction({
          type: 'unequipItem',
          area: target.dataset.area,
          index: Number(target.dataset.index),
          itemIndex: Number(target.dataset.itemIndex),
        }).then((result) => {
          if (result?.ok) {
            this.selectedItemIndex = null;
            this.sound.place();
            const itemName = ITEM_BY_ID[result.itemId]?.name || '装备';
            this.showToast(`「${itemName}」已放回装备栏。`, 'info', 2200);
          }
        });
        break;
      case 'legend-emote': {
        const legend = legendOf(this.state?.you?.legend);
        const lines = legend.id === 'zomboss'
          ? [legend.quote, '“脑子不是万能的，但没有脑子是万万不能的。”', '“让我看看你的阵容……然后拆掉它。”', '“僵尸也会买装备，只是不付钱。”']
          : [legend.quote, '“再给我一颗向日葵，我还能打。”', '“别担心，我的玉米卷还热着。”', '“僵尸不可怕，空牌库才可怕。”'];
        this.showToast(lines[Math.floor(Math.random() * lines.length)], 'info', 2600);
        this.sound.click();
        break;
      }
      case 'open-solo':
        this.openSoloModal();
        break;
      case 'select-difficulty':
        this.difficulty = target.dataset.difficulty || 'normal';
        this.openSoloModal();
        break;
      case 'start-solo':
        this.startSolo();
        break;
      case 'open-lan':
        this.openLanModal();
        break;
      case 'refresh-lan':
        this.refreshLan();
        break;
      case 'open-ip':
        this.openIpModal();
        break;
      case 'connect-ip':
        this.connectToIp();
        break;
      case 'create-room':
        this.createNetworkRoom();
        break;
      case 'join-room':
        this.joinRoom(target.dataset.base, target.dataset.roomId);
        break;
      case 'close-modal':
        this.closeModal();
        break;
      case 'loading-back':
        this.net.close();
        this.state = null;
        this.clearSession();
        this.renderTitle();
        break;
      case 'open-help':
        this.openHelpModal();
        break;
      case 'toggle-sound': {
        const enabled = this.sound.toggle();
        this.settings.soundEnabled = enabled;
        this.saveSettings();
        $$('[data-action="toggle-sound"]').forEach((button) => {
          button.innerHTML = icon(enabled ? 'sound' : 'mute');
          button.title = enabled ? '关闭声音' : '开启声音';
        });
        if (this.modal === 'settings') this.refreshSettingLabels();
        break;
      }
      case 'copy-address':
      case 'copy-local-url': {
        const local = this.networkInfo?.lanUrl || this.networkInfo?.localUrl || '';
        this.copyText(target.dataset.copy || (local || this.networkDisplayUrl() || '').replace(/^https?:\/\//, ''));
        break;
      }
      case 'ready':
        this.sendAction({ type: 'ready', value: target.dataset.value === 'true' }, { sound: 'ready' });
        break;
      case 'start-game':
        this.sendAction({ type: 'startGame' }, { sound: 'ready' });
        break;
      case 'buy':
        this.buyFromShop(Number(target.dataset.index));
        break;
      case 'select-unit': {
        if (!this.state?.you?.canAct) {
          this.showUnitTooltip(target, { clientX: event.clientX, clientY: event.clientY });
          break;
        }
        const area = target.dataset.area;
        const index = Number(target.dataset.index);
        if (this.selectedTool === 'duplicator') {
          this.selectedTool = null;
          this.sendAction({ type: 'useDuplicator', area, index }).then((result) => {
            if (result?.ok) {
              this.selected = { area, index };
              this.sound.place();
              this.showToast(`已复制 ${ALL_UNIT_BY_ID[result.unitId]?.name || '弈子'}，复制器剩余 ${result.duplicators ?? 0} 个。`, 'success', 2600);
              if (this.state?.you) this.renderGame();
            }
          });
          break;
        }
        if (this.selectedTool === 'remover') {
          this.selectedTool = null;
          this.sendAction({ type: 'useRemover', area, index }).then((result) => {
            if (result?.ok) {
              this.selected = { area, index };
              this.sound.place();
              this.showToast(`拆下 ${result.removed?.length || 0} 件装备，拆卸器剩余 ${result.removers ?? 0} 个。`, 'success', 2600);
              if (this.state?.you) this.renderGame();
            }
          });
          break;
        }
        if (this.selectedItemIndex != null) {
          const itemIndex = this.selectedItemIndex;
          const itemName = ITEM_BY_ID[this.state?.you?.items?.[itemIndex]]?.name || '装备';
          this.selectedItemIndex = null;
          this.sendAction({ type: 'equipItem', itemIndex, area, index }).then((result) => {
            if (result?.ok) {
              this.selected = { area, index };
              this.sound.place();
              this.showToast(`「${itemName}」已装备。`, 'success', 2200);
              if (this.screen === 'game' && this.state?.you) this.renderGame();
            }
          });
          break;
        }
        if (this.selected && this.selected.area === area && this.selected.index === index) {
          this.selected = null;
        } else {
          this.selected = { area, index };
        }
        this.renderGame();
        this.sound.place();
        break;
      }
      case 'cell-target': {
        const index = Number(target.dataset.index);
        if (!this.selected || !this.state?.you?.canAct) return;
        this.sendMove(this.selected, { area: 'board', index });
        break;
      }
      case 'bench-target': {
        const index = Number(target.dataset.index);
        if (!this.selected || !this.state?.you?.canAct) return;
        this.sendMove(this.selected, { area: 'bench', index });
        break;
      }
      case 'clear-selection':
        this.selected = null;
        this.selectedItemIndex = null;
        this.selectedTool = null;
        this.renderGame();
        break;
      case 'sell-selected':
        this.sellSelected();
        break;
      case 'auto-arrange':
        this.sendAction({ type: 'autoArrange' }, { sound: 'place' }).then((result) => {
          if (result?.ok) this.selected = null;
        });
        break;
      case 'toggle-shop-lock': {
        this.sendAction({ type: 'toggleShopLock' }).then((result) => {
          if (result?.ok) {
            this.sound.lock?.();
            this.showToast(result.locked ? '商店已锁定，下一回合会保留并自动解锁。' : '商店已解锁。', 'info', 2400);
            if (this.state?.you) this.renderGame();
          }
        });
        break;
      }
      case 'reroll':
        this.sendAction({ type: 'reroll' }, { sound: 'reroll' });
        break;
      case 'buy-xp':
        this.sendAction({ type: 'buyXp' }).then((result) => {
          if (result?.ok) {
            if (result.levelUp) {
              this.sound.levelup();
              this.showToast('等级提升！可上阵更多弈子，高费弈子出现率也提高了。', 'success');
            } else {
              this.sound.click();
            }
          }
        });
        break;
      case 'scout-player':
        {
          const id = target.dataset.playerId;
          if (target.dataset.self === 'true') {
            this.scoutedId = null;
          } else {
            this.scoutedId = this.scoutedId === id ? null : id;
          }
          this.renderGame();
          this.sound.click();
        }
        break;
      case 'clear-scout':
        this.scoutedId = null;
        this.renderGame();
        break;
      case 'open-leave':
        this.openLeaveModal();
        break;
      case 'confirm-leave':
        this.leaveGame();
        break;
      case 'back-title':
        this.leaveGame({ alreadyOver: true });
        break;
      case 'play-again':
        this.playAgain();
        break;
      case 'stay-spectate':
        this.showToast('你可以留在这里查看实时战况。', 'info');
        break;
      case 'dismiss-elimination':
        this.eliminationShown = true;
        this.closeModal();
        break;
      default:
        break;
    }
  }

  async sendAction(action, { sound = null } = {}) {
    if (!this.net.token) {
      this.showToast('连接已断开，请重新进入房间。', 'error');
      return null;
    }
    try {
      const result = await this.net.action(action);
      if (result?.ok && sound && this.sound[sound]) this.sound[sound]();
      if (result?.merged) this.showToast('三合一成功，弈子升星了！', 'success');
      return result;
    } catch (error) {
      this.showToast(error.message, 'error');
      this.sound.error();
      return null;
    }
  }

  async buyFromShop(index) {
    if (!this.state?.you?.canAct) return;
    const result = await this.sendAction({ type: 'buy', index });
    if (result?.ok) {
      this.sound.buy();
      if (result.merged) this.sound.levelup();
    }
  }

  sendMove(from, to) {
    if (!from) return;
    const same = from.area === to.area && from.index === to.index;
    if (same) return;
    this.lastPlacedTarget = { area: to.area, index: to.index };
    this.sendAction({ type: 'move', from: { area: from.area, index: from.index }, to });
    this.selected = null;
  }

  sellSelected() {
    const selected = this.getSelectedUnit();
    if (!selected) return;
    this.sendAction({ type: 'sell', area: selected.area, index: selected.index }, { sound: 'sell' }).then((result) => {
      if (result?.ok) this.selected = null;
    });
  }

  // ———————————————————————— 关卡模式 / 草坪书架 —————————————————————~~~

  openCampaign() {
    if (this.state) {
      this.showToast('请先结束当前对局，再来翻阅草坪书架。', 'info');
      return;
    }
    this.campaignView = 'shelf';
    this.campaignBookId = 'lawn';
    this.modal = 'campaign';
    this.renderCampaignModal();
    this.sound.click();
  }

  renderCampaignModal() {
    this.openModal(this.campaignView === 'book' ? this.campaignBookMarkup() : this.campaignShelfMarkup(), 'campaign-modal');
  }

  campaignShelfMarkup() {
    const books = CAMPAIGN_BOOKS.map((book, index) => {
      const completed = this.campaignCompletedCount(book.id);
      const isOpen = book.unlocked;
      return `
        <button class="campaign-book ${isOpen ? 'is-open' : 'is-sealed'}" style="--book-color:${book.color};--book-accent:${book.accent}" data-action="campaign-book" data-book="${book.id}" aria-label="打开《${esc(book.title)}》">
          <span class="book-spine">
            <span class="book-spine-top">${book.symbol}</span>
            <span class="book-spine-title">${esc(book.title)}</span>
            <span class="book-spine-number">第 ${['一', '二', '三', '四', '五'][index] || index + 1} 册</span>
            <span class="book-spine-count">10 关</span>
          </span>
          <span class="book-face">
            <span class="book-face-kicker">${isOpen ? 'BOOK OF TRIALS' : 'SEALED VOLUME'}</span>
            <b>${esc(book.title)}</b>
            <em>${esc(book.subtitle)}</em>
            <span class="book-face-foot">
              <i>${isOpen ? `${completed}/10 已完成` : '即将开放'}</i>
              <span>${isOpen ? '翻开书页' : '被藤蔓封住'} ${icon(isOpen ? 'arrow' : 'lock')}</span>
            </span>
          </span>
        </button>
      `;
    }).join('');
    return `
      <button class="modal-close" data-action="close-modal" aria-label="关闭书架">×</button>
      <div class="campaign-shell">
        <div class="campaign-head">
          <div>
            <div class="modal-eyebrow">DAVE'S BOOKSHELF · STORY MODE</div>
            <h2 class="modal-title">草坪书架</h2>
            <p class="modal-copy">每一册书记录十个关卡。完成当前书页的挑战，才能继续往后翻；通关还能解锁新棋盘和小小英雄。</p>
          </div>
          <div class="campaign-progress-card">
            <small>草坪试炼进度</small>
            <b>${this.campaignCompletedCount('lawn')}<span>/10</span></b>
            <div class="campaign-progress-track"><i style="width:${this.campaignCompletedCount('lawn') * 10}%"></i></div>
          </div>
        </div>
        <div class="bookshelf">
          <div class="shelf-top-rail"></div>
          <div class="bookshelf-row">${books}</div>
          <div class="shelf-plank"><span></span></div>
          <div class="bookshelf-note">${icon('book')} 每册十关 · 通关进度与奖励会自动保存在本机</div>
        </div>
        <div class="campaign-reward-strip">
          <span>${icon('spark')} 关卡奖励</span>
          <b>落日草坪</b><b>潘妮</b><b>屋顶花园</b><b>阳光小葵</b>
        </div>
      </div>
    `;
  }

  campaignBookMarkup() {
    const book = campaignBookById(this.campaignBookId) || CAMPAIGN_BOOKS[0];
    const completed = this.campaignCompletedCount(book.id);
    const cards = book.levels.map((level) => {
      const done = Boolean(this.settings.campaign?.[level.id]?.completed);
      const unlocked = campaignLevelUnlocked(this.settings, book, level);
      const difficulty = campaignDifficulty(level);
      const conditionText = campaignObjectiveText(level);
      return `
        <button class="campaign-level ${done ? 'is-done' : ''} ${unlocked ? 'is-open' : 'is-locked'}" data-action="campaign-start" data-level="${level.id}" aria-disabled="${unlocked ? 'false' : 'true'}">
          <span class="campaign-level-index">${done ? icon('check') : String(level.index).padStart(2, '0')}</span>
          <span class="campaign-level-copy">
            <span class="campaign-level-kicker">${done ? 'CLEARED' : unlocked ? 'CHALLENGE' : 'LOCKED'}</span>
            <b>${esc(level.title)}</b>
            <em>${esc(level.subtitle)}</em>
            <span class="campaign-level-objective">${esc(conditionText)}</span>
            <span class="campaign-level-meta">
              <i style="--diff-color:${difficulty.color}">${esc(difficulty.label)}</i>
              <span>${level.reward ? `奖励：${esc(level.reward.name)}` : '战术笔记 +1'}</span>
            </span>
          </span>
          <span class="campaign-level-reward">${level.reward?.type === 'legend' ? avatarArt(LEGEND_BY_ID[level.reward.id]?.avatar || 'dave') : level.reward?.type === 'theme' ? `<i class="campaign-theme-swatch" style="--theme-swatch:${BOARD_THEMES.find((t) => t.id === level.reward.id)?.color || '#82d95b'}"></i>` : icon('book')}</span>
          ${done ? '<span class="campaign-level-stamp">已通关</span>' : unlocked ? '' : `<span class="campaign-level-stamp">${icon('lock')} 未解锁</span>`}
        </button>
      `;
    }).join('');
    return `
      <button class="modal-close" data-action="close-modal" aria-label="关闭关卡">×</button>
      <div class="campaign-shell campaign-book-view">
        <div class="campaign-book-head">
          <button class="campaign-back" data-action="campaign-back">${icon('arrow')} 返回书架</button>
          <div>
            <div class="modal-eyebrow">VOLUME ${['一', '二', '三'][CAMPAIGN_BOOKS.findIndex((b) => b.id === book.id)] || ''} · 10 CHAPTERS</div>
            <h2 class="modal-title">${esc(book.title)}</h2>
            <p class="modal-copy">${esc(book.subtitle)} · ${esc(book.author)}</p>
          </div>
          <div class="campaign-book-progress"><b>${completed}</b><span>/10</span><small>已完成</small></div>
        </div>
        <div class="campaign-level-grid">${cards}</div>
        <div class="campaign-book-foot">${icon('spark')} 关卡目标会在对局中实时记录；完成后立即解锁下一关与奖励。</div>
      </div>
    `;
  }

  openCampaignBook(bookId) {
    const book = campaignBookById(bookId);
    if (!book) return;
    if (!book.unlocked) {
      this.showToast(`《${book.title}》被藤蔓封住了，先完成《草坪试炼》吧。`, 'info');
      return;
    }
    this.campaignBookId = book.id;
    this.campaignView = 'book';
    this.renderCampaignModal();
    this.sound.click();
  }

  backToCampaignShelf() {
    this.campaignView = 'shelf';
    this.renderCampaignModal();
    this.sound.click();
  }

  async startCampaignLevel(levelId) {
    const found = campaignLevelById(levelId);
    if (!found) return;
    const { book, level } = found;
    if (!campaignLevelUnlocked(this.settings, book, level)) {
      this.showToast('先通关上一关，才能翻开这一页。', 'info');
      return;
    }
    this.closeModal();
    this.campaign = {
      active: true,
      bookId: book.id,
      levelId: level.id,
      level,
      finished: false,
      observed: {
        items: new Set(),
        traitCounts: {},
        maxStreak: 0,
        maxTraitKinds: 0,
        maxLevel: 0,
      },
    };
    this.campaignResult = null;
    this.campaignCompletedThisRun = false;
    this.mode = 'campaign';
    this.difficulty = level.difficulty;
    this.selected = null;
    this.selectedItemIndex = null;
    this.selectedTool = null;
    this.tutorial = null;
    this.showLoading(`正在翻开《${book.title}》第 ${level.index} 页…`);
    try {
      await this.net.startSolo({
        playerName: this.profile.name,
        avatar: this.profile.avatar,
        legend: this.profile.legend,
        difficulty: level.difficulty,
        collabEnabled: this.settings.collabEnabled,
      });
      this.saveSession();
    } catch (error) {
      this.campaign = null;
      this.state = null;
      this.showToast(error.message, 'error');
      this.renderTitle();
    }
  }

  observeCampaign(state) {
    if (!this.campaign?.active || !state?.you) return;
    const you = state.you;
    const observed = this.campaign.observed;
    observed.maxStreak = Math.max(observed.maxStreak, you.streak || 0);
    observed.maxLevel = Math.max(observed.maxLevel, you.level || 0);
    const activeTraits = (you.traits || []).filter((trait) => trait.active);
    observed.maxTraitKinds = Math.max(observed.maxTraitKinds, activeTraits.length);
    for (const trait of you.traits || []) {
      observed.traitCounts[trait.id] = Math.max(observed.traitCounts[trait.id] || 0, trait.count || 0);
    }
    const units = [
      ...Object.values(you.boardMap || {}).filter(Boolean),
      ...(you.bench || []).filter(Boolean),
    ];
    for (const unit of units) {
      for (const itemId of unit.items || []) observed.items.add(itemId);
    }
  }

  campaignEvaluation() {
    if (!this.campaign?.active) return null;
    const you = this.state?.you;
    if (!you) return null;
    const level = this.campaign.level;
    const placement = Number(you.placement || 0);
    const conditions = (level.conditions || []).map((condition) => ({
      condition,
      met: campaignConditionMet(condition, this.campaign.observed),
    }));
    const placementMet = placement > 0 && placement <= level.placement;
    return {
      placement,
      placementMet,
      conditions,
      success: placementMet && conditions.every((entry) => entry.met),
    };
  }

  unlockCampaignReward(reward) {
    if (!reward) return;
    if (reward.type === 'theme' && !this.settings.unlockedThemes.includes(reward.id)) {
      this.settings.unlockedThemes.push(reward.id);
    }
    if (reward.type === 'legend' && !this.settings.unlockedLegends.includes(reward.id)) {
      this.settings.unlockedLegends.push(reward.id);
    }
  }

  finishCampaign() {
    if (!this.campaign?.active || this.campaign.finished) return;
    const evaluation = this.campaignEvaluation();
    if (!evaluation) return;
    this.campaign.finished = true;
    const level = this.campaign.level;
    const book = campaignBookById(this.campaign.bookId);
    const alreadyDone = Boolean(this.settings.campaign?.[level.id]?.completed);
    if (evaluation.success) {
      this.settings.campaign[level.id] = {
        completed: true,
        bestPlacement: Math.min(this.settings.campaign[level.id]?.bestPlacement || 99, evaluation.placement),
        completedAt: Date.now(),
      };
      this.unlockCampaignReward(level.reward);
      this.saveSettings();
      this.campaignCompletedThisRun = !alreadyDone;
    }
    this.campaignResult = { ...evaluation, level, book, alreadyDone };
    const next = campaignNextLevel(book, level);
    const nextUnlocked = next && campaignLevelUnlocked(this.settings, book, next);
    const conditionRows = [
      `<div class="campaign-result-goal ${evaluation.placementMet ? 'is-met' : 'is-missed'}"><i>${evaluation.placementMet ? icon('check') : '×'}</i><span>${level.placement === 1 ? '夺得第 1 名' : `进入前 ${level.placement} 名`}</span><b>${evaluation.placement ? `第 ${evaluation.placement} 名` : '未完成'}</b></div>`,
      ...evaluation.conditions.map(
        (entry) => `<div class="campaign-result-goal ${entry.met ? 'is-met' : 'is-missed'}"><i>${entry.met ? icon('check') : '×'}</i><span>${esc(entry.condition.label)}</span><b>${entry.met ? '已达成' : '未达成'}</b></div>`,
      ),
    ].join('');
    this.modal = 'campaign-result';
    this.openModal(`
      <div class="campaign-result ${evaluation.success ? 'is-success' : 'is-failure'}">
        <div class="campaign-result-burst"></div>
        <div class="modal-eyebrow">${evaluation.success ? 'CHAPTER CLEARED' : 'CHALLENGE FAILED'} · ${esc(book.title)}</div>
        <h2 class="modal-title">${evaluation.success ? '这一页，写完了。' : '书页被风吹乱了。'}</h2>
        <p class="modal-copy">${evaluation.success ? (alreadyDone ? '再次完成挑战！奖励已经领取过了。' : '目标和附加条件全部达成，新的书页已经解锁。') : '别急，调整阵容与目标，再翻一次这一页。'}</p>
        <div class="campaign-result-level"><span>第 ${level.index} 页</span><b>${esc(level.title)}</b><em>${esc(campaignObjectiveText(level))}</em></div>
        <div class="campaign-result-goals">${conditionRows}</div>
        <div class="campaign-result-reward">
          <span>${icon('spark')} 关卡奖励</span>
          <b>${level.reward ? esc(level.reward.name) : '战术笔记 +1'}</b>
          <small>${evaluation.success ? (alreadyDone ? '此前已领取' : '已解锁') : '完成全部目标后领取'}</small>
        </div>
        <div class="modal-actions campaign-result-actions">
          <button class="button ghost" data-action="campaign-shelf">${icon('book')} 返回书架</button>
          <button class="button ghost" data-action="campaign-retry" data-level="${level.id}">再试一次</button>
          ${evaluation.success && nextUnlocked ? `<button class="button primary" data-action="campaign-next" data-level="${next.id}">下一关 ${icon('arrow')}</button>` : `<button class="button primary" data-action="campaign-title">回到标题</button>`}
        </div>
      </div>
    `, 'campaign-result-modal');
  }

  async exitCampaignToShelf() {
    this.closeModal();
    try {
      await this.net.leave({ notify: false });
    } catch {
      // ignore
    }
    this.net = new Net();
    this.registerNet();
    this.state = null;
    this.battle = null;
    this.campaign = null;
    this.mode = null;
    this.lastPhase = null;
    this.selected = null;
    this.selectedItemIndex = null;
    this.selectedTool = null;
    this.clearSession();
    this.destroyBattle();
    this.hideConnectionBanner();
    this.renderTitle();
    this.campaignView = 'shelf';
    this.modal = 'campaign';
    this.renderCampaignModal();
    this.sound.click();
  }

  async retryCampaignLevel(levelId) {
    const found = campaignLevelById(levelId);
    if (!found) return;
    this.closeModal();
    try {
      await this.net.leave({ notify: false });
    } catch {
      // ignore
    }
    this.net = new Net();
    this.registerNet();
    this.state = null;
    this.battle = null;
    this.campaign = null;
    this.mode = null;
    this.clearSession();
    this.destroyBattle();
    await this.startCampaignLevel(levelId);
  }

  async nextCampaignLevel(levelId) {
    this.closeModal();
    try {
      await this.net.leave({ notify: false });
    } catch {
      // ignore
    }
    this.net = new Net();
    this.registerNet();
    this.state = null;
    this.battle = null;
    this.campaign = null;
    this.mode = null;
    this.clearSession();
    this.destroyBattle();
    await this.startCampaignLevel(levelId);
  }

  async exitCampaignToTitle() {
    this.closeModal();
    try {
      await this.net.leave({ notify: false });
    } catch {
      // ignore
    }
    this.net = new Net();
    this.registerNet();
    this.state = null;
    this.battle = null;
    this.campaign = null;
    this.mode = null;
    this.lastPhase = null;
    this.clearSession();
    this.destroyBattle();
    this.hideConnectionBanner();
    this.renderTitle();
  }

  openSettingsModal() {
    this.modal = 'settings';
    this.renderSettingsModal();
  }

  renderSettingsModal() {
    if (this.modal !== 'settings') return;
    const s = this.settings;
    const themes = BOARD_THEMES.map((theme) => {
      const unlocked = s.unlockedThemes.includes(theme.id);
      return `
        <button class="theme-choice ${theme.id === s.boardTheme ? 'is-selected' : ''} ${unlocked ? '' : 'is-locked'}" style="--theme-color:${theme.color}" data-action="select-board-theme" data-theme="${theme.id}" aria-disabled="${unlocked ? 'false' : 'true'}">
          <span class="theme-swatch"><i></i><i></i><i></i></span>
          <b>${esc(theme.name)}</b>
          <small>${esc(theme.desc)}</small>
          <span class="theme-check">${unlocked ? (theme.id === s.boardTheme ? icon('check') : '') : icon('lock')}</span>
        </button>
      `;
    }).join('');
    const net = this.networkCheck;
    const networkBody = !net
      ? `<div class="network-check-idle">${icon('wifi')} 检测本机服务器、局域网地址和实时连接状态。</div>`
      : net.status === 'running'
        ? `<div class="network-check-idle"><span class="spinner small"></span> 正在向草坪服务器发送回声……</div>`
        : net.status === 'error'
          ? `<div class="network-check-error">${icon('wifi')} 检测失败：${esc(net.error)}</div>`
          : `
            <div class="network-check-grid">
              <div><span>服务器</span><b class="good">${esc(net.health?.game || '已连接')}</b></div>
              <div><span>延迟</span><b>${net.latency} ms</b></div>
              <div><span>实时连接</span><b class="${this.connection === 'online' ? 'good' : 'warn'}">${this.connection === 'online' ? 'SSE 在线' : '未建立 / 重连中'}</b></div>
              <div><span>本机端口</span><b>${net.network?.port || '3000'}</b></div>
              <div class="wide"><span>本机地址</span><b>${esc(net.network?.localUrl || '127.0.0.1:3000')}</b></div>
              <div class="wide"><span>局域网地址</span><b>${esc(net.network?.lanUrl || '未检测到局域网 IP')}</b></div>
              <div class="wide"><span>当前检测服务器</span><b>${esc(net.base || location.origin)}</b></div>
              <div class="wide"><span>主机</span><b>${esc(net.network?.hostname || '本机')}</b></div>
            </div>
            <div class="network-check-note">${net.network?.lanUrl ? '同一 Wi-Fi 下的朋友可以打开局域网地址。' : '未找到局域网 IP，IP 联机前请检查网卡。'}</div>
          `;
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">TACTICIAN SETTINGS</div>
      <h2 class="modal-title">设置与校正</h2>
      <p class="modal-copy">调整昵称、声音、界面大小、3D 草坪主题和联机检测。所有设置会自动保存在本机。</p>
      <div class="settings-grid">
        <section class="settings-section">
          <h3>${icon('palette')} 界面主题</h3>
          <div class="window-mode-setting ui-theme-setting">
            <div class="window-mode-title">
              <span><b>全局界面风格</b><small>开始 / 大厅 / 对局 / 结算 / 弹窗一并切换</small></span>
              <em data-ui-theme-label>${uiThemeLabel(s.uiTheme)}</em>
            </div>
            <div class="window-mode-options" role="group" aria-label="界面主题">
              <button type="button" class="window-mode-button ${s.uiTheme === 'classic' ? 'is-active' : ''}" data-action="set-ui-theme" data-ui-theme="classic" aria-pressed="${s.uiTheme === 'classic'}">
                <b>暮夜经典</b><small>深森林夜色 · 金辉描边</small>
              </button>
              <button type="button" class="window-mode-button ${s.uiTheme === 'day' ? 'is-active' : ''}" data-action="set-ui-theme" data-ui-theme="day" aria-pressed="${s.uiTheme === 'day'}">
                <b>白日明亮</b><small>晴空奶油面板 · 休闲简洁</small>
              </button>
            </div>
            <p class="setting-hint">界面主题负责界面观感；棋盘氛围（草坪 / 月夜 / 冰霜等）由下方「棋盘主题」单独决定，两者互不影响。</p>
          </div>
        </section>
        <section class="settings-section">
          <h3>${icon('sound')} 声音</h3>
          <label class="setting-toggle">
            <span><b>开启游戏声音</b><small>音效与夜间草坪环境音乐</small></span>
            <input type="checkbox" data-setting="soundEnabled" ${s.soundEnabled ? 'checked' : ''} />
            <i></i>
          </label>
          <label class="setting-slider">
            <span><b>主音量</b><em data-setting-label="volume">${settingLabel('volume', s.soundVolume)}</em></span>
            <input type="range" min="0" max="1" step="0.01" value="${s.soundVolume}" data-setting="soundVolume" />
          </label>
          <div class="nickname-setting">
            <div class="nickname-setting-title">${icon('users')} 玩家昵称</div>
            <div class="nickname-editor">
              <input id="settings-name" class="text-input" maxlength="14" value="${esc(this.profile.name)}" placeholder="例如：戴夫的门徒" autocomplete="nickname" />
              <button class="button small primary" data-action="save-nickname">保存昵称</button>
            </div>
            <p class="setting-hint">保存后会立即同步到当前房间；同房间玩家的排行、对战和结算都会显示这个昵称。</p>
          </div>
        </section>
        <section class="settings-section">
          <h3>${icon('settings')} 界面大小与校正</h3>
          <div class="window-mode-setting motion-quality-setting">
            <div class="window-mode-title">
              <span><b>画质与动效</b><small>弈子渲染 / 抗锯齿 / 材质细节</small></span>
              <em data-motion-quality-label>${motionQualityLabel(s.motionQuality)}</em>
            </div>
            <div class="window-mode-options" role="group" aria-label="画质与动效">
              <button type="button" class="window-mode-button ${s.motionQuality === 'performance' ? 'is-active' : ''}" data-action="set-motion-quality" data-motion-quality="performance" aria-pressed="${s.motionQuality === 'performance'}">
                <b>性能</b><small>2D 贴图 · 最高帧率</small>
              </button>
              <button type="button" class="window-mode-button ${s.motionQuality === 'standard' ? 'is-active' : ''}" data-action="set-motion-quality" data-motion-quality="standard" aria-pressed="${s.motionQuality === 'standard'}">
                <b>标准</b><small>3D 弈子 · 均衡画质</small>
              </button>
              <button type="button" class="window-mode-button ${s.motionQuality === 'ultra' ? 'is-active' : ''}" data-action="set-motion-quality" data-motion-quality="ultra" aria-pressed="${s.motionQuality === 'ultra'}">
                <b>高画质</b><small>3D + 抗锯齿 · 金属拉丝</small>
              </button>
            </div>
            <p class="setting-hint">高画质会按棋盘主题叠加材质，并为边框添加金属拉丝；性能模式关闭 3D 透视与毛玻璃，适合低端设备与长时间联机。</p>
          </div>
          <div class="window-mode-setting">
            <div class="window-mode-title">
              <span><b>窗口模式</b><small>桌面版立即切换；浏览器预览只保存偏好</small></span>
              <em data-window-mode-label>${s.windowMode === 'fullscreen' ? '全屏' : s.windowMode === 'borderless' ? '无边框窗口' : '窗口化'}</em>
            </div>
            <div class="window-mode-options" role="group" aria-label="窗口模式">
              <button type="button" class="window-mode-button ${s.windowMode === 'windowed' ? 'is-active' : ''}" data-action="set-window-mode" data-window-mode="windowed" aria-pressed="${s.windowMode === 'windowed'}">
                <b>窗口化</b><small>可拖动 / 可调整</small>
              </button>
              <button type="button" class="window-mode-button ${s.windowMode === 'borderless' ? 'is-active' : ''}" data-action="set-window-mode" data-window-mode="borderless" aria-pressed="${s.windowMode === 'borderless'}">
                <b>无边框</b><small>无标题栏 · 铺满桌面</small>
              </button>
              <button type="button" class="window-mode-button ${s.windowMode === 'fullscreen' ? 'is-active' : ''}" data-action="set-window-mode" data-window-mode="fullscreen" aria-pressed="${s.windowMode === 'fullscreen'}">
                <b>全屏</b><small>沉浸式 · 覆盖任务栏</small>
              </button>
            </div>
            <p class="setting-hint">快捷键：F11 切换全屏，Esc 退出全屏，Alt+Enter 切换窗口模式。</p>
          </div>
          <label class="setting-slider">
            <span><b>界面缩放</b><em data-setting-label="uiScale">${settingLabel('uiScale', s.uiScale)}</em></span>
            <input type="range" min="0.85" max="1.15" step="0.01" value="${s.uiScale}" data-setting="uiScale" />
          </label>
          <label class="setting-slider font-size-slider">
            <span><b>字体大小</b><em data-setting-label="fontScale">${settingLabel('fontScale', s.fontScale)}</em></span>
            <input type="range" min="0.9" max="1.25" step="0.01" value="${s.fontScale}" data-setting="fontScale" />
            <small class="setting-hint">只放大文字，不改变棋盘与商店格子的尺寸。</small>
            <span class="font-size-preview">太阳花商店 · 对局排行 · 装备栏 · 连胜 5</span>
          </label>
          <div class="setting-slider-pair">
            <label class="setting-slider">
              <span><b>水平偏移</b><em data-setting-label="offsetX">${settingLabel('offsetX', s.offsetX)}</em></span>
              <input type="range" min="-40" max="40" step="1" value="${s.offsetX}" data-setting="offsetX" />
            </label>
            <label class="setting-slider">
              <span><b>垂直偏移</b><em data-setting-label="offsetY">${settingLabel('offsetY', s.offsetY)}</em></span>
              <input type="range" min="-30" max="30" step="1" value="${s.offsetY}" data-setting="offsetY" />
            </label>
          </div>
          <label class="setting-toggle compact">
            <span><b>显示校正辅助线</b><small>用半透明边框检查界面安全区域</small></span>
            <input type="checkbox" data-setting="calibrationGuides" ${s.calibrationGuides ? 'checked' : ''} />
            <i></i>
          </label>
          <button class="text-button tiny" data-action="reset-ui-calibration">${icon('refresh')} 重置界面校正</button>
        </section>
        <section class="settings-section wide collab-setting">
          <h3>${icon('users')} 联动弈子</h3>
          <label class="setting-toggle">
            <span><b>开启联动弈子</b><small>加入王者峡谷、符文之地、战术小队、忍者联军与舞台之星角色；单人对局内开启会立即刷新商店，联机模式在下一局生效。</small></span>
            <input type="checkbox" data-setting="collabEnabled" ${s.collabEnabled ? 'checked' : ''} />
            <i></i>
          </label>
          <div class="collab-setting-note">${icon('spark')} 联动角色来自王者峡谷、符文之地、战术小队、忍者联军、舞台之星、无畏契约与缘之空，均匀分布在 1–5 费并保留各自的招牌技能意象。关闭后恢复经典庭院牌库。</div>
        </section>
        <section class="settings-section wide">
          <h3>${icon('leaf')} 棋盘主题</h3>
          <div class="theme-grid">${themes}</div>
        </section>
        <section class="settings-section wide network-section">
          <h3>${icon('wifi')} 网络检测</h3>
          ${networkBody}
          <button class="button small ghost network-check-button" data-action="run-network-check" ${net?.status === 'running' ? 'disabled' : ''}>${icon('refresh')} ${net ? '重新检测' : '开始检测'}</button>
        </section>
      </div>
      <div class="settings-bottom">
        <button class="text-button" data-action="open-tutorial">${icon('play')} 新手教程</button>
        <span>设置自动保存 · 不需要重启游戏</span>
        <span class="publisher-line">发行者 · 天晓</span>
        <button class="button primary" data-action="close-modal">${icon('check')} 完成</button>
      </div>
    `, 'modal-wide settings-modal');
  }

  async runNetworkCheck() {
    this.networkCheck = { status: 'running' };
    this.renderSettingsModal();
    try {
      const base = this.net.token ? this.net.apiBase : location.origin;
      const t0 = performance.now();
      const [health, network] = await Promise.all([
        this.net.request(base, `/api/health?ts=${Date.now()}`),
        this.net.request(base, `/api/network?ts=${Date.now()}`),
      ]);
      const latency = Math.max(1, Math.round(performance.now() - t0));
      this.networkCheck = { status: 'ok', health, network, latency, base };
    } catch (error) {
      this.networkCheck = { status: 'error', error: error.message };
    }
    if (this.modal === 'settings') this.renderSettingsModal();
  }

  openCodex(tab = this.codexTab) {
    this.modal = 'codex';
    this.codexTab = tab;
    this.renderCodex();
  }

  renderCodex() {
    if (this.modal !== 'codex') return;
    const tab = this.codexTab || 'units';
    const tabs = [
      ['units', '弈子'],
      ['traits', '羁绊'],
      ['items', '装备'],
      ['monsters', '野怪'],
      ['legends', '小小英雄'],
    ];
    const collabOnlyTraits = new Set(
      UNITS.filter((unit) => unit.collab)
        .flatMap((unit) => unit.traits)
        .filter((id) => !UNITS.some((unit) => !unit.collab && unit.traits.includes(id))),
    );
    let body = '';
    if (tab === 'units') {
      const costFilter = Number(this.codexCost) || 0;
      const availableUnits = UNITS.filter((unit) => !unit.collab || this.settings.collabEnabled);
      const list = availableUnits.filter((unit) => !costFilter || unit.cost === costFilter);
      body = `
        <div class="codex-filter-row">
          <span>费用筛选</span>
          ${[0, 1, 2, 3, 4, 5].map((cost) => `<button class="codex-cost-filter ${cost === costFilter ? 'is-active' : ''}" data-action="codex-cost" data-cost="${cost}">${cost ? `${cost} 费` : '全部'}</button>`).join('')}
          <em>共 ${availableUnits.length} 名弈子${this.settings.collabEnabled ? ' · 含联动' : ''}</em>
        </div>
        <div class="codex-unit-grid">
          ${list.map((def) => {
            const uniqueTrait = def.traits.find((id) => UNIQUE_TRAITS.includes(id));
            return `
              <button class="codex-unit-card rarity-${def.cost}" style="--cost:${COST_COLORS[def.cost]}" data-action="codex-unit" data-unit-id="${def.id}">
                <span class="codex-cost">${def.cost}</span>
                <span class="codex-unit-art">${unitArt(def.id)}</span>
                <span class="codex-unit-copy"><b>${esc(def.name)}</b><small>${esc(def.role)} · ${esc(def.traits.filter((id) => !UNIQUE_TRAITS.includes(id) && id !== 'warehouse').map(traitName).join(' / '))}</small>${def.collab ? '<span class="codex-collab-tag">联动</span>' : ''}${def.requiresTrait ? `<span class="codex-lock-trait">${esc(TRAITS[def.requiresTrait]?.icon || '🔒')} 需皮城</span>` : ''}${def.traits.includes('warehouse') ? `<span class="codex-bond-trait">${esc(TRAITS.warehouse.icon)} ${esc(TRAITS.warehouse.name)}</span>` : ''}${uniqueTrait ? `<span class="codex-unique-trait">${esc(TRAITS[uniqueTrait].icon)} ${esc(TRAITS[uniqueTrait].name)}</span>` : ''}</span>
              </button>
            `;
          }).join('')}
        </div>
      `;
    } else if (tab === 'traits') {
      body = `
        <div class="codex-trait-grid">
          ${Object.values(TRAITS).filter((trait) => !collabOnlyTraits.has(trait.id) || this.settings.collabEnabled).map((trait) => `
            <section class="codex-trait-card ${trait.category === 'unique' ? 'is-unique' : ''}" style="--trait:${trait.color}">
              <div class="codex-trait-head"><span>${trait.icon}</span><div><small>${trait.category === 'origin' ? '来源' : trait.category === 'unique' ? '五费专属' : trait.category === 'bond' ? '组合羁绊' : '职业'}</small><b>${esc(trait.name)}</b></div></div>
              <p>${esc(trait.summary)}</p>
              <div class="codex-trait-tiers">
                ${trait.tiers.map((tier) => `<div><b>${tier.count}</b><span>${esc(tier.text)}</span></div>`).join('')}
              </div>
            </section>
          `).join('')}
        </div>
      `;
    } else if (tab === 'items') {
      body = `
        <div class="codex-item-intro">${icon('spark')} 野怪回合击杀僵尸会掉落装备；每个弈子最多装备 3 件。首领波次必定掉落高级装备。</div>
        <div class="codex-item-grid">
          ${ITEMS.map((item) => `
            <section class="codex-item-card" style="--item-color:${item.color}" data-tip-item="${item.id}">
              <span class="codex-item-art">${itemArt(item.id)}</span>
              <div><small>${ITEM_TIER_LABELS[item.tier]}</small><b>${esc(item.name)}</b><p>${esc(item.effect)}</p></div>
            </section>
          `).join('')}
        </div>
      `;
    } else if (tab === 'monsters') {
      body = `
        <div class="codex-item-intro">${icon('skull')} 野怪专属僵尸会出现在开局与每阶段末的野怪回合。它们不会进入商店牌库。</div>
        <div class="codex-unit-grid">
          ${MONSTER_UNITS.map((def) => `
            <button class="codex-unit-card rarity-${def.cost}" style="--cost:${COST_COLORS[def.cost] || '#aaa'}" data-action="codex-unit" data-unit-id="${def.id}">
              <span class="codex-cost">${def.cost}</span>
              <span class="codex-unit-art">${unitArt(def.id)}</span>
              <span class="codex-unit-copy"><b>${esc(def.name)}</b><small>${esc(def.role)} · ${esc(def.traits.map(traitName).join(' / '))}</small></span>
            </button>
          `).join('')}
        </div>
      `;
    } else {
      body = `
        <div class="codex-legend-grid">
          ${LEGEND_IDS.map((id) => {
            const legend = LEGENDS[id];
            const unlocked = this.settings.unlockedLegends.includes(legend.id);
            return `
              <section class="codex-legend-card ${unlocked ? '' : 'locked'}" style="--legend-color:${legend.color}">
                <div class="codex-legend-art">${avatarArt(legend.avatar)}</div>
                <div class="codex-legend-copy"><small>${esc(legend.title)}</small><h3>${esc(legend.name)}</h3><p>${esc(legend.desc)}</p><em>${esc(unlocked ? legend.quote : legend.campaignReward || '完成关卡后解锁')}</em></div>
                <span class="${unlocked ? 'legend-unlocked' : 'legend-locked'}">${unlocked ? `${icon('check')} 已解锁` : `${icon('lock')} 关卡奖励`}</span>
              </section>
            `;
          }).join('')}
        </div>
      `;
    }
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">LAWN CODEX</div>
      <h2 class="modal-title">草坪图鉴</h2>
      <p class="modal-copy">查看弈子、羁绊、装备、野怪和小小英雄。数值以当前版本为准。</p>
      <div class="codex-tabs">
        ${tabs.map(([id, label]) => `<button class="${id === tab ? 'is-active' : ''}" data-action="codex-tab" data-tab="${id}">${label}</button>`).join('')}
      </div>
      <div class="codex-body">${body}</div>
    `, 'modal-wide codex-modal');
  }

  openCodexUnit(unitId) {
    const def = ALL_UNIT_BY_ID[unitId];
    if (!def) return;
    const traits = def.traits.map((id) => `<span class="trait-pill" style="--pill:${TRAITS[id]?.color || '#aaa'}">${traitIcon(id)} ${esc(traitName(id))}</span>`).join('');
    this.modal = 'codex-unit';
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">UNIT DOSSIER</div>
      <div class="codex-unit-detail">
        <div class="codex-detail-art" style="--cost:${COST_COLORS[def.cost] || '#aaa'}">${unitArt(def.id)}</div>
        <div class="codex-detail-copy">
          <span class="tiny-label">${def.cost} 费 · ${esc(def.role)}</span>
          <h2 class="modal-title">${esc(def.name)}</h2>
          <div class="codex-detail-traits">${traits}</div>
          ${(() => { const hint = unitRowHint(def); return hint ? `<div class="codex-row-hint ${hint.row}">${rowHintBadge(def)}<small>${esc(hint.tip)}</small></div>` : ''; })()}
          ${def.requiresTrait ? `<div class="codex-unlock-note">${icon('lock')} ${esc(def.lockText || '需要满足羁绊条件后解锁')}</div>` : ''}
          <div class="codex-stat-grid">
            <span><b>${def.hp}</b>生命</span><span><b>${def.atk}</b>攻击</span><span><b>${def.as.toFixed(2)}</b>攻速</span>
            <span><b>${def.armor}</b>物抗</span><span><b>${def.mr ?? 20}</b>魔抗</span><span><b>${def.range}</b>射程</span>
          </div>
          <div class="codex-ability-box">
            <span>${abilityEmoji(def.ability.icon)}</span>
            <div><b>${esc(def.ability.name)}</b><p>${esc(def.ability.desc)}</p></div>
          </div>
          <p class="codex-lore">${esc(def.lore)}</p>
        </div>
      </div>
      <div class="modal-actions"><button class="button ghost" data-action="open-codex" data-tab="${this.codexTab}">${icon('arrow')} 返回图鉴</button></div>
    `, 'modal-wide');
  }

  openTutorialModal(page = 0) {
    this.modal = 'tutorial';
    this.tutorialPage = Math.max(0, Math.min(4, page));
    const pages = TUTORIAL_PAGES;
    const pageData = pages[this.tutorialPage];
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="tutorial-modal">
        <div class="tutorial-art">${pageData.art}</div>
        <div class="tutorial-copy">
          <div class="modal-eyebrow">${pageData.kicker}</div>
          <h2 class="modal-title">${pageData.title}</h2>
          <p class="modal-copy">${pageData.copy}</p>
          <ul class="tutorial-tips">${pageData.tips.map((tip) => `<li>${tip}</li>`).join('')}</ul>
        </div>
      </div>
      <div class="tutorial-progress">${pages.map((_, i) => `<i class="${i === this.tutorialPage ? 'is-active' : ''} ${i < this.tutorialPage ? 'is-done' : ''}"></i>`).join('')}</div>
      <div class="modal-actions tutorial-actions">
        <button class="button ghost" data-action="tutorial-skip">跳过教程</button>
        <div>
          <button class="button ghost" data-action="tutorial-page" data-page="${this.tutorialPage - 1}" ${this.tutorialPage === 0 ? 'disabled' : ''}>上一步</button>
          ${this.tutorialPage < 4
            ? `<button class="button primary" data-action="tutorial-page" data-page="${this.tutorialPage + 1}">下一步 ${icon('arrow')}</button>`
            : `<button class="button primary" data-action="start-tutorial">${icon('play')} 开始实战教学</button>`}
        </div>
      </div>
    `, 'modal-wide tutorial-modal-wrap');
  }

  finishTutorial(message = '新手教程完成，去试试自己的第一套阵容吧。') {
    this.tutorial = null;
    this.settings.tutorialDone = true;
    this.saveSettings();
    $('.tutorial-coach')?.remove();
    $$('.tutorial-highlight').forEach((el) => el.classList.remove('tutorial-highlight'));
    this.showToast(message, 'success', 4200);
    if (this.modal === 'tutorial') this.closeModal();
  }

  tutorialCoachMarkup() {
    if (!this.tutorial?.active || this.screen !== 'game') return '';
    const step = this.tutorial.step || 0;
    const steps = [
      { title: '招募第一位弈子', copy: '点击下方商店里的任意一张卡。', target: 'shop' },
      { title: '把弈子放上草坪', copy: '点击备战席弈子，再点击草坪格子；也可以直接拖拽。', target: 'board' },
      { title: '迎战第一波野怪', copy: '点击右下角的「迎战野怪」。野怪回合不会扣生命。', target: 'ready' },
      { title: '野怪战利品', copy: '清剿僵尸会掉金币和装备。下一回合打开装备栏试试给弈子装备。', target: 'items' },
    ];
    const current = steps[Math.min(step, steps.length - 1)];
    return `
      <div class="tutorial-coach" data-target="${current.target}">
        <span class="tutorial-coach-step">${Math.min(step + 1, steps.length)} / ${steps.length}</span>
        <div><b>${current.title}</b><p>${current.copy}</p></div>
        <button class="tutorial-coach-skip" data-action="tutorial-skip">跳过</button>
      </div>
    `;
  }

  advanceTutorialFromState() {
    if (!this.tutorial?.active) return;
    const you = this.state?.you;
    if (!you) return;
    const boardCount = Object.keys(you.boardMap || {}).length;
    const benchCount = (you.bench || []).filter(Boolean).length;
    const phase = this.state.room.phase;
    let next = this.tutorial.step || 0;
    if (next === 0 && benchCount + boardCount > 0) next = 1;
    if (next === 1 && boardCount > 0) next = 2;
    if (next === 2 && phase === 'combat') next = 3;
    if (next === 3 && phase === 'planning' && you.lastResult?.pve) {
      this.finishTutorial('实战教学完成！你已经学会了招募、布阵、野怪和战利品。');
      return;
    }
    if (next !== this.tutorial.step) {
      this.tutorial.step = next;
      if (next === 3) this.showToast('实战教学：野怪回合不扣生命，击杀会掉金币和装备。', 'info', 5000);
      if (this.screen === 'game') this.renderGame();
    }
  }

  openHelpModal() {
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">HOW TO PLAY</div>
      <h2 class="modal-title">草坪生存指南</h2>
      <div class="help-grid">
        <section>
          <h3>${icon('shop')} 招募与升星</h3>
          <p>每回合从戴夫商店购买弈子。点击商店卡牌购买，弈子会进入备战席，再拖到下方草坪上阵。</p>
          <p>把弈子拖到商店或左下角出售区可以快速出售；集齐三个同名同星弈子会<strong>自动合成</strong>，最高升到三星。</p>
        </section>
        <section>
          <h3>${icon('spark')} 羁绊、装备与站位</h3>
          <p>每个弈子都有两组羁绊。上阵不同角色来激活庭院、墓地、菌菇、机械，以及射手、守卫、斗士等职业加成。</p>
          <p>野怪回合会掉落装备。把左侧装备栏里的装备直接拖到弈子身上即可装备，也可以点击装备后再点弈子；每个弈子最多 3 件。每轮野怪还会掉落 2 个装备拆卸器，拖到弈子身上可以一次拆下它的全部装备。</p>
          <p>守卫和斗士放在前排承伤，射手与术师放在后排输出。鼠标悬停弈子可以查看技能和数值。</p>
        </section>
        <section>
          <h3>${icon('sword')} 自动战斗</h3>
          <p>所有人准备好后进入战斗，弈子会自动寻找敌人、普攻和释放技能。玩家对战失败会损失生命，生命归零即被淘汰。</p>
          <p>每个阶段共 5 个回合：开局第一回合与每阶段末都是野怪回合，胜负不扣生命，清剿僵尸还能拿到阳光、经验、装备和免费刷新。</p>
          <p>你的小小英雄就是你的生命值。活到最后就是冠军。每回合有基础收入与利息，连胜和连败也会带来额外阳光。</p>
        </section>
        <section>
          <h3>${icon('crown')} 小小英雄与联机</h3>
          <p>目前开放疯狂戴夫与僵王博士两位小小英雄，只改变外观与台词，不提供数值优势。可以在标题页的「小小英雄档案」里更换。</p>
          <p>局域网模式会自动发现同 Wi-Fi 下的房间；IP 模式输入房主地址即可加入。设置里可以检测服务器、SSE 连接和局域网地址。</p>
          <p><kbd>空格</kbd> 准备 / 取消准备 · <kbd>R</kbd> 刷新商店 · <kbd>E</kbd> 购买经验 · <kbd>A</kbd> 自动布阵 · <kbd>Esc</kbd> 关闭弹窗</p>
        </section>
      </div>
      <div class="help-traits">
        <span class="trait-pill">${TRAITS.garden.icon} 庭院</span>
        <span class="trait-pill">${TRAITS.grave.icon} 墓地</span>
        <span class="trait-pill">${TRAITS.shroom.icon} 菌菇</span>
        <span class="trait-pill">${TRAITS.mech.icon} 机械</span>
        <span class="trait-pill">${TRAITS.shooter.icon} 射手</span>
        <span class="trait-pill">${TRAITS.guard.icon} 守卫</span>
        <span class="trait-pill">${TRAITS.frost.icon} 寒冰</span>
        <span class="trait-pill">${TRAITS.bomber.icon} 爆破</span>
      </div>
      <div class="modal-actions help-actions">
        <button class="button ghost" data-action="open-tutorial">${icon('play')} 新手教程</button>
        <button class="button primary" data-action="close-modal">开始种草坪</button>
      </div>
    `, 'modal-wide help-modal');
  }

  openLeaveModal() {
    this.openModal(`
      <button class="modal-close" data-action="close-modal" aria-label="关闭">×</button>
      <div class="modal-eyebrow">LEAVE MATCH</div>
      <h2 class="modal-title">要离开这片草坪吗？</h2>
      <p class="modal-copy">${this.state?.room?.phase === 'planning' || this.state?.room?.phase === 'combat' ? '离开会视为淘汰，本局将无法继续操作。' : '离开房间后需要重新创建或加入。'}</p>
      <div class="modal-actions">
        <button class="button ghost" data-action="close-modal">再想想</button>
        <button class="button danger-button" data-action="confirm-leave">${icon('leave')} 离开对局</button>
      </div>
    `);
  }

  async leaveGame({ alreadyOver = false } = {}) {
    this.closeModal();
    try {
      if (!alreadyOver) await this.net.leave({ notify: true });
      else await this.net.leave({ notify: false });
    } catch {
      this.net.close();
    }
    this.state = null;
    this.battle = null;
    this.campaign = null;
    this.mode = null;
    this.lastPhase = null;
    this.selected = null;
    this.selectedItemIndex = null;
    this.selectedTool = null;
    this.tutorial = null;
    this.eliminationShown = false;
    this.shownAugmentKey = null;
    this.lastStageRewardKey = null;
    this.clearSession();
    this.destroyBattle();
    this.hideConnectionBanner();
    this.renderTitle();
    this.showToast(alreadyOver ? '已离开对局。' : '已离开房间。', 'info');
  }

  async playAgain() {
    this.destroyBattle();
    const difficulty = this.state?.room?.difficulty || this.difficulty;
    try {
      await this.net.leave({ notify: false });
    } catch {
      // ignore
    }
    this.net = new Net();
    this.registerNet();
    this.state = null;
    this.mode = 'solo';
    this.difficulty = difficulty;
    this.selected = null;
    this.selectedItemIndex = null;
    this.selectedTool = null;
    this.tutorial = null;
    this.lastPhase = null;
    this.eliminationShown = false;
    this.shownAugmentKey = null;
    this.lastStageRewardKey = null;
    this.lastResultKey = null;
    this.resultSoundKey = null;
    this.clockOffset = 0;
    this.showLoading('正在重新播种…');
    try {
      await this.net.startSolo({
        playerName: this.profile.name,
        avatar: this.profile.avatar,
        legend: this.profile.legend,
        difficulty,
        collabEnabled: this.settings.collabEnabled,
      });
      this.mode = 'solo';
      this.saveSession();
    } catch (error) {
      this.showToast(error.message, 'error');
      this.renderTitle();
    }
  }

  async copyText(text) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.showToast('已复制到剪贴板。', 'success');
    } catch {
      const input = document.createElement('textarea');
      input.value = text;
      document.body.appendChild(input);
      input.select();
      try {
        document.execCommand('copy');
        this.showToast('已复制到剪贴板。', 'success');
      } catch {
        this.showToast(`复制失败，请手动复制：${text}`, 'error');
      }
      input.remove();
    }
  }

  // ———————————————————————— 拖拽 ————————————————————————

  handleDragStart(event) {
    const toolChip = event.target.closest('.remover-chip[draggable="true"], .duplicator-chip[draggable="true"]');
    if (toolChip) {
      const tool = toolChip.classList.contains('duplicator-chip') ? 'duplicator' : 'remover';
      this.draggingTool = { type: tool };
      toolChip.classList.add('is-dragging');
      document.body.classList.add('is-dragging-item', 'is-dragging-tool');
      try {
        event.dataTransfer.setData('text/plain', JSON.stringify({ type: 'tool', tool }));
        event.dataTransfer.effectAllowed = 'copy';
      } catch {
        // ignore
      }
      return;
    }
    const itemChip = event.target.closest('.item-shelf-chip[draggable="true"]');
    if (itemChip) {
      const itemIndex = Number(itemChip.dataset.itemIndex);
      const itemId = itemChip.dataset.itemId;
      this.draggingItem = { itemIndex, itemId };
      itemChip.classList.add('is-dragging');
      document.body.classList.add('is-dragging-item');
      try {
        event.dataTransfer.setData('text/plain', JSON.stringify({ type: 'item', itemIndex }));
        event.dataTransfer.effectAllowed = 'copy';
      } catch {
        // ignore
      }
      return;
    }
    const token = event.target.closest('.unit-token[draggable="true"]');
    if (!token) return;
    const from = { area: token.dataset.area, index: Number(token.dataset.index) };
    if (from.area === 'enemy') return;
    this.dragging = from;
    token.classList.add('is-dragging');
    document.body.classList.add('is-dragging-unit');
    this.startDragGhost(token, event);
    try {
      event.dataTransfer.setData('text/plain', JSON.stringify({ type: 'unit', ...from }));
      event.dataTransfer.effectAllowed = 'move';
    } catch {
      // ignore
    }
  }

  clearDragState() {
    this.removeDragGhost();
    this.dragging = null;
    this.draggingItem = null;
    this.draggingTool = null;
    document.body.classList.remove('is-dragging-unit', 'is-dragging-item', 'is-dragging-tool');
    $$('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
    $$('.drag-over, .item-drop-target, .drag-sell-over').forEach((el) => {
      el.classList.remove('drag-over', 'item-drop-target', 'drag-sell-over');
    });
  }

  itemDropTarget(element) {
    const token = element.closest('.unit-token[data-area]');
    if (token && token.dataset.area !== 'enemy') {
      return { area: token.dataset.area, index: Number(token.dataset.index), token };
    }
    const slot = element.closest('.own-cell, .bench-slot');
    if (!slot) return null;
    const inside = slot.querySelector('.unit-token[data-area]');
    if (!inside || inside.dataset.area === 'enemy') return null;
    return { area: inside.dataset.area, index: Number(inside.dataset.index), token: inside };
  }

  handleDragOver(event) {
    if (!event.target || typeof event.target.closest !== 'function') return;
    if (this.dragGhost) this.moveDragGhost(event);
    if (this.draggingItem || this.draggingTool) {
      const target = this.itemDropTarget(event.target);
      if (!target) return;
      event.preventDefault();
      $$('.item-drop-target').forEach((el) => {
        if (el !== target.token) el.classList.remove('item-drop-target');
      });
      target.token.classList.add('item-drop-target');
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      return;
    }
    if (!this.dragging) return;
    const sellTarget = event.target.closest('[data-sell-zone], .dock-shop');
    if (sellTarget) {
      event.preventDefault();
      $$('.drag-sell-over').forEach((el) => {
        if (el !== sellTarget) el.classList.remove('drag-sell-over');
      });
      sellTarget.classList.add('drag-sell-over');
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      return;
    }
    const target = event.target.closest('.own-cell, .bench-slot');
    if (!target) return;
    event.preventDefault();
    $$('.drag-over').forEach((el) => {
      if (el !== target) el.classList.remove('drag-over');
    });
    target.classList.add('drag-over');
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  handleDragLeave(event) {
    if (!event.target || typeof event.target.closest !== 'function') return;
    const target = event.target.closest('.own-cell, .bench-slot, .unit-token, [data-sell-zone], .dock-shop');
    if (target) target.classList.remove('drag-over', 'item-drop-target', 'drag-sell-over');
  }

  handleDrop(event) {
    if (!event.target || typeof event.target.closest !== 'function') return;
    if (this.draggingTool) {
      const target = this.itemDropTarget(event.target);
      if (!target) return;
      event.preventDefault();
      const toolType = this.draggingTool.type;
      this.clearDragState();
      if (this.state?.you?.canAct) {
        const action = toolType === 'duplicator'
          ? { type: 'useDuplicator', area: target.area, index: target.index }
          : { type: 'useRemover', area: target.area, index: target.index };
        this.sendAction(action).then((result) => {
          if (result?.ok) {
            this.selected = { area: target.area, index: target.index };
            this.sound.place();
            if (toolType === 'duplicator') {
              this.showToast(`已复制 ${ALL_UNIT_BY_ID[result.unitId]?.name || '弈子'}，复制器剩余 ${result.duplicators ?? 0} 个。`, 'success', 2600);
            } else {
              this.showToast(`拆下 ${result.removed?.length || 0} 件装备，拆卸器剩余 ${result.removers ?? 0} 个。`, 'success', 2600);
            }
            if (this.state?.you) this.renderGame();
          }
        });
      }
      return;
    }
    if (this.draggingItem) {
      const target = this.itemDropTarget(event.target);
      if (!target) return;
      event.preventDefault();
      const { itemIndex, itemId } = this.draggingItem;
      this.clearDragState();
      if (this.state?.you?.canAct) {
        this.sendAction({ type: 'equipItem', itemIndex, area: target.area, index: target.index }).then((result) => {
          if (result?.ok) {
            this.selected = { area: target.area, index: target.index };
            this.sound.place();
            this.showToast(`「${ITEM_BY_ID[itemId]?.name || '装备'}」已装备。`, 'success', 2200);
            if (this.state?.you) this.renderGame();
          }
        });
      }
      return;
    }
    if (!this.dragging) return;
    const sellTarget = event.target.closest('[data-sell-zone], .dock-shop');
    if (sellTarget) {
      event.preventDefault();
      const from = this.dragging;
      this.clearDragState();
      if (!this.state?.you?.canAct) {
        this.showToast('现在不能出售弈子。', 'info');
        return;
      }
      this.selected = null;
      this.sendAction({ type: 'sell', area: from.area, index: from.index }, { sound: 'sell' }).then((result) => {
        if (result?.ok) {
          this.showToast(`已出售弈子，回收 ${result.value} 阳光${result.itemsReturned?.length ? '与装备' : ''}。`, 'info', 2200);
        }
      });
      return;
    }
    const target = event.target.closest('.own-cell, .bench-slot');
    if (!target) return;
    event.preventDefault();
    const from = this.dragging;
    const to = target.classList.contains('own-cell')
      ? { area: 'board', index: Number(target.dataset.index) }
      : { area: 'bench', index: Number(target.dataset.index) };
    this.clearDragState();
    if (from.area === to.area && from.index === to.index) return;
    this.sendMove(from, to);
  }

  // ———————————————————————— 键盘与计时 ————————————————————————

  handleKeydown(event) {
    if (event.key === 'Escape') {
      if (this.modal === 'augment') return;
      if (document.body.classList.contains('modal-open')) this.closeModal();
      else if (this.selected) {
        this.selected = null;
        if (this.screen === 'game') this.renderGame();
      }
      return;
    }
    const tag = event.target?.tagName?.toLowerCase();
    if (document.body.classList.contains('modal-open')) {
      if (event.key === 'Enter') {
        if (this.modal === 'ip' && event.target?.id === 'ip-address') {
          event.preventDefault();
          this.connectToIp();
        } else if (this.modal === 'lan' && event.target?.id === 'lan-room-name') {
          event.preventDefault();
          this.createNetworkRoom();
        } else if (this.modal === 'profile' && event.target?.id === 'profile-name') {
          event.preventDefault();
          this.saveProfileFromModal();
        } else if (this.modal === 'settings' && event.target?.id === 'settings-name') {
          event.preventDefault();
          this.saveNicknameFromSettings();
        }
      }
      return;
    }
    if (['input', 'textarea', 'select'].includes(tag)) return;
    if (event.code === 'Space' && ['button', 'a'].includes(tag)) return;
    if (this.screen !== 'game' || !this.state?.you?.canAct) return;
    if (event.code === 'Space') {
      event.preventDefault();
      this.sendAction({ type: 'ready', value: !this.state.you.ready }, { sound: 'ready' });
    } else if (event.key.toLowerCase() === 'q' || event.key.toLowerCase() === 'w') {
      this.selectItemByHotkey(event.key.toLowerCase() === 'q' ? 0 : 1);
    } else if (event.key.toLowerCase() === 'r') {
      this.sendAction({ type: 'reroll' }, { sound: 'reroll' });
    } else if (event.key.toLowerCase() === 'e') {
      this.sendAction({ type: 'buyXp' });
    } else if (event.key.toLowerCase() === 'a') {
      this.sendAction({ type: 'autoArrange' }, { sound: 'place' });
    }
  }

  selectItemByHotkey(index) {
    if (this.screen !== 'game' || !this.state?.you?.canAct) return false;
    const chip = $(`.item-shelf-chip[data-item-index="${index}"]`);
    if (!chip || chip.disabled) return false;
    chip.click();
    return true;
  }

  updateTimers() {
    if (!this.state || this.screen !== 'game') return;
    const room = this.state.room;
    const now = Date.now() + this.clockOffset;
    let remaining = 0;
    let total = 1;
    if (room.phase === 'planning') {
      remaining = room.planningEndsAt - now;
      total = this.state.room.round <= 1 ? 60000 : 36000;
    } else if (room.phase === 'combat') {
      remaining = room.combatEndsAt - now;
      total = Math.max(1, room.combatEndsAt - room.combatStartedAt);
    }
    const text = remaining > 0 ? formatTime(remaining) : '00:00';
    const ratio = Math.max(0, Math.min(100, (remaining / total) * 100));
    $$('[data-timer-text]').forEach((el) => {
      if (el.textContent !== text) el.textContent = text;
    });
    $$('[data-timer-bar]').forEach((el) => {
      el.style.width = `${ratio}%`;
    });
    const timer = $('[data-match-clock]');
    if (timer) {
      timer.style.setProperty('--timer-progress', `${ratio}%`);
      timer.classList.toggle('is-urgent', room.phase === 'planning' && remaining > 0 && remaining < 10000);
      timer.classList.toggle('is-critical', room.phase === 'planning' && remaining > 0 && remaining < 5000);
    }
  }
}

const app = new App();
window.__jiangding = app;
app.init().catch((error) => {
  console.error(error);
  const root = document.querySelector('#app');
  if (root) {
    root.innerHTML = `<div class="fatal-error"><h1>草坪加载失败</h1><p>${esc(error.message)}</p><button onclick="location.reload()">重新加载</button></div>`;
  }
});
