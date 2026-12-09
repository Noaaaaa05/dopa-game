// 衛星の編成・必殺技の装備・戦闘中の必殺技ボタン (UI に混ぜ込む)
import { GRAR } from './gear.js';
import {
  SATS, SAT_MAP, SAT_TYPES, SAT_ORDER, HIDDEN_SATS, satK, satDesc, satMaxLv, satEvoCost,
  ARTS, ART_MAP, HIDDEN_ARTS, ART_MAX, ART_CONDS, artPow, artCd, artLvCost, artEvoCost, artSlotCount,
} from './sats.js';
import { AREA_MAP, BOSS_KINDS } from './world.js';
import { labLv } from './lab.js';
import { sysOn } from './unlock.js';
import { fmt } from './util.js';
import { icon } from './icons.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const $ = (id) => document.getElementById(id);

/** 入手元の説明 */
export function srcText(src) {
  if (!src) return 'ボス・強敵・特殊ボスから';
  if (src === 'start') return '最初から';
  if (src === 'h') return '隠し';
  if (src === 'raid') return 'レイドボスから';
  if (src === 'sp') return '特殊ボスから';
  if (src[0] === 'L') return ['', '転生', '覚醒', '超越', '次元昇華', '創世'][+src[1]] + '以降に出現';
  if (src.startsWith('d:')) return `深度${src.slice(2)}に到達`;
  if (src.startsWith('a:')) return `${AREA_MAP[src.slice(2)] ? AREA_MAP[src.slice(2)].name : '宙域'}で入手`;
  if (src.startsWith('b:')) return `${BOSS_KINDS[src.slice(2)] ? BOSS_KINDS[src.slice(2)].name : '特殊ボス'}を初めて倒す`;
  return '';
}

export const SatUI = {
  // ───────── 衛星の編成 ─────────
  showSats() {
    const g = this.g, m = g.meta;
    if (!sysOn(m, 'sats')) return;
    g.grantStarters();
    const release = this.holdPause();
    let typeF = 'all';
    const body = h('<div class="st"></div>');
    const api = this.modal({ cls: 'full st-modal', head: '<h2>衛星の編成</h2><div class="gr-mats"></div>', body, closeBtn: true, onClose: () => { release(); this.app.save(); this.updateTitle(); } });
    const render = () => {
      if (api.closed) return;
      api.el.querySelector('.gr-mats').innerHTML = this.matsBar(['dust', 'prism']);
      const cap = g.satFormCap();
      const form = m.sats.form.filter((id) => m.sats.own[id]);
      // 軌道図
      let orbit = '';
      for (let i = 0; i < cap; i++) {
        const a = (-90 + (360 / cap) * i) * Math.PI / 180;
        const x = 50 + 38 * Math.cos(a), y = 50 + 30 * Math.sin(a);
        const id = form[i];
        const def = id && SAT_MAP[id];
        orbit += `<button class="so-slot ${def ? 'on' : ''}" data-rm="${id || ''}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--tc:${def ? SAT_TYPES[def.type].color : 'rgba(255,255,255,.2)'}">${def ? icon(SAT_TYPES[def.type].icon) : '+'}</button>`;
      }
      const owned = SATS.filter((s) => m.sats.own[s.id]);
      const list = owned.filter((s) => typeF === 'all' || s.type === typeF);
      list.sort((a, b) => (form.includes(b.id) ? 1 : 0) - (form.includes(a.id) ? 1 : 0) || GRAR[b.r].i - GRAR[a.r].i);
      const types = SAT_ORDER.filter((t) => owned.some((s) => s.type === t));
      let html = `<div class="so"><div class="so-ring"></div><div class="so-core">${icon('orbit')}<small>編成</small><b>${form.length}/${cap}</b></div>${orbit}</div>`;
      if (form.length) html += `<div class="so-names">${form.map((id) => `<span style="--tc:${SAT_TYPES[SAT_MAP[id].type].color}">${SAT_MAP[id].name}</span>`).join('')}</div>`;
      if (labLv(m, 'au_sat')) html += `<div class="set-row"><label>自動整備<small>星屑が余ったら編成中の衛星を自動で強化</small></label><button class="toggle ${m.sats.auto ? 'on' : ''}" data-a="auto"></button></div>`;
      html += `<div class="sec-title" style="margin-top:10px">所持している衛星 <small>${owned.length} / ${SATS.length}種</small></div>`;
      html += `<div class="cx-filter">${[['all', '全て']].concat(types.map((t) => [t, SAT_TYPES[t].name])).map(([k, t]) => `<button data-f="${k}" class="${typeF === k ? 'active' : ''}" style="${SAT_TYPES[k] ? `--rc:${SAT_TYPES[k].color}` : ''}">${t}</button>`).join('')}</div>`;
      html += '<div class="sl">';
      for (const s of list) {
        const o = m.sats.own[s.id], T = SAT_TYPES[s.type], R = GRAR[s.r];
        const inF = form.includes(s.id);
        const mx = o.lv >= satMaxLv(s);
        const c = g.satCost(s, o);
        const canLv = !mx && (m.mats.dust || 0) >= c.dust && (!c.shard || (o.sh || 0) >= c.shard);
        const ec = satEvoCost(s, o);
        html += `<div class="sl-row ${inF ? 'in' : ''}" style="--tc:${T.color};--rc:${R.color}">
          <span class="sl-ico">${icon(T.icon)}</span>
          <div class="sl-main"><b>${'★'.repeat(o.ev || 0)}${s.name}</b><small>${R.name} ・ ${T.name} ・ Lv${o.lv}/${satMaxLv(s)} ・ 欠片${o.sh || 0}</small>
            <p>威力×${satK(s, o).toFixed(1)} ・ ${s.cd}秒ごと ・ ${satDesc(s, o)}</p></div>
          <div class="sl-btns">
            <button class="btn ${inF ? 'ghost' : 'primary'} sl-b" data-t="${s.id}">${inF ? '外す' : '編成'}</button>
            ${mx ? ((o.ev || 0) < 2 ? `<button class="btn gold sl-b" data-e="${s.id}" ${(o.sh || 0) >= ec.shard && (m.mats.prism || 0) >= ec.prism ? '' : 'disabled'}><span>進化</span><small>欠片${ec.shard}・光晶${ec.prism}</small></button>` : '<span class="sl-max">最大</span>')
              : `<button class="btn ghost sl-b" data-l="${s.id}" ${canLv ? '' : 'disabled'}><span>強化</span><small>星屑${fmt(c.dust)}${c.shard ? '・欠片1' : ''}</small></button>`}
          </div></div>`;
      }
      html += '</div>';
      const unk = SATS.filter((s) => !m.sats.own[s.id]);
      if (unk.length) html += `<p class="gd-note">未入手の衛星 ${unk.length}種。ボス・特殊ボス・宙域の初踏破・レイドから手に入る。同じ衛星を再び入手すると「欠片」になり、強化と進化に使う。${HIDDEN_SATS ? '図鑑で入手のヒントを確認できる。' : ''}</p>`;
      body.innerHTML = html;
      body.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.rm;
        if (!id) { this.toast('衛星を選んで「編成」', '下の一覧から選ぶ', 'sat', 'info', 1400); return; }
        g.toggleSat(id); this.app.sound.ui(); render();
      }));
      body.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
        if (!g.toggleSat(b.dataset.t)) { this.app.sound.denied(); this.toast('編成枠がいっぱい', '外してから入れ替える', 'sat', 'info', 1400); return; }
        this.app.sound.ui(); render();
      }));
      body.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => { if (g.satLevelUp(b.dataset.l)) { this.app.sound.buy(false); render(); } else this.app.sound.denied(); }));
      body.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => {
        if (g.satEvolve(b.dataset.e)) { this.app.sound.rareGet(5); this.banner(SAT_MAP[b.dataset.e].name, '衛星が進化した', 'gold', 1500); render(); } else this.app.sound.denied();
      }));
      body.querySelectorAll('.cx-filter button').forEach((b) => b.addEventListener('click', () => { typeF = b.dataset.f; this.app.sound.ui(); render(); }));
      const at = body.querySelector('[data-a=auto]');
      if (at) at.addEventListener('click', () => { m.sats.auto = !m.sats.auto; this.app.sound.ui(); render(); });
    };
    render();
  },

  // ───────── 必殺技 ─────────
  showArts() {
    const g = this.g, m = g.meta;
    if (!sysOn(m, 'arts')) return;
    g.grantStarters();
    const release = this.holdPause();
    const body = h('<div class="ar"></div>');
    const api = this.modal({ cls: 'full ar-modal', head: '<h2>必殺技</h2><div class="gr-mats"></div>', body, closeBtn: true, onClose: () => { release(); this.app.save(); this.buildArtBar(); } });
    const render = () => {
      if (api.closed) return;
      api.el.querySelector('.gr-mats').innerHTML = this.matsBar(['dust', 'prism', 'awk']);
      const cap = artSlotCount(m);
      const eq = g.equippedArts();
      const auto = labLv(m, 'au_art') > 0;
      let html = `<div class="ar-slots">${Array.from({ length: cap }, (_, i) => {
        const d = ART_MAP[eq[i]];
        return `<button class="ar-slot ${d ? 'on' : ''}" data-rm="${d ? d.id : ''}" style="--ac:${d ? d.color : 'rgba(255,255,255,.2)'}">${d ? icon(d.icon) : '+'}<small>${d ? d.name : '空き'}</small></button>`;
      }).join('')}</div>
      <p class="bs-p">装備した必殺技は戦闘画面の下のボタンで発動できる。ボス戦ではボスの能力 (時間耐性・割合耐性・封印) に注意。${auto ? '<br>自動発動: 即時=使えるようになったらすぐ / ボス戦=ボス戦の間 / 残り半分=ボスの制限時間が半分を切ったら / 特殊ボス=特殊ボス戦の間。' : '研究「自動詠唱」で条件付きの自動発動が使える。'}</p>`;
      html += '<div class="sl">';
      const S = g.S;
      for (const d of ARTS) {
        const o = m.arts.own[d.id];
        if (!o) continue;
        const on = eq.includes(d.id);
        const mx = o.lv >= ART_MAX;
        const lc = artLvCost(o), ec = artEvoCost();
        const cond = m.arts.cond[d.id] || 'off';
        html += `<div class="sl-row ${on ? 'in' : ''}" style="--tc:${d.color};--rc:${d.color}">
          <span class="sl-ico">${icon(d.icon)}</span>
          <div class="sl-main"><b>${o.ev ? '極・' : ''}${d.name}</b><small>Lv${o.lv}/${ART_MAX} ・ クールタイム${Math.round(artCd(d, o, S))}秒${d.once ? ' ・ ボス1体に1回' : ''}</small>
            <p>${d.d(artPow(o, null))}</p>
          </div>
          <div class="sl-btns">
            <button class="btn ${on ? 'ghost' : 'primary'} sl-b" data-t="${d.id}">${on ? '外す' : '装備'}</button>
            ${mx ? (o.ev ? '<span class="sl-max">最大</span>' : `<button class="btn gold sl-b" data-e="${d.id}" ${g.hasMat('awk', ec.awk) && g.hasMat('prism', ec.prism) ? '' : 'disabled'}><span>進化</span><small>覚醒石${ec.awk}・光晶${ec.prism}</small></button>`)
              : `<button class="btn ghost sl-b" data-l="${d.id}" ${g.hasMat('dust', lc.dust) && g.hasMat('prism', lc.prism) ? '' : 'disabled'}><span>強化</span><small>星屑${fmt(lc.dust)}・光晶${lc.prism}</small></button>`}
          </div>
          ${auto && on ? `<div class="ar-auto"><small>自動発動</small><div class="seg ar-cond" data-c="${d.id}">${ART_CONDS.map(([k, t]) => `<button data-v="${k}" class="${cond === k ? 'active' : ''}">${t}</button>`).join('')}</div></div>` : ''}</div>`;
      }
      html += '</div>';
      const unk = ARTS.filter((d) => !m.arts.own[d.id]);
      if (unk.length) {
        html += `<div class="sec-title" style="margin-top:12px">未習得 <small>${unk.length}種</small></div><div class="ar-unk">`;
        html += unk.map((d) => `<div class="ar-u">${icon('lock')}<span>${d.src === 'h' ? '？？？' : d.name}<small>${d.src === 'h' ? (HIDDEN_ARTS[d.id] ? HIDDEN_ARTS[d.id].hint : '隠し') : srcText(d.src)}</small></span></div>`).join('');
        html += '</div>';
      }
      body.innerHTML = html;
      body.querySelectorAll('[data-rm]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.rm) { g.toggleArt(b.dataset.rm); this.app.sound.ui(); render(); } }));
      body.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
        if (!g.toggleArt(b.dataset.t)) { this.app.sound.denied(); this.toast('必殺技の枠がいっぱい', '外してから入れ替える', 'sparkle', 'info', 1400); return; }
        this.app.sound.ui(); render();
      }));
      body.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => { if (g.artLevelUp(b.dataset.l)) { this.app.sound.buy(false); render(); } else this.app.sound.denied(); }));
      body.querySelectorAll('[data-e]').forEach((b) => b.addEventListener('click', () => {
        if (g.artEvolve(b.dataset.e)) { this.app.sound.rareGet(5); this.banner(ART_MAP[b.dataset.e].name, '必殺技が極まった', 'gold', 1500); render(); } else this.app.sound.denied();
      }));
      body.querySelectorAll('.ar-cond').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        m.arts.cond[sg.dataset.c] = b.dataset.v; this.app.sound.ui(); render();
      })));
    };
    render();
  },

  // ───────── 戦闘中の必殺技ボタン ─────────
  buildArtBar() {
    const bar = $('art-bar');
    if (!bar) return;
    const g = this.g;
    const ids = g.run && sysOn(g.meta, 'arts') ? g.equippedArts() : [];
    const key = ids.join(',');
    if (this.cache.artBar === key) return;
    this.cache.artBar = key;
    bar.innerHTML = ids.map((id) => { const d = ART_MAP[id]; return `<button class="art-btn" data-id="${id}" style="--ac:${d.color}" aria-label="${d.name}"><span class="art-cd"></span>${icon(d.icon)}<em></em></button>`; }).join('');
    bar.hidden = !ids.length;
    bar.querySelectorAll('.art-btn').forEach((b) => b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation();
      if (this.app.paused) return;
      const id = b.dataset.id;
      if (g.castArt(id)) { this.app.sound.skill(true); if (this.app.settings.haptic) navigator.vibrate && navigator.vibrate(15); }
      else {
        this.app.sound.denied();
        const r = g.run;
        if (r && r.sealT > 0) this.toast('封印されている', 'ボスの封印が解けるまで使えない', 'seal', 'info', 1200);
      }
    }));
    this.artEls = [...bar.querySelectorAll('.art-btn')];
  },
  updateArtBar() {
    const g = this.g, r = g.run;
    if (!r || !this.artEls || !this.artEls.length) return;
    const sealed = r.sealT > 0;
    for (const b of this.artEls) {
      const id = b.dataset.id, d = ART_MAP[id], o = g.meta.arts.own[id];
      if (!d || !o) continue;
      const left = r.artCd[id] || 0;
      const tot = artCd(d, o, g.S);
      const p = left > 0 ? Math.min(1, left / tot) : 0;
      const usedOnce = d.once && r.enemy && r.enemy.once && r.enemy.once[id];
      const st = `${p.toFixed(3)}|${sealed}|${usedOnce}|${Math.ceil(left)}`;
      if (b._st === st) continue;
      b._st = st;
      b.style.setProperty('--p', p);
      b.classList.toggle('ready', p === 0 && !sealed && !usedOnce);
      b.classList.toggle('sealed', sealed);
      b.querySelector('em').textContent = left > 0 ? Math.ceil(left) : usedOnce ? '済' : '';
    }
  },
};
