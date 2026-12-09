// WebAudio による効果音・BGM合成 (音声ファイル不要)
const PENTA = [0, 2, 4, 7, 9];
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export class Sound {
  constructor() {
    this.ctx = null;
    this.sfxOn = true; this.bgmOn = true;
    this.sfxVol = 0.8; this.bgmVol = 0.5;
    this.voices = 0; this.voiceWindow = 0;
    this.mode = 'normal'; // normal | elite | boss | raid | rush | title
    this.scene = null; this.intensity = 0;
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

  // ───── v3.1 の効果音 ─────
  /** 自動光撃 (小さな高音。連射時は間引く) */
  asShot(tier = 0) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - (this.lastAs || 0) < (tier ? 0.05 : 0.11)) return;
    this.lastAs = now;
    if (!this.ok(-1)) return;
    this.tone({ type: 'sine', f: 2200 + Math.random() * 300, f1: 1500, dur: 0.05, vol: 0.03 + tier * 0.01 });
    if (tier >= 2) this.tone({ type: 'triangle', f: 1760, dur: 0.12, vol: 0.03, delay: 0.01 });
  }
  chase() {
    if (!this.ok(0)) return;
    this.tone({ type: 'triangle', f: 900, f1: 1800, dur: 0.1, slide: 0.08, vol: 0.05 });
  }
  execute() {
    if (!this.ok(2)) return;
    this.noise({ f: 5000, f1: 500, q: 1.5, dur: 0.22, vol: 0.2 });
    this.tone({ type: 'sawtooth', f: 220, f1: 55, dur: 0.35, vol: 0.08, lp: 1600 });
    this.tone({ type: 'sine', f: 80, f1: 30, dur: 0.4, vol: 0.3 });
  }
  weakpt() {
    if (!this.ok(1)) return;
    [88, 95].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m), dur: 0.12, vol: 0.05, delay: i * 0.06 }));
  }
  /** 必殺技ごとの音 */
  art(id) {
    if (!this.ok(3)) return;
    const big = /cosmos|genesis|finale|break/.test(id);
    const dark = /gravity|void|collapse|eclipse/.test(id);
    const time = /time|rewind/.test(id);
    this.tone({ type: 'sine', f: dark ? 60 : 90, f1: 28, dur: big ? 1.6 : 0.9, vol: 0.32 });
    if (time) {
      for (let i = 0; i < 6; i++) this.tone({ type: 'sine', f: mtof(96 - i * 2), dur: 0.15, vol: 0.05, delay: i * 0.09 });
      this.tone({ type: 'sine', f: 400, f1: 80, dur: 1.2, vol: 0.06 });
      return;
    }
    if (dark) {
      this.noise({ f: 3000, f1: 80, q: 1.2, dur: 1.1, vol: 0.22, ft: 'lowpass' });
      this.tone({ type: 'sawtooth', f: 55, f1: 40, dur: 1.2, vol: 0.06, lp: 400 });
      return;
    }
    this.tone({ type: 'sawtooth', f: 120, f1: big ? 2400 : 1200, dur: 0.5, slide: 0.45, vol: 0.07, lp: 3500 });
    this.noise({ f: 400, f1: 9000, q: 0.8, dur: 0.6, vol: 0.12 });
    const root = big ? 60 : 67;
    [0, 7, 12, 16, 19].forEach((s2, i) => this.tone({ type: 'triangle', f: mtof(root + s2), dur: 0.8, vol: 0.05, delay: 0.2 + i * 0.05 }));
  }
  /** 節目ボーナス・限界突破 */
  limitBreak() {
    if (!this.ok(2)) return;
    [72, 79, 84, 91].forEach((m, i) => this.tone({ type: 'triangle', f: mtof(m), dur: 0.4, vol: 0.07, delay: i * 0.05 }));
    this.tone({ type: 'sine', f: 110, f1: 55, dur: 0.4, vol: 0.18 });
  }
  /** ボス登場の重い角笛 */
  bossIntro(level = 1) {
    if (!this.ctx || !this.sfxOn) return;
    [38, 45, 50].forEach((m, i) => this.tone({ type: 'sawtooth', f: mtof(m + (level >= 4 ? -1 : 0)), dur: 1.1, vol: 0.07, lp: 900, delay: i * 0.12, attack: 0.12 }));
    this.tone({ type: 'sine', f: 55, f1: 32, dur: 1.4, vol: 0.32 });
    this.noise({ f: 300, f1: 2400, q: 0.6, dur: 1, vol: 0.08, ft: 'lowpass' });
  }
  warp() {
    if (!this.ok(2)) return;
    this.tone({ type: 'sawtooth', f: 80, f1: 2000, dur: 0.9, slide: 0.85, vol: 0.06, lp: 3000 });
    this.noise({ f: 200, f1: 9000, q: 1, dur: 0.9, vol: 0.12 });
    [84, 91, 96].forEach((m, i) => this.tone({ type: 'sine', f: mtof(m), dur: 0.5, vol: 0.05, delay: 0.7 + i * 0.06 }));
  }

  // ───── BGM (場面ごとの合成曲。盛り上がりで楽器が増える) ─────
  setMode(m) { this.mode = m; }
  /** 戦闘以外の画面 (宇宙地図・星図・輪廻演出)。null で戻す */
  setScene(s) { this.scene = s || null; }
  setIntensity(v) { this.intensity = Math.max(0, Math.min(1, v)); }
  song() {
    const id = this.scene || this.mode || 'normal';
    return SONGS[id] || SONGS.normal;
  }
  startBgm() {
    if (!this.ctx || this.bgmRunning) return;
    this.bgmRunning = true;
    this.nextTime = this.ctx.currentTime + 0.1;
    this.step = 0; this.bar = 0;
    this.cur = this.song();
    this.timer = setInterval(() => this.schedule(), 30);
  }
  stopBgm() { clearInterval(this.timer); this.bgmRunning = false; }

  schedule() {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.bgmOn) return;
    if (this.nextTime < ctx.currentTime - 0.5) this.nextTime = ctx.currentTime + 0.05;
    while (this.nextTime < ctx.currentTime + 0.15) {
      // 曲の切り替えは小節の頭で (つなぎ目を自然に)
      if (this.step === 0) {
        const want = this.song();
        if (want !== this.cur) { this.cur = want; this.bar = 0; }
      }
      this.playStep(this.step, this.nextTime);
      this.nextTime += 60 / this.cur.bpm / 4;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) this.bar = (this.bar + 1) % this.cur.prog.length;
    }
  }

  playStep(s, t) {
    const ctx = this.ctx, S = this.cur;
    const ch = S.prog[this.bar];
    const out = this.bgm;
    const I = Math.max(S.minI || 0, this.intensity || 0);
    const v = (vol, type, f, dur, attack = 0.005, lp = 0, detune = 0) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.value = f;
      if (detune) o.detune.value = detune;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + attack);
      g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
      let n = o;
      if (lp) { const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
      n.connect(g); g.connect(out);
      o.start(t); o.stop(t + attack + dur + 0.05);
      return g;
    };
    const barLen = 60 / S.bpm * 4;
    // パッド (小節頭・左右にわずかにずらして厚みを出す)
    if (s === 0) {
      for (let i = 1; i < 4; i++) {
        const g = v(S.pad, S.padType || 'sawtooth', mtof(ch[i] + 12), barLen * 1.1, barLen * 0.25, S.padLp || 1100, i === 2 ? 7 : -5);
        if (this.delay) g.connect(this.delay);
      }
      if (S.choir) v(S.pad * 0.8, 'sine', mtof(ch[3] + 24), barLen, barLen * 0.4, 0, 4);
    }
    // ベース
    const bp = S.bass;
    if (bp && bp[s]) v(0.15 * bp[s], 'triangle', mtof(ch[0] - 12 + (bp[s] === 0.6 ? 12 : 0)), Math.min(0.4, barLen / 8), 0.01, 600);
    // ドラム
    const kick = S.kick, snare = S.snare, hat = S.hat;
    if (kick && kick[s]) {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
      g.gain.setValueAtTime(0.3 * kick[s], t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.25);
    }
    if (snare && snare[s] && I >= 0.2) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.09 * snare[s], t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * 0.5); src.stop(t + 0.16);
    }
    if (hat && (hat[s] || (I > 0.6 && s % 2 === 1 && S.kick))) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf;
      const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.04 * (hat[s] || 0.6), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      src.connect(f); f.connect(g); g.connect(out); src.start(t, Math.random() * 0.5); src.stop(t + 0.06);
    }
    // アルペジオ
    if (S.arp && (s % S.arpEvery === 0)) {
      const i = S.arp[(s / S.arpEvery | 0) % S.arp.length];
      const g = v(S.arpVol || 0.045, S.arpType || 'triangle', mtof(ch[i] + (S.arpOct || 12)), S.arpLen || 0.22, 0.004);
      if (this.delay) g.connect(this.delay);
    }
    // 旋律 (盛り上がると現れる)
    if (S.lead && I >= (S.leadI ?? 0.35)) {
      const mel = S.lead[this.bar % S.lead.length];
      const n = mel[s];
      if (n != null) {
        const g = v(0.05, S.leadType || 'square', mtof(ch[0] + 24 + n), (S.leadLen || 0.2), 0.01, 2600, 3);
        if (this.delay) g.connect(this.delay);
      }
    }
    // 鈴 (タイトル・星図)
    if (S.bell && s % 8 === 4 && Math.random() < 0.6) {
      const g = v(0.035, 'sine', mtof(ch[1 + (Math.random() * 3 | 0)] + 36), 1.2, 0.003);
      if (this.delay) g.connect(this.delay);
    }
  }
}

// 曲の定義 (コード進行は MIDI 番号: [根音, 和音3音...])
const _ = null;
const K4 = [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0];
const K8 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const KB = [1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0];
const SN = [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0];
const HT = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0];
const H16 = [0.6, 0.3, 1, 0.3, 0.6, 0.3, 1, 0.3, 0.6, 0.3, 1, 0.3, 0.6, 0.3, 1, 0.3];
const B4 = [1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0];
const B8 = [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0.6, 0];
const B16 = [1, 0.6, 1, 0.6, 1, 0.6, 1, 0.6, 1, 0.6, 1, 0.6, 1, 0.6, 1, 0.6];
export const SONGS = {
  title: { bpm: 70, prog: [[50, 57, 60, 64], [46, 53, 57, 62], [43, 50, 53, 58], [45, 52, 55, 61]], pad: 0.035, padLp: 900, choir: true,
    arp: [0, 2, 1, 3], arpEvery: 4, arpVol: 0.03, arpType: 'sine', arpOct: 24, arpLen: 0.9, bell: true, minI: 0 },
  normal: { bpm: 104, prog: [[50, 53, 57, 60], [46, 50, 53, 57], [53, 57, 60, 64], [48, 52, 55, 57]], pad: 0.032,
    bass: B4, kick: K4, hat: HT, arp: [0, 2, 1, 3, 2, 4 % 4, 3, 1], arpEvery: 2,
    lead: [[0, _, _, _, 3, _, 5, _, 7, _, _, _, 5, _, 3, _], [2, _, _, _, 0, _, _, _, -2, _, 0, _, 2, _, _, _]], leadType: 'triangle', leadI: 0.5 },
  elite: { bpm: 112, prog: [[50, 53, 57, 60], [48, 51, 55, 58], [46, 50, 53, 57], [45, 49, 52, 55]], pad: 0.032,
    bass: B8, kick: K8, snare: SN, hat: HT, arp: [0, 2, 3, 1], arpEvery: 2, minI: 0.3,
    lead: [[0, _, 3, _, 5, _, 3, _, 7, _, 5, _, 3, _, 2, _]], leadI: 0.45 },
  boss: { bpm: 120, prog: [[50, 53, 57, 62], [51, 54, 58, 63], [48, 51, 55, 60], [46, 49, 53, 58]], pad: 0.036, padLp: 1400,
    bass: B8, kick: KB, snare: SN, hat: H16, arp: [0, 1, 2, 3, 2, 1], arpEvery: 2, minI: 0.4,
    lead: [[0, _, _, 1, _, _, 0, _, 3, _, _, 1, _, _, 0, _], [5, _, _, 3, _, _, 1, _, 0, _, _, _, -2, _, _, _]], leadType: 'sawtooth', leadI: 0.4 },
  raid: { bpm: 128, prog: [[45, 48, 52, 57], [46, 49, 53, 58], [43, 46, 50, 55], [44, 47, 51, 56]], pad: 0.036, padLp: 1600,
    bass: B16, kick: K8, snare: SN, hat: H16, arp: [0, 3, 2, 3], arpEvery: 1, arpVol: 0.03, minI: 0.6,
    lead: [[0, _, 0, _, 3, _, 1, _, 0, _, 7, _, 6, _, 3, _]], leadType: 'sawtooth', leadI: 0.5 },
  rush: { bpm: 138, prog: [[53, 57, 60, 64], [50, 53, 57, 62], [46, 50, 53, 58], [48, 52, 55, 60]], pad: 0.03,
    bass: B8, kick: K8, snare: SN, hat: H16, arp: [0, 1, 2, 3, 2, 1, 2, 3], arpEvery: 1, arpOct: 24, arpVol: 0.035, minI: 0.8,
    lead: [[7, _, 9, _, 12, _, _, _, 9, _, 7, _, 4, _, _, _], [5, _, 7, _, 9, _, _, _, 12, _, 14, _, 12, _, _, _]], leadI: 0 },
  map: { bpm: 84, prog: [[53, 57, 60, 66], [55, 59, 62, 66], [52, 55, 59, 62], [50, 54, 57, 62]], pad: 0.03, padLp: 1000,
    arp: [0, 1, 2, 3, 2, 1], arpEvery: 2, arpType: 'sine', arpOct: 24, arpVol: 0.035, arpLen: 0.5, bell: true, kick: [0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  board: { bpm: 76, prog: [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 53, 59]], pad: 0.032, padLp: 900, choir: true,
    arp: [0, 2, 1, 3], arpEvery: 4, arpType: 'sine', arpOct: 24, arpVol: 0.03, arpLen: 0.8, bell: true },
  prestige: { bpm: 64, prog: [[48, 55, 60, 64], [44, 51, 56, 60], [46, 53, 58, 62], [43, 50, 55, 59]], pad: 0.045, padLp: 1600, choir: true,
    arp: [0, 1, 2, 3], arpEvery: 2, arpType: 'sine', arpOct: 24, arpVol: 0.04, arpLen: 0.6, bell: true },
};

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
