// v3 の描画: 敵の周りを回る衛星と種類ごとの攻撃・特殊ボスの障壁/眷属/オーラ・必殺技・装備ドロップの光柱
import { SAT_TYPES } from './sats.js';
import { ART_MAP } from './sats.js';
import { GRAR } from './gear.js';
import { BOSS_KINDS } from './world.js';

const TAU = Math.PI * 2;
const rgbOf = (hex) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
};
const RGB = {};
for (const k in SAT_TYPES) RGB[k] = rgbOf(SAT_TYPES[k].color);

export const RenderV3 = {
  /** 演出の量 (設定): high 1 / mid 0.6 / low 0.3 */
  fxk() { return this.fxLevel === 'low' ? 0.3 : this.fxLevel === 'mid' ? 0.6 : 1; },
  // ───── 衛星 ─────
  satOrbit(i, n) {
    const R = this.vis ? this.vis.R : 60;
    const sp = 0.55 + (i % 3) * 0.07;
    const a = this.time * sp + (i / Math.max(1, n)) * TAU;
    const rx = R * 1.8 + 14 + (i % 2) * 10, ry = rx * 0.36;
    return { x: this.ex + Math.cos(a) * rx, y: this.ey + this.bob() + Math.sin(a) * ry, front: Math.sin(a) > 0, a };
  },
  /** 衛星の本体。種類ごとに形と色が違う */
  satShape(type, x, y, s, front) {
    const c = this.ctx, col = SAT_TYPES[type] ? SAT_TYPES[type].color : '#ffffff';
    const rgb = RGB[type] || '255,255,255';
    c.globalCompositeOperation = 'lighter';
    this.drawGlow(x, y, s * (front ? 4.2 : 3), `rgb(${rgb})`, front ? 0.8 : 0.45);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = front ? 1 : 0.6;
    c.fillStyle = col; c.strokeStyle = col; c.lineWidth = 1.4;
    c.save(); c.translate(x, y);
    const t = this.time;
    switch (type) {
      case 'missile': c.rotate(t * 2); c.beginPath(); c.moveTo(0, -s * 1.3); c.lineTo(s, s); c.lineTo(-s, s); c.closePath(); c.fill(); break;
      case 'laser': c.beginPath(); c.arc(0, 0, s, 0, TAU); c.stroke(); c.beginPath(); c.arc(0, 0, s * 0.35, 0, TAU); c.fill(); break;
      case 'fire': c.beginPath(); c.moveTo(0, -s * 1.5); c.quadraticCurveTo(s * 1.1, 0, 0, s); c.quadraticCurveTo(-s * 1.1, 0, 0, -s * 1.5); c.fill(); break;
      case 'frost': c.rotate(t); for (let k = 0; k < 3; k++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(-s * 1.2, 0); c.lineTo(s * 1.2, 0); c.stroke(); } break;
      case 'thunder': c.beginPath(); c.moveTo(s * 0.3, -s * 1.3); c.lineTo(-s * 0.6, s * 0.1); c.lineTo(0, s * 0.1); c.lineTo(-s * 0.3, s * 1.3); c.lineTo(s * 0.6, -s * 0.1); c.lineTo(0, -s * 0.1); c.closePath(); c.fill(); break;
      case 'gold': c.rotate(t * 3); c.fillRect(-s * 0.8, -s * 0.8, s * 1.6, s * 1.6); break;
      case 'crit': c.rotate(t * 1.5); c.fillRect(-s * 1.2, -s * 0.25, s * 2.4, s * 0.5); c.fillRect(-s * 0.25, -s * 1.2, s * 0.5, s * 2.4); break;
      case 'gravity': c.beginPath(); c.arc(0, 0, s * 0.7, 0, TAU); c.fill(); c.beginPath(); c.ellipse(0, 0, s * 1.6, s * 0.5, t, 0, TAU); c.stroke(); break;
      case 'shield': c.rotate(t * 0.5); c.beginPath(); for (let k = 0; k < 6; k++) { const a = k * TAU / 6; c[k ? 'lineTo' : 'moveTo'](Math.cos(a) * s * 1.2, Math.sin(a) * s * 1.2); } c.closePath(); c.stroke(); break;
      case 'support': c.beginPath(); c.arc(0, 0, s * 0.8, 0, TAU); c.fill(); c.globalAlpha *= 0.5; c.beginPath(); c.arc(0, 0, s * 1.6 + Math.sin(t * 4) * 2, 0, TAU); c.stroke(); break;
      case 'drone': for (let k = 0; k < 3; k++) { const a = t * 4 + k * TAU / 3; c.beginPath(); c.arc(Math.cos(a) * s, Math.sin(a) * s, s * 0.4, 0, TAU); c.fill(); } break;
      default: c.rotate(Math.PI / 4 + t); c.fillRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
    }
    c.restore();
    c.globalAlpha = 1;
  },
  drawFormation(front) {
    const f = this.g.form;
    const r = this.g.run;
    if (!f || !f.length || !r || !this.vis || this.vis.dead || this.g.S.autoZero) return;
    const n = f.length;
    const s = Math.max(4, (this.vis.R || 60) * 0.075);
    for (let i = 0; i < n; i++) {
      const p = this.satOrbit(i, n);
      if (p.front !== front) continue;
      this.satShape(f[i].def.type, p.x, p.y, s * (f[i].o.ev ? 1.2 : 1), front);
    }
  },
  onSatShot({ i, type, tier }) {
    const f = this.g.form;
    if (!f || !f[i] || !this.vis) return;
    const k = this.fxk();
    if (k < 0.5 && Math.random() > k * 1.6) return;
    const p = this.satOrbit(i, f.length);
    const [x, y] = this.hitPoint();
    const rgb = RGB[type] || '255,255,255';
    const col = `rgb(${rgb})`;
    switch (type) {
      case 'missile': {
        // 弾が飛んでいって爆発
        const tt = 0.22;
        this.add({ k: 'glow', x: p.x, y: p.y, vx: (x - p.x) / tt, vy: (y - p.y) / tt, size: 18, col, life: tt, drift: true });
        this.timers.push({ t: tt, fn: () => {
          this.add({ k: 'glow', x, y, size: 120 * (0.6 + 0.4 * k), col: 'rgb(255,170,80)', life: 0.25 });
          this.add({ k: 'ring', x, y, r: 6, vr: 260, w: 4, col: 'rgb(255,190,110)', life: 0.3 });
          this.addShake(2.5);
        } });
        break;
      }
      case 'gravity': {
        this.beams.push({ x0: p.x, y0: p.y, x1: x, y1: y, life: 0.12, max: 0.12, w: 2.4, col: rgb });
        this.add({ k: 'ring', x: this.ex, y: this.ey, r: (this.vis.R || 60) * 1.6, vr: -(this.vis.R || 60) * 3, w: 3, col, life: 0.35 });
        break;
      }
      case 'gold': {
        this.beams.push({ x0: p.x, y0: p.y, x1: x, y1: y, life: 0.1, max: 0.1, w: 1.6, col: rgb });
        for (let j = 0; j < 3 * k; j++) { const a = Math.random() * TAU, sp = 80 + Math.random() * 160; this.add({ k: 'coin', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 0.9, t: 0, delay: 0.2, col: 'rgb(255,215,80)' }); }
        break;
      }
      case 'drone': {
        for (let j = 0; j < 3; j++) this.timers.push({ t: j * 0.05, fn: () => { const [hx, hy] = this.hitPoint(); this.beams.push({ x0: p.x, y0: p.y, x1: hx, y1: hy, life: 0.06, max: 0.06, w: 1, col: rgb }); } });
        break;
      }
      case 'fire': case 'frost': {
        this.beams.push({ x0: p.x, y0: p.y, x1: x, y1: y, life: 0.13, max: 0.13, w: 2.6, col: rgb });
        for (let j = 0; j < 5 * k; j++) { const a = Math.random() * TAU, sp = 60 + Math.random() * 140; this.add({ k: 'glow', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (type === 'fire' ? 60 : 0), size: 14, col, life: 0.45, drift: true }); }
        break;
      }
      case 'thunder': {
        if (Math.random() < 0.5 * k) this.bolt(p.x, p.y, x, y, 0.45);
        else this.beams.push({ x0: p.x, y0: p.y, x1: x, y1: y, life: 0.1, max: 0.1, w: 2, col: rgb });
        break;
      }
      case 'crit': case 'laser': {
        this.beams.push({ x0: p.x, y0: p.y, x1: x, y1: y, life: 0.14, max: 0.14, w: 2.2 + (tier || 0), col: rgb });
        if (tier >= 2) this.add({ k: 'ring', x, y, r: 6, vr: 200, w: 2, col, life: 0.25 });
        break;
      }
      default:
        this.beams.push({ x0: p.x, y0: p.y, x1: x, y1: y, life: 0.1, max: 0.1, w: 1.8, col: rgb });
    }
    this.add({ k: 'glow', x: p.x, y: p.y, size: 26, col, life: 0.12 });
  },

  // ───── 特殊ボスの障壁・眷属・オーラ ─────
  drawBossFx(front) {
    const r = this.g.run;
    const v = this.vis;
    if (!r || !v || v.dead) return;
    const e = r.enemy;
    if (!e || e !== v.e) return;
    const c = this.ctx;
    const R = v.R;
    const x = this.ex, y = this.ey + this.bob();
    if (!front) {
      if (e.sp || e.ev) {
        // 種類の色の魔法陣
        const col = e.ev === 'raid' ? '#ff5a6e' : BOSS_KINDS[e.kind] ? BOSS_KINDS[e.kind].color : '#ffcc4d';
        c.save(); c.translate(x, y); c.rotate(this.time * 0.3);
        c.strokeStyle = `rgba(${rgbOf(col)},0.35)`; c.lineWidth = 1.5;
        c.beginPath(); c.arc(0, 0, R * 1.5, 0, TAU); c.stroke();
        c.beginPath();
        for (let k = 0; k <= 5; k++) { const a = (k * 2 * TAU) / 5; c[k ? 'lineTo' : 'moveTo'](Math.cos(a) * R * 1.5, Math.sin(a) * R * 1.5); }
        c.stroke();
        c.restore();
      }
      return;
    }
    // 障壁
    if (e.bar && !e.bar.zero) {
      const k = Math.max(0.25, Math.min(1, 10 ** (e.bar.l - e.maxHp.l) / ((e.ab && e.ab.barrier) || 0.3)));
      c.save(); c.translate(x, y);
      c.strokeStyle = `rgba(140,220,255,${0.35 + 0.35 * k})`; c.lineWidth = 2 + 2 * k;
      c.beginPath();
      for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + this.time * 0.4; c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * R * 1.25, Math.sin(a) * R * 1.12); }
      c.closePath(); c.stroke();
      c.fillStyle = `rgba(120,200,255,${0.06 + 0.06 * Math.sin(this.time * 3)})`; c.fill();
      c.restore();
    }
    // 眷属
    if (e.adds > 0) {
      for (let i = 0; i < e.adds; i++) {
        const a = -this.time * 1.1 + (i / e.adds) * TAU;
        const ox = x + Math.cos(a) * R * 1.05, oy = y - R * 0.95 + Math.sin(a) * R * 0.2;
        c.globalCompositeOperation = 'lighter';
        this.drawGlow(ox, oy, R * 0.45, 'rgb(255,80,120)', 0.6);
        c.globalCompositeOperation = 'source-over';
        c.fillStyle = '#2a0b1c'; c.beginPath(); c.arc(ox, oy, R * 0.1, 0, TAU); c.fill();
        c.fillStyle = '#ff6f9a'; c.beginPath(); c.arc(ox, oy, R * 0.04, 0, TAU); c.fill();
      }
    }
    // 封印中は鎖
    if (r.sealT > 0) {
      c.strokeStyle = `rgba(215,227,255,${0.3 + 0.2 * Math.sin(this.time * 8)})`; c.lineWidth = 2;
      c.setLineDash([6, 6]);
      c.beginPath(); c.arc(this.cx, this.cy, 46, 0, TAU); c.stroke();
      c.setLineDash([]);
    }
  },
  onForm() {
    const x = this.ex, y = this.ey;
    const R = this.vis ? this.vis.R : 60;
    this.doFlash(0.6, '255,120,150');
    this.addShake(18);
    this.add({ k: 'ring', x, y, r: R * 0.5, vr: R * 8, w: 12, col: 'rgb(255,120,160)', life: 0.7 });
    this.add({ k: 'glow', x, y, size: R * 8, col: 'rgb(255,90,140)', life: 0.6 });
    this.hitstop = Math.max(this.hitstop, 0.25);
  },
  onBarrierBreak() {
    const x = this.ex, y = this.ey;
    const R = this.vis ? this.vis.R : 60;
    for (let i = 0; i < 18 * this.fxk(); i++) {
      const a = Math.random() * TAU, sp = 200 + Math.random() * 400, s = 5 + Math.random() * 8;
      this.add({ k: 'shard', x: x + Math.cos(a) * R * 1.2, y: y + Math.sin(a) * R, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 300, rot: 0, vr: (Math.random() - 0.5) * 18, poly: [[0, -s], [s * 0.6, s], [-s * 0.6, s * 0.5]], col: '#aee6ff', life: 0.7 });
    }
    this.doFlash(0.3, '170,230,255');
    this.addShake(9);
  },

  // ───── 必殺技 ─────
  onArt(id) {
    const d = ART_MAP[id];
    if (!d) return;
    const rgb = rgbOf(d.color);
    const col = `rgb(${rgb})`;
    const k = this.fxk();
    const x = this.ex, y = this.ey;
    const R = this.vis ? this.vis.R : 60;
    this.doFlash(0.25 + 0.2 * k, rgb);
    this.add({ k: 'ring', x: this.cx, y: this.cy, r: 10, vr: Math.max(this.W, this.H) * 1.5, w: 8, col, life: 0.55 });
    if (id === 'a_meteor' || id === 'a_starfall' || id === 'a_cosmos') {
      const n = Math.round((id === 'a_cosmos' ? 16 : 8) * (0.5 + 0.5 * k));
      for (let i = 0; i < n; i++) this.timers.push({ t: i * 0.07, fn: () => {
        const [hx, hy] = this.hitPoint();
        const sx = hx + (Math.random() * 0.6 + 0.2) * this.W * 0.5, sy = -20;
        const tt = 0.18;
        this.add({ k: 'glow', x: sx, y: sy, vx: (hx - sx) / tt, vy: (hy - sy) / tt, size: 40, col: 'rgb(255,235,160)', life: tt, drift: true });
        this.timers.push({ t: tt, fn: () => { this.add({ k: 'glow', x: hx, y: hy, size: 140, col: 'rgb(255,230,150)', life: 0.3 }); this.add({ k: 'ring', x: hx, y: hy, r: 8, vr: 300, w: 4, col: 'rgb(255,240,180)', life: 0.35 }); this.addShake(4); } });
      } });
    } else if (id === 'a_thor') {
      this.onThunder({ chains: 6, tier: 3 });
    } else if (id === 'a_gravity' || id === 'a_void' || id === 'a_collapse') {
      for (let i = 0; i < 3; i++) this.add({ k: 'ring', x, y, r: R * (3 + i), vr: -R * (3 + i) * 1.6, w: 6, col, life: 0.6 + i * 0.1 });
      this.add({ k: 'glow', x, y, size: R * 6, col, life: 0.7 });
      this.addShake(12);
    } else if (id === 'a_time' || id === 'a_rewind') {
      this.add({ k: 'ring', x: this.W / 2, y: this.H / 2, r: Math.max(this.W, this.H), vr: -Math.max(this.W, this.H) * 1.4, w: 10, col, life: 0.7 });
      this.doFlash(0.45, rgb);
    } else if (id === 'a_finale' || id === 'a_break') {
      this.beams.push({ x0: this.cx, y0: this.cy, x1: x, y1: y, life: 0.35, max: 0.35, w: 18, col: rgb });
      this.add({ k: 'glow', x, y, size: R * 7, col, life: 0.5 });
      this.addShake(22); this.hitstop = Math.max(this.hitstop, 0.15);
    } else {
      this.add({ k: 'glow', x, y, size: R * 5 * (0.6 + 0.4 * k), col, life: 0.5 });
      const n = Math.round(24 * k);
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, sp = 300 + Math.random() * 400; this.add({ k: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0, len: 0.05, col, life: 0.45, w: 2.5 }); }
    }
  },
  // ───── 装備ドロップの光柱 ─────
  gearDrop(r) {
    const R = GRAR[r];
    if (!R) return;
    const rgb = rgbOf(R.color);
    const col = `rgb(${rgb})`;
    const x = this.ex, y = this.ey + (this.vis ? this.vis.R * 0.4 : 30);
    const big = R.i >= 4;
    this.beams.push({ x0: x, y0: y, x1: x, y1: -20, life: big ? 1.1 : 0.7, max: big ? 1.1 : 0.7, w: big ? 16 : 9, col: rgb });
    this.add({ k: 'glow', x, y, size: big ? 260 : 150, col, life: big ? 0.9 : 0.5 });
    const n = Math.round((big ? 30 : 14) * this.fxk());
    for (let i = 0; i < n; i++) this.add({ k: 'glow', x: x + (Math.random() - 0.5) * 40, y: y - Math.random() * 30, vx: (Math.random() - 0.5) * 30, vy: -80 - Math.random() * 200, size: 10 + Math.random() * 10, col, life: 0.9 + Math.random() * 0.5, drift: true });
    if (big) { this.doFlash(0.35, rgb); this.addShake(8); }
  },
};
