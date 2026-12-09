// v3.1 戦闘演出: 自動光撃・追撃・処刑・弱点看破・会心段階・攻撃の進化・ひび割れ・敵の装飾・深宇宙の背景・負荷調整
import { TIER_COLORS, TIER_NAMES } from './data.js';
import { BOSS_KINDS } from './world.js';
import { ART_MAP } from './sats.js';
import { fmt, seeded, clamp } from './util.js';

const TAU = Math.PI * 2;
const rgbCache = new Map();
function rgb(hex) {
  let v = rgbCache.get(hex);
  if (v) return v;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  v = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  rgbCache.set(hex, v);
  return v;
}
const tierRgb = (t) => (t ? rgb(TIER_COLORS[Math.min(t, 6)]) : '170,245,255');
const AS_RGB = '255,232,160';      // 自動光撃の色 (淡い金)
const CHASE_RGB = '255,128,236';   // 追撃の色 (桃紫)
const STAGE_NAMES = ['火花', '光線', 'プリズム光線', '流星', '時空の裂け目', '黒き穴', '次元崩壊'];

export const RenderFX = {
  // ───── 負荷と演出量 ─────
  pk() { return (this.fxk ? this.fxk() : 1) * (this.particleK || 1) * (this.dynK || 1); },
  /** 実際の描画時間から演出量を自動で下げる (発熱・電池対策) */
  measureLoad(ms) {
    this.loadMs = this.loadMs == null ? ms : this.loadMs * 0.94 + ms * 0.06;
    this.dynT = (this.dynT || 0) + 1;
    if (this.dynT < 20) return;
    this.dynT = 0;
    if (!this.dynQ) { this.dynK = 1; return; }
    const k = this.dynK || 1;
    if (this.loadMs > 11) this.dynK = Math.max(0.35, k - 0.08);
    else if (this.loadMs < 6) this.dynK = Math.min(1, k + 0.04);
  },
  /** 攻撃の進化段階 (0 火花 → 6 次元崩壊)。強化と輪廻の進み具合で決まる */
  powerStage() {
    if (this._psT > this.time) return this._ps;
    this._psT = this.time + 1.5;
    const g = this.g, m = g.meta, r = g.run;
    const tl = r ? r.up.tap || 0 : 0;
    let lay = 0;
    for (let k = 1; k <= 5; k++) if (m.L && m.L[k] && m.L[k].total && !m.L[k].total.zero) lay = k;
    let s = 0;
    if (tl >= 30) s = 1;
    if (tl >= 150 || lay >= 1) s = Math.max(s, 2);
    if (tl >= 600 || lay >= 2) s = Math.max(s, 3);
    if (lay >= 3) s = 4;
    if (lay >= 4) s = 5;
    if ((m.universe || 0) >= 1 || lay >= 5) s = 6;
    this._ps = s;
    return s;
  },
  stageName(s) { return STAGE_NAMES[s] || ''; },

  // ───── 命中 ─────
  onHit(h) {
    const v = this.vis, k = h.kind, t = Math.min(h.tier || 0, 10);
    const strong = k === 'tap' || k === 'double' || k === 'thunder' || k === 'shatter' || k === 'flare' || k === 'chain' || k === 'chase';
    if (v) {
      if (strong) { v.flash = Math.min(1, v.flash + 0.45 + t * 0.15); v.kick = Math.min(1, v.kick + 0.55 + t * 0.2); }
      else if (k === 'auto' || k === 'autotap') { v.flash = Math.min(0.5, v.flash + 0.12); v.kick = Math.min(0.4, v.kick + 0.12); }
    }
    const [x, y] = this.hitPoint();
    const r = this.g.run;
    if (k === 'tap' || k === 'double') this.tapStrike(x, y, t, k === 'double');
    else if (k === 'autotap') this.autoNeedle(x, y, t);
    else if (k === 'chase') this.chaseArc(x, y, t);
    if (t >= 2 && (k === 'tap' || k === 'autotap' || k === 'chase' || k === 'double')) this.critFx(x, y, t, k);
    if (r && r.wpOn > 0 && (k === 'tap' || k === 'autotap') && this.wp) this.add({ k: 'glow', x: this.wp.x, y: this.wp.y, size: 60, col: 'rgb(255,150,80)', life: 0.15 });
    this.damageNumber(h, x, y);
  },
  /** 手動の光撃: 進化段階で見た目が変わる */
  tapStrike(x, y, t, dbl) {
    const ps = this.powerStage(), pk = this.pk();
    const tc = tierRgb(t);
    const col = `rgb(${tc})`;
    const x0 = this.cx + (dbl ? (Math.random() - 0.5) * 30 : 0), y0 = this.cy - 12;
    const w = (ps >= 1 ? 4 : 3) + t * 2.5 + ps * 0.8;
    this.beams.push({ x0, y0, x1: x, y1: y, life: 0.12 + t * 0.03, max: 0.12 + t * 0.03, w, col: t ? tc : (ps >= 1 ? '150,235,255' : '160,240,255') });
    if (ps >= 2 && !dbl) {
      // プリズム光線: 色の分かれた細い光が並走する
      const nx = -(y - y0), ny = x - x0, l = Math.hypot(nx, ny) || 1;
      for (const [s, c] of [[1, '255,110,230'], [-1, '110,255,240']]) {
        const o = s * (3 + t);
        this.beams.push({ x0: x0 + nx / l * o, y0: y0 + ny / l * o, x1: x + nx / l * o * 0.3, y1: y + ny / l * o * 0.3, life: 0.1, max: 0.1, w: 1.4 + t * 0.4, col: c });
      }
    }
    if (ps >= 1) this.add({ k: 'glow', x: x0, y: y0, size: 40 + t * 12, col: 'rgb(200,245,255)', life: 0.1 });
    const ns = Math.round((4 + t * 4) * pk);
    for (let i = 0; i < ns; i++) {
      const a = Math.random() * TAU, sp = 120 + Math.random() * (260 + t * 160);
      this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0, len: 0.035, col, life: 0.2 + Math.random() * 0.25, w: 1.5 + t * 0.6 });
    }
    this.add({ k: 'glow', x, y, size: 50 + t * 50, col, life: 0.14 + t * 0.04 });
    if (ps >= 2 || t >= 1) this.add({ k: 'ring', x, y, r: 8, vr: 200 + t * 160 + ps * 30, w: 2 + t, col, life: 0.26 + t * 0.06 });
    if (t >= 1) this.addShake(2 + t * 2.5);
    // 流星 (段階3以上): 会心の時に空から星が落ちる
    if (ps >= 3 && t >= 1 && this.time - (this._metT || 0) > 0.22) {
      this._metT = this.time;
      this.meteor(x, y, t);
    }
    if (t >= 3) this.hitstop = Math.max(this.hitstop, 0.04 + 0.015 * (t - 3));
  },
  meteor(x, y, t) {
    const sx = x + this.W * (0.35 + Math.random() * 0.25) * (Math.random() < 0.5 ? -1 : 1), sy = -30;
    const tt = 0.16;
    this.add({ k: 'meteor', x: sx, y: sy, x1: x, y1: y, life: tt, col: tierRgb(Math.max(1, t)) });
    this.timers.push({ t: tt, fn: () => {
      this.add({ k: 'glow', x, y, size: 120 + t * 30, col: 'rgb(255,236,170)', life: 0.25 });
      this.add({ k: 'ring', x, y, r: 6, vr: 320, w: 4, col: 'rgb(255,240,190)', life: 0.3 });
    } });
  },
  /** 自動光撃: 核の光輪から細い光の針が飛ぶ */
  autoNeedle(x, y, t) {
    const [ox, oy] = this.haloNode(this.haloIdx = (this.haloIdx || 0) + 1);
    this.beams.push({ x0: ox, y0: oy, x1: x, y1: y, life: 0.08 + t * 0.02, max: 0.08 + t * 0.02, w: 1.6 + t * 0.6, col: t ? tierRgb(t) : AS_RGB });
    if (this.pk() > 0.5 || t) this.add({ k: 'glow', x, y, size: 26 + t * 18, col: `rgb(${t ? tierRgb(t) : AS_RGB})`, life: 0.1 });
  },
  /** 自動光撃の連射をまとめて描く (毎秒十数回以上の時) */
  onVolley({ n, tier }) {
    this._volleyN = n;
    const m = Math.max(1, Math.min(Math.round(2 + Math.log2(n)), Math.round(9 * this.pk())));
    for (let i = 0; i < m; i++) {
      const [x, y] = this.hitPoint();
      const [ox, oy] = this.haloNode(this.haloIdx = (this.haloIdx || 0) + 1);
      this.beams.push({ x0: ox, y0: oy, x1: x, y1: y, life: 0.1, max: 0.1, w: 1.4, col: AS_RGB });
      if (i < 3) this.add({ k: 'glow', x, y, size: 30, col: `rgb(${AS_RGB})`, life: 0.12 });
    }
    if (this.vis) this.vis.kick = Math.min(0.5, this.vis.kick + 0.2);
  },
  /** 追撃: 画面の端から弧を描いて飛ぶ彗星 */
  chaseArc(x, y, t) {
    const side = Math.random() < 0.5 ? -1 : 1;
    const sx = this.W / 2 + side * this.W * 0.55, sy = this.ey + (Math.random() - 0.3) * this.H * 0.3;
    const mx = (sx + x) / 2, my = Math.min(sy, y) - 80 - Math.random() * 60;
    this.add({ k: 'arc', x: sx, y: sy, mx, my, x1: x, y1: y, life: 0.2, col: t ? tierRgb(t) : CHASE_RGB, w: 3 + t });
    this.timers.push({ t: 0.12, fn: () => {
      this.add({ k: 'glow', x, y, size: 70 + t * 30, col: `rgb(${CHASE_RGB})`, life: 0.18 });
      this.add({ k: 'ring', x, y, r: 6, vr: 240, w: 2.5, col: `rgb(${CHASE_RGB})`, life: 0.25 });
    } });
  },
  onChase() {},
  /** 会心段階ごとの特別演出 (超・極・神…) */
  critFx(x, y, t, kind) {
    // 自動光撃の会心は間引く (同じ段階以下が続く場合)
    if (kind === 'autotap' || kind === 'double') {
      if (this.time - (this._cfxT || -9) < 0.3 && t <= (this._cfxTier || 0)) return;
    }
    this._cfxT = this.time; this._cfxTier = t;
    const ps = this.powerStage(), pk = this.pk();
    const tc = tierRgb(t), col = `rgb(${tc})`;
    // 超会心: 十字の光芒
    this.add({ k: 'flare', x, y, size: 70 + t * 30, rot: Math.random() * 0.6, col: tc, life: 0.28 + t * 0.03 });
    this.doFlash(0.1 + t * 0.05, t >= 4 ? tc : '255,255,255');
    this.radial(x, y, Math.min(t, 6));
    if (t >= 3) {
      // 極会心: 敵を横切る斬光と二重の衝撃波
      this.add({ k: 'slash', x, y, ang: (Math.random() - 0.5) * 0.7, len: this.W * 1.1, col: tc, life: 0.3, w: 5 + t });
      this.add({ k: 'ring', x, y, r: 20, vr: 520, w: 6, col, life: 0.4 });
      this.addShake(6 + t * 2);
    }
    if (t >= 4) {
      // 神会心: 天から虹の光柱
      this.add({ k: 'pillar', x, y, w: 46 + t * 8, col: tc, life: 0.55, rainbow: true });
      const n = Math.round(14 * pk);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, sp = 200 + Math.random() * 500, s = 3 + Math.random() * 6;
        this.add({ k: 'shard', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 260, rot: 0, vr: (Math.random() - 0.5) * 20, poly: [[0, -s], [s * 0.6, s], [-s * 0.6, s * 0.5]], col: `hsl(${Math.random() * 360},90%,75%)`, life: 0.6 });
      }
      this.hitstop = Math.max(this.hitstop, 0.06);
    }
    // 攻撃の進化: 段階4 裂け目 / 段階5 黒き穴 / 段階6 次元崩壊
    if (ps >= 4 && t >= 3 && this.time - (this._riftT || -9) > 0.5) {
      this._riftT = this.time;
      this.add({ k: 'rift', x, y, ang: Math.random() * Math.PI, len: Math.max(this.W, this.H) * 0.9, seed: Math.random(), life: 0.6 });
    }
    if (ps >= 5 && t >= 4 && this.time - (this._holeT || -9) > 0.9) {
      this._holeT = this.time;
      this.add({ k: 'hole', x, y, size: 50 + t * 10, life: 0.8 });
    }
    if (ps >= 6 && t >= 5 && this.time - (this._colT || -9) > 1.2) {
      this._colT = this.time;
      this.add({ k: 'collapse', x, y, seed: Math.random(), life: 0.9 });
      this.addShake(14);
    }
  },
  onExecute() {
    const x = this.ex, y = this.ey + this.bob();
    const R = this.vis ? this.vis.R : 60;
    this.add({ k: 'xslash', x, y, size: R * 1.6, life: 0.45 });
    this.add({ k: 'glow', x, y, size: R * 4, col: 'rgb(255,60,90)', life: 0.35 });
    this.addShake(9);
    this.hitstop = Math.max(this.hitstop, 0.07);
    if (this.dmgMode !== 'none') this.num(x, y - R * 0.2, '処刑', { col: '#ff4d6d', size: 26, life: 0.9, tier: 2 });
  },
  onWeakPoint({ dur }) {
    const R = this.vis ? this.vis.R : 60;
    const a = Math.random() * TAU, d = R * (0.15 + Math.random() * 0.25);
    this.wp = { ox: Math.cos(a) * d, oy: Math.sin(a) * d * 0.8, t: 0, dur, x: this.ex, y: this.ey };
    if (this.dmgMode !== 'none') this.num(this.ex, this.ey - R * 0.9, '弱点!', { col: '#ffae5c', size: 20, life: 1, tier: 1 });
  },
  onMilestone() {
    const x = this.cx, y = this.cy;
    this.add({ k: 'ring', x, y, r: 10, vr: 380, w: 5, col: 'rgb(255,214,90)', life: 0.5 });
    this.add({ k: 'glow', x, y, size: 160, col: 'rgb(255,220,120)', life: 0.4 });
  },

  // ───── 自動光撃の光輪 ─────
  haloNode(i) {
    const n = this._haloN || 4;
    const a = (this._haloA || 0) + ((i % n) / n) * TAU;
    return [this.cx + Math.cos(a) * 30, this.cy - 4 + Math.sin(a) * 11];
  },
  drawAsHalo(dt) {
    const g = this.g;
    const rate = g.asRate ? g.asRate() : 0;
    if (rate <= 0) { this._haloN = 0; return; }
    const n = Math.min(8, 2 + Math.floor(Math.sqrt(rate)));
    this._haloN = n;
    this._haloA = (this._haloA || 0) + dt * Math.min(7, 1 + rate * 0.06);
    const c = this.ctx;
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = `rgba(${AS_RGB},0.35)`;
    c.lineWidth = 1;
    c.beginPath(); c.ellipse(this.cx, this.cy - 4, 30, 11, 0, 0, TAU); c.stroke();
    for (let i = 0; i < n; i++) {
      const [x, y] = this.haloNode(i);
      this.drawGlow(x, y, 16, `rgb(${AS_RGB})`, 0.8);
      c.fillStyle = '#fff8e0';
      c.fillRect(x - 1, y - 1, 2, 2);
    }
    c.globalCompositeOperation = 'source-over';
  },

  // ───── 追加のパーティクル ─────
  drawPartX(p, k) {
    const c = this.ctx;
    switch (p.k) {
      case 'flare': {
        const s = p.size * (0.6 + k * 0.8), a = 1 - k;
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot + k * 0.4);
        c.strokeStyle = `rgba(${p.col},${a})`; c.lineCap = 'round';
        for (let i = 0; i < 4; i++) {
          c.lineWidth = i % 2 ? 1.5 : 3;
          const l = i % 2 ? s * 0.55 : s;
          c.rotate(Math.PI / 4);
          c.beginPath(); c.moveTo(-l, 0); c.lineTo(l, 0); c.stroke();
        }
        c.restore();
        this.drawGlow(p.x, p.y, s * 0.7, `rgb(${p.col})`, a);
        break;
      }
      case 'slash': {
        const a = 1 - k, l = p.len * (0.4 + Math.min(1, k * 4) * 0.6);
        const dx = Math.cos(p.ang) * l / 2, dy = Math.sin(p.ang) * l / 2;
        c.lineCap = 'round';
        c.strokeStyle = `rgba(${p.col},${a * 0.45})`; c.lineWidth = p.w * 3 * (1 - k * 0.5);
        c.beginPath(); c.moveTo(p.x - dx, p.y - dy); c.lineTo(p.x + dx, p.y + dy); c.stroke();
        c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = Math.max(1, p.w * 0.5 * (1 - k));
        c.beginPath(); c.moveTo(p.x - dx, p.y - dy); c.lineTo(p.x + dx, p.y + dy); c.stroke();
        break;
      }
      case 'pillar': {
        const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        const w = p.w * (1 - k * 0.6);
        const gr = c.createLinearGradient(p.x - w, 0, p.x + w, 0);
        const hue = (this.time * 300) % 360;
        gr.addColorStop(0, 'rgba(0,0,0,0)');
        gr.addColorStop(0.5, p.rainbow ? `hsla(${hue},100%,75%,${a * 0.7})` : `rgba(${p.col},${a * 0.7})`);
        gr.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gr; c.fillRect(p.x - w, -10, w * 2, p.y + 10);
        c.fillStyle = `rgba(255,255,255,${a * 0.8})`; c.fillRect(p.x - w * 0.08, -10, w * 0.16, p.y + 10);
        break;
      }
      case 'meteor': {
        const e = Math.min(1, k);
        const x = p.x + (p.x1 - p.x) * e, y = p.y + (p.y1 - p.y) * e;
        const tx = x - (p.x1 - p.x) * 0.25, ty = y - (p.y1 - p.y) * 0.25;
        const gr = c.createLinearGradient(tx, ty, x, y);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(${p.col},0.9)`);
        c.strokeStyle = gr; c.lineWidth = 6; c.lineCap = 'round';
        c.beginPath(); c.moveTo(tx, ty); c.lineTo(x, y); c.stroke();
        this.drawGlow(x, y, 46, 'rgb(255,245,210)', 1);
        break;
      }
      case 'arc': {
        // 2次ベジェの軌跡 (頭は進み、尾は遅れて消える)
        const h = Math.min(1, k * 1.6), tl = Math.max(0, k * 1.6 - 0.45);
        const pt = (u) => { const v = 1 - u; return [v * v * p.x + 2 * v * u * p.mx + u * u * p.x1, v * v * p.y + 2 * v * u * p.my + u * u * p.y1]; };
        c.lineCap = 'round';
        c.strokeStyle = `rgba(${p.col},${0.85 * (1 - k * 0.5)})`; c.lineWidth = p.w;
        c.beginPath();
        for (let i = 0; i <= 8; i++) { const [x, y] = pt(tl + (h - tl) * (i / 8)); i ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke();
        const [hx, hy] = pt(h);
        this.drawGlow(hx, hy, 30 + p.w * 4, `rgb(${p.col})`, 1 - k * 0.5);
        break;
      }
      case 'rift': {
        const a = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
        const rng = seeded(p.seed);
        const dx = Math.cos(p.ang), dy = Math.sin(p.ang);
        const L = p.len * Math.min(1, k * 5);
        c.lineJoin = 'miter';
        const path = () => {
          c.beginPath();
          for (let i = 0; i <= 12; i++) {
            const u = (i / 12 - 0.5) * L, j = (rng() - 0.5) * 18;
            const x = p.x + dx * u - dy * j, y = p.y + dy * u + dx * j;
            i ? c.lineTo(x, y) : c.moveTo(x, y);
          }
        };
        c.strokeStyle = `rgba(190,120,255,${a * 0.5})`; c.lineWidth = 10; path(); c.stroke();
        c.globalCompositeOperation = 'source-over';
        c.strokeStyle = `rgba(6,0,16,${a})`; c.lineWidth = 4; path(); c.stroke();
        c.globalCompositeOperation = 'lighter';
        break;
      }
      case 'hole': {
        const grow = k < 0.25 ? k / 0.25 : k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
        const s = p.size * grow;
        c.save(); c.translate(p.x, p.y); c.rotate(this.time * 3);
        c.strokeStyle = `rgba(255,190,120,${0.7 * grow})`; c.lineWidth = 3;
        c.beginPath(); c.ellipse(0, 0, s * 1.6, s * 0.5, 0, 0, TAU); c.stroke();
        c.restore();
        this.drawGlow(p.x, p.y, s * 3.5, 'rgb(170,110,255)', 0.6 * grow);
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = `rgba(0,0,0,${0.9 * grow})`;
        c.beginPath(); c.arc(p.x, p.y, s * 0.55, 0, TAU); c.fill();
        c.globalCompositeOperation = 'lighter';
        c.strokeStyle = `rgba(255,230,200,${0.9 * grow})`; c.lineWidth = 1.5;
        c.beginPath(); c.arc(p.x, p.y, s * 0.58, 0, TAU); c.stroke();
        break;
      }
      case 'collapse': {
        // 画面がガラスのように割れる (次元崩壊)
        const a = k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9;
        const rng = seeded(p.seed);
        c.strokeStyle = `rgba(255,255,255,${a * 0.85})`; c.lineWidth = 1.4;
        c.beginPath();
        for (let i = 0; i < 9; i++) {
          let x = p.x, y = p.y;
          const ang = (i / 9) * TAU + rng() * 0.5;
          c.moveTo(x, y);
          for (let j = 0; j < 5; j++) {
            const l = 30 + rng() * 70;
            x += Math.cos(ang + (rng() - 0.5) * 0.8) * l; y += Math.sin(ang + (rng() - 0.5) * 0.8) * l;
            c.lineTo(x, y);
          }
        }
        c.stroke();
        this.drawGlow(p.x, p.y, 200, 'rgb(230,220,255)', a * 0.6);
        break;
      }
      case 'xslash': {
        const a = 1 - k, s = p.size * (0.5 + Math.min(1, k * 5) * 0.5);
        c.lineCap = 'round';
        for (const [sx, sy] of [[1, 1], [1, -1]]) {
          c.strokeStyle = `rgba(255,40,80,${a * 0.6})`; c.lineWidth = 14 * a + 2;
          c.beginPath(); c.moveTo(p.x - s * sx, p.y - s * sy); c.lineTo(p.x + s * sx, p.y + s * sy); c.stroke();
          c.strokeStyle = `rgba(255,255,255,${a})`; c.lineWidth = 3 * a + 1;
          c.beginPath(); c.moveTo(p.x - s * sx, p.y - s * sy); c.lineTo(p.x + s * sx, p.y + s * sy); c.stroke();
        }
        break;
      }
      case 'cutin': {
        // 必殺技名の帯 (画面中央を横切る)
        const a = k < 0.12 ? k / 0.12 : k > 0.8 ? 1 - (k - 0.8) / 0.2 : 1;
        const y = this.H * 0.36;
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = a;
        const gr = c.createLinearGradient(0, y - 30, 0, y + 30);
        gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.5, 'rgba(6,4,20,0.78)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = gr; c.fillRect(0, y - 34, this.W, 68);
        c.fillStyle = `rgba(${p.col},0.9)`;
        c.fillRect(0, y - 24, this.W, 1.5); c.fillRect(0, y + 23, this.W, 1.5);
        const off = (1 - Math.min(1, k * 6)) * 60 - k * 18;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.font = '900 26px -apple-system, "Hiragino Sans", sans-serif';
        c.lineWidth = 5; c.strokeStyle = 'rgba(0,0,0,0.6)';
        c.strokeText(p.text, this.W / 2 + off, y);
        c.fillStyle = '#ffffff'; c.fillText(p.text, this.W / 2 + off, y);
        c.font = '800 10px -apple-system, sans-serif';
        c.fillStyle = `rgba(${p.col},0.95)`;
        c.fillText(p.sub || 'ART', this.W / 2 + off * 1.6, y - 16);
        c.globalAlpha = 1;
        c.globalCompositeOperation = 'lighter';
        break;
      }
      case 'swirl': {
        // 渦 (重力・虚無): 粒が中心へ吸い込まれる
        const a = 1 - k;
        for (let i = 0; i < p.n; i++) {
          const ang = p.a0 + i * 2.399 + k * 6, d = p.r * (1 - k) * (0.4 + (i % 5) * 0.15);
          this.drawGlow(p.x + Math.cos(ang) * d, p.y + Math.sin(ang) * d * 0.7, 10, `rgb(${p.col})`, a);
        }
        break;
      }
      case 'clock': {
        // 時間停止: 時計の針と目盛り
        const a = k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85;
        const R = p.r;
        c.strokeStyle = `rgba(${p.col},${a * 0.8})`; c.lineWidth = 2;
        c.beginPath(); c.arc(p.x, p.y, R, 0, TAU); c.stroke();
        c.beginPath();
        for (let i = 0; i < 12; i++) { const an = i * TAU / 12; c.moveTo(p.x + Math.cos(an) * R * 0.86, p.y + Math.sin(an) * R * 0.86); c.lineTo(p.x + Math.cos(an) * R, p.y + Math.sin(an) * R); }
        c.stroke();
        const h1 = -Math.PI / 2 + k * (p.rev ? -TAU : TAU) * 0.25;
        c.lineWidth = 4;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + Math.cos(h1) * R * 0.75, p.y + Math.sin(h1) * R * 0.75); c.stroke();
        c.lineWidth = 2.5;
        c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + Math.cos(h1 * 3) * R * 0.5, p.y + Math.sin(h1 * 3) * R * 0.5); c.stroke();
        break;
      }
    }
  },

  // ───── 敵の装飾 (光輪・翼・魔法陣・浮遊する武器) ─────
  drawEnemyDecor(front) {
    const v = this.vis, r = this.g.run;
    if (!v || v.dead || !r || !r.enemy || r.enemy !== v.e) return;
    const e = v.e, c = this.ctx, R = v.R;
    const x = this.ex, y = this.ey + this.bob();
    const kind = e.ev === 'raid' ? 'raid' : e.kind;
    const col = kind && BOSS_KINDS[kind] ? rgb(BOSS_KINDS[kind].color) : e.type === 'boss' ? '255,120,150' : e.type === 'elite' ? '255,200,110' : null;
    const hi = this.quality !== 'low';
    if (!front) {
      c.globalCompositeOperation = 'lighter';
      if (e.type === 'boss' || e.sp || e.ev) {
        // 翼 (ゆっくり羽ばたく)
        const flap = Math.sin(this.time * 1.6) * 0.12;
        const wc = col || '255,150,190';
        for (const s of [-1, 1]) {
          for (let f = 0; f < (hi ? 4 : 2); f++) {
            const ang = s * (0.35 + f * 0.28 + flap);
            const len = R * (1.9 - f * 0.25);
            c.save(); c.translate(x + s * R * 0.4, y - R * 0.1); c.rotate(-Math.PI / 2 + ang + (s > 0 ? 0.8 : -0.8));
            const gr = c.createLinearGradient(0, 0, len, 0);
            gr.addColorStop(0, `rgba(${wc},0.35)`); gr.addColorStop(1, `rgba(${wc},0)`);
            c.fillStyle = gr;
            c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -R * 0.22, len, 0); c.quadraticCurveTo(len * 0.5, R * 0.08, 0, 0); c.fill();
            c.restore();
          }
        }
        // 足元の魔法陣
        c.save(); c.translate(x, y + R * 1.05); c.scale(1, 0.3); c.rotate(this.time * 0.4);
        c.strokeStyle = `rgba(${wc},0.5)`; c.lineWidth = 2;
        c.beginPath(); c.arc(0, 0, R * 1.4, 0, TAU); c.stroke();
        c.beginPath(); c.arc(0, 0, R * 1.15, 0, TAU); c.stroke();
        c.beginPath();
        for (let i = 0; i < 6; i++) { const a = i * TAU / 6; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R * 1.15, Math.sin(a) * R * 1.15); }
        c.closePath(); c.stroke();
        for (let i = 0; i < 24; i++) { const a = i * TAU / 24; c.fillStyle = `rgba(${wc},0.6)`; c.fillRect(Math.cos(a) * R * 1.27 - 2, Math.sin(a) * R * 1.27 - 2, 4, 4); }
        c.restore();
        // 重力のゆがみ (内側へ縮む輪)
        if (hi && this.bgAnim !== false) {
          const ph = (this.time * 0.5) % 1;
          c.strokeStyle = `rgba(${wc},${0.25 * (1 - ph)})`; c.lineWidth = 1.5;
          c.beginPath(); c.ellipse(x, y, R * (2.4 - ph * 1.2), R * (1.4 - ph * 0.7), 0, 0, TAU); c.stroke();
        }
        if (kind === 'genesis' || kind === 'myth') {
          // 多重の光輪
          for (let i = 0; i < 3; i++) {
            c.strokeStyle = kind === 'genesis' ? `hsla(${(this.time * 60 + i * 120) % 360},100%,75%,0.5)` : `rgba(${wc},0.45)`;
            c.lineWidth = 2;
            c.beginPath(); c.ellipse(x, y - R * (1.05 + i * 0.12), R * (0.55 - i * 0.1), R * 0.14, 0, 0, TAU); c.stroke();
          }
        }
      } else if (e.type === 'elite') {
        // 強敵: 光輪と2本の浮遊する刃
        c.strokeStyle = 'rgba(255,214,120,0.75)'; c.lineWidth = 2.5;
        c.beginPath(); c.ellipse(x, y - R * 1.08, R * 0.45, R * 0.12, 0, 0, TAU); c.stroke();
        this.drawGlow(x, y - R * 1.08, R * 0.9, 'rgb(255,210,110)', 0.35);
      }
      c.globalCompositeOperation = 'source-over';
      return;
    }
    // 前面: 浮遊する刃 (強敵・ボス)
    if ((e.type === 'elite' || e.type === 'boss') && hi) {
      const nb = e.type === 'boss' ? 4 : 2;
      for (let i = 0; i < nb; i++) {
        const a = this.time * 0.8 + i * TAU / nb;
        const bx = x + Math.cos(a) * R * 1.45, by = y + Math.sin(a) * R * 0.35 - R * 0.1;
        if (Math.sin(a) < 0) continue;
        c.save(); c.translate(bx, by); c.rotate(Math.cos(a) * 0.5);
        c.fillStyle = e.type === 'boss' ? `rgba(${col || '255,150,190'},0.9)` : 'rgba(255,220,140,0.9)';
        c.beginPath(); c.moveTo(0, -R * 0.32); c.lineTo(R * 0.06, 0); c.lineTo(0, R * 0.1); c.lineTo(-R * 0.06, 0); c.closePath(); c.fill();
        c.restore();
      }
    }
    // 弱点看破の照準
    if (this.wp && r.wpOn > 0) {
      const w = this.wp;
      w.x = x + w.ox; w.y = y + w.oy;
      const p = 1 + Math.sin(this.time * 10) * 0.08;
      c.save(); c.translate(w.x, w.y); c.rotate(this.time * 1.5);
      c.strokeStyle = 'rgba(255,160,80,0.95)'; c.lineWidth = 2;
      for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(0, 0, R * 0.26 * p, i * TAU / 4 + 0.2, i * TAU / 4 + 1.2); c.stroke(); }
      c.rotate(-this.time * 3);
      c.beginPath();
      for (let i = 0; i < 4; i++) { const a = i * TAU / 4; c.moveTo(Math.cos(a) * R * 0.08, Math.sin(a) * R * 0.08); c.lineTo(Math.cos(a) * R * 0.18, Math.sin(a) * R * 0.18); }
      c.stroke();
      c.restore();
      c.globalCompositeOperation = 'lighter';
      this.drawGlow(w.x, w.y, R * 0.7, 'rgb(255,150,70)', 0.45 + 0.2 * Math.sin(this.time * 10));
      c.globalCompositeOperation = 'source-over';
    } else if (this.wp && r.wpOn <= 0) this.wp = null;
  },
  /** HPが減るほど広がるひび (敵の座標系で描く) */
  drawCracks(v) {
    const e = v.e;
    if (!e || !e.maxHp || e.maxHp.zero) return;
    let ratio = 1;
    const d = e.hp.l - e.maxHp.l;
    ratio = d > -12 ? 10 ** d : 0;
    if (ratio > 0.85) return;
    if (!v.cracks) v.cracks = this.makeCracks(v);
    const c = this.ctx, R = v.R;
    c.lineCap = 'round'; c.lineJoin = 'round';
    const glow = `hsla(${v.golden ? 50 : v.hue},100%,85%,`;
    for (const cr of v.cracks) {
      if (ratio > cr.at) continue;
      const k = clamp((cr.at - ratio) / 0.12, 0, 1);
      c.strokeStyle = `rgba(10,6,20,${0.75 * k})`; c.lineWidth = Math.max(1.2, R * 0.025);
      c.beginPath();
      for (let i = 0; i < cr.pts.length; i++) { const p = cr.pts[i]; i ? c.lineTo(p[0] * R, p[1] * R) : c.moveTo(p[0] * R, p[1] * R); }
      c.stroke();
      c.globalCompositeOperation = 'lighter';
      c.strokeStyle = `${glow}${0.55 * k * (0.7 + 0.3 * Math.sin(this.time * 6 + cr.at * 20))})`; c.lineWidth = Math.max(0.8, R * 0.012);
      c.stroke();
      c.globalCompositeOperation = 'source-over';
    }
  },
  makeCracks(v) {
    const rng = seeded((v.e.seed || 1) * 7.31 + 0.5);
    const out = [];
    const ats = [0.8, 0.62, 0.48, 0.35, 0.24, 0.15, 0.08, 0.03];
    for (const at of ats) {
      let a = rng() * TAU, x = (rng() - 0.5) * 0.2, y = (rng() - 0.5) * 0.2;
      const pts = [[x, y]];
      for (let i = 0; i < 5; i++) {
        a += (rng() - 0.5) * 1.1;
        const l = 0.12 + rng() * 0.1;
        x += Math.cos(a) * l; y += Math.sin(a) * l;
        if (x * x + y * y > 0.72) break;
        pts.push([x, y]);
      }
      out.push({ at, pts });
    }
    return out;
  },

  // ───── 深宇宙の背景 (視差のある惑星・星雲のもや・漂う結晶) ─────
  buildDeep() {
    const hue = this.hue, hue2 = this.hue2;
    const key = `${hue}|${hue2}|${Math.round(this.W)}`;
    if (this._deepKey === key) return;
    this._deepKey = key;
    const rng = seeded(hue * 0.013 + hue2 * 0.0007 + 0.31);
    // 惑星
    const ps = Math.round(Math.min(this.W, this.H) * (0.22 + rng() * 0.12));
    const pc = document.createElement('canvas');
    pc.width = pc.height = ps * 2;
    const x = pc.getContext('2d');
    const R = ps * 0.62, o = ps;
    const ph = (hue2 + 40 + rng() * 80) % 360;
    const gr = x.createRadialGradient(o - R * 0.35, o - R * 0.35, R * 0.1, o, o, R);
    gr.addColorStop(0, `hsl(${ph},55%,62%)`); gr.addColorStop(0.6, `hsl(${ph},50%,32%)`); gr.addColorStop(1, `hsl(${(ph + 20) % 360},60%,10%)`);
    x.fillStyle = gr; x.beginPath(); x.arc(o, o, R, 0, TAU); x.fill();
    // 縞模様
    x.save(); x.beginPath(); x.arc(o, o, R, 0, TAU); x.clip();
    for (let i = 0; i < 7; i++) {
      x.fillStyle = `hsla(${(ph + (rng() - 0.5) * 40 + 360) % 360},60%,${30 + rng() * 40}%,0.18)`;
      x.fillRect(o - R, o - R + (i / 7) * R * 2 + rng() * 6, R * 2, R * (0.08 + rng() * 0.12));
    }
    // 夜側の影
    const sh = x.createRadialGradient(o + R * 0.6, o + R * 0.5, R * 0.2, o + R * 0.3, o + R * 0.3, R * 1.4);
    sh.addColorStop(0, 'rgba(0,0,10,0.85)'); sh.addColorStop(1, 'rgba(0,0,10,0)');
    x.fillStyle = sh; x.fillRect(0, 0, ps * 2, ps * 2);
    x.restore();
    // 大気の縁
    x.strokeStyle = `hsla(${ph},90%,75%,0.35)`; x.lineWidth = Math.max(1, R * 0.03);
    x.beginPath(); x.arc(o, o, R, Math.PI * 0.9, Math.PI * 1.7); x.stroke();
    // 環
    if (rng() < 0.6) {
      x.save(); x.translate(o, o); x.rotate(-0.35); x.scale(1, 0.28);
      x.strokeStyle = `hsla(${(ph + 30) % 360},70%,75%,0.45)`; x.lineWidth = R * 0.08;
      x.beginPath(); x.arc(0, 0, R * 1.45, Math.PI * 0.05, Math.PI * 0.95); x.stroke();
      x.strokeStyle = `hsla(${(ph + 30) % 360},70%,85%,0.25)`; x.lineWidth = R * 0.04;
      x.beginPath(); x.arc(0, 0, R * 1.62, Math.PI * 0.05, Math.PI * 0.95); x.stroke();
      x.restore();
    }
    this.planet = { c: pc, s: ps * 2, x: rng() < 0.5 ? 0.18 : 0.82, y: 0.14 + rng() * 0.12, sp: 0.004 + rng() * 0.004 };
    // 星雲のもや (ゆっくり流れる)
    const ws = 160;
    this.wisps = [];
    for (let i = 0; i < 3; i++) {
      const wc = document.createElement('canvas');
      wc.width = wc.height = ws;
      const y2 = wc.getContext('2d');
      for (let j = 0; j < 6; j++) {
        const px = ws * (0.25 + rng() * 0.5), py = ws * (0.25 + rng() * 0.5), rr = ws * (0.15 + rng() * 0.25);
        const g2 = y2.createRadialGradient(px, py, 0, px, py, rr);
        const hh = j % 2 ? hue : hue2;
        g2.addColorStop(0, `hsla(${hh},85%,60%,0.22)`); g2.addColorStop(1, 'hsla(0,0%,0%,0)');
        y2.fillStyle = g2; y2.fillRect(0, 0, ws, ws);
      }
      this.wisps.push({ c: wc, x: rng(), y: 0.1 + rng() * 0.6, s: 1.6 + rng() * 1.6, vx: (rng() - 0.5) * 0.006, a: 0.5 + rng() * 0.4 });
    }
    // 漂う結晶
    this.debris = Array.from({ length: 7 }, () => ({ x: rng(), y: rng(), z: 0.3 + rng() * 0.7, r: rng() * TAU, vr: (rng() - 0.5) * 0.6, s: 3 + rng() * 5 }));
  },
  drawDeep(dt) {
    if (!this.planet) this.buildDeep();
    const c = this.ctx, W = this.W, H = this.H, anim = this.bgAnim !== false;
    const t = anim ? this.time : 0;
    const r = this.g.run;
    const boss = r && r.enemy && (r.enemy.type === 'boss');
    // 星雲のもや
    c.globalCompositeOperation = 'lighter';
    for (const w of this.wisps) {
      const s = Math.max(W, H) * 0.5 * w.s;
      const x = ((w.x + t * w.vx) % 1.4 + 1.4) % 1.4 * W - s * 0.3;
      c.globalAlpha = w.a * (0.8 + 0.2 * Math.sin(t * 0.3 + w.s));
      c.drawImage(w.c, x - s / 2, w.y * H - s / 2, s, s);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    // 惑星 (わずかに漂う)
    const p = this.planet;
    const px = p.x * W + Math.sin(t * p.sp * 10) * 10, py = p.y * H + Math.cos(t * p.sp * 7) * 4;
    const ps = p.s * (W < 400 ? 0.8 : 1);
    c.globalAlpha = 0.85;
    c.drawImage(p.c, px - ps / 2, py - ps / 2, ps, ps);
    c.globalAlpha = 1;
    // 漂う結晶 (中景)
    if (this.quality !== 'low') {
      c.fillStyle = `hsla(${this.hue},60%,70%,0.22)`;
      for (const d of this.debris) {
        if (anim) { d.y += dt * 0.006 * d.z; d.r += dt * d.vr; if (d.y > 1.05) { d.y = -0.05; d.x = Math.random(); } }
        const x = d.x * W, y = d.y * H, s = d.s * d.z;
        c.save(); c.translate(x, y); c.rotate(d.r);
        c.beginPath(); c.moveTo(0, -s * 1.6); c.lineTo(s, 0); c.lineTo(0, s * 1.6); c.lineTo(-s, 0); c.closePath(); c.fill();
        c.restore();
      }
    }
    // ボス戦: 背景が脈打つ
    if (boss) {
      const a = 0.08 + 0.05 * Math.sin(this.time * 2.2);
      const gr = c.createRadialGradient(W / 2, this.ey, 10, W / 2, this.ey, Math.max(W, H) * 0.7);
      gr.addColorStop(0, `rgba(120,20,60,${a})`); gr.addColorStop(1, 'rgba(0,0,0,0)');
      c.globalCompositeOperation = 'lighter';
      c.fillStyle = gr; c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'source-over';
    }
  },

  // ───── 必殺技: 技ごとの演出と名前の帯 ─────
  onArt(id) {
    const d = ART_MAP[id];
    if (!d) return;
    const rgbS = rgb(d.color), col = `rgb(${rgbS})`;
    const pk = this.pk();
    const x = this.ex, y = this.ey;
    const R = this.vis ? this.vis.R : 60;
    if (this.artFx === false) { this.add({ k: 'glow', x, y, size: R * 4, col, life: 0.4 }); return; }
    this.add({ k: 'cutin', text: d.name, sub: 'ART', col: rgbS, life: 1.1 });
    this.artTint = { col: rgbS, t: 0, dur: 1.2 };
    this.doFlash(0.25, rgbS);
    this.add({ k: 'ring', x: this.cx, y: this.cy, r: 10, vr: Math.max(this.W, this.H) * 1.5, w: 8, col, life: 0.55 });
    switch (id) {
      case 'a_meteor': case 'a_starfall': case 'a_harvest': {
        const n = Math.round((id === 'a_starfall' ? 14 : 10) * (0.5 + 0.5 * pk));
        for (let i = 0; i < n; i++) this.timers.push({ t: 0.15 + i * 0.07, fn: () => { const [hx, hy] = this.hitPoint(); this.meteor(hx, hy, 2); this.addShake(3); } });
        break;
      }
      case 'a_cosmos': case 'a_genesis': {
        // 超新星 → 創世崩壊: 白い光条と虹の輪
        this.timers.push({ t: 0.25, fn: () => {
          this.add({ k: 'pillar', x, y, w: 140, col: '255,255,255', life: 0.9, rainbow: true });
          for (let i = 0; i < 3; i++) this.add({ k: 'ring', x, y, r: R, vr: Math.max(this.W, this.H) * (1 + i * 0.4), w: 10 - i * 2, col: i === 1 ? 'rgb(255,180,255)' : 'rgb(255,255,255)', life: 0.8 + i * 0.1 });
          this.add({ k: 'glow', x, y, size: R * 12, col: 'rgb(255,255,240)', life: 0.8 });
          if (id === 'a_genesis') this.add({ k: 'collapse', x, y, seed: Math.random(), life: 1.1 });
          this.doFlash(0.7, '255,255,255'); this.addShake(24); this.hitstop = Math.max(this.hitstop, 0.2);
        } });
        break;
      }
      case 'a_gravity': case 'a_collapse': case 'a_void': {
        // 黒き穴 / 虚無の崩壊
        this.add({ k: 'swirl', x, y, r: R * 3, n: Math.round(30 * pk), a0: Math.random() * TAU, col: rgbS, life: 0.9 });
        this.add({ k: 'hole', x, y, size: R * 0.9, life: 1.1 });
        for (let i = 0; i < 3; i++) this.add({ k: 'ring', x, y, r: R * (3 + i), vr: -R * (3 + i) * 1.6, w: 6, col, life: 0.6 + i * 0.1 });
        this.timers.push({ t: 0.85, fn: () => { this.add({ k: 'ring', x, y, r: 10, vr: R * 9, w: 12, col, life: 0.5 }); this.addShake(16); this.doFlash(0.4, rgbS); } });
        break;
      }
      case 'a_time': case 'a_rewind': {
        this.add({ k: 'clock', x: this.W / 2, y: this.H * 0.45, r: Math.min(this.W, this.H) * 0.38, col: rgbS, rev: id === 'a_rewind', life: 1.4 });
        this.add({ k: 'ring', x: this.W / 2, y: this.H / 2, r: Math.max(this.W, this.H), vr: -Math.max(this.W, this.H) * 1.4, w: 10, col, life: 0.7 });
        this.freezeT = 1.2;
        break;
      }
      case 'a_finale': case 'a_break': case 'a_rapid': {
        // 巨大な光線
        this.timers.push({ t: 0.18, fn: () => {
          this.beams.push({ x0: this.cx, y0: this.cy, x1: x, y1: y, life: 0.45, max: 0.45, w: id === 'a_rapid' ? 10 : 26, col: rgbS });
          this.add({ k: 'slash', x, y, ang: -0.3, len: this.W * 1.3, col: rgbS, life: 0.4, w: 10 });
          this.add({ k: 'glow', x, y, size: R * 7, col, life: 0.5 });
          this.addShake(22); this.hitstop = Math.max(this.hitstop, 0.15);
        } });
        break;
      }
      case 'a_thor': this.onThunder({ chains: 6, tier: 3 }); break;
      case 'a_inferno': this.onFlare(); this.add({ k: 'pillar', x, y, w: 90, col: '255,120,60', life: 0.7 }); break;
      case 'a_zero': this.onShatter(); this.add({ k: 'flare', x, y, size: R * 2.4, rot: 0, col: '160,240,255', life: 0.6 }); break;
      case 'a_focus': case 'a_eclipse': {
        // 日蝕: 黒い円盤と金色のコロナ
        this.add({ k: 'hole', x, y: y - R * 0.2, size: R * 1.2, life: 1.2 });
        this.add({ k: 'flare', x, y: y - R * 0.2, size: R * 3, rot: 0.3, col: '255,200,90', life: 1 });
        break;
      }
      default: {
        this.add({ k: 'glow', x, y, size: R * 5 * (0.6 + 0.4 * pk), col, life: 0.5 });
        this.add({ k: 'flare', x, y, size: R * 2.2, rot: 0, col: rgbS, life: 0.5 });
        const n = Math.round(24 * pk);
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU, sp = 300 + Math.random() * 400; this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0, len: 0.05, col, life: 0.45, w: 2.5 }); }
      }
    }
  },
  /** 必殺技中の背景の色づけ・時間停止の色抜け */
  drawTint(dt) {
    const c = this.ctx;
    if (this.artTint) {
      const a = this.artTint;
      a.t += dt;
      if (a.t >= a.dur) this.artTint = null;
      else {
        const k = a.t / a.dur, al = (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8) * 0.18;
        c.globalCompositeOperation = 'lighter';
        c.fillStyle = `rgba(${a.col},${al})`; c.fillRect(0, 0, this.W, this.H);
        c.globalCompositeOperation = 'source-over';
      }
    }
    if (this.freezeT > 0) {
      this.freezeT -= dt;
      c.fillStyle = `rgba(160,220,255,${Math.min(0.18, this.freezeT * 0.2)})`;
      c.fillRect(0, 0, this.W, this.H);
    }
  },

  // ───── 撃破 ─────
  onKill(e, reward) {
    const v = this.vis;
    const x = this.ex, y = this.ey + this.bob();
    const R = v ? v.R : 60;
    this._onKillBase(e, reward);
    if (!v) return;
    const big = e.type === 'boss' || e.sp || e.ev;
    // エネルギーの波
    this.add({ k: 'ring', x, y, r: R * 0.3, vr: Math.max(this.W, this.H) * (big ? 1.6 : 0.8), w: big ? 10 : 4, col: v.golden ? 'rgb(255,220,110)' : 'rgb(200,240,255)', life: big ? 0.8 : 0.45 });
    if (big) {
      this.add({ k: 'pillar', x, y, w: 120, col: '255,240,200', life: 1, rainbow: !!(e.sp || e.ev) });
      this.add({ k: 'flare', x, y, size: R * 3.5, rot: 0.2, col: '255,240,210', life: 0.8 });
    }
    this.wp = null;
  },
  onSpawn(e) {
    this._onSpawnBase(e);
    this.wp = null;
    if (this.vis) this.vis.cracks = null;
  },

  // ───── ダメージ数字 (読みやすさ) ─────
  damageNumber(h, x, y) {
    if (this.dmgMode === 'none') return;
    const t = h.tier || 0, k = h.kind;
    if (k === 'autotap') {
      if (this.dmgMode === 'major' && t < 2) return;
      const now = this.time;
      const vn = this._volleyN || 0; this._volleyN = 0;
      if (now - (this.lastAsNum || 0) < (this.nums.length > 30 ? 0.35 : 0.14) && t < 2) return;
      this.lastAsNum = now;
      const col = t ? TIER_COLORS[Math.min(t, 6)] : '#ffe9a8';
      this.num(x + (Math.random() - 0.5) * 70, y + 14, fmt(h.amount) + (vn > 1 ? ` ×${vn}` : ''), { col, size: 13 + Math.min(t, 6) * 3.5, life: 0.75, alpha: 0.92, tier: Math.min(t, 1), label: t >= 2 ? TIER_NAMES[Math.min(t, 10)] : '' });
      return;
    }
    if (k === 'chase') {
      if (this.dmgMode === 'major' && t < 1) return;
      this.num(x + (Math.random() - 0.5) * 60, y - 10, fmt(h.amount), { col: t ? TIER_COLORS[Math.min(t, 6)] : '#ff9cf0', size: 17 + Math.min(t, 6) * 4, life: 0.8, label: '追撃', tier: Math.min(t, 1) });
      return;
    }
    this._dmgBase(h, x, y);
  },
};

/** 必殺技名の帯の後に呼ぶ: 被ダメージ時などの共通後処理は不要 */
export { STAGE_NAMES };
