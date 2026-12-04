// 僵顶之战 · 原创 SVG 角色立绘
// 用几何图形与渐变画出植物大战僵尸风格的弈子，不依赖任何外部图片资源。

import { ALL_UNIT_BY_ID, AVATAR_BY_ID } from '/shared/data.js';
import { ITEM_BY_ID } from '/shared/items.js';

let ART_SEQ = 0;
const nextId = (prefix = 'g') => `${prefix}${++ART_SEQ}`;

// ————————————————————————— 背面立绘系统 —————————————————————————
// BACK_VIEW：渲染器内的正面专属部件（眼/腮红/嘴/眉/面纹/正面头发）通过
// face() 守卫在背面视图自动剔除；wrap() 统一追加 back-view 类标记。
// unitArtBack(id) 与正面共用同一套渲染管线并独立缓存。
let BACK_VIEW = false;
const face = (markup) => (BACK_VIEW ? '' : markup);

const C = {
  soil: '#6e4c31',
  dark: '#26301f',
  leaf: '#62c844',
  leafDark: '#3b8e2b',
  stem: '#4ea93b',
  zombie: '#a6c79b',
  zombieShade: '#779b6d',
  shirt: '#5c5473',
  metal: '#9ba7ad',
};

function eyes(x, y, gap = 13, opts = {}) {
  // 二次元 Q 版大眼：竖椭圆瞳、双高光、上眼睑弧线 + 可选腮红。
  // 背面视图直接返回空——背面没有脸。
  if (BACK_VIEW) return '';
  const { rx = 5.4, ry = 6.8, pupil = 2.7, look = 0.9, angry = false, glow = false, blush = true } = opts;
  const sclera = glow ? '#f5fff0' : '#f7f4df';
  const blushEl = blush
    ? `<ellipse class="chibi-blush" cx="${x - rx - 4.2}" cy="${y + ry * 0.92}" rx="4.6" ry="2.7" fill="#ff9fb0" opacity=".5"/>
       <ellipse class="chibi-blush" cx="${x + gap + rx + 4.2}" cy="${y + ry * 0.92}" rx="4.6" ry="2.7" fill="#ff9fb0" opacity=".5"/>`
    : '';
  const lidEl = `
    <path d="M${x - rx} ${y - ry * 0.5} Q${x} ${y - ry - 1.8} ${x + rx} ${y - ry * 0.5}" stroke="rgba(36,42,29,.45)" stroke-width="1.3" fill="none" stroke-linecap="round"/>
    <path d="M${x + gap - rx} ${y - ry * 0.5} Q${x + gap} ${y - ry - 1.8} ${x + gap + rx} ${y - ry * 0.5}" stroke="rgba(36,42,29,.45)" stroke-width="1.3" fill="none" stroke-linecap="round"/>`;
  const browEl = angry
    ? `<path d="M${x - 5.5} ${y - ry - 3.4} L${x + 5.5} ${y - ry - 1.6}" stroke="#24301d" stroke-width="2.6" stroke-linecap="round"/>
       <path d="M${x + gap + 5.5} ${y - ry - 3.4} L${x + gap - 5.5} ${y - ry - 1.6}" stroke="#24301d" stroke-width="2.6" stroke-linecap="round"/>`
    : '';
  return `
    <g class="chibi-face">
      ${blushEl}
      <ellipse class="chibi-eye" cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${sclera}"/>
      <ellipse class="chibi-eye" cx="${x + gap}" cy="${y}" rx="${rx}" ry="${ry}" fill="${sclera}"/>
      ${lidEl}
      <ellipse cx="${x + look}" cy="${y + 0.9}" rx="${pupil * 0.62}" ry="${pupil * 1.5}" fill="#20261d"/>
      <ellipse cx="${x + gap + look}" cy="${y + 0.9}" rx="${pupil * 0.62}" ry="${pupil * 1.5}" fill="#20261d"/>
      <circle cx="${x + look - 1.1}" cy="${y - ry * 0.36}" r="${pupil * 0.52}" fill="#fff"/>
      <circle cx="${x + gap + look - 1.1}" cy="${y - ry * 0.36}" r="${pupil * 0.52}" fill="#fff"/>
      <circle cx="${x + look + pupil * 0.42}" cy="${y + ry * 0.45}" r="${pupil * 0.3}" fill="#fff" opacity=".85"/>
      <circle cx="${x + gap + look + pupil * 0.42}" cy="${y + ry * 0.45}" r="${pupil * 0.3}" fill="#fff" opacity=".85"/>
      ${browEl}
    </g>
  `;
}

function wrap(defs, body, className = '') {
  const suffix = BACK_VIEW ? ' back-view' : '';
  const classes = className ? `${className}${suffix}` : (BACK_VIEW ? 'back-view' : '');
  return `<svg class="unit-art ${classes}" viewBox="0 0 100 100" role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs>${body}</svg>`;
}

function shadow(cx = 50, cy = 92, rx = 26, ry = 5, opacity = 0.22) {
  return `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#101d0e" opacity="${opacity}"/>`;
}

function leaf(x, y, rot = 0, scale = 1, color = C.leaf) {
  return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})"><path d="M0 0 C-6 -8 -18 -8 -24 0 C-17 8 -5 9 0 0Z" fill="${color}"/><path d="M-2 -1 L-19 1" stroke="#2e7125" stroke-width="1.6" opacity=".55"/></g>`;
}

function peaArt(variant = 'classic') {
  const ice = variant === 'snow';
  const triple = variant === 'triple';
  const gatling = variant === 'gatling';
  const repeater = variant === 'repeater';
  const g1 = nextId('pea');
  const g2 = nextId('pea');
  const bodyColor = ice ? '#78d9f4' : '#6bd348';
  const bodyDark = ice ? '#439ecf' : '#3b9c2e';
  const metal = gatling;
  const defs = `
    <radialGradient id="${g1}" cx="35%" cy="28%" r="75%">
      <stop offset="0" stop-color="${ice ? '#d4fbff' : '#b7f48e'}"/>
      <stop offset=".55" stop-color="${bodyColor}"/>
      <stop offset="1" stop-color="${bodyDark}"/>
    </radialGradient>
    <linearGradient id="${g2}" x1="0" x2="1">
      <stop offset="0" stop-color="${ice ? '#8feaff' : '#8bea61'}"/>
      <stop offset="1" stop-color="${bodyDark}"/>
    </linearGradient>
  `;
  const extraBarrels = [];
  if (repeater) extraBarrels.push(`<rect x="68" y="30" width="23" height="14" rx="7" fill="url(#${g2})" stroke="${bodyDark}" stroke-width="2"/>`);
  if (triple) {
    extraBarrels.push(`<g transform="translate(64 22) rotate(-20)"><rect x="0" y="0" width="20" height="12" rx="6" fill="url(#${g2})" stroke="${bodyDark}" stroke-width="2"/></g>`);
    extraBarrels.push(`<g transform="translate(65 62) rotate(20)"><rect x="0" y="0" width="20" height="12" rx="6" fill="url(#${g2})" stroke="${bodyDark}" stroke-width="2"/></g>`);
  }
  const gatlingBits = gatling
    ? `<g transform="translate(67 31)">
         <rect x="0" y="6" width="30" height="8" rx="4" fill="#56656b"/>
         <rect x="0" y="17" width="30" height="8" rx="4" fill="#56656b"/>
         <rect x="0" y="28" width="30" height="8" rx="4" fill="#56656b"/>
         <rect x="18" y="-2" width="8" height="42" rx="3" fill="#7a8d94"/>
         <circle cx="8" cy="20" r="12" fill="#3f4b50"/>
         <circle cx="8" cy="20" r="6" fill="#2b3337"/>
         <path d="M-7 13 Q-15 20 -7 28" stroke="#26301f" stroke-width="4" fill="none"/>
       </g>
       <path d="M30 79 Q52 88 71 76" stroke="#6f5a35" stroke-width="7" fill="none"/>
       <g fill="#e8c96b"><rect x="37" y="82" width="7" height="11" rx="2"/><rect x="48" y="84" width="7" height="11" rx="2"/><rect x="59" y="82" width="7" height="11" rx="2"/></g>
       <path d="M30 34 Q21 24 19 12" stroke="#3f8a30" stroke-width="5" fill="none" stroke-linecap="round"/>
       <path d="M25 39 L16 34 L21 47Z" fill="#3d8a31"/>`
    : '';
  return wrap(
    defs,
    `
    ${shadow(51, 94, 25, 4.5)}
    <path d="M45 91 Q41 74 48 60" stroke="${C.stem}" stroke-width="9" fill="none" stroke-linecap="round"/>
    ${leaf(43, 84, 150, 0.9)}
    ${leaf(48, 76, 20, 0.65, ice ? '#8ce0d8' : C.leaf)}
    <path d="M25 61 Q12 58 8 66 Q20 73 32 67 Z" fill="${ice ? '#9be8ec' : C.leaf}"/>
    <circle cx="48" cy="46" r="26" fill="url(#${g1})" stroke="${bodyDark}" stroke-width="2.2"/>
    <path d="M61 38 Q78 33 84 43 Q86 50 79 54 Q68 56 59 53 Z" fill="url(#${g2})" stroke="${bodyDark}" stroke-width="2.2"/>
    <ellipse cx="82" cy="45" rx="4" ry="6" fill="${ice ? '#bff6ff' : '#59b83b'}" opacity=".9"/>
    ${extraBarrels.join('')}
    ${eyes(42, 40, 12, { look: 1.3, angry: gatling })}
    ${face(`<path d="M43 55 Q52 61 61 55" stroke="#2d5c24" stroke-width="2" fill="none" stroke-linecap="round"/>`)}
    <path d="M35 30 Q42 24 50 26" stroke="#2d7023" stroke-width="3" fill="none" stroke-linecap="round"/>
    ${ice ? `<g fill="#d3fbff" opacity=".9"><path d="M30 24 l3 -8 4 8Z"/><path d="M22 36 l-7 -3 7 -4Z"/><path d="M66 26 l4 -6 3 7Z"/></g>` : ''}
    ${gatlingBits}
  `,
    gatling ? 'pea-gatling' : '',
  );
}

function sunflowerArt() {
  const g1 = nextId('sun');
  const g2 = nextId('sun');
  const petals = [];
  for (let i = 0; i < 12; i += 1) {
    const a = i * 30;
    petals.push(
      `<ellipse cx="50" cy="22" rx="7" ry="14" fill="#ffd84d" transform="rotate(${a} 50 48)" stroke="#e4aa27" stroke-width="1.2"/>`,
    );
  }
  return wrap(
    `<radialGradient id="${g1}" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#fff8c7"/><stop offset=".7" stop-color="#ffd94f"/><stop offset="1" stop-color="#efa92c"/></radialGradient>
     <radialGradient id="${g2}" cx="42%" cy="33%" r="70%"><stop offset="0" stop-color="#a37440"/><stop offset="1" stop-color="#5c3c21"/></radialGradient>`,
    `
      ${shadow(51, 93, 24, 4.5)}
      <circle cx="50" cy="49" r="38" fill="#ffdd63" opacity=".12"/>
      <path d="M49 91 Q44 74 49 64" stroke="${C.stem}" stroke-width="8" fill="none" stroke-linecap="round"/>
      ${leaf(45, 86, 155, 0.9)}
      ${leaf(54, 79, 18, 0.68)}
      <g>${petals.join('')}</g>
      <circle cx="50" cy="48" r="24" fill="url(#${g2})" stroke="#4b2e18" stroke-width="2"/>
      ${eyes(42, 44, 15, { look: 0.6, glow: false })}
      ${face(`<path d="M39 57 Q50 66 61 57" stroke="#342012" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <circle cx="35" cy="52" r="3" fill="#e5a52b" opacity=".45"/>
      <circle cx="65" cy="52" r="3" fill="#e5a52b" opacity=".45"/>`)}
      <path d="M36 27 l3 -5 2 6" stroke="#fff6b0" stroke-width="1.5"/>
    `,
  );
}

function mushroomArt(variant = 'puff') {
  const config = {
    puff: { cap: '#df7cbb', capDark: '#a84986', spot: '#ffd0ec', body: '#f1d9c1', eye: 7, wide: 0 },
    fume: { cap: '#9b70cb', capDark: '#62418f', spot: '#e5c9ff', body: '#d9c2ae', eye: 7, wide: 14 },
    doom: { cap: '#493762', capDark: '#251a35', spot: '#9070c7', body: '#a58d9e', eye: 10, wide: 6 },
    ice: { cap: '#75d8ee', capDark: '#3b95b6', spot: '#d9fbff', body: '#d5ecdc', eye: 7, wide: 2 },
    magnet: { cap: '#c0544c', capDark: '#7e2d2d', spot: '#e9e6dc', body: '#e5d6c6', eye: 7, wide: 0 },
  }[variant] || { cap: '#df7cbb', capDark: '#a84986', spot: '#ffd0ec', body: '#f1d9c1', eye: 7, wide: 0 };
  const g1 = nextId('mush');
  const wide = config.wide;
  const magnet = variant === 'magnet'
    ? `<g transform="translate(29 76) rotate(-12)"><path d="M0 0 h13 v18 q0 11 12 11 t12 -11 V0 h13 v18 q0 23 -25 23 T0 18Z" fill="#d64c44" stroke="#72251f" stroke-width="2"/><rect x="3" y="0" width="9" height="12" fill="#e9e6dc"/><rect x="40" y="0" width="9" height="12" fill="#e9e6dc"/></g>`
    : '';
  const iceBits = variant === 'ice'
    ? `<g fill="#d6fbff" opacity=".95"><path d="M23 35 l4 -10 4 10Z"/><path d="M73 28 l3 -8 3 8Z"/><path d="M37 20 l2 -7 3 7Z"/></g>`
    : '';
  const doomBits = variant === 'doom'
    ? `<g fill="#f0b9ff"><circle cx="41" cy="42" r="2" fill="#f6d8ff"/><circle cx="62" cy="34" r="1.5"/><circle cx="69" cy="48" r="1.2"/></g><path d="M67 17 L74 6" stroke="#f6c9ff" stroke-width="2" opacity=".7"/>`
    : '';
  return wrap(
    `<linearGradient id="${g1}" x1="0" x2="1"><stop offset="0" stop-color="${config.cap}"/><stop offset="1" stop-color="${config.capDark}"/></linearGradient>
     <radialGradient id="${g1}b" cx="40%" cy="30%" r="70%"><stop offset="0" stop-color="${config.spot}"/><stop offset="1" stop-color="${config.cap}"/></radialGradient>`,
    `
      ${shadow(51, 93, 25, 4.5)}
      <path d="M50 92 Q43 72 47 56" stroke="#8bb66d" stroke-width="8" fill="none" stroke-linecap="round"/>
      ${leaf(47, 85, 150, 0.7, '#7bbf64')}
      <path d="M32 61 Q31 83 45 86 Q60 88 68 77 Q72 68 68 57Z" fill="${config.body}" stroke="#78604e" stroke-width="2"/>
      <path d="M${23 - wide} 50 Q${28 - wide * 2} 20 50 16 Q${74 + wide * 2} 18 ${80 + wide} 49 Q${80 + wide} 58 68 57 Q55 51 50 57 Q42 62 32 57 Q${24 - wide} 56 ${23 - wide} 50Z" fill="url(#${g1})" stroke="${config.capDark}" stroke-width="2.2"/>
      <ellipse cx="41" cy="32" rx="7" ry="5" fill="${config.spot}" opacity=".85" transform="rotate(-15 41 32)"/>
      <ellipse cx="62" cy="37" rx="5" ry="3.4" fill="${config.spot}" opacity=".7" transform="rotate(18 62 37)"/>
      ${eyes(41, 67, 16, { look: 0.6, angry: variant === 'doom', glow: variant === 'doom' })}
      ${face(`<path d="M48 78 Q55 82 61 77" stroke="#5e4637" stroke-width="1.8" fill="none" stroke-linecap="round"/>`)}
      ${iceBits}${doomBits}${magnet}
    `,
    `mushroom-${variant}`,
  );
}

function nutArt(variant = 'classic') {
  const tall = variant === 'tall';
  const g1 = nextId('nut');
  const g2 = nextId('nut');
  const bodyCy = tall ? 49 : 54;
  const bodyRx = tall ? 27 : 33;
  const bodyRy = tall ? 42 : 34;
  return wrap(
    `<radialGradient id="${g1}" cx="35%" cy="25%" r="80%"><stop offset="0" stop-color="#e6bd7e"/><stop offset=".7" stop-color="#b98142"/><stop offset="1" stop-color="#815528"/></radialGradient>
     <linearGradient id="${g2}" x1="0" x2="1"><stop offset="0" stop-color="#d5a362"/><stop offset="1" stop-color="#9b682f"/></linearGradient>`,
    `
      ${shadow(51, 94, tall ? 25 : 30, 4.5)}
      <g transform="translate(0 ${tall ? -6 : 0})">
        <path d="M28 68 Q16 61 15 50 Q23 55 31 57" fill="${C.leaf}"/>
        <path d="M73 68 Q85 59 86 47 Q77 54 69 57" fill="${C.leaf}"/>
        <ellipse cx="50" cy="${bodyCy}" rx="${bodyRx}" ry="${bodyRy}" fill="url(#${g1})" stroke="#6e4824" stroke-width="2.4"/>
        <ellipse cx="50" cy="${bodyCy - bodyRy + 8}" rx="${bodyRx * 0.6}" ry="8" fill="#f3d9a2" opacity=".25"/>
        <path d="M${50 - bodyRx + 7} ${bodyCy - 4} Q${50 - bodyRx + 2} ${bodyCy + 8} ${50 - bodyRx + 8} ${bodyCy + 17}" stroke="#79512a" stroke-width="1.8" fill="none" opacity=".55"/>
        <path d="M${50 + bodyRx - 9} ${bodyCy - 9} Q${50 + bodyRx - 2} ${bodyCy + 3} ${50 + bodyRx - 8} ${bodyCy + 12}" stroke="#79512a" stroke-width="1.8" fill="none" opacity=".55"/>
        ${eyes(41, bodyCy - 5, 17, { look: -0.2, angry: false })}
        ${face(`<path d="M42 ${bodyCy + 14} Q50 ${bodyCy + 20} 59 ${bodyCy + 13}" stroke="#5f3b1a" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <circle cx="35" cy="${bodyCy + 8}" r="3.4" fill="#d8a25a" opacity=".4"/>
        <circle cx="64" cy="${bodyCy + 4}" r="2.6" fill="#d8a25a" opacity=".4"/>`)}
        ${tall ? `<path d="M34 17 L41 11 L48 18 L57 10 L66 18" stroke="#f4d9a5" stroke-width="1.8" fill="none" opacity=".4"/>` : ''}
      </g>
    `,
  );
}

function zombieArt(variant = 'plain') {
  const g = nextId('zomb');
  const yeti = variant === 'yeti';
  const imp = variant === 'imp';
  const skin = variant === 'gargantuar' ? '#9dbb8d' : yeti ? '#a9d9e8' : imp ? '#c8a9dd' : '#b6d3a5';
  const skinDark = variant === 'gargantuar' ? '#62845d' : yeti ? '#6f9fae' : imp ? '#8d6ca5' : '#819f72';
  const football = variant === 'football';
  const big = variant === 'gargantuar';
  const newspaper = variant === 'newspaper';
  const screenDoor = variant === 'screen';
  const balloon = variant === 'balloon';
  const flag = variant === 'flag';
  const pogo = variant === 'pogo';
  const digger = variant === 'digger';
  const jackbox = variant === 'jackbox';
  const hat = (() => {
    if (variant === 'cone') {
      return `<path d="M43 24 L50 -2 L59 24Z" fill="#e38234" stroke="#9e4f1c" stroke-width="2"/><path d="M41 24 H61 L58 32 H44Z" fill="#b95f27"/>`;
    }
    if (variant === 'bucket') {
      return `<path d="M35 26 L38 4 H65 L67 26Z" fill="#aebac1" stroke="#66737b" stroke-width="2"/><ellipse cx="51" cy="25" rx="16" ry="4.4" fill="#75838b" opacity=".7"/><path d="M40 10 H60" stroke="#d7e1e5" stroke-width="2" opacity=".7"/>`;
    }
    if (variant === 'pole') {
      return `<path d="M79 44 L30 91" stroke="#bd9c68" stroke-width="4" stroke-linecap="round"/><path d="M79 44 L84 34" stroke="#d4b47c" stroke-width="4"/><path d="M31 42 Q40 36 50 42" stroke="#b84444" stroke-width="4" fill="none"/>`;
    }
    if (football) {
      return `<path d="M30 30 Q33 9 52 8 Q69 10 72 28 L68 40 L32 39Z" fill="#8e3b35" stroke="#4f1e1b" stroke-width="2.2"/><path d="M58 10 Q78 16 74 32 Q70 36 66 34" fill="none" stroke="#e6e2d4" stroke-width="3"/><path d="M32 32 H69" stroke="#e6e2d4" stroke-width="2" opacity=".8"/><g transform="translate(34 7) rotate(-8)"><rect x="0" y="0" width="8" height="14" rx="3" fill="#f1e9d4"/></g>`;
    }
    if (yeti) {
      return `<path d="M29 31 Q26 5 50 4 Q75 7 72 33 Q65 25 60 18 Q55 28 49 20 Q42 29 36 19 Q32 27 29 31Z" fill="#eef9fb" stroke="#94bdc9" stroke-width="2"/><path d="M41 20 Q47 15 53 20 Q49 25 41 20Z" fill="#b8e2ec"/>`;
    }
    if (digger) {
      return `<path d="M28 31 Q27 14 50 13 Q73 14 73 31Z" fill="#e2b53a" stroke="#a5791d" stroke-width="2"/><path d="M25 30 H76 Q79 34 75 38 H27 Q23 34 25 30Z" fill="#f1ca58" stroke="#a5791d" stroke-width="2"/><path d="M50 15 V5" stroke="#f4dd7c" stroke-width="3"/><circle cx="50" cy="4" r="4" fill="#ffe986"/>`;
    }
    if (jackbox) {
      return `<path d="M30 30 Q31 8 50 7 Q69 8 70 30 L66 38 H34Z" fill="#674b7c" stroke="#3f2c4b" stroke-width="2"/><path d="M34 22 H67" stroke="#ffd35c" stroke-width="3"/><path d="M50 8 L45 1 M50 8 L55 1" stroke="#ffd35c" stroke-width="3" stroke-linecap="round"/><circle cx="42" cy="17" r="3" fill="#ff9fe3"/><circle cx="58" cy="17" r="3" fill="#8fd7ff"/>`;
    }
    if (imp) {
      return `<path d="M36 25 Q28 16 36 10 Q43 7 46 16 Q49 6 57 10 Q66 16 58 25Z" fill="#5c456f" opacity=".85"/><path d="M33 18 L26 11 M67 18 L74 11" stroke="#5c456f" stroke-width="3" stroke-linecap="round"/>`;
    }
    if (big) {
      return `<path d="M27 31 Q30 8 50 8 Q70 10 72 32 L66 40 H33Z" fill="#4c4a43" stroke="#2f2e2a" stroke-width="2"/><path d="M27 31 Q47 25 73 32" stroke="#7f7664" stroke-width="3" opacity=".6"/>`;
    }
    return `<path d="M38 29 Q29 20 41 13 Q48 5 59 12 Q70 18 61 30Z" fill="#2c321f" opacity=".8"/>`;
  })();
  const body = big
    ? `<path d="M20 90 Q18 63 33 52 Q48 45 64 52 Q82 63 79 90Z" fill="${C.shirt}" stroke="#3e3549" stroke-width="2"/>
       <path d="M27 64 Q39 55 50 58 L45 89 H26Z" fill="#74678b" opacity=".5"/>
       <path d="M66 64 Q52 56 45 59" stroke="#c65353" stroke-width="3" opacity=".55"/>`
    : football
      ? `<path d="M25 89 Q23 65 37 54 Q50 49 65 54 Q79 66 75 89Z" fill="#8e3b35" stroke="#4f1e1b" stroke-width="2"/>
         <path d="M28 54 Q20 53 17 63 Q24 69 35 63Z" fill="#b95147" stroke="#4f1e1b" stroke-width="2"/>
         <path d="M72 54 Q80 53 83 63 Q76 69 65 63Z" fill="#b95147" stroke="#4f1e1b" stroke-width="2"/>
         <path d="M34 61 H66" stroke="#e4dcc9" stroke-width="2" opacity=".65"/>`
      : `<path d="M28 90 Q25 67 36 55 Q49 48 64 54 Q78 65 74 90Z" fill="${C.shirt}" stroke="#3e3549" stroke-width="2"/>
         <path d="M34 57 Q43 51 50 55 L46 68 Q38 66 34 57Z" fill="#8b7eaa" opacity=".55"/>
         <path d="M29 67 Q18 65 13 72 L16 79 Q27 77 34 71" fill="${skin}" stroke="${skinDark}" stroke-width="1.6"/>
         <path d="M71 67 Q82 64 88 70 L85 78 Q74 77 66 71" fill="${skin}" stroke="${skinDark}" stroke-width="1.6"/>`;
  const extraWound = big ? `<path d="M30 75 L39 68 M28 80 L37 73" stroke="#c45c5c" stroke-width="1.8" opacity=".7"/>` : `<path d="M60 66 l7 9 -4 1" stroke="#c45c5c" stroke-width="1.3" fill="none" opacity=".5"/>`;
  let props = '';
  if (flag) {
    props += `<path d="M81 88 L83 6" stroke="#8d744c" stroke-width="3.5" stroke-linecap="round"/><path d="M83 8 L98 15 L83 22Z" fill="#d95d4f" stroke="#8f322c" stroke-width="1.8"/><path d="M85 13 Q90 10 94 13" stroke="#ffd9ca" stroke-width="2" fill="none" opacity=".7"/>`;
  }
  if (newspaper) {
    props += `<g transform="translate(67 66) rotate(-12)"><rect x="0" y="0" width="25" height="18" rx="2" fill="#e8e0c7" stroke="#8d826d" stroke-width="1.5"/><path d="M4 5 H21 M4 9 H21 M4 13 H16" stroke="#7e8c7a" stroke-width="1.2"/><path d="M4 3 H9 V16 H4Z" fill="#b8c8b1"/></g>`;
  }
  if (screenDoor) {
    props += `<g transform="translate(58 42) rotate(4)"><rect x="0" y="0" width="34" height="48" rx="3" fill="#9fadb0" opacity=".72" stroke="#5e6b6e" stroke-width="2"/><path d="M4 4 H30 V44 H4Z" fill="none" stroke="#c9d6d7" stroke-width="1"/><g stroke="#748487" stroke-width=".8" opacity=".85"><path d="M8 6 V42 M14 6 V42 M20 6 V42 M26 6 V42"/><path d="M5 11 H29 M5 19 H29 M5 27 H29 M5 35 H29"/></g><path d="M30 22 H37" stroke="#5e6b6e" stroke-width="2.5"/></g>`;
  }
  if (balloon) {
    props += `<g transform="translate(76 26)"><path d="M0 8 Q-18 -12 0 -22 Q18 -12 0 8Z" fill="#d65a67" stroke="#8e303a" stroke-width="2"/><path d="M-7 -13 Q-2 -18 6 -14" stroke="#ffc6c9" stroke-width="2" fill="none" opacity=".8"/><path d="M0 8 Q4 22 -3 36" stroke="#d4c8ad" stroke-width="1.4" fill="none"/></g>`;
  }
  if (pogo) {
    props += `<path d="M68 88 L73 43" stroke="#8b9699" stroke-width="4.5"/><path d="M64 43 H82" stroke="#c0c9cb" stroke-width="4" stroke-linecap="round"/><path d="M68 87 Q61 95 54 91" stroke="#778588" stroke-width="3" fill="none"/><path d="M64 61 H82" stroke="#ffd35c" stroke-width="2" opacity=".7"/>`;
  }
  if (digger) {
    props += `<g transform="translate(74 64) rotate(18)"><rect x="0" y="0" width="5" height="25" fill="#8b6a45"/><path d="M2 25 Q14 27 9 37 Q2 30 -4 33Z" fill="#aab7bc" stroke="#66747a" stroke-width="1.5"/></g><path d="M32 58 Q22 63 14 60" stroke="#4a3c2c" stroke-width="3" fill="none" opacity=".6"/>`;
  }
  if (jackbox) {
    props += `<g transform="translate(18 70)"><rect x="0" y="0" width="26" height="20" rx="3" fill="#6e4d7f" stroke="#3f2c4b" stroke-width="2"/><path d="M5 7 H21 M5 12 H17" stroke="#f0d27a" stroke-width="2"/><path d="M19 -7 Q30 -4 26 4" stroke="#d7d0b6" stroke-width="2" fill="none"/></g>`;
  }
  if (yeti) {
    props += `<path d="M33 58 Q24 66 30 77" stroke="#eef9fb" stroke-width="4" fill="none"/><path d="M65 58 Q75 66 69 76" stroke="#eef9fb" stroke-width="4" fill="none"/><path d="M28 90 Q36 84 45 90 M56 90 Q65 84 73 90" stroke="#dff4f8" stroke-width="3" fill="none" opacity=".8"/>`;
  }
  if (imp) {
    props += `<path d="M24 82 Q17 75 12 78" stroke="#8d6ca5" stroke-width="4" stroke-linecap="round"/><path d="M74 82 Q82 74 87 78" stroke="#8d6ca5" stroke-width="3" stroke-linecap="round"/>`;
  }
  return wrap(
    `<radialGradient id="${g}" cx="36%" cy="26%" r="80%"><stop offset="0" stop-color="${skin}"/><stop offset="1" stop-color="${skinDark}"/></radialGradient>`,
    `
      ${shadow(50, 94, big ? 34 : 26, 4.8)}
      <g transform="${big ? 'translate(0 -4) scale(1)' : imp ? 'translate(50 94) scale(.78) translate(-50 -94)' : ''}">
        ${big ? `<path d="M23 91 Q10 92 7 88" stroke="#5b5548" stroke-width="7" stroke-linecap="round"/>` : ''}
        <path d="M33 88 Q34 92 28 95 M64 88 Q68 93 74 94" stroke="#39424a" stroke-width="5" stroke-linecap="round"/>
        <path d="M31 82 Q40 88 40 92" stroke="#343b3f" stroke-width="6" stroke-linecap="round"/>
        ${body}
        <g transform="${big ? 'translate(0 -5)' : ''}">
          <g class="chibi-head" transform="translate(50 47) scale(${big ? 1.1 : 1.18}) translate(-50 -47)">
            <path d="M37 47 Q38 37 50 36 Q63 37 65 48 L63 57 Q57 63 49 62 Q40 61 37 54Z" fill="url(#${g})" stroke="${skinDark}" stroke-width="2"/>
            <path d="M47 50 Q52 54 55 50" stroke="#4f6248" stroke-width="1.5" fill="none" opacity=".7"/>
            ${eyes(44, 45.5, 12.5, { look: 1.1, blush: true })}
            ${face(`<path d="M40 53 Q47 58 52 54" stroke="#5b453b" stroke-width="1.8" fill="none" stroke-linecap="round"/>
            <path d="M46 59 Q50 63 57 58" stroke="#5b453b" stroke-width="1.4" fill="none" opacity=".7"/>`)}
            <path d="M36 44 Q42 42 47 44" stroke="#536b4e" stroke-width="2" fill="none" opacity=".7"/>
            ${hat}
          </g>
          ${extraWound}
          ${football ? `<path d="M56 32 Q73 21 86 28" stroke="#6d2d28" stroke-width="0" fill="none"/>` : ''}
          ${big ? `<g transform="translate(73 50) rotate(14)"><path d="M0 -8 L9 67" stroke="#7b5b39" stroke-width="8"/><path d="M9 64 Q22 67 24 79" stroke="#7b5b39" stroke-width="10"/><path d="M4 59 L17 56" stroke="#4d3823" stroke-width="3"/></g>` : ''}
        </g>
        ${props}
      </g>
    `,
    big ? 'zombie-gargantuar' : '',
  );
}

function potatoArt() {
  const g = nextId('pot');
  return wrap(
    `<radialGradient id="${g}" cx="40%" cy="30%" r="75%"><stop offset="0" stop-color="#e6b85e"/><stop offset="1" stop-color="#9b6c29"/></radialGradient>`,
    `
      ${shadow(50, 93, 29, 5)}
      <path d="M18 91 Q26 80 50 81 Q74 80 83 91Z" fill="#72512e"/>
      <path d="M29 81 Q23 58 38 48 Q50 40 64 50 Q78 63 72 82 Q57 90 29 81Z" fill="url(#${g})" stroke="#75511f" stroke-width="2.4"/>
      <circle cx="40" cy="59" r="3" fill="#7e571d" opacity=".55"/>
      <circle cx="60" cy="72" r="2.2" fill="#7e571d" opacity=".55"/>
      <circle cx="66" cy="57" r="2.8" fill="#7e571d" opacity=".55"/>
      ${eyes(42, 61, 15, { look: 0.5, angry: true })}
      ${face(`<path d="M44 73 Q51 77 59 72" stroke="#694519" stroke-width="2" fill="none" stroke-linecap="round"/>`)}
      <path d="M52 45 Q58 34 66 31" stroke="#e7d9b2" stroke-width="2" fill="none" stroke-linecap="round"/>
      <g transform="translate(66 25)"><circle r="6" fill="#ffce4d"/><path d="M-2 -7 l2 -6 3 7Z" fill="#ff7a3c"/><circle r="2.4" fill="#fff2a3"/></g>
      <g stroke="#8a6530" stroke-width="1.4" opacity=".6"><path d="M35 80 l5 -3"/><path d="M62 84 l6 -2"/></g>
    `,
  );
}

function cherryArt() {
  const g1 = nextId('cherry');
  const g2 = nextId('cherry');
  return wrap(
    `<radialGradient id="${g1}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ff8a7e"/><stop offset=".6" stop-color="#e83f3f"/><stop offset="1" stop-color="#9f222d"/></radialGradient>
     <radialGradient id="${g2}" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ff6d64"/><stop offset="1" stop-color="#b72937"/></radialGradient>`,
    `
      ${shadow(50, 94, 31, 5)}
      <path d="M39 44 Q35 22 53 13 Q68 16 64 36" stroke="#4f8b34" stroke-width="3.6" fill="none" stroke-linecap="round"/>
      <path d="M61 41 Q71 21 58 10" stroke="#3f772b" stroke-width="3.4" fill="none" stroke-linecap="round"/>
      ${leaf(53, 18, -30, 0.7)}
      <circle cx="36" cy="62" r="24" fill="url(#${g1})" stroke="#7d1c27" stroke-width="2.2"/>
      <circle cx="68" cy="66" r="21" fill="url(#${g2})" stroke="#7d1c27" stroke-width="2.2"/>
      ${eyes(28, 58, 13, { look: 0.6, angry: true, glow: false })}
      ${eyes(62, 63, 11, { look: 0.6, angry: true })}
      ${face(`<path d="M31 72 Q37 78 44 71" stroke="#5f1820" stroke-width="2" fill="none" stroke-linecap="round"/>
      <path d="M62 76 Q68 80 73 74" stroke="#5f1820" stroke-width="1.8" fill="none" stroke-linecap="round"/>`)}
      <g transform="translate(55 31)"><path d="M0 0 Q7 6 2 12" stroke="#e8c583" stroke-width="2" fill="none"/><circle cx="2" cy="14" r="3.2" fill="#ffcc42"/></g>
      <g fill="#ffb86b" opacity=".75"><circle cx="16" cy="45" r="2.4"/><circle cx="86" cy="51" r="2"/><circle cx="78" cy="85" r="1.6"/></g>
    `,
  );
}

function chomperArt() {
  const g = nextId('chomp');
  return wrap(
    `<radialGradient id="${g}" cx="38%" cy="25%" r="80%"><stop offset="0" stop-color="#d28bf0"/><stop offset=".65" stop-color="#9b4bbf"/><stop offset="1" stop-color="#5c226e"/></radialGradient>`,
    `
      ${shadow(50, 93, 28, 5)}
      <path d="M44 92 Q38 72 45 58" stroke="#5d9d40" stroke-width="8" fill="none" stroke-linecap="round"/>
      ${leaf(41, 84, 155, 0.9)}
      ${leaf(50, 77, 20, 0.65)}
      <path d="M31 46 Q37 22 58 24 Q76 28 75 48 L67 57 Q56 51 49 57 Q38 67 31 58Z" fill="url(#${g})" stroke="#4c1f60" stroke-width="2.2"/>
      <path d="M31 49 Q43 55 54 51 Q66 47 77 54 Q73 72 57 77 Q40 74 31 60Z" fill="#451b4b" stroke="#38123f" stroke-width="2"/>
      <path d="M33 53 Q49 57 64 52" stroke="#8f3f9c" stroke-width="5" fill="none"/>
      ${face(`<g fill="#f6ebce">
        <path d="M38 54 l4 8 4 -8Z"/><path d="M50 55 l3.5 7 3.5 -7Z"/><path d="M61 53 l3 8 4 -8Z"/>
        <path d="M38 68 l4 -7 3 8Z"/><path d="M50 70 l3 -7 3 7Z"/><path d="M61 68 l3 -7 4 7Z"/>
      </g>`)}
      <circle cx="46" cy="38" r="8" fill="#c980e4" opacity=".5"/>
      <circle cx="64" cy="35" r="4" fill="#e2acf3" opacity=".45"/>
      ${eyes(43, 38, 16, { look: 1, angry: true })}
      <path d="M50 20 Q54 8 62 6" stroke="#6e2c7a" stroke-width="2.5" fill="none" stroke-linecap="round"/>
      <path d="M62 10 Q69 5 75 10 Q69 15 61 13Z" fill="#74b84a"/>
    `,
  );
}

function cactusArt() {
  const g = nextId('cactus');
  const spikes = [];
  for (let i = 0; i < 8; i += 1) {
    const y = 32 + i * 6;
    spikes.push(`<path d="M31 ${y} l-7 -3 6 5Z" fill="#d7e99b"/><path d="M57 ${y + 2} l7 -3 -6 5Z" fill="#d7e99b"/>`);
  }
  return wrap(
    `<linearGradient id="${g}" x1="0" x2="1"><stop offset="0" stop-color="#8fd46b"/><stop offset="1" stop-color="#3e8d45"/></linearGradient>`,
    `
      ${shadow(51, 94, 25, 4.5)}
      <path d="M38 92 Q35 68 39 47 Q40 31 50 29 Q60 31 61 47 Q65 68 61 92Z" fill="url(#${g})" stroke="#306c3b" stroke-width="2.2"/>
      <path d="M40 64 Q26 61 24 49 Q23 40 30 39 Q36 40 37 49 Q38 55 45 56Z" fill="#63b85d" stroke="#306c3b" stroke-width="1.8"/>
      <path d="M59 72 Q72 70 76 58 Q78 50 71 48 Q64 50 63 58 Q62 64 56 65Z" fill="#63b85d" stroke="#306c3b" stroke-width="1.8"/>
      ${spikes.join('')}
      ${eyes(43, 48, 13, { look: 0.5 })}
      ${face(`<path d="M45 58 Q50 62 56 58" stroke="#2e6637" stroke-width="1.8" fill="none"/>`)}
      <g transform="translate(50 22)">
        <g fill="#ff9bc6"><ellipse cx="-7" cy="0" rx="5" ry="9" transform="rotate(-40)"/><ellipse cx="7" cy="0" rx="5" ry="9" transform="rotate(40)"/><ellipse cx="0" cy="-6" rx="5" ry="9"/></g>
        <circle r="5" fill="#ffe36d"/>
      </g>
      <g stroke="#e1f1aa" stroke-width="1.4"><path d="M36 37 l-4 -5"/><path d="M64 42 l4 -5"/></g>
    `,
  );
}

function melonArt() {
  const g1 = nextId('melon');
  return wrap(
    `<radialGradient id="${g1}" cx="36%" cy="30%" r="78%"><stop offset="0" stop-color="#b7ef8d"/><stop offset=".6" stop-color="#64b94d"/><stop offset="1" stop-color="#2f762f"/></radialGradient>`,
    `
      ${shadow(50, 94, 35, 5.5)}
      <path d="M19 91 L76 91 L68 75 L28 75Z" fill="#8b6237" stroke="#573c22" stroke-width="2"/>
      <circle cx="25" cy="88" r="7" fill="#6b4a2b" stroke="#4a321c" stroke-width="2"/>
      <circle cx="69" cy="88" r="7" fill="#6b4a2b" stroke="#4a321c" stroke-width="2"/>
      <path d="M35 77 Q31 55 50 47 Q66 44 72 58 L63 76Z" fill="#a77b44" stroke="#634626" stroke-width="2"/>
      <path d="M49 49 L68 21" stroke="#795328" stroke-width="6" stroke-linecap="round"/>
      <path d="M62 24 Q61 12 70 7" stroke="#795328" stroke-width="4" fill="none" stroke-linecap="round"/>
      <circle cx="57" cy="51" r="30" fill="url(#${g1})" stroke="#245a28" stroke-width="2.4"/>
      <path d="M40 27 Q58 47 45 78 M57 24 Q43 51 68 74 M70 34 Q60 51 72 62" stroke="#2f7035" stroke-width="4" fill="none" opacity=".7"/>
      ${eyes(49, 46, 17, { look: 0.7, angry: false })}
      ${face(`<path d="M47 61 Q56 66 64 58" stroke="#235328" stroke-width="2.2" fill="none" stroke-linecap="round"/>`)}
      <path d="M28 26 Q38 16 48 20" stroke="#a8de72" stroke-width="1.6" fill="none" opacity=".5"/>
    `,
  );
}

function cornArt() {
  const g = nextId('corn');
  return wrap(
    `<linearGradient id="${g}" x1="0" x2="1"><stop offset="0" stop-color="#ffe58a"/><stop offset=".7" stop-color="#ebbb39"/><stop offset="1" stop-color="#b97f19"/></linearGradient>`,
    `
      ${shadow(51, 94, 35, 5)}
      <path d="M18 91 H81 L72 78 H27Z" fill="#6e5d45" stroke="#443a2b" stroke-width="2"/>
      <circle cx="28" cy="88" r="7" fill="#3d3c35" stroke="#2b2a26" stroke-width="2"/>
      <circle cx="71" cy="88" r="7" fill="#3d3c35" stroke="#2b2a26" stroke-width="2"/>
      <path d="M19 79 H79 L71 64 H26Z" fill="#7b8c8c" stroke="#465858" stroke-width="2"/>
      <path d="M30 67 Q29 35 49 21 Q72 32 72 64 Q55 75 30 67Z" fill="url(#${g})" stroke="#8e661c" stroke-width="2"/>
      <g fill="#c89424" opacity=".55">
        <circle cx="42" cy="36" r="2"/><circle cx="54" cy="31" r="2"/><circle cx="62" cy="41" r="2"/><circle cx="46" cy="49" r="2"/><circle cx="58" cy="54" r="2"/><circle cx="39" cy="58" r="2"/>
      </g>
      ${eyes(42, 43, 13, { look: 0.8, angry: true })}
      ${face(`<path d="M44 57 Q52 62 61 55" stroke="#7f5313" stroke-width="2.2" fill="none" stroke-linecap="round"/>`)}
      <path d="M65 31 Q82 28 88 40 Q88 50 78 53 L68 49Z" fill="#7e8d8c" stroke="#3f5050" stroke-width="2"/>
      <circle cx="84" cy="41" r="7" fill="#394647"/>
      <path d="M28 50 Q21 53 21 63" stroke="#527438" stroke-width="3" fill="none"/>
      <path d="M22 63 Q31 68 36 61" fill="#5c8d49" stroke="#3e6630" stroke-width="1.4"/>
    `,
  );
}

function pepperArt() {
  const g = nextId('pep');
  return wrap(
    `<linearGradient id="${g}" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#ff8b5c"/><stop offset=".5" stop-color="#e33f31"/><stop offset="1" stop-color="#9d1d1f"/></linearGradient>`,
    `
      ${shadow(50, 94, 25, 5)}
      <g fill="#ff9e38" opacity=".8"><path d="M15 56 Q5 42 17 29 Q18 45 26 49Z"/><path d="M83 52 Q94 37 82 24 Q81 42 73 47Z"/><path d="M21 80 Q8 78 4 66 Q15 70 25 66Z"/><path d="M80 78 Q92 75 96 63 Q86 69 75 65Z"/></g>
      <path d="M44 84 Q28 69 30 45 Q32 29 47 25 Q63 23 70 38 Q78 58 61 79 Q54 88 44 84Z" fill="url(#${g})" stroke="#791b20" stroke-width="2.4"/>
      <path d="M47 24 Q46 12 56 8 Q64 12 61 24" stroke="#4c943b" stroke-width="5" fill="none" stroke-linecap="round"/>
      ${leaf(50, 14, 170, 0.65, '#63b24a')}
      ${eyes(43, 48, 13, { look: 0.8, angry: true })}
      ${face(`<path d="M44 63 Q49 58 55 63 Q52 70 46 68Z" fill="#5e1319"/>`)}
      <path d="M35 39 L40 35" stroke="#ffb381" stroke-width="2" opacity=".5"/>
      <g fill="#ffe66b"><circle cx="19" cy="34" r="2"/><circle cx="85" cy="33" r="1.6"/><circle cx="82" cy="85" r="2"/></g>
    `,
  );
}

function zomboniArt() {
  const g = nextId('zoni');
  return wrap(
    `<linearGradient id="${g}" x1="0" x2="1"><stop offset="0" stop-color="#9cd7dd"/><stop offset="1" stop-color="#4b8c9d"/></linearGradient>`,
    `
      ${shadow(50, 94, 38, 5.5)}
      <path d="M17 84 Q12 70 22 57 L60 51 Q78 53 84 66 L84 83Z" fill="url(#${g})" stroke="#305e6a" stroke-width="2.4"/>
      <path d="M55 51 L60 34 Q66 25 75 32 L79 52Z" fill="#d4edf2" stroke="#6e99a4" stroke-width="2"/>
      <circle cx="31" cy="82" r="13" fill="#2e3333" stroke="#161b1b" stroke-width="4"/>
      <circle cx="31" cy="82" r="5" fill="#879194"/>
      <circle cx="72" cy="83" r="11" fill="#2e3333" stroke="#161b1b" stroke-width="4"/>
      <circle cx="72" cy="83" r="4" fill="#879194"/>
      <g transform="translate(59 31) scale(.55)">
        <circle cx="0" cy="0" r="23" fill="#b6d2a6" stroke="#7f9c73" stroke-width="3"/>
        ${eyes(-5, -3, 11, { look: 0.5, rx: 4.2, ry: 5.4, pupil: 2 })}
        ${face(`<path d="M-9 12 Q0 18 10 10" stroke="#5f5144" stroke-width="3" fill="none"/>`)}
      </g>
      <path d="M20 64 Q43 56 68 58" stroke="#c8f4ff" stroke-width="3" fill="none" opacity=".6"/>
      <g transform="translate(24 57)"><path d="M0 0 Q8 6 3 13" stroke="#d9f7ff" stroke-width="2" fill="none" opacity=".7"/><circle cx="2" cy="15" r="3" fill="#a5e9fb" opacity=".7"/></g>
      <path d="M82 68 Q94 62 96 53" stroke="#b7e4ec" stroke-width="2" opacity=".5"/>
      <path d="M12 79 H27" stroke="#e9ffff" stroke-width="2" opacity=".35"/>
      <g fill="#d9f7ff" opacity=".45"><circle cx="15" cy="50" r="3"/><circle cx="90" cy="45" r="2"/></g>
    `,
  );
}

function zombossArt() {
  const g1 = nextId('zb');
  const g2 = nextId('zb');
  return wrap(
    `<linearGradient id="${g1}" x1="0" x2="1"><stop offset="0" stop-color="#8d86ac"/><stop offset="1" stop-color="#4e4a66"/></linearGradient>
     <radialGradient id="${g2}" cx="35%" cy="25%" r="70%"><stop offset="0" stop-color="#dff7e9"/><stop offset="1" stop-color="#81c7ca"/></radialGradient>`,
    `
      ${shadow(50, 95, 37, 5.5)}
      <path d="M25 93 Q18 70 31 58 L70 58 Q84 71 78 93Z" fill="url(#${g1})" stroke="#2f2c42" stroke-width="2.4"/>
      <path d="M32 61 L25 38 L17 33 L28 25 L42 41Z" fill="#5b5873" stroke="#343149" stroke-width="2"/>
      <path d="M70 61 L81 39 L89 33 L78 24 L63 42Z" fill="#5b5873" stroke="#343149" stroke-width="2"/>
      <path d="M35 58 Q38 33 51 25 Q66 31 68 57Z" fill="#6f6a8c" stroke="#343149" stroke-width="2.2"/>
      <path d="M41 52 Q38 31 51 21 Q66 26 64 51 Q58 57 51 53 Q46 58 41 52Z" fill="url(#${g2})" stroke="#3b5d61" stroke-width="2"/>
      <g transform="translate(53 38)">
        <ellipse cx="0" cy="0" rx="14" ry="16" fill="#b6d0a5" stroke="#6e8c68" stroke-width="1.4"/>
        ${face(`<path d="M-5 8 Q1 13 8 6" stroke="#5f5144" stroke-width="2" fill="none"/>`)}
        ${eyes(-6.5, -2, 11.5, { look: 0.5, rx: 4.2, ry: 5.4, pupil: 2 })}
        <path d="M-13 -14 Q0 -21 13 -14" stroke="#3c3a43" stroke-width="4" fill="none"/>
        <path d="M-5 1 L-1 5 L-5 9 M4 0 L7 4 L4 8" stroke="#8b9b7f" stroke-width="1.2"/>
      </g>
      <path d="M36 60 Q50 54 63 60" stroke="#c8a64b" stroke-width="3" fill="none"/>
      <circle cx="33" cy="75" r="8" fill="#36324a" stroke="#1e1b2a" stroke-width="2"/>
      <circle cx="33" cy="75" r="3" fill="#ffd85e"/>
      <circle cx="67" cy="75" r="8" fill="#36324a" stroke="#1e1b2a" stroke-width="2"/>
      <circle cx="67" cy="75" r="3" fill="#ffd85e"/>
      <path d="M27 84 H36 M64 84 H73" stroke="#ffce55" stroke-width="2.2"/>
      <g fill="#ffcf5d"><path d="M80 50 l3 3 -3 3 -3 -3Z"/><path d="M26 22 l2 2 -2 2 -2 -2Z"/></g>
      <path d="M44 18 Q52 8 60 18" stroke="#4c465f" stroke-width="3" fill="none"/>
    `,
  );
}

const COLLAB_LOOKS = {
  yao: { hair: '#5a3a2b', hairStyle: 'long', skin: '#f5c8aa', outfit: '#e88fb7', outfit2: '#fff0f6', trim: '#ffd36e', eye: '#8a5062', accessory: 'antlers', weapon: 'staff', outfitStyle: 'robe' },
  lan: { hair: '#25334a', hairStyle: 'spiky', skin: '#e9bd9e', outfit: '#1c4f74', outfit2: '#0b1d2e', trim: '#4db7e9', eye: '#4db7e9', accessory: 'none', weapon: 'sword', outfitStyle: 'ninja' },
  baron: { hair: '#56308b', hairStyle: 'none', skin: '#7a4aa8', outfit: '#3a1f5e', outfit2: '#a56ce0', trim: '#d7b6ff', eye: '#ffce6e', accessory: 'horns', weapon: 'none', outfitStyle: 'monster', special: 'baron' },
  jayce: { hair: '#4a2e1e', hairStyle: 'short', skin: '#e8b994', outfit: '#1d4368', outfit2: '#d7b65c', trim: '#7cc8ff', eye: '#4c94cf', accessory: 'goggles', weapon: 'hammer', outfitStyle: 'coat' },
  vi: { hair: '#d94f7c', hairStyle: 'spiky', skin: '#e7b492', outfit: '#2c3048', outfit2: '#b83d5c', trim: '#ffd46e', eye: '#5ba8d8', accessory: 'none', weapon: 'gloves', outfitStyle: 'tactical' },
  jinx: { hair: '#69b8e8', hairStyle: 'twin', skin: '#f2c8ae', outfit: '#283548', outfit2: '#d24f86', trim: '#ffd36e', eye: '#ff7ab8', accessory: 'goggles', weapon: 'rocket', outfitStyle: 'tactical' },
  hexbaron: { hair: '#24607a', hairStyle: 'none', skin: '#5e9bb2', outfit: '#173b50', outfit2: '#9fe6ff', trim: '#ffd36e', eye: '#7ce7ff', accessory: 'none', weapon: 'none', outfitStyle: 'monster', special: 'hexbaron' },
  redwolf: { hair: '#3d2b25', hairStyle: 'short', skin: '#d9a787', outfit: '#5d2622', outfit2: '#1b1b1b', trim: '#d6a45c', eye: '#e0a04e', accessory: 'goggles', weapon: 'rifle', outfitStyle: 'tactical' },
  naruto: { hair: '#f5c842', hairStyle: 'spiky', skin: '#f2c49d', outfit: '#f07a24', outfit2: '#1c2330', trim: '#ffd66e', eye: '#4f9de0', accessory: 'headband', weapon: 'kunai', mark: 'whiskers', outfitStyle: 'ninja' },
  miku: { hair: '#3ed6c9', hairStyle: 'twin', skin: '#f6d1bd', outfit: '#d8e3e8', outfit2: '#2a9f9a', trim: '#ff7ab8', eye: '#38b8b0', accessory: 'headphones', weapon: 'mic', outfitStyle: 'idol' },
  shoko: { hair: '#d8d9e8', hairStyle: 'long', skin: '#f1cbb8', outfit: '#2b2f4a', outfit2: '#7c5ba6', trim: '#c9b8e8', eye: '#c28b55', accessory: 'ribbon', weapon: 'keyboard', outfitStyle: 'suit' },
  angela: { hair: '#e58ac4', hairStyle: 'twin', skin: '#f7c8b2', outfit: '#8c3f8a', outfit2: '#f4c1dd', trim: '#ffd36e', eye: '#d7669e', accessory: 'tiara', weapon: 'orb', outfitStyle: 'robe' },
  marco: { hair: '#c58a4a', hairStyle: 'short', skin: '#e6b894', outfit: '#4a6c8f', outfit2: '#e3c07a', trim: '#f0d28a', eye: '#5f9d68', accessory: 'hat', weapon: 'pistol', outfitStyle: 'coat' },
  taiyi: { hair: '#6c7b57', hairStyle: 'bun', skin: '#d9b58e', outfit: '#7aa36b', outfit2: '#d9c07a', trim: '#f0d89a', eye: '#58845f', accessory: 'hat', weapon: 'gourd', outfitStyle: 'robe' },
  lux: { hair: '#f0d27a', hairStyle: 'long', skin: '#f5cfb8', outfit: '#d9ecff', outfit2: '#5b8fd6', trim: '#ffe08a', eye: '#4b8ed8', accessory: 'tiara', weapon: 'staff', outfitStyle: 'robe' },
  jarvan: { hair: '#c99b55', hairStyle: 'short', skin: '#e9c0a2', outfit: '#c8a34a', outfit2: '#37425c', trim: '#f3d785', eye: '#4b78b8', accessory: 'crown', weapon: 'spear', outfitStyle: 'armor' },
  diana: { hair: '#d7d8e8', hairStyle: 'long', skin: '#e8c2ad', outfit: '#4b5e9e', outfit2: '#c9d7ff', trim: '#a9c7ff', eye: '#b9d4ff', accessory: 'tiara', weapon: 'sword', mark: 'moon', outfitStyle: 'armor' },
  kakashi: { hair: '#cfd4dc', hairStyle: 'spiky', skin: '#e6c0a2', outfit: '#3b465c', outfit2: '#8a9aad', trim: '#c7d3df', eye: '#3c4656', accessory: 'headband', weapon: 'kunai', mask: true, outfitStyle: 'ninja' },
  bee: { hair: '#d8b15a', hairStyle: 'short', skin: '#eac0a2', outfit: '#c7b24a', outfit2: '#343a2f', trim: '#f0dc8a', eye: '#b8863a', accessory: 'goggles', weapon: 'medkit', outfitStyle: 'tactical' },
  zhangliang: { hair: '#d7d9f2', hairStyle: 'long', skin: '#e9c7b2', outfit: '#3f4c83', outfit2: '#e0d3a8', trim: '#aab8ee', eye: '#8f86d6', accessory: 'hat', weapon: 'orb', outfitStyle: 'robe' },
  nezha: { hair: '#d95b3f', hairStyle: 'spiky', skin: '#eec0a0', outfit: '#c93c32', outfit2: '#f0b24a', trim: '#ffd36e', eye: '#f0b24a', accessory: 'horns', weapon: 'spear', outfitStyle: 'armor' },
  chengyaojin: { hair: '#3c2d24', hairStyle: 'short', skin: '#d9a982', outfit: '#6f5a37', outfit2: '#3c4f2f', trim: '#c7a66a', eye: '#7a4e2e', accessory: 'none', weapon: 'axe', outfitStyle: 'armor' },
  lanling: { hair: '#2a2a3a', hairStyle: 'long', skin: '#e2b79d', outfit: '#3b2a52', outfit2: '#1b1a24', trim: '#b28aff', eye: '#d26767', accessory: 'mask', weapon: 'sword', mask: true, outfitStyle: 'ninja' },
  bard: { hair: '#6a8fc9', hairStyle: 'wavy', skin: '#d8b48e', outfit: '#3f6c9e', outfit2: '#e0c56a', trim: '#ffe08a', eye: '#ffe08a', accessory: 'hat', weapon: 'orb', outfitStyle: 'robe' },
  xinzhao: { hair: '#7a4b2d', hairStyle: 'pony', skin: '#e4b995', outfit: '#5b7a9e', outfit2: '#c7d3db', trim: '#d7c16a', eye: '#6b4b32', accessory: 'headband', weapon: 'spear', outfitStyle: 'armor' },
  ziggs: { hair: '#d97a3c', hairStyle: 'spiky', skin: '#e8b992', outfit: '#7a4b32', outfit2: '#d9b34a', trim: '#ffd36e', eye: '#e0a04e', accessory: 'goggles', weapon: 'bomb', outfitStyle: 'coat' },
  weilong: { hair: '#2b2f35', hairStyle: 'short', skin: '#d8aa88', outfit: '#6c2b2b', outfit2: '#23282b', trim: '#d6a45c', eye: '#d26767', accessory: 'goggles', weapon: 'rifle', outfitStyle: 'tactical' },
  mundo: { hair: '#8a6fba', hairStyle: 'bald', skin: '#a88cc4', outfit: '#6d4d8c', outfit2: '#c7b27a', trim: '#e0d08a', eye: '#e0d04e', accessory: 'none', weapon: 'axe', outfitStyle: 'coat' },
  lucian: { hair: '#e8e2d8', hairStyle: 'short', skin: '#9b6a4a', outfit: '#2b2f3a', outfit2: '#d7c16a', trim: '#a8d8ff', eye: '#e0b04e', accessory: 'none', weapon: 'pistol', outfitStyle: 'coat', special: 'duo' },
  garen: { hair: '#6b4a2d', hairStyle: 'short', skin: '#e6bd9b', outfit: '#4b6f9e', outfit2: '#d7c16a', trim: '#f0d88a', eye: '#4f8ed8', accessory: 'none', weapon: 'sword', outfitStyle: 'armor' },
  ryze: { hair: '#4b6da8', hairStyle: 'bald', skin: '#d8b18c', outfit: '#3b4f8c', outfit2: '#8fc1ff', trim: '#a8d0ff', eye: '#5b8ed8', accessory: 'none', weapon: 'orb', outfitStyle: 'robe' },
  hackclaw: { hair: '#2b2b3a', hairStyle: 'short', skin: '#d8b09a', outfit: '#2d6f6a', outfit2: '#1f2430', trim: '#57e0d0', eye: '#6ef0e2', accessory: 'goggles', weapon: 'claw', outfitStyle: 'tactical' },
  sasuke: { hair: '#252433', hairStyle: 'spiky', skin: '#e9c1a6', outfit: '#2b3a5c', outfit2: '#d7d9e8', trim: '#a8b8e8', eye: '#d84b4b', accessory: 'headband', weapon: 'sword', mark: 'sharingan', outfitStyle: 'ninja' },
  sakura: { hair: '#f0a8c8', hairStyle: 'bob', skin: '#f4c9b2', outfit: '#c84f6a', outfit2: '#f3d7e0', trim: '#ffd6e4', eye: '#5fa86a', accessory: 'headband', weapon: 'gloves', outfitStyle: 'ninja' },
  anon: { hair: '#f0a7c8', hairStyle: 'long', skin: '#f4cbb6', outfit: '#e6d8ee', outfit2: '#8b5fa8', trim: '#ffd6e4', eye: '#d77aa8', accessory: 'ribbon', weapon: 'guitar', outfitStyle: 'idol' },
  uluru: { hair: '#3a3a33', hairStyle: 'short', skin: '#c99b7c', outfit: '#5c6a48', outfit2: '#2d3328', trim: '#c7b27a', eye: '#8a6f4a', accessory: 'helmet', weapon: 'shield', outfitStyle: 'armor' },
  itachi: { hair: '#25232d', hairStyle: 'pony', skin: '#e3bca0', outfit: '#2a2230', outfit2: '#a33a3a', trim: '#c7a86a', eye: '#d84b4b', accessory: 'headband', weapon: 'kunai', mark: 'sharingan', outfitStyle: 'cloak' },
  hinata: { hair: '#3d3a5c', hairStyle: 'long', skin: '#f0c6b0', outfit: '#e4e1ef', outfit2: '#8c8cb0', trim: '#b8b8d8', eye: '#d8e8f0', accessory: 'headband', weapon: 'gloves', mark: 'byakugan', outfitStyle: 'ninja' },
  kasumi: { hair: '#8a5a3a', hairStyle: 'long', skin: '#f2c8b2', outfit: '#6b4a8c', outfit2: '#f0c75e', trim: '#ffe08a', eye: '#c78a55', accessory: 'star', weapon: 'guitar', outfitStyle: 'idol' },
  arisu: { hair: '#3a2f35', hairStyle: 'twin', skin: '#f2cbb6', outfit: '#4f3b5e', outfit2: '#d7c16a', trim: '#ffd36e', eye: '#c78a55', accessory: 'ribbon', weapon: 'bass', outfitStyle: 'idol' },
  yukina: { hair: '#d7d9e8', hairStyle: 'long', skin: '#f0cbb8', outfit: '#2d2f4a', outfit2: '#8c6fb0', trim: '#c9b8e8', eye: '#cbb85a', accessory: 'ribbon', weapon: 'mic', outfitStyle: 'idol' },
  uika: { hair: '#d9c08a', hairStyle: 'short', skin: '#f4cbb2', outfit: '#e6e0f0', outfit2: '#d77aa8', trim: '#ffd6e4', eye: '#6fa8d8', accessory: 'ribbon', weapon: 'guitar', outfitStyle: 'idol' },
  phoenix: { hair: '#ff6a2c', hairStyle: 'spiky', skin: '#9b5f3f', outfit: '#26282e', outfit2: '#ff7a3c', trim: '#ffce55', eye: '#ffb066', accessory: 'none', weapon: 'bomb', outfitStyle: 'coat' },
  jett: { hair: '#dde3ea', hairStyle: 'bob', skin: '#f2d6c2', outfit: '#3ec6d8', outfit2: '#12303c', trim: '#b8f2ff', eye: '#57c8e8', accessory: 'none', weapon: 'kunai', outfitStyle: 'ninja' },
  sage: { hair: '#2e4a3a', hairStyle: 'bun', skin: '#f0cdb2', outfit: '#eef6ea', outfit2: '#3f8f6f', trim: '#8fe0b0', eye: '#57b06a', accessory: 'none', weapon: 'orb', outfitStyle: 'robe' },
  iso: { hair: '#211a30', hairStyle: 'short', skin: '#e8c09c', outfit: '#241f36', outfit2: '#8f7ae8', trim: '#c9b8ff', eye: '#b48aff', accessory: 'none', weapon: 'pistol', outfitStyle: 'suit' },
};
const COLLAB_SOURCE_COLORS = {
  hok: '#ffd45c', lol: '#7db8ff', delta: '#9bdc5f', ninja: '#ff9d5c', band: '#ff9bd2', valorant: '#ff6464',
};

function collabHair(style, color, color2, front = false) {
  if (style === 'none' || style === 'bald') return '';
  if (style === 'spiky') {
    return front
      ? `<path d="M29 39 26 28 36 32 38 20 47 30 54 18 58 30 70 24 68 38Z" fill="${color}" stroke="#1d2320" stroke-width="1.5"/>`
      : `<path d="M29 41 Q25 19 50 16 Q75 19 71 41 L65 34 58 26 49 33 40 25 33 34Z" fill="${color}" stroke="#1d2320" stroke-width="1.5"/>`;
  }
  if (style === 'twin') {
    return front
      ? `<path d="M30 37 Q34 22 50 21 Q66 22 70 37 Q60 29 50 31 Q40 29 30 42Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`
      : `<path d="M30 38 Q26 22 50 18 Q74 22 70 38 L64 30 50 27 36 30Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/><path d="M28 34 Q15 47 18 66 Q20 74 27 70 Q31 55 34 44Z" fill="${color2 || color}" stroke="#1d2320" stroke-width="1.5"/><path d="M72 34 Q85 46 82 66 Q80 74 73 70 Q69 55 66 44Z" fill="${color2 || color}" stroke="#1d2320" stroke-width="1.5"/>`;
  }
  if (style === 'long' || style === 'wavy') {
    return front
      ? `<path d="M29 37 Q34 21 50 20 Q66 21 71 37 Q60 29 50 31 Q40 29 29 39Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`
      : `<path d="M29 38 Q26 21 50 18 Q74 21 71 38 L67 32 50 28 33 32Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/><path d="M29 36 Q20 54 24 82 Q32 89 38 80 L37 48Z" fill="${color}" stroke="#1d2320" stroke-width="1.5"/><path d="M71 36 Q80 54 76 82 Q68 89 62 80 L63 48Z" fill="${color}" stroke="#1d2320" stroke-width="1.5"/>`;
  }
  if (style === 'pony') {
    return front
      ? `<path d="M30 38 Q34 22 50 21 Q66 22 70 38 Q60 29 50 31 Q40 29 30 42Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`
      : `<path d="M30 38 Q27 22 50 19 Q73 22 70 38 L64 31 50 28 36 31Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/><path d="M69 30 Q84 38 82 67 Q80 79 72 78 Q77 57 63 42Z" fill="${color}" stroke="#1d2320" stroke-width="1.5"/>`;
  }
  if (style === 'bob') {
    return front
      ? `<path d="M29 39 Q32 22 50 21 Q68 22 71 39 Q59 30 50 32 Q41 30 29 42Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`
      : `<path d="M29 39 Q27 21 50 19 Q73 21 71 39 L68 50 63 45 60 34 40 34 37 45 32 50Z" fill="${color}" stroke="#1d2320" stroke-width="1.5"/>`;
  }
  if (style === 'bun') {
    return front
      ? `<path d="M30 39 Q34 23 50 22 Q66 23 70 39 Q60 31 50 33 Q40 31 30 43Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`
      : `<circle cx="50" cy="16" r="10" fill="${color}" stroke="#1d2320" stroke-width="1.5"/><path d="M30 39 Q27 22 50 20 Q73 22 70 39 L64 32 50 29 36 32Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`;
  }
  return front
    ? `<path d="M29 38 Q35 23 50 22 Q65 23 71 38 Q60 30 50 32 Q40 30 29 41Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`
    : `<path d="M29 39 Q27 22 50 20 Q73 22 71 39 L65 32 50 29 35 32Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`;
}

// 背面后脑勺：头发整片包住头部（而不是只画头顶刘海、露出没有五官的下半张脸），
// 再按发型补上头顶轮廓（刺猬尖刺 / 丸子 / 长发高光等）。BACK_VIEW 下在头部椭圆之后绘制。
function collabHairBackCover(style, color, color2) {
  if (style === 'none' || style === 'bald') return '';
  const base = `<ellipse data-part="backhair" cx="50" cy="41" rx="19.2" ry="21.4" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`;
  if (style === 'spiky') {
    return `${base}<path data-part="backhair" d="M31 30 29 19 38 25 42 14 47 22 52 13 58 22 63 15 66 26 69 22 69 30Z" fill="${color}" stroke="#1d2320" stroke-width="1.4"/>`;
  }
  if (style === 'bun') {
    return `${base}<circle data-part="backhair" cx="50" cy="17" r="9.5" fill="${color}" stroke="#1d2320" stroke-width="1.5"/>`;
  }
  if (style === 'long' || style === 'wavy') {
    return `${base}<path data-part="backhair" d="M35 28 Q50 20 65 28" fill="none" stroke="rgba(255,255,255,.24)" stroke-width="1.6" stroke-linecap="round"/>`;
  }
  return base;
}

function collabOutfit(style, look) {
  const { outfit, outfit2, trim, skin } = look;
  if (style === 'armor') {
    return `<path d="M27 94 Q23 68 37 57 L50 65 63 57 Q77 68 73 94Z" fill="${outfit}" stroke="#16201a" stroke-width="2"/><path d="M37 58 Q50 72 63 58 L60 78 50 84 40 78Z" fill="${outfit2}" opacity=".8"/><path d="M29 63 Q20 68 18 78 L28 82 35 69Z" fill="${trim}" stroke="#16201a" stroke-width="1.4"/><path d="M71 63 Q80 68 82 78 L72 82 65 69Z" fill="${trim}" stroke="#16201a" stroke-width="1.4"/><path d="M39 88 H61" stroke="${trim}" stroke-width="2" opacity=".7"/>`;
  }
  if (style === 'tactical') {
    return `<path d="M27 94 Q25 68 39 58 Q50 66 61 58 Q75 68 73 94Z" fill="${outfit}" stroke="#16201a" stroke-width="2"/><path d="M38 62 H62 L59 87 H41Z" fill="${outfit2}" opacity=".8"/><path d="M34 72 H66 M35 78 H65" stroke="${trim}" stroke-width="2" opacity=".55"/><rect x="42" y="64" width="7" height="5" rx="1" fill="${trim}" opacity=".8"/><rect x="53" y="64" width="7" height="5" rx="1" fill="${trim}" opacity=".8"/>`;
  }
  if (style === 'idol') {
    return `<path d="M31 92 Q27 67 40 58 Q50 64 60 58 Q73 67 69 92Z" fill="${outfit}" stroke="#16201a" stroke-width="2"/><path d="M33 82 Q50 94 67 82 L71 94 Q50 99 29 94Z" fill="${outfit2}" stroke="#16201a" stroke-width="1.6"/><path d="M40 59 Q50 68 60 59 L57 80 50 84 43 80Z" fill="${trim}" opacity=".7"/><circle cx="50" cy="73" r="3.5" fill="${outfit2}" stroke="${trim}" stroke-width="1"/>`;
  }
  if (style === 'robe' || style === 'cloak') {
    return `<path d="M29 94 Q23 67 39 57 Q50 64 61 57 Q77 67 71 94Z" fill="${outfit}" stroke="#16201a" stroke-width="2"/><path d="M40 59 Q50 70 60 59 L64 94 H36Z" fill="${outfit2}" opacity=".55"/><path d="M38 62 Q50 75 62 62" fill="none" stroke="${trim}" stroke-width="1.4" opacity=".8"/>`;
  }
  if (style === 'suit') {
    return `<path d="M29 94 Q26 67 39 57 Q50 64 61 57 Q74 67 71 94Z" fill="${outfit}" stroke="#16201a" stroke-width="2"/><path d="M40 58 Q50 72 60 58 L56 92 H44Z" fill="${outfit2}" opacity=".7"/><path d="M40 58 50 68 44 76 39 63Z" fill="#f3efe7" opacity=".9"/>`;
  }
  if (style === 'coat') {
    return `<path d="M27 94 Q23 67 38 57 Q50 65 62 57 Q77 67 73 94Z" fill="${outfit}" stroke="#16201a" stroke-width="2"/><path d="M37 59 50 72 63 59 59 94 H41Z" fill="${outfit2}" opacity=".7"/><path d="M41 64 50 72 59 64" fill="none" stroke="${trim}" stroke-width="1.2"/><circle cx="50" cy="79" r="2" fill="${trim}"/>`;
  }
  return `<path d="M28 94 Q24 68 39 58 Q50 65 61 58 Q76 68 72 94Z" fill="${outfit}" stroke="#16201a" stroke-width="2"/><path d="M35 66 Q50 78 65 66 L62 94 H38Z" fill="${outfit2}" opacity=".7"/><path d="M40 64 50 72 60 64" fill="none" stroke="${trim}" stroke-width="1.4"/>`;
}

function collabAccessory(accessory, look, back = false) {
  const { hair, trim } = look;
  if (accessory === 'antlers') return `<path d="M34 30 Q20 22 16 10 M20 18 12 18 M66 30 Q80 22 84 10 M80 18 88 18" fill="none" stroke="#e8c88a" stroke-width="2.5" stroke-linecap="round"/><circle cx="34" cy="29" r="2" fill="#ffd36e"/><circle cx="66" cy="29" r="2" fill="#ffd36e"/>`;
  if (accessory === 'headband') {
    if (back) return `<path data-part="headband-back" d="M28 31 Q50 25 72 31 L70 37 Q50 32 30 37Z" fill="${trim}" stroke="#1d2320" stroke-width="1.2"/><path d="M66 35 L76 46 M64 37 L72 50" stroke="${trim}" stroke-width="2" stroke-linecap="round"/>`;
    return `<path d="M28 31 Q50 25 72 31 L70 37 Q50 32 30 37Z" fill="${trim}" stroke="#1d2320" stroke-width="1.2"/><path d="M39 31 H61 L60 36 H40Z" fill="#d8d8d0" opacity=".8"/>`;
  }
  if (accessory === 'goggles') {
    if (back) return `<path data-part="goggle-strap" d="M31 32 Q50 26 69 32" fill="none" stroke="#2a2d2c" stroke-width="3.4"/>`;
    return `<path d="M31 30 Q50 24 69 30" fill="none" stroke="#2a2d2c" stroke-width="3"/><circle cx="41" cy="33" r="5.5" fill="#9fdfe8" stroke="#2a2d2c" stroke-width="1.7"/><circle cx="59" cy="33" r="5.5" fill="#9fdfe8" stroke="#2a2d2c" stroke-width="1.7"/><path d="M46 33 H54" stroke="#2a2d2c" stroke-width="1.5"/>`;
  }
  if (accessory === 'tiara' || accessory === 'crown') {
    if (back) return `<path data-part="crown-band" d="M30 36 Q50 29 70 36" fill="none" stroke="${trim}" stroke-width="2.6"/>`;
    return `<path d="M36 26 42 17 50 24 58 17 64 26Z" fill="${trim}" stroke="#1d2320" stroke-width="1.2"/><circle cx="50" cy="23" r="2" fill="#fff3ba"/>`;
  }
  if (accessory === 'headphones') return `<path d="M28 36 Q28 18 50 18 Q72 18 72 36" fill="none" stroke="#2b2f3a" stroke-width="4"/><rect x="23" y="32" width="8" height="16" rx="4" fill="#3ed6c9" stroke="#1d2320" stroke-width="1.2"/><rect x="69" y="32" width="8" height="16" rx="4" fill="#3ed6c9" stroke="#1d2320" stroke-width="1.2"/>`;
  if (accessory === 'mask') return back ? '' : `<path d="M35 48 Q50 44 65 48 L62 61 Q50 66 38 61Z" fill="#1f2934" stroke="#11161a" stroke-width="1.2"/>`;
  if (accessory === 'hat') return `<path d="M28 30 Q32 15 50 13 Q68 15 72 30Z" fill="${look.outfit2}" stroke="#1d2320" stroke-width="1.4"/><path d="M24 30 H76" stroke="${trim}" stroke-width="3"/>`;
  if (accessory === 'horns') return `<path d="M32 30 Q25 20 21 8 Q34 13 39 27Z" fill="${trim}" stroke="#1d2320" stroke-width="1.3"/><path d="M68 30 Q75 20 79 8 Q66 13 61 27Z" fill="${trim}" stroke="#1d2320" stroke-width="1.3"/>`;
  if (accessory === 'ribbon') return `<path d="M30 26 Q20 17 24 12 Q33 13 36 23Z" fill="${trim}" stroke="#1d2320" stroke-width="1.2"/><path d="M70 26 Q80 17 76 12 Q67 13 64 23Z" fill="${trim}" stroke="#1d2320" stroke-width="1.2"/><circle cx="50" cy="23" r="2.5" fill="${trim}"/>`;
  if (accessory === 'helmet') {
    if (back) return `<path data-part="helmet-back" d="M28 40 Q25 15 50 14 Q75 15 72 40Z" fill="${look.outfit2}" stroke="#1d2320" stroke-width="1.6"/>`;
    return `<path d="M28 38 Q25 15 50 14 Q75 15 72 38 L65 36 63 24 37 24 35 36Z" fill="${look.outfit2}" stroke="#1d2320" stroke-width="1.6"/><path d="M34 32 H66" stroke="${trim}" stroke-width="2"/>`;
  }
  if (accessory === 'star') return `<path d="M64 22 67 27 72 28 68 32 69 37 64 34 59 37 60 32 56 28 61 27Z" fill="${trim}" stroke="#1d2320" stroke-width="1"/>`;
  return '';
}

function collabWeapon(weapon, look) {
  const { trim, outfit2 } = look;
  if (!weapon || weapon === 'none') return '';
  if (weapon === 'staff') return `<path d="M77 36 L70 91" stroke="#6b4a2d" stroke-width="3.5" stroke-linecap="round"/><circle cx="78" cy="31" r="8" fill="${trim}" stroke="#f5e4b0" stroke-width="1.5" opacity=".95"/><circle cx="78" cy="31" r="3" fill="#fff8d2"/>`;
  if (weapon === 'sword') return `<path d="M77 32 L72 78 L67 82 71 73 73 34Z" fill="#d9e2ea" stroke="#35424a" stroke-width="1.5"/><path d="M65 78 H80" stroke="${trim}" stroke-width="3"/><path d="M72 80 L68 92" stroke="#4d3322" stroke-width="3"/>`;
  if (weapon === 'pistol') return `<path d="M70 67 H86 V74 H79 L75 82 H69Z" fill="#38424a" stroke="#171c1e" stroke-width="1.4"/><rect x="83" y="68" width="8" height="3" fill="${trim}"/>`;
  if (weapon === 'rocket') return `<path d="M63 81 L94 54" stroke="#3a4650" stroke-width="7" stroke-linecap="round"/><path d="M66 77 73 86" stroke="#5b3b4a" stroke-width="4" stroke-linecap="round"/><path d="M88 58 Q101 48 104 57 Q98 67 89 66Z" fill="${trim}" stroke="#4d2a37" stroke-width="1.5"/><circle cx="77" cy="68" r="4" fill="${outfit2}" stroke="#ffd7e7" stroke-width="1.1"/><path d="M90 61 97 57" stroke="#fff2c8" stroke-width="2" stroke-linecap="round"/>`;
  if (weapon === 'rifle') return `<path d="M63 77 L94 57" stroke="#333b36" stroke-width="4" stroke-linecap="round"/><path d="M72 72 77 81" stroke="#5c4c38" stroke-width="3"/><circle cx="88" cy="61" r="2" fill="${trim}"/>`;
  if (weapon === 'kunai') return `<path d="M76 42 84 56 78 64 72 56Z" fill="#c7d2d8" stroke="#38434a" stroke-width="1.3"/><path d="M76 57 70 88" stroke="#3b2d26" stroke-width="2.5"/><path d="M76 78 72 84" stroke="${trim}" stroke-width="1.5"/>`;
  if (weapon === 'spear') return `<path d="M82 28 L61 91" stroke="#6b4a2d" stroke-width="3"/><path d="M82 24 88 36 79 39Z" fill="#d9e2ea" stroke="#35424a" stroke-width="1.2"/><path d="M78 42 84 34" stroke="${trim}" stroke-width="2"/>`;
  if (weapon === 'mic') return `<path d="M82 49 V78" stroke="#4b5560" stroke-width="2.5"/><rect x="77" y="37" width="10" height="16" rx="5" fill="${trim}" stroke="#313a42" stroke-width="1.2"/><circle cx="82" cy="79" r="4" fill="${outfit2}"/>`;
  if (weapon === 'guitar' || weapon === 'bass') return `<path d="M72 90 Q61 76 72 66 Q84 55 88 69 Q92 82 78 88Z" fill="${outfit2}" stroke="#2a2320" stroke-width="1.5"/><circle cx="76" cy="76" r="5" fill="#2a2320"/><path d="M79 70 94 45" stroke="#6b4a2d" stroke-width="3"/>`;
  if (weapon === 'keyboard') return `<path d="M68 76 H92 V87 H68Z" fill="#d9dbe8" stroke="#303544" stroke-width="1.3"/><path d="M71 79 H89 M71 82 H89" stroke="#6b6f82" stroke-width="1"/><path d="M66 91 H94" stroke="${trim}" stroke-width="2"/>`;
  if (weapon === 'bomb') return `<circle cx="80" cy="74" r="12" fill="#37424a" stroke="#1b2328" stroke-width="1.5"/><path d="M80 62 Q85 54 90 59" fill="none" stroke="${trim}" stroke-width="2"/><circle cx="90" cy="59" r="3" fill="${trim}"/>`;
  if (weapon === 'orb') return `<circle cx="80" cy="46" r="10" fill="${trim}" stroke="#fff1b8" stroke-width="1.4" opacity=".9"/><circle cx="80" cy="46" r="4" fill="#fff"/>`;
  if (weapon === 'gloves') return `<path d="M70 72 Q82 65 85 73 Q90 83 80 88 Q70 91 67 82Z" fill="${outfit2}" stroke="#2d2320" stroke-width="1.4"/><path d="M73 78 H83" stroke="${trim}" stroke-width="1.5"/>`;
  if (weapon === 'claw') return `<path d="M72 72 Q84 60 90 68 L82 76 88 82 78 84 70 90 68 80Z" fill="#d9e2ea" stroke="#35424a" stroke-width="1.2"/><path d="M78 71 83 78" stroke="${trim}" stroke-width="1.3"/>`;
  if (weapon === 'shield') return `<path d="M70 58 H92 V80 Q81 91 70 80Z" fill="${outfit2}" stroke="#1e2820" stroke-width="2"/><path d="M81 65 V83 M73 72 H89" stroke="${trim}" stroke-width="1.5"/>`;
  if (weapon === 'axe') return `<path d="M74 37 70 90" stroke="#5b4029" stroke-width="3"/><path d="M70 38 Q88 28 89 45 Q78 54 68 52Z" fill="#c7d0d6" stroke="#35424a" stroke-width="1.3"/>`;
  if (weapon === 'hammer') return `<path d="M72 36 70 92" stroke="#6b4a2d" stroke-width="3.4" stroke-linecap="round"/><path d="M61 30 H87 L84 47 H64Z" fill="#7fc8e8" stroke="#244656" stroke-width="1.6"/><path d="M64 34 H84 M64 42 H84" stroke="${trim}" stroke-width="1.5" opacity=".8"/><circle cx="74" cy="39" r="3.4" fill="#d8f6ff" stroke="#2d6278" stroke-width="1"/>`;
  if (weapon === 'gourd') return `<path d="M78 58 Q68 66 72 78 Q77 89 88 82 Q96 72 86 62Z" fill="${trim}" stroke="#5b4029" stroke-width="1.5"/><path d="M80 58 Q78 50 84 47" fill="none" stroke="#5b4029" stroke-width="2"/>`;
  if (weapon === 'medkit') return `<rect x="70" y="64" width="18" height="14" rx="3" fill="#e8e5d7" stroke="#3b4a40" stroke-width="1.4"/><path d="M79 67 V75 M75 71 H83" stroke="#c75b5b" stroke-width="2"/>`;
  if (weapon === 'fan') return `<path d="M72 76 Q78 48 100 43 Q94 66 80 82Z" fill="${outfit2}" stroke="#2d2320" stroke-width="1.3"/><path d="M76 74 91 53 M82 76 95 58" stroke="${trim}" stroke-width="1.2"/>`;
  return '';
}

function collabArt(unit) {
  const look = COLLAB_LOOKS[unit.id] || {
    hair: '#5b4029', hairStyle: 'short', skin: '#e8bd9b', outfit: '#4b6b4c',
    outfit2: '#c7d8a8', trim: '#ffd36e', eye: '#6b8b5a', accessory: 'none',
    weapon: 'staff', outfitStyle: 'coat',
  };
  const sourceColor = COLLAB_SOURCE_COLORS[unit.art?.source] || look.trim;
  const clothId = nextId('collabCloth');
  const skinId = nextId('collabSkin');
  const hairId = nextId('collabHair');
  const glyph = unit.art?.glyph || unit.name?.slice(0, 1) || '★';

  if (look.special === 'hexbaron') {
    return wrap(
      `<radialGradient id="${skinId}" cx="50%" cy="32%" r="72%"><stop offset="0" stop-color="#a9efff"/><stop offset=".55" stop-color="#3d8fae"/><stop offset="1" stop-color="#123447"/></radialGradient>
       <linearGradient id="${clothId}" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#2c6f8c"/><stop offset="1" stop-color="#0f2838"/></linearGradient>`,
      `
        ${shadow(50, 96, 42, 5)}
        <path d="M12 77 Q2 49 24 30 Q13 61 25 70Z" fill="#3b8fae" stroke="#0e2835" stroke-width="1.7"/>
        <path d="M88 77 Q98 49 76 30 Q87 61 75 70Z" fill="#3b8fae" stroke="#0e2835" stroke-width="1.7"/>
        <path d="M24 36 Q12 25 18 10 Q32 18 37 30Z" fill="#75d9f2" stroke="#0e2835" stroke-width="1.5"/>
        <path d="M76 36 Q88 25 82 10 Q68 18 63 30Z" fill="#75d9f2" stroke="#0e2835" stroke-width="1.5"/>
        <path d="M20 89 Q12 57 33 43 Q50 31 67 43 Q88 57 80 89Z" fill="url(#${clothId})" stroke="#0a1e2a" stroke-width="2.2"/>
        <path d="M37 48 Q50 36 63 48 L68 79 Q50 94 32 79Z" fill="url(#${skinId})" stroke="#0a1e2a" stroke-width="1.8"/>
        <path d="M30 42 Q16 35 8 44 Q20 51 30 51Z" fill="#7ce7ff" stroke="#0e2835" stroke-width="1.4"/>
        <path d="M70 42 Q84 35 92 44 Q80 51 70 51Z" fill="#7ce7ff" stroke="#0e2835" stroke-width="1.4"/>
        ${face(`<path d="M39 54 Q50 48 61 54 L58 67 H42Z" fill="#0e2a3a" stroke="#071821" stroke-width="1.3"/>
        <circle cx="44" cy="58" r="3.6" fill="#7cf1ff" stroke="#d8fbff" stroke-width="1"/>
        <circle cx="56" cy="58" r="3.6" fill="#7cf1ff" stroke="#d8fbff" stroke-width="1"/>
        <path d="M40 72 Q50 82 60 72 L55 84 50 88 45 84Z" fill="#071821" stroke="#0a1e2a" stroke-width="1.4"/>
        <path d="M44 74 47 80 50 75 53 80 56 74" fill="none" stroke="#d7f9ff" stroke-width="1.8"/>`)}
        <circle cx="50" cy="67" r="7.5" fill="#ffd36e" stroke="#fff3ba" stroke-width="1.4"/>
        <path d="M50 61 53 67 50 73 47 67Z" fill="#6b4a1f"/>
        <path d="M24 88 Q50 99 76 88" fill="none" stroke="#7ce7ff" stroke-width="1.6" opacity=".55"/>
        <path d="M82 82 Q92 89 98 84" fill="none" stroke="#7ce7ff" stroke-width="3" stroke-linecap="round"/>
        <path d="M13 82 5 88 M87 82 95 88" stroke="#ffd36e" stroke-width="2" stroke-linecap="round"/>
        <text x="50" y="36" text-anchor="middle" font-family="serif" font-size="7" fill="#c8f7ff" opacity=".9">HEX</text>
      `,
    );
  }

  if (look.special === 'baron') {
    return wrap(
      `<radialGradient id="${skinId}" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="#b98bea"/><stop offset="1" stop-color="#3b1d5f"/></radialGradient>`,
      `
        ${shadow(50, 94, 40, 5)}
        <path d="M18 88 Q10 60 30 39 Q50 20 71 39 Q91 60 82 88Z" fill="url(#${skinId})" stroke="#1d1028" stroke-width="2.5"/>
        <path d="M28 39 Q18 23 26 8 Q36 19 39 31Z" fill="#56308b" stroke="#1d1028" stroke-width="1.6"/>
        <path d="M72 39 Q82 23 74 8 Q64 19 61 31Z" fill="#56308b" stroke="#1d1028" stroke-width="1.6"/>
        <ellipse cx="50" cy="52" rx="26" ry="22" fill="#3a1f5e" stroke="#1d1028" stroke-width="2"/>
        ${face(`<circle cx="39" cy="47" r="6" fill="#ffce6e" stroke="#fff3c4" stroke-width="1.4"/>
        <circle cx="61" cy="47" r="6" fill="#ffce6e" stroke="#fff3c4" stroke-width="1.4"/>`)}
        ${face(`<path d="M36 65 Q50 82 64 65 L57 77 50 82 43 77Z" fill="#160c20" stroke="#1d1028" stroke-width="1.5"/>
        <path d="M41 67 45 76 49 68 53 76 57 67" fill="none" stroke="#e8d7ff" stroke-width="2"/>`)}
        <path d="M20 61 Q50 72 80 61" fill="none" stroke="#d7b6ff" stroke-width="1.5" opacity=".5"/>
        <path d="M22 82 Q50 92 78 82" fill="none" stroke="#b98bea" stroke-width="1.2" opacity=".6"/>
        <text x="50" y="70" text-anchor="middle" font-family="serif" font-size="8" fill="${sourceColor}" opacity=".9">虚空</text>
      `,
    );
  }

  if (look.special === 'duo') {
    return wrap(
      `<radialGradient id="${skinId}" cx="38%" cy="28%" r="78%"><stop offset="0" stop-color="#c18a68"/><stop offset="1" stop-color="#754c35"/></radialGradient>
       <linearGradient id="${clothId}" x1="0" x2="1"><stop offset="0" stop-color="#24272e"/><stop offset="1" stop-color="#d7c16a"/></linearGradient>`,
      `
        ${shadow(50, 94, 38, 4.5)}
        <g transform="translate(-13 4) scale(.78) translate(18 8)">
          <path d="M28 92 Q24 67 38 56 Q50 62 62 56 Q76 67 72 92Z" fill="#2a2f38" stroke="#171a1d" stroke-width="1.8"/>
          <ellipse cx="50" cy="40" rx="20" ry="23" fill="#2a2f38" stroke="#171a1d" stroke-width="1.6"/>
          <ellipse cx="50" cy="44" rx="17" ry="19" fill="url(#${skinId})"/>
          ${BACK_VIEW ? '<ellipse cx="50" cy="43" rx="17.6" ry="19.6" fill="#e8e2d8"/>' : ''}
          <path d="M31 36 Q36 20 50 20 Q64 20 69 36 Q59 28 50 30 Q41 28 31 38Z" fill="#e8e2d8" stroke="#171a1d" stroke-width="1.2"/>
          ${face(`<path d="M40 44 H46 M54 44 H60" stroke="#e0b04e" stroke-width="2"/>`)}
          <path d="M70 68 H86 V76 H80 L75 84 H69Z" fill="#38424a" stroke="#171a1d" stroke-width="1.2"/>
          <rect x="83" y="69" width="7" height="3" fill="#a8d8ff"/>
        </g>
        <g transform="translate(18 8) scale(.78) translate(1 9)">
          <path d="M28 92 Q24 67 38 56 Q50 62 62 56 Q76 67 72 92Z" fill="#2f2c3a" stroke="#171a1d" stroke-width="1.8"/>
          <ellipse cx="50" cy="40" rx="20" ry="23" fill="#2f2c3a" stroke="#171a1d" stroke-width="1.6"/>
          <ellipse cx="50" cy="44" rx="17" ry="19" fill="#9b6a4a"/>
          ${BACK_VIEW ? '<ellipse cx="50" cy="43" rx="17.6" ry="19.6" fill="#f0eadf"/>' : ''}
          <path d="M31 36 Q36 20 50 20 Q64 20 69 36 Q59 28 50 30 Q41 28 31 38Z" fill="#f0eadf" stroke="#171a1d" stroke-width="1.2"/>
          ${face(`<path d="M41 44 H46 M54 44 H59" stroke="#4b86b8" stroke-width="2"/>`)}
          <path d="M72 70 H88 V78 H81 L77 86 H70Z" fill="#38424a" stroke="#171a1d" stroke-width="1.2"/>
          <rect x="85" y="71" width="7" height="3" fill="#ffd36e"/>
        </g>
        <circle cx="50" cy="76" r="8" fill="#d7c16a" stroke="#f5e4b0" stroke-width="1.2" opacity=".8"/>
        <text x="50" y="80" text-anchor="middle" font-family="serif" font-size="8" fill="#20252a">双</text>
      `,
    );
  }

  return wrap(
    `<linearGradient id="${clothId}" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="${look.outfit}"/><stop offset="1" stop-color="${look.outfit2}"/></linearGradient>
     <radialGradient id="${skinId}" cx="38%" cy="28%" r="78%"><stop offset="0" stop-color="#fff4e4"/><stop offset=".6" stop-color="${look.skin}"/><stop offset="1" stop-color="${look.skin}"/></radialGradient>
     <linearGradient id="${hairId}" x1="0" x2="1"><stop offset="0" stop-color="${look.hair}"/><stop offset="1" stop-color="${look.hair}"/></linearGradient>`,
    `
      ${shadow(50, 94, 25, 4.5)}
      <circle cx="50" cy="49" r="38" fill="${sourceColor}" opacity=".055"/>
      ${collabHair(look.hairStyle, `url(#${hairId})`, look.hair, false)}
      ${collabWeapon(look.weapon, look)}
      ${collabOutfit(look.outfitStyle, { ...look, outfit: `url(#${clothId})` })}
      <path d="M25 62 Q20 66 18 76 L28 82 36 68Z" fill="${look.outfit}" stroke="#16201a" stroke-width="1.5"/>
      <path d="M75 62 Q80 66 82 76 L72 82 64 68Z" fill="${look.outfit}" stroke="#16201a" stroke-width="1.5"/>
      <ellipse cx="50" cy="42" rx="18" ry="20" fill="url(#${skinId})" stroke="#2a211c" stroke-width="1.7"/>
      ${BACK_VIEW ? collabHairBackCover(look.hairStyle, `url(#${hairId})`, look.hair) : ''}
      ${face(collabHair(look.hairStyle, `url(#${hairId})`, look.hair, true))}
      ${face(look.accessory !== 'mask' ? '<ellipse cx="43" cy="43" rx="2.4" ry="3.1" fill="#263028"/><ellipse cx="57" cy="43" rx="2.4" ry="3.1" fill="#263028"/><circle cx="43.7" cy="42" r=".8" fill="#fff"/><circle cx="57.7" cy="42" r=".8" fill="#fff"/>' : '<ellipse cx="43" cy="42" rx="2.4" ry="3.1" fill="#263028"/><ellipse cx="57" cy="42" rx="2.4" ry="3.1" fill="#263028"/>')}
      ${face(look.mark === 'whiskers' ? '<path d="M31 48 H38 M31 52 H38 M69 48 H62 M69 52 H62" stroke="#9a6a4a" stroke-width="1.2"/>' : '')}
      ${face(look.mark === 'sharingan' ? '<circle cx="43" cy="43" r="3.1" fill="#c93c3c"/><circle cx="57" cy="43" r="3.1" fill="#c93c3c"/><circle cx="43" cy="43" r="1" fill="#161616"/><circle cx="57" cy="43" r="1" fill="#161616"/>' : '')}
      ${face(look.mark === 'byakugan' ? '<circle cx="43" cy="43" r="3.1" fill="#e8eff2"/><circle cx="57" cy="43" r="3.1" fill="#e8eff2"/><circle cx="43" cy="43" r="1" fill="#a8b8c8"/><circle cx="57" cy="43" r="1" fill="#a8b8c8"/>' : '')}
      ${face(look.mark === 'moon' ? '<path d="M58 19 Q68 24 66 34 Q61 28 55 27Z" fill="#c9d7ff" opacity=".85"/>' : '')}
      ${face(`<path d="M44 52 Q50 56 56 52" fill="none" stroke="#6f3d3a" stroke-width="1.5" stroke-linecap="round"/>`)}
      ${collabAccessory(look.accessory, look, BACK_VIEW)}
      ${face(look.mask ? '<path d="M36 48 Q50 45 64 48 L61 60 Q50 65 39 60Z" fill="#242c34" stroke="#11161a" stroke-width="1.1"/>' : '')}
      ${face(`<circle cx="50" cy="76" r="7" fill="${look.trim}" stroke="#fff4ce" stroke-width="1.3" opacity=".9"/>
      <text x="50" y="80" text-anchor="middle" font-family="serif" font-size="8" font-weight="700" fill="#1d2b1b">${glyph}</text>`)}
      <path d="M22 60 Q50 48 78 60" fill="none" stroke="${look.trim}" stroke-width="1.1" opacity=".45"/>
    `,
  );
}


function daveArt() {
  return wrap(
    '',
    `
      ${shadow(50, 94, 24, 4.5)}
      <path d="M26 93 Q25 70 37 60 Q50 54 64 60 Q76 72 74 93Z" fill="#8b5a3b" stroke="#593720" stroke-width="2"/>
      <path d="M44 62 H58 L55 74 H47Z" fill="#d9a45d" opacity=".7"/>
      <g class="chibi-head" transform="translate(51 47) scale(1.15) translate(-51 -47)">
        <ellipse cx="51" cy="47" rx="23" ry="25" fill="#e0b184" stroke="#946543" stroke-width="2"/>
        ${BACK_VIEW ? '<ellipse cx="51" cy="44" rx="23" ry="21" fill="#b36b36"/>' : ''}
        <path d="M27 38 Q24 14 51 10 Q79 15 75 38 Q69 29 57 26 Q43 25 27 38Z" fill="#b36b36"/>
        ${face('<path d="M27 35 Q22 39 23 46 Q31 44 34 37" fill="#8f5527"/>')}
        <path d="M28 31 H76 Q73 20 51 17 Q36 19 28 31Z" fill="#c87a3f" opacity=".55"/>
        ${face(eyes(41, 44, 18, { look: 0.7 }))}
      </g>
      ${face(`<path d="M42 60 Q52 66 63 57 Q58 73 48 72 Q43 69 42 60Z" fill="#5e3d27"/>
      <path d="M39 56 Q50 62 64 54" stroke="#6d4b33" stroke-width="3" fill="none" stroke-linecap="round"/>
      <circle cx="47" cy="65" r="5" fill="#b77a4d" opacity=".5"/>`)}
      <path d="M28 51 Q22 53 18 50" stroke="#d8aa7f" stroke-width="5" fill="none" stroke-linecap="round"/>
      <path d="M22 65 Q10 64 7 55" stroke="#d8aa7f" stroke-width="6" fill="none" stroke-linecap="round"/>
      <path d="M34 74 Q20 76 15 86" stroke="#8b5a3b" stroke-width="5" fill="none" stroke-linecap="round"/>
    `,
  );
}

function pennyArt() {
  return wrap(
    '',
    `
      ${shadow(50, 94, 27, 4.5)}
      <path d="M26 36 H76 L70 80 Q50 92 32 80Z" fill="#d7dce4" stroke="#66707c" stroke-width="2.2"/>
      <rect x="31" y="39" width="40" height="27" rx="7" fill="#26353d"/>
      <rect x="35" y="43" width="32" height="18" rx="4" fill="#65d5cc" opacity=".8"/>
      ${face(`<path d="M40 51 Q45 46 50 51 Q55 56 60 51" stroke="#153b3c" stroke-width="2" fill="none"/>`)}
      <circle cx="50" cy="68" r="6" fill="#8e9aa7" stroke="#5c6873" stroke-width="1.5"/>
      <path d="M50 16 Q64 18 63 30" stroke="#9ca8b2" stroke-width="4" fill="none" stroke-linecap="round"/>
      <circle cx="63" cy="24" r="4" fill="#ffcf57"/>
      <path d="M23 87 Q11 87 8 77 Q18 73 27 79" fill="#9ba7b1" stroke="#5e6974" stroke-width="2"/>
      <path d="M77 87 Q89 87 92 77 Q82 73 73 79" fill="#9ba7b1" stroke="#5e6974" stroke-width="2"/>
      <path d="M26 34 Q30 23 44 21" stroke="#a6b2bd" stroke-width="3" fill="none"/>
      <g fill="#7bd6c9"><circle cx="18" cy="45" r="2"/><circle cx="84" cy="48" r="1.6"/></g>
    `,
  );
}

const RENDERERS = {
  peashooter: () => peaArt('classic'),
  repeater: () => peaArt('repeater'),
  snowpea: () => peaArt('snow'),
  threepeater: () => peaArt('triple'),
  gatlingpea: () => peaArt('gatling'),
  sunflower: sunflowerArt,
  puffshroom: () => mushroomArt('puff'),
  fumeshroom: () => mushroomArt('fume'),
  doomshroom: () => mushroomArt('doom'),
  iceshroom: () => mushroomArt('ice'),
  magnetshroom: () => mushroomArt('magnet'),
  wallnut: () => nutArt('classic'),
  tallnut: () => nutArt('tall'),
  conehead: () => zombieArt('cone'),
  browncoat: () => zombieArt('plain'),
  polevaulter: () => zombieArt('pole'),
  buckethead: () => zombieArt('bucket'),
  footballzombie: () => zombieArt('football'),
  gargantuar: () => zombieArt('gargantuar'),
  potatomine: potatoArt,
  cherrybomb: cherryArt,
  chomper: chomperArt,
  cactus: cactusArt,
  melonpult: melonArt,
  cobcannon: cornArt,
  jalapeno: pepperArt,
  zomboni: zomboniArt,
  zomboss: zombossArt,
  bonkchoy: chomperArt,
  cattail: cactusArt,
  torchwood: pepperArt,
  wintermelon: melonArt,
  dave: daveArt,
  icequeen: () => mushroomArt('ice'),
  sunflowerqueen: sunflowerArt,
  flagzombie: () => zombieArt('flag'),
  newspaperzombie: () => zombieArt('newspaper'),
  screendoorzombie: () => zombieArt('screen'),
  balloonzombie: () => zombieArt('balloon'),
  diggerzombie: () => zombieArt('digger'),
  pogozombie: () => zombieArt('pogo'),
  jackboxzombie: () => zombieArt('jackbox'),
  danceryeti: () => zombieArt('yeti'),
  imp: () => zombieArt('imp'),
};

const UNIT_ART_CACHE = new Map();

export function unitArt(unitOrId, options = {}) {
  const unit = typeof unitOrId === 'string' ? ALL_UNIT_BY_ID[unitOrId] : unitOrId;
  if (!unit) return unitArt('peashooter');
  const cached = UNIT_ART_CACHE.get(unit.id);
  if (cached) return cached;
  const art = unit.collab ? collabArt(unit) : (RENDERERS[unit.id] || unitArtFallback)(options);
  UNIT_ART_CACHE.set(unit.id, art);
  return art;
}

/** 背面立绘：同一套渲染管线 + BACK_VIEW 剔除正面部件（眼/腮红/嘴/正面头发等）。 */
export function unitArtBack(unitOrId, options = {}) {
  const unit = typeof unitOrId === 'string' ? ALL_UNIT_BY_ID[unitOrId] : unitOrId;
  if (!unit) return unitArtBack('peashooter');
  const cacheKey = `${unit.id}:back`;
  const cached = UNIT_ART_CACHE.get(cacheKey);
  if (cached) return cached;
  BACK_VIEW = true;
  let art;
  try {
    art = unit.collab ? collabArt(unit) : (RENDERERS[unit.id] || unitArtFallback)(options);
  } finally {
    BACK_VIEW = false;
  }
  UNIT_ART_CACHE.set(cacheKey, art);
  return art;
}

function unitArtFallback() {
  return sunflowerArt();
}

const AVATAR_FALLBACKS = {
  gardener: 'sunflower',
  cherry: 'cherrybomb',
  snowpea: 'snowpea',
  poc: 'cactus',
  dave: 'dave',
  penny: 'penny',
};

const AVATAR_ART_CACHE = new Map();

export function avatarArt(avatarId) {
  const key = avatarId || 'dave';
  const cached = AVATAR_ART_CACHE.get(key);
  if (cached) return cached;
  let art;
  if (key === 'dave') art = daveArt();
  else if (key === 'penny') art = pennyArt();
  else {
    const mappedUnit =
      AVATAR_BY_ID[key]?.unit || ALL_UNIT_BY_ID[key]?.id || AVATAR_FALLBACKS[key] || 'peashooter';
    art = unitArt(mappedUnit);
  }
  AVATAR_ART_CACHE.set(key, art);
  return art;
}

export function avatarLabel(avatarId) {
  if (avatarId === 'dave') return '疯狂戴夫';
  if (avatarId === 'penny') return '潘妮';
  if (AVATAR_BY_ID[avatarId]) return AVATAR_BY_ID[avatarId].name;
  return '园丁';
}

// ———————————————————————— 装备图标 ————————————————————————
// 每件装备都有独立的庭院小图标，不依赖外部素材。
const ITEM_GLYPHS = {
  infinity: `
    <path d="M13 30c-5 0-7-4-5-8 2-3 7-3 10 1 3 4 8 5 11 1 3-4 7-5 10-2 3 3 1 8-3 9" fill="none" stroke="#fff1ad" stroke-width="3" stroke-linecap="round"/>
    <circle cx="18" cy="19" r="7" fill="#8ee05f" stroke="#3f7d2a" stroke-width="2"/>
    <circle cx="30" cy="19" r="7" fill="#b6f47b" stroke="#3f7d2a" stroke-width="2"/>
    <path d="M18 28c0 5 4 9 9 9" stroke="#4f8f35" stroke-width="4" fill="none" stroke-linecap="round"/>
  `,
  rage: `
    <g stroke="#d8ff9c" stroke-width="2" stroke-linecap="round">
      <path d="M24 24 L24 9"/><path d="M24 24 L35 12"/><path d="M24 24 L39 22"/><path d="M24 24 L36 34"/>
      <path d="M24 24 L24 39"/><path d="M24 24 L13 35"/><path d="M24 24 L9 23"/><path d="M24 24 L12 13"/>
    </g>
    <circle cx="24" cy="24" r="6" fill="#f5ffb8" stroke="#7fb64c" stroke-width="2"/>
    <path d="M24 31 Q25 38 20 41" stroke="#77a24b" stroke-width="2" fill="none"/>
    <g fill="#e9ff9d" opacity=".8"><circle cx="12" cy="16" r="2"/><circle cx="36" cy="10" r="1.5"/><circle cx="39" cy="31" r="1.8"/></g>
  `,
  doomcap: `
    <path d="M9 25c0-10 7-17 15-17s15 7 15 17c0 5-4 7-15 7S9 30 9 25Z" fill="#9b6bd6" stroke="#5b3a86" stroke-width="2"/>
    <path d="M13 24c0-7 5-12 11-12s11 5 11 12" fill="none" stroke="#d7b7ff" stroke-width="2" opacity=".7"/>
    <path d="M20 31v7c0 2 2 3 4 3s4-1 4-3v-7" fill="#f0e4cf" stroke="#8f7b5d" stroke-width="2"/>
    <circle cx="18" cy="21" r="2" fill="#f7ecff"/><circle cx="29" cy="16" r="1.6" fill="#f7ecff"/><circle cx="33" cy="25" r="2" fill="#f7ecff"/>
  `,
  blueberry: `
    <circle cx="19" cy="28" r="10" fill="#5b9fef" stroke="#2c4f8e" stroke-width="2"/>
    <circle cx="31" cy="31" r="8" fill="#8ed9ff" stroke="#2c4f8e" stroke-width="2"/>
    <path d="M15 25 Q19 21 23 25" stroke="#d9f4ff" stroke-width="2" fill="none"/>
    <path d="M33 11v14M27 18h12M28 13l10 10M38 13 28 23" stroke="#d9fbff" stroke-width="1.8" stroke-linecap="round"/>
  `,
  nutplate: `
    <path d="M24 8c9 0 14 6 14 14 0 8-6 16-14 18-8-2-14-10-14-18 0-8 5-14 14-14Z" fill="#c89758" stroke="#7a4e29" stroke-width="2"/>
    <path d="M15 20 Q24 13 33 20" stroke="#f0c989" stroke-width="2" fill="none"/>
    <path d="M12 22 24 14 36 22v8L24 38 12 30Z" fill="none" stroke="#e4edf0" stroke-width="2" opacity=".9"/>
    <path d="M18 29 Q24 33 30 29" stroke="#6c4524" stroke-width="2" fill="none"/>
  `,
  fertilizer: `
    <path d="M14 14h20l3 23c0 3-4 5-13 5s-13-2-13-5Z" fill="#7bb84f" stroke="#426d2b" stroke-width="2"/>
    <path d="M14 14 18 8h12l4 6" fill="#a9df79" stroke="#426d2b" stroke-width="2"/>
    <circle cx="24" cy="28" r="6" fill="#ffd45c" stroke="#b07b1e" stroke-width="1.8"/>
    <path d="M24 19v18M18 28h12M20 22l8 12M28 22l-8 12" stroke="#ffec9f" stroke-width="1.3" opacity=".8"/>
  `,
  glove: `
    <path d="M14 28V17c0-3 4-3 4 0v8h1V13c0-3 4-3 4 0v12h1V12c0-3 4-3 4 0v13h1V16c0-3 4-3 4 0v15c0 7-5 12-11 12-4 0-7-2-9-6l-3-6c-1-3 3-5 4-3l2 3Z" fill="#e6b34d" stroke="#8a5f23" stroke-width="2" stroke-linejoin="round"/>
    <path d="M19 31 Q24 36 31 31" stroke="#8a5f23" stroke-width="1.6" fill="none" opacity=".6"/>
  `,
  titan: `
    <path d="M24 8c9 0 15 7 15 15 0 7-6 14-15 17-9-3-15-10-15-17C9 15 15 8 24 8Z" fill="#b8874d" stroke="#6e4725" stroke-width="2"/>
    <path d="M15 18 Q24 11 33 18" stroke="#eccb92" stroke-width="2" fill="none"/>
    <path d="M12 26 24 19 36 26 24 34Z" fill="none" stroke="#b8c6ca" stroke-width="2.5"/>
    <path d="M19 15 24 8l5 7-5 4Z" fill="#d4e0e3" stroke="#72848a" stroke-width="1.5"/>
  `,
  redemption: `
    <circle cx="24" cy="25" r="10" fill="#ffd94d" stroke="#c58b1d" stroke-width="2"/>
    <g stroke="#ffe98a" stroke-width="2.2" stroke-linecap="round">
      <path d="M24 6v6M24 38v5M5 25h6M37 25h6M11 12l4 4M33 34l4 4M37 12l-4 4M15 34l-4 4"/>
    </g>
    <circle cx="24" cy="25" r="4" fill="#fff9cf"/>
    <path d="M18 34 Q24 40 30 34" stroke="#fff4b0" stroke-width="2" fill="none"/>
  `,
  spark: `
    <path d="M16 11v12c0 6 3 9 8 9s8-3 8-9V11" fill="none" stroke="#9fb0b4" stroke-width="6" stroke-linecap="round"/>
    <path d="M16 11v8M32 11v8" stroke="#f4d35e" stroke-width="8" stroke-linecap="round"/>
    <path d="M16 30v7M32 30v7" stroke="#7c8b8f" stroke-width="6" stroke-linecap="round"/>
    <path d="M24 8v-4M18 4h12" stroke="#b7eaff" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M36 16 42 11M36 22l7 0" stroke="#e9fbff" stroke-width="1.6" opacity=".7"/>
  `,
  cape: `
    <path d="M17 10h14l6 10-5 19-8 4-8-4-5-19Z" fill="#c74736" stroke="#78251e" stroke-width="2"/>
    <path d="M20 13c0 9 1 17 4 25 3-8 4-16 4-25" fill="#ef7458" opacity=".55"/>
    <path d="M24 10c3 5 4 10 3 15" stroke="#ffd0a6" stroke-width="2" fill="none"/>
    <path d="M30 14c3 1 4 5 2 8" stroke="#ffcf6f" stroke-width="2" fill="none"/>
  `,
  statikk: `
    <path d="M22 40c-2-8-2-14 1-21 2-5 1-9-1-12" stroke="#73ad58" stroke-width="3" fill="none"/>
    <path d="M23 25c5-4 9-10 9-15" stroke="#73ad58" stroke-width="2.4" fill="none"/>
    <path d="M23 20c-5-4-8-8-9-12" stroke="#5e9348" stroke-width="2" fill="none"/>
    <path d="M29 18 22 28h6l-4 11 10-15h-6l4-6Z" fill="#e8fb7a" stroke="#8fa733" stroke-width="1.5" stroke-linejoin="round"/>
    <g stroke="#d9ff72" stroke-width="1.5" opacity=".8"><path d="M12 14l-5-3M36 13l5-3M13 33l-5 2"/></g>
  `,
  jeweled: `
    <path d="M24 8c5 0 8 5 8 13s-3 17-8 20c-5-3-8-12-8-20S19 8 24 8Z" fill="#f4d154" stroke="#9a7620" stroke-width="2"/>
    <path d="M18 16h12M18 21h12M18 26h12M18 31h12M21 36h6" stroke="#ffec9a" stroke-width="1.6" opacity=".8"/>
    <path d="M24 18 29 24l-5 7-5-7Z" fill="#b6f3ff" stroke="#4b91ad" stroke-width="1.4"/>
    <path d="M34 14l3-3M36 20h4" stroke="#dffbff" stroke-width="1.6" opacity=".8"/>
  `,
  lotus: `
    <path d="M24 35c-9 0-15-5-15-11 5 0 9 2 12 6-1-7 1-12 3-15 2 3 4 8 3 15 3-4 7-6 12-6 0 6-6 11-15 11Z" fill="#a875df" stroke="#5e3a8f" stroke-width="2"/>
    <path d="M24 17c-3 5-4 12-2 18 2-6 5-11 8-14-2-2-4-3-6-4Z" fill="#e1c5ff" opacity=".7"/>
    <path d="M11 38c8 4 18 4 26 0" stroke="#8fa9c7" stroke-width="2" fill="none" opacity=".55"/>
  `,
  trihead: `
    <path d="M24 7 29 17 36 12 34 23 43 25 34 30 40 40 28 35 24 44 20 35 8 40 14 30 5 25 14 23 12 12 19 17Z" fill="#ff8a66" stroke="#8f3b2c" stroke-width="2"/>
    <circle cx="24" cy="24" r="8" fill="#ffe0a8" stroke="#8f3b2c" stroke-width="1.6"/>
    <path d="M20 22h.1M28 22h.1M20 27c2 2 6 2 8 0" stroke="#59372a" stroke-width="2" stroke-linecap="round"/>
    <path d="M13 34 8 43M35 34l5 9" stroke="#ffcf72" stroke-width="3" stroke-linecap="round"/>
  `,
  taco: `
    <path d="M8 29c0-11 7-18 16-18s16 7 16 18c0 2-2 4-4 3l-4-3-4 4-4-4-4 4-4-4-4 3c-2 1-4-1-4-3Z" fill="#f2c04e" stroke="#9d6b1e" stroke-width="2"/>
    <path d="M14 24c3-6 8-9 13-9" stroke="#ffe493" stroke-width="2" fill="none"/>
    <path d="M14 28c3-3 5-2 7 1 2-3 5-4 7 0 2-3 4-3 6 0" stroke="#7cb84c" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="18" cy="23" r="2" fill="#d9534f"/><circle cx="29" cy="22" r="1.8" fill="#ff8c5a"/>
  `,
};

const ITEM_ART_CACHE = new Map();

export function itemArt(itemId) {
  const item = ITEM_BY_ID[itemId];
  if (!item) return '';
  const cached = ITEM_ART_CACHE.get(itemId);
  if (cached) return cached;
  const glyph = ITEM_GLYPHS[item.icon] || ITEM_GLYPHS.redemption;
  const art = `<svg class="item-art" viewBox="0 0 48 48" role="img" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect x="1" y="1" width="46" height="46" rx="12" fill="${item.color}" opacity=".14"/><rect x="1" y="1" width="46" height="46" rx="12" fill="none" stroke="${item.color}" stroke-opacity=".4" stroke-width="1"/>${glyph}</svg>`;
  ITEM_ART_CACHE.set(itemId, art);
  return art;
}

const ABILITY_EMOJI = {
  pea: '🟢',
  sun: '☀️',
  spore: '🍄',
  ice: '❄️',
  shield: '🛡️',
  bomb: '💣',
  bite: '🌿',
  jump: '🦵',
  spike: '🌵',
  magnet: '🧲',
  melon: '🍉',
  fire: '🔥',
  charge: '🐏',
  missile: '🚀',
  hammer: '🔨',
};

export function abilityEmoji(icon) {
  return ABILITY_EMOJI[icon] || '✨';
}

export function traitIcon(trait) {
  return trait?.icon || '✦';
}
