// 小小英雄 UI 层：棋盘侧边的化身、血条和台词气泡。

import { legendById } from '/shared/data.js';
import { avatarArt } from './sprites.js';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function legendPresenceHTML(you, hurtAt = 0) {
  const legend = legendById(you?.legend);
  const hurt = Date.now() - hurtAt < 900;
  const hp = Math.max(0, Number(you?.hp) || 0);
  const maxHp = Math.max(1, Number(you?.maxHp) || 100);
  const hpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  return `
    <button class="legend-presence ${hurt ? 'is-hurt' : ''}" style="--legend-color:${legend.color}" data-action="legend-emote" title="点击让你的小小英雄说句话">
      <span class="legend-speech">${esc(legend.quote)}</span>
      <span class="legend-body">${avatarArt(legend.avatar)}</span>
      <span class="legend-plate">
        <b>${esc(legend.name)}</b>
        <span class="legend-hp"><i style="width:${hpPct}%"></i></span>
        <small>${hp} HP · LV.${you?.level ?? 4}</small>
      </span>
    </button>
  `;
}
