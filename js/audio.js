// WebAudio による効果音・BGM合成 (音声ファイル不要)
const PENTA = [0, 2, 4, 7, 9];
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true; this.bgmOn = true;
    this.sfxVol = 0.8; this.bgmVol = 0.5;
    this.voices = 0; this.voiceWindow = 0;
    this.mode = 'normal'; // normal | boss | rush
    this.bgmRunning = false;
    this.step = 0; this.bar = 0; this.nextTime = 0;
    this.timer = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -14; this.comp.knee.value = 10; this.comp.ratio.value = 6;
      this.comp.attack.value = 0.003; this.comp.release.value = 0.2;
      this.comp.connect(ctx.destination);
      this.sfx = ctx.createGain(); this.sfx.connect(this.comp);
      this.bgm = ctx.createGain(); this.bgm.connect(this.comp);
      // BGM用ディレイ
      this.delay = ctx.createDelay(1); this.delay.delayTime.value = 0.33;
      this.fb = ctx.createGain(); this.fb.gain.value = 0.32;
      this.dlp = ctx.createBiquadFilter(); this.dlp.type = 'lowpass'; this.dlp.frequency.value = 2400;
      this.delay.connect(this.dlp); this.dlp.connect(this.fb); this.fb.connect(this.delay);
      this.dlp.connect(this.bgm);
      // ノイズバッファ
      const len = ctx.sampleRate;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolumes();
    }
    if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    if (this.bgmOn && !this.bgmRunning) this.startBgm();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.sfx.gain.setTargetAtTime(this.sfxOn ? this.sfxVol : 0, t, 0.02);
    this.bgm.gain.setTargetAtTime(this.bgmOn ? this.bgmVol * 0.42 : 0, t, 0.08);
    if (this.bgmOn && !this.bgmRunning && this.ctx.state === 'running') this.startBgm();
  }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
  resume() { if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); }

  ok(priority = 0) {
    if (!this.ctx || !this.sfxOn || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if (now - this.voiceWindow > 0.05) { this.voiceWindow = now; this.voices = 0; }
    if (this.voices > 6 && priority < 1) return false;
    if (this.voices > 14 && priority < 2) return false;
    this.voices++;
    return true;
  }

  // ───── プリミティブ ─────
  tone(o) {
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + (o.slide || o.dur));
    if (o.detune) osc.detune.value = o.detune;
    const a = o.attack || 0.004, vol = o.vol || 0.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
    let node = osc;
    if (o.lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; osc.connect(f); node = f; }
    node.connect(g); g.connect(o.dest || this.sfx);
    osc.start(t); osc.stop(t + a + o.dur + 0.05);
  }
  noise(o) {
    const ctx = this.ctx, t = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
    src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter(); f.type = o.ft || 'bandpass';
    f.frequency.setValueAtTime(o.f || 2000, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    f.Q.value = o.q || 1;
    const g = ctx.createGain();
    const a = o.attack || 0.002;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol || 0.2, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + o.dur);
    src.connect(f); f.connect(g); g.connect(o.dest || this.sfx);
    src.start(t, Math.random() * 0.5); src.stop(t + a + o.dur + 0.05);
  }

  // ───── 効果音 ─────
  hit(combo, tier) {
    if (!this.ok(tier > 0 ? 1 : 0)) return;
    const idx = (Math.max(1, combo) - 1) % 15;
    const m = 67 + Math.floor(idx / 5) * 12 + PENTA[idx % 5];
    const f = mtof(m);
    this.noise({ f: 3200, q: 0.8, dur: 0.035, vol: 0.12, ft: 'highpass' });
    this.tone({ type: 'triangle', f: f, dur: 0.09, vol: 0.11 });
    this.tone({ type: 'sine', f: 180, f1: 60, dur: 0.06, vol: 0.16 });
    if (tier >= 1) {
      this.tone({ type: 'sine', f: f * 2, dur: 0.35, vol: 0.09, delay: 0.01 });
      this.tone({ type: 'sine', f: f * 3.01, dur: 0.25, vol: 0.05, delay: 0.01 });
    }
    if (tier >= 2) {
      this.tone({ type: 'triangle', f: f * 1.5, f1: f * 4, dur: 0.22, slide: 0.18, vol: 0.07, delay: 0.02 });
      this.noise({ f: 6000, q: 2, dur: 0.25, vol: 0.06, f1: 12000, delay: 0.01 });
    }
    if (tier >= 3) {
      this.tone({ type: 'sine', f: 110, f1: 38, dur: 0.5, vol: 0.32 });
      this.tone({ type: 'sawtooth', f: f, f1: f * 2, dur: 0.4, vol: 0.05, lp: 3000 });
    }
    if (tier >= 4) {
      [0, 4, 7, 12].forEach((s, i) => this.tone({ type: 'triangle', f: mtof(m + s), dur: 0.5, vol: 0.06, delay: 0.03 * i }));
    }
  }
  autoShot() {
    if (!this.ok(-1)) return;
    this.tone({ type: 'square', f: 1400, f1: 700, dur: 0.04, vol: 0.025, lp: 2500 });
  }
  burn() {
    if (!this.ok(-1)) return;
    this.noise({ f: 900, q: 0.7, dur: 0.12, vol: 0.05, ft: 'lowpass' });
  }
  kill(type) {
    if (!this.ok(2)) return;
    this.noise({ f: 2600, f1: 400, q: 1.2, dur: 0.28, vol: 0.22 });
    this.tone({ type: 'sine', f: 520, f1: 1300, dur: 0.12, vol: 0.12 });
    this.tone({ type: 'triangle', f: 1046, dur: 0.25, vol: 0.06, delay: 0.05 });
    if (type === 'golden') [0, 4, 7, 12, 16].forEach((s, i) => this.tone({ type: 'sine', f: mtof(84 + s), dur: 0.3, vol: 0.07, delay: 0.04 * i }));
    if (type === 'elite') this.tone({ type: 'sine', f: 90, f1: 40, dur: 0.5, vol: 0.3 });
  }
  bossKill() {
    if (!this.ctx || !this.sfxOn) return;
    this.tone({ type: 'sine', f: 140, f1: 28, dur: 1.2, vol: 0.5 });
    this.noise({ f: 1800, f1: 120, q: 0.6, dur: 1.4, vol: 0.35, ft: 'lowpass' });
    [60, 64, 67, 72, 76, 79, 84].forEach((m, i) => this.tone({ type: 'triangle', f: mtof(m), dur: 0.9, vol: 0.07, delay: 0.15 + i * 0.06 }));
  }
  buy(milestone) {
    if (!this.ok(1)) return;
    this.tone({ type: 'sine', f: 1318, dur: 0.06, vol: 0.09 });
    this.tone({ type: 'sine', f: 1975, dur: 0.12, vol: 0.08, delay: 0.05 });
    if (milestone) [72, 76, 79, 84].forEach((m, i) => this.tone({ type: 'triangle', f: mtof(m), dur: 0.35, vol: 0.08, delay: 0.08 + i * 0.05 }));
  }
  denied() {
    if (!this.ok(1)) return;
    this.tone({ type: 'square', f: 180, dur: 0.08, vol: 0.05, lp: 900 });
  }
  ui() {
    if (!this.ok(1)) return;
    this.tone({ type: 'sine', f: 1500, dur: 0.035, vol: 0.06 });
  }
  cardAppear(rar) {
    if (!this.ok(2)) return;
    const seq = rar === 'L' ? [72, 76, 79, 83, 86, 91] : rar === 'E' ? [69, 72, 76, 81] : [67, 71, 74];
    seq.forEach((m, i) => this.tone({ type: 'triangle', f: mtof(m), dur: 0.4, vol: 0.06, delay: i * 0.06 }));
    if (rar === 'L') this.noise({ f: 8000, q: 1, dur: 1.2, vol: 0.06, f1: 3000 });
  }
  cardPick(rar) {
    if (!this.ok(2)) return;
    [0, 7, 12, 19].forEach((s, i) => this.tone({ type: 'sine', f: mtof(72 + s), dur: 0.5, vol: 0.08, delay: i * 0.05 }));
    this.noise({ f: 5000, f1: 12000, q: 1, dur: 0.4, vol: 0.05 });
    if (rar === 'L' || rar === 'E') this.tone({ type: 'sine', f: 100, f1: 50, dur: 0.6, vol: 0.25 });
  }
  rushStart() {
    if (!this.ok(2)) return;
    this.tone({ type: 'sawtooth', f: 150, f1: 1400, dur: 0.6, slide: 0.55, vol: 0.09, lp: 4000 });
    this.noise({ f: 400, f1: 8000, q: 1, dur: 0.7, vol: 0.12 });
    [62, 69, 74, 78, 81].forEach((m, i) => this.tone({ type: 'triangle', f: mtof(m), dur: 0.7, vol: 0.06, delay: 0.25 + i * 0.04 }));
  }
  rushReady() {
    if (!this.ok(2)) return;
    [76, 83, 88].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m), dur: 0.25, vol: 0.07, delay: i * 0.07 }));
  }
  thunder() {
    if (!this.ok(1)) return;
    this.noise({ f: 1400, q: 0.5, dur: 0.35, vol: 0.28, f1: 300 });
    this.noise({ f: 6000, q: 3, dur: 0.08, vol: 0.12, ft: 'highpass' });
    this.tone({ type: 'sine', f: 70, f1: 35, dur: 0.4, vol: 0.25 });
  }
  shatter() {
    if (!this.ok(1)) return;
    this.noise({ f: 7000, q: 4, dur: 0.3, vol: 0.18 });
    [96, 100, 103, 108].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m - 12), dur: 0.2, vol: 0.05, delay: i * 0.025 }));
  }
  flare() {
    if (!this.ok(2)) return;
    this.noise({ f: 600, f1: 3000, q: 0.6, dur: 0.6, vol: 0.3, ft: 'lowpass' });
    this.tone({ type: 'sine', f: 90, f1: 30, dur: 0.7, vol: 0.35 });
  }
  star() {
    if (!this.ok(2)) return;
    [84, 88, 91, 96, 100].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m), dur: 0.3, vol: 0.06, delay: i * 0.045 }));
  }
  starAppear() {
    if (!this.ok(1)) return;
    [91, 96].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m), dur: 0.5, vol: 0.04, delay: i * 0.12 }));
  }
  comboMilestone(n) {
    if (!this.ok(2)) return;
    const base = 72 + Math.min(12, Math.floor(Math.log2(n / 10 + 1)) * 2);
    [0, 4, 7, 12].forEach((s, i) => this.tone({ type: 'triangle', f: mtof(base + s), dur: 0.3, vol: 0.07, delay: i * 0.04 }));
  }
  warning() {
    if (!this.ctx || !this.sfxOn) return;
    for (let i = 0; i < 3; i++) this.tone({ type: 'square', f: 440, f1: 330, dur: 0.22, vol: 0.06, lp: 1500, delay: i * 0.32 });
  }
  fail() {
    if (!this.ctx || !this.sfxOn) return;
    [67, 63, 60, 55].forEach((m, i) => this.tone({ type: 'triangle', f: mtof(m), dur: 0.45, vol: 0.09, delay: i * 0.16 }));
  }
  achieve() {
    if (!this.ok(2)) return;
    [79, 84, 88, 91].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m), dur: 0.4, vol: 0.06, delay: i * 0.07 }));
  }
  /** 階層リセット: 深い上昇音 + 和音 (階層が上がるほど重厚に) */
  prestige(k = 1) {
    if (!this.ok(3)) return;
    const root = [0, 60, 57, 55, 52, 48][k] || 60;
    this.tone({ type: 'sine', f: 55, f1: 30, dur: 2.2, vol: 0.3 });
    this.tone({ type: 'sawtooth', f: 80, f1: 1200 + k * 200, dur: 1.4, slide: 1.2, vol: 0.06, lp: 3000 });
    this.noise({ f: 200, f1: 9000, q: 0.8, dur: 1.6, vol: 0.1 });
    [0, 7, 12, 16, 19, 24].forEach((s, i) => this.tone({ type: 'triangle', f: mtof(root + s), dur: 1.8, vol: 0.05, delay: 0.5 + i * 0.09 }));
    [24, 28, 31, 36].forEach((s, i) => this.tone({ type: 'sine', f: mtof(root + s), dur: 1.2, vol: 0.04, delay: 1.1 + i * 0.12 }));
  }
  /** 新しい階層・機能の解放 */
  unlockFx() {
    if (!this.ok(2)) return;
    [72, 79, 84, 88, 91, 96].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m), dur: 0.6, vol: 0.06, delay: i * 0.08 }));
    this.noise({ f: 3000, f1: 12000, q: 1, dur: 0.8, vol: 0.05, delay: 0.3 });
  }
  /** 高レア星紋の獲得 (rank: 4=伝説 … 8=創世) */
  rareGet(rank = 5) {
    if (!this.ok(3)) return;
    this.tone({ type: 'sine', f: 70, f1: 35, dur: 1.2, vol: 0.28 });
    const base = 67 + Math.min(4, rank - 4) * 2;
    [0, 4, 7, 12, 16, 19, 24].slice(0, 3 + Math.min(4, rank - 3)).forEach((s, i) => this.tone({ type: 'triangle', f: mtof(base + s), dur: 0.9, vol: 0.06, delay: 0.15 + i * 0.07 }));
    this.noise({ f: 6000, f1: 14000, q: 1, dur: 1, vol: 0.06, delay: 0.1 });
  }
  /** スキル習得 */
  skill(big = false) {
    if (!this.ok(1)) return;
    [76, 83].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m + (big ? 5 : 0)), dur: 0.22, vol: 0.06, delay: i * 0.06 }));
    if (big) this.tone({ type: 'sine', f: 90, f1: 45, dur: 0.6, vol: 0.2 });
  }
  coins(n = 1) {
    if (!this.ok(1)) return;
    for (let i = 0; i < Math.min(6, n); i++) this.tone({ type: 'sine', f: mtof(88 + (i % 3) * 3), dur: 0.08, vol: 0.05, delay: i * 0.05 });
  }

  // ───── BGM (簡易シーケンサ) ─────
  setMode(m) { this.mode = m; }
  startBgm() {
    if (!this.ctx || this.bgmRunning) return;
    this.bgmRunning = true;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.step = 0; this.bar = 0;
    this.timer = setInterval(() => this.schedule(), 30);
  }
  stopBgm() { clearInterval(this.timer); this.bgmRunning = false; }

  schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.bgmOn) return;
    if (this.nextTime < ctx.currentTime - 0.5) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.15) {
      this.playStep(this.step, this.nextTime);
      const bpm = this.mode === 'rush' ? 136 : this.mode === 'boss' ? 118 : 104;
      this.nextTime += 60 / bpm / 4;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar = (this.bar + 1) % 4;
    }
  }

  playStep(s, t) {
    const ctx = this.ctx;
    const NORMAL = [[50, 53, 57, 60, 64], [46, 50, 53, 57, 62], [53, 57, 60, 64, 67], [48, 52, 55, 57, 64]];
    const BOSS = [[50, 53, 57, 62, 65], [46, 50, 53, 58, 62], [43, 46, 50, 55, 58], [45, 49, 52, 57, 61]];
    const prog = this.mode === 'boss' ? BOSS : NORMAL;
    const ch = prog[this.bar];
    const out = this.bgm;
    const v = (vol, type, f, dur, attack = 0.005, dest = out, lp = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
      let n = o;
      if (lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
      n.connect(g); g.connect(dest);
      o.start(t); o.stop(t + attack + dur + 0.05);
      return g;
    };
    // パッド (小節頭)
    if (s === 0) {
      for (let i = 1; i < 4; i++) {
        const g = v(0.035, 'sawtooth', mtof(ch[i] + 12), 2.2, 0.5, out, 1100);
        if (this.delay) g.connect(this.delay);
      }
    }
    // ベース
    if (s === 0 || s === 8 || (s === 14 && this.mode !== 'normal') || s === 11) {
      v(0.16, 'triangle', mtof(ch[0] - 12), s === 11 ? 0.18 : 0.4, 0.01, out, 600);
    }
    // キック
    if (s % 8 === 0 || (this.mode === 'rush' && s % 4 === 0)) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(0.32, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25);
    }
    // ハイハット
    if (s % 4 === 2 || (this.mode !== 'normal' && s % 2 === 1)) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.045, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * 0.5); src.stop(t + 0.06);
    }
    // アルペジオ
    const pat = [0, 2, 1, 3, 2, 4, 3, 1];
    if (s % 2 === 0 || this.mode === 'rush') {
      const i = pat[(s >> (this.mode === 'rush' ? 0 : 1)) % 8];
      const oct = this.mode === 'rush' ? 24 : 12;
      const g = v(0.05, 'triangle', mtof(ch[i] + oct), 0.22, 0.004, out);
      if (this.delay) g.connect(this.delay);
    }
  }
}

// ───── 触覚フィードバック (iOS 18+ の switch 入力 / Android vibrate) ─────
let hapticLabel = null, lastHaptic = 0;
export function haptic(strong = false) {
  const now = performance.now();
  if (now - lastHaptic < (strong ? 60 : 110)) return;
  lastHaptic = now;
  try {
    if (navigator.vibrate) { navigator.vibrate(strong ? 18 : 8); return; }
    if (!hapticLabel) {
      hapticLabel = document.createElement('label');
      hapticLabel.setAttribute('aria-hidden', 'true');
      hapticLabel.style.cssText = 'position:fixed;left:-100px;top:-100px;width:1px;height:1px;opacity:0;pointer-events:none;';
      const input = document.createElement('input');
      input.type = 'checkbox'; input.setAttribute('switch', '');
      input.tabIndex = -1;
      hapticLabel.appendChild(input);
      document.body.appendChild(hapticLabel);
    }
    hapticLabel.click();
  } catch (e) { /* noop */ }
}
