// 星図: 中心の星核から7本のルートが放射状に広がるノード型ボード (ドラッグで移動・ピンチで拡大縮小)
import { STARMAP, SM_MAP, SM_ROUTES, SM_KIND, SM_RADIUS, smLv, smCost, smPreMet, smVisible, smDepthOk, smCanLevel } from './constel.js';
import { SYS } from './unlock.js';
import { fmt } from './util.js';
import { icon } from './icons.js';

const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const W = SM_RADIUS * 2;

/** 2本指のピンチ・1本指のドラッグ・ホイールで動かせるビューポート */
export function panZoom(view, world, o = {}) {
  const st = { x: 0, y: 0, s: 1, min: o.min || 0.3, max: o.max || 1.8 };
  const pts = new Map();
  let last = null, moved = 0, pinch0 = null;
  const apply = () => { world.style.transform = `translate(${st.x}px,${st.y}px) scale(${st.s})`; if (o.onChange) o.onChange(st); };
  const clampPos = () => {
    const r = view.getBoundingClientRect();
    const half = (o.size || W) / 2 * st.s;
    const cx = o.cx || (o.size || W) / 2, cy = o.cy || (o.size || W) / 2;
    // 盤面の中心がビューから大きく外れないように
    const minX = r.width / 2 - (cx * st.s) - half + 40, maxX = r.width / 2 - (cx * st.s) + half - 40;
    const minY = r.height / 2 - (cy * st.s) - half + 40, maxY = r.height / 2 - (cy * st.s) + half - 40;
    st.x = Math.min(maxX, Math.max(minX, st.x)); st.y = Math.min(maxY, Math.max(minY, st.y));
  };
  const zoomAt = (px, py, ns) => {
    ns = Math.min(st.max, Math.max(st.min, ns));
    st.x = px - (px - st.x) * (ns / st.s); st.y = py - (py - st.y) * (ns / st.s); st.s = ns;
    clampPos(); apply();
  };
  const local = (e) => { const r = view.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  view.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, local(e));
    if (pts.size === 1) { last = local(e); moved = 0; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: st.s }; moved = 99; }
  });
  view.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = local(e);
    pts.set(e.pointerId, p);
    if (pts.size >= 2 && pinch0) {
      const [a, b] = [...pts.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, pinch0.s * d / Math.max(1, pinch0.d));
      return;
    }
    if (last) {
      const dx = p[0] - last[0], dy = p[1] - last[1];
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 6) { st.x += dx; st.y += dy; clampPos(); apply(); view.classList.add('dragging'); }
      last = p;
    }
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch0 = null;
    if (pts.size === 1) { last = [...pts.values()][0]; } else if (!pts.size) { last = null; setTimeout(() => view.classList.remove('dragging'), 0); }
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up); view.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') up(e); });
  view.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = local(e); zoomAt(x, y, st.s * (e.deltaY < 0 ? 1.12 : 0.89)); }, { passive: false });
  // クリック (ドラッグ後は無視)
  view.addEventListener('click', (e) => { if (moved > 6) { e.stopPropagation(); e.preventDefault(); } }, true);
  return {
    st,
    /** ボード座標 (bx, by) をビュー中央に */
    center(bx, by, s = st.s, anim = true) {
      const r = view.getBoundingClientRect();
      st.s = Math.min(st.max, Math.max(st.min, s));
      st.x = r.width / 2 - bx * st.s; st.y = r.height / 2 - by * st.s;
      clampPos();
      if (anim) { world.style.transition = 'transform .35s cubic-bezier(.2,.9,.3,1)'; setTimeout(() => { world.style.transition = ''; }, 380); }
      apply();
    },
    zoom(f) { const r = view.getBoundingClientRect(); world.style.transition = 'transform .2s'; setTimeout(() => { world.style.transition = ''; }, 220); zoomAt(r.width / 2, r.height / 2, st.s * f); },
    fit(size = W) { const r = view.getBoundingClientRect(); this.center(size / 2, size / 2, Math.min(r.width, r.height) / size * 0.98); },
  };
}

export const ConstelUI = {
  smState(n) {
    const m = this.g.meta;
    const lv = smLv(m, n.id);
    if (!smVisible(m, n)) return 'hid';
    if (lv >= n.max) return 'max';
    if (!smDepthOk(m, n)) return lv > 0 ? 'own' : 'lock';
    if (lv === 0 && !smPreMet(m, n)) return 'lock';
    const can = smCanLevel(m, n) && m.cores.gte(smCost(n, lv));
    return (lv > 0 ? 'own ' : '') + (can ? 'can' : lv > 0 ? '' : 'avail');
  },
  smAffordable() {
    const m = this.g.meta;
    let c = 0;
    for (const n of STARMAP) if (smCanLevel(m, n) && m.cores.gte(smCost(n, smLv(m, n.id)))) c++;
    return c;
  },

  showMeta() {
    const g = this.g, m = g.meta;
    let sel = null;
    const body = h(`<div class="sm-wrap">
      <div class="sm-routes">${SM_ROUTES.map((r, i) => `<button data-r="${i}" style="--rc:${r.color}">${icon(r.icon)}${r.name}</button>`).join('')}</div>
      <div class="sm-view"><div class="sm-world" style="width:${W}px;height:${W}px"></div>
        <div class="sm-tools"><button class="icon-btn" data-z="in" aria-label="拡大">＋</button><button class="icon-btn" data-z="out" aria-label="縮小">－</button><button class="icon-btn" data-z="fit" aria-label="全体">${icon('constellation')}</button></div>
        <button class="sm-next" hidden>${icon('spark')}<span>習得できる星へ</span></button>
      </div>
      <div class="bd-detail sm-detail"></div></div>`);
    const api = this.modal({
      scene: 'board',
      cls: 'full sm-modal', closeBtn: true, body,
      head: `<div class="sm-head"><h2>${icon('constellation')}星図</h2><div class="sm-bank">${icon('core')}<b class="sm-cores"></b><small>星核</small></div><div class="sm-can"></div></div>`,
      onClose: () => { this.updateTitle(); },
    });
    const view = body.querySelector('.sm-view'), world = body.querySelector('.sm-world'), detail = body.querySelector('.sm-detail');
    const pz = panZoom(view, world, { min: 0.32, max: 1.7 });
    const C = W / 2;
    // 背景 (軌道リング・魔法陣) とエッジ
    const ring = (r, cls = '') => `<circle cx="${C}" cy="${C}" r="${r}" class="${cls}"/>`;
    let deco = '';
    for (let i = 1; i <= 7; i++) deco += ring(95 * i, i % 2 ? 'orb' : 'orb b');
    deco += `<g class="sm-circle">${ring(60, 'mc')}${ring(44, 'mc b')}<path class="mc" d="${[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (-90 + i * 360 / 7 * 3) * Math.PI / 180; return `${i ? 'L' : 'M'}${C + Math.cos(a) * 60},${C + Math.sin(a) * 60}`; }).join('')}Z"/></g>`;
    SM_ROUTES.forEach((r, i) => {
      const a = (-90 + i * 360 / 7) * Math.PI / 180;
      deco += `<line class="spoke" x1="${C + Math.cos(a) * 70}" y1="${C + Math.sin(a) * 70}" x2="${C + Math.cos(a) * 640}" y2="${C + Math.sin(a) * 640}" style="stroke:${r.color}"/>`;
      deco += `<text class="rt" x="${C + Math.cos(a) * 650}" y="${C + Math.sin(a) * 650}" style="fill:${r.color}">${r.name}</text>`;
    });
    world.innerHTML = `<svg class="sm-deco" viewBox="0 0 ${W} ${W}">${deco}</svg><svg class="sm-edges" viewBox="0 0 ${W} ${W}"></svg><div class="sm-nodes"></div>`;
    const edgeSvg = world.querySelector('.sm-edges'), nodesEl = world.querySelector('.sm-nodes');
    const col = (n) => (n.kind === 'cross' ? '#fff3c0' : n.kind === 'hidden' ? '#b9a6ff' : SM_ROUTES[Math.round(n.route) % 7].color);
    const P = (n) => [C + n.x, C + n.y];

    const render = () => {
      api.el.querySelector('.sm-cores').textContent = fmt(m.cores);
      const can = this.smAffordable();
      api.el.querySelector('.sm-can').innerHTML = can ? `<span>${icon('spark')}習得可能 ${can}</span>` : '<span class="none">次の星を目指そう</span>';
      body.querySelector('.sm-next').hidden = !can;
      // エッジ
      let e = '';
      const ownRoot = true;
      for (const n of STARMAP) {
        const vis = smVisible(m, n);
        const [x2, y2] = P(n);
        const pres = n.pre.length ? n.pre : (n.ring === 1 ? ['root'] : []);
        for (const r of pres) {
          const id = Array.isArray(r) ? r[0] : r;
          const p = id === 'root' ? null : SM_MAP[id];
          const [x1, y1] = p ? P(p) : [C, C];
          const pOwn = p ? smLv(m, id) > 0 : ownRoot;
          const on = pOwn && smLv(m, n.id) > 0;
          const half = pOwn && !on;
          const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
          const k = n.kind === 'cross' ? 0.18 : 0.06;
          const cx = mx + (mx - C) * k, cy = my + (my - C) * k;
          e += `<path d="M${x1},${y1} Q${cx},${cy} ${x2},${y2}" class="${on ? 'on' : half && vis ? 'half' : ''} ${n.any ? 'any' : ''}" style="--ec:${col(n)}"/>`;
          if (on) e += `<path d="M${x1},${y1} Q${cx},${cy} ${x2},${y2}" class="flow"/>`;
        }
      }
      edgeSvg.innerHTML = e;
      let html = `<button class="smn root" style="left:${C}px;top:${C}px" data-id="root"><span class="smn-o">${icon('core')}</span></button>`;
      for (const n of STARMAP) {
        const stt = this.smState(n);
        const hid = stt === 'hid';
        const lv = smLv(m, n.id);
        const [x, y] = P(n);
        html += `<button class="smn ${stt} k-${n.kind} ${sel === n.id ? 'sel' : ''}" data-id="${n.id}" style="left:${x}px;top:${y}px;--rc:${col(n)}">
          <span class="smn-o">${hid ? '<b>？</b>' : stt === 'lock' && !smDepthOk(m, n) && !lv ? icon('lock') : icon(n.icon)}</span>
          ${!hid && n.max > 1 ? `<i class="smn-lv">${lv}${n.max < 1000 ? '/' + n.max : ''}</i>` : ''}
          <span class="smn-n">${hid ? '未知の星' : n.name}</span></button>`;
      }
      nodesEl.innerHTML = html;
      renderDetail();
    };
    nodesEl.addEventListener('click', (e) => {
      const b = e.target.closest('.smn');
      if (!b) return;
      this.app.sound.ui();
      sel = b.dataset.id === 'root' ? null : b.dataset.id;
      if (b.dataset.id === 'root') { detail.innerHTML = `<div class="bdd-top"><span class="bdd-ico" style="--lc:#7cc8ff">${icon('core')}</span><div><b>星核の起点</b><small>すべてのルートはここから始まる</small></div></div><div class="bdd-eff">星核を使ってノードを習得すると、つながった先のノードが解放される。7本のルートは隣のルートと「相乗」の星でつながっている。</div>`; render(); return; }
      render();
    });
    const renderDetail = () => {
      if (!sel) { if (!detail.innerHTML) detail.innerHTML = '<p class="bd-tip">星をタップすると詳細を表示 ・ ドラッグで移動 ・ ピンチで拡大縮小</p>'; return; }
      const n = SM_MAP[sel];
      const lv = smLv(m, n.id);
      const c = col(n);
      detail.style.setProperty('--lc', c);
      if (!smVisible(m, n)) {
        const hint = n.kind === 'hidden' ? n.hint : `「${SYS[n.sys].name}」が解放されると姿を現す(${SYS[n.sys].need})`;
        detail.innerHTML = `<div class="bdd-top"><span class="bdd-ico">？</span><div><b>未知の星</b><small>${SM_KIND[n.kind]}</small></div></div><div class="bdd-eff">${hint}</div>`;
        return;
      }
      const maxed = lv >= n.max;
      const cost = maxed ? null : smCost(n, lv);
      const ok = smCanLevel(m, n);
      const can = ok && m.cores.gte(cost);
      const route = n.kind === 'cross' ? '相乗' : n.kind === 'hidden' ? '秘星' : SM_ROUTES[n.route].name + 'ルート';
      const reqs = (lv > 0 ? [] : n.pre).map((r) => {
        const [id, need] = Array.isArray(r) ? r : [r, 1];
        const have = smLv(m, id);
        return `<span class="${have >= need ? 'ok' : ''}">${have >= need ? icon('check') : icon('lock')}${SM_MAP[id].name}${need > 1 ? ` Lv${need}` : ''}</span>`;
      }).join(n.any ? '<em>または</em>' : '');
      const depth = !smDepthOk(m, n) ? `<span>${icon('lock')}最高深度 ${n.req}</span>` : '';
      detail.innerHTML = `<div class="bdd-top"><span class="bdd-ico">${icon(n.icon)}</span><div><b>${n.name}</b><i class="kd sm-k k-${n.kind}">${SM_KIND[n.kind]}</i><small>${route} ・ Lv ${lv}${n.max < 1000 ? '/' + n.max : ''}</small></div></div>
        <div class="bdd-eff">${lv > 0 ? `<div>${maxed ? '効果' : '現在'}: ${n.desc(lv)}</div>` : ''}${maxed ? '' : `<div class="nx">${lv > 0 ? '次' : '効果'}: ${n.desc(lv + 1)}</div>`}</div>
        ${reqs || depth ? `<div class="bdd-req">${reqs}${depth}</div>` : ''}
        <div class="bdd-btns">${maxed ? '<button class="btn disabled">習得済み</button>' : `<button class="btn primary sm-buy ${can ? '' : 'disabled'}"><span>${lv ? '強化' : '習得'}</span><small>${icon('core')} ${fmt(cost)}</small></button>`}
        ${!maxed && n.max > 1 ? `<button class="btn ghost sm-max ${can ? '' : 'disabled'}">まとめて</button>` : ''}</div>`;
      const buy = detail.querySelector('.sm-buy');
      if (buy) buy.addEventListener('click', () => this.smBuy(n, 1, render));
      const mx = detail.querySelector('.sm-max');
      if (mx) mx.addEventListener('click', () => this.smBuy(n, 9999, render));
    };
    body.querySelector('.sm-routes').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      this.app.sound.ui();
      const i = +b.dataset.r;
      const a = (-90 + i * 360 / 7) * Math.PI / 180;
      pz.center(C + Math.cos(a) * 300, C + Math.sin(a) * 300, 0.62);
    });
    body.querySelector('.sm-tools').addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      this.app.sound.ui();
      if (b.dataset.z === 'in') pz.zoom(1.3); else if (b.dataset.z === 'out') pz.zoom(0.77); else pz.fit();
    });
    body.querySelector('.sm-next').addEventListener('click', () => {
      this.app.sound.ui();
      const list = STARMAP.filter((n) => smCanLevel(m, n) && m.cores.gte(smCost(n, smLv(m, n.id))));
      if (!list.length) return;
      // 選択中の次から巡回
      const i = Math.max(0, list.findIndex((n) => n.id === sel));
      const n = list[(list.findIndex((x) => x.id === sel) >= 0 ? i + 1 : 0) % list.length];
      sel = n.id;
      pz.center(C + n.x, C + n.y, Math.max(pz.st.s, 0.9));
      render();
    });
    render();
    // 初期表示: 中心と内側2リングが見える大きさ
    requestAnimationFrame(() => {
      const r = view.getBoundingClientRect();
      const s = Math.min(1.1, Math.max(0.55, Math.min(r.width, r.height) / 2 / 230));
      pz.center(C, C, s, false);
    });
    if (!m.seen.starmap) {
      m.seen.starmap = true;
      detail.innerHTML = `<div class="intro sm-intro">${icon('info')}<div><b>星図の歩き方</b><p>中心の星核から7本のルートが伸びている。光っている星は今すぐ習得できる星。習得するとつながった先の星が解放され、外側ほど強力な「上位」「特殊」「極星」がある。隣り合うルートの上位を両方習得すると「相乗」の星が開く。</p></div></div>`;
    }
  },
  smBuy(n, times, render) {
    const g = this.g;
    let c = 0;
    while (c < times && g.buyMeta(n.id)) c++;
    if (!c) { this.app.sound.denied(); return; }
    this.app.sound.buy(true);
    if (n.kind === 'final' || n.kind === 'cross' || n.kind === 'upper' || n.kind === 'hidden') this.app.sound.skill(true);
    g.refreshPerm();
    if (g.run) { this.updateUpgrades(true); this.updateLives(); }
    this.app.save();
    render();
    // 習得の光
    const el = document.querySelector(`.smn[data-id="${n.id}"]`);
    if (el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
  },
};
