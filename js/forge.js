// 星工房・装備管理・衛星/必殺技の育成・ビルドプリセットの操作 (Game に混ぜ込む)。DOM 非依存。
// どの操作も「失敗」は無い。足りない素材があれば何もせず false を返す。
import {
  GEAR_MAP, GRAR, GR_ORDER, SLOTS, BASES, AREA_MAT, AREA_CRAFT, maxLv, itemScore, equipped, isCursed, makeItem, addAffix, affPool, affSlots,
  enhanceCost, evolveCost, awakenCost, promoteCost, rerollCost, polishCost, reforgeCost, craftCost, canPay, pay, rollRarity,
} from './gear.js';
import { SAT_MAP, satMaxLv, satEvoCost, ART_MAP, ART_MAX, artLvCost, artEvoCost, artSlotCount, satSlotCount } from './sats.js';
import { AREA_MAP } from './world.js';
import { labLv } from './lab.js';
import { sysOn } from './unlock.js';
import { TAG_ORDER } from './data.js';

export const PRESET_BASE = 2;

export const FORGE = {
  // ───────── 装備の管理 ─────────
  findItem(u) { return this.meta.gear.inv.find((x) => x.u === u) || null; },
  isEquipped(it) { return Object.values(this.meta.gear.eq).includes(it.u); },
  gearChanged() {
    this.refreshGear();
    this.emit('gearChange', {});
  },
  equipItem(it) {
    const b = GEAR_MAP[it.b];
    if (!b || !this.findItem(it.u)) return false;
    this.meta.gear.eq[b.slot] = it.u;
    it.n = 0;
    this.gearChanged();
    return true;
  },
  unequip(slot) {
    if (!this.meta.gear.eq[slot]) return false;
    delete this.meta.gear.eq[slot];
    this.gearChanged();
    return true;
  },
  /** 部位ごとに戦力が最も高い装備を身につける。変わった部位の数を返す */
  autoBest() {
    const g = this.meta.gear;
    let n = 0;
    for (const s of SLOTS) {
      let best = null, bs = -Infinity;
      const cur = equipped(this.meta, s.id);
      for (const it of g.inv) {
        if (GEAR_MAP[it.b].slot !== s.id) continue;
        if (isCursed(it) && !(cur && cur.u === it.u)) continue; // 呪いの装備は自動では選ばない
        const sc = itemScore(it);
        if (sc > bs) { bs = sc; best = it; }
      }
      if (best && g.eq[s.id] !== best.u) { g.eq[s.id] = best.u; n++; }
    }
    if (n) this.gearChanged();
    return n;
  },
  /** 一括分解。pred に合う「ロック・お気に入り・装備中ではない」装備を分解 */
  salvageMany(pred) {
    const g = this.meta.gear;
    const eq = new Set(Object.values(g.eq));
    const out = { n: 0, dust: 0, prism: 0 };
    for (const it of [...g.inv]) {
      if (it.k || it.f || eq.has(it.u) || !pred(it)) continue;
      const v = this.salvage(it);
      if (!v) continue;
      out.n++; out.dust += v.dust; out.prism += v.prism || 0;
    }
    return out;
  },
  salvageOne(it) {
    if (it.k || this.isEquipped(it)) return null;
    return this.salvage(it);
  },

  // ───────── 星工房: 装備 ─────────
  enhCost(it) {
    const c = enhanceCost(it);
    c.dust = Math.max(1, Math.ceil(c.dust * (1 - 0.1 * labLv(this.meta, 'fg_enh'))));
    return c;
  },
  /** 強化 (n 回まで)。実際に上がった回数を返す */
  enhance(it, n = 1) {
    const m = this.meta;
    let k = 0;
    while (k < n && it.lv < maxLv(it)) {
      const c = this.enhCost(it);
      if (!pay(m, c)) break;
      it.lv++; k++;
    }
    if (k) { m.life.enh = (m.life.enh || 0) + k; if (this.isEquipped(it)) this.gearChanged(); }
    return k;
  },
  canEvolve(it) { return it.lv >= maxLv(it) && (it.ev || 0) < 2; },
  evolve(it) {
    const m = this.meta;
    if (!this.canEvolve(it) || !pay(m, evolveCost(it))) return false;
    it.ev = (it.ev || 0) + 1;
    addAffix(it, this.rand);
    m.life.gEvo = (m.life.gEvo || 0) + 1;
    if (this.isEquipped(it)) this.gearChanged();
    return true;
  },
  canAwaken(it) { return (it.ev || 0) >= 2 && !it.aw && it.lv >= maxLv(it) && GRAR[it.r].i >= 3; },
  awaken(it) {
    const m = this.meta;
    if (!this.canAwaken(it) || !pay(m, awakenCost(it))) return false;
    it.aw = 1;
    addAffix(it, this.rand);
    m.life.gAwk = (m.life.gAwk || 0) + 1;
    if (this.isEquipped(it)) this.gearChanged();
    return true;
  },
  /** 昇格先のレア度 (無ければ null) */
  promoteTo(it) {
    const i = GRAR[it.r].i;
    const nx = GR_ORDER[i + 1];
    if (!nx) return null;
    const R = GRAR[nx];
    if (R.pc && (this.meta.life.pc[R.pc] || 0) < 1) return null;
    return nx;
  },
  canPromote(it) { return !!this.promoteTo(it) && it.lv >= maxLv(it); },
  promote(it) {
    const m = this.meta;
    if (!this.canPromote(it) || !pay(m, promoteCost(it))) return false;
    it.r = this.promoteTo(it);
    while (it.a.length < affSlots(it)) if (!addAffix(it, this.rand)) break;
    if (this.isEquipped(it)) this.gearChanged();
    return true;
  },
  canLockAff() { return labLv(this.meta, 'fg_lock') > 0; },
  toggleAffLock(it, i) {
    if (!this.canLockAff() || !it.a[i]) return false;
    it.a[i][3] = it.a[i][3] ? 0 : 1;
    return true;
  },
  /** 追加能力の再抽選 (固定したものは残る) */
  reroll(it) {
    const m = this.meta;
    if (!it.a.length || it.a.every((a) => a[3]) || !pay(m, rerollCost(it))) return false;
    const keep = it.a.filter((a) => a[3]);
    const n = it.a.length - keep.length;
    const out = [...keep];
    const tmp = { ...it, a: out };
    for (let k = 0; k < n; k++) if (!addAffix(tmp, this.rand, out)) break;
    // 元の並び順を保つ (固定した能力は同じ位置)
    const fresh = out.slice(keep.length);
    it.a = it.a.map((a) => (a[3] ? a : fresh.shift())).filter(Boolean);
    if (this.isEquipped(it)) this.gearChanged();
    return true;
  },
  /** 研磨: 追加能力の品質を上げる (最大100%) */
  polish(it, i) {
    const a = it.a[i];
    if (!a || a[1] >= 0.999 || !pay(this.meta, polishCost(it, a))) return false;
    a[1] = Math.min(1, a[1] + 0.12 + 0.13 * this.rand());
    if (this.isEquipped(it)) this.gearChanged();
    return true;
  },
  /** 属性の付け直し (星紋の数を数える追加能力) */
  retag(it, i) {
    const a = it.a[i];
    if (!a || !a[2] || !pay(this.meta, { prism: 2 })) return false;
    const opts = TAG_ORDER.filter((t) => t !== a[2]);
    a[2] = opts[Math.floor(this.rand() * opts.length)];
    if (this.isEquipped(it)) this.gearChanged();
    return true;
  },
  reforgeTarget() { return Math.max(1, this.meta.best); },
  canReforge(it) { return this.reforgeTarget() > it.il; },
  /** 再鍛造: 装備レベルを今の最高深度まで引き上げる */
  reforge(it) {
    const to = this.reforgeTarget();
    if (!this.canReforge(it) || !pay(this.meta, reforgeCost(it, to))) return false;
    it.il = to;
    if (this.isEquipped(it)) this.gearChanged();
    return true;
  },
  /** 製造: 部位を指定して装備を作る (kind='area' で宙域限定品) */
  craftAreas() {
    const m = this.meta;
    if (!labLv(m, 'fg_area')) return [];
    return Object.keys(AREA_MAT).filter((a) => (m.area.clr[a] || 0) > 0 && BASES.some((b) => b.src === 'a:' + a && !b.set));
  },
  craftCostFor(kind, area) {
    const c = craftCost(kind === 'area' ? 'area' : 'normal');
    if (kind === 'area') c[AREA_MAT[area]] = AREA_CRAFT;
    return c;
  },
  craft(kind, slot, area) {
    const m = this.meta;
    if (!sysOn(m, 'forge')) return null;
    if (kind === 'area' && !this.craftAreas().includes(area)) return null;
    const c = this.craftCostFor(kind, area);
    if (!canPay(m, c)) return null;
    const ctx = { depth: Math.max(1, m.best), kind: 'boss', luck: (this.S.gearLuck || 0), pc: m.life.pc, area: area || 'origin' };
    let it;
    if (kind === 'area') {
      const pool = BASES.filter((b) => b.src === 'a:' + area && !b.set);
      const b = pool[Math.floor(this.rand() * pool.length)];
      let r = rollRarity({ ...ctx, kind: 'sp' }, this.rand);
      if (GRAR[r].i < Math.max(3, GRAR[b.r].i)) r = GRAR[b.r].i >= 3 ? b.r : 'e';
      it = makeItem(m, ctx, this.rand, { b: b.id, r });
    } else {
      it = makeItem(m, ctx, this.rand, { slot });
    }
    pay(m, c);
    m.life.craft = (m.life.craft || 0) + 1;
    this.addItem(it, 'craft');
    return it;
  },
  /** 素材合成。n 回分。成功した回数を返す */
  synth(id, n = 1, area = null) {
    const m = this.meta;
    const need = this.synthNeed(id);
    let k = 0;
    for (; k < n; k++) {
      if (id === 'd2p') { if ((m.mats.dust || 0) < need) break; m.mats.dust -= need; m.mats.prism = (m.mats.prism || 0) + 1; }
      else if (id === 'p2a') { if ((m.mats.prism || 0) < need) break; m.mats.prism -= need; m.mats.awk = (m.mats.awk || 0) + 1; }
      else if (id === 'area2p') {
        const key = AREA_MAT[area];
        if (!key || (m.mats[key] || 0) < need) break;
        m.mats[key] -= need; m.mats.prism = (m.mats.prism || 0) + 3;
      } else break;
    }
    return k;
  },

  // ───────── 衛星 ─────────
  satFormCap() { return satSlotCount(this.meta, (labLv(this.meta, 'st_slot1') ? 1 : 0) + (labLv(this.meta, 'st_slot2') ? 1 : 0)); },
  setFormation(list) {
    const m = this.meta;
    const cap = this.satFormCap();
    const out = [];
    for (const id of list) if (SAT_MAP[id] && m.sats.own[id] && !out.includes(id) && out.length < cap) out.push(id);
    m.sats.form = out;
    if (this.run) this.recalc();
    this.emit('formChange', {});
  },
  toggleSat(id) {
    const f = this.meta.sats.form;
    if (f.includes(id)) this.setFormation(f.filter((x) => x !== id));
    else {
      if (f.length >= this.satFormCap()) return false;
      this.setFormation([...f, id]);
    }
    return true;
  },
  canSatEvolve(id) {
    const def = SAT_MAP[id], o = this.meta.sats.own[id];
    return !!(def && o && o.lv >= satMaxLv(def) && (o.ev || 0) < 2);
  },
  satEvolve(id) {
    const m = this.meta, def = SAT_MAP[id], o = m.sats.own[id];
    if (!this.canSatEvolve(id)) return false;
    const c = satEvoCost(def, o);
    if ((o.sh || 0) < c.shard || (m.mats.prism || 0) < c.prism) return false;
    o.sh -= c.shard; m.mats.prism -= c.prism;
    o.ev = (o.ev || 0) + 1;
    m.life.satEvo = (m.life.satEvo || 0) + 1;
    if (this.run) this.recalc();
    return true;
  },

  // ───────── 必殺技 ─────────
  setArts(list) {
    const m = this.meta;
    const cap = artSlotCount(m);
    const out = [];
    for (const id of list) if (ART_MAP[id] && m.arts.own[id] && !out.includes(id) && out.length < cap) out.push(id);
    m.arts.eq = out;
    this.emit('artsChange', {});
  },
  toggleArt(id) {
    const e = this.meta.arts.eq;
    if (e.includes(id)) this.setArts(e.filter((x) => x !== id));
    else {
      if (e.length >= artSlotCount(this.meta)) return false;
      this.setArts([...e, id]);
    }
    return true;
  },
  artLevelUp(id) {
    const m = this.meta, o = m.arts.own[id];
    if (!o || o.lv >= ART_MAX || !pay(m, artLvCost(o))) return false;
    o.lv++;
    return true;
  },
  artEvolve(id) {
    const m = this.meta, o = m.arts.own[id];
    if (!o || o.lv < ART_MAX || o.ev || !pay(m, artEvoCost())) return false;
    o.ev = 1;
    m.life.artEvo = (m.life.artEvo || 0) + 1;
    return true;
  },

  // ───────── ビルドプリセット (装備・衛星・必殺技) ─────────
  presetSlots() { return PRESET_BASE + labLv(this.meta, 'au_preset'); },
  savePreset(i, name) {
    const m = this.meta;
    if (i < 0 || i >= this.presetSlots()) return false;
    m.presets[i] = {
      name: name || `ビルド${i + 1}`,
      eq: { ...m.gear.eq }, form: [...m.sats.form], arts: [...m.arts.eq], cond: { ...m.arts.cond },
      area: m.area.cur, pacts: [...(m.pact.on || [])], t: Date.now(),
    };
    return true;
  },
  loadPreset(i) {
    const m = this.meta, p = m.presets[i];
    if (!p) return false;
    const eq = {};
    for (const s in p.eq || {}) if (this.findItem(p.eq[s])) eq[s] = p.eq[s];
    m.gear.eq = eq;
    this.setFormation(p.form || []);
    this.setArts(p.arts || []);
    Object.assign(m.arts.cond, p.cond || {});
    if (!this.run) {
      if (p.area && AREA_MAP[p.area]) m.area.cur = p.area;
      if (Array.isArray(p.pacts)) m.pact.on = [...p.pacts];
    }
    this.gearChanged();
    return true;
  },
  /** 装備中のアイテムの部位 → item */
  eqMap() { const o = {}; for (const s of SLOTS) o[s.id] = equipped(this.meta, s.id); return o; },
  affPoolOf(it) { return affPool(it); },
};
