// DOM UI: パネル・モーダル・トースト・ヒント
import {
  UPGRADES, UPGRADE_MAP, UP_CATS, UP_CAT_MAP, asBaseRate, CARDS, CARD_MAP, TAGS, TAG_ORDER, SYNERGY, RARITY, CORES, CORE_MAP,
  ROUTE_MAP, ACHIEVEMENTS, zoneOf, TIER_NAMES, EVO_NAMES, EVO_PERK, SETS,
} from './data.js';
import { upValueLog } from './game.js';
import { applyGfxPreset } from './save.js';
import { BUILDS, BUILD_MAP } from './builds.js';
import { N } from './big.js';
import { fmt, fmtTime, fmtMulLog } from './util.js';
import { icon } from './icons.js';
import { LAYERS, CHAL_MAP, chalGoal } from './layers.js';
import { LayerUI } from './ui-layers.js';
import { ConstelUI } from './ui-constel.js';
import { GearUI } from './ui-gear.js';
import { SatUI } from './ui-sats.js';
import { WorldUI } from './ui-world.js';
import { RecordUI } from './ui-records.js';
import { sysOn } from './unlock.js';
import { AREA_MAP, BOSS_KINDS, pactHeat } from './world.js';
import { power, GRAR } from './gear.js';
import { ART_MAP } from './sats.js';
import { labLv, labSlots } from './lab.js';

const $ = (id) => document.getElementById(id);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

export class UI {
  constructor(app) {
    this.app = app;
    this.g = app.game;
    this.buyMode = 1;
    this.queueOpen = null;
    this.modals = [];
    this.tab = 'up';
    this.cache = {};
    this.hpShown = 1;
    this.comboShown = 0;
  }

  init() {
    document.querySelectorAll('[data-icon]').forEach((el) => { el.innerHTML = icon(el.dataset.icon); });
    $('btn-menu').innerHTML = icon('menu');
    // タブ
    document.querySelectorAll('#tabs .tab').forEach((b) => b.addEventListener('click', () => { this.app.sound.ui(); this.setTab(b.dataset.tab); }));
    // 購入モード
    document.querySelectorAll('#buy-mode button').forEach((b) => b.addEventListener('click', () => {
      this.app.sound.ui();
      this.setBuyMode(b.dataset.mode === 'max' ? 'max' : +b.dataset.mode);
    }));
    $('btn-rush').addEventListener('click', () => this.app.tryRush());
    $('btn-menu').addEventListener('click', () => { this.app.sound.ui(); this.showMenu(); });
    $('btn-boss').addEventListener('click', () => { this.app.sound.ui(); this.g.challengeBoss(); });
    $('btn-start').addEventListener('click', () => { this.app.sound.unlock(); this.app.sound.ui(); this.app.startOrContinue(); });
    $('btn-abandon').addEventListener('click', async () => {
      this.app.sound.ui();
      if (await this.confirm('現在のランを終了し、星核を受け取って新たに出撃しますか？', '帰還する')) this.app.abandonAndStart();
    });
    // タイトルのタイル・リンク (タイルは解放状況に応じて動的に生成するので委譲で受ける)
    document.getElementById('app').addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-open]');
      if (!b || !$('scr-title').contains(b)) return;
      this.app.sound.unlock(); this.app.sound.ui();
      this.open(b.dataset.open);
    });
    $('btn-layer').addEventListener('click', () => { this.app.sound.ui(); this.showHub(); });
    this.buildUpgrades();
    this.hintLayer = h('<div id="hint-global" style="position:fixed;inset:0;z-index:60;pointer-events:none"></div>');
    $('app').appendChild(this.hintLayer);
  }

  setBuyMode(m) {
    this.buyMode = m;
    this.app.settings.buyMode = m;
    document.querySelectorAll('#buy-mode button').forEach((b) => b.classList.toggle('active', String(m) === b.dataset.mode));
    this.updateUpgrades(true);
  }

  setTab(t) {
    this.tab = t;
    document.querySelectorAll('#tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === t));
    document.querySelectorAll('.tab-page').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + t));
    if (t === 'cards') { this.renderCards(); $('tabs').querySelector('[data-tab=cards]').classList.remove('flash'); }
    if (t === 'stats') this.renderStats();
  }

  // ───────── 画面 ─────────
  showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
    document.body.classList.toggle('ingame', id === 'scr-game');
  }
  open(k) {
    const map = {
      meta: () => this.showMeta(), cores: () => this.showCores(), ach: () => this.showAch(), settings: () => this.showSettings(),
      help: () => this.showHelp(), hub: () => this.showHub(), codex: () => this.showCodex(), chal: () => this.showChallenges(),
      furnace: () => this.showFurnace(), laws: () => this.showLaws(), auto: () => this.showAuto(),
      gear: () => this.showGear(), forge: () => this.showGear('forge'), sats: () => this.showSats(), arts: () => this.showArts(),
      map: () => this.showMap(), pact: () => this.showPacts(), lab: () => this.showLab(), arena: () => this.showArena(),
    };
    if (map[k]) map[k]();
  }
  updateTitle() {
    const g = this.g, m = g.meta, P = g.P;
    const run = this.app.pendingRun || g.run;
    const core = CORE_MAP[m.core] || CORE_MAP.white;
    let pills = `<span class="stat-pill">${icon('flag')}最高深度 <b>${m.best}</b></span>
      <span class="stat-pill core">${icon('core')}星核 <b>${fmt(m.cores)}</b></span>`;
    for (let k = 1; k <= 5; k++) {
      const Lk = m.L[k];
      if (!g.layerUnlocked(k) && Lk.total.zero) continue;
      pills += `<span class="stat-pill lay" style="--lc:${LAYERS[k].color}">${icon(LAYERS[k].icon)}${LAYERS[k].ps} <b>${fmt(Lk.pts)}</b></span>`;
    }
    if (m.universe > 0) pills += `<span class="stat-pill lay" style="--lc:#fff3b0">${icon('genesis')}第${m.universe + 1}宇宙</span>`;
    if (pills !== this.cache.titlePills) { $('title-stats').innerHTML = pills; this.cache.titlePills = pills; }
    if (run) {
      $('btn-start').querySelector('.btn-main').textContent = '続きから';
      $('start-sub').textContent = `深度 ${run.depth} ・ ${CORE_MAP[run.core].name}${run.chal ? ' ・ ' + CHAL_MAP[run.chal].name : ''}`;
      $('btn-abandon').hidden = false;
    } else {
      $('btn-start').querySelector('.btn-main').textContent = '出撃';
      $('start-sub').textContent = `${core.name}で挑む`;
      $('btn-abandon').hidden = true;
    }
    // タイル (解放済みの機能だけ並べる)
    const afford = this.smAffordable();
    const newCores = CORES.filter((c) => g.coreUnlocked(c.id) && !(m.seenCores || {})[c.id] && c.id !== 'white').length;
    let ready = 0;
    for (let k = 1; k <= 5; k++) if (g.canPrestige(k)) ready++;
    const hubOn = m.best >= 60 || g.layerUnlocked(1);
    const anyAuto = Object.keys(P.auto).length > 0 || ['au_salv', 'au_equip', 'au_art', 'au_sat', 'au_synth', 'au_lab', 'au_stop', 'au_arena'].some((id) => labLv(m, id));
    const on = (id) => sysOn(m, id);
    const newGear = on('gear') ? m.gear.inv.filter((x) => x.n).length : 0;
    const labIdle = on('lab') && m.lab.q.length < labSlots(m) && m.lab.rd >= 10 ? '!' : 0;
    const keysFull = on('arena') && (m.arena.keys || 0) >= g.keyCap() ? '!' : 0;
    // 並び: 準備 → 成長 → 挑戦 → 記録
    const tiles = [
      ['cores', 'core', '核', newCores, 'prep'],
      on('gear') ? ['gear', 'weapon', '装備', newGear, 'prep'] : null,
      on('sats') ? ['sats', 'sat', '衛星', 0, 'prep'] : null,
      on('arts') ? ['arts', 'sparkle', '必殺技', 0, 'prep'] : null,
      on('map') ? ['map', 'map', '宇宙', 0, 'prep'] : null,
      on('pact') ? ['pact', 'contract', '契約', (m.pact.on || []).length ? pactHeat(m.pact.on) : 0, 'prep'] : null,
      ['meta', 'constellation', '星図', afford, 'grow'],
      hubOn ? ['hub', 'rebirth', '輪廻', ready, 'grow', ready ? 'glow' : ''] : null,
      on('lab') ? ['lab', 'lab', '研究所', labIdle, 'grow'] : null,
      P.furnace ? ['furnace', 'furnace', '次元炉', 0, 'grow'] : null,
      P.laws ? ['laws', 'law', '創世の律', 0, 'grow'] : null,
      anyAuto ? ['auto', 'auto', '自動化', 0, 'grow'] : null,
      P.chal || on('arena') ? ['chal', 'flag', '試練', 0, 'chal'] : null,
      on('arena') ? ['arena', 'skull', '特殊戦', keysFull, 'chal'] : null,
      Object.keys(m.codex).length ? ['codex', 'book', '図鑑', 0, 'rec'] : null,
      ['ach', 'trophy', '実績', 0, 'rec'],
      ['settings', 'settings', '設定', 0, 'rec'],
    ].filter(Boolean);
    const html = tiles.map(([k, ic, name, badge, grp, extra]) => `<button class="tile t-${k} g-${grp} ${extra || ''}" data-open="${k}"><span class="tile-ico">${icon(ic)}</span><span>${name}</span>${badge ? `<em class="badge">${badge}</em>` : ''}</button>`).join('');
    if (html !== this.cache.titleTiles) { $('title-grid').innerHTML = html; this.cache.titleTiles = html; }
    $('title-grid').classList.toggle('dense', tiles.length >= 9);
    document.querySelector('.title-wrap').classList.toggle('dense', tiles.length > 6 || $('title-stats').children.length > 3);
  }

  // ───────── 強化パネル ─────────
  buildUpgrades() {
    const list = $('up-list');
    list.innerHTML = '';
    this.upEls = {};
    let cats = $('up-cats');
    if (!cats) { cats = h('<div id="up-cats" class="up-cats"></div>'); list.parentNode.insertBefore(cats, $('buy-mode') || list); }
    cats.innerHTML = UP_CATS.map((c) => `<button data-cat="${c.id}" style="--cc:${c.color}">${icon(c.icon)}<span>${c.name}</span><em></em></button>`).join('');
    cats.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { this.app.sound.ui(); this.setUpCat(b.dataset.cat); }));
    this.upCatEls = {};
    cats.querySelectorAll('button').forEach((b) => { this.upCatEls[b.dataset.cat] = { b, em: b.querySelector('em'), last: '' }; });
    for (const u of UPGRADES) {
      const cat = UP_CAT_MAP[u.cat] || UP_CATS[1];
      const row = h(`<div class="up-row cat-${u.cat}" data-id="${u.id}" style="--cc:${cat.color}">
        <div class="up-icon">${icon(u.icon)}<i class="up-lb"></i></div>
        <div class="up-main">
          <div class="up-title"><strong>${u.name}</strong><span class="lv"></span><em class="up-new">NEW</em></div>
          <div class="up-desc"></div>
          <div class="up-mile"><i></i></div><div class="up-mile-t"></div>
        </div>
        <button class="up-buy"><span class="cnt"></span><span class="cost"></span></button>
      </div>`);
      list.appendChild(row);
      const btn = row.querySelector('.up-buy');
      this.upEls[u.id] = { row, lv: row.querySelector('.lv'), desc: row.querySelector('.up-desc'), mile: row.querySelector('.up-mile i'), mileT: row.querySelector('.up-mile-t'), btn, cnt: btn.querySelector('.cnt'), cost: btn.querySelector('.cost'), last: {} };
      this.bindHold(btn, () => { this.markUpSeen(u.id); this.app.buy(u.id, this.buyMode); });
      row.querySelector('.up-main').addEventListener('click', () => this.markUpSeen(u.id));
    }
    this.upTease = h('<div class="up-tease" hidden></div>');
    list.appendChild(this.upTease);
    this.setUpCat((this.app.settings && this.app.settings.upCat) || 'all', true);
  }
  setUpCat(c, quiet) {
    if (!UP_CAT_MAP[c]) c = 'all';
    this.upCat = c;
    if (this.app.settings) this.app.settings.upCat = c;
    for (const k in this.upCatEls || {}) this.upCatEls[k].b.classList.toggle('active', k === c);
    if (!quiet) { this.updateUpgrades(true); const l = $('up-list'); if (l) l.scrollTop = 0; }
  }
  markUpSeen(id) {
    const m = this.g.meta;
    const seen = m.seenUp || (m.seenUp = {});
    if (seen[id]) return;
    seen[id] = 1;
    const el = this.upEls[id];
    if (el) el.row.classList.remove('new');
  }

  bindHold(btn, fn) {
    let timer = null, delay = 0, pressed = false;
    const stop = () => { pressed = false; clearTimeout(timer); timer = null; };
    const loop = () => {
      if (!pressed) return;
      fn();
      delay = Math.max(45, delay * 0.82);
      timer = setTimeout(loop, delay);
    };
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.app.sound.unlock();
      pressed = true; delay = 130;
      fn();
      timer = setTimeout(loop, 380);
    });
    btn.addEventListener('pointerup', stop);
    btn.addEventListener('pointercancel', stop);
    btn.addEventListener('pointerleave', stop);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  updateUpgrades(force) {
    const g = this.g, r = g.run;
    if (!r || !this.upEls) return;
    const seen = g.meta.seenUp || {};
    const cat = this.upCat || 'all';
    const afford = { all: 0 }, fresh = {};
    let tease = null;
    for (const u of UPGRADES) {
      const el = this.upEls[u.id];
      if (!g.upVisible(u.id)) {
        if (el.row.style.display !== 'none') el.row.style.display = 'none';
        if (u.need && !(u.sys && !sysOn(g.meta, u.sys)) && (!tease || u.need < tease.need)) tease = u;
        continue;
      }
      const show = cat === 'all' || u.cat === cat;
      const disp = show ? '' : 'none';
      if (el.row.style.display !== disp) el.row.style.display = disp;
      const L = r.up[u.id] || 0;
      const maxed = L >= u.max;
      let n = 1;
      if (this.buyMode === 'max') n = Math.max(1, Math.min(u.max - L, g.upMaxAffordable(u.id)));
      else n = Math.max(1, Math.min(this.buyMode, u.max - L));
      const cost = maxed ? null : g.upCostN(u.id, n);
      const can = !maxed && cost.lte(r.photons);
      const isNew = !seen[u.id] && !!(u.need || u.sys);
      if (can) { afford[u.cat] = (afford[u.cat] || 0) + 1; afford.all++; }
      if (isNew) fresh[u.cat] = fresh.all = 1;
      if (!show && !force) continue;
      const key = `${L}|${n}|${can}|${maxed}|${maxed ? 0 : Math.round(cost.l * 100)}|${isNew}`;
      const descKey = this.upDesc(u.id, L, n, true);
      if (!force && el.last.key === key && el.last.desc === descKey) continue;
      el.last.key = key; el.last.desc = descKey;
      el.lv.textContent = u.id === 'auto' && L === 0 ? '未起動' : `Lv.${L}${u.max !== Infinity ? '/' + u.max : ''}`;
      el.desc.innerHTML = this.upDesc(u.id, L, n);
      // 節目 (10Lvごとの倍率 / 節目ボーナス)
      const miles = u.miles || [];
      const done = miles.filter((x) => L >= x[0]).length;
      const nextM = miles.find((x) => L < x[0]);
      if (u.step) {
        const next = (Math.floor(L / u.step) + 1) * u.step;
        el.mile.style.width = ((L % u.step) / u.step * 100) + '%';
        el.mileT.innerHTML = `Lv${next}でダメージ×${u.stepMul}${nextM ? ` ・ <span class="mt">★Lv${nextM[0]} ${nextM[1]}</span>` : ''}`;
      } else if (nextM) {
        const prev = done ? miles[done - 1][0] : 0;
        el.mile.style.width = (Math.max(0, L - prev) / (nextM[0] - prev) * 100) + '%';
        el.mileT.innerHTML = `<span class="mt">★Lv${nextM[0]}</span> ${nextM[1]}`;
      } else {
        el.mile.style.width = '100%';
        el.mileT.innerHTML = miles.length ? '<span class="mt">★節目ボーナスをすべて獲得</span>' : (maxed ? '最大レベル' : '');
      }
      el.row.classList.toggle('lb1', done >= 1);
      el.row.classList.toggle('lb2', done >= 2);
      el.row.classList.toggle('lb3', miles.length > 0 && done >= miles.length);
      el.row.classList.toggle('can', can);
      el.row.classList.toggle('new', isNew);
      el.row.classList.toggle('maxed', maxed);
      el.btn.classList.toggle('off', !can && !maxed);
      el.btn.classList.toggle('maxed', maxed);
      el.cnt.textContent = maxed ? '' : `×${n}`;
      el.cost.innerHTML = maxed ? 'MAX' : `${icon('photon')}${fmt(cost)}`;
    }
    // カテゴリの購入可能数・新着
    for (const k in this.upCatEls || {}) {
      const ce = this.upCatEls[k];
      const t = `${afford[k] || ''}|${fresh[k] ? 1 : 0}`;
      if (t === ce.last) continue;
      ce.last = t;
      ce.em.textContent = afford[k] || '';
      ce.b.classList.toggle('has', !!afford[k]);
      ce.b.classList.toggle('new', !!fresh[k]);
    }
    const tt = tease ? `${icon('lock')}<span>深度 <b>${tease.need}</b> で「${tease.name}」が解放</span>` : '';
    if (tt !== this.cache.upTease) {
      this.cache.upTease = tt;
      this.upTease.innerHTML = tt;
      this.upTease.hidden = !tt;
    }
  }

  upDesc(id, L, n, keyOnly) {
    const g = this.g, S = g.S;
    const u = UPGRADE_MAP[id];
    switch (id) {
      case 'tap': {
        const cur = g.tapBase();
        const nx = cur.mulLog(upValueLog('tap', L + n, S.stepTap) - upValueLog('tap', L, S.stepTap));
        if (keyOnly) return `${fmt(cur)}${fmt(nx)}${S.noTap}`;
        if (S.noTap) return '<b>試練によりタップ無効</b>';
        return `1撃 <b>${fmt(cur)}</b> → <em>${fmt(nx)}</em>`;
      }
      case 'auto': {
        const cur = g.autoDps();
        const nx = L > 0 ? cur.mulLog(upValueLog('auto', L + n, S.stepAuto) - upValueLog('auto', L, S.stepAuto))
          : N.fromLog(upValueLog('auto', L + n, S.stepAuto) + S.autoLgMul + g.globalLog());
        if (keyOnly) return `${fmt(cur)}${fmt(nx)}${S.autoZero}`;
        if (S.autoZero) return '<b>停止中 (星紋・試練・ルールの効果)</b>';
        return L === 0 ? `起動すると毎秒 <em>${fmt(nx)}</em> の自動攻撃` : `毎秒 <b>${fmt(cur)}</b> → <em>${fmt(nx)}</em>`;
      }
      case 'asSpd': {
        const rate = g.asRate();
        const base = asBaseRate(L), nb = asBaseRate(Math.min(u.max, L + n));
        if (keyOnly) return `${rate.toFixed(1)}|${g.asOn}`;
        const cur = rate > 0 ? `<b>${rate.toFixed(1)}回/秒</b>` : `<b>${g.asOn ? '停止中' : 'OFF'}</b>`;
        return `${cur} 基礎 ${base.toFixed(2)} → <em>${nb.toFixed(2)}</em>`;
      }
    }
    if (!u || !u.eff) return '';
    const nxL = Math.min(u.max, L + n);
    if (keyOnly) return `${L}|${n}`;
    if (L >= u.max) return `${u.desc} <b>${u.eff(L)}</b>`;
    return `${L > 0 ? `<b>${u.eff(L)}</b>` : '<b>未習得</b>'} → <em>${u.eff(nxL)}</em> <span class="ud">${u.desc}</span>`;
  }

  /** ボス登場の演出 (名前・称号・危険度) */
  bossIntro(e) {
    if (!e || this.app.screen !== 'game') return;
    const g = this.g;
    const lv = g.dangerOf(e);
    const kind = e.ev === 'raid' ? 'raid' : e.kind;
    const title = kind && BOSS_KINDS[kind] ? BOSS_KINDS[kind].name : e.type === 'boss' ? `深度${e.depth || g.run.depth}の主` : '';
    const col = kind && BOSS_KINDS[kind] ? BOSS_KINDS[kind].color : '#ff6f8f';
    const stars = '★'.repeat(lv) + '<i>' + '★'.repeat(5 - lv) + '</i>';
    const words = ['', '余裕', '互角以上', '油断禁物', '危険', '極めて危険'];
    const layer = $('banner-layer');
    layer.querySelectorAll('.boss-intro').forEach((x) => x.remove());
    const el = h(`<div class="boss-intro lv${lv}" style="--bc:${col}"><div class="bi-band">
      <small>WARNING ・ ${title}</small><b></b><span class="bi-danger">危険度 ${stars}<em>${words[lv]}</em></span></div></div>`);
    el.querySelector('b').textContent = e.name || 'BOSS';
    layer.appendChild(el);
    setTimeout(() => el.remove(), 2600);
    this.app.sound.bossIntro(lv);
  }

  /** ビルドの型の一覧 (成立条件への近さ・長所・短所) */
  showBuilds() {
    const g = this.g, r = g.run;
    if (!r) return;
    const body = h('<div class="bld-list"></div>');
    const act = r.builds || [];
    body.innerHTML = `<p class="set-note">ランの構成から「型」が判定され、長所と短所が付く (同時に2つまで。強く成立している順)。判定は数秒ごと。</p>` + BUILDS.map((b) => {
      let v = 0; try { v = b.cond(g, r, g.S) || 0; } catch (e) { v = 0; }
      const on = act.includes(b.id);
      return `<div class="bld ${on ? 'on' : ''}" style="--bc:${b.color}"><span class="bld-ico">${icon(b.icon)}</span><div><b>${b.name}${on ? '<em>発動中</em>' : ''}</b>
        <p><span class="pro">＋ ${b.pros}</span><span class="con">－ ${b.cons}</span></p><div class="bld-bar"><i style="width:${Math.min(100, v * 100).toFixed(0)}%"></i></div></div></div>`;
    }).join('');
    this.modal({ cls: 'full', title: 'ビルドの型', sub: '16の型と成立までの近さ', body, closeBtn: true });
  }

  /** 戦闘画面左下の自動光撃ボタン */
  updateAsBtn() {
    const g = this.g, b = $('btn-as');
    if (!b) return;
    const show = !!g.run && g.asUnlocked() && !g.S.noTap;
    const rate = show ? g.asRate() : 0;
    const t = show ? (g.asOn ? (rate >= 10 ? rate.toFixed(0) : rate.toFixed(1)) + '/秒' : 'OFF') : '';
    const key = `${show}|${g.asOn}|${t}|${rate >= 12}`;
    if (key === this.cache.asBtn) return;
    this.cache.asBtn = key;
    b.hidden = !show;
    b.classList.toggle('on', !!g.asOn);
    b.classList.toggle('fast', rate >= 12);
    $('as-rate').textContent = t;
  }

  flashUpgrade(id) {
    const el = this.upEls[id];
    if (!el) return;
    el.row.classList.remove('flash'); void el.row.offsetWidth; el.row.classList.add('flash');
  }

  // ───────── 星紋タブ ─────────
  renderCards() {
    const g = this.g, r = g.run;
    const page = $('tab-cards');
    if (!r) { page.innerHTML = ''; return; }
    const counts = g.tagCounts;
    let html = `<div class="sec-title">シナジー<small>同じ属性の星紋Lvを集めると段階的に発動</small></div><div class="syn-grid">`;
    for (const tag of TAG_ORDER) {
      const t = TAGS[tag], n = counts[tag] || 0, tiers = SYNERGY[tag];
      const tier = tiers.filter((s) => n >= s.n).length;
      const next = tiers.find((s) => n < s.n);
      html += `<button class="syn ${n ? 'has' : ''} t${tier}" style="--tc:${t.color}" data-tag="${tag}">
        <span class="syn-ico">${icon(t.icon)}</span>
        <span><span class="syn-n">${t.name} ${n}${next ? `<small style="color:var(--dim)">/${next.n}</small>` : ''}</span>
        <span class="syn-dots">${tiers.map((s, i) => `<i class="${i < tier ? 'on' : ''}"></i>`).join('')}</span></span></button>`;
    }
    html += '</div>';
    // セット効果
    const sets = SETS.map((st) => ({ st, have: st.cards.filter((id) => r.cards[id]).length })).filter((x) => x.have > 0);
    if (sets.length) {
      html += `<div class="sec-title">セット効果<small>${g.S.setNeed}枚で発動</small></div><div class="set-list">`;
      for (const { st, have } of sets.sort((a, b) => b.have - a.have)) {
        const on = r.sets && r.sets.includes(st.id);
        html += `<div class="set-chip ${on ? 'on' : ''}"><b>${st.name}</b><span>${have}/${st.cards.length}</span><small>${st.desc}</small>
          <em>${st.cards.map((id) => `<i class="${r.cards[id] ? 'h' : ''}">${CARD_MAP[id] ? CARD_MAP[id].name : id}</i>`).join('')}</em></div>`;
      }
      html += '</div>';
    }
    const owned = Object.entries(r.cards).map(([id, lv]) => [CARD_MAP[id], lv]).filter(([c]) => c)
      .sort((a, b) => RARITY[b[0].r].rank - RARITY[a[0].r].rank);
    const nOwn = g.distinctCards();
    html += `<div class="sec-title">所持している星紋<small class="${nOwn >= g.S.slots ? 'full' : ''}">星紋枠 ${nOwn} / ${g.S.slots}${nOwn >= g.S.slots ? '(満杯: 新しい星紋は出現しない)' : ''}</small></div><div class="owned-list">`;
    if (!owned.length) html += `<div class="empty-note">まだ星紋を持っていません。<br>強敵(深度x5)・ボス(深度x0)を倒すと獲得できます。</div>`;
    for (const [c, lv] of owned) {
      const e = (r.evo && r.evo[c.id]) || 0;
      const t = TAGS[c.tag];
      html += `<div class="mini-card r-${c.r}" style="--tc:${t.color};--rc:${RARITY[c.r].color}">
        <span class="mc-ico">${icon(t.icon)}</span>
        <div><div class="mc-name">${e ? `<span class="evo e${e}">${EVO_NAMES[e]}</span>` : ''}${c.name}<small>${RARITY[c.r].name} Lv${lv}${c.max > 1 ? '/' + c.max : ''}</small></div>
        <div class="mc-desc">${c.desc(lv)}${e ? `<br><span class="evo-d">${EVO_NAMES[e]}特典×${e}: ${EVO_PERK[c.tag].d(RARITY[c.r].f * g.S.evoBoost)}</span>` : ''}</div></div></div>`;
    }
    html += '</div>';
    page.innerHTML = html;
    page.querySelectorAll('.syn').forEach((b) => b.addEventListener('click', () => this.showSynergy(b.dataset.tag)));
    $('cards-count').textContent = nOwn;
  }

  showSynergy(tag) {
    const t = TAGS[tag], n = this.g.tagCounts[tag] || 0;
    const body = SYNERGY[tag].map((s) => `<div class="mini-card" style="--tc:${t.color};--rc:${n >= s.n ? t.color : 'rgba(255,255,255,.1)'};opacity:${n >= s.n ? 1 : 0.55}">
      <span class="mc-ico">${n >= s.n ? icon('check') : icon('lock')}</span><div><div class="mc-name">${t.name} ×${s.n}</div><div class="mc-desc">${s.desc}</div></div></div>`).join('');
    const cx = this.g.meta.codex;
    const list = CARDS.filter((c) => c.tags.includes(tag) && (cx[c.id] || (!c.hidden && !c.mat && this.g.rarityUnlocked(c.r)))).map((c) => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border-radius:8px;font-size:11px;background:rgba(255,255,255,.06);border-left:3px solid ${RARITY[c.r].color}">${c.name}</span>`).join('');
    this.modal({ cls: 'center', title: `${t.name}のシナジー`, sub: `現在 ${t.name} の星紋Lv合計: ${n}`, body: `<div class="owned-list">${body}</div><div class="sec-title" style="margin-top:12px">${t.name}の星紋</div><div>${list}</div>`, foot: [{ text: '閉じる', cls: '', close: true }] });
  }

  // ───────── 能力タブ ─────────
  renderStats() {
    const g = this.g, r = g.run, S = g.S;
    if (!r) return;
    const rows = [
      ['光撃 (1撃)', S.noTap ? '無効' : fmt(g.tapBase())],
      ['衛星DPS', S.autoZero ? '停止中' : fmt(g.autoDps()) + '/秒'],
      ['全ダメージ倍率', '×' + fmtMulLog(g.globalLog())],
      ['会心率', (g.critChanceNow() * 100).toFixed(0) + '%'],
      ['会心倍率', '×' + (S.critDmg * S.critDmgMul).toFixed(2)],
      ['コンボ', `${r.combo} (×${g.comboMul().toFixed(2)})`],
      ['コンボ上限 / 猶予', `${S.comboInfinite ? '∞' : S.comboCap} / ${S.comboWindow.toFixed(1)}秒`],
      ['ラッシュ', `×${S.rushMul.toFixed(1)} ・ ${S.rushDur.toFixed(1)}秒`],
      ['光子獲得倍率', '×' + fmtMulLog(g.goldLog())],
      ['ボス制限時間', r.bossMax === Infinity || g.permFor(r).rules.noTimer ? '無制限' : S.bossTime.toFixed(0) + '秒'],
      ['ライフ', `${r.lives} / ${S.lives}`],
      ['リロール', `${r.rerolls}回`],
      ['星紋の選択肢 / 星紋枠', `${S.choices}枚 / ${g.distinctCards()}・${S.slots}`],
      ['会心段階の上限', TIER_NAMES[Math.min(S.tierCap, TIER_NAMES.length - 1)]],
    ];
    if (S.burnMax > 0) rows.push(['燃焼', `${Math.floor(r.burn)}/${S.burnMax} ・ ${fmt(N.fromLog(g.burnLog()))}/秒`]);
    if (S.thunderChance > 0) rows.push(['落雷', `${(S.thunderChance * 100).toFixed(0)}% ・ ×${S.thunderMul.toFixed(1)} ・ 連鎖${S.thunderChains}`]);
    if (S.frostMax > 0) rows.push(['凍気', `${Math.floor(r.frost)}/${S.frostMax} ・ 被ダメ×${fmtMulLog(g.enemyAmpLog())}`]);
    if (S.doubleHit) rows.push(['連撃確率', (S.doubleHit * 100).toFixed(0) + '%']);
    if (S.goldenChance) rows.push(['黄金の虚晶', (S.goldenChance * 100).toFixed(0) + '%']);
    rows.push(['核', CORE_MAP[r.core].name]);
    if (r.route) rows.push(['航路', ROUTE_MAP[r.route].name]);
    if (r.chal) { const c = CHAL_MAP[r.chal]; rows.push(['試練', `${c.name} (目標 深度${chalGoal(c, g.meta.chal[r.chal] || 0)})`]); }
    for (let k = 1; k <= 5; k++) if (g.layerUnlocked(k)) rows.push([`${LAYERS[k].name}で得られる${LAYERS[k].ps}P`, g.canPrestige(k) ? '+' + fmt(g.pending(k)) : `深度${LAYERS[k].T}で解放`]);
    const m = g.meta;
    if (r.area && AREA_MAP[r.area] && sysOn(m, 'map')) rows.push(['宙域', AREA_MAP[r.area].name + (r.dream && AREA_MAP[r.dream] ? ` (夢: ${AREA_MAP[r.dream].name})` : '')]);
    if (r.pacts && r.pacts.length) rows.push(['契約の危険度', pactHeat(r.pacts)]);
    if (sysOn(m, 'gear')) { let p = 0; const e = g.eqMap(); for (const k in e) if (e[k]) p += power(e[k]); rows.push(['装備の戦力', fmt(p)]); }
    if (g.gearSets && g.gearSets.some((x) => x.t > 0)) rows.push(['装備セット', g.gearSets.filter((x) => x.t > 0).map((x) => `${x.n}つ`).join('・')]);
    if (g.form && g.form.length) rows.push(['衛星の編成', `${g.form.length}機`]);
    if (g.combos && g.combos.length) rows.push(['星辰の共鳴', g.combos.map((c) => c.name).join('・')]);
    if (r.ev) rows.push(['特殊戦', `${{ rush: 'ボスラッシュ', inf: '無限ボスラッシュ', raid: 'レイド' }[r.ev.kind]} ${r.ev.wave + 1}戦目`]);
    rows.push(['撃破数', r.stats.kills.toLocaleString()], ['最大ダメージ', fmt(r.stats.maxHit)], ['最大コンボ', r.stats.maxCombo], ['経過時間', fmtTime(r.stats.time)]);
    // 火力の内訳 (数秒ごとに計算し直す)
    const now = performance.now();
    if (!this.bdCache || now - this.bdCache.t > 4000 || this.bdCache.run !== r) this.bdCache = { t: now, run: r, bd: g.damageBreakdown() };
    const bd = this.bdCache.bd;
    let bdHtml = '';
    if (bd && bd.base) {
      const L10 = Math.log10;
      const tapDps = S.noTap ? -Infinity : bd.base.tap + L10(6 * g.comboMul());
      const parts = [['手動の光撃 (毎秒6回の目安)', tapDps, '#5ef0ff'], ['自動光撃', bd.base.as > -Infinity ? bd.base.as + L10(g.comboMul()) : -Infinity, '#ffe9a8'], ['衛星', bd.base.auto, '#7dffb2']];
      const mx = Math.max(...parts.map((p) => p[1]));
      const tot = parts.reduce((a, p) => a + (p[1] > -Infinity ? 10 ** (p[1] - mx) : 0), 0) || 1;
      const share = parts.map(([n, v, c]) => [n, v > -Infinity ? 10 ** (v - mx) / tot : 0, c]);
      bdHtml = `<div class="dmg-box"><h4>${icon('stats')}火力の割合</h4><div class="dmg-bar">${share.map(([n, f, c]) => `<i style="width:${(f * 100).toFixed(1)}%;background:${c}"></i>`).join('')}</div>
        <div class="dmg-leg">${share.map(([n, f, c]) => `<span><i style="background:${c}"></i>${n} <b>${(f * 100).toFixed(0)}%</b></span>`).join('')}</div>
        <h4>${icon('boost')}要素ごとの倍率 <small>(外した場合との比較)</small></h4>
        <div class="dmg-rows">${bd.rows.map((x) => `<div class="k">${x.name}</div><div class="v">光撃 <b>${fmtMulLog(Math.max(0, x.tap))}</b> 衛星 <b>${fmtMulLog(Math.max(0, x.auto))}</b>${bd.base.as > -Infinity ? ` 自動 <b>${fmtMulLog(Math.max(0, x.as))}</b>` : ''}</div>`).join('')}</div></div>`;
    }
    if (g.asUnlocked()) {
      rows.splice(2, 0, ['自動光撃', g.asOn ? `${g.asRate().toFixed(1)}回/秒 ・ 1撃 ${fmt(N.fromLog(g.asHitLog()))}` : 'OFF'],
        ['自動光撃の会心率・段階', `+${(S.asCrit * 100).toFixed(0)}% ・ +${S.asTier}`]);
    }
    rows.unshift(['ビルド共鳴', (r.builds || []).length ? r.builds.map((id) => `<span class="bld-chip" style="--bc:${BUILD_MAP[id].color}">${BUILD_MAP[id].name}</span>`).join('') : '<span class="dim">なし</span>']);
    if (S.chase > 0) rows.push(['追撃', `${(S.chase * 100).toFixed(0)}% ・ 威力${(S.chaseMul * 100).toFixed(0)}% ・ 連鎖${S.chaseChain}`]);
    if (S.exec > 0) rows.push(['処刑', `HP${(S.exec * 100).toFixed(1)}%以下 ・ とどめ×${S.execMul.toFixed(1)}`]);
    if (S.wpMul > 1) rows.push(['弱点看破', `${S.wpEvery}秒ごと ${S.wpDur.toFixed(1)}秒 ×${S.wpMul.toFixed(1)}`]);
    if (S.tierUp > 0) rows.push(['上位会心', (S.tierUp * 100).toFixed(1) + '%']);
    $('tab-stats').innerHTML = `<button class="btn ghost st-more">${icon('stats')}<span>詳しい能力・発動中の効果</span></button><button class="btn ghost st-builds">${icon('compare')}<span>ビルドの型 (16種)</span></button>${bdHtml}<div class="stat-table">${rows.map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join('')}</div>`;
    $('tab-stats').querySelector('.st-more').addEventListener('click', () => { this.app.sound.ui(); this.showStatsDetail(); });
    $('tab-stats').querySelector('.st-builds').addEventListener('click', () => { this.app.sound.ui(); this.showBuilds(); });
  }

  // ───────── 毎フレーム更新 ─────────
  frame(dt) {
    const g = this.g, r = g.run;
    if (!r || !r.enemy) return;
    const e = r.enemy;
    const ratio = e.hp.zero ? 0 : Math.max(0, Math.min(1, 10 ** (e.hp.l - e.maxHp.l)));
    if (Math.abs(ratio - this.hpShown) > 0.0005 || this.cache.enemy !== e) {
      this.hpShown = ratio;
      $('hp-fill').style.transform = `scaleX(${ratio})`;
      $('hp-ghost').style.transform = `scaleX(${ratio})`;
    }
    // コンボ
    if (r.combo !== this.comboShown) {
      const el = $('combo');
      const c = r.combo;
      el.classList.toggle('show', c >= 2);
      if (c >= 2) {
        $('combo-n').textContent = c;
        $('combo-m').textContent = '×' + g.comboMul().toFixed(2);
        const tier = c >= 1000 ? 4 : c >= 300 ? 3 : c >= 100 ? 2 : c >= 30 ? 1 : 0;
        if (tier !== this.cache.comboTier) { el.className = `combo show t${tier}`; this.cache.comboTier = tier; }
        if (c > this.comboShown) $('combo-n').animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 140, easing: 'ease-out' });
      }
      this.comboShown = c;
    }
    // ボスタイマー
    if (e.type === 'boss') {
      const bt = $('boss-timer');
      if (bt.hidden) bt.hidden = false;
      const k = r.bossT === Infinity ? 1 : Math.max(0, r.bossT / (r.bossMax || 30));
      $('bt-fill').style.transform = `scaleX(${k})`;
      const s = r.bossT === Infinity ? '∞' : Math.max(0, r.bossT).toFixed(1);
      if (this.cache.bt !== s + r.warnT) { $('bt-text').textContent = r.warnT > 0 ? 'WARNING' : r.bossT === Infinity ? '制限時間なし' : s + '秒'; this.cache.bt = s + r.warnT; }
      bt.classList.toggle('danger', r.bossT < 8);
    } else if (!$('boss-timer').hidden) $('boss-timer').hidden = true;
    // ラッシュゲージ
    const rb = $('btn-rush');
    let off;
    if (r.rushT > 0) off = 175.9 * (1 - r.rushT / (r.rushMax || 1));
    else off = 175.9 * (1 - r.rush / 100);
    if (Math.abs(off - (this.cache.rushOff ?? -1)) > 0.5) { $('rush-ring').style.strokeDashoffset = off; this.cache.rushOff = off; }
    const st = r.rushT > 0 ? 'active' : r.rush >= 100 ? 'ready' : '';
    if (st !== this.cache.rushSt) { rb.className = 'rush-btn ' + st; this.cache.rushSt = st; }
    this.updateArtBar();
  }

  // ───────── 低頻度更新 (約8Hz) ─────────
  slow() {
    const g = this.g, r = g.run;
    if (!r) return;
    const e = r.enemy;
    const ph = fmt(r.photons);
    if (ph !== this.cache.ph) { $('photons').textContent = ph; this.cache.ph = ph; }
    const pps = '+' + fmt(g.income) + '/秒';
    if (pps !== this.cache.pps) { $('pps').textContent = pps; this.cache.pps = pps; }
    const td = fmt(g.tapBase());
    if (td !== this.cache.td) { $('tap-dmg').textContent = td; this.cache.td = td; }
    const ad = g.S.autoZero ? '停止' : fmt(g.autoDps());
    if (ad !== this.cache.ad) { $('auto-dps').textContent = ad; this.cache.ad = ad; }
    const asR = g.asRate();
    const asd = asR > 0 ? fmt(N.fromLog(g.asHitLog() + Math.log10(asR))) : '';
    if (asd !== this.cache.asd) { $('as-dps').textContent = asd; $('as-line').hidden = !asd; this.cache.asd = asd; }
    this.updateAsBtn();
    if (e) {
      const ht = `${fmt(e.hp)} / ${fmt(e.maxHp)}`;
      if (ht !== this.cache.ht) { $('hp-text').textContent = ht; this.cache.ht = ht; }
    }
    this.updateLayerChip();
    // 状態異常
    const S = g.S;
    let status = '';
    if (S.burnMax > 0 && r.burn > 0) status += `<span class="status burn">${icon('fire')}${Math.floor(r.burn)}</span>`;
    if (S.frostMax > 0 && r.frost > 0) status += `<span class="status frost">${icon('snow')}${Math.floor(r.frost)}/${S.frostMax}</span>`;
    if (S.thunderCharge && r.charge > 0) status += `<span class="status charge">${icon('bolt')}${r.charge}</span>`;
    if (e && e.ab) {
      if (e.ab.forms > 1) status += `<span class="status sp">${icon('awaken')}${e.form || 1}/${e.ab.forms}</span>`;
      if (e.bar && !e.bar.zero) status += `<span class="status bar">${icon('shield')}${fmt(e.bar)}</span>`;
      if (e.adds > 0) status += `<span class="status sp">${icon('skull')}眷属${e.adds}</span>`;
      if (e.ab.mirror) status += `<span class="status sp">${icon('compare')}${e.mirPh ? '衛星耐性' : 'タップ耐性'}</span>`;
      for (const k of ['regen', 'absorb', 'weak', 'critRes', 'tapRes', 'satRes', 'cap', 'haste', 'timeRes', 'pctRes']) if (e.ab[k]) status += `<span class="status ab">${{ regen: '再生', absorb: '吸収', weak: '弱点', critRes: '会心耐性', tapRes: 'タップ耐性', satRes: '衛星耐性', cap: '上限', haste: '加速', timeRes: '時間耐性', pctRes: '割合耐性' }[k]}${k === 'weak' || k === 'absorb' ? ':' + ({ fire: '焔', frost: '氷', thunder: '雷', tap: 'タップ', sat: '衛星', art: '技', all: '全' }[e.ab[k]] || '') : ''}</span>`;
    }
    if (r.sealT > 0) status += `<span class="status seal">${icon('lock')}封印 ${r.sealT.toFixed(0)}s</span>`;
    if (status !== this.cache.status) { $('status-row').innerHTML = status; this.cache.status = status; }
    // バフ
    let buffs = '';
    if (r.rushT > 0) buffs += `<div class="buff rush">${icon('rush')}RUSH ×${S.rushMul.toFixed(0)} ${r.rushT.toFixed(1)}s</div>`;
    if (r.blessT > 0) buffs += `<div class="buff bless">${icon('star')}祝福 ×5 ${r.blessT.toFixed(0)}s</div>`;
    if (r.route) buffs += `<div class="buff route">${icon(ROUTE_MAP[r.route].icon)}${ROUTE_MAP[r.route].name}</div>`;
    if (r.chal) { const c = CHAL_MAP[r.chal]; buffs += `<div class="buff chal">${icon(c.icon)}${c.name} 目標${chalGoal(c, g.meta.chal[r.chal] || 0)}</div>`; }
    const tb = (t, ic, cls, label) => (r[t] > 0 ? `<div class="buff ${cls}">${icon(ic)}${label} ${r[t].toFixed(0)}s</div>` : '');
    buffs += tb('focusT', 'crit', 'v3', '会心の極意') + tb('weakT', 'target', 'v3', '弱点看破') + tb('genT', 'genesis', 'v3', '創世の光') + tb('mirrorT', 'compare', 'v3', '鏡像')
      + tb('spiritT', 'sparkle', 'v3', '星霊') + tb('eclT', 'eye', 'v3', '日蝕') + tb('odT', 'engine', 'v3', '過負荷') + tb('timeStopT', 'hourglass', 'v3', '時間停止');
    if (r.shield) buffs += `<div class="buff v3">${icon('shield')}光の盾</div>`;
    if (S.runLimit && !r.ev) buffs += `<div class="buff chal">${icon('clock')}残り ${fmtTime(Math.max(0, S.runLimit - r.stats.time))}</div>`;
    if (buffs !== this.cache.buffs) { $('buffs').innerHTML = buffs; this.cache.buffs = buffs; }
    $('btn-boss').hidden = !r.farming;
    this.updateUpgrades();
    if (!g.meta.hints.buy && r.photons.gte(g.upCost('tap')) && !r.queue.length) {
      this.hint('buy', '光子が貯まった！ 強化して強くなろう (長押しで連続購入)', this.upEls.tap.btn, 'down', 5000);
    }
    if (this.tab === 'stats') {
      this.cache.statT = (this.cache.statT || 0) + 1;
      if (this.cache.statT % 8 === 0) this.renderStats();
    }
    this.syncQueue();
  }

  // ───────── 敵/深度表示 ─────────
  onSpawn(e) {
    const name = $('enemy-name');
    const kind = e.sp && BOSS_KINDS[e.kind] ? BOSS_KINDS[e.kind] : null;
    name.textContent = (kind ? `【${kind.name}】` : e.ev === 'raid' ? '【レイド】' : e.type === 'elite' ? '【強敵】' : e.type === 'boss' ? '【BOSS】' : '') + e.name;
    name.className = 'enemy-name ' + e.type + (kind || e.ev ? ' sp' : '');
    name.style.setProperty('--kc', kind ? kind.color : e.ev === 'raid' ? '#ff5a6e' : '');
    $('enemy-ui').querySelector('.hpbar').className = 'hpbar ' + e.type;
    this.cache.enemy = e;
    this.hpShown = -1;
    const ghost = $('hp-ghost');
    ghost.style.transition = 'none';
    ghost.style.transform = 'scaleX(1)';
    void ghost.offsetWidth;
    ghost.style.transition = '';
    this.updateDepth();
  }
  updateDepth() {
    const g = this.g, r = g.run;
    if (!r) return;
    const z = g.zoneAt(r.depth);
    $('zone-name').textContent = r.ev ? `${{ rush: 'ボスラッシュ', inf: '無限ボスラッシュ', raid: 'レイド' }[r.ev.kind]} ・ 第${r.ev.wave + 1}戦` : z.name;
    $('depth').textContent = r.depth;
    const pips = $('pips');
    let html = '';
    if (r.farming) html = '<small style="font-size:10px;color:#ffb2c2;margin-left:4px">周回中</small>';
    else if (r.depth % 10 === 0) html = '<i class="boss on"></i>';
    else if (r.depth % 10 === 5) html = '<i class="elite on"></i>';
    else { const need = g.stageNeed(); for (let i = 0; i < need; i++) html += `<i class="${i < r.kills ? 'on' : ''}"></i>`; }
    if (html !== this.cache.pips) { pips.innerHTML = html; this.cache.pips = html; }
    this.updateLives();
  }
  updateLives() {
    const g = this.g, r = g.run;
    if (!r) return;
    const key = r.lives + '/' + g.S.lives;
    if (key === this.cache.lives) return;
    this.cache.lives = key;
    let html = '';
    for (let i = 0; i < g.S.lives; i++) html += icon('heart', i < r.lives ? '' : 'empty');
    $('lives').innerHTML = html;
  }

  // ───────── バナー・トースト・ヒント ─────────
  banner(main, sub = '', cls = '', dur = 1600) {
    // 星紋の大演出 (中央のカットイン) の最中は重ならないよう、終わってから出す (最新の1件だけ)
    if (cls !== 'combo-b' && cls !== 'warn' && document.querySelector('#app > .rfx:not(.out)')) {
      clearTimeout(this._bannerQ);
      this._bannerQ = setTimeout(() => this.banner(main, sub, cls, dur), 900);
      return;
    }
    const layer = $('banner-layer');
    if (cls !== 'combo-b') layer.querySelectorAll('.banner:not(.combo-b)').forEach((b) => b.remove());
    const el = h(`<div class="banner ${cls}" style="animation-duration:${dur}ms"><span class="b-main"></span>${sub ? '<span class="b-sub"></span>' : ''}</div>`);
    el.querySelector('.b-main').textContent = main;
    if (sub) el.querySelector('.b-sub').textContent = sub;
    layer.appendChild(el);
    setTimeout(() => el.remove(), dur + 50);
  }
  toast(title, sub = '', ico = 'trophy', cls = 'ach', dur = 2800) {
    const root = $('toast-root');
    // ゲーム中は敵のHPバーを隠さないよう、バトル領域の下端に表示する
    // 画面 (シート) が開いているときはその内容に重ならないよう上端に出す
    const modalOpen = !!$('modal-root').querySelector('.modal:not(.closing)');
    root.classList.toggle('top', modalOpen);
    if (document.body.classList.contains('ingame') && !modalOpen) {
      const b = $('battle').getBoundingClientRect();
      root.style.bottom = Math.max(8, window.innerHeight - b.bottom + 10) + 'px';
    } else root.style.bottom = '';
    while (root.children.length > 2) root.firstChild.remove();
    const el = h(`<div class="toast ${cls}"><span class="t-ico">${icon(ico)}</span><div><div class="t-title"></div>${sub ? '<small></small>' : ''}</div></div>`);
    el.querySelector('.t-title').textContent = title;
    if (sub) el.querySelector('small').textContent = sub;
    root.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, dur);
  }
  hint(id, text, target, dir = 'down', dur = 5200) {
    const m = this.g.meta;
    m.hints ||= {};
    if (m.hints[id]) return;
    // モーダル表示中や別のヒント表示中は重ならないよう、後で出す
    if (this.modals.length || this.hintLayer.querySelector('.hint:not(.out)')) {
      this.pendingHints ||= [];
      if (!this.pendingHints.some((p) => p[0] === id)) this.pendingHints.push([id, text, target, dir, dur]);
      return;
    }
    m.hints[id] = true;
    const tgt = typeof target === 'string' ? document.querySelector(target) : target;
    if (!tgt) return;
    const r0 = tgt.getBoundingClientRect ? tgt.getBoundingClientRect() : tgt;
    const rect = { left: r0.left, top: r0.top, width: r0.width || 0, height: r0.height || 0 };
    rect.bottom = rect.top + rect.height;
    if (tgt.getBoundingClientRect && rect.width === 0 && rect.height === 0) { m.hints[id] = false; return; }
    const el = h(`<div class="hint ${dir}"></div>`);
    el.textContent = text;
    this.hintLayer.appendChild(el);
    const bw = el.offsetWidth, bh = el.offsetHeight;
    const vw = window.innerWidth;
    const cx = rect.left + rect.width / 2;
    const left = Math.max(10, Math.min(vw - bw - 10, cx - bw / 2));
    const top = dir === 'down' ? rect.top - bh - 12 : dir === 'center' ? rect.top - bh / 2 : rect.bottom + 12;
    el.style.left = left + 'px'; el.style.top = Math.max(8, top) + 'px';
    el.style.setProperty('--ax', (cx - left) + 'px');
    let dead = false;
    const kill = () => {
      if (dead) return;
      dead = true;
      el.classList.add('out');
      setTimeout(() => { el.remove(); this.flushHints(); }, 260);
    };
    el.addEventListener('pointerdown', kill);
    setTimeout(kill, dur);
  }
  clearHints() { this.hintLayer.innerHTML = ''; }
  flushHints() {
    if (!this.pendingHints?.length || this.modals.length || !$('scr-game').classList.contains('active')) return;
    if (this.hintLayer.querySelector('.hint:not(.out)')) return;
    const p = this.pendingHints.shift();
    // 流れ星など時間が経つと意味のないヒントは捨てる (また発生した時に出る)
    if (p[0] === 'star') { this.flushHints(); return; }
    this.hint(...p);
  }

  // ───────── モーダル基盤 ─────────
  modal({ cls = '', title = '', sub = '', head = '', body = '', foot = [], closable = true, onClose = null, closeBtn = false, scene = null }) {
    const prevScene = this.app.sound.scene;
    if (scene) this.app.sound.setScene(scene);
    const root = $('modal-root');
    const el = h(`<div class="modal ${cls}"><div class="sheet">
      <div class="sheet-head">${head || `<h2></h2>${sub ? '<p></p>' : ''}`}${closeBtn ? `<button class="icon-btn sheet-close">${icon('close')}</button>` : ''}</div>
      <div class="sheet-body"></div>
      ${foot.length ? '<div class="sheet-foot"></div>' : ''}
    </div></div>`);
    if (!head) {
      el.querySelector('h2').textContent = title;
      if (sub) el.querySelector('.sheet-head p').innerHTML = sub;
    }
    const bodyEl = el.querySelector('.sheet-body');
    if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
    const api = {
      el, body: bodyEl, closed: false,
      close: () => {
        if (api.closed) return;
        api.closed = true;
        if (scene) this.app.sound.setScene(prevScene);
        el.classList.add('closing');
        this.modals = this.modals.filter((m) => m !== api);
        setTimeout(() => el.remove(), 200);
        if (onClose) onClose();
        if (!this.modals.length) setTimeout(() => this.flushHints(), 450);
      },
      buttons: [],
    };
    if (foot.length) {
      const f = el.querySelector('.sheet-foot');
      for (const b of foot) {
        const btn = h(`<button class="btn ${b.cls || ''}"></button>`);
        btn.innerHTML = (b.icon ? icon(b.icon) : '') + `<span>${b.text}</span>`;
        btn.addEventListener('click', () => {
          this.app.sound.ui();
          if (b.fn) b.fn(api, btn);
          if (b.close) api.close();
        });
        f.appendChild(btn);
        api.buttons.push(btn);
      }
    }
    if (closeBtn) el.querySelector('.sheet-close').addEventListener('click', () => { this.app.sound.ui(); api.close(); });
    if (closable) el.addEventListener('pointerdown', (e) => { if (e.target === el) api.close(); });
    root.appendChild(el);
    this.modals.push(api);
    this.clearHints();
    return api;
  }
  closeAll() { [...this.modals].forEach((m) => m.close()); this.queueOpen = null; }

  confirm(text, okText = 'OK', cancelText = 'キャンセル') {
    return new Promise((res) => {
      let done = false;
      const m = this.modal({
        cls: 'center', title: '確認', body: `<p style="margin:4px 4px 8px;font-size:14px;line-height:1.7;color:#dbe3ff;text-align:center">${text}</p>`,
        foot: [
          { text: cancelText, fn: () => { done = true; res(false); }, close: true },
          { text: okText, cls: 'primary', fn: () => { done = true; res(true); }, close: true },
        ],
        onClose: () => { if (!done) res(false); },
      });
      return m;
    });
  }

  // ───────── 選択キュー (星紋・航路) ─────────
  syncQueue() {
    const r = this.g.run;
    if (!r || !r.queue.length) return;
    const q = r.queue[0];
    if (this.queueOpen && this.queueOpen.q === q && !this.queueOpen.api.closed) return;
    if (this.queueOpen && !this.queueOpen.api.closed) this.queueOpen.api.close();
    if (q.type === 'card') this.showCardChoice(q);
    else if (q.type === 'route') this.showRouteChoice(q);
  }

  showCardChoice(q) {
    const g = this.g, r = g.run;
    const srcLabel = { elite: '強敵撃破の報酬', boss: 'ボス撃破の報酬', star: '流れ星の贈り物', start: '始まりの星紋', route: '航路の恵み' }[q.src] || '報酬';
    const first = !g.meta.hints.cardIntro;
    g.meta.hints.cardIntro = true;
    const head = `<div class="choose-head"><span class="src ${q.src}">${srcLabel}</span><h2>星紋を選択</h2>
      <p>${first ? '同じ属性を集めるとシナジーが発動！ タップで選んで「決定」' : 'タップで選び「決定」(2回タップでも決定)'}</p></div>`;
    let selected = null;
    let lockUntil = performance.now() + 550;
    const wrap = h('<div class="cards"></div>');
    const skipGold = g.killReward('normal').mul(g.stageNeed() * 4);
    const rrText = () => `リロール<br><small style="font-weight:600;font-size:10px">残り${r.rerolls}回</small>`;
    const m = this.modal({
      head, body: wrap, closable: false,
      foot: [
        { text: rrText(), icon: 'reroll', cls: 'reroll-btn', fn: () => {
          if (performance.now() < lockUntil) return;
          if (g.reroll()) { this.app.sound.cardAppear('C'); selected = null; fill(); lockUntil = performance.now() + 400; m.buttons[0].querySelector('span').innerHTML = rrText(); m.buttons[2].classList.add('disabled'); }
          else this.app.sound.denied();
          m.buttons[0].classList.toggle('disabled', r.rerolls <= 0);
        } },
        { text: `スキップ<br><small style="font-weight:600;font-size:10px">+${fmt(skipGold)}光子</small>`, cls: 'ghost', fn: () => {
          if (performance.now() < lockUntil) return;
          this.queueOpen = null; m.close(); g.skipCard();
        } },
        { text: '決定', cls: 'primary disabled confirm-btn', fn: () => confirm() },
      ],
    });
    m.buttons[0].classList.toggle('disabled', r.rerolls <= 0);
    const confirm = () => {
      if (!selected || performance.now() < lockUntil) return;
      const { card: c } = g.parseChoice(selected);
      this.queueOpen = null;
      m.close();
      this.app.sound.cardPick(RARITY[c.r].rank >= 3 ? 'L' : c.r);
      g.pickCard(selected);
    };
    const fill = () => {
      wrap.innerHTML = '';
      let best = 'C';
      const synNeed = g.permFor(r).synNeed || 0;
      for (const id of q.choices) {
        const { id: cid, evo, card: c } = g.parseChoice(id);
        if (!c) continue;
        if (RARITY[c.r].rank > RARITY[best].rank) best = c.r;
        const lv = r.cards[cid] || 0;
        const e = (r.evo && r.evo[cid]) || 0;
        const t = TAGS[c.tag];
        const n = g.tagCounts[c.tag] || 0;
        const add = evo ? 2 : c.mat ? 3 : 1;
        const tiers = SYNERGY[c.tag];
        const need = (s) => Math.max(1, s.n - synNeed);
        const nextT = tiers.find((s) => n < need(s));
        const reach = nextT && n + add >= need(nextT);
        const known = g.meta.codex[cid] && g.meta.codex[cid].n > 0;
        let name = c.name, desc, lvTag;
        if (evo) {
          name = EVO_NAMES[e + 1] + c.name;
          desc = `<b class="evo-d">${e === 0 ? '進化' : '覚醒'}</b>: 属性数+2、${EVO_PERK[c.tag].d(RARITY[c.r].f * g.S.evoBoost)}`;
          lvTag = `<span class="sc-lv evo">${e === 0 ? '進化' : '覚醒'}</span>`;
        } else {
          desc = c.desc(lv + 1);
          if (c.mat) desc += `<br><small class="mat">素材「${c.mat.map((x) => CARD_MAP[x].name).join('」「')}」を消費して融合</small>`;
          lvTag = `<span class="sc-lv ${lv ? '' : known ? 'new' : 'new first'}">${lv ? `Lv${lv}→${lv + 1}` : known ? 'NEW' : '初発見'}</span>`;
        }
        const badges = c.hidden ? '<span class="sc-badge hid">隠し</span>' : '';
        const card = h(`<div class="scard ${c.r} ${c.curse ? 'curse' : ''} ${evo ? 'evo' : ''}" style="--tc:${t.color}" data-id="${id}">
          <div class="scard-in">
            <div class="sc-ico">${icon(t.icon)}</div>
            <div>
              <div class="sc-top"><span class="sc-name">${name}</span><span class="sc-rar">${RARITY[c.r].name}</span><span class="sc-tag">${c.tags.map((x) => TAGS[x].name).join('・')}</span>
                ${lvTag}${badges}</div>
              <div class="sc-desc">${desc}</div>
              <div class="sc-syn">${icon(t.icon)}<span>${t.name} <b>${n}→${n + add}</b></span>${reach ? `<span class="up">シナジー発動: ${nextT.desc}</span>` : nextT ? `<span>次の段階まで あと${need(nextT) - n}</span>` : '<span>最大段階</span>'}</div>
            </div>
          </div></div>`);
        card.addEventListener('click', () => {
          if (performance.now() < lockUntil) return;
          if (selected === id) { confirm(); return; }
          selected = id;
          this.app.sound.ui();
          wrap.querySelectorAll('.scard').forEach((x) => { x.classList.toggle('sel', x.dataset.id === id); x.classList.toggle('dim', x.dataset.id !== id); });
          m.buttons[2].classList.remove('disabled');
        });
        wrap.appendChild(card);
      }
      this.app.sound.cardAppear(RARITY[best].rank >= 4 ? 'L' : RARITY[best].rank >= 3 ? 'E' : best);
      if (RARITY[best].rank >= 5) wrap.classList.add('has-myth');
    };
    fill();
    this.queueOpen = { q, api: m };
  }

  showRouteChoice(q) {
    const g = this.g;
    let selected = null;
    let lockUntil = performance.now() + 550;
    const wrap = h('<div class="cards"></div>');
    const nz = g.zoneAt(g.run.depth);
    const m = this.modal({
      head: `<div class="choose-head"><span class="src">次のゾーン: ${nz.name}</span><h2>航路を選択</h2><p>選んだ航路の効果は次のボスを倒すまで続きます</p></div>`,
      body: wrap, closable: false,
      foot: [{ text: '決定', cls: 'primary disabled confirm-btn', fn: () => confirm() }],
    });
    const confirm = () => {
      if (!selected || performance.now() < lockUntil) return;
      this.queueOpen = null;
      m.close();
      this.app.sound.cardPick('R');
      g.pickRoute(selected);
    };
    for (const id of q.choices) {
      const rt = ROUTE_MAP[id];
      const el = h(`<div class="route" style="--rc:${rt.color}" data-id="${id}"><span class="r-ico">${icon(rt.icon)}</span><div><h3>${rt.name}</h3><p>${rt.desc}</p></div></div>`);
      el.addEventListener('click', () => {
        if (performance.now() < lockUntil) return;
        if (selected === id) { confirm(); return; }
        selected = id;
        this.app.sound.ui();
        wrap.querySelectorAll('.route').forEach((x) => { x.classList.toggle('sel', x.dataset.id === id); x.classList.toggle('dim', x.dataset.id !== id); });
        m.buttons[0].classList.remove('disabled');
      });
      wrap.appendChild(el);
    }
    this.queueOpen = { q, api: m };
  }

  // ───────── メニュー ─────────
  showMenu() {
    const g = this.g, r = g.run;
    if (!r) return;
    this.app.paused = true;
    const reward = g.coreRewardFor(r);
    const body = h(`<div>
      <div class="run-info"><div><small>深度</small><b>${r.maxDepth}</b></div><div><small>撃破数</small><b>${r.stats.kills}</b></div><div><small>経過</small><b>${fmtTime(r.stats.time)}</b></div></div>
      <div class="menu-list">
        <button class="btn primary" data-a="resume">${icon('play')}<span>再開する</span></button>
        ${this.menuGrid()}
        ${g.meta.best >= 60 || g.layerUnlocked(1) ? `<button class="btn" data-a="hub">${icon('rebirth')}<span>輪廻 (階層リセット・スキル)</span></button>` : ''}
        <button class="btn" data-a="settings">${icon('settings')}<span>設定</span></button>
        <button class="btn" data-a="help">${icon('info')}<span>遊び方</span></button>
        <button class="btn" data-a="title">${icon('home')}<span>タイトルへ (ランは保存されます)</span></button>
        <button class="btn danger" data-a="retire">${icon('flag')}<span>帰還する (星核 +${fmt(reward)})</span></button>
      </div></div>`);
    const m = this.modal({ cls: 'center', title: 'メニュー', body, onClose: () => { this.app.paused = false; } });
    body.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', async () => {
      this.app.sound.ui();
      const a = b.dataset.a;
      if (a === 'resume') m.close();
      else if (a === 'settings') this.showSettings();
      else if (a === 'help') this.showHelp();
      else if (a === 'hub') this.showHub();
      else if (a === 'gear') this.showGear();
      else if (a === 'sats') this.showSats();
      else if (a === 'arts') this.showArts();
      else if (a === 'arena') this.showArena();
      else if (a === 'lab') this.showLab();
      else if (a === 'detail') this.showStatsDetail();
      else if (a === 'title') { m.close(); this.app.toTitle(); }
      else if (a === 'retire') {
        if (await this.confirm(`ランを終了して帰還しますか？<br>星核 <b>+${fmt(reward)}</b> を獲得します。`, '帰還する')) { m.close(); this.app.retire(); }
      }
    }));
  }

  /** ラン中メニューの v3 機能ボタン */
  menuGrid() {
    const m = this.g.meta;
    const b = [
      sysOn(m, 'gear') ? ['gear', 'weapon', '装備'] : null,
      sysOn(m, 'sats') ? ['sats', 'sat', '衛星'] : null,
      sysOn(m, 'arts') ? ['arts', 'sparkle', '必殺技'] : null,
      sysOn(m, 'arena') ? ['arena', 'skull', '特殊戦'] : null,
      sysOn(m, 'lab') ? ['lab', 'lab', '研究所'] : null,
      ['detail', 'stats', '詳しい能力'],
    ].filter(Boolean);
    return `<div class="menu-grid">${b.map(([a, ic, t]) => `<button class="tile" data-a="${a}"><span class="tile-ico">${icon(ic)}</span><span>${t}</span></button>`).join('')}</div>`;
  }

  // ───────── 遊び方 ─────────
  showHelp() {
    const sec = (ico, col, title, text) => `<div class="help-sec" style="--hc:${col}"><div class="help-ico">${icon(ico)}</div><div><h3>${title}</h3><p>${text}</p></div></div>`;
    const tags = TAG_ORDER.map((k) => `<span class="help-tag" style="--tc:${TAGS[k].color}">${icon(TAGS[k].icon)}${TAGS[k].name}</span>`).join('');
    const body = `<div class="help">
      ${sec('tap', '#5ef0ff', '砕いて、集めて、強くなる', '画面をタップして敵「虚晶」を砕き、<b>光子</b>を集めよう。光子で<b>光撃</b>(タップ威力)や<b>衛星</b>(自動攻撃)を強化。Lv10ごとにダメージ×2のボーナスがある。複数の指で同時に連打してもOK。')}
      ${sec('sword', '#ff6f8e', '強敵とボス', '深度5ごとに<b>強敵</b>、深度10ごとに<b>ボス</b>が出現。ボスは制限時間内に倒さないと<b>ライフが1減る</b>。勝てないときは前の深度で光子を稼いで強化し、「ボスに挑戦」で再挑戦しよう。ライフが0になるとラン終了。')}
      ${sec('card', '#c79bff', '星紋とシナジー', `強敵やボスを倒すと、ランダムな能力<b>「星紋」</b>を3枚から1枚選べる。同じ属性を<b>2・4・6</b>個集めるとシナジーが発動し、効果が跳ね上がる。毎回違う組み合わせを試そう。<span class="help-tags">${tags}</span>`)}
      ${sec('crit', '#ffd54d', '会心は重なる', '会心が発生すると、さらに会心判定を重ねて<b>超会心→極会心→神会心…</b>と段階が上がり、ダメージが掛け算で増えていく。連続タップで<b>コンボ</b>が繋がり倍率アップ。')}
      ${sec('rush', '#ff6fd8', 'ラッシュ', '攻撃や撃破でゲージが貯まり、満タンで<b>RUSH</b>ボタンが光る。発動中は全ダメージ×3、会心率アップ。ボス戦の切り札に。(設定で自動発動も可能)')}
      ${sec('shoot', '#fff0a8', '流れ星', 'ときどき画面を横切る流れ星をタップすると、<b>光子の雨・ラッシュ・星の祝福・星紋</b>のどれかが手に入る。')}
      ${sec('wind', '#7dffb2', '航路', 'ボスを倒すと次のゾーンへ進む<b>航路</b>を選ぶ。敵が強くなる代わりに報酬が増えるなど、リスクとリターンを見極めよう。')}
      ${sec('constellation', '#b47bff', '帰還と永続強化', 'ランが終わる(帰還・ライフ切れ)と、到達深度に応じて<b>星核</b>を獲得。タイトルの<b>星図</b>で永続強化すれば、次のランはもっと深くへ。深く潜るほど新しい<b>核</b>(初期能力の異なる機体)が解放される。')}
      ${sec('clock', '#9be9ff', '放置でも成長', 'ゲームを閉じている間も衛星が光子を稼ぐ(最大4時間・スキルで延長)。セーブは自動。設定からデータの書き出し・読み込みもできる。')}
      ${sec('rebirth', LAYERS[1].color, '輪廻 ― 5つの階層リセット', `深く潜ると、タイトルの<b>輪廻</b>から階層リセットができるようになる。<b>転生(深度${LAYERS[1].T})→覚醒(${LAYERS[2].T})→超越(${LAYERS[3].T})→次元昇華(${LAYERS[4].T})→創世(${LAYERS[5].T})</b>。リセットすると進行を手放す代わりに、その階層のポイントを獲得。ポイントは到達深度が深いほど指数的に増え、その場で獲得量を確認できる。上位の階層は下位の階層もまとめてリセットするが、そのぶん強力な補正と自動化が手に入る。`)}
      ${sec('constellation', LAYERS[2].color, 'スキルボード', '各階層にはポイントで習得する専用のスキルボードがある。線でつながった前提スキルを習得すると次が解放される。<b>自動化</b>(紫の縁)、<b>相乗</b>(複数の条件)、<b>頂点</b>(王冠)、<b>ルール変更</b>(オン/オフ切替)、条件を満たすと姿を現す<b>隠しスキル</b>もある。')}
      ${sec('book', '#ffcc4d', '星紋図鑑', '一度でも手にした星紋は図鑑に記録され、リセットされない。収集率に応じた永続ボーナスがあり、同じ星紋を何度も獲得すると<b>熟練の星</b>(★)が増えて全ダメージが上がる。最大Lvの星紋は<b>進化(真・)→覚醒(極・)</b>でき、素材を揃えると<b>融合星紋</b>、特定の組み合わせで<b>セット効果</b>、特別な条件で<b>隠し星紋</b>が現れる。')}
      ${sec('flag', LAYERS[3].color, '試練・次元炉・創世の律', '上位の階層では、制約付きのランに挑む<b>試練</b>、放置でエネルギーを生む<b>次元炉</b>、上限なく強化できる<b>創世の律</b>が順に解放され、遊び方そのものが変わっていく。')}
      <div class="sec-title" style="margin:14px 0 6px">進むほど解放される機能</div>
      ${sec('weapon', '#ff8a5c', '装備 (最高深度10)', 'ボス・強敵・特殊ボスが<b>装備</b>を落とす。武器・王冠・指輪・護符・星遺物・動力核の<b>6部位</b>に身につけ、核を強化しよう。装備は帰還やリセットでも失われない。レア度・追加能力・固有能力・<b>セット効果</b>があり、拾った深度が深いほど強い。装備の倍率の合計には上限があり、そのランで深く潜るほど上がる (出撃直後は低い)。')}
      ${sec('hammer', '#ffd54d', '星工房 (最高深度25)', 'いらない装備を分解して<b>星屑・光晶</b>に変え、<b>強化・進化・覚醒・昇格・再抽選・研磨・再鍛造</b>ができる。強化に失敗はなく、装備が壊れることもない。ロック・お気に入り・一括分解・最適装備で整理も簡単。')}
      ${sec('sat', '#6dffb0', '衛星 (最高深度40)', '個性を持った衛星を<b>編成</b>すると、敵の周りを回りながら種類ごとの攻撃をする。光線・ミサイル・燃焼・冷気・雷・重力・黄金・会心・支援・群機など12種類。同じ衛星を重ねて手に入れると欠片になり、<b>進化</b>に使える。')}
      ${sec('sparkle', '#ffcc4d', '必殺技 (最高深度60)', '戦闘画面の下のボタンで発動する大技。使うとクールタイムに入る。ボスには時間耐性・割合耐性・封印などの能力があり、必殺技だけで押し切れないようになっている。研究で<b>条件付きの自動発動</b>も使える。')}
      ${sec('map', '#7cc8ff', '宇宙探索 (最高深度70)', '原初宇宙の先に16の<b>宙域</b>が広がる。宙域ごとに特殊ルール・敵・<b>宙域の主</b>・限定素材・限定装備が異なる。地図はドラッグとピンチで動かせる。踏破すると隣の宙域へ進める。')}
      ${sec('contract', '#ff5a6e', '契約 (最高深度100)', '出撃前に不利な条件を受け入れると、危険度に応じて星核・階層ポイント・素材・レア装備の報酬が増える。使わなくても進行には困らない。')}
      ${sec('skull', '#c58bff', '特殊ボスと特殊戦', '節目の深度には<b>世界の守護者・輪廻の守護者</b>、まれに<b>伝説・神話の魔物</b>が現れる。初撃破の報酬・撃破数・最速記録は図鑑に残る。ボスを倒して集めた<b>鍵</b>で、ボスラッシュ・無限ボスラッシュ・レイドに挑める(すべて一人で、オフラインで遊べる)。')}
      ${sec('lab', '#9be9ff', '星間研究所 (初めての転生)', '研究データで研究を始めると時間経過で完了する。ゲームを閉じている間も一定時間まで進む。10分野の研究で自動化・便利機能・強化が解放される。')}
      ${sec('trophy', '#ffd54d', '実績・称号・図鑑', '200以上の<b>実績</b>、達成で手に入る<b>称号</b>(小さな能力つき)と<b>飾り枠</b>、装備・衛星・必殺技・ボス・宙域・敵の<b>図鑑</b>がある。条件を満たすと姿を現す<b>隠し要素</b>には、図鑑の「隠し要素」にヒントがある。')}
      ${sec('preset', '#b47bff', 'ビルドと出撃準備', '装備・衛星の編成・必殺技・宙域・契約を<b>プリセット</b>に記録して切り替えられる。出撃前の<b>準備画面</b>でまとめて確認でき、メニューの「詳しい能力」で今の倍率を一覧できる。')}
      ${sec('settings', '#aab6cc', '設定', '演出の量(多い・普通・少ない)、画質(省電力)、画面の揺れ、振動、ダメージ表示(全て・主要・なし)、数値表記を変えられる。動作が重いときは演出を「少ない」、画質を「省電力」にしよう。')}
    </div>`;
    this.modal({ cls: 'full', title: '遊び方', body, closeBtn: true });
  }

  // ───────── リザルト ─────────
  showRunEnd(s) {
    const core = CORE_MAP[s.core];
    const dead = s.reason === 'dead';
    const g = this.g;
    const unlocked = CORES.filter((c) => c.req > 0 && c.req <= s.best && !(g.meta.seenCores || {})[c.id]);
    const ready = [];
    for (let k = 5; k >= 1; k--) if (g.canPrestige(k)) ready.push(k);
    const chal = s.chal ? CHAL_MAP[s.chal] : null;
    const chalDone = s.reason === 'chal';
    const body = h(`<div>
      <div class="result-hero">
        <div class="r-title ${dead ? 'dead' : ''}">${chalDone ? '試練達成！' : dead ? '光が尽きた…' : '帰還'}</div>
        ${chal ? `<div class="r-chal">${chal.name} ${chalDone ? `段階${g.meta.chal[s.chal]} 達成 ・ ${chal.rew(g.meta.chal[s.chal])}` : '失敗'}</div>` : ''}
        <div class="r-depth"><small>到達深度</small>${s.depth}</div>
        ${s.newBest ? '<div class="new-record">NEW RECORD</div>' : ''}
      </div>
      <div class="reward-box"><div class="rb-label">獲得した星核</div><div class="rb-val">${icon('core')}<span class="rb-num">0</span></div></div>
      <div class="result-grid">
        <div class="rg-item"><small>撃破数</small><b>${s.kills.toLocaleString()}</b></div>
        <div class="rg-item"><small>プレイ時間</small><b>${fmtTime(s.time)}</b></div>
        <div class="rg-item"><small>最大ダメージ</small><b>${fmt(s.maxHit)}</b></div>
        <div class="rg-item"><small>最大コンボ</small><b>${s.maxCombo}</b></div>
        <div class="rg-item"><small>最高会心</small><b>${s.maxTier ? TIER_NAMES[Math.min(s.maxTier, TIER_NAMES.length - 1)] : '—'}</b></div>
        <div class="rg-item"><small>星紋</small><b>${Object.keys(s.cards).length}種</b></div>
      </div>
      ${this.runEndV3(s)}
      ${s.metaBought ? `<div class="unlock-note auto">自動星図: 星図を${s.metaBought}回強化しました</div>` : ''}
      ${unlocked.length ? `<div class="unlock-note">新たな核が解放されました: ${unlocked.map((c) => c.name).join('、')}</div>` : ''}
      ${ready.length ? `<button class="layer-ready" data-k="${ready[0]}" style="--lc:${LAYERS[ready[0]].color};--lc2:${LAYERS[ready[0]].color2}">${icon(LAYERS[ready[0]].icon)}<span><b>${LAYERS[ready[0]].name}</b>できます<small>+${fmt(g.pending(ready[0]))} ${LAYERS[ready[0]].pt}</small></span>${icon('back', 'flip')}</button>` : ''}
      <p style="text-align:center;font-size:12px;color:var(--sub);margin:12px 0 0">${core.name} ・ 最高深度 ${s.best}</p>
    </div>`);
    const m = this.modal({
      cls: 'full', title: '', head: '<h2 style="opacity:.6;font-size:13px;letter-spacing:.3em">RESULT</h2>', body, closable: false,
      foot: [
        { text: 'タイトル', icon: 'home', fn: () => this.app.toTitle(), close: true },
        { text: '星図', icon: 'constellation', cls: 'gold', fn: () => { this.app.toTitle(); setTimeout(() => this.showMeta(), 250); }, close: true },
        { text: '再出撃', icon: 'play', cls: 'primary', fn: () => this.app.newRun(), close: true },
      ],
    });
    const lr = body.querySelector('.layer-ready');
    if (lr) lr.addEventListener('click', () => { this.app.sound.ui(); m.close(); this.app.toTitle(); setTimeout(() => this.showHub(), 250); });
    // 星核カウントアップ (桁が大きいときは指数部を補間)
    const num = body.querySelector('.rb-num');
    const t0 = performance.now(), dur = 1400;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      const e = 1 - (1 - k) ** 3;
      num.textContent = k >= 1 ? fmt(s.cores) : s.cores.l < 6 ? fmt(Math.floor(s.cores.toNumber() * e)) : fmt(N.fromLog(s.cores.l * e).floor());
      if (k < 1 && !m.closed) requestAnimationFrame(step);
      else this.app.sound.coins(6);
    };
    setTimeout(step, 350);
    return m;
  }

  showOffline(res, away) {
    const rows = [];
    if (!res.gold.zero) rows.push(`<div class="meta-bank fu-bank" style="color:#9ff5ff;--lc:#9ff5ff">${icon('photon')}+${fmt(res.gold)}<small>光子</small></div>`);
    if (!res.cores.zero) rows.push(`<div class="meta-bank fu-bank" style="color:#d7b8ff;--lc:#d7b8ff">${icon('core')}+${fmt(res.cores)}<small>星核</small></div>`);
    if (!res.energy.zero) rows.push(`<div class="meta-bank fu-bank" style="color:${LAYERS[4].color};--lc:${LAYERS[4].color}">${icon('furnace')}+${fmt(res.energy)}<small>次元エネルギー</small></div>`);
    if (!rows.length) return;
    const capped = away > res.sec + 1;
    this.modal({
      cls: 'center', title: 'おかえりなさい',
      body: `<div style="text-align:center;padding:6px 0 4px"><p style="color:var(--sub);font-size:13px;margin:0 0 10px">留守の間 (${fmtTime(res.sec)}${capped ? '・上限' : ''}) も戦い続けました</p>
        ${rows.join('')}${capped ? `<p style="font-size:11px;color:var(--dim);margin:8px 0 0">放置報酬の上限は${fmtTime(res.sec)}です(スキルで延長できます)</p>` : ''}</div>`,
      foot: [{ text: '受け取る', cls: 'primary', close: true, fn: () => this.app.sound.coins(5) }],
    });
  }

  // ───────── 星図 (永続強化) ─────────
  // ───────── 核の選択 ─────────
  showCores() {
    const g = this.g, meta = g.meta;
    meta.seenCores ||= {};
    const body = h('<div class="core-list"></div>');
    const render = () => {
      body.innerHTML = '';
      for (const c of CORES) {
        const ok = g.coreUnlocked(c.id);
        if (ok) meta.seenCores[c.id] = true;
        const el = h(`<div class="core-item ${ok ? '' : 'locked'} ${meta.core === c.id ? 'sel' : ''}" style="--cc:${c.color};--cc2:${c.color2}">
          <div class="core-orb"></div>
          <div><h3>${c.name}${meta.core === c.id ? '<span class="sel-tag">選択中</span>' : ''}<small>${meta.bestByCore[c.id] ? '最高 ' + meta.bestByCore[c.id] : ''}</small></h3>
          <p>${ok ? c.desc : `最高深度 ${c.req} で解放`}</p></div></div>`);
        el.addEventListener('click', () => {
          if (!ok) { this.app.sound.denied(); return; }
          if (g.run || this.app.pendingRun) { this.toast('ラン中は核を変更できません', '帰還後に選択してください', 'info', 'info'); return; }
          meta.core = c.id; this.app.sound.ui(); this.app.save(); render();
        });
        body.appendChild(el);
      }
    };
    render();
    this.modal({ cls: 'full', title: '核の選択', sub: '核ごとに初期の星紋と出現しやすい属性が異なります', body, closeBtn: true, onClose: () => this.updateTitle() });
  }

  // ───────── 設定 ─────────
  showSettings() {
    const app = this.app, s = app.settings;
    const body = h('<div></div>');
    const tg = (key, label, sub = '') => `<div class="set-row"><label>${label}${sub ? `<small>${sub}</small>` : ''}</label><button class="toggle ${s[key] !== false && s[key] ? 'on' : ''}" data-k="${key}"></button></div>`;
    const seg = (key, label, opts, sub = '') => `<div class="set-row"><label>${label}${sub ? `<small>${sub}</small>` : ''}</label><div class="seg" data-k="${key}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(s[key]) === String(v) ? 'active' : ''}">${t}</button>`).join('')}</div></div>`;
    const rng = (key, label) => `<div class="set-row"><label>${label}</label><input type="range" min="0" max="1" step="0.05" value="${s[key]}" data-k="${key}"></div>`;
    const GFX_KEYS = ['quality', 'bgAnim', 'particles', 'fx', 'glow', 'artFx', 'prestigeFx', 'fpsCap'];
    const presets = [['low', '省電力', '30fps'], ['std', '標準', '60fps'], ['high', '高', '推奨'], ['max', '最高', '高解像度']];
    const render = () => {
      body.innerHTML = `
      <div class="set-group"><h4>サウンド</h4>${tg('sfx', '効果音')}${rng('sfxVol', '効果音の音量')}${tg('bgm', 'BGM', '場面ごとに曲が変わる')}${rng('bgmVol', 'BGMの音量')}</div>
      <div class="set-group"><h4>画質</h4>
        <div class="gfx-presets">${presets.map(([id, n, sub]) => `<button data-p="${id}" class="${s.gfx === id ? 'active' : ''}">${n}<small>${sub}</small></button>`).join('')}</div>
        <p class="set-note">${s.gfx === 'custom' ? '個別に調整中' : 'まとめて切り替え。下の項目で個別に調整もできる'}・重くなると自動で演出を減らします</p>
        ${seg('quality', '解像度', [['low', '省電力'], ['high', '高'], ['max', '最高']])}
        ${seg('fpsCap', 'フレームレート', [['30', '30'], ['60', '60']], '30で発熱・電池を抑える')}
        ${tg('bgAnim', '背景のアニメーション', '星雲・惑星・漂う結晶')}
        ${seg('particles', '粒子の量', [['low', '少'], ['mid', '中'], ['high', '多'], ['max', '最大']])}
        ${seg('fx', '攻撃演出の量', [['low', '少'], ['mid', '中'], ['high', '多']])}
        ${tg('glow', '光の強さ', 'オフで大きな発光を控えめに')}
        ${tg('artFx', '必殺技の演出', '名前の帯・背景の変化')}
        ${seg('prestigeFx', '輪廻の演出', [['full', '通常'], ['short', '短縮'], ['off', 'なし']])}
        ${tg('dynQ', '負荷に応じて自動調整')}
      </div>
      <div class="set-group"><h4>表示・操作</h4>
        ${tg('shake', '画面の揺れ')}${tg('reduceFlash', '点滅を抑える', '強い光の点滅・揺れを弱める')}
        ${seg('dmg', 'ダメージ表示', [['all', '全て'], ['major', '主要'], ['none', 'なし']])}
        ${seg('notation', '数値表記', [['jp', '万・億'], ['sci', '指数']])}
        ${tg('haptic', '振動', '対応端末のみ')}${tg('autoRush', 'ラッシュ自動発動', 'ゲージ満タンで自動的に発動')}
        ${tg('autoStrike', '自動光撃', '解放後、戦闘画面左下でも切り替えられる')}
        ${tg('prep', '出撃準備の画面', '出撃前に宙域・契約・装備を確認する')}</div>
      <div class="set-group"><h4>データ</h4>
        <div class="set-row"><label>セーブデータの書き出し<small>引き継ぎ・バックアップ用</small></label><button class="btn ghost" data-a="export">書き出し</button></div>
        <div class="set-row"><label>セーブデータの読み込み</label><button class="btn ghost" data-a="import">読み込み</button></div>
        <div class="set-row"><label>データを初期化<small>全ての進行状況が消えます</small></label><button class="btn ghost" data-a="wipe" style="color:#ff8aa0;border-color:rgba(255,84,112,.4)">初期化</button></div>
      </div>
      <p class="credits">LUMINA BREAK v3.1<br>セーブは自動でこの端末に保存されます。<br>ホーム画面に追加するとアプリのように遊べます。</p>`;
      const touched = (k) => { if (GFX_KEYS.includes(k)) { s.gfx = 'custom'; body.querySelectorAll('.gfx-presets button').forEach((x) => x.classList.remove('active')); } };
      body.querySelectorAll('.toggle').forEach((b) => b.addEventListener('click', () => {
        const k = b.dataset.k; s[k] = !(s[k] !== false && s[k]); b.classList.toggle('on', s[k]); touched(k); app.applySettings(); app.sound.ui();
      }));
      body.querySelectorAll('.seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        const k = sg.dataset.k;
        s[k] = k === 'fpsCap' ? +b.dataset.v : b.dataset.v;
        sg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
        touched(k); app.applySettings(); app.sound.ui();
      })));
      body.querySelectorAll('.gfx-presets button').forEach((b) => b.addEventListener('click', () => {
        applyGfxPreset(s, b.dataset.p); app.applySettings(); app.sound.ui(); render();
      }));
      body.querySelectorAll('input[type=range]').forEach((r) => r.addEventListener('input', () => { s[r.dataset.k] = +r.value; app.applySettings(); }));
      body.querySelector('[data-a=export]').addEventListener('click', () => this.showExport());
      body.querySelector('[data-a=import]').addEventListener('click', () => this.showImport());
      body.querySelector('[data-a=wipe]').addEventListener('click', async () => {
        if (!(await this.confirm('本当に全てのデータを削除しますか？<br>この操作は取り消せません。', '削除する'))) return;
        if (!(await this.confirm('最終確認：星核・実績・記録が全て消えます。', '完全に削除'))) return;
        app.wipe();
      });
    };
    render();
    this.modal({ cls: 'full', title: '設定', body, closeBtn: true, onClose: () => app.save() });
  }
  showExport() {
    const str = this.app.exportSave();
    const body = h(`<div><textarea class="io" readonly></textarea><p style="font-size:12px;color:var(--sub);text-align:center">この文字列を保存しておくと、別の端末で読み込めます。</p></div>`);
    body.querySelector('textarea').value = str;
    this.modal({ cls: 'center', title: 'セーブデータの書き出し', body, foot: [
      { text: 'コピー', cls: 'primary', fn: async (api, btn) => {
        try { await navigator.clipboard.writeText(str); btn.querySelector('span').textContent = 'コピーしました'; }
        catch (e) { const ta = body.querySelector('textarea'); ta.focus(); ta.select(); btn.querySelector('span').textContent = '選択しました'; }
      } },
      { text: '閉じる', close: true },
    ] });
  }
  showImport() {
    const body = h(`<div><textarea class="io" placeholder="LB1:... を貼り付け"></textarea><p class="err" style="font-size:12px;color:#ff8aa0;text-align:center;min-height:16px"></p></div>`);
    this.modal({ cls: 'center', title: 'セーブデータの読み込み', body, foot: [
      { text: 'キャンセル', close: true },
      { text: '読み込む', cls: 'primary', fn: (api) => {
        try { this.app.importSave(body.querySelector('textarea').value); api.close(); }
        catch (e) { body.querySelector('.err').textContent = '読み込みに失敗しました: ' + e.message; }
      } },
    ] });
  }
}

// 輪廻・スキルボード・図鑑などの画面 (ui-layers.js)
Object.assign(UI.prototype, LayerUI, ConstelUI, GearUI, SatUI, WorldUI, RecordUI);
