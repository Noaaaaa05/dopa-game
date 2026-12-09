// タイトル画面の背景: ゆっくり流れる星雲・視差のある星・巨大な結晶 (進行で黒き穴・虹の核に変わる)・光の軌道
const TAU = Math.PI * 2;

export class TitleBg {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d');
    this.t = 0; this.stage = 0; this.bgAnim = true; this.quality = 'high';
    this.px = 0; this.py = 0; this.tx = 0; this.ty = 0;
    window.addEventListener('pointermove', (e) => { this.tx = (e.clientX / window.innerWidth - 0.5); this.ty = (e.clientY / window.innerHeight - 0.5); }, { passive: true });
    this.resize();
  }
  /** 進行度で背景を変える: 0 通常 / 1 転生 / 2 覚醒 / 3 超越 (黒き穴) / 4 次元 / 5 創世 (虹) */
  setProgress(meta) {
    let s = 0;
    for (let k = 1; k <= 5; k++) if (meta.L && meta.L[k] && meta.L[k].total && !meta.L[k].total.zero) s = k;
    if ((meta.universe || 0) > 0) s = 5;
    if (s !== this.stage) { this.stage = s; this.buildNebula(); }
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = this.cv.clientWidth || window.innerWidth; this.H = this.cv.clientHeight || window.innerHeight;
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr;
    this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = this.quality === 'low' ? 90 : 180;
    this.stars = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), z: 0.15 + Math.random() * 0.85, tw: Math.random() * 6 }));
    this.dust = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), v: 0.004 + Math.random() * 0.01, s: 0.5 + Math.random() * 1.5 }));
    this.shards = Array.from({ length: 6 }, () => ({ x: Math.random() * this.W, y: Math.random() * this.H, s: 5 + Math.random() * 12, h: [200, 280, 320, 45][Math.floor(Math.random() * 4)], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.5, vy: -5 - Math.random() * 8 }));
    this.orbits = Array.from({ length: 4 }, (_, i) => ({ rx: 0.42 + i * 0.13, ry: 0.11 + i * 0.035, tilt: -0.25 + i * 0.12, sp: 0.25 - i * 0.04, ph: Math.random() * TAU }));
    this.buildNebula();
  }
  buildNebula() {
    const w = Math.ceil(this.W / 2), h = Math.ceil(this.H / 2);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    const hues = [[225, 285, 320], [30, 285, 330], [190, 220, 50], [270, 300, 200], [200, 260, 170], [0, 120, 240]][this.stage] || [225, 285, 320];
    x.globalCompositeOperation = 'lighter';
    let seed = 7 + this.stage * 13;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 9; i++) {
      const px = rnd() * w, py = rnd() * h * 0.85, rr = (0.25 + rnd() * 0.45) * Math.max(w, h);
      const hh = hues[i % 3];
      const g = x.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, `hsla(${hh},80%,50%,${0.12 + rnd() * 0.1})`);
      g.addColorStop(0.5, `hsla(${hh},80%,30%,0.05)`);
      g.addColorStop(1, 'hsla(0,0%,0%,0)');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
    }
    // 暗い塵の帯
    x.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 4; i++) {
      const py = h * (0.3 + rnd() * 0.5);
      const g = x.createLinearGradient(0, py - 40, 0, py + 40);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(2,2,10,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.save(); x.translate(w / 2, py); x.rotate((rnd() - 0.5) * 0.6); x.fillRect(-w, -40, w * 2, 80); x.restore();
    }
    this.neb = c;
  }
  frame(dt) {
    // 背景アニメーションがオフの時は止める (1秒ごとに描き直すだけ)
    if (!this.bgAnim) { this.acc = (this.acc || 0) + dt; if (this.acc < 1 && this.drawn) return; this.acc = 0; dt = 0; }
    this.drawn = true;
    const c = this.c, W = this.W, H = this.H;
    this.t += dt;
    const t = this.t;
    this.px += (this.tx - this.px) * Math.min(1, dt * 2); this.py += (this.ty - this.py) * Math.min(1, dt * 2);
    const bg = c.createRadialGradient(W / 2, H * 0.25, 0, W / 2, H * 0.3, Math.max(W, H) * 0.95);
    bg.addColorStop(0, '#171a4a'); bg.addColorStop(0.4, '#0b0d2a'); bg.addColorStop(1, '#03040b');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    // 星雲 (ゆっくり流れて、わずかに視差)
    const ox = Math.sin(t * 0.03) * 20 - this.px * 14, oy = Math.cos(t * 0.025) * 12 - this.py * 10;
    c.globalAlpha = 0.95;
    c.drawImage(this.neb, ox - 30, oy - 30, W + 60, H + 60);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'lighter';
    // 星 (奥行きで視差)
    for (const s of this.stars) {
      s.tw += dt * (1 + s.z * 2);
      const x = ((s.x * W - this.px * 40 * s.z + t * 2 * s.z) % W + W) % W, y = s.y * H - this.py * 30 * s.z;
      c.fillStyle = `rgba(220,235,255,${(0.25 + 0.6 * s.z) * (0.6 + 0.4 * Math.sin(s.tw))})`;
      const sz = s.z > 0.85 ? 2 : 1.1;
      c.fillRect(x, y, sz, sz);
    }
    // 中心の象徴
    const cx = W / 2 - this.px * 18, cy = Math.min(H * 0.24, 210) - this.py * 12;
    const R = Math.min(W, H) * 0.24;
    this.drawOrbits(cx, cy, R, true);
    if (this.stage >= 3 && this.stage < 5) this.drawBlackHole(cx, cy, R);
    else this.drawCrystal(cx, cy, R);
    this.drawOrbits(cx, cy, R, false);
    // 立ち上る光の粒
    for (const d of this.dust) {
      d.y -= d.v * dt; if (d.y < -0.02) { d.y = 1.02; d.x = Math.random(); }
      const g = this.stage >= 1 ? '255,222,150' : '160,220,255';
      c.fillStyle = `rgba(${g},${0.35 + 0.3 * Math.sin(t * 2 + d.x * 9)})`;
      c.fillRect(d.x * W, d.y * H, d.s, d.s * 2);
    }
    // 漂う結晶
    for (const s of this.shards) {
      s.y += s.vy * dt; s.r += s.vr * dt;
      if (s.y < -30) { s.y = H + 30; s.x = Math.random() * W; }
      c.save(); c.translate(s.x - this.px * 26, s.y); c.rotate(s.r);
      c.fillStyle = `hsla(${s.h},80%,60%,.14)`;
      c.strokeStyle = `hsla(${s.h},100%,80%,.3)`;
      c.beginPath(); c.moveTo(0, -s.s * 1.6); c.lineTo(s.s, 0); c.lineTo(0, s.s * 1.6); c.lineTo(-s.s, 0); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
    // 次元昇華後: 空間の格子が揺らぐ
    if (this.stage === 4) {
      c.strokeStyle = 'rgba(120,220,255,0.06)'; c.lineWidth = 1;
      c.beginPath();
      for (let i = 0; i <= 10; i++) { const y = (i / 10) * H; c.moveTo(0, y + Math.sin(t + i) * 6); c.quadraticCurveTo(W / 2, y + Math.sin(t * 0.7 + i) * 26, W, y + Math.cos(t + i) * 6); }
      c.stroke();
    }
    c.globalCompositeOperation = 'source-over';
  }
  drawOrbits(cx, cy, R, back) {
    const c = this.c, t = this.t;
    const col = this.stage >= 1 ? '245,215,138' : '150,220,255';
    for (const o of this.orbits) {
      c.save(); c.translate(cx, cy); c.rotate(o.tilt);
      c.strokeStyle = `rgba(${col},${back ? 0.08 : 0.16})`; c.lineWidth = 1;
      c.beginPath(); c.ellipse(0, 0, this.W * o.rx, this.W * o.ry, 0, back ? Math.PI : 0, back ? TAU : Math.PI); c.stroke();
      // 軌道を走る光
      const a = o.ph + t * o.sp;
      const sinA = Math.sin(a);
      if ((sinA < 0) === back) {
        const x = Math.cos(a) * this.W * o.rx, y = sinA * this.W * o.ry;
        const g = c.createRadialGradient(x, y, 0, x, y, 14);
        g.addColorStop(0, `rgba(255,255,255,${back ? 0.4 : 0.9})`); g.addColorStop(1, `rgba(${col},0)`);
        c.fillStyle = g; c.fillRect(x - 14, y - 14, 28, 28);
      }
      c.restore();
    }
  }
  drawCrystal(cx, cy, R) {
    const c = this.c, t = this.t;
    const rainbow = this.stage >= 5;
    const glow = c.createRadialGradient(cx, cy, 0, cx, cy, R * 2.2);
    glow.addColorStop(0, rainbow ? `hsla(${(t * 40) % 360},90%,70%,0.35)` : this.stage >= 1 ? 'rgba(255,210,140,0.28)' : 'rgba(120,200,255,0.3)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = glow; c.fillRect(cx - R * 2.2, cy - R * 2.2, R * 4.4, R * 4.4);
    // 回転する結晶 (面ごとに明るさを変えて立体に見せる)
    const n = 6, rot = t * 0.25;
    const h = R * 0.95, w = R * 0.52;
    for (let i = 0; i < n; i++) {
      const a0 = rot + (i / n) * TAU, a1 = rot + ((i + 1) / n) * TAU;
      const x0 = Math.cos(a0) * w, x1 = Math.cos(a1) * w;
      const z = Math.sin((a0 + a1) / 2);
      if (z < -0.1) continue;
      const l = 0.35 + 0.5 * (Math.cos((a0 + a1) / 2 + 0.8) * 0.5 + 0.5);
      const hue = rainbow ? (i * 60 + t * 30) % 360 : this.stage >= 1 ? 40 + i * 6 : 195 + i * 8;
      for (const dir of [-1, 1]) {
        c.beginPath();
        c.moveTo(cx, cy + dir * h);
        c.lineTo(cx + x0, cy + Math.sin(a0) * w * 0.18);
        c.lineTo(cx + x1, cy + Math.sin(a1) * w * 0.18);
        c.closePath();
        c.fillStyle = `hsla(${hue},80%,${(dir < 0 ? 45 : 30) + l * 35}%,${0.35 + 0.25 * z})`;
        c.fill();
        c.strokeStyle = `hsla(${hue},100%,88%,${0.25 + 0.35 * z})`;
        c.lineWidth = 1; c.stroke();
      }
    }
    // 中心の光
    const core = c.createRadialGradient(cx, cy, 0, cx, cy, R * 0.5);
    core.addColorStop(0, 'rgba(255,255,255,0.9)'); core.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = core; c.fillRect(cx - R * 0.5, cy - R * 0.5, R, R);
  }
  drawBlackHole(cx, cy, R) {
    const c = this.c, t = this.t;
    // 降着円盤 (奥側)
    c.save(); c.translate(cx, cy); c.rotate(-0.2);
    for (let i = 0; i < 5; i++) {
      c.strokeStyle = `hsla(${30 + i * 8},100%,${60 + i * 5}%,${0.25 - i * 0.03})`;
      c.lineWidth = R * 0.12;
      c.beginPath(); c.ellipse(0, 0, R * (1.3 + i * 0.18), R * (0.3 + i * 0.04), 0, Math.PI, TAU); c.stroke();
    }
    c.restore();
    // 重力レンズの光輪
    const lens = c.createRadialGradient(cx, cy, R * 0.45, cx, cy, R * 1.1);
    lens.addColorStop(0, 'rgba(255,200,140,0.7)'); lens.addColorStop(0.3, 'rgba(255,150,90,0.2)'); lens.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = lens; c.fillRect(cx - R * 1.2, cy - R * 1.2, R * 2.4, R * 2.4);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#000';
    c.beginPath(); c.arc(cx, cy, R * 0.48, 0, TAU); c.fill();
    c.globalCompositeOperation = 'lighter';
    c.strokeStyle = 'rgba(255,230,200,0.85)'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(cx, cy, R * 0.5, 0, TAU); c.stroke();
    // 降着円盤 (手前側)
    c.save(); c.translate(cx, cy); c.rotate(-0.2);
    for (let i = 0; i < 5; i++) {
      c.strokeStyle = `hsla(${30 + i * 8},100%,${65 + i * 5}%,${0.4 - i * 0.05})`;
      c.lineWidth = R * 0.12;
      c.beginPath(); c.ellipse(0, 0, R * (1.3 + i * 0.18), R * (0.3 + i * 0.04), 0, 0, Math.PI); c.stroke();
    }
    // 回る光の粒
    for (let i = 0; i < 14; i++) {
      const a = t * (1.2 - i * 0.03) + i * 0.45;
      const x = Math.cos(a) * R * (1.3 + (i % 4) * 0.2), y = Math.sin(a) * R * (0.3 + (i % 4) * 0.05);
      c.fillStyle = 'rgba(255,240,210,0.9)'; c.fillRect(x - 1, y - 1, 2, 2);
    }
    c.restore();
  }
}
