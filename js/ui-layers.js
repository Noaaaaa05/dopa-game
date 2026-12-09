// 輪廻 (階層リセット)・スキルボード・図鑑・試練・次元炉・創世の律・自動化設定の画面
// UI クラスにメソッドとして合成される (this = UI インスタンス)
import { playPrestigeAnim } from './fx-overlay.js';
import { N } from './big.js';
import { CARDS, CARD_MAP, RARITY, RAR_ORDER, TAGS, EVO_NAMES, EVO_PERK, SETS, FUSIONS } from './data.js';
import {
  LAYERS, SKILLS, SKILL_MAP, nodeCost, nodeReqMet, nodeVisible, totLg1,
  CHALLENGES, CHAL_MAX, chalGoal, FURNACES, furnCost, LAWS, lawCost,
  CODEX_MILESTONES, codexCount, codexPct, masteryStars, CODEX_TOTAL, CODEX_BASE,
} from './layers.js';
import { fmt, fmtTime, fmtMulLog } from './util.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const lvars = (k) => `--lc:${LAYERS[k].color};--lc2:${LAYERS[k].color2};--lg:${LAYERS[k].glow}`;
const KIND = { auto: '自動化', unlock: '特殊解放', key: '頂点', syn: '相乗', rule: 'ルール変更', hidden: '隠し' };
const RATIOS = [[0, '即時'], [0.1, '累計の10%'], [1, '累計と同量'], [10, '累計の10倍']];

export const LayerUI = {
  /** ゲームを一時停止して開く (閉じたら解除) */
  holdPause() {
    const app = this.app;
    if (app.screen !== 'game') return () => {};
    app.pauseHolds = (app.pauseHolds || 0) + 1;
    app.paused = true;
    let done = false;
    return () => { if (done) return; done = true; app.pauseHolds = Math.max(0, app.pauseHolds - 1); if (!app.pauseHolds) app.paused = false; };
  },

  // ───────── ゲーム画面の「リセット可能」チップ ─────────
  updateLayerChip() {
    const g = this.g, el = $('btn-layer');
    let k = 0;
    for (let j = 5; j >= 1; j--) if (g.canPrestige(j)) { k = j; break; }
    const key = k ? `${k}|${fmt(g.pending(k))}` : '';
    if (key === this.cache.layerChip) return;
    this.cache.layerChip = key;
    el.hidden = !k;
    if (!k) return;
    el.setAttribute('style', lvars(k));
    el.innerHTML = `${icon(LAYERS[k].icon)}<span>${LAYERS[k].name}<b>+${fmt(g.pending(k))}</b></span>`;
  },

  // ───────── 輪廻 (階層の一覧) ─────────
  showHub() {
    const g = this.g, m = g.meta;
    const release = this.holdPause();
    const body = h('<div class="hub"></div>');
    let timer = 0;
    const api = this.modal({ scene: 'board',
      cls: 'full hub-modal', head: `<h2>輪廻</h2><p>進行を手放し、より大きな力へ。上の階層ほど多くを失い、多くを得る。</p>`,
      body, closeBtn: true,
      onClose: () => { clearInterval(timer); release(); this.updateTitle(); },
    });
    const visible = [];
    let nextLocked = 0;
    for (let k = 1; k <= 5; k++) {
      if (g.layerUnlocked(k) || !m.L[k].total.zero) visible.push(k);
      else if (!nextLocked) nextLocked = k;
    }
    const render = () => {
      let html = '';
      if (!m.seen.hub) {
        html += `<div class="intro">${icon('info')}<div><b>はじめての輪廻</b><p>各階層は、その階層の「周期」の中で到達した最高深度に応じてポイントをくれる。深く潜るほど獲得量は指数的に増える。リセットするとラン・星核・星図などを手放すが、ポイントでスキルボードを強化すれば、次の周回は前回よりずっと速く進める。</p></div></div>`;
      }
      for (const k of visible) html += this.hubCard(k);
      if (nextLocked) {
        const L = LAYERS[nextLocked];
        const best = m.L[nextLocked].best;
        html += `<div class="lh-card locked" style="${lvars(nextLocked)}">
          <div class="lh-head"><span class="lh-ico">${icon('lock')}</span><h3>${visible.length ? L.name : '？？？'}</h3></div>
          <p class="lh-tag">${visible.length ? L.tag : '深淵の先に、新たな輪廻が待っている。'}</p>
          <div class="lh-best">解放: この周期で深度 <b>${L.T}</b> に到達 <span class="lh-bnum">(現在 ${best})</span></div>
          <div class="lh-bar"><i style="width:${Math.min(100, best / L.T * 100).toFixed(1)}%"></i></div></div>`;
        for (let k = nextLocked + 1; k <= 5; k++) if (!visible.includes(k)) html += `<div class="lh-card ghost"><span class="lh-ico">${icon('lock')}</span><h3>？？？</h3></div>`;
      }
      body.innerHTML = html;
      body.querySelectorAll('[data-board]').forEach((b) => b.addEventListener('click', () => { this.app.sound.ui(); this.showBoard(+b.dataset.board); }));
      body.querySelectorAll('[data-reset]').forEach((b) => b.addEventListener('click', () => {
        const k = +b.dataset.reset;
        if (!g.canPrestige(k)) { this.app.sound.denied(); this.toast(`まだ${LAYERS[k].name}できません`, `この周期で深度${LAYERS[k].T}に到達すると可能になります`, LAYERS[k].icon, 'info', 2200); return; }
        this.app.sound.ui();
        this.confirmPrestige(k);
      }));
    };
    render();
    m.seen.hub = true;
    timer = setInterval(() => { if (api.closed) return; this.updateHub(body); }, 500);
  },
  hubCard(k) {
    const g = this.g, m = g.meta, L = LAYERS[k], Lk = m.L[k];
    const can = g.canPrestige(k);
    const pend = g.pending(k);
    const bonus = L.passive * totLg1(m, k);
    let afford = 0;
    for (const n of SKILLS[k]) if (g.canBuySkill(k, n.id)) afford++;
    return `<div class="lh-card ${can ? 'ready' : ''}" data-k="${k}" style="${lvars(k)}">
      <div class="lh-head"><span class="lh-ico">${icon(L.icon)}</span><h3>${L.name}</h3><span class="lh-count">${(m.life.pc[k] || 0).toLocaleString()}回</span></div>
      <p class="lh-tag">${L.tag}</p>
      <div class="lh-pts"><div><small>所持</small><b>${fmt(Lk.pts)}</b><em>${L.pt}</em></div><div><small>累計</small><b>${fmt(Lk.total)}</b></div><div><small>階層ボーナス</small><b>全×${fmtMulLog(bonus)}</b></div></div>
      <div class="lh-best">この周期の最高深度 <b class="lh-bnum">${Lk.best}</b> / ${L.T}</div>
      ${Lk.best < L.T ? `<div class="lh-bar"><i style="width:${Math.min(100, Lk.best / L.T * 100).toFixed(1)}%"></i></div>` : ''}
      <div class="lh-pend">${can ? `今${L.name}すると <b>+${fmt(pend)}</b> ${L.pt}` : `深度${L.T}に到達すると${L.pt}を獲得できる`}</div>
      <p class="lh-note">深度を10深めるごとに獲得量 ×${fmtMulLog(L.s)}</p>
      <div class="lh-btns">
        <button class="btn ghost" data-board="${k}">${icon('constellation')}<span>スキルボード</span>${afford ? `<em class="badge">${afford}</em>` : ''}</button>
        <button class="btn lh-go ${can ? '' : 'disabled'}" data-reset="${k}">${icon(L.icon)}<span>${L.name}する</span></button>
      </div></div>`;
  },
  updateHub(body) {
    const g = this.g, m = g.meta;
    body.querySelectorAll('.lh-card[data-k]').forEach((el) => {
      const k = +el.dataset.k, L = LAYERS[k];
      const can = g.canPrestige(k);
      const pe = el.querySelector('.lh-pend');
      const txt = can ? `今${L.name}すると <b>+${fmt(g.pending(k))}</b> ${L.pt}` : `深度${L.T}に到達すると${L.pt}を獲得できる`;
      if (pe.innerHTML !== txt) pe.innerHTML = txt;
      el.classList.toggle('ready', can);
      el.querySelector('.lh-go').classList.toggle('disabled', !can);
      el.querySelector('.lh-bnum').textContent = m.L[k].best;
    });
  },

  // ───────── リセット確認 ─────────
  confirmPrestige(k) {
    const g = this.g, m = g.meta, L = LAYERS[k], P = g.P;
    const gain = g.pending(k);
    const Lk = m.L[k];
    const after = Lk.total.add(gain);
    const bonusNow = L.passive * totLg1(m, k);
    const bonusAfter = L.passive * (after.l > 15 ? after.l : Math.log10(1 + after.toNumber()));
    const resets = [];
    if (g.run || this.app.pendingRun) resets.push('実行中のラン (星核は獲得できません)');
    resets.push('光子・光子強化・ラン中の星紋', '星核');
    resets.push(P.keepMeta > 0 ? `星図 (Lvの${Math.round(Math.min(1, P.keepMeta) * 100)}%は保持)` : '星図の強化');
    for (let j = 1; j < k; j++) {
      const keep = P.keepAll[j] ? '(スキルは全て保持)' : P.keepAuto[j] ? '(自動化スキルは保持)' : '';
      resets.push(`${LAYERS[j].pt}・${LAYERS[j].name}スキル${keep}・${LAYERS[j].name}回数`);
    }
    resets.push(`${k > 1 ? '転生〜' : ''}${L.name}周期の最高深度`);
    if (k >= 4 && !P.keepChal) resets.push('試練の達成状況');
    if (k >= 5) resets.push('次元炉');
    const keeps = ['図鑑・熟練の星・実績・生涯記録・核の解放', '全体の最高深度 (開始深度の上限)'];
    for (let j = k + 1; j <= 5; j++) if (g.layerUnlocked(j) || !m.L[j].total.zero) keeps.push(`${LAYERS[j].pt}と${LAYERS[j].name}スキル`);
    for (let j = 1; j < k; j++) if (P.startPts[j] > 0) keeps.push(`開始時に${LAYERS[j].pt} ${fmt(N.fromLog(P.startPts[j]).floor())}`);
    if (k >= 4 && P.keepChal && m.chal && Object.keys(m.chal).length) keeps.push('試練の達成状況');
    if (k >= 5) keeps.push(`第${(m.universe || 0) + 2}宇宙へ (宇宙ボーナスが上昇)`);
    const body = `<div class="pc" style="${lvars(k)}">
      <div class="pc-gain"><span class="pc-ico">${icon(L.icon)}</span><div><small>獲得</small><b>+${fmt(gain)}</b><em>${L.pt}</em></div></div>
      <div class="pc-sub">所持 ${fmt(Lk.pts)} → <b>${fmt(Lk.pts.add(gain))}</b> ・ 階層ボーナス 全×${fmtMulLog(bonusNow)} → <b>×${fmtMulLog(bonusAfter)}</b></div>
      <div class="pc-cols">
        <div class="pc-col lose"><h4>${icon('reroll')}リセットされる</h4><ul>${resets.map((x) => `<li>${x}</li>`).join('')}</ul></div>
        <div class="pc-col keep"><h4>${icon('check')}引き継がれる</h4><ul>${keeps.map((x) => `<li>${x}</li>`).join('')}</ul></div>
      </div>
      ${(m.life.pc[k] || 0) === 0 ? `<p class="pc-first">${L.desc}</p>` : ''}
    </div>`;
    const api = this.modal({ scene: 'board',
      cls: 'center pc-modal', title: `${L.name}しますか？`, body,
      foot: [
        { text: 'やめる', close: true },
        { text: `${L.name}する`, cls: 'lh-go', icon: L.icon, close: true, fn: () => this.doPrestige(k) },
      ],
    });
    api.el.querySelector('.sheet').setAttribute('style', lvars(k));
  },
  doPrestige(k) {
    const g = this.g;
    if (!g.canPrestige(k)) { this.app.sound.denied(); return; }
    this.app.pendingRun = null; // 保存中のランもリセット対象 (持ち越し防止)
    g.prestige(k, false);
  },
  /** リセット演出 */
  prestigeFx(k, gain, auto) {
    const L = LAYERS[k];
    this.app.sound.prestige(k);
    const mode = this.app.settings.prestigeFx || 'full';
    const small = auto || mode === 'off';
    const showText = (anim) => {
      const el = h(`<div class="pfx ${small ? 'small' : ''} ${anim ? 'txt-only' : ''}" style="${lvars(k)}">
        ${anim ? '' : '<div class="pfx-ring"></div><div class="pfx-ring r2"></div><div class="pfx-ring r3"></div><div class="pfx-rays"></div>'}
        <div class="pfx-txt"><span class="pfx-ico">${icon(L.icon)}</span><b>${L.name}</b><em>+${fmt(gain)} ${L.pt}</em></div></div>`);
      $('app').appendChild(el);
      const keep = small ? 1300 : anim ? 1500 : 2300;
      setTimeout(() => el.classList.add('out'), keep);
      setTimeout(() => el.remove(), keep + 600);
    };
    if (small) { showText(false); return; }
    // 階層ごとの専用演出 (タップで飛ばせる)。演出中は輪廻の曲
    this.app.sound.setScene('prestige');
    const a = playPrestigeAnim(k, { color: L.color, color2: L.color2 || L.color, short: mode === 'short', onDone: () => this.app.sound.setScene(null) });
    setTimeout(() => showText(true), Math.round(a.dur * 600));
  },
  layerReadyFx(k) {
    const L = LAYERS[k];
    this.app.sound.unlockFx();
    if (this.app.screen === 'game') this.banner(`${L.name} 解放`, `メニューの「輪廻」から${L.name}できる`, 'layer', 2400);
    this.toast(`${L.name}が可能になりました`, `獲得できる${L.pt}は深く潜るほど増えます`, L.icon, 'core', 3400);
    this.cache.layerChip = null;
  },

  // ───────── スキルボード ─────────
  showBoard(k) {
    const g = this.g, m = g.meta, L = LAYERS[k];
    const release = this.holdPause();
    const nodes = SKILLS[k];
    const rows = Math.max(...nodes.map((n) => n.y)) + 1;
    let sel = null, got = null;
    const body = h(`<div class="bd" style="${lvars(k)}"></div>`);
    const api = this.modal({ scene: 'board',
      cls: `full bd-modal bd-L${k}`, head: `<div class="bd-head" style="${lvars(k)}"><h2>${icon(L.icon)}${L.name}ボード</h2><div class="bd-pts"><b class="bd-pn"></b><small>${L.pt}</small></div></div>`,
      body, closeBtn: true, onClose: () => { release(); this.updateTitle(); },
    });
    api.el.querySelector('.sheet').setAttribute('style', lvars(k));
    const detail = h('<div class="bd-detail"></div>');
    api.el.querySelector('.sheet').appendChild(detail);
    let intro = '';
    if (!m.seen['board' + k]) {
      intro = `<div class="intro">${icon('info')}<div><b>${L.name}ボードの使い方</b><p>${L.pt}でスキルを習得する。習得したスキルとつながったスキルが解放される。複数Lvのスキルは何度でも強化でき、最下段の王冠は頂点スキル。縁が紫のスキルは自動化、点線の「？」は条件を満たすと姿を現す隠しスキル。</p></div></div>`;
      m.seen['board' + k] = true;
    }
    const state = (n) => {
      const lv = m.L[k].sk[n.id] || 0;
      if (!nodeVisible(m, n)) return 'hid';
      if (lv >= n.max) return 'max';
      if (!nodeReqMet(m, n)) return lv > 0 ? 'own' : 'lock';
      if (g.canBuySkill(k, n.id)) return lv > 0 ? 'own can' : 'can';
      return lv > 0 ? 'own' : 'avail';
    };
    const render = () => {
      api.el.querySelector('.bd-pn').textContent = fmt(m.L[k].pts);
      const auto = g.P.auto['s' + k] && m.auto['s' + k];
      let edges = '';
      for (const n of nodes) for (const r of n.req) {
        const id = Array.isArray(r) ? r[0] : r;
        const p = SKILL_MAP[id];
        if (!p || !nodeVisible(m, n)) continue;
        const on = (m.L[k].sk[id] || 0) > 0 && (m.L[k].sk[n.id] || 0) > 0;
        const half = (m.L[k].sk[id] || 0) > 0;
        edges += `<line x1="${(p.x + 0.5) * 100}" y1="${(p.y + 0.5) * 100}" x2="${(n.x + 0.5) * 100}" y2="${(n.y + 0.5) * 100}" class="${on ? 'on' : half ? 'half' : ''} ${n.any ? 'any' : ''}" vector-effect="non-scaling-stroke"/>`;
        if (on) edges += `<line x1="${(p.x + 0.5) * 100}" y1="${(p.y + 0.5) * 100}" x2="${(n.x + 0.5) * 100}" y2="${(n.y + 0.5) * 100}" class="flow" vector-effect="non-scaling-stroke"/>`;
      }
      let html = `${intro}${auto ? `<div class="bd-auto">${icon('auto')}自動習得が有効 (ルール変更スキルを除く)</div>` : ''}
        <div class="bd-grid" style="height:${rows * 80}px"><svg class="bd-edges" viewBox="0 0 700 ${rows * 100}" preserveAspectRatio="none">${edges}</svg>`;
      for (const n of nodes) {
        const lv = m.L[k].sk[n.id] || 0;
        const st = state(n);
        const off = n.kind === 'rule' && lv > 0 && m.L[k].off && m.L[k].off[n.id];
        const hid = st === 'hid';
        html += `<button class="nd ${st} k-${n.kind || 'n'} ${off ? 'off' : ''} ${sel === n.id ? 'sel' : ''} ${got === n.id ? 'got' : ''}" data-id="${n.id}" style="left:${((n.x + 0.5) / 7 * 100).toFixed(3)}%;top:${((n.y + 0.5) / rows * 100).toFixed(3)}%">
          <span class="nd-o">${hid ? '<b>？</b>' : icon(n.icon)}</span>${!hid && n.max > 1 ? `<i class="nd-lv">${lv}/${n.max}</i>` : ''}
          <span class="nd-n">${hid ? '？？？' : n.name}</span></button>`;
      }
      html += '</div>';
      got = null;
      const y = body.parentElement ? body.parentElement.scrollTop : 0;
      body.innerHTML = html;
      if (body.parentElement) body.parentElement.scrollTop = y;
      body.querySelectorAll('.nd').forEach((b) => b.addEventListener('click', () => { this.app.sound.ui(); sel = b.dataset.id; render(); }));
      renderDetail();
    };
    const renderDetail = () => {
      if (!sel) { detail.innerHTML = `<p class="bd-tip">スキルをタップすると詳細を表示</p>`; return; }
      const n = SKILL_MAP[sel];
      const lv = m.L[k].sk[n.id] || 0;
      if (!nodeVisible(m, n)) {
        detail.innerHTML = `<div class="bdd-top"><span class="bdd-ico">？</span><div><b>隠しスキル</b><small>${n.hint}</small></div></div>`;
        return;
      }
      const maxed = lv >= n.max;
      const cost = maxed ? null : nodeCost(n, lv);
      const reqOk = nodeReqMet(m, n);
      const can = g.canBuySkill(k, n.id);
      const reqs = n.req.map((r) => {
        const [id, need] = Array.isArray(r) ? r : [r, 1];
        const have = m.L[k].sk[id] || 0;
        return `<span class="${have >= need ? 'ok' : ''}">${have >= need ? icon('check') : icon('lock')}${SKILL_MAP[id].name}${need > 1 ? ` Lv${need}` : ''}</span>`;
      }).join(n.any ? '<em>または</em>' : '');
      const off = n.kind === 'rule' && m.L[k].off && m.L[k].off[n.id];
      detail.innerHTML = `<div class="bdd-top"><span class="bdd-ico">${icon(n.icon)}</span><div><b>${n.name}</b>${n.kind ? `<i class="kd k-${n.kind}">${KIND[n.kind]}</i>` : ''}<small>Lv ${lv}/${n.max}</small></div></div>
        <div class="bdd-eff">${lv > 0 ? `<div>${maxed ? '効果' : '現在'}: ${n.d(lv)}</div>` : ''}${maxed ? '' : `<div class="nx">${lv > 0 ? '次' : '効果'}: ${n.d(lv + 1)}</div>`}</div>
        ${reqs ? `<div class="bdd-req">${reqOk ? '' : '前提: '}${reqs}</div>` : ''}
        <div class="bdd-btns">
          ${n.kind === 'rule' && lv > 0 ? `<button class="btn ghost bdd-tg">${off ? '無効中 → 有効にする' : '有効中 → 無効にする'}</button>` : ''}
          ${maxed ? '<button class="btn disabled">習得済み</button>' : `<button class="btn primary bdd-buy ${can ? '' : 'disabled'}"><span>習得</span><small>${fmt(cost)} ${L.ps}P</small></button>`}
          ${!maxed && n.max > 1 ? `<button class="btn ghost bdd-max ${can ? '' : 'disabled'}">まとめて</button>` : ''}
        </div>`;
      const buy = detail.querySelector('.bdd-buy');
      if (buy) buy.addEventListener('click', () => {
        if (g.buySkill(k, n.id)) { this.app.sound.skill(n.kind === 'key' || n.kind === 'unlock'); this.skillBought(k, n); got = n.id; render(); this.app.save(); }
        else this.app.sound.denied();
      });
      const mx = detail.querySelector('.bdd-max');
      if (mx) mx.addEventListener('click', () => {
        let c = 0; while (c < 1000 && g.buySkill(k, n.id)) c++;
        if (c) { this.app.sound.skill(true); this.skillBought(k, n); got = n.id; render(); this.app.save(); } else this.app.sound.denied();
      });
      const tg = detail.querySelector('.bdd-tg');
      if (tg) tg.addEventListener('click', () => { g.toggleRule(k, n.id); this.app.sound.ui(); render(); this.app.save(); });
    };
    render();
  },
  skillBought(k, n) {
    if (this.g.run) { this.updateUpgrades(true); this.updateLives(); }
    if (n.kind === 'unlock' || n.kind === 'key') this.toast(n.name, n.d(1), n.icon, 'core', 2600);
  },

  // ───────── 図鑑 ─────────
  showCodex() {
    const g = this.g, m = g.meta;
    const release = this.holdPause();
    let tab = 'cards', filter = 'all';
    const st = {};
    const body = h('<div class="cx"></div>');
    const extra = this.codexTabs();
    const tabsHtml = [['cards', '星紋'], ['hist', '履歴'], ['bonus', '収集ボーナス'], ...extra].map(([k, t]) => `<button data-t="${k}" class="${k === 'cards' ? 'active' : ''}">${t}</button>`).join('');
    const api = this.modal({ cls: 'full cx-modal', head: `<h2>図鑑</h2><p class="cx-sum"></p><div class="cx-tabs scroll">${tabsHtml}</div>`, body, closeBtn: true, onClose: release });
    const sum = () => {
      const n = codexCount(m), pct = codexPct(m);
      let stars = 0; for (const id in m.codex) stars += masteryStars(m.codex[id].n);
      api.el.querySelector('.cx-sum').innerHTML = `収集率 <b>${(pct * 100).toFixed(1)}%</b> (${n}/${CODEX_BASE}<span class="dim">・新しい星紋${CODEX_TOTAL - CODEX_BASE}種は上乗せ分</span>) ・ 熟練の星 <b>★${stars}</b> (全ダメージ×${fmtMulLog(Math.log10(1.05) * stars)})`;
    };
    api.el.querySelectorAll('.cx-tabs button').forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.t; this.app.sound.ui();
      api.el.querySelectorAll('.cx-tabs button').forEach((x) => x.classList.toggle('active', x === b));
      render();
    }));
    const render = () => {
      sum();
      if (extra.some(([k]) => k === tab)) { this.renderCodexV3(tab, body, st); return; }
      if (tab === 'cards') {
        const rar = ['all', ...RAR_ORDER, 'hid'];
        let html = `<div class="cx-filter">${rar.map((r) => `<button data-f="${r}" class="${filter === r ? 'active' : ''}" style="${RARITY[r] ? `--rc:${RARITY[r].color}` : ''}">${r === 'all' ? '全て' : r === 'hid' ? '隠し' : RARITY[r].name}</button>`).join('')}</div>`;
        if (g.P.inherit > 0) {
          const inh = (m.inherit || []).filter((id) => CARD_MAP[id]);
          html += `<div class="cx-inh">${icon('card')}継承 (${inh.length}/${g.P.inherit}): ${inh.length ? inh.map((id) => CARD_MAP[id].name).join('、') : '図鑑の星紋をタップして選ぶ'}</div>`;
        }
        html += '<div class="cx-grid">';
        const list = CARDS.filter((c) => filter === 'all' || (filter === 'hid' ? c.hidden : c.r === filter));
        for (const c of list) {
          const e = m.codex[c.id];
          const R = RARITY[c.r];
          if (!e || !e.n) {
            const locked = R.layer && !g.rarityUnlocked(c.r);
            html += `<button class="cx-cell unk" data-id="${c.id}" style="--rc:${R.color}"><span class="cx-ico">${icon(c.hidden ? 'eye' : c.mat ? 'spark' : 'lock')}</span><b>？？？</b><small>${c.hidden ? '隠し星紋' : c.mat ? '融合星紋' : locked ? `${LAYERS[R.layer].name}で出現` : R.name}</small></button>`;
            continue;
          }
          const st = masteryStars(e.n);
          const inh = (m.inherit || []).includes(c.id);
          html += `<button class="cx-cell r-${c.r} ${inh ? 'inh' : ''}" data-id="${c.id}" style="--rc:${R.color};--tc:${TAGS[c.tag].color}"><span class="cx-ico">${icon(TAGS[c.tag].icon)}</span>
            <b>${e.evo ? EVO_NAMES[e.evo] : ''}${c.name}</b><small>${R.name} ・ ×${e.n}</small><i class="cx-st">${'★'.repeat(st)}${'☆'.repeat(3 - st)}</i></button>`;
        }
        html += '</div>';
        body.innerHTML = html;
        body.querySelectorAll('.cx-filter button').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.f; this.app.sound.ui(); render(); }));
        body.querySelectorAll('.cx-cell').forEach((b) => b.addEventListener('click', () => { this.app.sound.ui(); this.showCardDetail(b.dataset.id, render); }));
      } else if (tab === 'hist') {
        const now = Date.now();
        body.innerHTML = m.hist.length ? `<div class="cx-hist">${m.hist.map((x) => {
          const c = CARD_MAP[x.id]; if (!c) return '';
          const ago = (now - x.t) / 1000;
          return `<div class="mini-card" style="--tc:${TAGS[c.tag].color};--rc:${RARITY[c.r].color}"><span class="mc-ico">${icon(TAGS[c.tag].icon)}</span>
            <div><div class="mc-name">${x.e ? EVO_NAMES[x.e] : ''}${c.name}<small>${RARITY[c.r].name} ・ 深度${x.d} ・ ${ago < 60 ? 'たった今' : fmtTime(ago) + '前'}</small></div></div></div>`;
        }).join('')}</div>` : '<div class="empty-note">まだ記録がありません</div>';
      } else {
        const pct = codexPct(m);
        body.innerHTML = `<div class="cx-ms">${CODEX_MILESTONES.map((ms) => `<div class="cx-msr ${pct >= ms.pct - 1e-9 ? 'done' : ''}"><span>${pct >= ms.pct - 1e-9 ? icon('check') : icon('lock')}</span><b>${Math.round(ms.pct * 100)}%</b><small>${ms.d}</small></div>`).join('')}</div>
          <div class="sec-title" style="margin-top:14px">熟練の星</div>
          <p class="cx-p">同じ星紋を <b>3回</b>・<b>10回</b>・<b>30回</b> 獲得すると★が1つずつ増える。★1つにつき全ダメージ×1.05 (累積)。リセットされない。</p>
          <div class="sec-title" style="margin-top:14px">セット効果</div>
          <div class="cx-sets">${SETS.map((st) => `<div class="set-chip"><b>${st.name}</b><small>${st.desc}</small><em>${st.cards.map((id) => `<i class="${m.codex[id] ? 'h' : ''}">${m.codex[id] ? CARD_MAP[id].name : '？？？'}</i>`).join('')}</em></div>`).join('')}</div>`;
      }
    };
    render();
  },
  showCardDetail(id, onChange) {
    const g = this.g, m = g.meta, c = CARD_MAP[id], e = m.codex[id];
    const R = RARITY[c.r];
    if (!e || !e.n) {
      const hint = c.hidden ? c.hint : c.mat ? `素材「${c.mat.map((x) => (m.codex[x] ? CARD_MAP[x].name : '？？？')).join('」「')}」を同時に所持していると出現 (覚醒ボードの「星紋融合」が必要)` : R.layer && !g.rarityUnlocked(c.r) ? `${LAYERS[R.layer].name}すると出現するようになる` : 'まだ出会っていない星紋。強敵・ボス・流れ星から手に入る。';
      this.modal({ cls: 'center', title: '？？？', sub: `${R.name}${c.hidden ? ' ・ 隠し星紋' : ''}`, body: `<p class="cx-hint">${icon('eye')}${hint}</p>`, foot: [{ text: '閉じる', close: true }] });
      return;
    }
    const t = TAGS[c.tag];
    const sets = SETS.filter((st) => st.cards.includes(id));
    const fus = FUSIONS.filter((f) => f.mat.includes(id));
    const inhOn = (m.inherit || []).includes(id);
    const canInh = g.P.inherit > 0 && c.r !== 'F';
    const body = `<div class="cd" style="--rc:${R.color};--tc:${t.color}">
      <div class="cd-top"><span class="cd-ico">${icon(t.icon)}</span><div><b>${c.name}</b><small>${R.name} ・ ${c.tags.map((x) => TAGS[x].name).join('・')} ・ 最大Lv${c.max}</small></div></div>
      <div class="cd-desc">${c.desc(c.max)}</div>
      ${c.r !== 'F' ? `<div class="cd-evo"><b>進化・覚醒の特典</b> (1段階ごと): ${EVO_PERK[c.tag].d(R.f * g.S.evoBoost)}</div>` : ''}
      ${c.mat ? `<div class="cd-evo"><b>融合素材</b>: ${c.mat.map((x) => CARD_MAP[x].name).join(' + ')}</div>` : ''}
      ${fus.length ? `<div class="cd-evo"><b>融合先</b>: ${fus.map((f) => (m.codex[f.id] ? f.name : '？？？')).join('、')}</div>` : ''}
      ${sets.length ? `<div class="cd-evo"><b>セット</b>: ${sets.map((st) => `${st.name}(${st.desc})`).join('、')}</div>` : ''}
      <div class="stat-table cd-st">
        <div class="k">獲得回数</div><div class="v">${e.n} ${'★'.repeat(masteryStars(e.n))}</div>
        <div class="k">最高Lv / 進化</div><div class="v">${e.lv}${e.evo ? ' ・ ' + EVO_NAMES[e.evo].replace('・', '') : ''}</div>
        <div class="k">初めての獲得</div><div class="v">${new Date(e.t).toLocaleDateString('ja-JP')}</div>
      </div></div>`;
    const foot = [{ text: '閉じる', close: true }];
    if (canInh) foot.unshift({ text: inhOn ? '継承をやめる' : '継承する', cls: inhOn ? 'ghost' : 'primary', icon: 'card', close: true, fn: () => {
      m.inherit ||= [];
      if (inhOn) m.inherit = m.inherit.filter((x) => x !== id);
      else {
        if (m.inherit.length >= g.P.inherit) m.inherit.shift();
        m.inherit.push(id);
      }
      this.app.save(); if (onChange) onChange();
    } });
    this.modal({ cls: 'center', title: '', head: ' ', body, foot });
  },

  // ───────── 試練 ─────────
  showChallenges() {
    const g = this.g, m = g.meta, P = g.P;
    const release = this.holdPause();
    const body = h('<div class="chl"></div>');
    const api = this.modal({ cls: 'full', title: '試練', sub: '制約のあるランで目標の深度に到達すると達成。段階が上がるほど目標は深くなり、報酬は永続で強くなる。', body, closeBtn: true, onClose: release });
    let html = '';
    for (const c of CHALLENGES) {
      if (!g.chalAvail(c.id)) continue;
      const t = m.chal[c.id] || 0;
      const done = t >= CHAL_MAX;
      html += `<div class="ch-row ${done ? 'done' : ''}">
        <span class="ch-ico">${icon(c.icon)}</span>
        <div class="ch-main"><div class="ch-name">${c.name}<small>段階 ${t}/${CHAL_MAX}</small></div>
          <div class="ch-rule">${icon('lock')}${c.rule}</div>
          <div class="ch-rew">${t > 0 ? `現在: ${c.rew(t * P.chalMul)}` : '未達成'}${done ? '' : `<br><em>達成で: ${c.rew((t + 1) * P.chalMul)}</em>`}</div></div>
        ${done ? '<span class="ch-done">制覇</span>' : `<button class="btn primary ch-go" data-id="${c.id}"><small>目標</small><b>深度${chalGoal(c, t)}</b></button>`}
      </div>`;
    }
    body.innerHTML = html;
    body.querySelectorAll('.ch-go').forEach((b) => b.addEventListener('click', async () => {
      this.app.sound.ui();
      const c = CHALLENGES.find((x) => x.id === b.dataset.id);
      const hasRun = g.run || this.app.pendingRun;
      const ok = await this.confirm(`「${c.name}」に挑みますか？<br><small>${c.rule}<br>目標: 深度${chalGoal(c, m.chal[c.id] || 0)} ・ 開始深度は1から</small>${hasRun ? '<br><br>現在のランは終了します (星核は獲得)' : ''}`, '挑戦する');
      if (!ok) return;
      api.close();
      this.app.startChallenge(c.id);
    }));
  },

  // ───────── 次元炉 ─────────
  showFurnace() {
    const g = this.g, m = g.meta;
    const release = this.holdPause();
    const body = h(`<div class="fu" style="${lvars(4)}"></div>`);
    let timer = 0;
    const api = this.modal({ cls: 'full', head: `<h2>次元炉</h2><p>時間とともに次元エネルギーを生み出す (放置中も稼働)。エネルギーで3つの炉を強化する。</p><div class="meta-bank fu-bank" style="color:${LAYERS[4].color};--lc:${LAYERS[4].color}">${icon('furnace')}<span class="fu-e"></span><small class="fu-r"></small></div>`, body, closeBtn: true, onClose: () => { clearInterval(timer); release(); } });
    const P = () => g.P;
    const rows = FURNACES.map((F, i) => {
      const row = h(`<div class="fu-row" style="--fc:${F.color}"><span class="fu-ico">${icon(F.icon)}</span><div><div class="fu-name">${F.name}<small></small></div><div class="fu-d"></div></div><button class="m-buy"><small>強化</small><span></span></button></div>`);
      body.appendChild(row);
      this.bindHold(row.querySelector('.m-buy'), () => { if (g.buyFurnace(i)) { this.app.sound.buy(false); update(); } else this.app.sound.denied(); });
      return row;
    });
    const auto = h(`<p class="fu-note"></p>`);
    body.appendChild(auto);
    const update = () => {
      if (api.closed) return;
      api.el.querySelector('.fu-e').textContent = fmt(m.furnace.e);
      api.el.querySelector('.fu-r').textContent = `+${fmt(N.fromLog(g.furnRateLog()))}/秒`;
      FURNACES.forEach((F, i) => {
        const lv = m.furnace.lv[i], eff = P().furnEff[i];
        const cost = furnCost(F, lv);
        const row = rows[i];
        row.querySelector('.fu-name small').textContent = `Lv${lv}`;
        row.querySelector('.fu-d').innerHTML = `${lv ? F.d(lv, eff) : '未強化'} → <em>${F.d(lv + 1, eff)}</em>`;
        const b = row.querySelector('.m-buy');
        b.classList.toggle('off', m.furnace.e.lt(cost));
        b.querySelector('span').innerHTML = `${icon('furnace')} ${fmt(cost)}`;
      });
      auto.textContent = g.P.auto.furnace && m.auto.furnace ? '自動炉: 最も安い炉を自動で強化中' : '';
    };
    update();
    timer = setInterval(update, 300);
  },

  // ───────── 創世の律 ─────────
  showLaws() {
    const g = this.g, m = g.meta;
    const release = this.holdPause();
    const body = h(`<div class="fu" style="${lvars(5)}"></div>`);
    const api = this.modal({ cls: 'full', head: `<h2>創世の律</h2><p>創世ポイントで強化する、上限のない永続の法則。</p><div class="meta-bank fu-bank" style="color:${LAYERS[5].color};--lc:${LAYERS[5].color}">${icon('genesis')}<span class="lw-p"></span></div><p class="lw-u"></p>`, body, closeBtn: true, onClose: release });
    const rows = LAWS.map((l) => {
      const row = h(`<div class="fu-row" style="--fc:${LAYERS[5].color2}"><span class="fu-ico">${icon(l.icon)}</span><div><div class="fu-name">${l.name}<small></small></div><div class="fu-d"></div></div><button class="m-buy"><small>強化</small><span></span></button></div>`);
      body.appendChild(row);
      this.bindHold(row.querySelector('.m-buy'), () => { if (g.buyLaw(l.id)) { this.app.sound.buy(true); update(); this.app.save(); } else this.app.sound.denied(); });
      return row;
    });
    const update = () => {
      if (api.closed) return;
      const L5 = m.L[5];
      api.el.querySelector('.lw-p').textContent = `${fmt(L5.pts)} 創世P`;
      api.el.querySelector('.lw-u').textContent = `現在 第${(m.universe || 0) + 1}宇宙 ・ 宇宙ボーナス 全ダメージ×${fmtMulLog(5 * Math.log10(1 + (m.universe || 0)) * g.P.univMul)}`;
      LAWS.forEach((l, i) => {
        const lv = m.laws[l.id] || 0, mul = g.P.lawMul;
        const cost = lawCost(l, lv);
        const row = rows[i];
        row.querySelector('.fu-name small').textContent = `Lv${lv}`;
        row.querySelector('.fu-d').innerHTML = `${lv ? l.d(lv, mul) : '未強化'} → <em>${l.d(lv + 1, mul)}</em>`;
        const b = row.querySelector('.m-buy');
        b.classList.toggle('off', L5.pts.lt(cost));
        b.querySelector('span').innerHTML = `${icon('genesis')} ${fmt(cost)}`;
      });
    };
    update();
  },

  // ───────── 自動化の設定 ─────────
  showAuto() {
    const g = this.g, m = g.meta, A = m.auto, P = g.P;
    const body = h('<div></div>');
    const tg = (key, label, sub = '') => `<div class="set-row"><label>${label}${sub ? `<small>${sub}</small>` : ''}</label><button class="toggle ${A[key] ? 'on' : ''}" data-k="${key}"></button></div>`;
    const seg = (key, label, opts, val) => `<div class="set-row"><label>${label}</label><div class="seg" data-k="${key}">${opts.map(([v, t]) => `<button data-v="${v}" class="${String(val) === String(v) ? 'active' : ''}">${t}</button>`).join('')}</div></div>`;
    let html = '<div class="set-group"><h4>ラン中</h4>';
    if (P.auto.buy) html += tg('buy', '自動強化', '光子で強化を自動購入');
    if (P.auto.boss) html += tg('boss', '自動再挑戦', '勝てそうになったらボスに再挑戦');
    if (P.auto.card) html += tg('card', '自動星紋・航路', '星紋と航路を自動で選ぶ') + seg('policy', '星紋の方針', [['rarity', 'レア度優先'], ['synergy', 'シナジー優先']], A.policy);
    if (P.auto.run) html += tg('run', '自動周回', '進行が止まったら帰還して再出撃') + seg('stall', '停滞の判定', [[20, '20秒'], [40, '40秒'], [90, '90秒']], A.stall);
    if (P.auto.meta) html += tg('meta', '自動星図', '帰還時に星核で星図を強化');
    html += '</div>';
    let lay = '';
    for (let k = 1; k <= 5; k++) if (P.auto['p' + k]) {
      lay += `<div class="set-row"><label>自動${LAYERS[k].name}<small>獲得量が条件を満たしたら実行</small></label><button class="toggle ${A.pOn[k] ? 'on' : ''}" data-p="${k}"></button></div>`;
      lay += `<div class="set-row col"><label>自動${LAYERS[k].name}の条件<small>獲得できるポイントが、これ以上になったら実行</small></label><div class="seg" data-pr="${k}">${RATIOS.map(([v, t]) => `<button data-v="${v}" class="${String(A.pRatio[k]) === String(v) ? 'active' : ''}">${t}</button>`).join('')}</div></div>`;
    }
    for (let k = 1; k <= 4; k++) if (P.auto['s' + k]) lay += tg('s' + k, `自動${LAYERS[k].name}スキル`, `${LAYERS[k].pt}でスキルを自動習得`);
    if (P.auto.furnace) lay += tg('furnace', '自動炉', '次元エネルギーで炉を自動強化');
    if (P.auto.law) lay += tg('law', '自動の律', '創世ポイントで律を自動強化');
    if (lay) html += `<div class="set-group"><h4>輪廻</h4>${lay}</div>`;
    html += this.autoV3Html();
    html += '<p class="credits">自動化はスキルボードと研究所で解放される。条件の「累計の10%」などは、その階層で今までに得た累計ポイントに対する割合。</p>';
    body.innerHTML = html;
    this.bindAutoV3(body);
    body.querySelectorAll('.toggle[data-k]').forEach((b) => b.addEventListener('click', () => { const k = b.dataset.k; A[k] = !A[k]; b.classList.toggle('on', A[k]); this.app.sound.ui(); }));
    body.querySelectorAll('.toggle[data-p]').forEach((b) => b.addEventListener('click', () => { const k = +b.dataset.p; A.pOn[k] = !A.pOn[k]; b.classList.toggle('on', A.pOn[k]); this.app.sound.ui(); }));
    body.querySelectorAll('.seg').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.v;
      if (sg.dataset.pr) A.pRatio[+sg.dataset.pr] = +v;
      else if (sg.dataset.k === 'stall') A.stall = +v;
      else A[sg.dataset.k] = v;
      sg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      this.app.sound.ui();
    })));
    this.modal({ cls: 'full', title: '自動化', sub: '解放済みの自動化をオン・オフできる', body, closeBtn: true, onClose: () => this.app.save() });
  },

  // ───────── 高レア星紋の獲得演出 ─────────
  rareFx(d) {
    const c = CARD_MAP[d.id];
    if (!c) return;
    const R = RARITY[c.r];
    let big = R.rank >= 5 || d.fusion || (d.evolved && d.evo >= 2);
    // 自動選択などで立て続けに取ったときは、大演出を3秒に1回までにして残りは帯表示にする
    const now = performance.now();
    if (big && now - (this._rfxT || 0) < 3000) big = false;
    if (big) this._rfxT = now;
    if (c.hidden && d.isNew) this.banner('隠し星紋 発見', c.name, 'gold', 2200);
    if (!big) {
      if (R.rank >= 4 || d.evolved) { this.app.sound.rareGet(4); if (!(c.hidden && d.isNew)) this.banner(d.evolved ? `${EVO_NAMES[d.evo]}${c.name}` : c.name, d.evolved ? '星紋が進化した' : `${R.name}の星紋`, 'gold', 1600); }
      return;
    }
    this.app.sound.rareGet(Math.max(5, R.rank));
    const label = d.fusion ? '融合星紋' : d.evolved ? '星紋覚醒' : `${R.name}の星紋`;
    const el = h(`<div class="rfx r-${c.r}" style="--rc:${R.color};--tc:${TAGS[c.tag].color}"><div class="rfx-rays"></div><div class="rfx-in"><small>${label}${d.isNew ? ' ・ 初発見' : ''}</small><b>${d.evolved ? EVO_NAMES[d.evo] : ''}${c.name}</b></div></div>`);
    // 連続で取得したときは重ねず、最新の1枚だけを見せる
    document.querySelectorAll('#app > .rfx').forEach((x) => x.remove());
    $('app').appendChild(el);
    setTimeout(() => el.classList.add('out'), 1700);
    setTimeout(() => el.remove(), 2200);
  },
};
