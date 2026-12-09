// 図鑑の拡張 (装備・衛星・必殺技・ボス・宙域・敵・隠し要素)・実績 (分類)・称号とプロフィール・詳細な能力・機能の解放案内
import { ACHIEVEMENTS, CORE_MAP, TAGS, TAG_ORDER, TIER_NAMES } from './data.js';
import { BASES, GEAR_MAP, GRAR, GR_ORDER, SLOTS, SLOT_MAP, UNI, HIDDEN_GEAR, GSET_MAP, MATS, power, itemName } from './gear.js';
import { SATS, SAT_TYPES, HIDDEN_SATS, ARTS, HIDDEN_ARTS } from './sats.js';
import { AREAS, AREA_MAP, SPB, BOSS_KINDS, PACT_MAP, pactHeat, areaUnlocked } from './world.js';
import { TITLES, TITLE_MAP, FRAMES, COMBOS, ownedTitles, ACH_CATS } from './feats.js';
import { SYS, sysOn } from './unlock.js';
import { labLv } from './lab.js';
import { LAYERS } from './layers.js';
import { fmt, fmtTime, fmtMulLog } from './util.js';
import { icon } from './icons.js';
import { srcText } from './ui-sats.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const MX = (l) => '×' + fmtMulLog(l);

export const RecordUI = {
  // ───────── 図鑑の追加タブ ─────────
  codexTabs() {
    const m = this.g.meta;
    const t = [];
    if (sysOn(m, 'gear')) t.push(['gear', '装備']);
    if (sysOn(m, 'sats')) t.push(['sat', '衛星']);
    if (sysOn(m, 'arts')) t.push(['art', '必殺技']);
    if (Object.keys(m.dex.boss).length || m.best >= 80) t.push(['boss', 'ボス']);
    if (sysOn(m, 'map')) t.push(['area', '宙域']);
    if (Object.keys(m.dex.en).length) t.push(['enemy', '敵']);
    t.push(['hid', '隠し要素']);
    return t;
  },
  renderCodexV3(tab, body, st) {
    const g = this.g, m = g.meta;
    let html = '';
    if (tab === 'gear') {
      const f = st.gslot || 'all';
      const known = Object.keys(m.gear.codex).length;
      html += `<div class="cx-p">発見 <b>${known}</b> / ${BASES.length} ・ 1種につき全ダメージ×1.02 (累積)</div>`;
      html += `<div class="cx-filter">${[['all', '全て']].concat(SLOTS.map((s) => [s.id, s.name])).map(([k, t]) => `<button data-gs="${k}" class="${f === k ? 'active' : ''}">${t}</button>`).join('')}</div><div class="cx-grid">`;
      for (const b of BASES) {
        if (f !== 'all' && b.slot !== f) continue;
        const k = m.gear.codex[b.id];
        const sl = SLOT_MAP[b.slot];
        if (k === undefined) {
          const hint = b.src === 'h' ? '隠し装備' : srcText(b.src);
          html += `<button class="cx-cell unk" data-g="${b.id}" style="--rc:${GRAR[b.r].color}"><span class="cx-ico">${icon(b.src === 'h' ? 'eye' : 'lock')}</span><b>？？？</b><small>${hint}</small></button>`;
        } else {
          const R = GRAR[GR_ORDER[k]] || GRAR[b.r];
          html += `<button class="cx-cell" data-g="${b.id}" style="--rc:${R.color};--tc:${R.color}"><span class="cx-ico">${icon(sl.icon)}</span><b>${b.name}</b><small>${sl.name} ・ 最高${R.name}</small>${b.set ? `<i class="cx-st" style="color:${GSET_MAP[b.set].color}">${GSET_MAP[b.set].name}</i>` : ''}</button>`;
        }
      }
      html += '</div>';
    } else if (tab === 'sat') {
      html += `<div class="cx-p">所持 <b>${Object.keys(m.sats.own).length}</b> / ${SATS.length} ・ 1機につき衛星DPS×1.03 (累積)</div><div class="cx-grid">`;
      for (const s of SATS) {
        const o = m.sats.own[s.id], T = SAT_TYPES[s.type];
        if (!o) html += `<button class="cx-cell unk" data-s="${s.id}" style="--rc:${GRAR[s.r].color}"><span class="cx-ico">${icon(s.src === 'h' ? 'eye' : 'lock')}</span><b>？？？</b><small>${s.src === 'h' ? '隠し衛星' : `${T.name} ・ ${srcText(s.src)}`}</small></button>`;
        else html += `<button class="cx-cell" style="--rc:${GRAR[s.r].color};--tc:${T.color}"><span class="cx-ico">${icon(T.icon)}</span><b>${'★'.repeat(o.ev || 0)}${s.name}</b><small>${T.name} ・ Lv${o.lv}</small></button>`;
      }
      html += '</div>';
    } else if (tab === 'art') {
      html += `<div class="cx-p">習得 <b>${Object.keys(m.arts.own).length}</b> / ${ARTS.length} ・ 使用回数 ${fmt(m.life.artUse || 0)}</div><div class="cx-grid">`;
      for (const a of ARTS) {
        const o = m.arts.own[a.id];
        if (!o) html += `<button class="cx-cell unk" data-a="${a.id}"><span class="cx-ico">${icon(a.src === 'h' ? 'eye' : 'lock')}</span><b>？？？</b><small>${a.src === 'h' ? '隠し必殺技' : srcText(a.src)}</small></button>`;
        else html += `<button class="cx-cell" style="--rc:${a.color};--tc:${a.color}"><span class="cx-ico">${icon(a.icon)}</span><b>${o.ev ? '極・' : ''}${a.name}</b><small>Lv${o.lv} ・ ${a.cd}秒</small></button>`;
      }
      html += '</div>';
    } else if (tab === 'boss') {
      html += `<div class="cx-p">撃破した特殊ボス <b>${Object.keys(m.dex.boss).length}</b> / ${SPB.length} ・ 1種につき全ダメージ×1.05 (累積)</div>`;
      for (const kind of Object.keys(BOSS_KINDS)) {
        const list = SPB.filter((b) => b.kind === kind);
        if (!list.length) continue;
        const K = BOSS_KINDS[kind];
        html += `<div class="sec-title" style="margin-top:10px;color:${K.color}">${K.name} <small>${list.filter((b) => m.dex.boss[b.id]).length}/${list.length}</small></div><div class="bx-list">`;
        for (const b of list) {
          const d = m.dex.boss[b.id];
          if (!d) {
            const hint = b.hint || (b.area ? `${AREA_MAP[b.area].name}の深度50ごと・踏破深度` : b.depth ? `原初宇宙の深度${b.depth}` : b.layer ? `${LAYERS[b.layer].name}の解放深度 (${LAYERS[b.layer].T})` : b.minD ? `深度${b.minD}以降のボスとまれに入れ替わる${b.pc ? ` (${LAYERS[b.pc].name}後)` : ''}` : '');
            html += `<div class="bx unk"><span class="bx-i">${icon(kind === 'hidden' ? 'eye' : 'lock')}</span><div><b>？？？</b><small>${hint}</small></div></div>`;
          } else {
            html += `<div class="bx" style="--kc:${K.color}"><span class="bx-i">${icon('skull')}</span><div><b>${b.name}</b><small>撃破${d.k} ・ 最速${d.t ? d.t + '秒' : '—'}</small><div class="ab-list sm">${Object.keys(b.ab).map((k) => `<span class="ab-chip">${k}</span>`).join('')}</div></div></div>`;
          }
        }
        html += '</div>';
      }
      html += `<div class="sec-title" style="margin-top:10px">記録</div><div class="stat-table"><div class="k">特殊ボス撃破</div><div class="v">${fmt(m.life.spKills || 0)}</div><div class="k">最速撃破</div><div class="v">${m.life.fastBoss ? m.life.fastBoss + '秒' : '—'}</div><div class="k">ボスラッシュ最高</div><div class="v">${m.arena.rushBest || 0}戦</div><div class="k">無限ボスラッシュ最高</div><div class="v">${m.arena.infBest || 0}戦</div><div class="k">レイド制覇</div><div class="v">${m.life.raidClear || 0} (最高Lv${m.life.raidLvMax || 0})</div></div>`;
      // 抽象的な能力名を読みやすく
      html = html.replace(/<span class="ab-chip">(\w+)<\/span>/g, (_, k) => `<span class="ab-chip">${{ regen: '再生', barrier: '障壁', absorb: '吸収', weak: '弱点', critRes: '会心耐性', tapRes: 'タップ耐性', satRes: '衛星耐性', cap: '被ダメ上限', haste: '加速', summon: '召喚', seal: '封印', forms: '形態変化', timeRes: '時間耐性', pctRes: '割合耐性', mirror: '鏡写し', dream: '夢' }[k] || k}</span>`);
    } else if (tab === 'area') {
      html += '<div class="bx-list">';
      for (const a of AREAS) {
        const vis = !a.hidden || areaUnlocked(m, a) || m.area.clr[a.id];
        if (!vis) { html += `<div class="bx unk"><span class="bx-i">${icon('eye')}</span><div><b>？？？</b><small>星々の夢を見る者だけが辿り着く宙域。流れ星を集め、多くの宙域を踏破すると…</small></div></div>`; continue; }
        html += `<div class="bx" style="--kc:hsl(${a.hue} 90% 65%)"><span class="bx-i">${icon(a.icon)}</span><div><b>${a.name}</b><small>${m.area.clr[a.id] ? `踏破×${m.area.clr[a.id]}` : areaUnlocked(m, a) ? '未踏破' : '未開放'} ・ 最高深度 ${m.area.best[a.id] || 0}${a.mat ? ` ・ ${MATS[a.mat].name}` : ''}</small></div></div>`;
      }
      html += '</div>';
    } else if (tab === 'enemy') {
      const list = Object.entries(m.dex.en).sort((a, b) => b[1] - a[1]);
      html += `<div class="cx-p">出会った敵 <b>${list.length}</b>種</div><div class="en-list">${list.map(([n, k]) => `<div><span>${n}</span><b>${fmt(k)}</b></div>`).join('')}</div>`;
    } else if (tab === 'hid') {
      const H = m.dex.hid;
      const row = (got, name, hint, ico) => `<div class="bx ${got ? '' : 'unk'}" style="--kc:#ff9df0"><span class="bx-i">${icon(got ? ico : 'eye')}</span><div><b>${got ? name : '？？？'}</b><small>${hint}</small></div></div>`;
      html += '<p class="cx-p">隠し要素は条件を満たすと姿を現す。ヒントを頼りに探してみよう。</p><div class="bx-list">';
      for (const id in HIDDEN_GEAR) html += row(H['g:' + id], GEAR_MAP[id] ? GEAR_MAP[id].name : id, HIDDEN_GEAR[id].hint, 'weapon');
      for (const id in HIDDEN_SATS) html += row(H['s:' + id] || m.sats.own[id], SATS.find((s) => s.id === id).name, HIDDEN_SATS[id].hint, 'sat');
      for (const id in HIDDEN_ARTS) html += row(H['a:' + id] || m.arts.own[id], ARTS.find((a) => a.id === id).name, HIDDEN_ARTS[id].hint, 'sparkle');
      for (const b of SPB.filter((x) => x.kind === 'hidden')) html += row(m.dex.boss[b.id], b.name, b.hint, 'skull');
      for (const c of COMBOS) html += row(H['cb:' + c.id], `星辰の共鳴「${c.name}」`, H['cb:' + c.id] ? c.d : '特定の装備・衛星・必殺技を同時に揃えると、隠された共鳴が起きる。', 'sparkle');
      const dr = AREA_MAP.dream;
      html += row(areaUnlocked(m, dr) || m.area.clr.dream, dr.name, '流れ星を300個捕まえ、4つ以上の宙域を踏破すると、夢の入り口が開く。', 'star');
      const hidAch = ACHIEVEMENTS.filter((a) => a.hid);
      html += `</div><div class="cx-p" style="margin-top:10px">隠し実績 <b>${hidAch.filter((a) => m.ach[a.id]).length}</b> / ${hidAch.length}</div>`;
    }
    body.innerHTML = html;
    body.querySelectorAll('[data-gs]').forEach((b) => b.addEventListener('click', () => { st.gslot = b.dataset.gs; this.app.sound.ui(); this.renderCodexV3(tab, body, st); }));
    body.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => {
      const base = GEAR_MAP[b.dataset.g]; if (!base) return;
      this.app.sound.ui();
      const known = m.gear.codex[base.id] !== undefined;
      const u = UNI[base.u];
      const hint = base.src === 'h' ? (HIDDEN_GEAR[base.id] ? HIDDEN_GEAR[base.id].hint : '隠し装備') : srcText(base.src);
      this.modal({ cls: 'center', title: known ? base.name : '？？？', sub: `${SLOT_MAP[base.slot].name} ・ ${GRAR[base.r].name}以上${base.set ? ' ・ ' + GSET_MAP[base.set].name : ''}`,
        body: `<p class="cx-hint">${known ? `${icon('sparkle')}${u ? u[0](base.p * GRAR[base.r].pot) : ''}` : `${icon('eye')}${hint}`}</p>${known ? `<p class="gd-note">入手: ${hint}</p>` : ''}`, foot: [{ text: '閉じる', close: true }] });
    }));
  },

  // ───────── 実績 (分類・称号) ─────────
  showAch() {
    const g = this.g, m = g.meta;
    const release = this.holdPause();
    let cat = 'all', tab = 'ach';
    const body = h('<div></div>');
    const done = () => ACHIEVEMENTS.filter((a) => m.ach[a.id]).length;
    const api = this.modal({ cls: 'full', head: `<h2>実績</h2><p class="ach-head"></p><div class="cx-tabs"><button data-t="ach" class="active">実績</button><button data-t="title">称号・飾り</button><button data-t="life">生涯記録</button></div>`, body, closeBtn: true, onClose: () => { release(); this.app.save(); } });
    api.el.querySelectorAll('.cx-tabs button').forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.t; this.app.sound.ui();
      api.el.querySelectorAll('.cx-tabs button').forEach((x) => x.classList.toggle('active', x === b));
      render();
    }));
    const render = () => {
      api.el.querySelector('.ach-head').innerHTML = `${done()} / ${ACHIEVEMENTS.length} 達成 ・ 称号 ${ownedTitles(m).length}/${TITLES.length}`;
      if (tab === 'ach') {
        const cats = ['all', ...Object.keys(ACH_CATS)];
        let html = `<div class="cx-filter">${cats.map((c) => { const L = ACHIEVEMENTS.filter((a) => c === 'all' || a.cat === c); return `<button data-c="${c}" class="${cat === c ? 'active' : ''}">${c === 'all' ? '全て' : ACH_CATS[c]} <small>${L.filter((a) => m.ach[a.id]).length}/${L.length}</small></button>`; }).join('')}</div>`;
        const list = ACHIEVEMENTS.filter((a) => cat === 'all' || a.cat === cat);
        list.sort((a, b) => (m.ach[a.id] ? 1 : 0) - (m.ach[b.id] ? 1 : 0));
        html += list.map((a) => {
          const ok = !!m.ach[a.id];
          const secret = a.hid && !ok;
          const t = a.title && TITLE_MAP[a.title];
          return `<div class="ach ${ok ? 'done' : ''} ${secret ? 'secret' : ''}">
            <span class="a-ico">${icon(ok ? 'trophy' : secret ? 'eye' : 'lock')}</span>
            <div><div class="a-name">${secret ? '？？？' : a.name}</div><div class="a-desc">${secret ? (a.hint || '隠された実績') : a.desc}${t ? `<em class="a-title">称号「${t.name}」</em>` : ''}</div></div>
            <span class="a-rw">${ok ? '達成' : '星核+' + fmt(a.reward)}</span></div>`;
        }).join('');
        body.innerHTML = html;
        body.querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { cat = b.dataset.c; this.app.sound.ui(); render(); }));
      } else if (tab === 'title') this.renderTitles(body, render);
      else this.renderLife(body);
    };
    render();
  },
  renderTitles(body, rerender) {
    const m = this.g.meta;
    const own = new Set(ownedTitles(m).map((t) => t.id));
    const n = ACHIEVEMENTS.filter((a) => m.ach[a.id]).length;
    const fr = FRAMES.find((f) => f.id === m.prof.frame) || FRAMES[0];
    const core = CORE_MAP[m.core] || CORE_MAP.white;
    const cur = m.title.cur && own.has(m.title.cur) ? TITLE_MAP[m.title.cur] : null;
    let html = `<div class="pf" style="--f1:${fr.c1};--f2:${fr.c2};--cc:${core.color};--cc2:${core.color2}">
      <div class="pf-orb"></div><div><small>${cur ? '称号' : '称号なし'}</small><b>${cur ? cur.name : '名もなき星守'}</b><em>${cur ? cur.d : '実績を達成すると称号が手に入る'}</em></div>
      <div class="pf-st"><span>最高深度<b>${m.best}</b></span><span>実績<b>${n}</b></span><span>宇宙<b>${(m.universe || 0) + 1}</b></span></div></div>
      <div class="sec-title">${icon('ribbon')}称号 <small>1つだけ身につけられる。小さな能力つき</small></div><div class="tt-list">`;
    for (const t of TITLES) {
      const ok = own.has(t.id);
      const src = ACHIEVEMENTS.find((a) => a.title === t.id);
      html += `<button class="tt ${ok ? 'ok' : ''} ${m.title.cur === t.id ? 'on' : ''}" data-t="${t.id}" ${ok ? '' : 'disabled'}><span>${icon(ok ? t.icon : 'lock')}</span><b>${ok ? t.name : '？？？'}</b><small>${ok ? t.d : src ? (src.hid && !m.ach[src.id] ? '隠し実績で入手' : `実績「${src.name}」`) : ''}</small></button>`;
    }
    html += `</div><div class="sec-title" style="margin-top:12px">${icon('star')}プロフィールの飾り <small>実績の数で解放</small></div><div class="fr-list">`;
    for (const f of FRAMES) {
      const ok = n >= f.need;
      html += `<button class="fr ${ok ? '' : 'lock'} ${m.prof.frame === f.id ? 'on' : ''}" data-f="${f.id}" style="--f1:${f.c1};--f2:${f.c2}" ${ok ? '' : 'disabled'}><i></i><small>${ok ? f.name : `実績${f.need}`}</small></button>`;
    }
    html += '</div>';
    body.innerHTML = html;
    body.querySelectorAll('[data-t]').forEach((b) => b.addEventListener('click', () => {
      m.title.cur = m.title.cur === b.dataset.t ? null : b.dataset.t;
      this.g.refreshGear(); this.app.sound.ui(); rerender();
    }));
    body.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { m.prof.frame = b.dataset.f; this.app.sound.ui(); rerender(); }));
  },
  renderLife(body) {
    const m = this.g.meta, L = m.life;
    const rows = [
      ['総撃破数', L.kills.toLocaleString()], ['総タップ数', L.taps.toLocaleString()], ['ボス撃破', L.bossKills],
      ['最大ダメージ', fmt(L.maxHit)], ['最大コンボ', L.maxCombo], ['ラン回数', L.runs],
      ['流れ星', L.stars], ['獲得星核累計', fmt(L.coresEarned)], ['総プレイ時間', fmtTime(L.playTime)],
      ['最高会心', L.maxTier ? TIER_NAMES[Math.min(L.maxTier, TIER_NAMES.length - 1)] : '—'],
      ['星紋の進化 / 覚醒 / 融合', `${L.evo} / ${L.awaken} / ${L.fusion}`],
      ['自動周回', L.autoRuns || 0],
      ...[1, 2, 3, 4, 5].filter((k) => L.pc[k] > 0).map((k) => [`${LAYERS[k].name}回数 (累計)`, L.pc[k].toLocaleString()]),
      ...(m.universe > 0 ? [['宇宙', `第${m.universe + 1}宇宙`]] : []),
    ];
    if (sysOn(m, 'gear')) rows.push(['装備の入手', fmt(L.gearGot || 0)], ['最高レア度', L.gearRar >= 0 ? GRAR[GR_ORDER[L.gearRar]].name : '—'], ['強化 / 進化 / 覚醒', `${fmt(L.enh || 0)} / ${L.gEvo || 0} / ${L.gAwk || 0}`], ['分解 / 製造', `${fmt(L.salv || 0)} / ${L.craft || 0}`], ['星屑の累計', fmt(L.dustTotal || 0)]);
    if (sysOn(m, 'sats')) rows.push(['衛星の進化 / 最大Lv', `${L.satEvo || 0} / ${L.satMaxed || 0}`]);
    if (sysOn(m, 'arts')) rows.push(['必殺技の使用', fmt(L.artUse || 0)]);
    if (L.spKills) rows.push(['特殊ボス撃破', fmt(L.spKills)]);
    if (sysOn(m, 'pact')) rows.push(['最高危険度 (深度100)', L.heatMax || 0]);
    body.innerHTML = `<div class="stat-table">${rows.map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join('')}</div>`;
  },

  // ───────── 詳しい能力 (ダメージの内訳・発動中の効果) ─────────
  showStatsDetail() {
    const g = this.g, r = g.run, S = g.S, m = g.meta;
    if (!r) return;
    const release = this.holdPause();
    const lg = Math.log10;
    const rows = [];
    const add = (k, v) => rows.push([k, v]);
    add('タップダメージ', S.noTap ? '無効' : fmt(g.tapBase()));
    add('衛星DPS', S.autoZero ? '停止中' : fmt(g.autoDps()) + '/秒');
    add('全ダメージ倍率', '×' + fmtMulLog(g.globalLog()));
    add('会心率 / 会心倍率', `${(g.critChanceNow() * 100).toFixed(0)}% / ×${(S.critDmg * S.critDmgMul).toFixed(2)}`);
    if (S.bossDmgMul !== 1) add('ボスへのダメージ', MX(lg(S.bossDmgMul)));
    if (S.spBossDmg !== 1) add('特殊ボスへのダメージ', MX(lg(S.spBossDmg)));
    for (const [k, nm] of [['tap', 'タップ系'], ['sat', '衛星'], ['auto', '衛星DPS'], ['burn', '燃焼'], ['flare', 'フレア'], ['shatter', '粉砕'], ['thunder', '雷撃']]) {
      const v = S.kindLg[k]; if (v) add(`宙域・契約: ${nm}`, MX(v));
    }
    if (S.lgElemAdd) add('属性ダメージ (装備・研究)', MX(S.lgElemAdd));
    if (S.artPow) add('必殺技ダメージ', MX(S.artPow));
    if (S.satPow) add('衛星のダメージ', MX(S.satPow));
    if (S.matMul !== 1) add('素材の獲得量', `×${S.matMul.toFixed(2)}`);
    if (S.gearDrop !== 1) add('装備のドロップ率', `×${S.gearDrop.toFixed(2)}`);
    if (S.gearLuck) add('装備の高レア率', `+${Math.round(S.gearLuck * 100)}%`);
    if (S.gearCap && S.gearCap.dmg > 0) add('装備の倍率 / 上限', `${MX(Math.min(S.gearCap.dmg, S.gearCap.cap))} / ${MX(S.gearCap.cap)}${S.gearCap.kD < 1 ? ' (上限)' : ''}`);
    const a = AREA_MAP[r.area];
    let fx = '';
    if (a) fx += `<div class="mp-rule">${icon(a.icon)}<span><em>宙域「${a.name}」</em>${a.rd}${r.dream && AREA_MAP[r.dream] ? `<br>夢の法則: ${AREA_MAP[r.dream].rd}` : ''}</span></div>`;
    if (r.pacts.length) fx += `<div class="mp-rule">${icon('contract')}<span><em>契約 (危険度${pactHeat(r.pacts)})</em>${r.pacts.map((id) => PACT_MAP[id] ? PACT_MAP[id].name : '').join('・')}</span></div>`;
    const eqs = SLOTS.map((s) => g.eqMap()[s.id]).filter(Boolean);
    if (eqs.length) fx += `<div class="mp-rule">${icon('weapon')}<span><em>装備 (戦力${fmt(eqs.reduce((t, it) => t + power(it), 0))})</em>${eqs.map((it) => `<i style="color:${GRAR[it.r].color};font-style:normal">${itemName(it)}</i>`).join('・')}</span></div>`;
    for (const st of g.gearSets || []) { const d = GSET_MAP[st.id]; if (st.t > 0) fx += `<div class="mp-rule" style="--kc:${d.color}">${icon('ribbon')}<span><em>セット「${d.name}」 ${st.n}つ</em>${d.b.filter(([n]) => st.n >= n).map(([, t]) => t).join('・')}</span></div>`; }
    for (const c of g.combos || []) fx += `<div class="mp-rule">${icon('sparkle')}<span><em>星辰の共鳴「${c.name}」</em>${c.d}</span></div>`;
    if (g.form && g.form.length) fx += `<div class="mp-rule">${icon('sat')}<span><em>衛星の編成 ${g.form.length}機</em>${g.form.map((u) => u.def.name).join('・')}</span></div>`;
    const t = m.title.cur && TITLE_MAP[m.title.cur];
    if (t) fx += `<div class="mp-rule">${icon(t.icon)}<span><em>称号「${t.name}」</em>${t.d}</span></div>`;
    // シナジー
    const syn = TAG_ORDER.map((k) => { const tiers = (g.synTiers || {})[k] || 0; return tiers ? `${TAGS[k].name}${tiers}段 (${(g.tagCounts || {})[k] || 0})` : ''; }).filter(Boolean);
    if (syn.length) fx += `<div class="mp-rule">${icon('card')}<span><em>星紋のシナジー</em>${syn.join('・')}</span></div>`;
    this.modal({ cls: 'full', title: '詳しい能力', sub: '今のランに掛かっている効果の一覧', body: `<div class="stat-table">${rows.map(([k, v]) => `<div class="k">${k}</div><div class="v">${v}</div>`).join('')}</div><div class="sec-title" style="margin-top:12px">発動中の効果</div>${fx || '<div class="empty-note">特別な効果はありません</div>'}`, closeBtn: true, onClose: release });
  },

  // ───────── 機能の解放案内 ─────────
  sysIntro(ids) {
    const m = this.g.meta;
    for (const id of ids) m.seen['sys_' + id] = true;
    const list = ids.filter((id) => SYS[id]);
    if (!list.length) return;
    const go = { gear: () => this.showGear(), forge: () => this.showGear('forge'), sats: () => this.showSats(), arts: () => this.showArts(), pact: () => this.showPacts(), map: () => this.showMap(), lab: () => this.showLab(), arena: () => this.showArena(), raid: () => this.showArena() };
    // 一度に複数解放された時 (旧セーブの初回起動など) は1枚にまとめる
    if (list.length > 1) {
      const onTitle = this.app.screen === 'title';
      this.app.sound.unlockFx();
      const rows = list.map((id) => `<button class="si-row" data-id="${id}" ${onTitle && go[id] ? '' : 'disabled'}><span class="si-ico sm">${icon(SYS[id].icon)}</span><span><b>${SYS[id].name}</b><small>${SYS[id].intro}</small></span></button>`).join('');
      const api = this.modal({ cls: 'center sys-intro', title: '', head: `<div class="si-ico">${icon('sparkle')}</div><h2>新機能 ${list.length}つ解放</h2>`, body: `<p class="si-p">${onTitle ? '項目をタップすると、その画面を開く。' : 'タイトル画面のタイルからいつでも開ける。'}</p><div class="si-list">${rows}</div>`, foot: [{ text: '閉じる', close: true }] });
      api.body.querySelectorAll('.si-row:not([disabled])').forEach((b) => b.addEventListener('click', () => { api.close(); go[b.dataset.id](); }));
      this.app.save();
      return;
    }
    const show = (i) => {
      if (i >= list.length) return;
      const s = SYS[list[i]];
      this.app.sound.unlockFx();
      this.modal({ cls: 'center sys-intro', title: '', head: `<div class="si-ico">${icon(s.icon)}</div><h2>${s.name} 解放</h2>`, body: `<p class="si-p">${s.intro}</p>`, foot: [
        { text: '閉じる', close: true, fn: () => setTimeout(() => show(i + 1), 250) },
        ...(this.app.screen === 'title' && go[list[i]] ? [{ text: '見てみる', cls: 'primary', close: true, fn: () => { go[list[i]](); } }] : []),
      ] });
    };
    show(0);
    this.app.save();
  },

  // ───────── 自動化の設定 (研究で解放される分) ─────────
  autoV3Html() {
    const m = this.g.meta, A = m.gear.auto;
    const L = (id) => labLv(m, id) > 0;
    const tg = (k, on, label, sub) => `<div class="set-row"><label>${label}<small>${sub}</small></label><button class="toggle ${on ? 'on' : ''}" data-v3="${k}"></button></div>`;
    let gear = '';
    if (L('au_equip')) gear += tg('equip', A.equip, '自動装備', '今より戦力の高い装備を拾ったら装備する (呪いの装備は除く)');
    if (L('au_salv')) {
      gear += `<div class="set-row col"><label>自動分解<small>拾った時に、このレア度以下を星屑にする (セット装備は残す)</small></label><div class="seg" data-v3s="salvage">${[[-1, 'しない'], [0, '通常'], [1, '上質'], [2, '希少'], [3, '英雄']].map(([v, t]) => `<button data-v="${v}" class="${A.salvage === v ? 'active' : ''}">${t}</button>`).join('')}</div></div>`;
      gear += tg('keepNew', A.keepNew, '新しい装備は残す', '図鑑に無い装備は自動分解しない');
    }
    if (L('au_synth')) gear += tg('synth', A.synth, '自動合成', '星屑が600を超えたら光晶に圧縮する (300は残す)');
    let other = '';
    if (L('au_sat')) other += tg('sat', m.sats.auto, '自動整備', '星屑が余ったら編成中の衛星を強化');
    if (L('au_art')) other += '<div class="set-row"><label>自動詠唱<small>必殺技の画面で、技ごとに発動条件を選ぶ</small></label><span class="sl-max">技ごと</span></div>';
    if (L('au_lab')) other += tg('lab', m.lab.auto, '自動研究', '研究が空いたら安い研究を始める');
    if (L('au_arena')) other += tg('arena', m.arena.autoRush, '自動特殊戦', '鍵が上限まで貯まったらボスラッシュに挑む');
    let stop = '';
    if (L('au_stop')) {
      stop += tg('s_leg', m.stop.leg, '伝説以上の装備を拾ったら止める', '自動周回をオフにする');
      stop += tg('s_rec', m.stop.rec, '最高深度を更新したら止める', 'そのランの終わりで止まり、結果を表示');
      stop += tg('s_sp', m.stop.sp, '特殊ボスを倒したら止める', '自動周回をオフにする');
    }
    let html = '';
    if (gear) html += `<div class="set-group"><h4>装備・素材</h4>${gear}</div>`;
    if (other) html += `<div class="set-group"><h4>衛星・研究・特殊戦</h4>${other}</div>`;
    if (stop) html += `<div class="set-group"><h4>自動周回の停止条件</h4>${stop}</div>`;
    return html;
  },
  bindAutoV3(body) {
    const m = this.g.meta, A = m.gear.auto;
    const map = {
      equip: [() => A.equip, (v) => { A.equip = v; }], keepNew: [() => A.keepNew, (v) => { A.keepNew = v; }], synth: [() => A.synth, (v) => { A.synth = v; }],
      sat: [() => m.sats.auto, (v) => { m.sats.auto = v; }], lab: [() => m.lab.auto, (v) => { m.lab.auto = v; }], arena: [() => m.arena.autoRush, (v) => { m.arena.autoRush = v; }],
      s_leg: [() => m.stop.leg, (v) => { m.stop.leg = v; }], s_rec: [() => m.stop.rec, (v) => { m.stop.rec = v; }], s_sp: [() => m.stop.sp, (v) => { m.stop.sp = v; }],
    };
    body.querySelectorAll('[data-v3]').forEach((b) => b.addEventListener('click', () => {
      const [get, set] = map[b.dataset.v3]; set(!get()); b.classList.toggle('on', get()); this.app.sound.ui();
    }));
    body.querySelectorAll('[data-v3s]').forEach((sg) => sg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      A.salvage = +b.dataset.v;
      sg.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      this.app.sound.ui();
    })));
  },

  /** リザルトに付け足す v3 の戦果 */
  runEndV3(s) {
    const parts = [];
    if (s.area && AREA_MAP[s.area] && s.area !== 'origin') parts.push(`${icon(AREA_MAP[s.area].icon)}${AREA_MAP[s.area].name}`);
    if (s.heat) parts.push(`${icon('contract')}危険度${s.heat}`);
    if (s.gear) parts.push(`${icon('weapon')}装備${s.gear}個${s.rare >= 0 ? ` (最高${GRAR[GR_ORDER[s.rare]].name})` : ''}`);
    const mats = Object.entries(s.mats || {}).filter(([k, v]) => MATS[k] && v > 0);
    if (mats.length) parts.push(...mats.slice(0, 6).map(([k, v]) => `<span style="color:${MATS[k].color}">${icon(MATS[k].icon)}${MATS[k].name}+${fmt(v)}</span>`));
    return parts.length ? `<div class="r-v3">${parts.map((p) => `<span>${p}</span>`).join('')}</div>` : '';
  },
};
