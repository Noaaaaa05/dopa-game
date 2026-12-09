// 装備画面 (中央の核と6つの部位)・装備の詳細・星工房・素材・ビルドプリセット (UI に混ぜ込む)
import {
  SLOTS, SLOT_MAP, GRAR, GR_ORDER, GEAR_MAP, GSET_MAP, MATS, AREA_MAT, INV_CAP, SYNTH, AFF_MAP, UNI,
  mainText, uniText, affText, itemName, power, maxLv, salvageValue, evolveCost, awakenCost, promoteCost, rerollCost, polishCost,
  reforgeCost, canPay, costText, affSlots, equipped, gearCapInfo,
} from './gear.js';
import { CORE_MAP } from './data.js';
import { AREA_MAP } from './world.js';
import { labLv } from './lab.js';
import { sysOn } from './unlock.js';
import { fmt, fmtMulLog } from './util.js';
import { icon } from './icons.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SORTS = [['pow', '戦力'], ['rar', 'レア度'], ['new', '新着'], ['lv', 'Lv']];

export const GearUI = {
  /** 素材の所持数 (横並びの小さな表示) */
  matsBar(keys = ['dust', 'prism', 'awk']) {
    const m = this.g.meta;
    return `<div class="mats">${keys.map((k) => `<span class="mat" style="--mc:${MATS[k].color}">${icon(MATS[k].icon)}<small>${MATS[k].name}</small><b>${fmt(m.mats[k] || 0)}</b></span>`).join('')}</div>`;
  },
  gearCell(it, o = {}) {
    const b = GEAR_MAP[it.b], R = GRAR[it.r], sl = SLOT_MAP[b.slot];
    const eq = this.g.isEquipped(it);
    const cur = !eq && o.cmp ? equipped(this.g.meta, b.slot) : null;
    const up = o.cmp && !eq && (!cur || power(it) > power(cur));
    return `<button class="gi r-${it.r} ${eq ? 'eq' : ''} ${it.n ? 'new' : ''}" data-u="${it.u}" style="--rc:${R.color}">
      <span class="gi-ico">${icon(sl.icon)}</span>
      <span class="gi-lv">${it.aw ? '覚' : it.ev ? '★'.repeat(it.ev) : ''}Lv${it.lv}</span>
      ${eq ? '<em class="gi-eq">E</em>' : up ? `<em class="gi-up">${icon('boost')}</em>` : ''}
      ${it.k ? `<i class="gi-k">${icon('lock')}</i>` : ''}${it.f ? '<i class="gi-f">♥</i>' : ''}
      <b>${esc(itemName(it))}</b><small>${fmt(power(it))}</small></button>`;
  },

  // ───────── 装備画面 ─────────
  showGear(start = 'eq') {
    const g = this.g, m = g.meta;
    if (!sysOn(m, 'gear')) return;
    const release = this.holdPause();
    const forge = sysOn(m, 'forge');
    let tab = start === 'forge' && forge ? 'forge' : start === 'mats' ? 'mats' : 'eq';
    let slotF = 'all', sort = this.app.settings.gearSort || 'pow';
    const body = h('<div class="gr"></div>');
    const tabs = [['eq', '装備'], forge ? ['forge', '星工房'] : null, ['mats', '素材']].filter(Boolean);
    const api = this.modal({ cls: 'full gr-modal', head: `<h2>装備</h2><div class="gr-mats"></div><div class="cx-tabs">${tabs.map(([k, t]) => `<button data-t="${k}" class="${k === tab ? 'active' : ''}">${t}</button>`).join('')}</div>`, body, closeBtn: true, onClose: () => { release(); this.app.save(); this.updateTitle(); } });
    api.el.querySelectorAll('.cx-tabs button').forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.t; this.app.sound.ui();
      api.el.querySelectorAll('.cx-tabs button').forEach((x) => x.classList.toggle('active', x === b));
      render();
    }));
    const render = () => {
      if (api.closed) return;
      api.el.querySelector('.gr-mats').innerHTML = this.matsBar();
      if (tab === 'eq') this.renderGearTab(body, { slotF, sort, setSlot: (s) => { slotF = s; render(); }, setSort: (s) => { sort = s; this.app.settings.gearSort = s; render(); }, rerender: render });
      else if (tab === 'forge') this.renderForgeTab(body, render);
      else this.renderMatsTab(body, render);
    };
    render();
    return api;
  },
  renderGearTab(body, o) {
    const g = this.g, m = g.meta, gm = m.gear;
    const core = CORE_MAP[m.core] || CORE_MAP.white;
    const eqs = g.eqMap();
    let total = 0; for (const s in eqs) if (eqs[s]) total += power(eqs[s]);
    // 中央の核と6つの部位
    const R0 = 37;
    let slots = '', lines = '';
    SLOTS.forEach((s, i) => {
      const a = (-90 + 60 * i) * Math.PI / 180;
      const x = 50 + R0 * Math.cos(a), y = 50 + R0 * Math.sin(a);
      const it = eqs[s.id];
      const col = it ? GRAR[it.r].color : 'rgba(255,255,255,.25)';
      lines += `<line x1="50" y1="50" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${col}" stroke-opacity="${it ? 0.55 : 0.18}" stroke-width="${it ? 0.8 : 0.5}" ${it ? '' : 'stroke-dasharray="1.5 1.5"'}/>`;
      slots += `<button class="gb-slot ${it ? 'on r-' + it.r : ''} ${o.slotF === s.id ? 'sel' : ''}" data-s="${s.id}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--rc:${col}">
        <span class="gb-hex">${icon(s.icon)}</span><span class="gb-name">${it ? esc(itemName(it)) : s.name}</span>${it ? `<span class="gb-lv">Lv${it.lv}</span>` : '<span class="gb-lv dim">空き</span>'}</button>`;
    });
    let setHtml = '';
    // 装備中のセット (ラン外でも計算する)
    const setCount = {};
    for (const s in eqs) { const it = eqs[s]; if (it && GEAR_MAP[it.b].set) setCount[GEAR_MAP[it.b].set] = (setCount[GEAR_MAP[it.b].set] || 0) + 1; }
    for (const id in setCount) {
      const st = GSET_MAP[id], n = setCount[id];
      setHtml += `<div class="gset" style="--sc:${st.color}"><b>${st.name} (${n})</b>${st.b.map(([need, d]) => `<small class="${n >= need ? 'on' : ''}">${need}: ${d}</small>`).join('')}</div>`;
    }
    // 装備の倍率の上限 (今のランの到達深度で上がる)
    const cap = gearCapInfo(m, g.run ? g.run.maxDepth : 0);
    if (cap.capped && cap.ref > 0) setHtml += `<div class="gcap">${icon('seal')}<span>装備の倍率が上限に達している (今は合計 ×${fmtMulLog(cap.cap)} まで)。上限はこのランで深く潜るほど上がる (深度 10 ごと)。</span></div>`;
    else if (cap.capped) setHtml += `<div class="gcap">${icon('seal')}<span>装備の倍率には上限がある。上限は出撃後、そのランで到達した深度に応じて上がる (深度 10 ごと)。</span></div>`;
    const list = gm.inv.filter((it) => o.slotF === 'all' || GEAR_MAP[it.b].slot === o.slotF);
    const sorter = {
      pow: (a, b) => power(b) - power(a),
      rar: (a, b) => GRAR[b.r].i - GRAR[a.r].i || power(b) - power(a),
      new: (a, b) => b.u - a.u,
      lv: (a, b) => b.lv - a.lv || power(b) - power(a),
    }[o.sort] || ((a, b) => power(b) - power(a));
    list.sort(sorter);
    // 装備中を先頭に
    list.sort((a, b) => (g.isEquipped(b) ? 1 : 0) - (g.isEquipped(a) ? 1 : 0));
    body.innerHTML = `
      <div class="gb" style="--cc:${core.color};--cc2:${core.color2}">
        <svg class="gb-lines" viewBox="0 0 100 100" preserveAspectRatio="none">${lines}<circle cx="50" cy="50" r="${R0}" fill="none" stroke="rgba(255,255,255,.07)" stroke-width=".4"/></svg>
        <div class="gb-core"><span class="gb-orb"></span><small>戦力</small><b>${fmt(total)}</b></div>
        ${slots}
      </div>
      ${setHtml ? `<div class="gsets">${setHtml}</div>` : ''}
      <div class="gr-acts">
        <button class="btn ghost" data-a="best">${icon('boost')}<span>最適装備</span></button>
        <button class="btn ghost" data-a="salv">${icon('trash')}<span>一括分解</span></button>
        <button class="btn ghost" data-a="preset">${icon('preset')}<span>ビルド</span></button>
      </div>
      <div class="sec-title">所持品 <small>${gm.inv.length} / ${INV_CAP}${gm.inv.length >= INV_CAP - 10 ? ' ・ 上限に達すると弱い装備から自動で分解' : ''}</small></div>
      <div class="cx-filter gr-slots">${[['all', '全て']].concat(SLOTS.map((s) => [s.id, s.name])).map(([k, t]) => `<button data-f="${k}" class="${o.slotF === k ? 'active' : ''}">${t}</button>`).join('')}</div>
      <div class="gr-sort"><span>並び順</span><div class="seg">${SORTS.map(([k, t]) => `<button data-v="${k}" class="${o.sort === k ? 'active' : ''}">${t}</button>`).join('')}</div></div>
      ${list.length ? `<div class="gi-grid">${list.map((it) => this.gearCell(it, { cmp: true })).join('')}</div>` : `<div class="empty-note">${gm.inv.length ? 'この部位の装備はまだありません' : 'ボスや強敵を倒すと装備を落とす。<br>拾った装備は帰還しても失われない。'}</div>`}`;
    body.querySelectorAll('.gb-slot').forEach((b) => b.addEventListener('click', () => {
      this.app.sound.ui();
      const s = b.dataset.s;
      const it = eqs[s];
      if (it && o.slotF === s) { this.showItem(it, o.rerender); return; }
      o.setSlot(o.slotF === s ? 'all' : s);
    }));
    body.querySelectorAll('.gr-slots button').forEach((b) => b.addEventListener('click', () => { this.app.sound.ui(); o.setSlot(b.dataset.f); }));
    body.querySelectorAll('.gr-sort button').forEach((b) => b.addEventListener('click', () => { this.app.sound.ui(); o.setSort(b.dataset.v); }));
    body.querySelectorAll('.gi').forEach((b) => b.addEventListener('click', () => {
      const it = g.findItem(+b.dataset.u); if (!it) return;
      this.app.sound.ui(); this.showItem(it, o.rerender);
    }));
    body.querySelector('[data-a=best]').addEventListener('click', () => {
      const n = g.autoBest();
      if (n) { this.app.sound.buy(true); this.toast('最適装備', `${n}部位を入れ替えた`, 'boost', 'info', 1600); } else { this.app.sound.denied(); this.toast('最適装備', 'すでに最も戦力の高い装備です', 'info', 'info', 1600); }
      o.rerender();
    });
    body.querySelector('[data-a=salv]').addEventListener('click', () => { this.app.sound.ui(); this.showBulkSalvage(o.rerender); });
    const pb = body.querySelector('[data-a=preset]');
    if (pb) pb.addEventListener('click', () => { this.app.sound.ui(); this.showPresets(o.rerender); });
  },

  // ───────── 装備の詳細 ─────────
  showItem(it, onChange) {
    const g = this.g, m = g.meta;
    const body = h('<div class="gd"></div>');
    let api;
    const changed = () => { this.app.save(); if (onChange) onChange(); render(); };
    const render = () => {
      if (!g.findItem(it.u)) { api.close(); return; }
      it.n = 0;
      const b = GEAR_MAP[it.b], R = GRAR[it.r], sl = SLOT_MAP[b.slot];
      const eq = g.isEquipped(it);
      const cur = eq ? null : equipped(m, b.slot);
      const forge = sysOn(m, 'forge');
      const set = b.set ? GSET_MAP[b.set] : null;
      const uni = uniText(it);
      const cursed = !!(UNI[b.u] && UNI[b.u][2]);
      let html = `<div class="gd-top" style="--rc:${R.color}">
          <span class="gd-ico">${icon(sl.icon)}</span>
          <div><b>${esc(itemName(it))}</b><small>${R.name} ・ ${sl.name} ・ 装備Lv${fmt(it.il)}</small></div>
          <div class="gd-pow"><small>戦力</small><b>${fmt(power(it))}</b></div></div>
        <div class="gd-bar"><span>強化 Lv${it.lv}/${maxLv(it)}</span><span>${['', '進化 真', '進化 極'][it.ev || 0]}${it.aw ? ' ・ 覚醒' : ''}</span><span>追加能力 ${it.a.length}/${affSlots(it)}</span></div>
        <div class="gd-main">${icon('boost')}<span>${mainText(it)}</span></div>`;
      if (uni) html += `<div class="gd-uni ${cursed ? 'curse' : ''}">${icon(cursed ? 'skull' : 'sparkle')}<span><em>固有能力</em>${uni}</span></div>`;
      if (it.a.length) {
        html += '<div class="gd-affs">';
        it.a.forEach((a, i) => {
          const d = AFF_MAP[a[0]];
          html += `<div class="gd-aff ${a[3] ? 'locked' : ''}"><span class="gd-q" style="--q:${Math.round(a[1] * 100)}%"></span><span class="gd-at">${affText(it, a)}<small>品質 ${Math.round(a[1] * 100)}%</small></span>
            ${forge && g.canLockAff() ? `<button class="gd-lock" data-lock="${i}">${icon('lock')}</button>` : ''}
            ${forge && a[1] < 0.999 ? `<button class="gd-pol" data-pol="${i}" ${canPay(m, polishCost(it, a)) ? '' : 'disabled'}>研磨<small>${costText(polishCost(it, a))}</small></button>` : ''}
            ${forge && d && d.tag ? `<button class="gd-pol" data-tag="${i}" ${canPay(m, { prism: 2 }) ? '' : 'disabled'}>属性<small>光晶2</small></button>` : ''}</div>`;
        });
        html += '</div>';
      }
      if (set) {
        const n = SLOTS.map((s) => equipped(m, s.id)).filter((x) => x && GEAR_MAP[x.b].set === set.id).length;
        html += `<div class="gset" style="--sc:${set.color}"><b>${set.name} (${n}/${set.b[set.b.length - 1][0]})</b>${set.b.map(([need, d]) => `<small class="${n >= need ? 'on' : ''}">${need}つ: ${d}</small>`).join('')}</div>`;
      }
      if (cur) {
        const dp = power(it) - power(cur);
        html += `<div class="gd-cmp"><div class="sec-title">${icon('compare')}装備中と比較</div>
          <div class="gd-cmpr"><span>${esc(itemName(cur))}<small style="color:${GRAR[cur.r].color}">${GRAR[cur.r].name} ・ Lv${cur.lv}</small></span><b>${fmt(power(cur))}</b></div>
          <div class="gd-cmpr"><span>${mainText(cur)}</span><b class="${dp >= 0 ? 'up' : 'down'}">${dp >= 0 ? '+' : ''}${fmt(dp)}</b></div>
          ${cur.a.map((a) => `<div class="gd-cmpa">${affText(cur, a)}</div>`).join('')}${uniText(cur) ? `<div class="gd-cmpa">${uniText(cur)}</div>` : ''}</div>`;
      } else if (!eq) html += `<div class="gd-cmp"><div class="gd-cmpr"><span>${sl.name}は空いている</span><b class="up">装備で強化</b></div></div>`;
      // 星工房
      if (forge) {
        const op = (a, label, sub, on, cls = '') => `<button class="gd-op ${cls}" data-op="${a}" ${on ? '' : 'disabled'}><b>${label}</b><small>${sub}</small></button>`;
        const enh = g.enhCost(it);
        const atMax = it.lv >= maxLv(it);
        let ops = '';
        ops += op('enh', '強化 +1', atMax ? '最大Lv' : costText(enh), !atMax && canPay(m, enh));
        ops += op('enh10', '強化 +10', atMax ? '最大Lv' : '連続で強化', !atMax && canPay(m, enh));
        ops += op('enhmax', '強化 MAX', atMax ? '最大Lv' : '素材が尽きるまで', !atMax && canPay(m, enh));
        if ((it.ev || 0) < 2) ops += op('evo', `進化 (${['真', '極'][it.ev || 0]})`, atMax ? costText(evolveCost(it)) : `Lv${maxLv(it)}で可能`, g.canEvolve(it) && canPay(m, evolveCost(it)), 'gold');
        else if (!it.aw) ops += op('awk', '覚醒', GRAR[it.r].i < 3 ? '英雄以上のみ' : atMax ? costText(awakenCost(it)) : `Lv${maxLv(it)}で可能`, g.canAwaken(it) && canPay(m, awakenCost(it)), 'gold');
        const nx = g.promoteTo(it);
        if (nx) ops += op('pro', `昇格 → ${GRAR[nx].name}`, atMax ? costText(promoteCost(it)) : `Lv${maxLv(it)}で可能`, g.canPromote(it) && canPay(m, promoteCost(it)), 'pro');
        if (it.a.length) ops += op('rer', '再抽選', `${costText(rerollCost(it))}${it.a.some((a) => a[3]) ? ' (固定あり)' : ''}`, !it.a.every((a) => a[3]) && canPay(m, rerollCost(it)));
        const to = g.reforgeTarget();
        ops += op('ref', `再鍛造 → 装備Lv${fmt(to)}`, to > it.il ? costText(reforgeCost(it, to)) : '最高深度と同じ', g.canReforge(it) && canPay(m, reforgeCost(it, to)));
        html += `<div class="sec-title" style="margin-top:12px">${icon('hammer')}星工房 <small>失敗はありません</small></div>${this.matsBar()}<div class="gd-ops">${ops}</div>`;
        if (!g.canLockAff() && it.a.length) html += '<p class="gd-note">研究「追加能力の固定」で、再抽選のとき能力を固定できるようになる。</p>';
      }
      const sv = salvageValue(it);
      html += `<p class="gd-note">分解すると 星屑${fmt(Math.round(sv.dust * (1 + 0.25 * labLv(m, 'fg_salv'))))}${sv.prism ? `・光晶${sv.prism}` : ''}</p>`;
      body.innerHTML = html;
      // 操作
      body.querySelectorAll('[data-lock]').forEach((x) => x.addEventListener('click', () => { g.toggleAffLock(it, +x.dataset.lock); this.app.sound.ui(); changed(); }));
      body.querySelectorAll('[data-pol]').forEach((x) => x.addEventListener('click', () => { if (g.polish(it, +x.dataset.pol)) { this.app.sound.buy(false); changed(); } else this.app.sound.denied(); }));
      body.querySelectorAll('[data-tag]').forEach((x) => x.addEventListener('click', () => { if (g.retag(it, +x.dataset.tag)) { this.app.sound.buy(false); changed(); } else this.app.sound.denied(); }));
      body.querySelectorAll('[data-op]').forEach((x) => x.addEventListener('click', async () => {
        const opn = x.dataset.op;
        let ok = false;
        if (opn === 'enh') ok = g.enhance(it, 1) > 0;
        else if (opn === 'enh10') ok = g.enhance(it, 10) > 0;
        else if (opn === 'enhmax') ok = g.enhance(it, 999) > 0;
        else if (opn === 'evo') { ok = g.evolve(it); if (ok) this.banner(itemName(it), '装備が進化した', 'gold', 1500); }
        else if (opn === 'awk') { ok = g.awaken(it); if (ok) this.banner(itemName(it), '装備が覚醒した', 'gold', 1800); }
        else if (opn === 'pro') {
          if (!(await this.confirm(`${esc(itemName(it))} を ${GRAR[g.promoteTo(it)].name} に昇格しますか？<br><small>${costText(promoteCost(it))}・追加能力の枠が増える</small>`, '昇格する'))) return;
          ok = g.promote(it); if (ok) this.banner(itemName(it), `${GRAR[it.r].name}に昇格`, 'gold', 1500);
        } else if (opn === 'rer') ok = g.reroll(it);
        else if (opn === 'ref') ok = g.reforge(it);
        if (ok) { this.app.sound.buy(opn === 'evo' || opn === 'awk' || opn === 'pro'); changed(); } else this.app.sound.denied();
      }));
      // 下部のボタン
      const [bEq, bLock, bFav, bSalv] = api.buttons;
      bEq.querySelector('span').textContent = eq ? '外す' : '装備する';
      bEq.classList.toggle('primary', !eq);
      bLock.querySelector('span').textContent = it.k ? 'ロック中' : 'ロック';
      bLock.classList.toggle('on', !!it.k);
      bFav.querySelector('span').textContent = it.f ? '♥' : '♡';
      bSalv.classList.toggle('disabled', !!(it.k || eq));
    };
    api = this.modal({ cls: 'full gd-modal', title: '装備の詳細', body, closeBtn: true, foot: [
      { text: '装備する', cls: 'primary', fn: () => { if (g.isEquipped(it)) g.unequip(GEAR_MAP[it.b].slot); else g.equipItem(it); changed(); } },
      { text: 'ロック', icon: 'lock', fn: () => { it.k = it.k ? 0 : 1; changed(); } },
      { text: '♡', fn: () => { it.f = it.f ? 0 : 1; changed(); } },
      { text: '分解', icon: 'trash', fn: async () => {
        if (it.k || g.isEquipped(it)) { this.app.sound.denied(); return; }
        const R = GRAR[it.r];
        if (R.i >= 3 && !(await this.confirm(`${R.name}の「${esc(itemName(it))}」を分解しますか？`, '分解する'))) return;
        const v = g.salvageOne(it);
        if (v) { this.toast('分解しました', `星屑+${fmt(v.dust)}${v.prism ? ` ・ 光晶+${v.prism}` : ''}`, 'dust', 'info', 1500); this.app.save(); if (onChange) onChange(); api.close(); }
      } },
    ] });
    api.el.querySelector('.sheet-foot').classList.add('gd-foot');
    render();
  },

  // ───────── 一括分解 ─────────
  showBulkSalvage(onDone) {
    const g = this.g, m = g.meta;
    let maxR = 1, keepNew = true, keepSet = true;
    const body = h('<div class="bs"></div>');
    const eq = () => new Set(Object.values(m.gear.eq));
    const pred = (it) => GRAR[it.r].i <= maxR && !(keepSet && GEAR_MAP[it.b].set) && !(keepNew && it.n);
    const preview = () => {
      const e = eq();
      let n = 0, dust = 0, prism = 0;
      for (const it of m.gear.inv) {
        if (it.k || it.f || e.has(it.u) || !pred(it)) continue;
        const v = salvageValue(it);
        n++; dust += Math.round(v.dust * (1 + 0.25 * labLv(m, 'fg_salv'))); prism += v.prism;
      }
      return { n, dust, prism };
    };
    const render = () => {
      const p = preview();
      body.innerHTML = `<p class="bs-p">ロック・お気に入り・装備中の装備は分解されません。</p>
        <div class="set-row col"><label>このレア度以下を分解</label><div class="seg bs-r">${GR_ORDER.slice(0, 6).map((k, i) => `<button data-v="${i}" class="${maxR === i ? 'active' : ''}" style="color:${GRAR[k].color}">${GRAR[k].name}</button>`).join('')}</div></div>
        <div class="set-row"><label>セット装備は残す</label><button class="toggle ${keepSet ? 'on' : ''}" data-k="set"></button></div>
        <div class="set-row"><label>未確認(NEW)の装備は残す</label><button class="toggle ${keepNew ? 'on' : ''}" data-k="new"></button></div>
        <div class="bs-sum"><b>${p.n}</b>個 → 星屑 <b>${fmt(p.dust)}</b>${p.prism ? ` ・ 光晶 <b>${p.prism}</b>` : ''}</div>`;
      body.querySelectorAll('.bs-r button').forEach((b) => b.addEventListener('click', () => { maxR = +b.dataset.v; this.app.sound.ui(); render(); }));
      body.querySelectorAll('.toggle').forEach((b) => b.addEventListener('click', () => { if (b.dataset.k === 'set') keepSet = !keepSet; else keepNew = !keepNew; this.app.sound.ui(); render(); }));
      api.buttons[1].classList.toggle('disabled', !p.n);
    };
    const api = this.modal({ cls: 'center', title: '一括分解', body, foot: [
      { text: '閉じる', close: true },
      { text: '分解する', cls: 'danger', icon: 'trash', fn: async () => {
        const p = preview();
        if (!p.n) return;
        if (maxR >= 3 && !(await this.confirm(`${GRAR[GR_ORDER[maxR]].name}以下の装備 ${p.n}個を分解しますか？`, '分解する'))) return;
        const r = g.salvageMany(pred);
        this.toast(`${r.n}個を分解`, `星屑+${fmt(r.dust)}${r.prism ? ` ・ 光晶+${r.prism}` : ''}`, 'dust', 'info', 2000);
        this.app.sound.buy(true); this.app.save();
        if (onDone) onDone();
        render();
      } },
    ] });
    render();
  },

  // ───────── ビルドプリセット ─────────
  showPresets(onDone) {
    const g = this.g, m = g.meta;
    const body = h('<div class="ps"></div>');
    const render = () => {
      const n = g.presetSlots();
      let html = '<p class="bs-p">装備・衛星の編成・必殺技 (と出撃前の宙域・契約) をまとめて記録し、ワンタップで切り替えられる。</p>';
      for (let i = 0; i < n; i++) {
        const p = m.presets[i];
        html += `<div class="ps-row"><div class="ps-main"><b>${p ? esc(p.name) : `空きスロット ${i + 1}`}</b>
          ${p ? `<small>装備${Object.keys(p.eq || {}).length} ・ 衛星${(p.form || []).length} ・ 必殺技${(p.arts || []).length}${p.area && AREA_MAP[p.area] ? ' ・ ' + AREA_MAP[p.area].name : ''}</small>` : '<small>今の構成を記録できる</small>'}</div>
          <button class="btn ghost" data-s="${i}">記録</button>${p ? `<button class="btn primary" data-l="${i}">呼び出す</button>` : ''}</div>`;
      }
      if (!labLv(m, 'au_preset')) html += '<p class="gd-note">研究「ビルド記録」で枠を増やせる。</p>';
      body.innerHTML = html;
      body.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', async () => {
        const i = +b.dataset.s;
        if (m.presets[i] && !(await this.confirm('このスロットを今の構成で上書きしますか？', '上書き'))) return;
        g.savePreset(i, `ビルド${i + 1}`);
        this.app.sound.buy(false); this.app.save(); render();
      }));
      body.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => {
        g.loadPreset(+b.dataset.l);
        this.app.sound.buy(true); this.app.save();
        this.toast('ビルドを呼び出した', m.presets[+b.dataset.l].name, 'preset', 'info', 1500);
        if (onDone) onDone();
        render();
      }));
    };
    this.modal({ cls: 'center', title: 'ビルドプリセット', body, foot: [{ text: '閉じる', close: true }] });
    render();
  },

  // ───────── 星工房 (製造・合成) ─────────
  renderForgeTab(body, rerender) {
    const g = this.g, m = g.meta;
    const areas = g.craftAreas();
    let html = `<p class="bs-p">装備の強化・進化・覚醒・昇格・再抽選・研磨・再鍛造は、所持品から装備を選んで行う。ここでは新しい装備の製造と素材の合成ができる。</p>
      <div class="sec-title">${icon('hammer')}製造 <small>装備Lv${fmt(Math.max(1, m.best))} (最高深度) の装備を作る</small></div>
      <div class="fg-craft">${SLOTS.map((s) => { const c = g.craftCostFor('normal'); return `<button class="gd-op" data-c="${s.id}" ${canPay(m, c) ? '' : 'disabled'}><b>${icon(s.icon)}${s.name}</b><small>${costText(c)}</small></button>`; }).join('')}</div>`;
    if (labLv(m, 'fg_area')) {
      html += `<div class="sec-title" style="margin-top:12px">${icon('map')}宙域レシピ <small>踏破した宙域の限定装備 (英雄以上)</small></div>`;
      html += areas.length ? `<div class="fg-craft">${areas.map((a) => { const c = g.craftCostFor('area', a); return `<button class="gd-op gold" data-ca="${a}" ${canPay(m, c) ? '' : 'disabled'}><b>${AREA_MAP[a].name}</b><small>${costText(c)}</small></button>`; }).join('')}</div>` : '<div class="empty-note">宙域を踏破すると、その宙域のレシピが使える</div>';
    } else if (sysOn(m, 'lab')) html += '<p class="gd-note">研究「宙域レシピ」で宙域限定装備を製造できるようになる。</p>';
    html += `<div class="sec-title" style="margin-top:12px">${icon('reroll')}素材の合成</div><div class="fg-syn">`;
    for (const s of SYNTH) {
      const need = g.synthNeed(s.id);
      if (s.area) {
        const owned = Object.entries(AREA_MAT).filter(([, k]) => (m.mats[k] || 0) >= need);
        html += `<div class="fg-sr"><span>${s.d}<small>宙域素材${need} → 光晶3</small></span><div class="fg-sb">${owned.length ? owned.slice(0, 6).map(([a, k]) => `<button class="btn ghost" data-sa="${a}">${MATS[k].name}</button>`).join('') : '<small class="dim">足りる素材がありません</small>'}</div></div>`;
      } else {
        const fromK = Object.keys(s.from)[0], toK = Object.keys(s.to)[0];
        const can = Math.floor((m.mats[fromK] || 0) / need);
        html += `<div class="fg-sr"><span>${s.d}<small>${MATS[fromK].name}${need} → ${MATS[toK].name}${s.to[toK]}</small></span><div class="fg-sb">
          <button class="btn ghost" data-s="${s.id}" data-n="1" ${can >= 1 ? '' : 'disabled'}>×1</button>
          <button class="btn ghost" data-s="${s.id}" data-n="10" ${can >= 10 ? '' : 'disabled'}>×10</button>
          <button class="btn ghost" data-s="${s.id}" data-n="${Math.max(1, can)}" ${can >= 1 ? '' : 'disabled'}>全部(${can})</button></div></div>`;
      }
    }
    html += '</div>';
    body.innerHTML = html;
    body.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => {
      const it = g.craft('normal', b.dataset.c);
      if (!it) { this.app.sound.denied(); return; }
      this.app.sound.buy(true); this.app.save(); rerender();
      if (g.findItem(it.u)) this.showItem(it, rerender);
    }));
    body.querySelectorAll('[data-ca]').forEach((b) => b.addEventListener('click', () => {
      const it = g.craft('area', null, b.dataset.ca);
      if (!it) { this.app.sound.denied(); return; }
      this.app.sound.rareGet(5); this.app.save(); rerender();
      if (g.findItem(it.u)) this.showItem(it, rerender);
    }));
    body.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', () => {
      const k = g.synth(b.dataset.s, +b.dataset.n);
      if (k) { this.app.sound.buy(false); this.app.save(); rerender(); } else this.app.sound.denied();
    }));
    body.querySelectorAll('[data-sa]').forEach((b) => b.addEventListener('click', () => {
      const k = g.synth('area2p', 1, b.dataset.sa);
      if (k) { this.app.sound.buy(false); this.app.save(); rerender(); } else this.app.sound.denied();
    }));
  },

  // ───────── 素材 ─────────
  renderMatsTab(body) {
    const m = this.g.meta;
    const keys = Object.keys(MATS).filter((k) => (m.mats[k] || 0) > 0 || !MATS[k].area || (MATS[k].area && (m.area.clr[MATS[k].area] || m.area.best[MATS[k].area])));
    body.innerHTML = `<div class="mt-list">${keys.map((k) => { const d = MATS[k]; return `<div class="mt-row" style="--mc:${d.color}"><span class="mt-ico">${icon(d.icon)}</span><div><b>${d.name}</b><small>${d.d}</small></div><em>${fmt(m.mats[k] || 0)}</em></div>`; }).join('')}</div>
      <p class="gd-note">素材はどのリセットでも失われない。</p>`;
  },
};

