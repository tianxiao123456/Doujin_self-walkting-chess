// 装备 UI 层：只生成装备相关的 HTML 片段，不依赖 App 实例。

import { ITEM_BY_ID, ITEM_TIER_LABELS } from '/shared/items.js';
import { itemArt } from './sprites.js';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function itemTooltipMarkup(itemId) {
  const item = ITEM_BY_ID[itemId];
  if (!item) return '';
  return `
    <div class="item-tooltip-card" style="--item-color:${item.color}">
      <div class="it-head">
        <span class="it-art">${itemArt(item.id)}</span>
        <div><span>${ITEM_TIER_LABELS[item.tier] || '装备'}</span><b>${esc(item.name)}</b><small>${esc(item.en)}</small></div>
      </div>
      <p class="it-effect">${esc(item.effect)}</p>
      <p class="it-flavor">${esc(item.desc)}</p>
    </div>
  `;
}

export function itemPill(itemId, { removable = false, area = '', index = 0, unitIndex = 0 } = {}) {
  const item = ITEM_BY_ID[itemId];
  if (!item) return '';
  return `<span class="unit-item-pill" style="--item-color:${item.color}" ${removable ? `data-action="unequip-item" data-area="${area}" data-index="${index}" data-item-index="${unitIndex}" title="卸下 ${esc(item.name)}"` : `title="${esc(item.name)}"`} data-tip-item="${item.id}">${itemArt(item.id)}</span>`;
}

export function duplicatorArt() {
  return `<svg class="item-art duplicator-art" viewBox="0 0 48 48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="46" height="46" rx="12" fill="#86c9ff" opacity=".14"/><rect x="1" y="1" width="46" height="46" rx="12" fill="none" stroke="#9bdcff" stroke-opacity=".42"/><rect x="9" y="12" width="22" height="25" rx="4" fill="#eef7ff" stroke="#6b94ad" stroke-width="1.5" transform="rotate(-7 20 24)"/><rect x="16" y="8" width="22" height="25" rx="4" fill="#bfe9ff" stroke="#4d7e9c" stroke-width="1.5" transform="rotate(7 27 20)"/><path d="M27 13v10M22 18h10" stroke="#3d708d" stroke-width="2" stroke-linecap="round"/><path d="M32 33c4 0 6 3 4 6" fill="none" stroke="#a9ddff" stroke-width="2"/></svg>`;
}

export function removerArt() {
  return `<svg class="item-art remover-art" viewBox="0 0 48 48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="46" height="46" rx="12" fill="#ff9d7a" opacity=".13"/><rect x="1" y="1" width="46" height="46" rx="12" fill="none" stroke="#ffb18f" stroke-opacity=".42"/><path d="M31 8a8 8 0 0 0-9.8 9.8L10 29v9h9l11.2-11.2A8 8 0 0 0 40 17l-6 6-4-4 6-6a8 8 0 0 0-5-5Z" fill="#d7e1e2" stroke="#7f9297" stroke-width="2" stroke-linejoin="round"/><circle cx="33" cy="15" r="2.2" fill="#5b6d71"/><path d="M14 35l5-5" stroke="#ff9f7b" stroke-width="3" stroke-linecap="round"/></svg>`;
}

export function itemShelfHTML({
  items = [],
  itemLimit = 12,
  selectedIndex = null,
  tutorialTarget = null,
  removers = 0,
  duplicators = 0,
  edge = false,
} = {}) {
  const itemPills = items
    .map(
      (itemId, index) => `
        <button class="item-shelf-chip ${selectedIndex === index ? 'is-selected' : ''}" style="--item-color:${ITEM_BY_ID[itemId]?.color || '#aaa'}" draggable="true" data-item-index="${index}" data-item-id="${itemId}" data-action="select-item" data-tip-item="${itemId}" title="点击选择，或直接拖到弈子身上装备${edge && index < 2 ? `（快捷键 ${index === 0 ? 'Q' : 'W'}）` : ''}">
          ${itemArt(itemId)}
          ${edge && index < 2 ? `<kbd class="shelf-keycap">${index === 0 ? 'Q' : 'W'}</kbd>` : ''}
          ${selectedIndex === index ? '<i class="item-selected-dot"></i>' : ''}
        </button>
      `,
    )
    .join('');
  const removerPill = removers > 0
    ? `<button class="item-shelf-chip remover-chip ${selectedIndex === 'remover' ? 'is-selected' : ''}" draggable="true" data-tool="remover" data-action="select-remover" title="装备拆卸器：拖到弈子身上，拆下它的全部装备"><span class="remover-art-wrap">${removerArt()}</span><b class="tool-count">×${removers}</b></button>`
    : '';
  const duplicatorPill = duplicators > 0
    ? `<button class="item-shelf-chip duplicator-chip ${selectedIndex === 'duplicator' ? 'is-selected' : ''}" draggable="true" data-tool="duplicator" data-action="select-duplicator" title="弈子复制器：拖到弈子身上，复制一个一星复制体"><span class="remover-art-wrap">${duplicatorArt()}</span><b class="tool-count">×${duplicators}</b></button>`
    : '';
  const pills = itemPills + removerPill + duplicatorPill;
  const empty = !pills
    ? `<span class="item-shelf-empty"><i class="item-shelf-glyph">✦</i> 野怪掉落</span>`
    : '';
  return `
    <div class="item-shelf ${edge ? 'is-edge' : ''} ${selectedIndex != null ? 'is-arming' : ''} ${tutorialTarget === 'items' ? 'tutorial-highlight' : ''}">
      <span class="item-shelf-label"><i class="item-shelf-glyph">✦</i> 装备栏 <b>${items.length}/${itemLimit}</b>${removers ? `<span class="tool-inline-count">拆×${removers}</span>` : ''}${duplicators ? `<span class="tool-inline-count">复×${duplicators}</span>` : ''}<em>拖到弈子</em></span>
      <div class="item-shelf-list">${pills}${empty}</div>
    </div>
  `;
}
