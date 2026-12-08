// DOM UI: パネル・モーダル・トースト・ヒント
import {
  UPGRADES, UPGRADE_MAP, CARDS, CARD_MAP, TAGS, TAG_ORDER, SYNERGY, RARITY, META, CORES, CORE_MAP,
  ROUTE_MAP, ACHIEVEMENTS, zoneOf, TIER_NAMES,
} from './data.js';
import { upValue } from './game.js';
import { fmt, fmtTime, fmtPct } from './util.js';
import { icon } from './icons.js';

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
    document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
      this.app.sound.unlock(); this.app.sound.ui();
      const k = b.dataset.open;
      if (k === 'meta') this.showMeta();
      else if (k === 'cores') this.showCores();
      else if (k === 'ach') this.showAch();
      else if (k === 'settings') this.showSettings();
      else if (k === 'help') this.showHelp();
    }));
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
  updateTitle() {
    const m = this.g.meta;
    const run = this.app.pendingRun || this.g.run;
    const core = CORE_MAP[m.core] || CORE_MAP.white;
    $('title-stats').innerHTML = `
      <span class="stat-pill">${icon('flag')}最高深度 <b>${m.best}</b></span>
      <span class="stat-pill core">${icon('core')}星核 <b>${fmt(m.cores)}</b></span>`;
    if (run) {
      $('btn-start').querySelector('.btn-main').textContent = '続きから';
      $('start-sub').textContent = `深度 ${run.depth} ・ ${CORE_MAP[run.core].name}`;
      $('btn-abandon').hidden = false;
    } else {
      $('btn-start').querySelector('.btn-main').textContent = '出撃';
      $('start-sub').textContent = `${core.name}で挑む`;
      $('btn-abandon').hidden = true;
    }
    const afford = META.filter((x) => this.g.metaUnlocked(x.id) && this.g.metaLv(x.id) < x.max && this.g.metaCost(x.id) <= m.cores).length;
    const bm = $('badge-meta'); bm.hidden = !afford; bm.textContent = afford;
    const newCores = CORES.filter((c) => this.g.coreUnlocked(c.id) && !(m.seenCores || {})[c.id] && c.id !== 'white').length;
    const bc = $('badge-cores'); bc.hidden = !newCores; bc.textContent = newCores;
  }

  // ───────── 強化パネル ─────────
  buildUpgrades() {
    const list = $('up-list');
    list.innerHTML = '';
    this.upEls = {};
    for (const u of UPGRADES) {
      const row = h(`<div class="up-row" data-id="${u.id}">
        <div class="up-icon">${icon(u.icon)}</div>
        <div class="up-main">
          <div class="up-title"><strong>${u.name}</strong><span class="lv"></span></div>
          <div class="up-desc"></div>
          ${u.step ? '<div class="up-mile"><i></i></div><div class="up-mile-t"></div>' : ''}
        </div>
        <button class="up-buy"><span class="cnt"></span><span class="cost"></span></button>
      </div>`);
      list.appendChild(row);
      const btn = row.querySelector('.up-buy');
      this.upEls[u.id] = { row, lv: row.querySelector('.lv'), desc: row.querySelector('.up-desc'), mile: row.querySelector('.up-mile i'), mileT: row.querySelector('.up-mile-t'), btn, cnt: btn.querySelector('.cnt'), cost: btn.querySelector('.cost'), last: {} };
      this.bindHold(btn, () => this.app.buy(u.id, this.buyMode));
    }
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
    if (!r) return;
    for (const u of UPGRADES) {
      const el = this.upEls[u.id];
      const L = r.up[u.id];
      const maxed = L >= u.max;
      let n = 1;
      if (this.buyMode === 'max') n = Math.max(1, g.upMaxAffordable(u.id));
      else n = Math.max(1, Math.min(this.buyMode, u.max - L));
      const cost = maxed ? 0 : g.upCostN(u.id, n);
      const can = !maxed && cost <= r.photons;
      const key = `${L}|${n}|${can}|${maxed}|${Math.round(Math.log10(cost + 1) * 100)}`;
      const descKey = this.upDesc(u.id, L, n, true);
      if (!force && el.last.key === key && el.last.desc === descKey) continue;
      el.last.key = key; el.last.desc = descKey;
      el.lv.textContent = u.id === 'auto' && L === 0 ? '未起動' : `Lv.${L}${u.max !== Infinity ? '/' + u.max : ''}`;
      el.desc.innerHTML = this.upDesc(u.id, L, n);
      if (el.mile) {
        const next = (Math.floor(L / u.step) + 1) * u.step;
        el.mile.style.width = ((L % u.step) / u.step * 100) + '%';
        el.mileT.textContent = `Lv${next}でダメージ×${u.stepMul}`;
      }
      el.btn.classList.toggle('off', !can && !maxed);
      el.btn.classList.toggle('maxed', maxed);
      el.cnt.textContent = maxed ? '' : `×${n}`;
      el.cost.innerHTML = maxed ? 'MAX' : `${icon('photon')}${fmt(cost)}`;
    }
  }

  upDesc(id, L, n, keyOnly) {
    const g = this.g, S = g.S, r = g.run;
    switch (id) {
      case 'tap': {
        const cur = g.tapBase();
        const ratio = upValue('tap', L + n) / upValue('tap', L);
        const nx = cur * ratio;
        if (keyOnly) return `${fmt(cur)}${fmt(nx)}`;
        return `タップ <b>${fmt(cur)}</b> → <em>${fmt(nx)}</em>`;
      }
      case 'auto': {
        const cur = g.autoDps();
        const base = upValue('auto', L);
        const nx = base > 0 ? cur * upValue('auto', L + n) / base : upValue('auto', L + n) * (1 + S.autoAdd) * S.autoMul * g.globalMul();
        if (keyOnly) return `${fmt(cur)}${fmt(nx)}${S.autoZero}`;
        if (S.autoZero) return '<b>虚無の衝動により停止中</b>';
        return L === 0 ? `起動すると毎秒 <em>${fmt(nx)}</em> の自動攻撃` : `毎秒 <b>${fmt(cur)}</b> → <em>${fmt(nx)}</em>`;
      }
      case 'crit': {
        if (keyOnly) return `${S.critChance}${S.critDmg}`;
        return `会心 <b>${(S.critChance * 100).toFixed(0)}%</b>・<b>×${(S.critDmg * S.critDmgMul).toFixed(1)}</b> → <em>+${n}% / +${(0.1 * n).toFixed(1)}</em>`;
      }
      case 'combo': {
        if (keyOnly) return `${S.comboCap}`;
        return `コンボ上限 <b>${S.comboCap}</b> → <em>${S.comboCap + 2 * n}</em>`;
      }
      case 'gain': {
        const mul = g.goldMulTotal();
        if (keyOnly) return `${mul}`;
        return `光子獲得 <b>×${fmt(mul)}</b> → <em>+${15 * n}%</em>`;
      }
    }
    return '';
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
    html += `</div><div class="sec-title">所持している星紋<small>${Object.keys(r.cards).length}種</small></div><div class="owned-list">`;
    const owned = Object.entries(r.cards).map(([id, lv]) => [CARD_MAP[id], lv]).filter(([c]) => c)
      .sort((a, b) => 'LERC'.indexOf(a[0].r) - 'LERC'.indexOf(b[0].r));
    if (!owned.length) html += `<div class="empty-note">まだ星紋を持っていません。<br>強敵(深度x5)・ボス(深度x0)を倒すと獲得できます。</div>`;
    for (const [c, lv] of owned) {
      html += `<div class="mini-card" style="--tc:${TAGS[c.tag].color};--rc:${RARITY[c.r].color}">
        <span class="mc-ico">${icon(TAGS[c.tag].icon)}</span>
        <div><div class="mc-name">${c.name}<small>Lv${lv}${c.max > 1 ? '/' + c.max : ''}</small></div><div class="mc-desc">${c.desc(lv)}</div></div></div>`;
    }
    html += '</div>';
    page.innerHTML = html;
    page.querySelectorAll('.syn').forEach((b) => b.addEventListener('click', () => this.showSynergy(b.dataset.tag)));
    $('cards-count').textContent = Object.keys(r.cards).length;
  }

  showSynergy(tag) {
    const t = TAGS[tag], n = this.g.tagCounts[tag] || 0;
    const body = SYNERGY[tag].map((s) => `<div class="mini-card" style="--tc:${t.color};--rc:${n >= s.n ? t.color : 'rgba(255,255,255,.1)'};opacity:${n >= s.n ? 1 : 0.55}">
      <span class="mc-ico">${n >= s.n ? icon('check') : icon('lock')}</span><div><div class="mc-name">${t.name} ×${s.n}</div><div class="mc-desc">${s.desc}</div></div></div>`).join('');
    const list = CARDS.filter((c) => c.tag === tag).map((c) => `<span style="display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border-radius:8px;font-size:11px;background:rgba(255,255,255,.06);border-left:3px solid ${RARITY[c.r].color}">${c.name}</span>`).join('');
    this.modal({ cls: 'center', title: `${t.name}のシナジー`, sub: `現在 ${t.name} の星紋Lv合計: ${n}`, body: `<div class="owned-list">${body}</div><div class="sec-title" style="margin-top:12px">${t.name}の星紋</div><div>${list}</div>`, foot: [{ text: '閉じる', cls: '', close: true }] });
  }

  // ───────── 能力タブ ─────────
  renderStats() {
    const g = this.g, r = g.run, S = g.S;
    if (!r) return;
    const rows = [
      ['タップダメージ', fmt(g.tapBase())],
      ['衛星DPS', S.autoZero ? '停止中' : fmt(g.autoDps()) + '/秒'],
      ['全ダメージ倍率', '×' + fmt(g.globalMul())],
      ['会心率', (g.critChanceNow() * 100).toFixed(0) + '%'],
      ['会心倍率', '×' + (S.critDmg * S.critDmgMul).toFixed(2)],
      ['コンボ', `${r.combo} (×${g.comboMul().toFixed(2)})`],
      ['コンボ上限 / 猶予', `${S.comboInfinite ? '∞' : S.comboCap} / ${S.comboWindow.toFixed(1)}秒`],
      ['ラッシュ', `×${S.rushMul.toFixed(1)} ・ ${S.rushDur.toFixed(1)}秒`],
      ['光子獲得倍率', '×' + fmt(g.goldMulTotal())],
      ['ボス制限時間', S.bossTime.toFixed(0) + '秒'],
      ['ライフ', `${r.lives} / ${S.lives}`],
      ['リロール', `${r.rerolls}回`],
    ];
    if (S.burnMax > 0) rows.push(['燃焼', `${Math.floor(r.burn)}/${S.burnMax} ・ ${fmt(g.burnDps())}/秒`]);
    if (S.thunderChance > 0) rows.push(['落雷', `${(S.thunderChance * 100).toFixed(0)}% ・ ×${S.thunderMul.toFixed(1)} ・ 連鎖${S.thunderChains}`]);
    if (S.frostMax > 0) rows.push(['凍気', `${Math.floor(r.frost)}/${S.frostMax} ・ 被ダメ×${g.enemyAmp().toFixed(2)}`]);
    if (S.doubleHit) rows.push(['連撃確率', (S.doubleHit * 100).toFixed(0) + '%']);
    if (S.goldenChance) rows.push(['黄金の虚晶', (S.goldenChance * 100).toFixed(0) + '%']);
    rows.push(['核', CORE_MAP[r.core].name]);
    if (r.route) rows.push(['航路', ROUTE_MAP[r.route].name]);
    rows.push(['撃破数', r.stats.kills.toLocaleString()], ['最大ダメージ', fmt(r.stats.maxHit)], ['最大コンボ', r.stats.maxCombo], ['経過時間', fmtTime(r.stats.time)]);
    $('tab-stats').innerHTML = `<div class="stat-table">${rows.map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join('')}</div>`;
  }

  // ───────── 毎フレーム更新 ─────────
  frame(dt) {
    const g = this.g, r = g.run;
    if (!r || !r.enemy) return;
    const e = r.enemy;
    const ratio = Math.max(0, e.hp / e.maxHp);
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
      const k = Math.max(0, r.bossT / (r.bossMax || 30));
      $('bt-fill').style.transform = `scaleX(${k})`;
      const s = Math.max(0, r.bossT).toFixed(1);
      if (this.cache.bt !== s) { $('bt-text').textContent = r.warnT > 0 ? 'WARNING' : s + '秒'; this.cache.bt = s; }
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
    if (e) {
      const ht = `${fmt(Math.max(0, e.hp))} / ${fmt(e.maxHp)}`;
      if (ht !== this.cache.ht) { $('hp-text').textContent = ht; this.cache.ht = ht; }
    }
    // 状態異常
    const S = g.S;
    let status = '';
    if (S.burnMax > 0 && r.burn > 0) status += `<span class="status burn">${icon('fire')}${Math.floor(r.burn)}</span>`;
    if (S.frostMax > 0 && r.frost > 0) status += `<span class="status frost">${icon('snow')}${Math.floor(r.frost)}/${S.frostMax}</span>`;
    if (S.thunderCharge && r.charge > 0) status += `<span class="status charge">${icon('bolt')}${r.charge}</span>`;
    if (status !== this.cache.status) { $('status-row').innerHTML = status; this.cache.status = status; }
    // バフ
    let buffs = '';
    if (r.rushT > 0) buffs += `<div class="buff rush">${icon('rush')}RUSH ×${S.rushMul.toFixed(0)} ${r.rushT.toFixed(1)}s</div>`;
    if (r.blessT > 0) buffs += `<div class="buff bless">${icon('star')}祝福 ×5 ${r.blessT.toFixed(0)}s</div>`;
    if (r.route) buffs += `<div class="buff route">${icon(ROUTE_MAP[r.route].icon)}${ROUTE_MAP[r.route].name}</div>`;
    if (buffs !== this.cache.buffs) { $('buffs').innerHTML = buffs; this.cache.buffs = buffs; }
    $('btn-boss').hidden = !r.farming;
    this.updateUpgrades();
    if (!g.meta.hints.buy && r.photons >= g.upCost('tap') && !r.queue.length) {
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
    name.textContent = (e.type === 'elite' ? '【強敵】' : e.type === 'boss' ? '【BOSS】' : '') + e.name;
    name.className = 'enemy-name ' + e.type;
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
    const z = zoneOf(r.depth);
    $('zone-name').textContent = z.name;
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
    if (document.body.classList.contains('ingame')) {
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
  modal({ cls = '', title = '', sub = '', head = '', body = '', foot = [], closable = true, onClose = null, closeBtn = false }) {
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
    const skipGold = g.killReward('normal') * g.stageNeed() * 4;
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
      const c = CARD_MAP[selected];
      this.queueOpen = null;
      m.close();
      this.app.sound.cardPick(c.r);
      g.pickCard(selected);
    };
    const fill = () => {
      wrap.innerHTML = '';
      let best = 'C';
      for (const id of q.choices) {
        const c = CARD_MAP[id];
        if ('CREL'.indexOf(c.r) > 'CREL'.indexOf(best)) best = c.r;
        const lv = r.cards[id] || 0;
        const t = TAGS[c.tag];
        const n = g.tagCounts[c.tag] || 0;
        const tiers = SYNERGY[c.tag];
        const nextT = tiers.find((s) => n < s.n);
        const reach = nextT && n + 1 >= nextT.n;
        const card = h(`<div class="scard ${c.r} ${c.curse ? 'curse' : ''}" style="--tc:${t.color}" data-id="${id}">
          <div class="scard-in">
            <div class="sc-ico">${icon(t.icon)}</div>
            <div>
              <div class="sc-top"><span class="sc-name">${c.name}</span><span class="sc-rar">${RARITY[c.r].en}</span><span class="sc-tag">${t.name}</span>
                <span class="sc-lv ${lv ? '' : 'new'}">${lv ? `Lv${lv}→${lv + 1}` : 'NEW'}</span></div>
              <div class="sc-desc">${c.desc(lv + 1)}</div>
              <div class="sc-syn">${icon(t.icon)}<span>${t.name} <b>${n}→${n + 1}</b></span>${reach ? `<span class="up">シナジー発動: ${nextT.desc}</span>` : nextT ? `<span>次の段階まで あと${nextT.n - n}</span>` : '<span>最大段階</span>'}</div>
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
      this.app.sound.cardAppear(best);
    };
    fill();
    this.queueOpen = { q, api: m };
  }

  showRouteChoice(q) {
    const g = this.g;
    let selected = null;
    let lockUntil = performance.now() + 550;
    const wrap = h('<div class="cards"></div>');
    const nz = zoneOf(g.run.depth);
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
      else if (a === 'title') { m.close(); this.app.toTitle(); }
      else if (a === 'retire') {
        if (await this.confirm(`ランを終了して帰還しますか？<br>星核 <b>+${fmt(reward)}</b> を獲得します。`, '帰還する')) { m.close(); this.app.retire(); }
      }
    }));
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
      ${sec('clock', '#9be9ff', '放置でも成長', 'ゲームを閉じている間も衛星が光子を稼ぐ(最大4時間)。セーブは自動。設定からデータの書き出し・読み込みもできる。')}
    </div>`;
    this.modal({ cls: 'full', title: '遊び方', body, closeBtn: true });
  }

  // ───────── リザルト ─────────
  showRunEnd(s) {
    const core = CORE_MAP[s.core];
    const dead = s.reason === 'dead';
    const unlocked = CORES.filter((c) => c.req > 0 && c.req <= s.best && !(this.g.meta.seenCores || {})[c.id]);
    const body = h(`<div>
      <div class="result-hero">
        <div class="r-title ${dead ? 'dead' : ''}">${dead ? '光が尽きた…' : '帰還'}</div>
        <div class="r-depth"><small>到達深度</small>${s.depth}</div>
        ${s.newBest ? '<div class="new-record">NEW RECORD</div>' : ''}
      </div>
      <div class="reward-box"><div class="rb-label">獲得した星核</div><div class="rb-val">${icon('core')}<span class="rb-num">0</span></div></div>
      <div class="result-grid">
        <div class="rg-item"><small>撃破数</small><b>${s.kills.toLocaleString()}</b></div>
        <div class="rg-item"><small>プレイ時間</small><b>${fmtTime(s.time)}</b></div>
        <div class="rg-item"><small>最大ダメージ</small><b>${fmt(s.maxHit)}</b></div>
        <div class="rg-item"><small>最大コンボ</small><b>${s.maxCombo}</b></div>
        <div class="rg-item"><small>最高会心</small><b>${s.maxTier ? TIER_NAMES[Math.min(s.maxTier, 6)] : '—'}</b></div>
        <div class="rg-item"><small>星紋</small><b>${Object.keys(s.cards).length}種</b></div>
      </div>
      ${unlocked.length ? `<div class="unlock-note">新たな核が解放されました: ${unlocked.map((c) => c.name).join('、')}</div>` : ''}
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
    // 星核カウントアップ
    const num = body.querySelector('.rb-num');
    const t0 = performance.now(), dur = 1400;
    const step = () => {
      const k = Math.min(1, (performance.now() - t0) / dur);
      const e = 1 - (1 - k) ** 3;
      num.textContent = fmt(Math.floor(s.cores * e));
      if (k < 1 && !m.closed) requestAnimationFrame(step);
      else this.app.sound.coins(6);
    };
    setTimeout(step, 350);
    return m;
  }

  showOffline(amount, sec) {
    this.modal({
      cls: 'center', title: 'おかえりなさい',
      body: `<div style="text-align:center;padding:6px 0 4px"><p style="color:var(--sub);font-size:13px;margin:0 0 10px">留守の間 (${fmtTime(sec)}) も衛星が戦い続けました</p>
        <div class="meta-bank" style="color:#9ff5ff">${icon('photon')}+${fmt(amount)}</div><p style="font-size:12px;color:var(--dim);margin:8px 0 0">光子を獲得しました</p></div>`,
      foot: [{ text: '受け取る', cls: 'primary', close: true, fn: () => this.app.sound.coins(5) }],
    });
  }

  // ───────── 星図 (永続強化) ─────────
  showMeta() {
    const g = this.g;
    const body = h('<div></div>');
    const m = this.modal({
      cls: 'full', head: `<h2>星図</h2><p>星核を使って永続的に強くなる</p><div class="meta-bank">${icon('core')}<span class="mb-n"></span></div>`,
      body, closeBtn: true, onClose: () => this.updateTitle(),
    });
    const render = () => {
      m.el.querySelector('.mb-n').textContent = fmt(g.meta.cores);
      body.innerHTML = '';
      for (const x of META) {
        const lv = g.metaLv(x.id);
        const unlocked = g.metaUnlocked(x.id);
        const maxed = lv >= x.max;
        const cost = g.metaCost(x.id);
        const can = unlocked && !maxed && g.meta.cores >= cost;
        const row = h(`<div class="meta-row ${unlocked ? '' : 'locked'}">
          <span class="m-ico">${icon(unlocked ? x.icon : 'lock')}</span>
          <div><div class="m-name">${x.name}<small>Lv${lv}${x.max < 1000 ? '/' + x.max : ''}</small></div>
          <div class="m-desc">${unlocked ? (lv ? x.desc(lv) : '未習得') + (maxed ? '' : ` → <em>${x.desc(lv + 1)}</em>`) : `最高深度 ${x.req} で解放`}</div></div>
          <button class="m-buy ${maxed ? 'maxed' : can ? '' : 'off'}">${maxed ? 'MAX' : unlocked ? `<small>習得</small><span>${icon('core')} ${fmt(cost)}</span>` : icon('lock')}</button>
        </div>`);
        row.querySelector('.m-buy').addEventListener('click', () => {
          if (g.buyMeta(x.id)) { this.app.sound.buy(true); this.app.save(); const y = body.parentElement.scrollTop; render(); body.parentElement.scrollTop = y; }
          else this.app.sound.denied();
        });
        body.appendChild(row);
      }
    };
    render();
  }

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

  // ───────── 実績 ─────────
  showAch() {
    const m = this.g.meta;
    const done = ACHIEVEMENTS.filter((a) => m.ach[a.id]).length;
    const body = `<div class="ach-sum">${done} / ${ACHIEVEMENTS.length} 達成</div>` + ACHIEVEMENTS.map((a) => `<div class="ach ${m.ach[a.id] ? 'done' : ''}">
      <span class="a-ico">${icon(m.ach[a.id] ? 'trophy' : 'lock')}</span>
      <div><div class="a-name">${a.name}</div><div class="a-desc">${a.desc}</div></div>
      <span class="a-rw">${m.ach[a.id] ? '達成' : '星核+' + fmt(a.reward)}</span></div>`).join('')
      + `<div class="sec-title" style="margin-top:14px">生涯記録</div><div class="stat-table">${[
        ['総撃破数', m.life.kills.toLocaleString()], ['総タップ数', m.life.taps.toLocaleString()], ['ボス撃破', m.life.bossKills],
        ['最大ダメージ', fmt(m.life.maxHit)], ['最大コンボ', m.life.maxCombo], ['ラン回数', m.life.runs],
        ['流れ星', m.life.stars], ['獲得星核累計', fmt(m.life.coresEarned)], ['総プレイ時間', fmtTime(m.life.playTime)],
      ].map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join('')}</div>`;
    this.modal({ cls: 'full', title: '実績', body, closeBtn: true });
  }

  // ───────── 設定 ─────────
  showSettings() {
    const app = this.app, s = app.settings;
    const body = h('<div></div>');
    const tg = (key, label, sub = '') => `<div class="set-row"><label>${label}${sub ? `<small>${sub}</small>` : ''}</label><button class="toggle ${s[key] ? 'on' : ''}" data-k="${key}"></button></div>`;
    const seg = (key, label, opts) => `<div class="set-row"><label>${label}</label><div class="seg" data-k="${key}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(s[key]) === String(v) ? 'active' : ''}">${t}</button>`).join('')}</div></div>`;
    const rng = (key, label) => `<div class="set-row"><label>${label}</label><input type="range" min="0" max="1" step="0.05" value="${s[key]}" data-k="${key}"></div>`;
    body.innerHTML = `
      <div class="set-group"><h4>サウンド</h4>${tg('sfx', '効果音')}${rng('sfxVol', '効果音の音量')}${tg('bgm', 'BGM')}${rng('bgmVol', 'BGMの音量')}</div>
      <div class="set-group"><h4>操作・表示</h4>${tg('haptic', '振動', '対応端末のみ')}${tg('shake', '画面の揺れ')}${tg('autoRush', 'ラッシュ自動発動', 'ゲージ満タンで自動的に発動')}
        ${seg('dmg', 'ダメージ表示', [['all', '全て'], ['major', '主要'], ['none', 'なし']])}
        ${seg('notation', '数値表記', [['jp', '万・億'], ['sci', '指数']])}
        ${seg('quality', '画質', [['high', '高'], ['low', '省電力']])}</div>
      <div class="set-group"><h4>データ</h4>
        <div class="set-row"><label>セーブデータの書き出し<small>引き継ぎ・バックアップ用</small></label><button class="btn ghost" data-a="export">書き出し</button></div>
        <div class="set-row"><label>セーブデータの読み込み</label><button class="btn ghost" data-a="import">読み込み</button></div>
        <div class="set-row"><label>データを初期化<small>全ての進行状況が消えます</small></label><button class="btn ghost" data-a="wipe" style="color:#ff8aa0;border-color:rgba(255,84,112,.4)">初期化</button></div>
      </div>
      <p class="credits">LUMINA BREAK v1.0<br>セーブは自動でこの端末に保存されます。<br>ホーム画面に追加するとアプリのように遊べます。</p>`;
    body.querySelectorAll('.toggle').forEach((b) => b.addEventListener('click', () => {
      const k = b.dataset.k; s[k] = !s[k]; b.classList.toggle('on', s[k]); app.applySettings(); app.sound.ui();
    }));
    body.querySelectorAll('.seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      s[sg.dataset.k] = b.dataset.v;
      sg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      app.applySettings(); app.sound.ui();
    })));
    body.querySelectorAll('input[type=range]').forEach((r) => r.addEventListener('input', () => { s[r.dataset.k] = +r.value; app.applySettings(); }));
    body.querySelector('[data-a=export]').addEventListener('click', () => this.showExport());
    body.querySelector('[data-a=import]').addEventListener('click', () => this.showImport());
    body.querySelector('[data-a=wipe]').addEventListener('click', async () => {
      if (!(await this.confirm('本当に全てのデータを削除しますか？<br>この操作は取り消せません。', '削除する'))) return;
      if (!(await this.confirm('最終確認：星核・実績・記録が全て消えます。', '完全に削除'))) return;
      app.wipe();
    });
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
