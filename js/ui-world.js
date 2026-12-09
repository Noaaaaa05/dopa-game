// 宇宙探索の星域図・契約・出撃準備・特殊戦・星間研究所 (UI に混ぜ込む)
import { AREAS, AREA_MAP, AREA_FIRST, SPB, ABIL, RAIDS, PACTS, PACT_MAP, pactHeat, pactRewardText, areaUnlocked, areaReqText } from './world.js';
import { MATS, GRAR, SLOTS, power } from './gear.js';
import { SAT_MAP, SAT_TYPES, ART_MAP } from './sats.js';
import { LAB_CATS, RESEARCH, RES_MAP, labLv, labSlots, resCost, resTime, resAvail } from './lab.js';
import { sysOn, SYS } from './unlock.js';
import { CORE_MAP } from './data.js';
import { fmt, fmtTime, fmtMulLog } from './util.js';
import { icon } from './icons.js';
import { panZoom } from './ui-constel.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const MW = 1000, MH = 1640, OY = 320;
const ELEM = { fire: '焔', frost: '氷', thunder: '雷', tap: 'タップ', sat: '衛星', art: '必殺技', all: '全属性' };

export function abilList(ab) {
  if (!ab) return '';
  return Object.entries(ab).filter(([k, v]) => ABIL[k] && v).map(([k, v]) => `<span class="ab-chip" title="${ABIL[k].name}">${icon(ABIL[k].icon)}${ABIL[k].name}<small>${ABIL[k].d(v)}</small></span>`).join('');
}

export const WorldUI = {
  // ───────── 星域図 ─────────
  showMap() {
    const g = this.g, m = g.meta;
    if (!sysOn(m, 'map')) return;
    const release = this.holdPause();
    let sel = m.area.cur && AREA_MAP[m.area.cur] ? m.area.cur : 'origin';
    const body = h(`<div class="mp"><div class="mp-view"><div class="mp-world" style="width:${MW}px;height:${MH}px"></div><div class="sm-tools"><button class="icon-btn" data-z="in" aria-label="拡大">＋</button><button class="icon-btn" data-z="out" aria-label="縮小">－</button><button class="icon-btn" data-z="fit" aria-label="全体">${icon('map')}</button></div></div><div class="mp-info"></div></div>`);
    const api = this.modal({ scene: 'map', cls: 'full mp-modal', head: '<h2>宇宙探索</h2><p class="mp-sub"></p>', body, closeBtn: true, onClose: () => { release(); this.app.save(); this.updateTitle(); } });
    const view = body.querySelector('.mp-view'), world = body.querySelector('.mp-world'), info = body.querySelector('.mp-info');
    const pz = panZoom(view, world, { min: 0.16, max: 1.4, size: MH, cx: MW / 2, cy: MH / 2 });
    const fitAll = () => { const r = view.getBoundingClientRect(); pz.center(MW / 2, MH / 2 + OY / 2, Math.min(r.width / MW, r.height / (MH - OY)) * 0.96); };
    view.querySelectorAll('[data-z]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); this.app.sound.ui(); if (b.dataset.z === 'in') pz.zoom(1.3); else if (b.dataset.z === 'out') pz.zoom(0.77); else fitAll(); }));
    const vis = (a) => !a.hidden || areaUnlocked(m, a) || (m.area.clr[a.id] || 0) > 0;
    const P = (a) => [a.x, a.y + OY];
    const draw = () => {
      let lines = '';
      for (const a of AREAS) {
        if (!vis(a)) continue;
        for (const id of a.links || []) {
          const b = AREA_MAP[id];
          if (!b || !vis(b)) continue;
          const on = areaUnlocked(m, b);
          const [x1, y1] = P(a), [x2, y2] = P(b);
          lines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${on ? 'on' : ''}"/>`;
        }
      }
      // 夢幻宇宙は雷鳴星域・機械宇宙から細い線
      const dr = AREA_MAP.dream;
      if (vis(dr)) for (const id of dr.req.from) { const [x1, y1] = P(AREA_MAP[id]), [x2, y2] = P(dr); lines += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="dream"/>`; }
      let nodes = '';
      for (const a of AREAS) {
        if (!vis(a)) continue;
        const [x, y] = P(a);
        const ok = areaUnlocked(m, a);
        const clr = (m.area.clr[a.id] || 0) > 0;
        const cur = m.area.cur === a.id;
        nodes += `<button class="mp-node ${ok ? 'ok' : 'lock'} ${clr ? 'clr' : ''} ${cur ? 'cur' : ''} ${sel === a.id ? 'sel' : ''}" data-id="${a.id}" style="left:${x}px;top:${y}px;--h1:${a.hue};--h2:${a.hue2}">
          <span class="mp-orb">${icon(ok ? a.icon : 'lock')}</span><b>${a.name}</b><small>${clr ? `踏破${m.area.clr[a.id] > 1 ? '×' + m.area.clr[a.id] : ''}` : a.endless ? `最高${m.area.best[a.id] || 0}` : ok ? `目標 深度${a.goal}` : '未開放'}</small></button>`;
      }
      world.innerHTML = `<svg class="mp-lines" viewBox="0 0 ${MW} ${MH}" width="${MW}" height="${MH}">${lines}</svg>${nodes}`;
      world.querySelectorAll('.mp-node').forEach((b) => b.addEventListener('click', () => { sel = b.dataset.id; this.app.sound.ui(); draw(); showInfo(); }));
    };
    const showInfo = () => {
      const a = AREA_MAP[sel];
      const ok = areaUnlocked(m, a);
      const clr = m.area.clr[a.id] || 0;
      const f = AREA_FIRST[a.id] || {};
      const boss = SPB.find((b) => b.kind === 'area' && b.area === a.id);
      const firstRew = [
        ...Object.keys(f).filter((k) => MATS[k]).map((k) => `${MATS[k].name}${f[k]}`),
        f.sat && SAT_MAP[f.sat] ? `衛星「${SAT_MAP[f.sat].name}」` : '', f.art && ART_MAP[f.art] ? `必殺技「${ART_MAP[f.art].name}」` : '',
        a.id !== 'origin' ? '宙域限定装備 (英雄以上)' : '',
      ].filter(Boolean).join('・');
      api.el.querySelector('.mp-sub').innerHTML = `出撃先: <b>${AREA_MAP[m.area.cur] ? AREA_MAP[m.area.cur].name : '原初宇宙'}</b> ・ 踏破 ${Object.values(m.area.clr).filter((v) => v > 0).length}/${AREAS.filter(vis).length}`;
      info.innerHTML = `<div class="mp-card" style="--h1:${a.hue};--h2:${a.hue2}">
        <div class="mp-ch"><span class="mp-ci">${icon(a.icon)}</span><div><b>${a.name}</b><small>${a.endless ? '終わりのない宙域' : `踏破深度 ${a.goal}`}${a.hp ? ` ・ 敵HP×${fmtMulLog(a.hp)}${a.endless ? ' (深く潜るほど増加)' : ''}` : ''} ・ 最高 ${m.area.best[a.id] || 0}</small></div></div>
        <p>${a.d}</p>
        <div class="mp-rule">${icon('law')}<span><em>宙域ルール</em>${a.rd}</span></div>
        ${a.hp ? `<div class="mp-rule">${icon('core')}<span><em>宙域報酬</em>星核×${fmtMulLog(a.hp * 0.5)}・階層ポイント×${fmtMulLog(a.hp * 0.12)}${a.mat ? ` ・ 素材「${MATS[a.mat].name}」` : ''}</span></div>` : ''}
        ${a.enemies ? `<div class="mp-rule">${icon('skull')}<span><em>出現する敵</em>${a.enemies.join('・')} ・ ボス「${a.boss}」</span></div>` : ''}
        ${boss ? `<div class="mp-rule">${icon('raid')}<span><em>宙域の主 (深度50ごと・踏破深度)</em>${(m.dex.boss[boss.id] ? boss.name : '？？？')}<div class="ab-list">${abilList(boss.ab)}</div></span></div>` : ''}
        ${firstRew ? `<div class="mp-rule">${icon('gem')}<span><em>${clr ? '初踏破報酬 (獲得済み)' : '初踏破報酬'}</em>${firstRew}${clr ? ' / 再踏破: 宙域素材10・光晶5' : ''}</span></div>` : ''}
        ${ok ? '' : `<div class="mp-lock">${icon('lock')}解放条件: ${areaReqText(a)}</div>`}
      </div>`;
      const btn = h(`<button class="btn ${m.area.cur === a.id ? 'ghost' : 'primary'} mp-go" ${ok ? '' : 'disabled'}>${icon('map')}<span>${m.area.cur === a.id ? '出撃先に設定済み' : 'この宙域を出撃先にする'}</span></button>`);
      if (ok && m.area.cur !== a.id) btn.addEventListener('click', () => {
        m.area.cur = a.id; this.app.sound.warp(); this.app.save();
        const view = api.el.querySelector('.mp-view');
        if (view && !document.body.classList.contains('lite')) { const w = h(`<div class="mp-warp" style="--h1:${a.hue}"></div>`); view.appendChild(w); setTimeout(() => w.remove(), 1000); }
        if (g.run || this.app.pendingRun) this.toast(`出撃先: ${a.name}`, '次の出撃から反映される', 'map', 'info', 1800);
        draw(); showInfo();
      });
      info.querySelector('.mp-card').appendChild(btn);
    };
    draw(); showInfo();
    requestAnimationFrame(() => { const [x, y] = P(AREA_MAP[sel]); pz.center(x, y - 160, 0.45, false); });
  },

  // ───────── 契約 ─────────
  showPacts(onDone) {
    const g = this.g, m = g.meta;
    if (!sysOn(m, 'pact')) return;
    const body = h('<div class="pc"></div>');
    const best = m.life.heatMax || 0;
    const render = () => {
      const on = (m.pact.on || []).filter((id) => PACT_MAP[id]);
      const heat = pactHeat(on);
      let html = `<div class="pc-head"><div class="pc-heat"><small>危険度</small><b>${heat}</b></div><div class="pc-rew">${heat ? pactRewardText(heat) : '契約を結ぶと報酬が増える'}<small>深度100到達時の最高危険度: ${best}</small></div></div>
        <p class="bs-p">契約は出撃時に適用される (試練では無効)。使わなくても進行には困らない。</p><div class="pc-list">`;
      for (const p of PACTS) {
        const lock = p.req && best < p.req;
        const act = on.includes(p.id);
        html += `<button class="pc-row ${act ? 'on' : ''} ${lock ? 'lock' : ''}" data-id="${p.id}" ${lock ? 'disabled' : ''}><span class="pc-ico">${icon(lock ? 'lock' : p.icon)}</span><span class="pc-t"><b>${p.name}</b><small>${lock ? `危険度${p.req}で深度100に到達すると解放` : p.d}</small></span><em>${p.heat}</em></button>`;
      }
      html += '</div>';
      body.innerHTML = html;
      body.querySelectorAll('.pc-row:not(.lock)').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.id;
        const cur = m.pact.on || [];
        m.pact.on = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
        this.app.sound.ui(); render();
      }));
    };
    render();
    this.modal({ cls: 'full', title: '契約', sub: '不利な条件と引き換えに報酬を得る', body, closeBtn: true, foot: [
      { text: '全て解除', fn: () => { m.pact.on = []; render(); } },
      { text: '決定', cls: 'primary', close: true },
    ], onClose: () => { this.app.save(); if (g.run || this.app.pendingRun) this.toast('契約', '次の出撃から反映される', 'contract', 'info', 1500); if (onDone) onDone(); } });
  },

  // ───────── 出撃準備 ─────────
  prepOn() {
    const m = this.g.meta;
    return this.app.settings.prep !== false && (sysOn(m, 'map') || sysOn(m, 'pact') || sysOn(m, 'sats') || sysOn(m, 'arts'));
  },
  showPrep() {
    const g = this.g, m = g.meta;
    const body = h('<div class="pr"></div>');
    let api;
    const render = () => {
      if (api && api.closed) return;
      const { area, pacts } = g.runSetup();
      const a = AREA_MAP[area];
      const heat = pactHeat(pacts);
      const core = CORE_MAP[m.core] || CORE_MAP.white;
      const eqs = SLOTS.map((s) => [s, g.eqMap()[s.id]]);
      let gp = 0; for (const [, it] of eqs) if (it) gp += power(it);
      let html = `<button class="pr-card" data-o="cores"><span class="pr-ico" style="--c:${core.color}">${icon('core')}</span><span><small>核</small><b>${core.name}</b></span>${icon('back', 'flip')}</button>`;
      if (sysOn(m, 'map')) html += `<button class="pr-card" data-o="map" style="--h1:${a.hue}"><span class="pr-ico" style="--c:hsl(${a.hue} 90% 65%)">${icon(a.icon)}</span><span><small>宙域</small><b>${a.name}</b><em>${a.rd}</em></span>${icon('back', 'flip')}</button>`;
      if (sysOn(m, 'pact')) html += `<button class="pr-card" data-o="pact"><span class="pr-ico" style="--c:#ff7a8e">${icon('contract')}</span><span><small>契約</small><b>${pacts.length ? `${pacts.length}個 ・ 危険度${heat}` : 'なし'}</b>${heat ? `<em>${pactRewardText(heat)}</em>` : ''}</span>${icon('back', 'flip')}</button>`;
      if (sysOn(m, 'gear')) html += `<button class="pr-card" data-o="gear"><span class="pr-ico" style="--c:#ffd54d">${icon('weapon')}</span><span><small>装備 ・ 戦力${fmt(gp)}</small><b class="pr-eq">${eqs.map(([s, it]) => `<i style="--rc:${it ? GRAR[it.r].color : 'rgba(255,255,255,.15)'}">${icon(s.icon)}</i>`).join('')}</b></span>${icon('back', 'flip')}</button>`;
      if (sysOn(m, 'sats')) html += `<button class="pr-card" data-o="sats"><span class="pr-ico" style="--c:#6dffb0">${icon('sat')}</span><span><small>衛星 ${m.sats.form.length}/${g.satFormCap()}</small><b class="pr-eq">${m.sats.form.map((id) => SAT_MAP[id] ? `<i style="--rc:${SAT_TYPES[SAT_MAP[id].type].color}">${icon(SAT_TYPES[SAT_MAP[id].type].icon)}</i>` : '').join('') || '未編成'}</b></span>${icon('back', 'flip')}</button>`;
      if (sysOn(m, 'arts')) html += `<button class="pr-card" data-o="arts"><span class="pr-ico" style="--c:#ff9df0">${icon('sparkle')}</span><span><small>必殺技</small><b class="pr-eq">${g.equippedArts().map((id) => `<i style="--rc:${ART_MAP[id].color}">${icon(ART_MAP[id].icon)}</i>`).join('') || 'なし'}</b></span>${icon('back', 'flip')}</button>`;
      const n = g.presetSlots();
      const ps = [];
      for (let i = 0; i < n; i++) if (m.presets[i]) ps.push(`<button class="btn ghost" data-p="${i}">${m.presets[i].name}</button>`);
      if (ps.length) html += `<div class="sec-title" style="margin-top:10px">${icon('preset')}ビルドを呼び出す</div><div class="pr-ps">${ps.join('')}</div>`;
      html += `<div class="set-row" style="margin-top:10px;border-radius:12px"><label>出撃前にこの画面を表示<small>オフにすると設定からいつでも戻せる</small></label><button class="toggle ${this.app.settings.prep !== false ? 'on' : ''}" data-a="prep"></button></div>`;
      body.innerHTML = html;
      body.querySelectorAll('[data-o]').forEach((b) => b.addEventListener('click', () => {
        this.app.sound.ui();
        const o = b.dataset.o;
        const re = () => setTimeout(render, 50);
        if (o === 'cores') { this.showCores(); watch(); }
        else if (o === 'map') { this.showMap(); watch(); }
        else if (o === 'pact') this.showPacts(re);
        else if (o === 'gear') { this.showGear(); watch(); }
        else if (o === 'sats') { this.showSats(); watch(); }
        else if (o === 'arts') { this.showArts(); watch(); }
      }));
      body.querySelectorAll('[data-p]').forEach((b) => b.addEventListener('click', () => { g.loadPreset(+b.dataset.p); this.app.sound.buy(true); this.app.save(); render(); }));
      body.querySelector('[data-a=prep]').addEventListener('click', (e) => { this.app.settings.prep = this.app.settings.prep === false; e.currentTarget.classList.toggle('on', this.app.settings.prep !== false); this.app.sound.ui(); });
    };
    // 子画面が閉じたら描き直す
    const watch = () => {
      const top = this.modals[this.modals.length - 1];
      const iv = setInterval(() => { if (!top || top.closed) { clearInterval(iv); render(); } }, 250);
    };
    api = this.modal({ cls: 'full pr-modal', title: '出撃準備', sub: '宙域・契約・装備を確かめて出撃', body, closeBtn: true, foot: [
      { text: '出撃', cls: 'primary', icon: 'play', close: true, fn: () => { this.app.save(); this.app.newRun(); } },
    ] });
    render();
  },

  // ───────── 特殊戦 ─────────
  showArena() {
    const g = this.g, m = g.meta;
    if (!sysOn(m, 'arena')) return;
    const release = this.holdPause();
    const body = h('<div class="an"></div>');
    let api;
    const render = () => {
      if (api && api.closed) return;
      const keys = m.arena.keys || 0, cap = g.keyCap();
      const can = g.canEvent();
      const r = g.run;
      const why = !r ? 'ラン中 (メニュー) から挑戦できる' : r.chal ? '試練中は挑戦できない' : r.ev ? '特殊戦の最中' : !can ? 'ボス戦・選択中は挑戦できない' : keys < 1 ? '鍵がありません' : '';
      let html = `<div class="an-keys">${Array.from({ length: cap }, (_, i) => `<span class="${i < keys ? 'on' : ''}">${icon('key')}</span>`).join('')}<small>鍵 ${keys}/${cap} ・ ボスを25体倒すごと・特殊ボスの撃破で増える</small></div>
        <p class="bs-p">特殊戦は今のランの中で行い、終わると元の深度に戻る。敵の強さは今のランの最高深度に合わせて決まる。${why ? `<br><b class="warn">${why}</b>` : ''}</p>
        <div class="an-row"><span class="an-ico" style="--c:#ffcc4d">${icon('skull')}</span><div><b>ボスラッシュ</b><small>ボスが10連続で現れる。5戦ごとに伝説の魔物。全て倒すと覚醒石と特殊装備。最高 ${m.arena.rushBest || 0}戦</small></div><button class="btn primary" data-k="rush" ${can && keys >= 1 && !why ? '' : 'disabled'}>挑戦</button></div>
        <div class="an-row"><span class="an-ico" style="--c:#ff5f7e">${icon('history')}</span><div><b>無限ボスラッシュ</b><small>倒れるまで続くボス連戦。どこまで進めるかの記録。最高 ${m.arena.infBest || 0}戦</small></div><button class="btn primary" data-k="inf" ${can && keys >= 1 && !why ? '' : 'disabled'}>挑戦</button></div>`;
      if (sysOn(m, 'raid')) {
        html += `<div class="sec-title" style="margin-top:12px">${icon('raid')}レイド <small>90秒で3つの形態を削り切る。削った割合で報酬</small></div>`;
        for (const rd of RAIDS) {
          const lock = rd.req && (m.life.pc[rd.req] || 0) < 1;
          const lv = m.arena.raid[rd.id] || 0;
          html += `<div class="an-row raid ${lock ? 'lock' : ''}" style="--c:${rd.color}"><span class="an-ico">${icon(lock ? 'lock' : rd.icon)}</span><div><b>${rd.name} <em>Lv${lv + 1}</em></b><small>${lock ? '覚醒すると挑戦できる' : rd.d} ・ 弱点: ${ELEM[rd.weak]}</small><div class="ab-list">${lock ? '' : abilList(rd.ab)}</div></div><button class="btn primary" data-r="${rd.id}" ${!lock && can && keys >= 1 && !why ? '' : 'disabled'}>挑戦</button></div>`;
        }
      } else html += `<p class="gd-note">${icon('lock')}レイド: ${SYS.raid.need}で解放</p>`;
      if (labLv(m, 'au_arena')) html += `<div class="set-row" style="margin-top:10px;border-radius:12px"><label>自動特殊戦<small>鍵が上限まで貯まると自動でボスラッシュに挑む</small></label><button class="toggle ${m.arena.autoRush ? 'on' : ''}" data-a="auto"></button></div>`;
      if (g.P.chal || sysOn(m, 'arena')) html += `<button class="btn ghost an-chal" data-a="chal">${icon('flag')}<span>試練 (制約付きのラン) を見る</span></button>`;
      body.innerHTML = html;
      body.querySelectorAll('[data-k]').forEach((b) => b.addEventListener('click', () => { if (g.startEvent(b.dataset.k)) { this.app.sound.warning(); api.close(); this.closeAll(); this.app.paused = false; } else this.app.sound.denied(); }));
      body.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => { if (g.startEvent('raid', b.dataset.r)) { this.app.sound.warning(); api.close(); this.closeAll(); this.app.paused = false; } else this.app.sound.denied(); }));
      const at = body.querySelector('[data-a=auto]');
      if (at) at.addEventListener('click', () => { m.arena.autoRush = !m.arena.autoRush; this.app.sound.ui(); render(); });
      const ch = body.querySelector('[data-a=chal]');
      if (ch) ch.addEventListener('click', () => { this.app.sound.ui(); this.showChallenges(); });
    };
    api = this.modal({ cls: 'full', title: '特殊戦', sub: 'ボスラッシュ・無限ボスラッシュ・レイド', body, closeBtn: true, onClose: () => { release(); this.app.save(); } });
    render();
  },

  // ───────── 星間研究所 ─────────
  showLab() {
    const g = this.g, m = g.meta;
    if (!sysOn(m, 'lab')) return;
    let cat = this.cache.labCat || 'atk';
    const body = h('<div class="lb"></div>');
    let api;
    const render = () => {
      if (api && api.closed) return;
      g.tickV3();
      const L = m.lab;
      const now = Date.now();
      const slots = labSlots(m);
      let q = '';
      L.q.forEach((x, i) => {
        const rs = RES_MAP[x.id]; if (!rs) return;
        const act = i < slots && x.s;
        const left = act ? Math.max(0, x.s + x.t * 1000 - now) / 1000 : x.t;
        const p = act ? 1 - left / x.t : 0;
        q += `<div class="lb-q ${act ? 'act' : ''}"><span>${rs.name} Lv${(L.done[x.id] || 0) + 1 + L.q.slice(0, i).filter((y) => y.id === x.id).length}</span><i style="--p:${p.toFixed(3)}"></i><small>${act ? `残り ${fmtTime(left)}` : `待機中 (${fmtTime(x.t)})`}</small></div>`;
      });
      api.el.querySelector('.lb-rd').innerHTML = `${icon('lab')}研究データ <b>${fmt(Math.floor(L.rd))}</b><small>同時${slots} ・ 予約あと${Math.max(0, slots + 2 - L.q.length)}</small>`;
      let html = `<div class="lb-qs">${q || '<div class="empty-note" style="padding:8px">研究していません。研究は閉じている間も進む (上限あり)。</div>'}</div>`;
      if (labLv(m, 'au_lab')) html += `<div class="set-row" style="border-radius:12px;margin-bottom:8px"><label>自動研究<small>空いたら安い研究を自動で始める</small></label><button class="toggle ${L.auto ? 'on' : ''}" data-a="auto"></button></div>`;
      html += `<div class="cx-filter lb-cats">${LAB_CATS.map((c) => `<button data-c="${c.id}" class="${cat === c.id ? 'active' : ''}" style="--rc:${c.color}">${icon(c.icon)}${c.name}</button>`).join('')}</div><div class="lb-list">`;
      for (const rs of RESEARCH.filter((x) => x.cat === cat)) {
        const lv = L.done[rs.id] || 0;
        const inQ = L.q.filter((x) => x.id === rs.id).length;
        const nl = lv + inQ;
        const mx = nl >= rs.max;
        const sysLock = rs.sys && !sysOn(m, rs.sys);
        const reqLock = rs.req && !rs.req.every((id) => labLv(m, id) > 0);
        const cost = mx ? 0 : resCost(rs, nl);
        const ok = !mx && resAvail(m, rs, sysOn) && L.rd >= cost && L.q.length < slots + 2;
        html += `<div class="lb-row ${lv >= rs.max ? 'max' : ''} ${sysLock || reqLock ? 'lock' : ''}">
          <div><b>${rs.name} <em>Lv${lv}/${rs.max}${inQ ? ` (+${inQ})` : ''}</em></b>
          <small>${rs.d(Math.max(1, Math.min(rs.max, nl + (mx ? 0 : 1))))}</small>
          ${sysLock ? `<small class="warn">${SYS[rs.sys].name}の解放後 (${SYS[rs.sys].need})</small>` : reqLock ? `<small class="warn">前提: ${rs.req.map((id) => RES_MAP[id].name).join('・')}</small>` : ''}</div>
          ${mx ? `<span class="sl-max">${lv >= rs.max ? '完了' : '予約済'}</span>` : `<button class="btn ${ok ? 'primary' : 'ghost'}" data-r="${rs.id}" ${ok ? '' : 'disabled'}><span>研究</span><small>${fmt(cost)}RD・${fmtTime(resTime(rs, nl))}</small></button>`}</div>`;
      }
      html += '</div><p class="gd-note">研究データは帰還 (到達深度)・ボス・宙域の踏破から得られる。研究は進行を縛るものではなく、便利さと伸びしろを与える。</p>';
      body.innerHTML = html;
      body.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { cat = b.dataset.c; this.cache.labCat = cat; this.app.sound.ui(); render(); }));
      body.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => { if (g.startResearch(b.dataset.r)) { this.app.sound.buy(true); this.app.save(); render(); } else this.app.sound.denied(); }));
      const at = body.querySelector('[data-a=auto]');
      if (at) at.addEventListener('click', () => { L.auto = !L.auto; this.app.sound.ui(); render(); });
    };
    api = this.modal({ cls: 'full lb-modal', head: '<h2>星間研究所</h2><p class="lb-rd"></p>', body, closeBtn: true, onClose: () => { clearInterval(iv); this.app.save(); this.updateTitle(); } });
    const iv = setInterval(() => {
      if (api.closed) { clearInterval(iv); return; }
      // 進捗バーと残り時間だけ更新 (スクロール位置を保つため全体は描き直さない)
      const now = Date.now(), L = m.lab, slots = labSlots(m);
      const els = body.querySelectorAll('.lb-q');
      let need = false;
      L.q.forEach((x, i) => {
        const el = els[i]; if (!el) { need = true; return; }
        if (!(i < slots && x.s)) return;
        const left = Math.max(0, x.s + x.t * 1000 - now) / 1000;
        if (left <= 0) need = true;
        el.querySelector('i').style.setProperty('--p', (1 - left / x.t).toFixed(3));
        el.querySelector('small').textContent = `残り ${fmtTime(left)}`;
      });
      if (els.length !== L.q.length) need = true;
      if (need) { const st = api.body.scrollTop; render(); api.body.scrollTop = st; }
    }, 1000);
    render();
  },
};
