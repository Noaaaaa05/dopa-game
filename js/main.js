// エントリーポイント: ゲームループ・入力・イベント連携・保存
import { playPrestigeAnim } from './fx-overlay.js';
import { Game } from './game.js';
import { Renderer } from './render.js';
import { UI } from './ui.js';
import { Sound, haptic } from './audio.js';
import * as Save from './save.js';
import { setNotation, fmt } from './util.js';
import { zoneOf, TAGS, SYNERGY, UPGRADE_MAP, CORE_MAP, ROUTE_MAP, SETS } from './data.js';
import { LAYERS, CHAL_MAP } from './layers.js';
import { AREA_MAP, BOSS_KINDS, RAID_MAP } from './world.js';
import { GEAR_MAP, GRAR, MATS, itemName } from './gear.js';
import { SAT_MAP, ART_MAP } from './sats.js';
import { RES_MAP } from './lab.js';
import { SYS, newlyUnlocked } from './unlock.js';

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
    this.renderer.fxLevel = s.fx || 'high';
    if (this.renderer.quality !== s.quality) { this.renderer.quality = s.quality; this.renderer.resize(); }
    setNotation(s.notation);
    this.game.autoRush = s.autoRush;
    this.game.asOn = s.autoStrike !== false;
    const R = this.renderer;
    R.particleK = { low: 0.35, mid: 0.65, high: 1, max: 1.4 }[s.particles] || 1;
    R.glowOn = s.glow !== false; R.bgAnim = s.bgAnim !== false; R.artFx = s.artFx !== false;
    R.reduceFlash = !!s.reduceFlash; R.dynQ = s.dynQ !== false;
    this.fpsCap = +s.fpsCap || 60;
    document.body.classList.toggle('calm', !!s.reduceFlash);
    if (this.titleBg) { this.titleBg.bgAnim = R.bgAnim; this.titleBg.quality = s.quality; }
    this.ui.updateAsBtn && this.ui.updateAsBtn();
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
    this.sound.setMode('title');
    this.sound.setIntensity(0);
    setTimeout(() => this.checkSysIntro(), boot ? 900 : 350);
  }
  /** 新しく解放された機能の案内 (タイトル画面で、他の画面が開いていない時) */
  checkSysIntro() {
    if (this.screen !== 'title' || this.ui.modals.length) return;
    // 解放済みの機能の最初の衛星・必殺技 (旧セーブからの移行時など)。紹介画面が出るので個別の演出は省く
    this.quietGrant = true; try { this.game.grantStarters(); } finally { this.quietGrant = false; }
    const ids = newlyUnlocked(this.game.meta);
    if (ids.length) this.ui.sysIntro(ids);
  }
  startOrContinue() {
    if (this.pendingRun) {
      const run = this.pendingRun;
      this.pendingRun = null;
      this.game.loadRun(run);
      this.showGame();
      const away = (Date.now() - (this.savedAt || Date.now())) / 1000;
      if (away > 60) this.ui.showOffline(this.game.applyOffline(away, { furnace: false }), away);
    } else if (this.ui.prepOn()) this.ui.showPrep();
    else this.newRun();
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
    this.renderer.setZone(g.zoneAt(r.depth));
    this.renderer.setCore(r.core);
    this.renderer.onSpawn(r.enemy);
    this.ui.cache = {};
    this.ui.onSpawn(r.enemy);
    this.ui.buildUpgrades();
    this.ui.updateUpgrades(true);
    this.ui.renderCards();
    this.ui.setTab(this.ui.tab);
    this.ui.buildArtBar();
    this.ui.slow();
    this.sound.setMode(this.battleMode(r.enemy));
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
    document.getElementById('btn-as').addEventListener('click', (e) => { e.stopPropagation(); this.toggleAutoStrike(); });
    battle.addEventListener('touchstart', (e) => { if (!e.target.closest('button')) e.preventDefault(); }, { passive: false });
    battle.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** 敵に合わせた戦闘曲 */
  battleMode(e) {
    if (!e) return 'normal';
    if (e.ev === 'raid') return 'raid';
    if (e.type === 'boss' || e.sp) return 'boss';
    if (e.type === 'elite') return 'elite';
    return 'normal';
  }

  tryRush() {
    const r = this.game.run;
    if (!r) return;
    if (r.rushT > 0) return;
    if (r.rush >= 100) this.game.startRush();
    else { this.sound.denied(); this.ui.toast('ゲージが溜まっていません', 'タップや撃破でラッシュゲージが溜まります', 'rush', 'info', 1800); }
  }

  toggleAutoStrike() {
    this.settings.autoStrike = !(this.settings.autoStrike !== false);
    this.game.asOn = this.settings.autoStrike;
    this.sound.ui();
    this.ui.updateAsBtn();
    this.ui.updateUpgrades(true);
    this.ui.toast(this.game.asOn ? '自動光撃 ON' : '自動光撃 OFF', this.game.asOn ? '手動のタップと同時に使えます' : 'タップは手動のみになります', 'laser', 'info', 1200);
    this.save();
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
    const inGame = () => this.screen === 'game' && g.run;
    g.on('spawn', (e) => {
      R().onSpawn(e); ui.onSpawn(e);
      if (g.run && g.run.rushT <= 0) snd.setMode(this.battleMode(e));
      if (e.type === 'boss' || e.sp || e.ev === 'raid') ui.bossIntro(e);
    });
    g.on('hit', (h) => {
      if (this.screen !== 'game') return;
      R().onHit(h);
      if (h.kind === 'auto') { R().onAutoShot(); if (Math.random() < 0.25) snd.autoShot(); }
      else if (h.kind === 'autotap') snd.asShot(h.tier);
      else if (h.kind === 'chase') snd.chase();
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
    g.on('rushEnd', () => { snd.setMode(this.battleMode(g.run && g.run.enemy)); });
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
    g.on('upgrade', ({ id, lv, n, milestone, miles, auto }) => {
      this.sound.buy(milestone || (miles && miles.length));
      if (miles && miles.length) {
        const u = UPGRADE_MAP[id];
        ui.flashUpgrade(id);
        if (!auto || this.settings.fx === 'high') ui.toast(`★ ${u.name} 節目ボーナス`, miles.join('・'), 'boost', 'core', 2200);
        if (inGame()) R().onMilestone(id);
        snd.limitBreak();
      } else if (milestone && !auto) {
        const u = UPGRADE_MAP[id];
        const k = Math.floor(lv / u.step) - Math.floor((lv - (n || 1)) / u.step);
        ui.flashUpgrade(id);
        ui.toast(`${u.name} Lv${Math.floor(lv / u.step) * u.step} 到達`, `ダメージ×${fmt((u.stepMul + (id === 'tap' ? g.S.stepTap : g.S.stepAuto)) ** Math.max(1, k))}！`, 'boost', 'info', 1600);
      }
    });
    g.on('upUnlock', ({ ids, as }) => {
      if (as) {
        snd.unlockFx();
        ui.banner('自動光撃 解放', '核が自動で光撃を放つ (戦闘画面左下でON/OFF)', 'gold', 2600);
        ui.updateAsBtn();
      }
      const names = ids.map((id) => UPGRADE_MAP[id] && UPGRADE_MAP[id].name).filter(Boolean);
      if (names.length) {
        if (!as) snd.unlockFx();
        ui.toast(`新しい強化: ${names.join('・')}`, '強化タブに追加されました', 'boost', 'core', 2600);
        const t = document.querySelector('#tabs [data-tab=up]');
        if (t) { t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash'); }
        ui.updateUpgrades(true);
      }
    });
    g.on('volley', (d) => { if (inGame()) R().onVolley(d); });
    g.on('chase', (d) => { if (inGame()) R().onChase(d); });
    g.on('execute', (d) => { if (!inGame()) return; R().onExecute(d); snd.execute(); });
    g.on('weakpt', (d) => { if (!inGame()) return; R().onWeakPoint(d); snd.weakpt(); });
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
    this.bindGameV3();
    g.on('runEnd', (s) => {
      this.pendingRun = null;
      if ((s.reason === 'auto' && !s.stopped) || this.quietEnd) {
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
      snd.setMode('title');
      const pf = this.settings.prestigeFx || 'full';
      if (pf !== 'off' && s.reason !== 'abandonQuick') {
        playPrestigeAnim(0, { color: '#9ff3ff', color2: '#ffe9a8', short: true });
        setTimeout(() => ui.showRunEnd(s), 700);
      } else setTimeout(() => ui.showRunEnd(s), 60);
    });
  }

  // ───────── v3 のイベント (装備・衛星・必殺技・特殊ボス・特殊戦・宙域・研究) ─────────
  bindGameV3() {
    const g = this.game, R = () => this.renderer, ui = this.ui, snd = this.sound;
    const inGame = () => this.screen === 'game' && g.run;
    let lastAbs = 0, lastInv = 0, lastMir = 0, gearToastT = 0;
    g.on('satShot', (d) => { if (inGame()) R().onSatShot(d); });
    g.on('gear', ({ it, isNew, salvaged, src }) => {
      const Rr = GRAR[it.r];
      if (salvaged) return;
      if (inGame() && Rr.i >= 2) R().gearDrop(it.r);
      if (Rr.i >= 4 || src === 'hidden') { snd.rareGet(Math.min(7, Rr.i + 2)); ui.banner(itemName(it), `${Rr.name}の装備${isNew ? ' ・ 初発見' : ''}`, 'gold', 2200); }
      else if (Rr.i >= 2 || isNew) { snd.rareGet(4); ui.toast(itemName(it), `${Rr.name}の装備を入手${isNew ? ' ・ 図鑑に登録' : ''}`, 'weapon', 'info', 1800); }
      else if (performance.now() - gearToastT > 4000) { gearToastT = performance.now(); ui.toast(itemName(it), `${Rr.name}の装備を入手`, 'weapon', 'info', 1300); }
      if (g.meta.gear.got === 0) { g.meta.gear.got = 1; setTimeout(() => ui.hint('gear', '装備を拾った！ メニューやタイトルの「装備」から身につけよう', document.getElementById('btn-menu'), 'down', 6000), 1200); }
    });
    g.on('invFull', () => { if (performance.now() - lastInv > 60000) { lastInv = performance.now(); ui.toast('所持品がいっぱい', '弱い装備から自動で分解しました', 'trash', 'info', 2200); } });
    g.on('sat', ({ id, isNew }) => {
      const s = SAT_MAP[id];
      if (!s || this.quietGrant) return;
      if (isNew) { snd.rareGet(5); ui.banner(s.name, '新しい衛星', 'gold', 1800); } else ui.toast(s.name, '衛星の欠片 +1', 'sat', 'info', 1400);
    });
    g.on('artGet', ({ id }) => { const a = ART_MAP[id]; if (!a || this.quietGrant) return; snd.rareGet(5); ui.banner(a.name, '必殺技を習得', 'gold', 1800); ui.buildArtBar(); });
    g.on('art', ({ id, auto }) => {
      if (!inGame()) return;
      R().onArt(id);
      snd.art(id);
      const a = ART_MAP[id];
      if (a && this.settings.artFx === false && (!auto || this.settings.fx === 'high')) ui.banner(a.name, '', 'syn', 900);
      ui.updateArtBar();
    });
    g.on('artsChange', () => ui.buildArtBar());
    g.on('formChange', () => ui.slow());
    g.on('gearChange', () => { if (g.run) { ui.updateUpgrades(true); ui.slow(); } });
    g.on('spKill', ({ b, first, time, rew }) => {
      const K = BOSS_KINDS[b.kind];
      snd.achieve();
      const mats = Object.entries(rew || {}).filter(([k, v]) => MATS[k] && v > 0).map(([k, v]) => `${MATS[k].name}+${v}`).join(' ・ ');
      setTimeout(() => ui.toast(`${K ? K.name : '特殊ボス'}撃破${first ? ' (初)' : ''}`, `${b.name} ・ ${time.toFixed(1)}秒${mats ? ' ・ ' + mats : ''}`, 'skull', 'ach', 3200), 600);
    });
    g.on('areaClear', ({ a, first, rew }) => {
      snd.achieve();
      const parts = Object.entries(rew || {}).filter(([k, v]) => MATS[k] && v > 0).map(([k, v]) => `${MATS[k].name}+${v}`);
      if (rew && rew.sat && SAT_MAP[rew.sat]) parts.push(`衛星「${SAT_MAP[rew.sat].name}」`);
      if (rew && rew.art && ART_MAP[rew.art]) parts.push(`必殺技「${ART_MAP[rew.art].name}」`);
      ui.banner(`${a.name} 踏破!`, first ? '初踏破の報酬を獲得' : '再踏破の報酬を獲得', 'gold', 2400);
      setTimeout(() => ui.toast(`${a.name} 踏破`, parts.join(' ・ ') || '報酬を獲得', a.icon, 'ach', 3600), 800);
      this.save();
    });
    g.on('evStart', ({ kind, id }) => {
      const name = kind === 'raid' ? (RAID_MAP[id] ? RAID_MAP[id].name : 'レイド') : kind === 'rush' ? 'ボスラッシュ' : '無限ボスラッシュ';
      ui.banner(name, kind === 'raid' ? '90秒で3つの形態を削れ' : 'ボスが連続で現れる', 'warn', 2000);
      ui.updateDepth();
    });
    g.on('evWave', ({ wave }) => { ui.updateDepth(); if (wave % 5 === 0) ui.toast(`${wave}戦 突破`, '', 'skull', 'info', 1200); });
    g.on('evEnd', ({ kind, win, wave, rew }) => {
      const name = kind === 'raid' ? 'レイド' : kind === 'rush' ? 'ボスラッシュ' : '無限ボスラッシュ';
      const mats = Object.entries(rew || {}).filter(([k, v]) => MATS[k] && v > 0).map(([k, v]) => `<span style="color:${MATS[k].color}">${MATS[k].name} +${fmt(v)}</span>`);
      if (rew && rew.gear) mats.push(`<span style="color:${GRAR[rew.gear.r].color}">${itemName(rew.gear)}</span>`);
      if (rew && rew.sat && SAT_MAP[rew.sat]) mats.push(`衛星「${SAT_MAP[rew.sat].name}」`);
      (win ? snd.achieve : snd.fail).call(snd);
      ui.updateDepth(); ui.updateLives();
      const release = ui.holdPause();
      ui.modal({ cls: 'center', title: win ? `${name} 制覇!` : `${name} 終了`, sub: kind === 'raid' ? `削った割合 ${Math.round((rew.p || 0) * 100)}%` : `${wave}戦 突破`,
        body: `<div class="ev-rew">${mats.length ? mats.join('') : '<span>報酬なし</span>'}</div><p class="gd-note">元の深度に戻ります</p>`,
        foot: [{ text: '続ける', cls: 'primary', close: true }], onClose: release });
      this.save();
    });
    g.on('form', ({ form }) => { if (!inGame()) return; R().onForm(); snd.warning(); ui.banner('形態変化', `第${form}形態`, 'warn', 1500); });
    g.on('barrier', ({ broken }) => { if (!inGame()) return; if (broken) { R().onBarrierBreak(); snd.shatter(); ui.banner('障壁破壊', '', 'gold', 900); } else ui.toast('障壁が復活した', '超会心以上か「次元斬」で貫ける', 'shield', 'info', 1400); });
    g.on('absorb', ({ el }) => { if (!inGame() || performance.now() - lastAbs < 6000) return; lastAbs = performance.now(); ui.toast('ダメージを吸収された', `${{ fire: '焔', frost: '氷', thunder: '雷' }[el] || el}の攻撃が回復に変わる`, 'eye', 'info', 1600); });
    g.on('addKill', ({ left }) => { if (inGame() && left === 0) ui.banner('眷属を全滅', 'ボスへのダメージが元に戻った', 'gold', 1200); });
    g.on('seal', () => { if (!inGame()) return; ui.banner('封印', '必殺技が6秒間使えない', 'fail', 1300); ui.updateArtBar(); });
    g.on('mirror', ({ ph }) => { if (!inGame() || performance.now() - lastMir < 7000) return; lastMir = performance.now(); ui.toast('鏡写し', ph ? '今は衛星に耐性 (タップで攻めろ)' : '今はタップに耐性 (衛星で攻めろ)', 'compare', 'info', 1600); });
    g.on('dream', ({ id }) => { const a = AREA_MAP[id]; if (a && inGame()) ui.toast(`夢の法則: ${a.name}`, a.rd, 'star', 'info', 2600); });
    g.on('dreamShift', () => { if (inGame()) ui.toast('夢が揺らぐ', 'ボスの性質が変わった', 'star', 'info', 1200); });
    g.on('hidden', ({ kind, id }) => {
      snd.rareGet(7);
      const name = kind === 'gear' ? (GEAR_MAP[id] ? GEAR_MAP[id].name : '') : kind === 'sat' ? (SAT_MAP[id] ? SAT_MAP[id].name : '') : kind === 'art' ? (ART_MAP[id] ? ART_MAP[id].name : '') : kind === 'combo' ? '星辰の共鳴' : '';
      ui.banner('隠し要素 発見', name, 'gold', 2600);
      this.save();
    });
    g.on('labDone', ({ ids }) => { snd.achieve(); ui.toast('研究完了', ids.map((id) => (RES_MAP[id] ? RES_MAP[id].name : id)).join('・'), 'lab', 'ach', 2600); if (this.screen === 'title') ui.updateTitle(); });
    g.on('autoStop', ({ why }) => ui.toast('自動周回を停止', why, 'auto', 'info', 3000));
    g.on('timeUp', () => ui.banner('時間切れ', 'ランの制限時間に達した', 'fail', 1800));
    g.on('guard', () => { if (inGame()) ui.banner('守護', 'ライフの損失を防いだ', 'gold', 1300); });
    // 機能の解放 (ラン中は軽く知らせ、詳しい紹介はタイトルで)
    this.sysToasted = {};
  }
  checkSysToast() {
    const ids = newlyUnlocked(this.game.meta);
    for (const id of ids) {
      if (this.sysToasted[id]) continue;
      this.sysToasted[id] = true;
      this.sound.unlockFx();
      this.ui.toast(`新機能「${SYS[id].name}」解放`, this.screen === 'game' ? 'メニューから開ける・帰還後に紹介' : '', SYS[id].icon, 'core', 3600);
    }
  }

  // ───────── ループ ─────────
  loop(ts) {
    // FPS 上限 (30 の時は1フレームおきに処理して発熱・電池を抑える)
    if (this.fpsCap === 30 && ts - this.last < 1000 / 34) { requestAnimationFrame((t) => this.loop(t)); return; }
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
      if (this.slowAcc > 0.12) {
        this.slowAcc = 0;
        const r = this.game.run;
        if (r) {
          this.ui.slow();
          // BGM の盛り上がり: コンボ・ラッシュ・ボスの残り時間
          const bossK = r.enemy && r.enemy.type === 'boss' && r.bossMax > 0 && isFinite(r.bossT) ? 1 - r.bossT / r.bossMax : 0;
          this.sound.setIntensity(Math.min(1, Math.min(r.combo || 0, 100) / 100 * 0.6 + (r.rushT > 0 ? 1 : 0) + bossK * 0.5));
        }
      }
      this.sysAcc = (this.sysAcc || 0) + dt;
      if (this.sysAcc > 2) { this.sysAcc = 0; this.checkSysToast(); }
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
