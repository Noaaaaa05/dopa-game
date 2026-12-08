// エントリーポイント: ゲームループ・入力・イベント連携・保存
import { Game } from './game.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { Sound, haptic } from './audio.js';
import * as Save from './save.js';
import { setNotation, fmt } from './util.js';
import { zoneOf, TAGS, SYNERGY, UPGRADE_MAP, CORE_MAP, ROUTE_MAP, SETS } from './data.js';
import { LAYERS, CHAL_MAP } from './layers.js';

class App {
  constructor() {
    const data = Save.load();
    this.settings = data.settings;
    this.game = new Game(data.meta);
    this.pendingRun = data.run;
    this.savedAt = data.savedAt;
    this.sound = new Sound();
    this.ui = new UI(this);
    this.paused = false;
    this.screen = 'title';
    this.last = performance.now();
    this.slowAcc = 0; this.saveAcc = 0; this.titleAcc = 0;
    this.hiddenAt = 0;
    this.pauseHolds = 0;
    this.quietEnd = false;
  }

  init() {
    this.ui.init();
    this.renderer = new Renderer(document.getElementById('cv'), this.game);
    this.bindGame();
    this.bindInput();
    this.applySettings();
    this.ui.setBuyMode(this.settings.buyMode || 1);
    this.titleBg = new TitleBg(document.getElementById('title-cv'));
    this.toTitle(true);
    // 起動時: 閉じていた間の次元炉 (ラン分は「続きから」の時に計算する)
    const away0 = (Date.now() - (this.savedAt || Date.now())) / 1000;
    if (away0 > 60) {
      const res = this.game.applyOffline(away0, { run: false });
      if (!res.energy.zero) setTimeout(() => this.ui.showOffline(res, away0), 400);
    }
    requestAnimationFrame((t) => this.loop(t));
    document.addEventListener('visibilitychange', () => this.onVisibility());
    window.addEventListener('pagehide', () => this.save());
    let rt = null;
    const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { this.renderer.resize(); this.titleBg.resize(); }, 120); };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    document.addEventListener('gesturestart', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
    // 初回操作で音声を有効化
    const unlock = () => this.sound.unlock();
    window.addEventListener('pointerup', unlock, { passive: true });
    window.addEventListener('touchend', unlock, { passive: true });
    setTimeout(() => document.getElementById('boot').classList.add('hide'), 150);
    if ('serviceWorker' in navigator && location.protocol === 'https:') {
      const hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').catch(() => {});
      // 新しいバージョンが届いたら、保存してから安全なタイミング (タイトル画面) で読み込み直す
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || this.updateReady) return;
        this.updateReady = true;
        this.save();
        if (this.screen === 'title' && !this.ui.modals.length) this.reloadForUpdate();
        else this.ui.toast('新しいバージョンがあります', 'タイトルに戻ると更新されます', 'info', 'info', 4000);
      });
    }
  }

  applySettings() {
    const s = this.settings;
    this.sound.sfxOn = s.sfx; this.sound.bgmOn = s.bgm;
    this.sound.sfxVol = s.sfxVol; this.sound.bgmVol = s.bgmVol;
    this.sound.applyVolumes();
    this.renderer.shakeOn = s.shake;
    this.renderer.dmgMode = s.dmg;
    if (this.renderer.quality !== s.quality) { this.renderer.quality = s.quality; this.renderer.resize(); }
    setNotation(s.notation);
    this.game.autoRush = s.autoRush;
    this.ui.cache = {};
    if (this.game.run) { this.ui.updateUpgrades(true); this.ui.slow(); }
  }

  // ───────── 画面遷移 ─────────
  reloadForUpdate() {
    this.save();
    this.save = () => {};
    location.reload();
  }
  toTitle(boot = false) {
    if (this.game.run) { this.pendingRun = this.game.run; this.savedAt = Date.now(); this.game.run = null; }
    this.save();
    if (this.updateReady && !boot) { this.reloadForUpdate(); return; }
    this.screen = 'title';
    this.ui.clearHints();
    this.ui.showScreen('scr-title');
    this.ui.updateTitle();
    this.sound.setMode('normal');
  }
  startOrContinue() {
    if (this.pendingRun) {
      const run = this.pendingRun;
      this.pendingRun = null;
      this.game.loadRun(run);
      this.showGame();
      const away = (Date.now() - (this.savedAt || Date.now())) / 1000;
      if (away > 60) this.ui.showOffline(this.game.applyOffline(away, { furnace: false }), away);
    } else this.newRun();
  }
  newRun(opts = {}) {
    if (!opts.quiet) this.ui.closeAll();
    this.pendingRun = null;
    this.game.startRun(this.game.meta.core, opts);
    this.showGame();
    this.save();
  }
  /** 試練に挑む: 進行中のランは静かに終了 (星核は獲得) してから開始 */
  startChallenge(id) {
    this.ui.closeAll();
    if (this.pendingRun) { this.game.loadRun(this.pendingRun); this.pendingRun = null; }
    if (this.game.run) { this.quietEnd = true; this.game.endRun('retire'); this.quietEnd = false; }
    this.newRun({ chal: id });
  }
  abandonAndStart() {
    if (this.pendingRun) {
      this.game.loadRun(this.pendingRun);
      this.pendingRun = null;
    }
    if (this.game.run) this.game.endRun('retire');
  }
  retire() { if (this.game.run) this.game.endRun('retire'); }

  showGame() {
    const g = this.game, r = g.run;
    this.screen = 'game';
    this.paused = false; this.pauseHolds = 0;
    this.ui.showScreen('scr-game');
    this.renderer.clearFx();
    this.renderer.resize();
    this.renderer.setZone(zoneOf(r.depth));
    this.renderer.setCore(r.core);
    this.renderer.onSpawn(r.enemy);
    this.ui.cache = {};
    this.ui.onSpawn(r.enemy);
    this.ui.buildUpgrades();
    this.ui.updateUpgrades(true);
    this.ui.renderCards();
    this.ui.setTab(this.ui.tab);
    this.ui.slow();
    this.sound.setMode(r.enemy.type === 'boss' ? 'boss' : 'normal');
    if (r.depth === 1 && r.stats.taps === 0) {
      setTimeout(() => {
        const b = document.getElementById('battle').getBoundingClientRect();
        this.ui.hint('tap', '画面をタップして虚晶を砕こう！ 複数の指で連打もOK', { left: b.left + b.width / 2 - 1, top: b.top + b.height * 0.5 + 70, width: 2, height: 2 }, 'up', 6000);
      }, 500);
    }
  }

  // ───────── 入力 ─────────
  bindInput() {
    const battle = document.getElementById('battle');
    const cv = document.getElementById('cv');
    const onDown = (e) => {
      if (this.screen !== 'game' || !this.game.run) return;
      if (e.target.closest && e.target.closest('button, .hint')) return;
      e.preventDefault();
      this.sound.unlock();
      const rect = cv.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      if (this.renderer.starHit(x, y)) {
        this.renderer.onStarCatch(x, y);
        this.game.catchStar();
        if (this.settings.haptic) haptic(true);
        return;
      }
      if (this.paused) return;
      this.renderer.tapFx(x, y);
      const tier = this.game.tap();
      if (tier !== null && tier !== undefined) {
        this.sound.hit(this.game.run ? this.game.run.combo : 1, tier);
        if (this.settings.haptic && tier >= 1) haptic(tier >= 3);
      }
    };
    battle.addEventListener('pointerdown', onDown, { passive: false });
    battle.addEventListener('touchstart', (e) => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false });
    battle.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  tryRush() {
    const r = this.game.run;
    if (!r) return;
    if (r.rushT > 0) return;
    if (r.rush >= 100) this.game.startRush();
    else { this.sound.denied(); this.ui.toast('ゲージが溜まっていません', 'タップや撃破でラッシュゲージが溜まります', 'rush', 'info', 1800); }
  }

  buy(id, mode) {
    const n = this.game.buyUp(id, mode);
    if (!n) { this.sound.denied(); return; }
    this.ui.updateUpgrades(true);
    this.ui.slow();
  }

  // ───────── ゲームイベント ─────────
  bindGame() {
    const g = this.game, R = () => this.renderer, ui = this.ui, snd = this.sound;
    g.on('spawn', (e) => {
      R().onSpawn(e); ui.onSpawn(e);
      if (g.run && g.run.rushT <= 0) snd.setMode(e.type === 'boss' ? 'boss' : 'normal');
    });
    g.on('hit', (h) => {
      if (this.screen !== 'game') return;
      R().onHit(h);
      if (h.kind === 'auto') { R().onAutoShot(); if (Math.random() < 0.25) snd.autoShot(); }
      else if (h.kind === 'double') snd.hit(g.run ? g.run.combo : 1, h.tier);
    });
    g.on('kill', ({ enemy, reward }) => {
      if (this.screen !== 'game') return;
      R().onKill(enemy, reward);
      if (enemy.type === 'boss') {
        snd.bossKill();
        ui.banner('BOSS撃破!', `${enemy.name} を討ち取った`, 'gold', 2000);
        if (this.settings.haptic) haptic(true);
      } else {
        snd.kill(enemy.type);
        if (enemy.type === 'elite') ui.banner('強敵撃破!', '星紋を獲得', 'gold', 1300);
        else if (enemy.type === 'golden') ui.banner('GOLDEN!', `+${fmt(reward)} 光子`, 'gold', 1200);
      }
      const ph = document.getElementById('photons');
      ph.classList.remove('bump'); void ph.offsetWidth; ph.classList.add('bump');
    });
    g.on('stage', () => { ui.updateDepth(); });
    g.on('zone', (z) => {
      R().setZone(z);
      setTimeout(() => { if (g.run && !g.run.queue.length) ui.banner(z.name, `深度 ${g.run.depth}`, 'zone', 2000); }, 300);
    });
    g.on('bossWarn', (e) => {
      ui.banner('WARNING', `${e.name} 出現`, 'warn', 1500);
      snd.warning();
      setTimeout(() => ui.hint('boss', '制限時間内にボスを倒そう！ 時間切れになるとライフが1つ減ります', document.getElementById('boss-timer'), 'up', 5000), 1500);
    });
    g.on('bossFail', ({ lives }) => {
      snd.fail();
      ui.updateLives();
      if (lives > 0) {
        ui.banner('時間切れ…', `ライフ残り ${lives}`, 'fail', 1800);
        setTimeout(() => ui.hint('fail', '前のステージで光子を稼いで強化し、準備ができたら再挑戦しよう', document.getElementById('btn-boss'), 'down', 6000), 1900);
      }
    });
    g.on('comboMilestone', (n) => {
      snd.comboMilestone(n);
      if (n >= 50) ui.banner(`${n} COMBO!`, '', 'combo-b', 1000);
    });
    g.on('rushReady', () => {
      snd.rushReady();
      ui.hint('rush', 'ラッシュゲージが満タン！ タップで大ダメージタイム', document.getElementById('btn-rush'), 'down', 5000);
    });
    g.on('rushStart', () => {
      R().onRushStart();
      ui.banner('RUSH!!', `全ダメージ×${g.S.rushMul.toFixed(0)}`, 'rush', 1200);
      snd.rushStart(); snd.setMode('rush');
      if (this.settings.haptic) haptic(true);
    });
    g.on('rushEnd', () => { snd.setMode(g.run && g.run.enemy && g.run.enemy.type === 'boss' ? 'boss' : 'normal'); });
    g.on('thunder', (d) => { if (this.screen === 'game') { R().onThunder(d); snd.thunder(); } });
    g.on('shatter', () => { if (this.screen === 'game') { R().onShatter(); snd.shatter(); } });
    g.on('flare', () => { if (this.screen === 'game') { R().onFlare(); snd.flare(); } });
    g.on('queue', () => { setTimeout(() => ui.syncQueue(), 380); });
    g.on('card', (d) => {
      ui.renderCards(); ui.updateUpgrades(true); ui.updateLives();
      if (this.screen === 'game') ui.rareFx(d);
      if (ui.tab !== 'cards') document.querySelector('#tabs [data-tab=cards]').classList.add('flash');
      this.save();
    });
    g.on('synergy', ({ tag, tier }) => {
      const t = TAGS[tag];
      setTimeout(() => ui.banner(`${t.name}シナジー 段階${tier}`, SYNERGY[tag][tier - 1].desc, 'syn', 2000), 450);
      snd.achieve();
    });
    g.on('route', ({ id }) => { ui.updateDepth(); ui.updateLives(); ui.banner(ROUTE_MAP[id].name, ROUTE_MAP[id].desc, 'zone', 1800); this.save(); });
    g.on('skip', ({ amount }) => { snd.coins(4); ui.toast(`光子 +${fmt(amount)}`, '星紋をスキップしました', 'photon', 'info', 1600); });
    g.on('starSpawn', () => {
      snd.starAppear();
      setTimeout(() => {
        const b = document.getElementById('battle').getBoundingClientRect();
        ui.hint('star', '流れ星が出現！ 画面を横切る星をタップで捕まえるとボーナス', { left: b.left + b.width / 2 - 1, top: b.top + b.height * 0.4, width: 2, height: 2 }, 'center', 4000);
      }, 600);
    });
    g.on('starCatch', ({ kind, amount }) => {
      snd.star();
      const map = { rain: ['光子の雨', `+${fmt(amount)} 光子`], rush: ['流星ラッシュ', 'ラッシュ発動！'], bless: ['星の祝福', `${(15 * g.S.starPower).toFixed(0)}秒間 全ダメージ×5`], card: ['星紋の贈り物', '星紋を1枚獲得'] };
      const [a, b] = map[kind];
      ui.banner(a, b, 'gold', 1600);
    });
    g.on('upgrade', ({ id, lv, n, milestone }) => {
      this.sound.buy(milestone);
      if (milestone) {
        const u = UPGRADE_MAP[id];
        const k = Math.floor(lv / u.step) - Math.floor((lv - (n || 1)) / u.step);
        ui.flashUpgrade(id);
        ui.toast(`${u.name} Lv${Math.floor(lv / u.step) * u.step} 到達`, `ダメージ×${fmt((u.stepMul + (id === 'tap' ? g.S.stepTap : g.S.stepAuto)) ** Math.max(1, k))}！`, 'boost', 'info', 1600);
      }
    });
    g.on('ach', (a) => { ui.toast(`実績解除: ${a.name}`, `${a.desc} ・ 星核 +${fmt(a.reward)}`, 'trophy', 'ach', 3200); snd.achieve(); this.save(); });
    g.on('coreUnlock', (c) => { ui.toast(`新たな核を解放: ${c.name}`, 'タイトルの「核」から選択できます', 'core', 'core', 3600); });
    g.on('life', () => ui.updateLives());
    g.on('set', ({ id }) => {
      const st = SETS.find((x) => x.id === id);
      if (st && this.screen === 'game') { setTimeout(() => ui.banner(`セット効果: ${st.name}`, st.desc, 'syn', 2000), 700); snd.achieve(); }
    });
    g.on('revive', () => { ui.banner('復活!', 'ライフが全回復した', 'gold', 1800); ui.updateLives(); });
    g.on('layerReady', (k) => ui.layerReadyFx(k));
    g.on('chalClear', ({ id, tier }) => { snd.achieve(); ui.toast(`${CHAL_MAP[id].name} 段階${tier} 達成`, CHAL_MAP[id].rew(tier), CHAL_MAP[id].icon, 'ach', 3200); });
    g.on('prestige', ({ k, gain, auto }) => {
      ui.cache = {};
      this.pendingRun = null; // 保存中のランもリセット対象 (持ち越しによる二重獲得を防ぐ)
      if (ui.queueOpen && !ui.queueOpen.api.closed) { ui.queueOpen.api.close(); ui.queueOpen = null; }
      if (auto) {
        // 自動リセット: その場で静かに次の周回へ (tick が autoRestart を立てる)
        ui.prestigeFx(k, gain, true);
        if (this.screen !== 'game') ui.updateTitle();
      } else {
        this.pendingRun = null;
        this.renderer.clearFx();
        ui.closeAll(); ui.clearHints();
        this.screen = 'title';
        ui.showScreen('scr-title');
        snd.setMode('normal');
        ui.prestigeFx(k, gain, false);
        const first = g.meta.life.pc[k] === 1;
        setTimeout(() => { ui.updateTitle(); if (first) ui.showBoard(k); }, 2500);
      }
      this.save();
    });
    g.on('skill', () => { if (this.screen === 'title') ui.updateTitle(); });
    g.on('runEnd', (s) => {
      this.pendingRun = null;
      if (s.reason === 'auto' || this.quietEnd) {
        // 自動周回・試練開始時: リザルトを出さずに続行
        this.renderer.clearFx();
        ui.closeAll();
        if (s.reason === 'auto') ui.toast(`自動周回: 深度${s.depth}`, `星核 +${fmt(s.cores)}${s.metaBought ? ` ・ 星図を${s.metaBought}回強化` : ''}`, 'auto', 'info', 2200);
        this.save();
        return;
      }
      this.renderer.clearFx();
      ui.closeAll();
      ui.clearHints();
      this.save();
      this.screen = 'title';
      ui.showScreen('scr-title');
      ui.updateTitle();
      snd.setMode('normal');
      setTimeout(() => ui.showRunEnd(s), 60);
    });
  }

  // ───────── ループ ─────────
  loop(ts) {
    const dt = Math.min(0.1, Math.max(0, (ts - this.last) / 1000));
    this.last = ts;
    if (!this.paused && !document.hidden) {
      this.game.tick(dt);
      if (this.game.autoRestart) {
        this.game.autoRestart = false;
        if (this.screen === 'game' && !this.game.run) this.newRun({ quiet: true });
      }
    }
    if (this.screen === 'game' && this.game.run) {
      const R = this.renderer;
      let gdt = dt;
      if (R.hitstop > 0) { R.hitstop -= dt; gdt *= 0.12; }
      if (!this.paused && !document.hidden) this.game.update(gdt);
      R.frame(R.hitstop > 0 ? dt * 0.35 : dt);
      if (this.game.run) this.ui.frame(dt);
      this.slowAcc += dt;
      if (this.slowAcc > 0.12) { this.slowAcc = 0; if (this.game.run) this.ui.slow(); }
      this.saveAcc += dt;
      if (this.saveAcc > 5) { this.saveAcc = 0; this.save(); }
    } else if (this.screen === 'title') {
      this.titleBg.frame(dt);
      this.titleAcc += dt;
      if (this.titleAcc > 1) { this.titleAcc = 0; this.ui.updateTitle(); }
      this.saveAcc += dt;
      if (this.saveAcc > 10) { this.saveAcc = 0; this.save(); }
    }
    requestAnimationFrame((t) => this.loop(t));
  }

  onVisibility() {
    if (document.hidden) {
      this.hiddenAt = Date.now();
      this.save();
      this.sound.suspend();
    } else {
      this.sound.resume();
      const away = this.hiddenAt ? (Date.now() - this.hiddenAt) / 1000 : 0;
      this.hiddenAt = 0;
      this.last = performance.now();
      if (away > 60) {
        const inRun = this.game.run && this.screen === 'game';
        const res = this.game.applyOffline(away, { run: !!inRun });
        this.ui.showOffline(res, away);
      }
    }
  }

  // ───────── 保存 ─────────
  save() {
    Save.save(this.game.meta, this.game.run || this.pendingRun, this.settings);
  }
  exportSave() { return Save.exportString(this.game.meta, this.game.run || this.pendingRun, this.settings); }
  importSave(str) {
    Save.importString(str);
    this.save = () => {}; // 再読み込み時の自動保存で、読み込んだデータを上書きしない
    location.reload();
  }
  wipe() {
    Save.wipe();
    this.save = () => {};
    location.reload();
  }
}

// ───────── タイトル背景 ─────────
class TitleBg {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d');
    this.t = 0;
    this.resize();
  }
  resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = this.cv.clientWidth || window.innerWidth; this.H = this.cv.clientHeight || window.innerHeight;
    this.cv.width = this.W * dpr; this.cv.height = this.H * dpr;
    this.c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.stars = Array.from({ length: 140 }, () => ({ a: Math.random() * Math.PI * 2, r: Math.random(), s: 0.2 + Math.random() * 0.8, tw: Math.random() * 6 }));
    this.shards = Array.from({ length: 7 }, () => ({ x: Math.random() * this.W, y: Math.random() * this.H, s: 6 + Math.random() * 16, h: [200, 280, 320, 45][Math.floor(Math.random() * 4)], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.6, vy: -6 - Math.random() * 10 }));
  }
  frame(dt) {
    const c = this.c, W = this.W, H = this.H;
    this.t += dt;
    const bg = c.createRadialGradient(W / 2, H * 0.32, 0, W / 2, H * 0.32, Math.max(W, H) * 0.9);
    bg.addColorStop(0, '#1b1f52'); bg.addColorStop(0.35, '#0e1030'); bg.addColorStop(1, '#04050d');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 3; i++) {
      const x = W / 2 + Math.cos(this.t * 0.1 + i * 2.1) * W * 0.3, y = H * 0.35 + Math.sin(this.t * 0.13 + i) * H * 0.15;
      const g = c.createRadialGradient(x, y, 0, x, y, W * 0.7);
      g.addColorStop(0, ['rgba(80,140,255,.16)', 'rgba(255,79,216,.12)', 'rgba(94,240,255,.1)'][i]);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(0, 0, W, H);
    }
    // 渦を巻く星
    const cx = W / 2, cy = H * 0.3, maxR = Math.hypot(W, H) * 0.6;
    for (const s of this.stars) {
      s.a += dt * 0.05 * (1.2 - s.r);
      s.tw += dt * 2;
      const rr = s.r * maxR;
      const x = cx + Math.cos(s.a) * rr, y = cy + Math.sin(s.a) * rr * 0.75;
      c.fillStyle = `rgba(220,235,255,${(0.3 + 0.5 * s.s) * (0.6 + 0.4 * Math.sin(s.tw))})`;
      const sz = s.s > 0.85 ? 2 : 1.2;
      c.fillRect(x, y, sz, sz);
    }
    // 漂う結晶
    for (const s of this.shards) {
      s.y += s.vy * dt; s.r += s.vr * dt;
      if (s.y < -30) { s.y = H + 30; s.x = Math.random() * W; }
      c.save(); c.translate(s.x, s.y); c.rotate(s.r);
      c.fillStyle = `hsla(${s.h},80%,60%,.18)`;
      c.strokeStyle = `hsla(${s.h},100%,80%,.35)`;
      c.beginPath(); c.moveTo(0, -s.s * 1.6); c.lineTo(s.s, 0); c.lineTo(0, s.s * 1.6); c.lineTo(-s.s, 0); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
    c.globalCompositeOperation = 'source-over';
  }
}

const app = new App();
window.__app = app;
try { app.init(); } catch (e) {
  console.error(e);
  document.getElementById('boot').innerHTML = '<p style="color:#ff8aa0;padding:20px;letter-spacing:0">起動に失敗しました。ページを再読み込みしてください。</p>';
}
