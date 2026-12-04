// 僵顶之战 · 战斗回放播放器
// 服务端生成确定性的帧与事件，前端只负责渲染、插值和特效。

import { unitArt, unitArtBack, avatarArt, abilityEmoji, itemArt } from './sprites.js';
import { UNIT_BY_ID } from '/shared/data.js';
import { ITEM_BY_ID } from '/shared/items.js';
import { removerArt } from './ui-items.js';

const FRAME_EPS = 0.001;

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(1, '0')}:${String(s % 60).padStart(2, '0')}`;
}

// Catmull-Rom 插值：使用前后各一帧，速度连续，起步/停步不会一顿一顿。
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function teamHp(units, frames, team) {
  if (!units || !frames) return { hp: 0, max: 1 };
  let hp = 0;
  let max = 0;
  const latest = frames[frames.length - 1];
  const byId = new Map(units.map((u) => [u.uid, u]));
  for (const row of latest?.u || []) {
    const unit = byId.get(row[0]);
    if (!unit || unit.team !== team) continue;
    max += unit.maxHp || 1;
    hp += Math.max(0, row[3] || 0);
  }
  return { hp, max };
}

export class BattlePlayer {
  constructor({ battle, state, sound, onLog, motionQuality = 'standard' }) {
    this.battle = battle;
    this.motionQuality = motionQuality;
    this.replay = battle.replay;
    this.state = state;
    this.sound = sound;
    this.onLog = onLog;
    this.units = this.replay.units;
    this.unitById = new Map(this.units.map((u) => [u.uid, u]));
    this.frames = this.replay.frames;
    this.frameMaps = this.frames.map((frame) => new Map(frame.u.map((row) => [row[0], row])));
    this.events = this.replay.events;
    this.duration = this.replay.result?.duration || this.replay.duration || 30;
    this.startsAt = battle.startsAt || Date.now();
    this.finishAt = this.startsAt + this.duration * 1000;
    this.eventIndex = 0;
    this.resultShown = false;
    this.statsShown = false;
    this.statsTimer = null;
    this.statsDelayTimer = null;
    this.victoryShown = false;
    this.victoryTimer = null;
    this.dead = false;
    this.raf = null;
    this.logs = [];
    this.lastClock = '';
    this.lastFrameIndex = 0;
    this.allyKills = 0;
    this.enemyKills = 0;
    this.startedSound = false;
    this.shownHitAt = -1;
    this.viewer = battle.viewer;
    this.opponent = battle.opponent;
    this.result = battle.result;
    this.isPve = battle.mode === 'pve';
    this.pve = battle.pve || null;
    this.root = null;
    this.unitEls = new Map();
    this.effectsLayer = null;
    this.unitLayer = null;
    this.introEl = null;
    this.progressEl = null;
    this.clockEl = null;
    this.allyCountEl = null;
    this.enemyCountEl = null;
    this.fieldWidth = 0;
    this.fieldHeight = 0;
    this.finishedFrames = false;
  }

  mount(container) {
    const viewerTraits = (this.state?.you?.traits || []).filter((t) => t.active).slice(0, 4);
    const opponentTraits = this.isPve
      ? (this.opponent.traits || []).slice(0, 4)
      : (this.state?.players?.find((p) => p.id === this.opponent.id)?.traits || []).slice(0, 4);
    const room = this.state?.room || {};
    const wave = this.pve || {};
    const hudPlayers = [...(this.state?.players || [])].sort((a, b) => {
      if (a.eliminated !== b.eliminated) return a.eliminated ? 1 : -1;
      if (a.eliminated) return (a.placement || 99) - (b.placement || 99);
      return b.hp - a.hp || b.level - a.level;
    });
    const rosterHud = hudPlayers
      .map(
        (player, index) => `
          <div class="battle-roster-row ${player.id === this.state?.you?.id ? 'is-self' : ''} ${player.eliminated ? 'is-out' : ''}">
            <span class="battle-roster-rank">${player.eliminated ? (player.placement || '-') : index + 1}</span>
            ${avatarArt(player.avatar)}
            <span class="battle-roster-name">${esc(player.name)}</span>
            <b>${player.hp}</b>
          </div>
        `,
      )
      .join('');
    const viewerItems = (this.state?.you?.items || [])
      .map((itemId) => `<span data-tip-item="${itemId}" title="${esc(ITEM_BY_ID[itemId]?.name || '装备')}">${itemArt(itemId)}</span>`)
      .join('');
    const viewerRemovers = this.state?.you?.removers || 0;
    const html = `
      <div class="battle-screen ${this.isPve ? 'is-pve-battle' : ''}" data-combat-id="${esc(this.battle.combatId)}">
        <div class="battle-sky"></div>
        <div class="battle-moon"></div>
        <div class="battle-house"></div>
        <div class="battle-lawn-lines"></div>
        <div class="battle-fireflies"><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="battle-vignette"></div>
        <header class="battle-header">
          <div class="battle-round-tag ${this.isPve ? 'is-pve' : ''}">
            <span>${this.isPve ? 'WILD' : 'ROUND'}</span>
            <b>${esc(room.roundLabel || '')}</b>
            <em>${this.isPve ? '野怪回合' : '玩家对战'}</em>
          </div>
          <div class="battle-center-hud">
            <span class="battle-mode-title">${esc(wave.subtitle || 'LAWN OF LEGENDS')}</span>
            <div class="battle-clock">
              <span class="clock-sun"></span>
              <b data-battle-clock>0:00</b>
            </div>
            <span class="battle-mode-note">${this.isPve ? '野怪不扣生命 · 胜利获得战利品' : '自动战斗 · 活到最后'}</span>
          </div>
          <div class="battle-header-badge">${this.isPve ? 'PvE · 清剿' : 'PvP · 对决'}</div>
        </header>
        <div class="battle-left-hud">
          <aside class="battle-global-roster" aria-label="对局排行">
            <div class="battle-global-head"><span>LIVE STANDINGS</span><b>对局排行</b></div>
            ${rosterHud}
          </aside>
          <aside class="battle-global-equipment" aria-label="装备栏">
            <div class="battle-global-head"><span>YOUR ITEMS</span><b>装备栏</b></div>
            <div class="battle-equipment-items">${viewerItems || '<small>暂无装备</small>'}</div>
            <div class="battle-equipment-tools">${removerArt()}<span>拆卸器 ×${viewerRemovers}</span></div>
            <p class="battle-equipment-hint">局内装备调整：准备阶段点击装备，再点弈子。</p>
          </aside>
        </div>
        <div class="battle-layout">
          <aside class="fighter-panel ally-panel">
            <div class="fighter-side-label">你 · 下方草坪</div>
            <div class="fighter-avatar ally-avatar">
              <div class="avatar-halo"></div>
              ${avatarArt(this.viewer.avatar)}
              <span class="fighter-hp-num">${this.viewer.hp}</span>
            </div>
            <h2 class="fighter-name">${esc(this.viewer.name)}</h2>
            <div class="fighter-hp">
              <div class="hp-track"><i style="width:${Math.max(0, Math.min(100, this.viewer.hp))}%"></i></div>
              <span>${this.viewer.hp} / 100</span>
            </div>
            <div class="fighter-traits">
              ${viewerTraits.map((t) => `<span class="mini-trait" style="--trait:${esc(t.color)}">${esc(t.icon)} ${esc(t.name)} <b>${t.count}</b></span>`).join('') || '<span class="mini-trait muted">没有激活羁绊</span>'}
            </div>
            <div class="fighter-stats">
              <div><span>存活</span><b data-ally-survivors>${this.replay.result?.survivorsA?.length ?? 0}</b></div>
              <div><span>击倒</span><b data-ally-kills>0</b></div>
            </div>
            <div class="fighter-motto">${esc(this.pickMotto(true))}</div>
          </aside>

          <div class="battle-stage">
            <div class="battle-board-wrap">
              <div class="battle-board" data-battle-board>
                <div class="battle-midline"><span>前 线</span></div>
                <div class="battle-unit-layer"></div>
                <div class="battle-fx-layer"></div>
                <div class="battle-side-tag enemy-tag">${this.isPve ? `${esc(this.opponent.name)} · 僵尸潮` : `${esc(this.opponent.name)} 的草坪`}</div>
                <div class="battle-side-tag ally-tag">你的草坪</div>
                <div class="battle-intro" data-battle-intro>
                  <span>${this.isPve ? '清剿' : 'VS'}</span>
                  <b>${esc(room.roundLabel || '')} · ${this.isPve ? '野怪回合' : '自动战斗'}</b>
                </div>
              </div>
            </div>
            <div class="battle-result-card" data-battle-result hidden></div>
          </div>

          <aside class="fighter-panel enemy-panel ${this.isPve ? 'monster-panel' : ''}">
            <div class="fighter-side-label">${this.isPve ? '野怪 · 僵尸潮' : '对手 · 上方草坪'}</div>
            <div class="fighter-avatar enemy-avatar ${this.isPve ? 'monster-avatar' : ''}">
              <div class="avatar-halo"></div>
              ${avatarArt(this.opponent.avatar)}
              ${this.isPve ? '<span class="monster-mark">☠</span>' : `<span class="fighter-hp-num">${this.opponent.hp}</span>`}
            </div>
            <h2 class="fighter-name">${esc(this.opponent.name)} ${this.isPve ? '<em class="monster-badge">野怪</em>' : this.opponent.ghost ? '<em class="ghost-badge">镜像</em>' : ''}</h2>
            ${
              this.isPve
                ? `<div class="wave-profile">
                    <span>${esc(wave.subtitle || '野生僵尸潮')}</span>
                    <b>${wave.boss ? '首领波次' : '普通波次'}</b>
                  </div>`
                : `<div class="fighter-hp enemy">
                    <div class="hp-track"><i style="width:${Math.max(0, Math.min(100, this.opponent.hp))}%"></i></div>
                    <span>${this.opponent.hp} / 100</span>
                  </div>`
            }
            <div class="fighter-traits">
              ${opponentTraits.map((t) => `<span class="mini-trait" style="--trait:${esc(t.color)}">${esc(t.icon)} ${esc(t.name)} <b>${t.count}</b></span>`).join('') || '<span class="mini-trait muted">没有羁绊加成</span>'}
            </div>
            <div class="fighter-stats">
              <div><span>${this.isPve ? '剩余僵尸' : '存活'}</span><b data-enemy-survivors>${this.replay.result?.survivorsB?.length ?? 0}</b></div>
              <div><span>击倒</span><b data-enemy-kills>0</b></div>
            </div>
            <div class="fighter-motto">${esc(this.isPve ? '野怪回合不会扣除生命。' : this.pickMotto(false))}</div>
          </aside>
        </div>
        <div class="battle-footer">
          <div class="battle-log-wrap">
            <span class="log-live-dot"></span>
            <div class="battle-log" data-battle-log>
              <p class="battle-log-intro">${this.isPve ? '僵尸潮涌上草坪，清剿开始。' : '草坪战斗开始，弈子会自动寻找目标。'}</p>
            </div>
          </div>
          <div class="battle-reward-strip ${this.isPve ? '' : 'is-hidden'}">
            ${this.isPve ? `<span>战利品</span><b><i class="tiny-sun"></i> +${this.result.reward?.gold || 0}</b><b>+${this.result.reward?.xp || 0} XP</b>${this.result.reward?.freeRerolls ? `<b>×${this.result.reward.freeRerolls} 刷新</b>` : ''}${(this.result.reward?.items || []).map((id) => `<span class="battle-loot-item" title="${esc(ITEM_BY_ID[id]?.name || '装备')}">${itemArt(id)}</span>`).join('')}${this.result.reward?.removers ? `<b class="battle-remover-loot">${removerArt()} ×${this.result.reward.removers}</b>` : ''}` : ''}
          </div>
          <div class="battle-progress-wrap">
            <div class="battle-progress"><i data-battle-progress></i></div>
            <span>自动战斗</span>
          </div>
        </div>
      </div>
    `;
    container.innerHTML = html;
    this.root = container.querySelector('.battle-screen');
    this.effectsLayer = container.querySelector('.battle-fx-layer');
    this.unitLayer = container.querySelector('.battle-unit-layer');
    this.progressEl = container.querySelector('[data-battle-progress]');
    this.clockEl = container.querySelector('[data-battle-clock]');
    this.introEl = container.querySelector('[data-battle-intro]');
    this.allyCountEl = container.querySelector('[data-ally-survivors]');
    this.enemyCountEl = container.querySelector('[data-enemy-survivors]');
    this.buildUnits();
    this.sound?.battleStart?.();
    this.log(this.isPve ? '野怪回合开始，僵尸潮正在逼近。' : '战斗开始，双方弈子冲向前线。', 'info');
    this.animate();
    return this;
  }

  pickMotto(ally) {
    const lines = ally
      ? ['阳光正好，适合战斗。', '这片草坪，由我们守护。', '每一颗豌豆都不会浪费。']
      : ['脑子是个好东西。', '僵尸也懂运营。', '别踩坏我的草坪。'];
    const seed = String(this.battle.combatId || '').length;
    return lines[seed % lines.length];
  }

  buildUnits() {
    const first = this.frames[0];
    const initialPos = new Map((first?.u || []).map((row) => [row[0], row]));
    const frag = document.createDocumentFragment();
    for (const unit of this.units) {
      const pos = initialPos.get(unit.uid);
      const el = document.createElement('div');
      el.className = `battle-unit battle-team-${unit.team} unit-${unit.unitId}`;
      el.dataset.uid = unit.uid;
      el.style.setProperty('--unit-delay', `${Math.random() * 0.4}s`);
      el.title = `${unit.name} · ${'★'.repeat(unit.star)} · ${unit.abilityName}`;
      el.innerHTML = `
        <div class="battle-unit-status"></div>
        <div class="battle-unit-shadow"></div>
        <div class="battle-unit-art">${unitArt(unit.unitId)}</div>
        <div class="battle-unit-bar">
          <i class="hp-ghost" style="width:100%"></i>
          <i class="hp-fill" style="width:100%"></i>
          <i class="shield-fill" style="width:0%"></i>
        </div>
        <div class="battle-unit-meta">
          <span class="battle-unit-name">${esc(unit.name)}</span>
          <span class="battle-unit-stars">${'★'.repeat(unit.star)}</span>
        </div>
        ${(unit.items || []).length ? `<div class="battle-unit-items">${unit.items.map((id) => itemArt(id)).join('')}</div>` : ''}
      `;
      frag.appendChild(el);
      el.dataset.facing = 'front';
      this.unitEls.set(unit.uid, {
        el,
        art: el.querySelector('.battle-unit-art'),
        frontArt: unitArt(unit.unitId),
        backArt: unitArtBack(unit.unitId),
        facing: 'front',
        turnTimer: null,
        hp: el.querySelector('.hp-fill'),
        ghost: el.querySelector('.hp-ghost'),
        shield: el.querySelector('.shield-fill'),
        lastGreenPct: 100,
        status: el.querySelector('.battle-unit-status'),
        lastHp: -1,
        lastShield: -1,
        lastStatus: -1,
        lastZ: -1,
        lastX: null,
        lastY: null,
        walking: false,
        lastCycle: 0,
        lastLean: 0,
        dead: false,
      });
    }
    this.unitLayer.appendChild(frag);
    this.measureField();
    for (const unit of this.units) {
      const elData = this.unitEls.get(unit.uid);
      const pos = initialPos.get(unit.uid);
      if (!elData || !pos) continue;
      this.positionUnit(elData, pos[1], pos[2]);
    }
  }

  measureField() {
    if (!this.unitLayer) return;
    const width = this.unitLayer.clientWidth;
    const height = this.unitLayer.clientHeight;
    if (width > 0 && height > 0) {
      this.fieldWidth = width;
      this.fieldHeight = height;
    }
  }

  positionUnit(elData, x, y) {
    if (!this.fieldWidth || !this.fieldHeight) this.measureField();
    const px = (x / 7) * this.fieldWidth;
    const py = (y / 8) * this.fieldHeight;
    elData.el.style.setProperty('--ux', `${px.toFixed(2)}px`);
    elData.el.style.setProperty('--uy', `${py.toFixed(2)}px`);
    elData.lastX = x;
    elData.lastY = y;
    elData.lastPx = px;
    elData.lastPy = py;
  }

  animate() {
    if (this.dead) return;
    const tick = () => {
      if (this.dead) return;
      this.update();
      if (!this.resultShown && !this.finishedFrames) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  update() {
    const now = Date.now();
    let elapsed = (now - this.startsAt) / 1000;
    if (elapsed < -0.14) {
      // 服务器在战斗开始前就把数据送来了，稍等片刻。
      elapsed = -0.14;
    }
    const clamped = Math.max(0, Math.min(this.duration, elapsed));
    this.updateFrame(clamped);
    this.playEvents(clamped);
    if (this.progressEl) {
      this.progressEl.style.transform = `scaleX(${Math.min(1, clamped / this.duration)})`;
    }
    if (this.clockEl) {
      const text = elapsed < 0 ? '准备' : formatClock(this.duration - clamped);
      if (text !== this.lastClock) {
        this.clockEl.textContent = text;
        this.lastClock = text;
      }
    }
    if (this.introEl) {
      if (elapsed > 1.15) this.introEl.classList.add('is-hidden');
      else this.introEl.classList.remove('is-hidden');
    }
    if (clamped >= this.duration - 0.02 && !this.resultShown) {
      // 确保最后一帧与最后的死亡事件先结算，再显示胜负，避免幸存数停留在上一帧。
      this.updateFrame(this.duration);
      this.playEvents(this.duration);
      if (this.progressEl) this.progressEl.style.transform = 'scaleX(1)';
      this.finishedFrames = true;
      if (!this.victoryShown) {
        this.victoryShown = true;
        this.showVictory();
        // 先让胜利方庆祝 1.4 秒，再进入输出/抗伤统计。
        this.statsDelayTimer = setTimeout(() => {
          if (this.dead || this.statsShown) return;
          this.statsShown = true;
          this.showCombatStats(() => this.showResult());
        }, 1450);
      }
      return;
    }
    if (elapsed >= 0.8 && this.shownHitAt < 0) this.shownHitAt = Math.min(0.8, elapsed);
  }

  findFrameIndex(t) {
    let index = this.lastFrameIndex;
    if (!this.frames[index]) return 0;
    while (index + 1 < this.frames.length && this.frames[index + 1].t <= t) index += 1;
    while (index > 0 && this.frames[index].t > t) index -= 1;
    this.lastFrameIndex = index;
    return index;
  }

  updateFrame(t) {
    const i = this.findFrameIndex(t);
    const current = this.frames[i];
    const next = this.frames[i + 1];
    if (!current) return;
    if (!this.fieldWidth || !this.fieldHeight) this.measureField();
    const byId = this.frameMaps[i];
    const nextById = this.frameMaps[i + 1] || byId;
    const prevById = this.frameMaps[i - 1] || byId;
    const next2ById = this.frameMaps[i + 2] || nextById;
    let allyAlive = 0;
    let enemyAlive = 0;
    const span = next ? Math.max(0.001, next.t - current.t) : 1;
    const alpha = next ? Math.max(0, Math.min(1, (t - current.t) / span)) : 0;
    for (const unit of this.units) {
      const row = byId.get(unit.uid);
      if (!row) continue;
      const nextRow = nextById.get(unit.uid) || row;
      const prevRow = prevById.get(unit.uid) || row;
      const next2Row = next2ById.get(unit.uid) || nextRow;
      const x = Math.max(0, Math.min(7, catmullRom(prevRow[1], row[1], nextRow[1], next2Row[1], alpha)));
      const y = Math.max(0, Math.min(8, catmullRom(prevRow[2], row[2], nextRow[2], next2Row[2], alpha)));
      const hp = Math.max(0, row[3]);
      const shield = Math.max(0, row[4]);
      const status = row[5];
      const elData = this.unitEls.get(unit.uid);
      if (!elData) continue;
      const alive = Boolean(status & 1) && hp > 0;
      if (alive) {
        if (unit.team === 'a') allyAlive += 1;
        else enemyAlive += 1;
      }

      const dx = elData.lastX == null ? 0 : x - elData.lastX;
      const dy = elData.lastY == null ? 0 : y - elData.lastY;
      const moving = alive && Math.abs(dx) + Math.abs(dy) > 0.004;
      const px = (x / 7) * this.fieldWidth;
      const py = (y / 8) * this.fieldHeight;
      if (elData.lastPx == null || Math.abs(px - elData.lastPx) > 0.008 || Math.abs(py - elData.lastPy) > 0.008) {
        elData.el.style.setProperty('--ux', `${px.toFixed(2)}px`);
        elData.el.style.setProperty('--uy', `${py.toFixed(2)}px`);
        elData.lastPx = px;
        elData.lastPy = py;
        const z = 4 + Math.round(y * 10);
        if (z !== elData.lastZ) {
          elData.el.style.zIndex = String(z);
          elData.lastZ = z;
        }
      }
      if (moving !== elData.walking) {
        elData.el.classList.toggle('is-walking', moving);
        elData.walking = moving;
      }
      if (moving) {
        const speed = Math.hypot(dx, dy) / span;
        const cycle = Math.max(0.22, Math.min(0.42, 0.36 - speed * 0.018));
        if (Math.abs(cycle - elData.lastCycle) > 0.012) {
          elData.el.style.setProperty('--walk-cycle', `${cycle.toFixed(2)}s`);
          elData.lastCycle = cycle;
        }
        const lean = Math.max(-2.2, Math.min(2.2, dx * 40));
        if (Math.abs(lean - elData.lastLean) > 0.12) {
          elData.el.style.setProperty('--walk-lean', `${lean.toFixed(2)}deg`);
          elData.lastLean = lean;
        }
        // 前进朝向：向上推进（dy<0）切换为背面立绘——背朝玩家；
        // 向玩家移动（dy>0）切回正面；横向移动保持当前朝向。
        // 不再用 rotate 旋转立绘：竖版肖像旋转 ±90° 会横躺（旧版“倒下”bug）。
        if (dy < -0.002) {
          this.setUnitFacing(elData, 'back');
        } else if (dy > 0.002) {
          this.setUnitFacing(elData, 'front');
        }
      }
      elData.lastX = x;
      elData.lastY = y;

      if (elData.lastAlive !== alive) {
        elData.el.classList.toggle('is-dead', !alive);
        elData.lastAlive = alive;
        if (!alive) {
          elData.el.classList.remove('is-walking');
          elData.walking = false;
        }
      }
      if (status !== elData.lastStatus) {
        elData.el.classList.toggle('is-slowed', Boolean(status & 2));
        elData.el.classList.toggle('is-frozen', Boolean(status & 4));
        elData.el.classList.toggle('is-stunned', Boolean(status & 8));
        elData.el.classList.toggle('is-buffed', Boolean(status & 16));
        elData.el.classList.toggle('is-poisoned', Boolean(status & 32));
        elData.status.dataset.status = String(status);
        elData.status.className = 'battle-unit-status';
        if (status & 4) elData.status.classList.add('status-frozen');
        else if (status & 2) elData.status.classList.add('status-slowed');
        else if (status & 32) elData.status.classList.add('status-poison');
        elData.lastStatus = status;
      }
      const hpPct = Math.max(0, Math.min(100, (hp / unit.maxHp) * 100));
      if (Math.abs(hp - elData.lastHp) > 1) {
        // TFT 式血条：绿色实条即时下落，浅金色残影延迟回落，突出掉血量。
        const previousPct = elData.lastGreenPct ?? hpPct;
        if (elData.ghost && hpPct < previousPct) {
          elData.ghost.style.transition = 'none';
          elData.ghost.style.width = `${previousPct}%`;
          void elData.ghost.offsetWidth;
          elData.ghost.style.transition = 'width 0.62s ease-out';
          elData.ghost.style.width = `${hpPct}%`;
        } else if (elData.ghost) {
          elData.ghost.style.transition = 'none';
          elData.ghost.style.width = `${hpPct}%`;
        }
        elData.hp.style.width = `${hpPct}%`;
        elData.lastHp = hp;
        elData.lastGreenPct = hpPct;
      }
      const shieldPct = Math.max(0, Math.min(100, (shield / unit.maxHp) * 100));
      if (shield !== elData.lastShield) {
        elData.shield.style.width = `${shieldPct}%`;
        elData.lastShield = shield;
      }
    }
    if (this.allyCountEl) this.allyCountEl.textContent = String(allyAlive);
    if (this.enemyCountEl) this.enemyCountEl.textContent = String(enemyAlive);
  }

  playEvents(t) {
    while (this.eventIndex < this.events.length && this.events[this.eventIndex].t <= t + FRAME_EPS) {
      const event = this.events[this.eventIndex];
      this.eventIndex += 1;
      if (event.t < t - 0.45 && event.type !== 'end') {
        // 已经错过的旧事件不再补播特效。
        if (event.type === 'death') {
          const entry = this.unitEls.get(event.targetUid);
          if (entry?.el) {
            entry.el.classList.add('is-dying');
            setTimeout(() => {
              entry.el.classList.add('is-dead');
              entry.el.classList.remove('is-dying');
            }, 620);
          }
        }
        continue;
      }
      this.runEvent(event);
    }
  }

  runEvent(event) {
    const sourceUnit = this.unitById.get(event.from || event.sourceUid);
    const targetUnit = this.unitById.get(event.targetUid);
    switch (event.type) {
      case 'attack':
        this.playAttackMotion(event);
        this.spawnProjectile(event);
        if (this.sound && Math.random() < 0.22) this.sound.battleCue('hit');
        break;
      case 'ability':
        this.spawnAbility(event);
        this.log(`${esc(sourceUnit?.name || '弈子')} 施放了 <b>${esc(event.name || '技能')}</b>`, 'ability');
        this.sound?.battleCue(event.icon || 'ability');
        break;
      case 'hit':
        if (targetUnit) this.playHitFlinch(targetUnit.uid);
        this.floatNumber(event.x, event.y, event.amount, event.damageType, event.ability);
        break;
      case 'heal':
        this.floatNumber(event.x, event.y, `+${event.amount}`, 'heal');
        this.spawnSparkle(event.x, event.y, '#8bffb1');
        break;
      case 'shield':
        this.floatNumber(event.x, event.y, `✦${event.amount}`, 'shield');
        this.spawnRing(event.x, event.y, 40, '#8cddff', 500);
        break;
      case 'death':
        this.spawnDeath(event.x, event.y);
        if (targetUnit) {
          const entry = this.unitEls.get(targetUnit.uid);
          if (entry?.el) {
            entry.el.classList.add('is-dying');
            setTimeout(() => {
              entry.el.classList.add('is-dead');
              entry.el.classList.remove('is-dying');
            }, 620);
          }
          this.log(`<b>${esc(targetUnit.name)}</b> 倒下了`, 'death');
          if (targetUnit.team === 'b') this.allyKills += 1;
          else this.enemyKills += 1;
          const allyKillsEl = this.root?.querySelector('[data-ally-kills]');
          const enemyKillsEl = this.root?.querySelector('[data-enemy-kills]');
          if (allyKillsEl) allyKillsEl.textContent = String(this.allyKills);
          if (enemyKillsEl) enemyKillsEl.textContent = String(this.enemyKills);
        }
        break;
      case 'revive':
        this.spawnRing(event.x, event.y, 52, '#b886ff', 700);
        this.floatNumber(event.x, event.y, '复活', 'revive');
        if (targetUnit) this.log(`<b>${esc(targetUnit.name)}</b> 从墓地里站了起来！`, 'revive');
        break;
      case 'dash':
        this.spawnDash(event);
        break;
      case 'dodge':
        this.floatNumber(event.x, event.y, '闪避', 'dodge');
        this.spawnSparkle(event.x, event.y, '#9be7ff', 4);
        if (targetUnit) this.log(`<b>${esc(targetUnit.name)}</b> 闪避了伤害`, 'ability');
        break;
      case 'disarm':
        this.spawnSparkle(event.x, event.y, '#8cddff');
        break;
      case 'buff':
        this.spawnRing(event.x, event.y, 36, event.color || '#ffe36b', 600);
        if (event.kind === 'sisters' || event.kind === 'jinxForm') {
          this.floatNumber(event.x, event.y, event.text || event.name || '强化', 'buff');
          this.spawnSparkle(event.x, event.y, event.color || '#ff7ab8', 8);
          this.log(`<b>${esc(sourceUnit?.name || '金克丝')}</b>：${esc(event.text || event.name || '')}`, 'ability');
        }
        if (event.kind === 'skyBond') {
          this.floatNumber(event.x, event.y, event.text || '穹尽悠扬', 'buff');
          this.spawnSparkle(event.x, event.y, event.color || '#8fc8e8', 10);
          this.log(`<b>穹尽悠扬</b>：${esc(event.text || '')}`, 'ability');
        }
        break;
      case 'end':
        break;
      default:
        break;
    }
  }

  playAttackMotion(event) {
    const entry = this.unitEls.get(event.from);
    const art = entry?.art;
    if (!entry || !art || entry.el.classList.contains('is-dead') || entry.el.classList.contains('is-dying')) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (!this.fieldWidth || !this.fieldHeight) this.measureField();
    const dx = ((event.tx - event.x) / 7) * this.fieldWidth;
    const dy = ((event.ty - event.y) / 8) * this.fieldHeight;
    const distance = Math.hypot(dx, dy) || 1;
    const ux = dx / distance;
    const uy = dy / distance;
    if (event.ranged) {
      const recoil = Math.min(7, 3 + distance * 0.012);
      entry.el.classList.add('is-ranged-fire');
      art.animate(
        [
          { transform: 'translate3d(0, 0, 0) scale(1)' },
          { transform: `translate3d(${-ux * recoil}px, ${-uy * recoil * 0.55}px, 0) scale(0.975)`, offset: 0.35 },
          { transform: 'translate3d(0, 0, 0) scale(1)' },
        ],
        { duration: 175, easing: 'cubic-bezier(.2,.8,.3,1)' },
      );
      this.spawnMuzzle(event);
      setTimeout(() => entry.el.classList.remove('is-ranged-fire'), 220);
      return;
    }
    const lunge = Math.min(22, Math.max(8, distance * 0.24));
    const tilt = (ux >= 0 ? 1 : -1) * Math.min(5, 2.5 + distance * 0.012);
    entry.el.classList.add('is-melee-swing');
    art.animate(
      [
        { transform: 'translate3d(0, 0, 0) rotate(0deg)' },
        { transform: `translate3d(${ux * lunge}px, ${uy * lunge * 0.6}px, 0) rotate(${tilt}deg)`, offset: 0.38 },
        { transform: `translate3d(${ux * lunge * 0.38}px, ${uy * lunge * 0.22}px, 0) rotate(${tilt * 0.35}deg)`, offset: 0.58 },
        { transform: 'translate3d(0, 0, 0) rotate(0deg)' },
      ],
      { duration: 285, easing: 'cubic-bezier(.2,.82,.3,1)' },
    );
    setTimeout(() => entry.el.classList.remove('is-melee-swing'), 320);
  }

  spawnMuzzle(event) {
    if (!this.effectsLayer) return;
    const colors = {
      pea: '#b8f27a', ice: '#a9ddff', spike: '#d8d2a6', melon: '#b7e783',
      corn: '#ffe08a', sun: '#ffe778', spore: '#c5a7ef', laser: '#ff8b93',
      toss: '#ffb36a', magic: '#b8a7ff', claw: '#ffd6a0', bite: '#ffb6c2',
      rocket: '#ff8fb8',
    };
    const el = document.createElement('div');
    el.className = `battle-muzzle muzzle-${event.style || 'pea'}`;
    el.style.left = `${(event.x / 7) * 100}%`;
    el.style.top = `${(event.y / 8) * 100}%`;
    el.style.setProperty('--muzzle-color', colors[event.style] || '#ffe7a6');
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 240);
  }

  playHitFlinch(uid) {
    const entry = this.unitEls.get(uid);
    if (!entry || entry.el.classList.contains('is-dead')) return;
    const now = performance.now();
    if (entry.lastFlinch && now - entry.lastFlinch < 120) return;
    entry.lastFlinch = now;
    entry.art.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-2px) scale(0.985)', offset: 0.28 },
        { transform: 'translateX(2px) scale(1.01)', offset: 0.58 },
        { transform: 'translateX(0)' },
      ],
      { duration: 150, easing: 'ease-out' },
    );
  }

  spawnProjectile(event) {
    if (!this.effectsLayer || !event.ranged) {
      if (!event.ranged) {
        const angle = Math.atan2(event.ty - event.y, event.tx - event.x) * (180 / Math.PI);
        this.spawnSlash(event.tx, event.ty, angle, event.style);
        this.spawnRing(event.tx, event.ty, 28, '#ffd58a', 240);
      }
      return;
    }
    const el = document.createElement('div');
    el.className = `battle-projectile proj-${event.style || 'pea'}`;
    el.style.left = `${(event.x / 7) * 100}%`;
    el.style.top = `${(event.y / 8) * 100}%`;
    el.innerHTML = '<i class="proj-trail"></i>';
    this.effectsLayer.appendChild(el);
    const distance = Math.hypot(event.tx - event.x, event.ty - event.y);
    const duration = Math.max(95, Math.min(430, 100 + distance * 48));
    const animation = el.animate(
      [
        {
          left: `${(event.x / 7) * 100}%`,
          top: `${(event.y / 8) * 100}%`,
          opacity: 0.9,
          transform: 'translate(-50%, -50%) scale(.72) rotate(0deg)',
        },
        {
          left: `${(event.tx / 7) * 100}%`,
          top: `${(event.ty / 8) * 100}%`,
          opacity: 1,
          transform: 'translate(-50%, -50%) scale(1.1) rotate(30deg)',
        },
      ],
      { duration, easing: 'linear', fill: 'forwards' },
    );
    animation.onfinish = () => {
      el.remove();
      this.spawnHit(event.tx, event.ty, event.style);
    };
    animation.oncancel = () => el.remove();
  }

  spawnSlash(x, y, angle = -35, style = 'claw') {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = `battle-slash slash-${style || 'claw'}`;
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.style.rotate = `${angle + 35}deg`;
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 300);
  }

  spawnHit(x, y, style) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = `battle-spark spark-${style || 'pea'}`;
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 280);
  }

  /**
   * 弈子朝向：正面/背面立绘切换 + 转身动画。
   * dy<0（向上推进）→ back；dy>0 → front；横向保持当前。
   * reduced-motion / 性能档直接换图，不播转身动画。
   */
  setUnitFacing(elData, facing) {
    if (!elData || !elData.art || elData.facing === facing) return;
    elData.facing = facing;
    if (elData.el) elData.el.dataset.facing = facing;
    const swap = () => {
      if (!elData.art) return;
      elData.art.innerHTML = facing === 'back' ? elData.backArt : elData.frontArt;
      elData.art.classList.remove('is-turning');
    };
    clearTimeout(elData.turnTimer);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || this.motionQuality === 'performance') {
      swap();
      return;
    }
    elData.art.classList.add('is-turning');
    elData.turnTimer = setTimeout(swap, 130);
  }

  spawnAbility(event) {
    if (!this.effectsLayer) return;
    const kind = event.kind || 'nuke';
    const motionOk = this.motionQuality !== 'performance' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (event.kind === 'freezeAll') {
      const flash = document.createElement('div');
      flash.className = 'battle-flash ice';
      this.root.appendChild(flash);
      setTimeout(() => flash.remove(), 650);
    }
    if (event.kind === 'selfNuke' || event.kind === 'nuke') {
      const flash = document.createElement('div');
      flash.className = 'battle-flash warm';
      this.root.appendChild(flash);
      setTimeout(() => flash.remove(), 380);
    }
    const size = Math.max(1.1, Number(event.radius) || 1);
    const el = document.createElement('div');
    el.className = `battle-aoe aoe-${kind}`;
    el.style.left = `${(event.x / 7) * 100}%`;
    el.style.top = `${(event.y / 8) * 100}%`;
    el.style.setProperty('--aoe-size', `${Math.min(150, (size * 2 / 7) * 100)}%`);
    el.style.setProperty('--aoe-color', event.color || '#ffe36b');
    el.innerHTML = `<span></span><span></span><b>${esc(event.name || '')}</b>`;
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 1000);
    this.spawnSparkle(event.x, event.y, event.color || '#ffe36b', 8);

    const source = this.unitById.get(event.from);
    const sourceEl = this.unitEls.get(event.from)?.el;
    if (sourceEl) {
      sourceEl.classList.add('is-casting', `cast-${kind}`);
      setTimeout(() => sourceEl.classList.remove('is-casting', `cast-${kind}`), 680);
    }
    const callout = document.createElement('div');
    callout.className = `battle-skill-callout ${source?.cost >= 5 ? 'is-ultimate' : ''}`;
    callout.style.setProperty('--skill-color', event.color || '#ffe36b');
    callout.innerHTML = `<span>${esc(event.icon || '✦')}</span><b>${esc(event.name || '技能')}</b>`;
    this.root.appendChild(callout);
    setTimeout(() => callout.remove(), 1200);

    if (event.kind === 'nuke' || event.kind === 'chain' || event.kind === 'freezeAll') {
      const beam = document.createElement('div');
      beam.className = 'battle-skill-beam';
      beam.style.left = `${(event.x / 7) * 100}%`;
      beam.style.top = `${(event.y / 8) * 100}%`;
      beam.style.setProperty('--skill-color', event.color || '#ffe36b');
      this.effectsLayer.appendChild(beam);
      setTimeout(() => beam.remove(), 520);
    }
    if (source?.cost >= 5) {
      this.root.classList.add('battle-ultimate-impact');
      setTimeout(() => this.root?.classList.remove('battle-ultimate-impact'), 480);
      this.spawnUltimateSequence({ x: event.x, y: event.y, color: event.color || '#c79cff' });
    }

    // —— 每类技能的风格特效层：姿态之外的专属视觉 ——
    if (motionOk) {
      const color = event.color || '#ffe36b';
      switch (kind) {
        case 'nuke':
        case 'selfNuke':
          this.spawnPillar(event.x, event.y, color, 'fire');
          this.spawnShockwave(event.x, event.y, color);
          this.spawnDecal(event.x, event.y, 'scorch', 1500);
          this.spawnSmoke(event.x, event.y);
          break;
        case 'strike':
          this.spawnPillar(event.x, event.y, color, 'slam');
          this.spawnShockwave(event.x, event.y, color);
          this.spawnDecal(event.x, event.y, 'crack', 1300);
          this.root?.classList.add('battle-heavy-impact');
          setTimeout(() => this.root?.classList.remove('battle-heavy-impact'), 620);
          break;
        case 'execute':
          this.spawnPillar(event.x, event.y, '#ff5d6c', 'dark');
          this.spawnDecal(event.x, event.y, 'crack', 1200);
          this.spawnSlash(event.x, event.y, -38, 'dark');
          this.spawnSlash(event.x, event.y, 32, 'dark');
          this.spawnWisp(event.x, event.y);
          break;
        case 'freezeAll':
          this.spawnDecal(event.x, event.y, 'frost', 1600);
          break;
        case 'chain': {
          const from = source || { x: event.x, y: event.y };
          this.spawnChainArcs(from.x, from.y, event.x, event.y, color);
          break;
        }
        case 'barrage':
          this.spawnShockwave(event.x, event.y, color);
          break;
        case 'buff':
        case 'buffAll':
          this.spawnStreakUp(event.x, event.y, color);
          break;
        case 'heal':
        case 'multiHeal':
          this.spawnDecal(event.x, event.y, 'bloom', 1100);
          break;
        case 'shield':
          this.spawnDecal(event.x, event.y, 'rune', 1100);
          break;
        case 'disarm':
          this.spawnDizzy(event.x, event.y);
          break;
        default:
          break;
      }
    }
    if (motionOk) {
      if (kind === 'fireZone') {
        this.spawnFireZone(event.x, event.y, kind === 'fireZone' ? event.radius || 1.5 : 1.5, event.duration || 3.2, event.color || '#ff8a4c');
      } else if (kind === 'blink') {
        this.spawnBlink(event.x, event.y, event.color || '#9be7ff');
      }
    }
    this.spawnAbilitySignature(event);
  }

  /**
   * 大招分段演出（参照样本降强度版）：
   * 蓄力法阵(0.34s) → 冲击波 + 轻微柔光(0.2s) → 星云漩涡(0.8s) → 散逸烟雾(0.6s)。
   * reduced-motion / 性能档只保留一次轻微闪光。
   */
  spawnUltimateSequence(event) {
    if (!this.effectsLayer) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const motionOk = this.motionQuality !== 'performance' && !reduced;
    const x = `${(event.x / 7) * 100}%`;
    const y = `${(event.y / 8) * 100}%`;
    const color = event.color || '#c79cff';
    const flash = document.createElement('div');
    flash.className = `battle-flash ultimate-soft${motionOk ? '' : ' is-instant'}`;
    this.root.appendChild(flash);
    setTimeout(() => flash.remove(), 320);
    if (!motionOk) return;
    const charge = document.createElement('div');
    charge.className = 'battle-ult-charge';
    charge.style.left = x;
    charge.style.top = y;
    charge.style.setProperty('--ult-color', color);
    this.effectsLayer.appendChild(charge);
    setTimeout(() => charge.remove(), 900);
    setTimeout(() => {
      const wave = document.createElement('div');
      wave.className = 'battle-ult-wave';
      wave.style.left = x;
      wave.style.top = y;
      wave.style.setProperty('--ult-color', color);
      this.effectsLayer.appendChild(wave);
      setTimeout(() => wave.remove(), 640);
    }, 300);
    setTimeout(() => {
      const vortex = document.createElement('div');
      vortex.className = 'battle-ult-vortex';
      vortex.style.left = x;
      vortex.style.top = y;
      vortex.style.setProperty('--ult-color', color);
      vortex.innerHTML = '<i></i><i></i><span></span><span></span><b></b><b></b><em></em><em></em><u></u><u></u>';
      this.effectsLayer.appendChild(vortex);
      setTimeout(() => vortex.remove(), 1150);
    }, 380);
    setTimeout(() => {
      const fade = document.createElement('div');
      fade.className = 'battle-ult-fade';
      fade.style.left = x;
      fade.style.top = y;
      fade.style.setProperty('--ult-color', color);
      this.effectsLayer.appendChild(fade);
      setTimeout(() => fade.remove(), 780);
    }, 1120);
  }

  spawnAbilitySignature(event) {
    if (!this.effectsLayer) return;
    const x = `${(event.x / 7) * 100}%`;
    const y = `${(event.y / 8) * 100}%`;
    const color = event.color || '#ffe36b';
    const wrap = document.createElement('div');
    wrap.className = `battle-signature sig-${event.kind || 'nuke'}`;
    wrap.style.left = x;
    wrap.style.top = y;
    wrap.style.setProperty('--sig-color', color);
    const kind = event.kind || 'nuke';
    if (kind === 'freezeAll') {
      wrap.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i>';
    } else if (kind === 'barrage' || kind === 'chain') {
      wrap.innerHTML = '<b></b><b></b><b></b><b></b><b></b>';
    } else if (kind === 'buff' || kind === 'buffAll') {
      wrap.innerHTML = '<span></span><span></span><span></span>';
    } else if (kind === 'multiHeal' || kind === 'heal') {
      wrap.innerHTML = '<i></i><i></i><i></i><i></i><i></i>';
    } else if (kind === 'shield') {
      wrap.innerHTML = '<span></span><span></span><span></span><span></span>';
    } else if (kind === 'disarm') {
      wrap.innerHTML = '<b></b><b></b><b></b><u>✦</u><u>✧</u><u>✦</u>';
    } else {
      wrap.innerHTML = '<span></span><i></i><i></i><i></i>';
    }
    this.effectsLayer.appendChild(wrap);
    setTimeout(() => wrap.remove(), 900);
  }

  /** 技能风格特效：垂直光柱（fire/slam/dark 变体） */
  spawnPillar(x, y, color, variant = 'fire') {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = `battle-pillar pillar-${variant}`;
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.style.setProperty('--fx', color);
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 560);
  }

  /** 双层扩散冲击波 */
  spawnShockwave(x, y, color) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = 'battle-shockwave';
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.style.setProperty('--fx', color);
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 720);
  }

  /** 地面痕迹：scorch 焦土 / crack 裂地 / frost 霜面 / bloom 治愈花晕 / rune 符文阵 */
  spawnDecal(x, y, variant, ms = 1200) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = `battle-decal decal-${variant}`;
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.style.setProperty('--decal-ms', `${ms}ms`);
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), ms + 120);
  }

  /** 爆炸烟团 */
  spawnSmoke(x, y) {
    if (!this.effectsLayer) return;
    for (let i = 0; i < 3; i += 1) {
      const el = document.createElement('div');
      el.className = 'battle-smoke';
      el.style.left = `${(x / 7) * 100 + (Math.random() - 0.5) * 4}%`;
      el.style.top = `${(y / 8) * 100 - Math.random() * 3}%`;
      el.style.animationDelay = `${i * 0.07}s`;
      this.effectsLayer.appendChild(el);
      setTimeout(() => el.remove(), 900);
    }
  }

  /** 处决怨魂 */
  spawnWisp(x, y) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = 'battle-wisp';
    el.textContent = '💀';
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  /** 增益上升箭羽 */
  spawnStreakUp(x, y, color) {
    if (!this.effectsLayer) return;
    for (let i = 0; i < 4; i += 1) {
      const el = document.createElement('div');
      el.className = 'battle-streak-up';
      el.style.left = `${(x / 7) * 100 + (i - 1.5) * 3}%`;
      el.style.top = `${(y / 8) * 100}%`;
      el.style.setProperty('--fx', color);
      el.style.animationDelay = `${i * 0.08}s`;
      this.effectsLayer.appendChild(el);
      setTimeout(() => el.remove(), 900);
    }
  }

  /** 连锁闪电：施法者 → 目标的锯齿电弧 */
  spawnChainArcs(fromX, fromY, toX, toY, color) {
    if (!this.effectsLayer) return;
    this.measureField();
    if (!this.fieldWidth || !this.fieldHeight) return;
    const sx = (fromX / 7) * this.fieldWidth;
    const sy = (fromY / 8) * this.fieldHeight;
    const tx = (toX / 7) * this.fieldWidth;
    const ty = (toY / 8) * this.fieldHeight;
    const total = Math.hypot(tx - sx, ty - sy) || 1;
    const angle = (Math.atan2(ty - sy, tx - sx) * 180) / Math.PI;
    for (let i = 0; i < 3; i += 1) {
      const seg = document.createElement('div');
      seg.className = 'battle-chainseg';
      const t0 = i / 3;
      const t1 = (i + 1) / 3;
      const mx = sx + (tx - sx) * ((t0 + t1) / 2);
      const my = sy + (ty - sy) * ((t0 + t1) / 2);
      const jitter = (i % 2 === 0 ? 1 : -1) * (6 + i * 4);
      seg.style.left = `${mx + -Math.sin((angle * Math.PI) / 180) * jitter}px`;
      seg.style.top = `${my + Math.cos((angle * Math.PI) / 180) * jitter}px`;
      seg.style.width = `${(total / 3) + 10}px`;
      seg.style.setProperty('--fx', color);
      seg.style.rotate = `${angle + (i % 2 === 0 ? 6 : -6)}deg`;
      seg.style.animationDelay = `${i * 0.06}s`;
      this.effectsLayer.appendChild(seg);
      setTimeout(() => seg.remove(), 480);
    }
  }

  /** 缓速眩晕：头顶环绕小星 */
  spawnDizzy(x, y) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = 'battle-dizzy';
    el.innerHTML = '<u>✦</u><u>✧</u><u>✦</u>';
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 900);
  }

  /** 不死鸟火区：持续灼烧的地面火池 */
  spawnFireZone(x, y, radius = 1.5, duration = 3.2, color = '#ff8a4c') {
    if (!this.effectsLayer) return;
    const sizePct = Math.min(150, ((radius * 2) / 7) * 100);
    const el = document.createElement('div');
    el.className = 'battle-firezone';
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.style.width = `${sizePct}%`;
    el.style.setProperty('--fx', color);
    el.innerHTML = '<i></i><i></i><i></i><b></b>';
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), duration * 1000 + 600);
  }

  /** 捷风闪现：青白残影闪爆 */
  spawnBlink(x, y, color = '#9be7ff') {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = 'battle-blinkflash';
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.style.setProperty('--fx', color);
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 560);
  }

  spawnSparkle(x, y, color = '#ffe36b', count = 5) {
    if (!this.effectsLayer) return;
    for (let i = 0; i < count; i += 1) {
      const el = document.createElement('div');
      el.className = 'battle-sparkle';
      el.style.left = `${(x / 7) * 100 + (Math.random() - 0.5) * 5}%`;
      el.style.top = `${(y / 8) * 100 + (Math.random() - 0.5) * 5}%`;
      el.style.setProperty('--sparkle', color);
      el.style.animationDelay = `${Math.random() * 0.15}s`;
      this.effectsLayer.appendChild(el);
      setTimeout(() => el.remove(), 900);
    }
  }

  spawnRing(x, y, sizePx, color, duration = 550) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = 'battle-heal-ring';
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.style.setProperty('--ring-color', color);
    el.style.width = `${sizePx}px`;
    el.style.height = `${sizePx}px`;
    el.style.setProperty('--ring-duration', `${duration}ms`);
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), duration + 80);
  }

  spawnDeath(x, y) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = 'battle-death-burst';
    el.style.left = `${(x / 7) * 100}%`;
    el.style.top = `${(y / 8) * 100}%`;
    el.innerHTML = '<span></span><span></span><span></span><b>✦</b>';
    this.effectsLayer.appendChild(el);
    const soul = document.createElement('div');
    soul.className = 'battle-death-soul';
    soul.style.left = `${(x / 7) * 100}%`;
    soul.style.top = `${(y / 8) * 100}%`;
    this.effectsLayer.appendChild(soul);
    this.spawnSparkle(x, y, '#b8ffcf', 10);
    setTimeout(() => el.remove(), 850);
    setTimeout(() => soul.remove(), 1100);
  }

  spawnDash(event) {
    if (!this.effectsLayer) return;
    const el = document.createElement('div');
    el.className = 'battle-dash';
    el.style.left = `${(event.fromX / 7) * 100}%`;
    el.style.top = `${(event.fromY / 8) * 100}%`;
    const dx = ((event.x - event.fromX) / 7) * 100;
    const dy = ((event.y - event.fromY) / 8) * 100;
    el.style.setProperty('--dash-x', `${dx}vw`);
    el.style.setProperty('--dash-y', `${dy}vw`);
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 420);
    this.spawnRing(event.x, event.y, 50, event.kind === 'blink' ? '#9be7ff' : '#ffcf72', 450);
  }

  floatNumber(x, y, value, type = 'physical', ability = false) {
    if (!this.effectsLayer || value == null) return;
    const el = document.createElement('div');
    const isHeal = type === 'heal';
    const isShield = type === 'shield';
    const isBuff = type === 'buff';
    const cls = isHeal ? 'float-heal' : isShield ? 'float-shield' : isBuff ? 'float-buff' : type === 'dodge' ? 'float-dodge' : type === 'magic' ? 'float-magic' : 'float-damage';
    const heavyHit = !isHeal && !isShield && !isBuff && Number(value) >= 600;
    el.className = `battle-float ${cls} ${ability ? 'is-ability' : ''} ${heavyHit ? 'is-heavy' : ''}`;
    el.textContent = typeof value === 'number' ? `-${Math.round(value)}` : value;
    el.style.left = `${(x / 7) * 100 + (Math.random() - 0.5) * 2.4}%`;
    el.style.top = `${(y / 8) * 100}%`;
    this.effectsLayer.appendChild(el);
    setTimeout(() => el.remove(), 950);
  }

  log(html, kind = 'info') {
    this.logs.push({ html, kind });
    if (this.logs.length > 5) this.logs.shift();
    const el = this.root?.querySelector('[data-battle-log]');
    if (el) {
      el.innerHTML = this.logs
        .map((entry) => `<p class="log-${entry.kind}">${entry.html}</p>`)
        .join('');
    }
    this.onLog?.(html, kind);
  }

  showVictory() {
    if (!this.root) return;
    const winner = this.replay.result?.winner;
    const draw = !winner || winner === 'draw';
    const allyWin = winner === 'a';
    const winnerName = allyWin ? this.viewer?.name || '你的草坪' : this.opponent?.name || '对手';
    const roundLabel = this.state?.room?.roundLabel || '';
    const banner = document.createElement('div');
    banner.className = `battle-victory-banner ${draw ? 'is-draw' : allyWin ? 'is-ally-win' : 'is-enemy-win'}`;
    const title = draw ? 'DRAW' : allyWin ? (this.isPve ? '清剿完成' : 'VICTORY') : this.isPve ? '野怪胜利' : 'DEFEAT';
    const subtitle = draw
      ? '本回合未分胜负'
      : allyWin
        ? this.isPve
          ? '僵尸潮退去，草坪仍在'
          : `${winnerName} · 草坪守住`
        : this.isPve
          ? '草坪暂时失守'
          : `${winnerName} 获胜`;
    banner.innerHTML = `
      <span>ROUND ${esc(roundLabel)}</span>
      <b>${title}</b>
      <em>${esc(subtitle)}</em>
    `;
    this.root.querySelectorAll('.battle-skill-callout, .battle-skill-beam').forEach((el) => el.remove());
    this.root.querySelectorAll('.battle-unit.is-casting').forEach((el) => el.classList.remove('is-casting'));
    this.root.appendChild(banner);
    requestAnimationFrame(() => banner.classList.add('is-show'));

    if (!draw) {
      let index = 0;
      for (const unit of this.units) {
        if (unit.team !== winner) continue;
        const elData = this.unitEls.get(unit.uid);
        if (!elData || elData.el.classList.contains('is-dead')) continue;
        elData.el.classList.remove('is-walking', 'is-casting');
        elData.el.classList.add('is-victory');
        elData.el.style.setProperty('--victory-delay', `${Math.min(0.36, index * 0.055)}s`);
        const x = elData.lastX ?? 3.5;
        const y = elData.lastY ?? 4;
        this.spawnRing(x, y, 48, '#f4d58c', 850);
        this.spawnSparkle(x, y, '#ffe8a7', 6);
        index += 1;
      }
      this.spawnVictoryConfetti();
      this.root.classList.add('is-victory-moment');
      if (allyWin) this.sound?.victory?.();
      else this.sound?.defeat?.();
    }

    this.victoryTimer = setTimeout(() => {
      banner.classList.remove('is-show');
      this.root?.classList.remove('is-victory-moment');
      setTimeout(() => banner.remove(), 300);
    }, 1900);
  }

  spawnVictoryConfetti() {
    if (!this.effectsLayer) return;
    const colors = ['#f4d58c', '#bce88d', '#fff1c4', '#e7b95f'];
    for (let i = 0; i < 26; i += 1) {
      const el = document.createElement('i');
      el.className = 'battle-confetti';
      el.style.left = `${8 + Math.random() * 84}%`;
      el.style.top = `${8 + Math.random() * 26}%`;
      el.style.setProperty('--confetti-color', colors[i % colors.length]);
      el.style.setProperty('--confetti-x', `${(Math.random() - 0.5) * 70}px`);
      el.style.setProperty('--confetti-delay', `${Math.random() * 0.35}s`);
      el.style.setProperty('--confetti-rot', `${Math.round(Math.random() * 360)}deg`);
      this.effectsLayer.appendChild(el);
      setTimeout(() => el.remove(), 1900);
    }
  }

  showCombatStats(done) {
    if (!this.root) {
      done();
      return;
    }
    const yourUnits = this.units.filter((unit) => unit.team === 'a').sort((a, b) => (b.damageDone || 0) - (a.damageDone || 0));
    const enemyUnits = this.units.filter((unit) => unit.team === 'b').sort((a, b) => (b.damageDone || 0) - (a.damageDone || 0));
    const rows = (units) => units.map((unit) => `
      <div class="combat-stat-row">
        <span class="combat-stat-art">${unitArt(unit.unitId)}</span>
        <span class="combat-stat-name"><b>${esc(unit.name)}</b><small>${'★'.repeat(unit.star)}</small></span>
        <span class="combat-stat-damage"><small>输出</small><b>${Math.round(unit.damageDone || 0)}</b></span>
        <span class="combat-stat-taken"><small>抗伤</small><b>${Math.round(unit.damageTaken || 0)}</b></span>
      </div>
    `).join('');
    const overlay = document.createElement('div');
    overlay.className = 'battle-stats-overlay';
    overlay.innerHTML = `
      <div class="battle-stats-card">
        <div class="battle-stats-head">
          <div><small>ROUND RECAP · 5 SEC</small><b>本回合输出与抗伤</b></div>
          <span class="battle-stats-countdown">5</span>
        </div>
        <div class="battle-stats-columns">
          <section><h4>你的弈子</h4>${rows(yourUnits) || '<p class="battle-stats-empty">没有记录</p>'}</section>
          <section><h4>对手弈子</h4>${rows(enemyUnits) || '<p class="battle-stats-empty">没有记录</p>'}</section>
        </div>
        <button class="battle-stats-skip" type="button">跳过统计，查看结算</button>
      </div>
    `;
    this.root.appendChild(overlay);
    let remain = 5;
    let finished = false;
    const countdown = overlay.querySelector('.battle-stats-countdown');
    const finish = () => {
      if (finished) return;
      if (!overlay.isConnected) return;
      finished = true;
      if (this.statsTimer) clearInterval(this.statsTimer);
      this.statsTimer = null;
      overlay.classList.add('is-leaving');
      setTimeout(() => {
        overlay.remove();
        done();
      }, 220);
    };
    overlay.querySelector('.battle-stats-skip')?.addEventListener('click', finish);
    this.statsTimer = setInterval(() => {
      remain -= 1;
      if (countdown) countdown.textContent = String(Math.max(0, remain));
      if (remain <= 0) finish();
    }, 1000);
  }

  showResult() {
    this.resultShown = true;
    const result = this.result || {};
    const win = Boolean(result.won);
    const draw = Boolean(result.draw);
    const card = this.root?.querySelector('[data-battle-result]');
    if (!card) return;
    const isPve = this.isPve;
    const reason = isPve
      ? win
        ? '僵尸潮被清理干净了，阶段战利品已到手。'
        : draw
          ? '僵尸潮暂时退去，没有园丁受到伤害。'
          : '僵尸冲破了防线，但野怪回合不会损失生命。'
      : result.reason === 'timeout'
        ? '时间耗尽，根据剩余生命值判定胜负。'
        : result.reason === 'even'
          ? '双方同时倒下，平局。'
          : win
            ? '对手的草坪被清理干净了。'
            : '你的弈子全部倒下了。';
    const reward = result.reward || {};
    const lootItems = (reward.items || [])
      .map((id) => `<span class="result-loot-item" title="${esc(ITEM_BY_ID[id]?.name || '装备')}">${itemArt(id)}</span>`)
      .join('');
    const lootNames = (reward.items || [])
      .map((id) => ITEM_BY_ID[id]?.name)
      .filter(Boolean)
      .join(' · ');
    const rewardHTML = isPve
      ? `<div class="result-loot">
          <span class="loot-label">战利品</span>
          <span class="loot-item"><i class="tiny-sun"></i>+${reward.gold || 0} 阳光</span>
          <span class="loot-item">+${reward.xp || 0} 经验</span>
          ${reward.freeRerolls ? `<span class="loot-item">×${reward.freeRerolls} 免费刷新</span>` : ''}
          ${lootItems ? `<span class="result-loot-items">${lootItems}</span>` : ''}
          ${lootNames ? `<em class="result-loot-names">${esc(lootNames)}</em>` : ''}
          ${reward.removers ? `<span class="result-remover">${removerArt()} 拆卸器 ×${reward.removers}</span>` : ''}
        </div>`
      : `<div class="result-damage">
          ${
            win
              ? '<span class="result-dmg-win">草坪守住了</span>'
              : draw
                ? '<span class="result-dmg-draw">没有人失去生命</span>'
                : `<span class="result-dmg-loss">-${result.predictedDamage || 0} 生命</span>`
          }
        </div>`;
    card.hidden = false;
    card.className = `battle-result-card ${win ? 'is-win' : draw ? 'is-draw' : 'is-loss'} ${isPve ? 'is-pve-result' : ''}`;
    card.innerHTML = `
      <div class="result-rays"></div>
      <span class="result-kicker">${isPve ? (win ? 'WAVE CLEARED' : draw ? 'WAVE RETREATED' : 'WAVE ESCAPED') : win ? 'VICTORY' : draw ? 'DRAW' : 'DEFEAT'}</span>
      <h2>${isPve ? (win ? '清剿成功' : draw ? '野怪撤退' : '清剿失败') : win ? '胜利' : draw ? '平局' : '败北'}</h2>
      <p>${reason}</p>
      ${rewardHTML}
      <div class="result-next">${isPve ? (win ? '阶段战利品已收入囊中。' : '虽然没清完，但不会损失生命。') : win ? '继续采撷阳光，准备下一轮。' : '修整草坪，下一回合还有机会。'}</div>
      <div class="result-countdown">即将进入下一回合…</div>
    `;
    if (win) this.sound?.victory?.();
    else if (!draw) this.sound?.defeat?.();
  }

  destroy() {
    this.dead = true;
    if (this.statsTimer) clearInterval(this.statsTimer);
    this.statsTimer = null;
    if (this.statsDelayTimer) clearTimeout(this.statsDelayTimer);
    this.statsDelayTimer = null;
    if (this.victoryTimer) clearTimeout(this.victoryTimer);
    this.victoryTimer = null;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    if (this.root?.parentElement) this.root.parentElement.innerHTML = '';
  }
}
