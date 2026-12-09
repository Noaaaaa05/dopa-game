// Canvas レンダラー: 背景・敵・プレイヤー核・エフェクト・ダメージ数値
import { TIER_COLORS, TIER_NAMES, CORE_MAP } from './data.js';
import { fmt, seeded, ease, clamp } from './util.js';
import { RenderV3 } from './render-v3.js';
import { RenderFX } from './render-fx.js';

const TAU = Math.PI * 2;

// ゾーンごとの敵の造形パラメータ
const ARCH = [
  { n: [6, 8], spike: 0.08, jit: 0.12, eyes: 1, tent: 5 },   // 星雲: クラゲ
  { n: [6, 6], spike: 0.0, jit: 0.06, eyes: 2, tent: 0 },    // 琥珀: 甲殻
  { n: [5, 7], spike: 0.35, jit: 0.15, eyes: 1, tent: 0 },   // 翠玉: 胞子星
  { n: [7, 9], spike: 0.45, jit: 0.2, eyes: 1, tent: 0 },    // 紅蓮: 棘
  { n: [4, 4], spike: 0.0, jit: 0.05, eyes: 3, tent: 0 },    // 紫晶: 魔眼ダイヤ
  { n: [6, 6], spike: 0.15, jit: 0.04, eyes: 1, tent: 0 },   // 白銀: 氷晶
  { n: [10, 12], spike: 0.28, jit: 0.05, eyes: 1, tent: 0 }, // 黄金: 太陽
  { n: [7, 9], spike: 0.3, jit: 0.25, eyes: 4, tent: 6 },    // 虚空
];

export class Renderer {
  constructor(canvas, game) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.g = game;
    this.quality = 'high';
    this.dmgMode = 'all';
    this.shakeOn = true;
    this.fxLevel = 'high';
    this.parts = []; this.nums = []; this.beams = []; this.bolts = []; this.timers = [];
    this.bgStars = [];
    this.glowCache = new Map();
    this.shake = 0; this.flash = 0; this.flashColor = '255,255,255';
    this.hitstop = 0;
    this.vis = null; this.time = 0;
    this.hue = 205; this.hue2 = 260;
    this.neb = null; this.nebPrev = null; this.nebFade = 1;
    this.starTrail = [];
    this.autoIdx = 0; this.lastAutoNum = 0;
    this.pool = [];
    this.coreColor = '#dff1ff'; this.coreColor2 = '#7cc8ff';
    this.resize();
  }

  get maxParts() { return Math.round((this.quality === 'low' ? 160 : this.quality === 'max' ? 700 : 520) * (this.particleK || 1) * (this.dynK || 1)); }

  resize() {
    const r = this.cv.getBoundingClientRect();
    this.dpr = Math.min(this.quality === 'low' ? 1.25 : this.quality === 'max' ? 3 : 2, window.devicePixelRatio || 1);
    this.W = Math.max(1, r.width); this.H = Math.max(1, r.height);
    this.cv.width = Math.round(this.W * this.dpr);
    this.cv.height = Math.round(this.H * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const n = this.quality === 'low' ? 50 : 110;
    this.bgStars = [];
    for (let i = 0; i < n; i++) this.bgStars.push({ x: Math.random() * this.W, y: Math.random() * this.H, z: 0.2 + Math.random() * 0.8, tw: Math.random() * TAU });
    this.buildNebula(true);
    this.buildVignette();
    this._deepKey = null; this.planet = null;
    if (this.vis) this.vis.R = this.radiusFor(this.vis.e.type);
    // ダメージ数字がHPバー等のUIに被らないための上限
    const eu = document.getElementById('enemy-ui');
    const eb = eu ? eu.getBoundingClientRect() : null;
    this.numTop = eb && eb.height > 0 ? eb.bottom - r.top + 14 : Math.min(130, this.H * 0.2);
  }

  // ───── 座標 ─────
  get ex() { return this.W / 2; }
  get ey() { return Math.max(150, this.H * 0.5); }
  get cx() { return this.W / 2; }
  get cy() { return this.H - Math.max(38, this.H * 0.1); }
  radiusFor(type) {
    const base = Math.min(this.W * 0.25, (this.cy - this.ey) * 0.62, this.H * 0.19);
    return base * (type === 'boss' ? 1.32 : type === 'elite' ? 1.14 : type === 'golden' ? 0.88 : 1);
  }

  // ───── スプライト ─────
  glow(color) {
    let c = this.glowCache.get(color);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, color);
    gr.addColorStop(0.25, color.replace(/rgb\(([^)]+)\)/, 'rgba($1,0.55)'));
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    if (this.glowCache.size > 80) this.glowCache.clear();
    this.glowCache.set(color, c);
    return c;
  }
  drawGlow(x, y, size, color, alpha = 1) {
    const c = this.ctx;
    if (this.glowOn === false && size > 140) alpha *= 0.35;
    c.globalAlpha = alpha;
    c.drawImage(this.glow(color), x - size / 2, y - size / 2, size, size);
    c.globalAlpha = 1;
  }

  buildNebula(force) {
    const w = Math.ceil(this.W / 2), h = Math.ceil(this.H / 2);
    if (!force && this.neb) { this.nebPrev = this.neb; this.nebFade = 0; }
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    const bg = x.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, `hsl(${this.hue2},45%,7%)`);
    bg.addColorStop(0.55, `hsl(${this.hue},40%,5%)`);
    bg.addColorStop(1, `hsl(${this.hue},50%,3%)`);
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    const rng = seeded(this.hue / 360 + 0.123);
    x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const px = rng() * w, py = rng() * h * 0.9, rr = (0.3 + rng() * 0.5) * Math.max(w, h);
      const hh = i % 2 ? this.hue : this.hue2;
      const gr = x.createRadialGradient(px, py, 0, px, py, rr);
      gr.addColorStop(0, `hsla(${hh},80%,45%,${0.1 + rng() * 0.1})`);
      gr.addColorStop(0.5, `hsla(${hh},80%,30%,0.05)`);
      gr.addColorStop(1, 'hsla(0,0%,0%,0)');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 160; i++) {
      x.fillStyle = `rgba(255,255,255,${0.1 + rng() * 0.35})`;
      const s = rng() < 0.9 ? 0.5 : 1;
      x.fillRect(rng() * w, rng() * h, s, s);
    }
    this.neb = c;
    if (force) { this.nebPrev = null; this.nebFade = 1; }
  }
  buildVignette() {
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 58, 30, 64, 64, 92);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, 'rgba(0,0,8,0.75)');
    x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    this.vign = c;
  }
  setZone(z) {
    if (z.hue === this.hue && z.hue2 === this.hue2 && this.neb) return;
    this.hue = z.hue; this.hue2 = z.hue2;
    this.buildNebula(false);
    this.planet = null;
  }
  setCore(id) {
    const c = CORE_MAP[id] || CORE_MAP.white;
    this.coreColor = c.color; this.coreColor2 = c.color2;
  }

  // ───── 敵の造形 ─────
  getCanvasSet() {
    return this.pool.pop() || { body: document.createElement('canvas'), white: document.createElement('canvas'), ice: document.createElement('canvas') };
  }
  buildEnemy(e) {
    const R = this.radiusFor(e.type);
    const rng = seeded(e.seed + e.depth * 0.001);
    const arch = ARCH[e.zone % ARCH.length];
    const golden = e.type === 'golden';
    const hue = golden ? 46 : e.hue;
    const sat = golden ? 95 : 70;
    const n = arch.n[0] + Math.floor(rng() * (arch.n[1] - arch.n[0] + 1)) + (e.type === 'boss' ? 2 : 0);
    const spike = arch.spike * (e.type === 'boss' ? 1.3 : 1);
    const pts = [];
    const total = spike > 0 ? n * 2 : n;
    const rot = rng() * TAU;
    for (let i = 0; i < total; i++) {
      const a = rot + (i / total) * TAU + (rng() - 0.5) * arch.jit * (TAU / total);
      let rr = 1 - rng() * arch.jit;
      if (spike > 0 && i % 2 === 1) rr *= 1 - spike - rng() * 0.1;
      if (arch.n[0] === 4 && i % 2 === 0) rr *= i % 4 === 0 ? 1.18 : 0.92; // ダイヤ型
      pts.push([Math.cos(a) * rr, Math.sin(a) * rr * (arch.tent ? 0.88 : 1)]);
    }
    const set = this.getCanvasSet();
    const pad = 1.25;
    const size = Math.ceil(R * 2 * pad * this.dpr);
    for (const k of ['body', 'white', 'ice']) { set[k].width = size; set[k].height = size; }
    const S = R * this.dpr;
    const o = size / 2;
    const facets = [];
    // 本体
    const x = set.body.getContext('2d');
    const lc = [-0.22, -0.28];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      const ang = Math.atan2(my, mx);
      const l = 0.5 + 0.5 * Math.cos(ang - (-2.3));
      const light = golden ? 38 + l * 40 : 22 + l * 42;
      const col = `hsl(${(hue + (rng() - 0.5) * 16 + 360) % 360},${sat}%,${light}%)`;
      facets.push({ p, q, col });
      x.beginPath();
      x.moveTo(o + lc[0] * S, o + lc[1] * S);
      x.lineTo(o + p[0] * S, o + p[1] * S);
      x.lineTo(o + q[0] * S, o + q[1] * S);
      x.closePath();
      x.fillStyle = col; x.fill();
    }
    // テーブル面
    x.beginPath();
    pts.forEach((p, i) => { const px = o + (lc[0] * 0.4 + p[0] * 0.5) * S, py = o + (lc[1] * 0.4 + p[1] * 0.5) * S; i ? x.lineTo(px, py) : x.moveTo(px, py); });
    x.closePath();
    const tg = x.createLinearGradient(o - S * 0.5, o - S * 0.6, o + S * 0.4, o + S * 0.4);
    tg.addColorStop(0, `hsla(${hue},${sat}%,${golden ? 80 : 72}%,0.55)`);
    tg.addColorStop(1, `hsla(${(hue + 30) % 360},${sat}%,${golden ? 40 : 30}%,0.25)`);
    x.fillStyle = tg; x.fill();
    // 稜線
    x.lineJoin = 'round';
    x.strokeStyle = `hsla(${hue},100%,${golden ? 88 : 80}%,0.55)`;
    x.lineWidth = Math.max(1, S * 0.018);
    for (const p of pts) { x.beginPath(); x.moveTo(o + lc[0] * S, o + lc[1] * S); x.lineTo(o + p[0] * S, o + p[1] * S); x.stroke(); }
    x.beginPath();
    pts.forEach((p, i) => (i ? x.lineTo(o + p[0] * S, o + p[1] * S) : x.moveTo(o + p[0] * S, o + p[1] * S)));
    x.closePath();
    x.strokeStyle = `hsla(${hue},100%,${golden ? 92 : 85}%,0.9)`;
    x.lineWidth = Math.max(1.5, S * 0.03);
    x.stroke();
    // シルエット (白・氷)
    for (const [k, fill] of [['white', '#ffffff'], ['ice', 'rgba(150,240,255,1)']]) {
      const y = set[k].getContext('2d');
      y.beginPath();
      pts.forEach((p, i) => (i ? y.lineTo(o + p[0] * S, o + p[1] * S) : y.moveTo(o + p[0] * S, o + p[1] * S)));
      y.closePath(); y.fillStyle = fill; y.fill();
    }
    // 目
    const eyes = [];
    const ne = e.type === 'boss' ? Math.max(arch.eyes, 2) + (arch.eyes > 2 ? 1 : 0) : arch.eyes;
    if (ne === 1) eyes.push([0, 0.02, 0.27]);
    else if (ne === 2) eyes.push([-0.28, 0, 0.17], [0.28, 0, 0.17]);
    else {
      eyes.push([0, -0.02, 0.24]);
      for (let i = 0; i < ne - 1; i++) { const a = -Math.PI / 2 + (i - (ne - 2) / 2) * 0.9 + Math.PI; eyes.push([Math.cos(a) * 0.48, Math.sin(a) * 0.42 + 0.06, 0.1]); }
    }
    const tent = arch.tent ? Array.from({ length: arch.tent + (e.type === 'boss' ? 2 : 0) }, (_, i) => ({ a: Math.PI * 0.2 + (i / (arch.tent - 1 || 1)) * Math.PI * 0.6, len: 0.5 + rng() * 0.5, ph: rng() * TAU })) : null;
    return {
      e, R, pts, facets, set, size, hue, sat, eyes, tent, golden,
      spawnT: 0, flash: 0, kick: 0, blinkT: 1 + rng() * 3, blink: 0,
      orbit: e.type === 'boss' ? 10 : e.type === 'elite' ? 4 : 0,
      rotSpeed: (rng() - 0.5) * 0.3,
    };
  }

  // ───── イベント ─────
  onSpawn(e) {
    if (this.vis && this.vis.dead) this.pool.push(this.vis.set);
    this.vis = this.buildEnemy(e);
  }
  onKill(e, reward) {
    const v = this.vis;
    if (!v) return;
    v.dead = true;
    const x = this.ex, y = this.ey + this.bob();
    const R = v.R;
    const heavy = e.type === 'boss' ? 3 : e.type === 'elite' ? 1.8 : 1;
    for (const f of v.facets) {
      const cxp = (f.p[0] + f.q[0] - 0.22) / 3, cyp = (f.p[1] + f.q[1] - 0.28) / 3;
      const dir = Math.atan2(cyp, cxp);
      const sp = (160 + Math.random() * 320) * Math.sqrt(heavy);
      this.add({
        k: 'shard', x: x + cxp * R, y: y + cyp * R,
        vx: Math.cos(dir) * sp, vy: Math.sin(dir) * sp - 120, g: 520,
        rot: 0, vr: (Math.random() - 0.5) * 14,
        poly: [[-0.22 - cxp, -0.28 - cyp], [f.p[0] - cxp, f.p[1] - cyp], [f.q[0] - cxp, f.q[1] - cyp]].map((p) => [p[0] * R, p[1] * R]),
        col: f.col, life: 0.9 + Math.random() * 0.5,
      });
    }
    const col = v.golden ? 'rgb(255,214,90)' : `rgb(${hslToRgb(v.hue, 90, 70)})`;
    this.add({ k: 'glow', x, y, size: R * 4 * heavy, col, life: 0.35 });
    this.add({ k: 'ring', x, y, r: R * 0.6, vr: R * 5 * Math.sqrt(heavy), w: 6, col, life: 0.45 });
    if (heavy > 1) this.add({ k: 'ring', x, y, r: R * 0.4, vr: R * 3, w: 12, col: 'rgb(255,255,255)', life: 0.6 });
    const nsp = Math.round(16 * heavy);
    for (let i = 0; i < nsp; i++) {
      const a = Math.random() * TAU, sp = 200 + Math.random() * 500 * heavy;
      this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 200, len: 0.04, col, life: 0.4 + Math.random() * 0.4, w: 2 });
    }
    // 光子が核へ吸い込まれる
    const np = Math.min(14, 4 + Math.round(heavy * 3) + (v.golden ? 10 : 0));
    for (let i = 0; i < np; i++) {
      const a = Math.random() * TAU, sp = 80 + Math.random() * 220;
      this.add({ k: 'coin', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9 + Math.random() * 0.4, t: 0, delay: 0.15 + Math.random() * 0.25, col: v.golden ? 'rgb(255,215,80)' : 'rgb(140,240,255)' });
    }
    if (e.type === 'boss') { this.addShake(22); this.doFlash(0.7); this.hitstop = Math.max(this.hitstop, 0.18); }
    else if (e.type === 'elite') { this.addShake(10); this.doFlash(0.3); this.hitstop = Math.max(this.hitstop, 0.06); }
    else this.addShake(3);
    if (reward && this.dmgMode !== 'none') {
      this.num(x, y + R * 0.2, '+' + fmt(reward), { col: v.golden ? '#ffd65a' : '#8ff0ff', size: v.golden ? 22 : 15, vy: -40, life: 1.1, icon: true });
    }
  }

  bob() { return Math.sin(this.time * 1.8) * 4; }

  hitPoint() {
    const v = this.vis;
    const R = v ? v.R : 60;
    const a = Math.random() * TAU, d = Math.random() * R * 0.45;
    return [this.ex + Math.cos(a) * d, this.ey + this.bob() + Math.sin(a) * d * 0.8];
  }

  onHit(h) {
    const v = this.vis;
    if (v) {
      if (h.kind === 'tap' || h.kind === 'double' || h.kind === 'thunder' || h.kind === 'shatter' || h.kind === 'flare' || h.kind === 'chain') {
        v.flash = Math.min(1, v.flash + 0.5 + h.tier * 0.15);
        v.kick = Math.min(1, v.kick + 0.6 + h.tier * 0.2);
      } else if (h.kind === 'auto') v.flash = Math.min(0.5, v.flash + 0.15);
    }
    const [x, y] = this.hitPoint();
    const t = h.tier;
    if (h.kind === 'tap' || h.kind === 'double') {
      // 核から光線
      this.beams.push({ x0: this.cx, y0: this.cy - 12, x1: x, y1: y, life: 0.12 + t * 0.03, max: 0.12 + t * 0.03, w: 3 + t * 2.5, col: t ? hexToRgb(TIER_COLORS[Math.min(t, 6)]) : '160,240,255' });
      const ns = 4 + t * 5;
      const col = t ? `rgb(${hexToRgb(TIER_COLORS[Math.min(t, 6)])})` : 'rgb(170,245,255)';
      for (let i = 0; i < ns; i++) {
        const a = Math.random() * TAU, sp = 120 + Math.random() * (260 + t * 160);
        this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0, len: 0.035, col, life: 0.2 + Math.random() * 0.25, w: 1.5 + t * 0.6 });
      }
      this.add({ k: 'glow', x, y, size: 50 + t * 50, col, life: 0.14 + t * 0.04 });
      if (t >= 1) {
        this.add({ k: 'ring', x, y, r: 10, vr: 260 + t * 160, w: 2 + t, col, life: 0.3 + t * 0.06 });
        this.addShake(2 + t * 3);
      }
      if (t >= 2) { this.doFlash(0.12 + t * 0.06, t >= 4 ? hexToRgb(TIER_COLORS[Math.min(t, 6)]) : '255,255,255'); this.radial(x, y, t); }
      if (t >= 3) this.hitstop = Math.max(this.hitstop, 0.04 + 0.02 * (t - 3));
    }
    this.damageNumber(h, x, y);
  }

  radial(x, y, t) {
    const n = 10 + t * 4;
    const col = `rgb(${hexToRgb(TIER_COLORS[Math.min(t, 6)])})`;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + Math.random() * 0.2;
      const sp = 700 + Math.random() * 500;
      this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0, len: 0.06, col, life: 0.35, w: 2.5 });
    }
  }

  damageNumber(h, x, y) {
    if (this.dmgMode === 'none') return;
    const t = h.tier;
    const k = h.kind;
    if (k === 'auto' || k === 'burn') {
      if (this.dmgMode === 'major' && t < 2) return;
      const now = this.time;
      if (now - this.lastAutoNum < (this.nums.length > 30 ? 0.3 : 0.12) && t < 1) return;
      this.lastAutoNum = now;
      const col = k === 'burn' ? '#ff9a5c' : t ? TIER_COLORS[Math.min(t, 6)] : '#9be9ff';
      this.num(x + (Math.random() - 0.5) * 60, y + 10, fmt(h.amount), { col, size: 13 + t * 4, life: 0.75, alpha: 0.85, tier: t });
      return;
    }
    if (this.dmgMode === 'major' && t < 1 && k === 'tap') return;
    let size = 20 + Math.min(t, 6) * 7, col = t ? TIER_COLORS[Math.min(t, 6)] : '#ffffff', label = t ? TIER_NAMES[Math.min(t, 6)] + '!'.repeat(Math.min(t, 4)) : '';
    if (k === 'thunder' || k === 'chain') { col = t ? TIER_COLORS[Math.min(t, 6)] : '#ffe96b'; size = k === 'chain' ? 17 : 24 + t * 6; }
    if (k === 'shatter') { col = '#9ff4ff'; size = 30; label = '粉砕!'; }
    if (k === 'flare') { col = '#ff7b3a'; size = 34; label = 'FLARE!'; }
    if (k === 'double') size *= 0.85;
    // 会心ラベルは連続すると読めないので間引く (より高い段階は即表示)
    if (label && k !== 'shatter' && k !== 'flare') {
      if (this.time - (this.lastLabelT || -9) < 0.32 && t <= (this.lastLabelTier || 0)) label = '';
      else { this.lastLabelT = this.time; this.lastLabelTier = t; }
    }
    const busy = this.nums.length > 14;
    this.num(x + (Math.random() - 0.5) * (busy ? 110 : 50), y - 6 + (busy ? (Math.random() - 0.5) * 40 : 0), fmt(h.amount), { col, size, label, tier: t, life: 0.9 + Math.min(t, 5) * 0.15, rainbow: t >= 5 });
  }

  num(x, y, text, o) {
    if (this.nums.length > 60) {
      let idx = this.nums.findIndex((n) => (n.tier || 0) === 0);
      if (idx < 0) idx = 0;
      this.nums.splice(idx, 1);
    }
    const size0 = o.size || 18;
    const minY = (this.numTop || 120) + (this.vis && this.vis.e.type === 'boss' ? 18 : 0) + 34 + size0 * (o.label ? 0.9 : 0.4);
    if (y < minY) y = minY + Math.random() * 16;
    this.nums.push({ x, y, text, vx: (Math.random() - 0.5) * 40, vy: o.vy ?? -(70 + Math.random() * 50), t: 0, life: o.life || 0.9, size: o.size || 18, col: o.col || '#fff', label: o.label || '', tier: o.tier || 0, alpha: o.alpha ?? 1, rainbow: o.rainbow, icon: o.icon });
  }

  onThunder({ chains, tier }) {
    const n = 1 + Math.min(chains, 6);
    for (let i = 0; i < n; i++) {
      this.timers.push({ t: i * 0.06, fn: () => {
        const [x, y] = this.hitPoint();
        this.bolt(x + (Math.random() - 0.5) * 140, -10, x, y, i === 0 ? 1 : 0.7);
        this.add({ k: 'glow', x, y, size: 160, col: 'rgb(255,240,140)', life: 0.2 });
        if (i === 0) { this.doFlash(0.22, '255,250,200'); this.addShake(6 + tier * 2); }
      } });
    }
  }
  bolt(x0, y0, x1, y1, w) {
    const segs = 10;
    const pts = [[x0, y0]];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      pts.push([x0 + (x1 - x0) * t + (Math.random() - 0.5) * 46, y0 + (y1 - y0) * t + (Math.random() - 0.5) * 12]);
    }
    pts.push([x1, y1]);
    const branches = [];
    for (let b = 0; b < 2; b++) {
      const s = 2 + Math.floor(Math.random() * (segs - 4));
      const bp = [pts[s]];
      let [bx, by] = pts[s];
      const dir = Math.random() < 0.5 ? -1 : 1;
      for (let i = 0; i < 4; i++) { bx += dir * (10 + Math.random() * 22); by += 12 + Math.random() * 20; bp.push([bx, by]); }
      branches.push(bp);
    }
    this.bolts.push({ pts, branches, life: 0.28, max: 0.28, w });
  }
  onShatter() {
    const x = this.ex, y = this.ey;
    const R = this.vis ? this.vis.R : 60;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * TAU, sp = 200 + Math.random() * 520;
      const s = 4 + Math.random() * 9;
      this.add({ k: 'shard', x: x + Math.cos(a) * R * 0.5, y: y + Math.sin(a) * R * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 300, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 20, poly: [[0, -s], [s * 0.5, s], [-s * 0.5, s * 0.6]], col: Math.random() < 0.5 ? '#c8fbff' : '#5fdcff', life: 0.7 });
    }
    this.add({ k: 'ring', x, y, r: R * 0.5, vr: R * 4, w: 8, col: 'rgb(170,245,255)', life: 0.45 });
    this.doFlash(0.25, '190,245,255');
    this.addShake(8);
  }
  onFlare() {
    const x = this.ex, y = this.ey;
    const R = this.vis ? this.vis.R : 60;
    this.add({ k: 'glow', x, y, size: R * 7, col: 'rgb(255,120,40)', life: 0.5 });
    this.add({ k: 'ring', x, y, r: R, vr: R * 6, w: 14, col: 'rgb(255,150,60)', life: 0.6 });
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * TAU, sp = 300 + Math.random() * 600;
      this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: -100, len: 0.05, col: 'rgb(255,170,70)', life: 0.5, w: 3 });
    }
    this.doFlash(0.35, '255,170,90');
    this.addShake(14);
  }
  onRushStart() {
    this.doFlash(0.5, '255,120,230');
    this.addShake(10);
    const x = this.cx, y = this.cy;
    this.add({ k: 'ring', x, y, r: 10, vr: Math.max(this.W, this.H) * 2, w: 10, col: 'rgb(255,120,230)', life: 0.6 });
  }
  onStarCatch(x, y) {
    this.add({ k: 'glow', x, y, size: 220, col: 'rgb(255,240,160)', life: 0.5 });
    this.add({ k: 'ring', x, y, r: 10, vr: 600, w: 6, col: 'rgb(255,240,160)', life: 0.5 });
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * TAU, sp = 100 + Math.random() * 500;
      this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 150, len: 0.05, col: 'rgb(255,235,150)', life: 0.6 + Math.random() * 0.4, w: 2 });
    }
    this.doFlash(0.3, '255,240,180');
  }
  tapFx(x, y) {
    this.add({ k: 'ring', x, y, r: 6, vr: 220, w: 2, col: 'rgb(140,235,255)', life: 0.25 });
    if (this.quality !== 'low') this.add({ k: 'glow', x, y, size: 46, col: 'rgb(120,220,255)', life: 0.12 });
  }
  onAutoShot() {
    const n = this.orbitCount();
    if (!n) return;
    const i = this.autoIdx++ % n;
    const [ox, oy] = this.orbiterPos(i, n);
    const [x, y] = this.hitPoint();
    this.beams.push({ x0: ox, y0: oy, x1: x, y1: y, life: 0.09, max: 0.09, w: 1.6, col: '125,255,178' });
  }
  orbitCount() {
    const r = this.g.run;
    if (!r || r.up.auto <= 0 || this.g.S.autoZero) return 0;
    return Math.min(10, 1 + Math.floor(r.up.auto / 10));
  }
  orbiterPos(i, n) {
    const a = this.time * (1.4 + (i % 3) * 0.25) + (i / n) * TAU;
    const rx = 34 + (i % 2) * 12, ry = 13 + (i % 2) * 5;
    return [this.cx + Math.cos(a) * rx, this.cy + Math.sin(a) * ry];
  }

  // ───── パーティクル ─────
  add(p) {
    if (this.parts.length >= this.maxParts) {
      if (p.k === 'spark' || p.k === 'coin') return;
      this.parts.shift();
    }
    p.t = 0;
    this.parts.push(p);
  }
  addShake(v) { if (this.shakeOn) this.shake = Math.min(28, this.shake + v); }
  doFlash(a, col = '255,255,255') {
    if (this.reduceFlash) a = Math.min(0.12, a * 0.3);
    if (a > this.flash) { this.flash = Math.min(0.8, a); this.flashColor = col; }
  }

  // ───── 描画 ─────
  frame(dt) {
    const t0 = performance.now();
    this.frameInner(dt);
    this.measureLoad(performance.now() - t0);
  }
  frameInner(dt) {
    this.time += dt;
    const c = this.ctx, W = this.W, H = this.H;
    const r = this.g.run;
    const rush = r && r.rushT > 0;
    // タイマー
    for (let i = this.timers.length - 1; i >= 0; i--) {
      const t = this.timers[i]; t.t -= dt;
      if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); }
    }
    // 揺れ
    let sx = 0, sy = 0;
    if (this.shake > 0.1) {
      sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake;
      this.shake *= Math.pow(0.0008, dt);
    } else this.shake = 0;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    // 背景
    if (this.nebPrev && this.nebFade < 1) {
      c.drawImage(this.nebPrev, 0, 0, W, H);
      this.nebFade = Math.min(1, this.nebFade + dt * 0.8);
      c.globalAlpha = this.nebFade;
      c.drawImage(this.neb, 0, 0, W, H);
      c.globalAlpha = 1;
      if (this.nebFade >= 1) this.nebPrev = null;
    } else c.drawImage(this.neb, 0, 0, W, H);
    this.drawDeep(dt);
    c.translate(sx, sy);
    this.drawStars(dt, rush);
    // ラッシュの縁取り
    if (rush) this.drawRushAura();
    if (r && r.blessT > 0) this.drawBless(dt);
    // 敵
    if (this.vis && !this.vis.dead) {
      this.drawEnemyDecor(false); this.drawBossFx(false); this.drawFormation(false);
      this.drawEnemy(dt);
      this.drawEnemyDecor(true); this.drawBossFx(true); this.drawFormation(true);
    }
    // 流れ星
    this.drawShootingStar(dt);
    // 核と衛星
    this.drawCore(dt);
    this.drawAsHalo(dt);
    // ビーム・雷
    c.globalCompositeOperation = 'lighter';
    this.drawBeams(dt);
    this.drawBolts(dt);
    // パーティクル
    this.drawParts(dt);
    c.globalCompositeOperation = 'source-over';
    this.drawTint(dt);
    this.drawNums(dt);
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // ビネット・フラッシュ
    c.drawImage(this.vign, 0, 0, W, H);
    if (this.flash > 0.01) {
      c.fillStyle = `rgba(${this.flashColor},${this.flash})`;
      c.fillRect(0, 0, W, H);
      this.flash *= Math.pow(0.002, dt);
    }
  }

  drawStars(dt, rush) {
    const c = this.ctx, W = this.W, H = this.H;
    const sp = rush ? 900 : 14;
    c.globalCompositeOperation = 'lighter';
    if (rush) {
      c.strokeStyle = 'rgba(255,200,255,0.55)';
      c.lineWidth = 1.2;
      c.beginPath();
      for (const s of this.bgStars) {
        s.y += sp * s.z * dt;
        if (s.y > H + 40) { s.y = -40; s.x = Math.random() * W; }
        c.moveTo(s.x, s.y); c.lineTo(s.x, s.y - 40 * s.z);
      }
      c.stroke();
    } else {
      for (const s of this.bgStars) {
        s.y += sp * s.z * dt;
        if (s.y > H + 2) { s.y = -2; s.x = Math.random() * W; }
        s.tw += dt * (1 + s.z * 2);
        const a = 0.25 + 0.5 * s.z * (0.6 + 0.4 * Math.sin(s.tw));
        c.fillStyle = `rgba(220,235,255,${a})`;
        const sz = s.z > 0.85 ? 2 : 1.2;
        c.fillRect(s.x, s.y, sz, sz);
      }
    }
    c.globalCompositeOperation = 'source-over';
  }

  drawRushAura() {
    const c = this.ctx, W = this.W, H = this.H;
    const p = 0.5 + 0.5 * Math.sin(this.time * 8);
    c.globalCompositeOperation = 'lighter';
    const g1 = c.createLinearGradient(0, 0, 0, H);
    g1.addColorStop(0, `rgba(255,80,220,${0.18 + p * 0.1})`);
    g1.addColorStop(0.3, 'rgba(255,80,220,0)');
    g1.addColorStop(0.75, 'rgba(255,200,60,0)');
    g1.addColorStop(1, `rgba(255,200,60,${0.15 + p * 0.1})`);
    c.fillStyle = g1; c.fillRect(0, 0, W, H);
    const g2 = c.createLinearGradient(0, 0, W, 0);
    g2.addColorStop(0, `rgba(120,220,255,${0.14 + p * 0.08})`);
    g2.addColorStop(0.15, 'rgba(0,0,0,0)');
    g2.addColorStop(0.85, 'rgba(0,0,0,0)');
    g2.addColorStop(1, `rgba(120,220,255,${0.14 + p * 0.08})`);
    c.fillStyle = g2; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';
  }

  drawBless(dt) {
    if (Math.random() < dt * 25) this.add({ k: 'glow', x: Math.random() * this.W, y: -10, vx: 0, vy: 160 + Math.random() * 120, size: 14 + Math.random() * 14, col: 'rgb(255,225,120)', life: 2.2, drift: true });
  }

  drawEnemy(dt) {
    const v = this.vis, c = this.ctx, r = this.g.run;
    const e = v.e;
    v.spawnT = Math.min(1, v.spawnT + dt / (e.type === 'boss' ? 0.7 : 0.28));
    const sp = ease.outBack(v.spawnT);
    v.flash = Math.max(0, v.flash - dt * 7);
    v.kick = Math.max(0, v.kick - dt * 9);
    const R = v.R;
    const x = this.ex, y = this.ey + this.bob() - v.kick * 7;
    const sc = sp * (1 + Math.sin(this.time * 3) * 0.015);
    const sxs = sc * (1 + v.kick * 0.08), sys = sc * (1 - v.kick * 0.07);
    const rot = Math.sin(this.time * 0.7) * 0.06 + this.time * v.rotSpeed * 0.2;
    const hueCol = v.golden ? 'rgb(255,200,70)' : `rgb(${hslToRgb(v.hue, 90, 60)})`;
    // オーラ
    c.globalCompositeOperation = 'lighter';
    const auraSize = R * (e.type === 'boss' ? 4.2 : 3) * (1 + Math.sin(this.time * 2.4) * 0.06);
    this.drawGlow(x, y, auraSize, hueCol, e.type === 'boss' ? 0.75 : 0.45);
    // 触手
    if (v.tent) {
      c.strokeStyle = `hsla(${v.hue},90%,70%,0.55)`;
      c.lineCap = 'round';
      for (const t of v.tent) {
        c.lineWidth = R * 0.07;
        c.beginPath();
        let px = x + Math.cos(t.a) * R * 0.6, py = y + Math.sin(t.a) * R * 0.6;
        c.moveTo(px, py);
        for (let i = 1; i <= 6; i++) {
          const k = i / 6;
          px = x + Math.cos(t.a) * R * (0.6 + k * t.len) + Math.sin(this.time * 3 + t.ph + k * 3) * R * 0.12 * k;
          py = y + Math.sin(t.a) * R * (0.6 + k * t.len * 1.2);
          c.lineTo(px, py);
        }
        c.stroke();
      }
    }
    c.globalCompositeOperation = 'source-over';
    // 周回する欠片
    if (v.orbit) {
      for (let i = 0; i < v.orbit; i++) {
        const a = this.time * (e.type === 'boss' ? 0.9 : 1.6) + (i / v.orbit) * TAU;
        const ox = x + Math.cos(a) * R * 1.32, oy = y + Math.sin(a) * R * 0.5 * 1.1;
        const s = R * (e.type === 'boss' ? 0.11 : 0.09);
        c.save(); c.translate(ox, oy); c.rotate(a * 2);
        c.fillStyle = `hsl(${v.hue},80%,${Math.sin(a) > 0 ? 70 : 45}%)`;
        c.beginPath(); c.moveTo(0, -s * 1.6); c.lineTo(s, 0); c.lineTo(0, s * 1.6); c.lineTo(-s, 0); c.closePath(); c.fill();
        c.restore();
      }
    }
    // 本体
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    c.scale(sxs, sys);
    const half = v.size / this.dpr / 2;
    c.drawImage(v.set.body, -half, -half, half * 2, half * 2);
    // 凍気
    if (r && r.frost > 0 && this.g.S.frostMax > 0) {
      c.globalAlpha = clamp(r.frost / this.g.S.frostMax, 0, 1) * 0.55;
      c.drawImage(v.set.ice, -half, -half, half * 2, half * 2);
      c.globalAlpha = 1;
    }
    // ひび・目
    this.drawCracks(v);
    this.drawEyes(v, dt);
    // 被弾フラッシュ
    if (v.flash > 0.02) {
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = v.flash * 0.75;
      c.drawImage(v.set.white, -half, -half, half * 2, half * 2);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    }
    c.restore();
    // 燃焼の炎
    if (r && r.burn > 0 && Math.random() < dt * (6 + r.burn * 1.5)) {
      const a = Math.random() * TAU;
      this.add({ k: 'glow', x: x + Math.cos(a) * R * 0.7, y: y + Math.sin(a) * R * 0.6, vx: (Math.random() - 0.5) * 20, vy: -60 - Math.random() * 80, size: 18 + Math.random() * 22, col: Math.random() < 0.5 ? 'rgb(255,110,40)' : 'rgb(255,180,60)', life: 0.6, drift: true });
    }
    if (v.golden && Math.random() < dt * 10) {
      this.add({ k: 'glow', x: x + (Math.random() - 0.5) * R * 2, y: y + (Math.random() - 0.5) * R * 2, vx: 0, vy: -20, size: 12, col: 'rgb(255,230,120)', life: 0.7, drift: true });
    }
  }

  drawEyes(v, dt) {
    const c = this.ctx, R = v.R;
    v.blinkT -= dt;
    if (v.blinkT <= 0) { v.blink = 0.14; v.blinkT = 2 + Math.random() * 4; }
    if (v.blink > 0) v.blink -= dt;
    const open = v.blink > 0 ? Math.abs(v.blink - 0.07) / 0.07 : 1;
    const look = Math.sin(this.time * 0.9) * 0.25;
    for (const [ex, ey, er] of v.eyes) {
      const x = ex * R, y = ey * R, rr = er * R;
      c.save();
      c.translate(x, y);
      c.scale(1, Math.max(0.08, open) * 0.82);
      c.beginPath(); c.arc(0, 0, rr, 0, TAU);
      c.fillStyle = v.golden ? '#fff8dc' : '#f4f8ff'; c.fill();
      c.lineWidth = rr * 0.12; c.strokeStyle = `hsl(${v.hue},70%,20%)`; c.stroke();
      const ix = look * rr * 0.5, iy = rr * 0.12;
      c.beginPath(); c.arc(ix, iy, rr * 0.62, 0, TAU);
      c.fillStyle = v.golden ? '#ffb300' : `hsl(${(v.hue + 160) % 360},95%,55%)`; c.fill();
      c.beginPath(); c.ellipse(ix, iy, rr * 0.16, rr * 0.48, 0, 0, TAU);
      c.fillStyle = '#05060f'; c.fill();
      c.beginPath(); c.arc(ix - rr * 0.22, iy - rr * 0.25, rr * 0.14, 0, TAU);
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
      c.restore();
    }
  }

  drawCore(dt) {
    const c = this.ctx, x = this.cx, y = this.cy;
    const r = this.g.run;
    const rush = r && r.rushT > 0;
    const combo = r ? r.combo : 0;
    const pulse = 1 + Math.sin(this.time * 4) * 0.06 + Math.min(combo, 200) / 800;
    c.globalCompositeOperation = 'lighter';
    const col2 = `rgb(${hexToRgb(rush ? '#ff7be6' : this.coreColor2)})`;
    this.drawGlow(x, y, 110 * pulse * (rush ? 1.5 : 1), col2, 0.8);
    this.drawGlow(x, y, 40 * pulse, 'rgb(255,255,255)', 0.9);
    c.globalCompositeOperation = 'source-over';
    // リング
    c.strokeStyle = `rgba(${hexToRgb(this.coreColor)},0.65)`;
    c.lineWidth = 1.5;
    for (let i = 0; i < 2; i++) {
      const a0 = this.time * (i ? -1.6 : 2.2);
      c.beginPath(); c.arc(x, y, 17 + i * 6, a0, a0 + Math.PI * 1.2); c.stroke();
    }
    c.fillStyle = '#ffffff';
    c.beginPath(); c.arc(x, y, 8 * pulse, 0, TAU); c.fill();
    // 衛星
    const n = this.orbitCount();
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const [ox, oy] = this.orbiterPos(i, n);
      this.drawGlow(ox, oy, 22, 'rgb(110,255,170)', 0.85);
      c.fillStyle = '#eafff3';
      c.fillRect(ox - 1.5, oy - 1.5, 3, 3);
    }
    c.globalCompositeOperation = 'source-over';
  }

  drawShootingStar(dt) {
    const pos = this.g.starPos();
    if (!pos) { this.starTrail.length = 0; return; }
    const c = this.ctx;
    const x = pos.x * this.W, y = pos.y * this.H;
    this.starTrail.push([x, y]);
    if (this.starTrail.length > 22) this.starTrail.shift();
    c.globalCompositeOperation = 'lighter';
    c.lineCap = 'round';
    for (let i = 1; i < this.starTrail.length; i++) {
      const k = i / this.starTrail.length;
      c.strokeStyle = `rgba(255,${200 + k * 50},${120 + k * 100},${k * 0.8})`;
      c.lineWidth = k * 7;
      c.beginPath(); c.moveTo(...this.starTrail[i - 1]); c.lineTo(...this.starTrail[i]); c.stroke();
    }
    const p = 1 + Math.sin(this.time * 14) * 0.15;
    this.drawGlow(x, y, 90 * p, 'rgb(255,230,140)', 0.9);
    this.drawGlow(x, y, 30, 'rgb(255,255,255)', 1);
    // 当たり判定の目安リング
    c.strokeStyle = `rgba(255,240,170,${0.35 + Math.sin(this.time * 10) * 0.2})`;
    c.lineWidth = 2;
    c.beginPath(); c.arc(x, y, 30 + Math.sin(this.time * 6) * 4, 0, TAU); c.stroke();
    if (Math.random() < dt * 30) this.add({ k: 'glow', x, y, vx: (Math.random() - 0.5) * 60, vy: 40 + Math.random() * 60, size: 10, col: 'rgb(255,230,150)', life: 0.6, drift: true });
    c.globalCompositeOperation = 'source-over';
  }
  starHit(px, py) {
    const pos = this.g.starPos();
    if (!pos) return false;
    const dx = pos.x * this.W - px, dy = pos.y * this.H - py;
    return dx * dx + dy * dy < 56 * 56;
  }

  drawBeams(dt) {
    const c = this.ctx;
    c.lineCap = 'round';
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      if (b.life <= 0) { this.beams.splice(i, 1); continue; }
      const a = b.life / b.max;
      c.strokeStyle = `rgba(${b.col},${a * 0.35})`;
      c.lineWidth = b.w * 3;
      c.beginPath(); c.moveTo(b.x0, b.y0); c.lineTo(b.x1, b.y1); c.stroke();
      c.strokeStyle = `rgba(255,255,255,${a * 0.9})`;
      c.lineWidth = Math.max(1, b.w * 0.6);
      c.beginPath(); c.moveTo(b.x0, b.y0); c.lineTo(b.x1, b.y1); c.stroke();
    }
  }
  drawBolts(dt) {
    const c = this.ctx;
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life -= dt;
      if (b.life <= 0) { this.bolts.splice(i, 1); continue; }
      const a = (b.life / b.max) * (0.6 + Math.random() * 0.4);
      const path = (pts) => { c.beginPath(); c.moveTo(...pts[0]); for (let k = 1; k < pts.length; k++) c.lineTo(...pts[k]); c.stroke(); };
      c.strokeStyle = `rgba(255,230,90,${a * 0.4})`; c.lineWidth = 12 * b.w; path(b.pts);
      c.strokeStyle = `rgba(255,250,200,${a})`; c.lineWidth = 3.5 * b.w; path(b.pts);
      c.lineWidth = 1.6 * b.w;
      for (const br of b.branches) path(br);
    }
  }

  drawParts(dt) {
    const c = this.ctx;
    const tx = this.cx, ty = this.cy;
    const ps = this.parts;
    let w = 0;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      p.t += dt;
      if (p.t >= p.life) continue;
      const k = p.t / p.life;
      switch (p.k) {
        case 'glow': {
          if (p.drift) { p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt; }
          const s = p.size * (p.drift ? 1 - k * 0.5 : 1 + k * 0.6);
          this.drawGlow(p.x, p.y, s, p.col, (1 - k) * (p.drift ? 0.8 : 1));
          break;
        }
        case 'spark': {
          p.vy += (p.g || 0) * dt;
          p.x += p.vx * dt; p.y += p.vy * dt;
          p.vx *= 1 - dt * 2.5; p.vy *= 1 - dt * 2.5;
          c.strokeStyle = p.col.replace('rgb(', 'rgba(').replace(')', `,${1 - k})`);
          c.lineWidth = p.w;
          c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.vx * p.len, p.y - p.vy * p.len); c.stroke();
          break;
        }
        case 'ring': {
          const rr = p.r + p.vr * ease.outCubic(k) * p.life;
          c.strokeStyle = p.col.replace('rgb(', 'rgba(').replace(')', `,${(1 - k) * 0.9})`);
          c.lineWidth = p.w * (1 - k) + 0.5;
          c.beginPath(); c.arc(p.x, p.y, rr, 0, TAU); c.stroke();
          break;
        }
        case 'shard': {
          p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
          c.globalCompositeOperation = 'source-over';
          c.globalAlpha = 1 - k * k;
          c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
          c.fillStyle = p.col;
          c.beginPath(); c.moveTo(...p.poly[0]); c.lineTo(...p.poly[1]); c.lineTo(...p.poly[2]); c.closePath(); c.fill();
          c.restore();
          c.globalAlpha = 1;
          c.globalCompositeOperation = 'lighter';
          break;
        }
        case 'coin': {
          if (p.t < p.delay) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - dt * 4; p.vy *= 1 - dt * 4; }
          else {
            const kk = clamp((p.t - p.delay) / (p.life - p.delay), 0, 1);
            const e2 = kk * kk;
            p.x += (tx - p.x) * Math.min(1, e2 * 0.5 + dt * 6);
            p.y += (ty - p.y) * Math.min(1, e2 * 0.5 + dt * 6);
          }
          this.drawGlow(p.x, p.y, 16, p.col, 0.95);
          break;
        }
        default: this.drawPartX(p, k);
      }
      ps[w++] = p;
    }
    ps.length = w;
  }

  drawNums(dt) {
    const c = this.ctx;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    const ns = this.nums;
    let w = 0;
    for (let i = 0; i < ns.length; i++) {
      const n = ns[i];
      n.t += dt;
      if (n.t >= n.life) continue;
      n.x += n.vx * dt; n.y += n.vy * dt; n.vy += 60 * dt; n.vx *= 1 - dt * 3;
      const k = n.t / n.life;
      const pop = n.t < 0.12 ? 1 + (1 - n.t / 0.12) * (0.6 + n.tier * 0.25) : 1;
      const a = (k > 0.65 ? 1 - (k - 0.65) / 0.35 : 1) * n.alpha;
      const size = n.size * pop;
      c.globalAlpha = a;
      c.font = `900 ${size}px ui-rounded, "SF Pro Rounded", -apple-system, "Hiragino Maru Gothic ProN", sans-serif`;
      c.lineWidth = Math.max(3, size * 0.2);
      c.strokeStyle = 'rgba(8,6,24,0.85)';
      c.strokeText(n.text, n.x, n.y);
      c.fillStyle = n.rainbow ? `hsl(${(this.time * 400 + n.x) % 360},100%,70%)` : n.col;
      c.fillText(n.text, n.x, n.y);
      if (n.label) {
        const ls = Math.max(12, size * 0.5);
        c.font = `900 ${ls}px -apple-system, "Hiragino Sans", sans-serif`;
        c.lineWidth = Math.max(3, ls * 0.25);
        c.strokeText(n.label, n.x, n.y - size * 0.75);
        c.fillText(n.label, n.x, n.y - size * 0.75);
      }
      ns[w++] = n;
    }
    ns.length = w;
    c.globalAlpha = 1;
  }

  clearFx() {
    this.parts.length = 0; this.nums.length = 0; this.beams.length = 0; this.bolts.length = 0; this.timers.length = 0;
    this.flash = 0; this.shake = 0;
  }
}

// ───── 色ユーティリティ ─────
const rgbCache = new Map();
export function hexToRgb(hex) {
  let v = rgbCache.get(hex);
  if (v) return v;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  v = `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  rgbCache.set(hex, v);
  return v;
}
export function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `${Math.round(f(0) * 255)},${Math.round(f(8) * 255)},${Math.round(f(4) * 255)}`;
}

// 衛星の編成・特殊ボス・必殺技・装備の描画 (render-v3.js)
Object.assign(Renderer.prototype, RenderV3);
// v3.1 の演出 (render-fx.js): 元の処理を残して上書きする
Renderer.prototype._onKillBase = Renderer.prototype.onKill;
Renderer.prototype._onSpawnBase = Renderer.prototype.onSpawn;
Renderer.prototype._dmgBase = Renderer.prototype.damageNumber;
Object.assign(Renderer.prototype, RenderFX);
