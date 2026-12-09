// v3 の戦闘・収集ロジック (Game クラスに混ぜ込む)。
// 装備・素材のドロップ / 衛星の編成と攻撃 / 必殺技 / 特殊ボスの能力 / 特殊戦 (ボスラッシュ・レイド) /
// 宇宙探索 (宙域ルール・踏破) / 契約 / 研究 / 隠し要素
import { N, ZERO } from './big.js';
import { zoneOf, SYNERGY, TAG_ORDER } from './data.js';
import { LAYERS } from './layers.js';
import {
  GEAR_MAP, GRAR, GR_ORDER, INV_CAP, MATS, AREA_MAT, makeItem, applyGear, itemScore, salvageValue, rollRarity, SLOTS, equipped, BASES, isCursed,
} from './gear.js';
import { SAT_MAP, SATS, satK, satP, satSlotCount, ART_MAP, artPow, artCd, artSlotCount, satMaxLv, satLvCost } from './sats.js';
import { AREA_MAP, AREAS, AREA_FIRST, DREAM_RULES, SPB, SPB_MAP, RAID_MAP, PACT_MAP, pactHeat, pactReward, areaZone, areaHpLog, areaUnlocked } from './world.js';
import { labApplyS, labLv, tickLab, RESEARCH, resAvail, resCost, resTime, labSlots } from './lab.js';
import { TITLE_MAP, activeCombos, ownedTitles } from './feats.js';
import { sysOn } from './unlock.js';

const LOG = Math.log10;
const lsum = (a, b) => {
  if (a === -Infinity) return b; if (b === -Infinity) return a;
  return a > b ? a + LOG(1 + 10 ** (b - a)) : b + LOG(1 + 10 ** (a - b));
};
const KIND_EL = { tap: 'tap', autotap: 'tap', double: 'tap', chase: 'tap', auto: 'sat', sat: 'sat', spirit: 'sat', burn: 'fire', flare: 'fire', shatter: 'frost', thunder: 'thunder', chain: 'thunder', art: 'art', break: 'art' };
const burnOn = (S) => { S.burnMax = Math.max(S.burnMax, 6); if (S.burnPct === 0) S.burnPct = 0.2; };
const frostOn = (S) => { S.frostMax = Math.max(S.frostMax, 10); if (S.frostAmp === 0) S.frostAmp = 0.03; if (S.shatterMul === 0) S.shatterMul = 8; };
const thunderOn = (S) => { S.thunderChance = Math.max(S.thunderChance, 0.05); };

/** 新しいメタ (v3 追加分) */
export function v3MetaDefaults() {
  return {
    gear: { inv: [], eq: {}, uid: 1, codex: {}, auto: { equip: false, salvage: -1, synth: false, keepNew: true }, got: 0 },
    mats: { dust: 0, prism: 0, awk: 0, scale: 0 },
    sats: { own: {}, form: [], auto: false },
    arts: { own: {}, eq: [], cond: {} },
    area: { cur: 'origin', clr: {}, best: {} },
    pact: { on: [] },
    lab: { rd: 0, rdTotal: 0, q: [], done: {}, auto: false },
    dex: { boss: {}, en: {}, hid: {} },
    arena: { keys: 1, raid: {}, rushBest: 0, infBest: 0, autoRush: false },
    title: { cur: null },
    prof: { frame: 'f_base' },
    presets: [],
    stop: { leg: false, rec: false, sp: false },
  };
}
export function v3LifeDefaults() {
  return {
    gearGot: 0, gearRar: -1, enh: 0, gEvo: 0, gAwk: 0, salv: 0, craft: 0, setMax: 0, satEvo: 0, satMaxed: 0, artUse: 0, artEvo: 0,
    spKills: 0, spByKind: {}, raidClear: 0, raidLvMax: 0, rushClear: 0, infBest: 0, heatMax: 0, dustTotal: 0, fastBoss: 0, guarded: 0,
  };
}
/** ラン状態の v3 項目を補う (旧セーブのランにも使う) */
export function ensureRunV3(r, meta) {
  if (!r) return r;
  r.area ||= 'origin';
  if (!AREA_MAP[r.area]) r.area = 'origin';
  r.pacts ||= [];
  r.heat = pactHeat(r.pacts);
  r.artCd ||= {};
  r.satT ||= []; r.satHit ||= []; r.satTgt ||= [];
  r.ev ||= null;
  for (const k of ['focusT', 'weakT', 'genT', 'arT', 'mirrorT', 'spiritT', 'spiritAcc', 'eclT', 'timeStopT', 'sealT', 'odT', 'spT', 'lastTapT', 'picks']) if (typeof r[k] !== 'number') r[k] = 0;
  r.weakMul ||= 1; r.genMul ||= 1; r.eclMul ||= 1; r.spiritMul ||= 1;
  r.shield ||= false;
  r.dream ||= null;
  r.cleared ||= false;
  r.rg ||= [];
  r.hidSeen ||= {};
  r.stats.gear ||= 0; if (typeof r.stats.rare !== 'number') r.stats.rare = -1;
  r.stats.mats ||= {};
  return r;
}

export const V3 = {
  // ───────── 基本 ─────────
  area() { const r = this.run; return AREA_MAP[(r && r.area) || this.meta.area.cur] || AREA_MAP.origin; },
  zoneAt(d) {
    const r = this.run;
    const a = r ? AREA_MAP[r.area] : null;
    if (!a || a.id === 'origin') return zoneOf(d);
    return areaZone(a, d);
  },
  /** 深度に依存する追加HP (無限深淵・深淵の契約) */
  depthHp(d) {
    const r = this.run, S = this.S;
    let h = 0;
    if (r) { const a = AREA_MAP[r.area]; if (a && a.endless) h += Math.floor(d / 50); }
    if (S.deepHp) h += Math.floor(d / 100);
    return h;
  },
  hasMat(k, n) { return (this.meta.mats[k] || 0) >= n; },
  addMat(k, n, mul = true) {
    if (!(n > 0)) return 0;
    let v = n * (mul ? this.S.matMul : 1);
    v = Math.floor(v) + (Math.random() < v % 1 ? 1 : 0);
    if (v <= 0) return 0;
    const m = this.meta;
    m.mats[k] = (m.mats[k] || 0) + v;
    if (k === 'dust') m.life.dustTotal = (m.life.dustTotal || 0) + v;
    if (this.run) this.run.stats.mats[k] = (this.run.stats.mats[k] || 0) + v;
    return v;
  },
  gainRd(n) {
    if (!sysOn(this.meta, 'lab') || !(n > 0)) return;
    const v = n * (this.S.rdMul || 1);
    this.meta.lab.rd += v; this.meta.lab.rdTotal += v;
  },
  hid(key) {
    const d = this.meta.dex;
    if (d.hid[key]) return false;
    d.hid[key] = Date.now();
    return true;
  },

  // ───────── 再計算 (recalc から呼ばれる) ─────────
  v3Pre(S, r, P) {
    const m = this.meta;
    labApplyS(m, S);
    const t = m.title.cur && TITLE_MAP[m.title.cur];
    if (t && ownedTitles(m).some((x) => x.id === t.id)) t.s(S);
    // 装備
    const half = r && r.pacts && r.pacts.includes('pc_bind');
    if (sysOn(m, 'gear') && !(this.probe && this.probe.gear)) {
      const depth = r ? r.maxDepth : 0;
      this.gearSets = r && r.chal === 'ch_rgear' ? applyGear(m, S, { items: r.rg, half, depth }) : applyGear(m, S, { half, depth });
      for (const gs of this.gearSets) if (gs.n > (m.life.setMax || 0) && gs.t > 0) m.life.setMax = gs.n;
    } else this.gearSets = [];
    // 星辰の共鳴
    this.combos = activeCombos(m);
    for (const c of this.combos) { c.s(S); if (this.hid('cb:' + c.id)) this._newHidden = { kind: 'combo', id: c.id }; }
    // 衛星の編成 (受動効果)
    this.buildFormation(S);
  },
  v3Post(S, r) {
    const m = this.meta;
    const a = AREA_MAP[r.area];
    if (a && a.rule) a.rule(S);
    if (r.dream && AREA_MAP[r.dream] && AREA_MAP[r.dream].rule) AREA_MAP[r.dream].rule(S);
    // 宙域の報酬補正: 硬い宙域ほど星核・階層ポイントが増える
    if (a && a.hp) {
      S.lgCore += a.hp * 0.5;
      for (let k = 1; k <= 5; k++) S.ptRun[k] += a.hp * 0.12;
    }
    if (a && a.endless) { const extra = LOG(1 + r.maxDepth / 100); S.lgCore += 2 * extra; S.matMul += r.maxDepth / 200; }
    // 契約
    for (const id of r.pacts) { const p = PACT_MAP[id]; if (p) p.apply(S); }
    if (r.heat > 0) {
      const rw = pactReward(r.heat);
      S.lgCore += rw.core; for (let k = 1; k <= 5; k++) S.ptRun[k] += rw.pt; S.matMul += rw.mat; S.gearLuck += rw.luck;
    }
    // 宙域の敵HP補正 (研究・称号で軽減)
    S.hpLgAdd2 += areaHpLog(a, r.depth, labLv(m, 'ar_nav') + (S.areaCut ? S.areaCut * 10 : 0));
    // 新しい試練
    if (r.chal === 'ch_nocrit') S.critNo = true;
    if (r.chal === 'ch_cardlim') S.slots = Math.min(S.slots, 5);
    if (r.chal === 'ch_onelife') S.oneLife = true;
    if (r.chal === 'ch_time') S.runLimit = S.runLimit ? Math.min(S.runLimit, 600) : 600;
  },

  // ───────── 衛星 ─────────
  buildFormation(S) {
    const m = this.meta, r = this.run;
    const out = [];
    if (sysOn(m, 'sats')) {
      const cap = Math.min(satSlotCount(m, (labLv(m, 'st_slot1') ? 1 : 0) + (labLv(m, 'st_slot2') ? 1 : 0)), S.satMax || 8);
      for (const id of m.sats.form) {
        if (out.length >= cap) break;
        const def = SAT_MAP[id], o = m.sats.own[id];
        if (!def || !o) continue;
        out.push({ id, def, o, lgK: LOG(satK(def, o)), p: satP(def, o) });
      }
    }
    if (r && r.chal === 'ch_noauto') out.length = 0;
    let sup = 0;
    for (const u of out) {
      const t = u.def.type;
      if (t === 'shield') S.guard += Math.min(0.6, u.p);
      else if (t === 'support') { sup += LOG(1 + u.p); S.tapMul *= 1 + u.p * 0.5; }
      else if (t === 'fire') burnOn(S);
      else if (t === 'frost') frostOn(S);
      else if (t === 'thunder') thunderOn(S);
    }
    this.form = out;
    this.satSup = sup;
  },
  satTick(dt) {
    const r = this.run, S = this.S;
    if (!this.form || !this.form.length || S.autoZero || S.mirrorSats) return;
    const spd = (S.satSpd || 1) * (r.odT > 0 ? 3 : 1);
    for (let i = 0; i < this.form.length; i++) {
      const u = this.form[i];
      r.satT[i] = (r.satT[i] || 0) + dt * spd;
      let guard = 0;
      while (r.satT[i] >= u.def.cd && guard++ < 6) {
        r.satT[i] -= u.def.cd;
        if (!this.run || r.queue.length || !r.enemy || r.warnT > 0) return;
        this.satFire(i, u);
      }
      if (r.satT[i] > u.def.cd * 2) r.satT[i] = u.def.cd;
    }
  },
  satBaseLog() {
    const S = this.S;
    return lsum(this.autoRawLog(), S.noTap ? -Infinity : this.tapRawLog() - 1) + this.globalLog() + S.satPow + (this.satSup || 0) + this.enemyAmpLog();
  },
  satFire(i, u, scale = 1) {
    const r = this.run, S = this.S, e = r.enemy;
    const t = u.def.type;
    let base = this.satBaseLog() + u.lgK + LOG(scale);
    let tier = 0;
    const boss = e.type === 'boss';
    if (S.autoCrit || t === 'crit') {
      tier = this.rollTier(this.critChanceNow());
      if (t === 'crit') tier = Math.min(S.tierCap, Math.max(1, tier) + Math.round(u.p));
      this.onCrit(tier);
    }
    this.emit('satShot', { i, type: t, tier });
    switch (t) {
      case 'missile': if (boss) base += LOG(u.p); break;
      case 'laser': {
        if (r.satTgt[i] === e) r.satHit[i] = Math.min(10, (r.satHit[i] || 0) + 1); else { r.satTgt[i] = e; r.satHit[i] = 0; }
        base += LOG(1 + u.p * r.satHit[i]);
        break;
      }
      case 'gravity': {
        if (!(e.ab && e.ab.pctRes)) {
          const f = e.sp ? 1 / 50 : boss ? 1 / 10 : 1;
          base = Math.max(base, Math.min(e.maxHp.l + LOG(u.p * f), base + PCT_CAP));
        }
        break;
      }
      case 'gold': this.addGold(this.killReward('normal').mul(u.p * scale), 'sat'); break;
      default: break;
    }
    if (t === 'drone') {
      const n = Math.max(1, Math.round(u.p));
      for (let k = 0; k < n; k++) {
        if (!this.run || r.queue.length || r.enemy !== e) return;
        this.deal(base + this.critLog(tier), 'sat', tier);
      }
      if (!this.run || r.queue.length) return;
      if (r.combo > 0) r.comboT = Math.max(r.comboT, S.comboWindow);
      this.elemOnHit(0.25);
      return;
    }
    this.deal(base + this.critLog(tier), 'sat', tier);
    if (!this.run || r.queue.length || r.enemy !== e) return;
    if (t === 'fire') this.addBurn(u.p * scale);
    else if (t === 'frost') this.addFrost(u.p * scale);
    else if (t === 'thunder' && this.rand() < Math.min(1, u.p)) this.thunder(0.5);
  },

  // ───────── 必殺技 ─────────
  artSlots() { return artSlotCount(this.meta); },
  equippedArts() { const m = this.meta; return (m.arts.eq || []).filter((id) => m.arts.own[id] && ART_MAP[id]).slice(0, this.artSlots()); },
  artReady(id) {
    const r = this.run;
    if (!r || !this.canAct()) return false;
    if (r.sealT > 0) return false;
    return !(r.artCd[id] > 0);
  },
  castArt(id, auto = false) {
    const r = this.run, m = this.meta;
    if (!sysOn(m, 'arts') || !this.equippedArts().includes(id) || !this.artReady(id)) return false;
    const def = ART_MAP[id], o = m.arts.own[id];
    const e = r.enemy;
    if (def.once && e && e.once && e.once[id]) return false;
    const pow = artPow(o, this.S);
    const ok = ART_FX[id] ? ART_FX[id](this, pow, def) : false;
    if (ok === false) return false;
    if (def.once && e) (e.once ||= {})[id] = true;
    if (this.run) r.artCd[id] = artCd(def, o, this.S);
    m.life.artUse = (m.life.artUse || 0) + 1;
    this.emit('art', { id, auto });
    return true;
  },
  artLog(mul) { return this.tapLog() + LOG(Math.max(1e-9, mul)) + this.enemyAmpLog(); },
  autoArts() {
    const r = this.run, m = this.meta;
    if (!r || r.queue.length || !labLv(m, 'au_art') || !r.enemy) return;
    const e = r.enemy;
    for (const id of this.equippedArts()) {
      const c = m.arts.cond[id] || 'off';
      if (c === 'off' || !this.artReady(id)) continue;
      const boss = e.type === 'boss';
      if (c === 'boss' && !boss) continue;
      if (c === 'sp' && !e.sp) continue;
      if (c === 'low' && !(boss && r.bossMax < Infinity && r.bossT < r.bossMax * 0.5)) continue;
      if (this.castArt(id, true)) break;
    }
  },

  // ───────── 特殊ボス ─────────
  pickSpecial(d) {
    const r = this.run, m = this.meta, S = this.S;
    const a = AREA_MAP[r.area];
    const once = (id) => !r.hidSeen[id];
    // 隠しボス
    if (d >= 77 && this.distinctCards() === 7 && once('hd_watcher')) return 'hd_watcher';
    if (d >= 50 && r.stats.golden >= 7 && once('hd_tyrant')) return 'hd_tyrant';
    if (d >= 120 && r.stats.time - (r.lastTapT || 0) >= 60 && r.stats.time > 60 && once('hd_ghost')) return 'hd_ghost';
    if (r.combo >= 1000 && once('hd_asura')) return 'hd_asura';
    // 宙域の主
    if (a && a.id !== 'origin' && (d % 50 === 0 || d === a.goal)) return 'ar_' + a.id;
    // 世界の守護者・輪廻の守護者
    if (!a || a.id === 'origin') { const g = SPB.find((b) => b.kind === 'guard' && b.depth === d); if (g) return g.id; }
    for (let k = 1; k <= 5; k++) if (LAYERS[k].T === d) return 'rn_' + k;
    const pc = m.life.pc;
    const roll = this.rand();
    if (d >= 1500 && (pc[5] || 0) >= 1 && roll < 0.01) return 'gn_echo';
    if (roll < 0.008) { const c = SPB.filter((b) => b.kind === 'myth' && d >= b.minD && (pc[b.pc] || 0) >= 1); if (c.length) return c[Math.floor(this.rand() * c.length)].id; }
    if (roll < 0.035 && d >= 80) { const c = SPB.filter((b) => b.kind === 'legend' && d >= b.minD); if (c.length) return c[Math.floor(this.rand() * c.length)].id; }
    void S;
    return null;
  },
  /** e を特殊ボスにする (能力・HP・時間) */
  makeSpecial(e, b, hl) {
    const r = this.run, S = this.S;
    e.sp = b.id; e.kind = b.kind; e.name = b.name;
    const extra = b.hp + (b.kind === 'area' && AREA_MAP[r.area] && AREA_MAP[r.area].endless ? Math.floor(r.depth / 100) : 0);
    hl += extra;
    e.hp = e.maxHp = N.fromLog(hl);
    e.ab = { ...b.ab, ...S.bossAb };
    if (b.id.startsWith('hd_')) r.hidSeen[b.id] = true;
    return b.time;
  },
  initAbilities(e) {
    const ab = e.ab;
    if (!ab) return;
    e.form = 1;
    e.bar = ab.barrier ? e.maxHp.mul(ab.barrier) : ZERO; e.barT = 0;
    if (ab.summon) { e.adds = ab.summon; e.addMax = e.maxHp.mul(0.03); e.addHp = e.addMax; }
    e.mirPh = 0; e.abT = 0; e.sealT = 0;
    if (ab.dream) this.dreamShift(e);
  },
  dreamShift(e) {
    const pool = ['tapRes', 'satRes', 'critRes', 'regen', 'cap'];
    for (const k of pool) delete e.ab[k];
    const k = pool[Math.floor(this.rand() * pool.length)];
    e.ab[k] = k === 'regen' ? 0.015 : k === 'cap' ? 0.05 : 1;
    e.dreamK = k;
  },
  /** 能力によるダメージ補正。null を返すとダメージ無効 */
  abMod(e, a, kind, tier) {
    const ab = e.ab, r = this.run;
    const el = KIND_EL[kind];
    if (ab.absorb && el && (ab.absorb === 'all' ? (el === 'fire' || el === 'frost' || el === 'thunder') : ab.absorb === el)) {
      if (!e.hp.zero) e.hp = N.min(e.maxHp, e.hp.add(e.maxHp.mul(0.002)));
      if (!this._absorbT || this._absorbT < r.stats.time - 1) { this._absorbT = r.stats.time; this.emit('absorb', { el }); }
      return null;
    }
    const S = this.S, keep = 1 - Math.min(1, S.pierce || 0); // 貫通: 耐性・障壁を無視する割合
    if (ab.weak && ab.weak === el) a += 2 + (S.weakBonus || 0);
    const mirTap = ab.mirror && e.mirPh === 0, mirSat = ab.mirror && e.mirPh === 1;
    if ((ab.tapRes || mirTap) && el === 'tap') a -= 2 * keep;
    if ((ab.satRes || mirSat) && el === 'sat') a -= 2 * keep;
    if (ab.critRes && tier > 0) a -= 0.5 * this.critLog(tier) * keep;
    if (r.arT > 0) a += LOG(3);
    // 眷属: いる間は本体への被ダメージ×0.1
    if (e.adds > 0) {
      const amt = N.fromLog(a);
      if (kind === 'break' || amt.gte(e.addHp)) {
        e.adds = kind === 'break' ? 0 : e.adds - 1; e.addHp = e.addMax;
        this.emit('addKill', { left: e.adds });
      } else e.addHp = e.addHp.sub(amt);
      a -= 1;
    }
    if (ab.cap) a = Math.min(a, e.maxHp.l + LOG(ab.cap));
    // 障壁
    if (e.bar && !e.bar.zero) {
      if (!(tier >= 2 || kind === 'break')) a -= LOG(5) * keep;
      const amt = N.fromLog(a);
      if (kind === 'break' || amt.gte(e.bar)) {
        const left = kind === 'break' ? null : amt.sub(e.bar);
        e.bar = ZERO; e.barT = 12;
        this.emit('barrier', { broken: true });
        if (!left) return a;
        return left.zero ? null : left.l;
      }
      e.bar = e.bar.sub(amt);
      return null;
    }
    return a;
  },
  /** 形態変化。true を返すと撃破を取り消す */
  formChange(e) {
    const ab = e.ab;
    if (!ab || !ab.forms || (e.form || 1) >= ab.forms) return false;
    const r = this.run;
    e.form = (e.form || 1) + 1;
    e.hp = e.maxHp;
    if (ab.regen) ab.regen *= 1.5;
    if (ab.barrier) { e.bar = e.maxHp.mul(ab.barrier); e.barT = 0; }
    if (ab.summon) { e.adds = ab.summon; e.addHp = e.addMax; }
    if (ab.haste) ab.haste = Math.min(2.5, ab.haste * 1.15);
    if (r.bossMax < Infinity) { r.bossMax *= 1.3; r.bossT = Math.min(r.bossMax, r.bossT + r.bossMax * 0.35); }
    this.emit('form', { e, form: e.form });
    return true;
  },
  /** ボス能力の時間経過 */
  abTick(dt) {
    const r = this.run, e = r.enemy;
    if (!e || !e.ab || e.hp.zero) return;
    const ab = e.ab;
    if (ab.regen && r.arT <= 0) e.hp = N.min(e.maxHp, e.hp.add(e.maxHp.mul(ab.regen * dt)));
    if (ab.barrier && e.bar && e.bar.zero && e.barT > 0) {
      e.barT -= dt;
      if (e.barT <= 0) { e.bar = e.maxHp.mul(ab.barrier); this.emit('barrier', { broken: false }); }
    }
    e.abT = (e.abT || 0) + dt;
    if (ab.mirror && e.abT >= 8) { e.abT = 0; e.mirPh = 1 - (e.mirPh || 0); this.emit('mirror', { ph: e.mirPh }); }
    if (ab.dream && e.abT >= 10) { e.abT = 0; this.dreamShift(e); this.emit('dreamShift', { k: e.dreamK }); }
    if (ab.seal) {
      e.sealT = (e.sealT || 0) + dt;
      if (e.sealT >= 20) { e.sealT = 0; r.sealT = 6; this.emit('seal', {}); }
    }
  },
  /** 特殊ボス撃破の報酬と記録 */
  spKill(e) {
    const r = this.run, m = this.meta, b = SPB_MAP[e.sp];
    if (!b) return;
    const dx = m.dex.boss[b.id] || (m.dex.boss[b.id] = { k: 0, t: 0, f: Date.now() });
    const first = dx.k === 0;
    dx.k++;
    const time = Math.max(0.1, Math.round(r.spT * 10) / 10); // 一撃で倒しても 0 秒にはしない
    if (time > 0 && (!dx.t || time < dx.t)) dx.t = Math.round(time * 10) / 10;
    m.life.spKills = (m.life.spKills || 0) + 1;
    m.life.spByKind[b.kind] = (m.life.spByKind[b.kind] || 0) + 1;
    if (time > 0 && (!m.life.fastBoss || time < m.life.fastBoss)) m.life.fastBoss = Math.round(time * 10) / 10;
    const loot = 1 + 0.3 * labLv(m, 'bs_loot');
    const rew = {};
    rew.prism = this.addMat('prism', (first ? 10 : 2 + Math.floor(this.rand() * 3)) * loot);
    if (first || this.rand() < 0.3) rew.awk = this.addMat('awk', (first ? 2 : 1) * loot);
    const a = AREA_MAP[r.area];
    if (a && a.mat) rew[a.mat] = this.addMat(a.mat, 5 * loot);
    // 鍵
    this.addKey(1);
    this.gainRd(10);
    // 撃破報酬: 特殊ボスの装備
    if (sysOn(m, 'gear')) {
      if (b.gear && (first || this.rand() < 0.25)) this.dropGear('sp', { b: b.gear });
      else this.dropGear('sp');
    }
    if (sysOn(m, 'sats') && this.rand() < 0.35) this.dropSat('sp');
    // 必殺技 (種類ごとの初撃破)
    if (sysOn(m, 'arts') && (m.life.spByKind[b.kind] === 1)) {
      const art = Object.values(ART_MAP).find((x) => x.src === 'b:' + b.kind);
      if (art) this.grantArt(art.id);
    }
    if (m.stop.sp && labLv(m, 'au_stop') && m.auto.run) { m.auto.run = false; this.emit('autoStop', { why: '特殊ボスを撃破' }); }
    this.emit('spKill', { b, first, time, rew });
  },

  // ───────── 装備・衛星・必殺技の入手 ─────────
  gearCtx(kind) {
    const r = this.run, m = this.meta, S = this.S;
    return { depth: r ? r.maxDepth : m.best, kind, luck: (S.gearLuck || 0), pc: m.life.pc, area: r ? r.area : 'origin' };
  },
  dropGear(kind, o = {}) {
    const m = this.meta;
    if (!sysOn(m, 'gear')) return null;
    const ctx = this.gearCtx(kind);
    if (o.depth) ctx.depth = o.depth;
    const it = makeItem(m, ctx, this.rand, o);
    return this.addItem(it, kind);
  },
  addItem(it, src = '') {
    const m = this.meta, g = m.gear, r = this.run;
    const b = GEAR_MAP[it.b];
    const ri = GRAR[it.r].i;
    const isNew = !(it.b in g.codex);
    if (isNew || g.codex[it.b] < ri) g.codex[it.b] = Math.max(ri, g.codex[it.b] ?? -1);
    m.life.gearGot = (m.life.gearGot || 0) + 1;
    if (ri > (m.life.gearRar ?? -1)) m.life.gearRar = ri;
    if (r) { r.stats.gear++; if (ri > r.stats.rare) r.stats.rare = ri; }
    // 自動分解 (図鑑に無い新装備・セット装備は残す)
    const A = g.auto;
    if (labLv(m, 'au_salv') && A.salvage >= 0 && ri <= A.salvage && !(A.keepNew && isNew) && !b.set && src !== 'hidden') {
      const v = this.salvage(it, true);
      this.emit('gear', { it, salvaged: true, dust: v.dust, src, isNew });
      return it;
    }
    g.inv.push(it);
    let equippedNow = false;
    if (labLv(m, 'au_equip') && A.equip && !isCursed(it)) {
      const cur = equipped(m, b.slot);
      if (!cur || itemScore(it) > itemScore(cur) * 1.001) { g.eq[b.slot] = it.u; equippedNow = true; this.refreshGear(); }
    }
    if (g.inv.length > INV_CAP) this.trimInventory();
    if (ri >= 4 && m.stop.leg && labLv(m, 'au_stop') && m.auto.run) { m.auto.run = false; this.emit('autoStop', { why: `${GRAR[it.r].name}の装備を入手` }); }
    this.emit('gear', { it, isNew, src, equipped: equippedNow });
    return it;
  },
  trimInventory() {
    const g = this.meta.gear;
    const eqSet = new Set(Object.values(g.eq));
    while (g.inv.length > INV_CAP) {
      let worst = -1, ws = Infinity;
      for (let i = 0; i < g.inv.length; i++) {
        const x = g.inv[i];
        if (x.k || x.f || eqSet.has(x.u)) continue;
        const s = itemScore(x) + GRAR[x.r].i * 2;
        if (s < ws) { ws = s; worst = i; }
      }
      if (worst < 0) break;
      const [x] = g.inv.splice(worst, 1);
      this.salvage(x, true, true);
      this.emit('invFull', {});
    }
  },
  salvage(it, raw = false, removed = false) {
    const m = this.meta, g = m.gear;
    if (!raw && (it.k || Object.values(g.eq).includes(it.u))) return null;
    if (!removed) { const i = g.inv.indexOf(it); if (i >= 0) g.inv.splice(i, 1); }
    const v = salvageValue(it);
    const mul = 1 + 0.25 * labLv(m, 'fg_salv');
    const dust = Math.round(v.dust * mul);
    this.addMat('dust', dust, false);
    if (v.prism) this.addMat('prism', v.prism, false);
    m.life.salv = (m.life.salv || 0) + 1;
    return { dust, prism: v.prism };
  },
  refreshGear() { if (this.run) this.recalc(); },
  dropSat(kind) {
    const m = this.meta, r = this.run;
    if (!sysOn(m, 'sats')) return null;
    const pc = m.life.pc;
    const ok = (s) => !s.src || (s.src.startsWith('a:') ? r && r.area === s.src.slice(2) : s.src === 'raid' ? kind === 'raid' : s.src === 'L2' ? (pc[2] || 0) >= 1 : false);
    const rar = rollRarity({ depth: r ? r.maxDepth : m.best, kind: kind === 'raid' ? 'sp' : kind, luck: this.S.gearLuck || 0, pc }, this.rand);
    let pool = SATS.filter((s) => ok(s) && GRAR[s.r].i <= GRAR[rar].i);
    if (!pool.length) pool = SATS.filter((s) => !s.src && s.r === 'n');
    // 宙域・レイド限定品を優先
    const special = pool.filter((s) => s.src);
    const pickFrom = special.length && this.rand() < 0.5 ? special : pool;
    const s = pickFrom[Math.floor(this.rand() * pickFrom.length)];
    return this.grantSat(s.id);
  },
  grantSat(id) {
    const m = this.meta;
    const own = m.sats.own;
    const isNew = !own[id];
    if (isNew) {
      own[id] = { lv: 0, ev: 0, sh: 0 };
      if (m.sats.form.length < satSlotCount(m, (labLv(m, 'st_slot1') ? 1 : 0) + (labLv(m, 'st_slot2') ? 1 : 0))) { m.sats.form.push(id); if (this.run) this.recalc(); }
    } else own[id].sh = (own[id].sh || 0) + 1;
    this.emit('sat', { id, isNew });
    return id;
  },
  grantArt(id) {
    const m = this.meta;
    if (!ART_MAP[id]) return false;
    if (m.arts.own[id]) return false;
    m.arts.own[id] = { lv: 0, ev: 0 };
    if (m.arts.eq.length < artSlotCount(m)) m.arts.eq.push(id);
    this.emit('artGet', { id });
    return true;
  },
  /** 解放直後に最初の衛星・必殺技を渡す (何度呼んでもよい) */
  grantStarters() {
    const m = this.meta;
    if (sysOn(m, 'sats') && !Object.keys(m.sats.own).length) { this.grantSat('t_lux'); this.grantSat('t_bit'); }
    if (sysOn(m, 'arts')) for (const a of Object.values(ART_MAP)) {
      if (a.src === 'start' && !m.arts.own[a.id]) this.grantArt(a.id);
      if (a.src.startsWith('d:') && m.best >= +a.src.slice(2) && !m.arts.own[a.id]) this.grantArt(a.id);
    }
    if (sysOn(m, 'arena') && m.arena.keys < 1 && !m.seen.arenaKey) { m.arena.keys = 1; m.seen.arenaKey = true; }
  },
  addKey(n) {
    const m = this.meta;
    if (!sysOn(m, 'arena')) return;
    const cap = 3 + labLv(m, 'bs_key');
    m.arena.keys = Math.min(cap, (m.arena.keys || 0) + n);
  },
  keyCap() { return 3 + labLv(this.meta, 'bs_key'); },

  // ───────── 撃破時 (kill から呼ばれる) ─────────
  onKillV3(e, n) {
    const r = this.run, m = this.meta, S = this.S;
    // 図鑑 (敵)
    const nm = e.type === 'golden' ? e.name.replace(/^黄金の/, '') : e.name;
    if (!e.ev) m.dex.en[nm] = (m.dex.en[nm] || 0) + n;
    const a = AREA_MAP[r.area];
    const gearOn = sysOn(m, 'gear');
    if (e.type === 'boss') {
      this.addMat('dust', 3 + Math.floor(e.depth / 25));
      if (this.rand() < 0.08) this.addMat('prism', 1);
      if (a && a.mat) this.addMat(a.mat, 1 + (this.rand() < 0.5 ? 1 : 0));
      if (S.allMats) { const ks = Object.values(AREA_MAT); this.addMat(ks[Math.floor(this.rand() * ks.length)], 1); }
      this.gainRd(1 + Math.floor(e.depth / 100));
      if (m.life.bossKills % 25 === 0) this.addKey(1);
      if (e.sp) this.spKill(e);
      else if (gearOn) {
        // 最初のボスは必ず武器を落とす (装備の紹介)
        if (!m.life.gearGot) this.dropGear('boss', { slot: 'weapon', r: 'u' });
        else if (this.rand() < 0.45 * S.gearDrop) this.dropGear('boss');
      }
      if (!e.sp && sysOn(m, 'sats') && this.rand() < 0.04 * S.gearDrop) this.dropSat('boss');
      // 隠し: 迷子の星の護符
      if (r.lives === 1 && r.bossT <= 1 && r.bossT >= 0 && this.hid('g:am_hidden')) this.hiddenGear('am_hidden');
      // 夢幻宇宙: ボスごとに別の宙域のルール
      if (a && a.dream || r.chal === 'ch_dream') { r.dream = DREAM_RULES[Math.floor(this.rand() * DREAM_RULES.length)]; this.emit('dream', { id: r.dream }); }
      // 試練「無作為の装備」: ボスを倒すたび装備が入れ替わる
      if (r.chal === 'ch_rgear') this.rollRandomGear();
    } else if (e.type === 'elite') {
      this.addMat('dust', 1 + (this.rand() < 0.5 ? 1 : 0));
      if (a && a.mat && this.rand() < 0.25) this.addMat(a.mat, 1);
      if (gearOn && this.rand() < 0.08 * S.gearDrop) this.dropGear('elite');
      if (sysOn(m, 'sats') && this.rand() < 0.005 * S.gearDrop) this.dropSat('elite');
    } else if (e.type === 'golden') {
      this.addMat('dust', 2);
      if (gearOn && this.rand() < 0.05 * S.gearDrop) this.dropGear('elite');
    } else if (gearOn && this.rand() < 0.0025 * S.gearDrop) this.dropGear('normal');
  },
  hiddenGear(id) {
    const m = this.meta;
    const it = makeItem(m, { ...this.gearCtx('sp'), depth: Math.max(m.best, this.run ? this.run.maxDepth : 1) }, this.rand, { b: id, r: 'l' });
    this.addItem(it, 'hidden');
    this.emit('hidden', { kind: 'gear', id });
  },
  hiddenSat(id) {
    if (!this.hid('s:' + id)) return;
    this.grantSat(id);
    this.emit('hidden', { kind: 'sat', id });
  },
  rollRandomGear() {
    const r = this.run, m = this.meta;
    const ctx = this.gearCtx('boss');
    const uid = m.gear.uid;
    r.rg = SLOTS.map((s) => makeItem(m, ctx, this.rand, { slot: s.id }));
    m.gear.uid = uid; // 一時的な装備なので番号は消費しない
    this.recalc();
  },

  // ───────── 深度の進行 (advance から呼ばれる) ─────────
  onAdvanceV3() {
    const r = this.run, m = this.meta;
    const a = AREA_MAP[r.area];
    if (a) {
      if ((m.area.best[a.id] || 0) < r.depth) m.area.best[a.id] = r.depth;
      if (!r.cleared && a.goal && r.depth >= a.goal && !r.chal) this.areaClear(a);
    }
    if (r.depth === 100 && r.heat > (m.life.heatMax || 0)) m.life.heatMax = r.heat;
    // 隠し要素
    if (r.depth === 100 && this.distinctCards() <= 3 && this.hid('g:c_hidden')) this.hiddenGear('c_hidden');
    if (r.depth === 50 && r.picks === 0 && sysOn(m, 'sats')) this.hiddenSat('t_echo');
    if (sysOn(m, 'arts')) for (const ar of Object.values(ART_MAP)) if (ar.src.startsWith('d:') && r.depth === +ar.src.slice(2) && !m.arts.own[ar.id]) this.grantArt(ar.id);
  },
  areaClear(a) {
    const r = this.run, m = this.meta;
    r.cleared = true;
    const first = !(m.area.clr[a.id] > 0);
    m.area.clr[a.id] = (m.area.clr[a.id] || 0) + 1;
    const rew = {};
    if (first) {
      const f = AREA_FIRST[a.id] || {};
      for (const k in f) if (MATS[k]) rew[k] = this.addMat(k, f[k], false);
      if (f.sat && sysOn(m, 'sats')) { this.grantSat(f.sat); rew.sat = f.sat; }
      if (f.art && sysOn(m, 'arts')) { this.grantArt(f.art); rew.art = f.art; }
      // 宙域限定の装備 (英雄以上)
      if (sysOn(m, 'gear') && a.id !== 'origin') {
        const pool = BASES.filter((b) => b.src === 'a:' + a.id && !b.set);
        if (pool.length) { const b = pool[Math.floor(this.rand() * pool.length)]; rew.gear = this.dropGear('sp', { b: b.id, r: GRAR[b.r].i >= 3 ? b.r : 'e' }); }
      }
    } else {
      const mul = 1 + 0.5 * labLv(m, 'ar_rew');
      if (a.mat) rew[a.mat] = this.addMat(a.mat, 10 * mul, false);
      rew.prism = this.addMat('prism', 5 * mul, false);
    }
    this.gainRd(20);
    this.emit('areaClear', { a, first, rew });
  },

  // ───────── 特殊戦 (ボスラッシュ・無限ボスラッシュ・レイド) ─────────
  canEvent() {
    const r = this.run;
    return !!(r && !r.ev && !r.queue.length && r.enemy && r.enemy.type !== 'boss' && r.warnT <= 0 && !r.chal);
  },
  startEvent(kind, id = null) {
    const r = this.run, m = this.meta;
    if (!this.canEvent() || (m.arena.keys || 0) < 1) return false;
    if (kind === 'raid' && (!sysOn(m, 'raid') || !RAID_MAP[id])) return false;
    m.arena.keys--;
    // 報酬は「今のランがどれだけ深いか」で目減りする (出撃直後の浅い深度で挑んでも旨味が少ない)
    const top = Math.max(10, r.maxDepth);
    const f = Math.max(0.25, Math.min(1, top / Math.max(30, 0.6 * m.best)));
    r.ev = { kind, id, wave: 0, ret: { depth: r.depth, kills: r.kills, farming: r.farming }, t: 0, dmg: ZERO, f };
    this.spawnEvent();
    this.emit('evStart', { kind, id });
    return true;
  },
  spawnEvent() {
    const r = this.run, S = this.S, ev = r.ev;
    const top = Math.max(10, r.maxDepth);
    let d, name, ab = null, time = 20, hl;
    if (ev.kind === 'raid') {
      const def = RAID_MAP[ev.id];
      const lv = this.meta.arena.raid[ev.id] || 0;
      d = Math.max(10, Math.floor(top / 10) * 10);
      hl = this.bossHpLogAt(d) + def.hp + 0.5 * lv;
      ab = { ...def.ab, forms: def.forms, weak: def.weak };
      name = `${def.name} Lv${lv + 1}`; time = 90;
    } else {
      const w = ev.wave;
      d = ev.kind === 'rush' ? Math.max(10, Math.floor((top - 30) / 10) * 10 + 4 * w) : Math.max(10, Math.floor((top - 20) / 10) * 10 + 6 * w);
      hl = this.bossHpLogAt(d);
      const z = this.zoneAt(d);
      name = `第${w + 1}戦 ${z.boss}`;
      if (w % 5 === 4) {
        const pool = SPB.filter((b) => b.kind === 'legend' || (ev.kind === 'inf' && w >= 20 && b.kind === 'myth'));
        const b = pool[Math.floor(this.rand() * pool.length)];
        ab = { ...b.ab }; name = `第${w + 1}戦 ${b.name}`; hl += b.hp;
      }
      time = Math.max(12, Math.min(S.bossTime, 25));
    }
    const z = this.zoneAt(d);
    const hp = N.fromLog(hl);
    const e = { type: 'boss', hp, maxHp: hp, depth: d, seed: this.rand(), name, zone: z.baseIndex, hue: ev.kind === 'raid' ? 350 : z.hue, ev: ev.kind };
    if (ab) { e.ab = ab; e.sp = null; this.initAbilities(e); }
    r.enemy = e; r.depth = d;
    r.bossT = time; r.bossMax = time; r.warnT = 1; r.spT = 0;
    r.burn = 0; r.frost = 0;
    this.emit('bossWarn', e);
    this.emit('spawn', e);
  },
  bossHpLogAt(d) {
    const S = this.S;
    return LOG(6) + (0.2 * (d - 1) + 0.0002 * (d - 1) ** 2) + S.hpLgAdd + LOG(11) + S.bossHpLg + this.depthHp(d);
  },
  evKill(e) {
    const r = this.run, ev = r.ev;
    ev.wave++;
    if (ev.kind === 'raid') { this.endEvent(true); return; }
    if (ev.kind === 'rush' && ev.wave >= 10) { this.endEvent(true); return; }
    this.emit('evWave', { wave: ev.wave });
    this.spawnEvent();
  },
  endEvent(win) {
    const r = this.run, m = this.meta, ev = r.ev;
    if (!ev) return;
    const rew = {};
    const e = r.enemy;
    const f = ev.f || 1;
    if (ev.kind === 'raid') {
      const def = RAID_MAP[ev.id];
      const lv = m.arena.raid[ev.id] || 0;
      const forms = (e && e.ab && e.ab.forms) || 3;
      const p = win ? 1 : e ? Math.max(0, Math.min(1, ((e.form || 1) - 1 + (1 - 10 ** (e.hp.l - e.maxHp.l))) / forms)) : 0;
      rew.p = p;
      rew.scale = this.addMat('scale', Math.floor(p * 12 * (1 + 0.3 * lv) * f), false);
      rew.prism = this.addMat('prism', Math.floor(p * 25 * f), false);
      if (p >= 0.5) rew.awk = this.addMat('awk', 1 + Math.floor(lv / 3), false);
      if (win) {
        m.arena.raid[ev.id] = lv + 1;
        m.life.raidClear = (m.life.raidClear || 0) + 1;
        m.life.raidLvMax = Math.max(m.life.raidLvMax || 0, lv + 1);
        rew.gear = this.dropGear('raid');
        if (this.rand() < 0.3) rew.sat = this.dropSat('raid');
        if (m.life.raidClear === 1 && sysOn(m, 'arts')) this.grantArt('a_phoenix');
      }
      void def;
    } else {
      const w = ev.wave;
      rew.dust = this.addMat('dust', 15 * w * (w + 1) / 2 * f, false);
      rew.prism = this.addMat('prism', Math.floor(w * (w + 1) / 4 * f), false);
      if (ev.kind === 'rush') {
        if (win) { rew.awk = this.addMat('awk', f >= 0.5 ? 2 : 1, false); m.life.rushClear = (m.life.rushClear || 0) + 1; rew.gear = this.dropGear('sp'); }
        m.arena.rushBest = Math.max(m.arena.rushBest || 0, w);
      } else {
        rew.awk = this.addMat('awk', Math.floor(w / 10), false);
        m.arena.infBest = Math.max(m.arena.infBest || 0, w);
        m.life.infBest = Math.max(m.life.infBest || 0, w);
        if (w >= 10) rew.gear = this.dropGear('sp');
      }
    }
    // 元のステージへ戻る
    r.depth = ev.ret.depth; r.kills = ev.ret.kills; r.farming = ev.ret.farming;
    r.ev = null;
    r.bossT = 0;
    this.spawnEnemy(ZERO);
    this.emit('evEnd', { kind: ev.kind, id: ev.id, win, wave: ev.wave, rew });
  },

  // ───────── 時間経過 (update から呼ばれる) ─────────
  updateV3(dt) {
    const r = this.run, S = this.S;
    if (r.ev) r.ev.t += dt;
    if (r.enemy && r.enemy.type === 'boss' && r.warnT <= 0) r.spT += dt;
    for (const id in r.artCd) if (r.artCd[id] > 0) r.artCd[id] = Math.max(0, r.artCd[id] - dt);
    for (const k of ['focusT', 'weakT', 'genT', 'arT', 'mirrorT', 'eclT', 'sealT', 'odT']) if (r[k] > 0) r[k] = Math.max(0, r[k] - dt);
    if (r.timeStopT > 0) r.timeStopT = Math.max(0, r.timeStopT - dt);
    if (r.warnT > 0 || r.queue.length) return;
    this.abTick(dt);
    if (!this.run) return;
    // 星霊
    if (r.spiritT > 0) {
      r.spiritT -= dt; r.spiritAcc += dt;
      while (r.spiritAcc >= 0.5) {
        r.spiritAcc -= 0.5;
        if (!this.run || r.queue.length) return;
        this.deal(this.autoLog() + LOG(r.spiritMul * 0.5) + this.enemyAmpLog(), 'spirit', 0);
      }
    }
    if (!this.run) return;
    this.satTick(dt);
    if (!this.run) return;
    // 時間制限 (契約・試練)
    if (S.runLimit && r.stats.time >= S.runLimit && !r.ev) { this.emit('timeUp', {}); this.endRun('time'); }
  },

  // ───────── ラン外も含む時間経過 (tick から呼ばれる、1秒ごと) ─────────
  tickV3() {
    const m = this.meta;
    // 研究
    const done = tickLab(m);
    if (done.length) { this.refreshPerm(); this.emit('labDone', { ids: done }); }
    if (m.lab.auto && labLv(m, 'au_lab') && m.lab.q.length < labSlots(m)) {
      let best = null, bc = Infinity;
      for (const rs of RESEARCH) {
        if (!resAvail(m, rs, sysOn)) continue;
        const lv = (m.lab.done[rs.id] || 0) + m.lab.q.filter((x) => x.id === rs.id).length;
        const c = resCost(rs, lv);
        if (c <= m.lab.rd && c < bc) { bc = c; best = rs; }
      }
      if (best) this.startResearch(best.id);
    }
    // 自動合成
    if (m.gear.auto.synth && labLv(m, 'au_synth') && (m.mats.dust || 0) > 600) {
      const need = this.synthNeed('d2p');
      const n = Math.floor(((m.mats.dust || 0) - 300) / need);
      if (n > 0) { m.mats.dust -= n * need; m.mats.prism = (m.mats.prism || 0) + n; }
    }
    // 自動整備 (衛星)
    if (m.sats.auto && labLv(m, 'au_sat')) {
      for (let g = 0; g < 10; g++) {
        let best = null, bc = Infinity;
        for (const id of m.sats.form) {
          const def = SAT_MAP[id], o = m.sats.own[id];
          if (!def || !o || o.lv >= satMaxLv(def)) continue;
          const c = this.satCost(def, o);
          if (c.shard && (o.sh || 0) < c.shard) continue;
          if (c.dust < bc) { bc = c.dust; best = id; }
        }
        if (!best || (m.mats.dust || 0) - bc < 200) break;
        if (!this.satLevelUp(best)) break;
      }
    }
    // 隠し必殺技
    if (!m.arts.own.a_cosmos && sysOn(m, 'arts') && (m.life.artUse || 0) >= 500 && Object.values(m.area.clr).filter((v) => v > 0).length >= 8) {
      if (this.hid('a:a_cosmos')) { this.grantArt('a_cosmos'); this.emit('hidden', { kind: 'art', id: 'a_cosmos' }); }
    }
    if (this._newHidden) { this.emit('hidden', this._newHidden); this._newHidden = null; }
    if (this._hidRe) { this._hidRe = false; if (this.hid('g:re_hidden')) this.hiddenGear('re_hidden'); }
    const r = this.run;
    if (r) {
      this.autoArts();
      // 自動特殊戦
      if (m.arena.autoRush && labLv(m, 'au_arena') && (m.arena.keys || 0) >= this.keyCap() && this.canEvent()) this.startEvent('rush');
    }
    this.grantStarters();
  },
  satCost(def, o) {
    const c = satLvCost(def, o);
    c.dust = Math.ceil(c.dust * (1 - 0.15 * labLv(this.meta, 'st_maint')));
    return c;
  },
  satLevelUp(id) {
    const m = this.meta, def = SAT_MAP[id], o = m.sats.own[id];
    if (!def || !o || o.lv >= satMaxLv(def)) return false;
    const c = this.satCost(def, o);
    if ((m.mats.dust || 0) < c.dust || (c.shard && (o.sh || 0) < c.shard)) return false;
    m.mats.dust -= c.dust;
    if (c.shard) o.sh -= c.shard;
    o.lv++;
    if (o.lv >= satMaxLv(def)) m.life.satMaxed = (m.life.satMaxed || 0) + 1;
    if (this.run) this.recalc();
    return true;
  },
  synthNeed(id) {
    const cut = 1 - 0.2 * labLv(this.meta, 'fg_synth');
    return Math.ceil({ d2p: 120, p2a: 40, area2p: 10 }[id] * cut);
  },
  startResearch(id) {
    const m = this.meta, rs = RESEARCH.find((x) => x.id === id);
    if (!rs || !sysOn(m, 'lab') || !resAvail(m, rs, sysOn)) return false;
    if (m.lab.q.length >= labSlots(m) + 2) return false;
    const lv = (m.lab.done[id] || 0) + m.lab.q.filter((x) => x.id === id).length;
    const c = resCost(rs, lv);
    if (m.lab.rd < c) return false;
    m.lab.rd -= c;
    m.lab.q.push({ id, t: resTime(rs, lv), s: 0 });
    tickLab(m);
    return true;
  },
  /** 出撃前の宙域・契約の妥当性 */
  runSetup() {
    const m = this.meta;
    let area = m.area.cur;
    if (!sysOn(m, 'map') || !AREA_MAP[area] || !areaUnlocked(m, AREA_MAP[area])) area = 'origin';
    const pacts = sysOn(m, 'pact') ? (m.pact.on || []).filter((id) => PACT_MAP[id] && (!PACT_MAP[id].req || (m.life.heatMax || 0) >= PACT_MAP[id].req)) : [];
    return { area, pacts };
  },
  /** 統計: シナジーが3つ最終段階 (隠し装備) */
  checkSynHidden(tiers) {
    let full = 0;
    for (const t of TAG_ORDER) if (tiers[t] >= SYNERGY[t].length) full++;
    if (full >= 3 && !this.meta.dex.hid['g:re_hidden'] && sysOn(this.meta, 'gear')) this._hidRe = true;
  },
};

// ───────────── 必殺技の効果 ─────────────
const bossTarget = (g) => { const e = g.run.enemy; return e && e.type === 'boss'; };
/** 割合ダメージは自分の火力の 100 倍まで (深度に関係なく倒せてしまうのを防ぐ) */
export const PCT_CAP = 2;
const pctHit = (g, nonBoss, boss, sp) => {
  const e = g.run.enemy;
  if (!e) return false;
  if (e.ab && e.ab.pctRes) return -Infinity;
  const f = e.sp ? sp : e.type === 'boss' ? boss : nonBoss;
  return e.hp.l + Math.log10(f);
};
export const ART_FX = {
  a_meteor: (g, p) => { for (let i = 0; i < 8; i++) { if (!g.run || g.run.queue.length) break; const t = g.rollTier(g.critChanceNow()); g.onCrit(t); g.deal(g.artLog(6 * p) + g.critLog(t), 'art', t); } },
  a_bless: (g, p) => { const r = g.run; r.blessT = Math.max(r.blessT, 12 * Math.sqrt(p) * g.S.blessDur); },
  a_rush: (g) => { const r = g.run; if (r.rushT > 0) { r.rushT += 3; return; } r.rush = 100; r.rushReady = true; g.startRush(); },
  a_salvo: (g, p) => {
    if (!g.form || !g.form.length || g.S.autoZero) return false;
    const n = Math.round(3 + p);
    for (let k = 0; k < n; k++) for (let i = 0; i < g.form.length; i++) { const r = g.run; if (!r || r.queue.length || !r.enemy) return; g.satFire(i, g.form[i]); }
  },
  a_focus: (g, p) => { g.run.focusT = 6 + 2 * p; },
  a_rapid: (g, p) => { const n = Math.round(25 + 5 * p); for (let i = 0; i < n; i++) { if (!g.run || !g.canAct()) break; g.tap(true); } },
  a_alch: (g, p) => { g.addGold(g.killReward('normal').mul(120 * p), 'art'); },
  a_gravity: (g, p) => { const own = g.artLog(20 * p); g.deal(Math.max(own, Math.min(pctHit(g, 0.25, 0.02, 0.005), own + PCT_CAP)), 'art', 0); },
  a_weak: (g, p) => { g.run.weakT = 8; g.run.weakMul = 10 * p; },
  a_finale: (g, p) => { const t = g.rollTier(g.critChanceNow()); g.onCrit(t); g.deal(g.artLog(2000 * p) + g.critLog(t), 'art', t); },
  a_inferno: (g, p) => {
    const S = g.S, r = g.run;
    if (S.burnMax <= 0) burnOn(S);
    r.burn = S.burnMax; r.burnT = 3;
    g.deal(g.burnLog() + Math.log10(40 * 5 * p) + g.enemyAmpLog(), 'flare', 0);
    g.emit('flare', {});
  },
  a_zero: (g, p) => {
    const S = g.S;
    if (S.frostMax <= 0) frostOn(S);
    g.deal(g.tapLog() + Math.log10(Math.max(8, S.shatterMul) * 5 * p) + g.enemyAmpLog() + S.elemLg, 'shatter', 0);
    g.emit('shatter', { amount: ZERO });
  },
  a_thor: (g, p) => { const n = Math.round(6 + 2 * p); for (let i = 0; i < n; i++) { if (!g.run || g.run.queue.length || !g.run.enemy) break; g.thunder(1); } },
  a_overdrive: (g, p) => { if (!g.form || !g.form.length) return false; g.run.odT = 8 + 2 * p; },
  a_harvest: (g, p) => { g.addMat('dust', 4 * p); if (Math.random() < 0.2) g.addMat('prism', 1); },
  a_void: (g) => {
    const e = g.run.enemy;
    if (!e) return false;
    const own = g.artLog(50);
    if (e.type !== 'boss') { g.deal(Math.min(e.hp.l + 0.01, own + PCT_CAP + 1), 'art', 0); return; }
    const pc = pctHit(g, 1, 0.03, 0.01);
    if (pc === -Infinity) return false;
    g.deal(Math.min(pc, own + PCT_CAP), 'art', 0);
  },
  a_resonance: (g, p) => { let t = 0; for (const k in (g.synTiers || {})) t += g.synTiers[k]; g.deal(g.artLog(10 * p * (1 + t)), 'art', 0); },
  a_unseal: (g) => { g.run.sealT = 0; const e = g.run.enemy; if (e) e.sealT = 0; g.addRush(50); },
  a_mirror: (g, p) => { g.run.mirrorT = 8 + 2 * p; },
  a_collapse: (g) => {
    const e = g.run.enemy;
    if (!e) return false;
    if (e.ab && e.ab.pctRes) return false;
    const f = e.sp ? 0.04 : e.type === 'boss' ? 0.1 : 0.5;
    g.deal(Math.min(e.hp.l + Math.log10(f), g.artLog(50) + PCT_CAP), 'art', 0);
  },
  a_rewind: (g, p) => {
    const r = g.run, e = r.enemy;
    if (!bossTarget(g) || r.bossMax === Infinity || (e.ab && e.ab.timeRes)) return false;
    const add = (8 + 2 * p) * (e.sp ? 0.5 : 1);
    r.bossT = Math.min(r.bossMax, r.bossT + add);
  },
  a_time: (g, p) => {
    const r = g.run, e = r.enemy;
    if (!bossTarget(g) || r.bossMax === Infinity || (e.ab && e.ab.timeRes)) return false;
    r.timeStopT = (4 + p) * (e.sp ? 0.5 : 1);
  },
  a_genesis: (g, p) => { g.run.genT = 12; g.run.genMul = 100 * p; },
  a_break: (g, p) => { g.deal(g.artLog(60 * p), 'break', 0); },
  a_antiregen: (g) => { g.run.arT = 15; },
  a_shield: (g) => { if (g.run.shield) return false; g.run.shield = true; },
  a_summon: (g, p) => { g.run.spiritT = 12; g.run.spiritMul = 3 * p; },
  a_starfall: (g) => { const r = g.run; if (r.star) return false; r.starT = 0; g.updateStar(0); },
  a_phoenix: (g) => { const r = g.run; if (r.lives < g.S.lives) g.healLife(1); else { r.rush = 100; r.rushReady = true; } },
  a_combo: (g, p) => { const r = g.run; r.combo += Math.round(80 + 20 * p); r.comboT = g.S.comboWindow; if (r.combo > r.stats.maxCombo) r.stats.maxCombo = r.combo; },
  a_cosmos: (g, p) => {
    const S = g.S, r = g.run;
    if (S.burnMax > 0) r.burn = S.burnMax;
    if (S.frostMax > 0) r.frost = Math.max(0, S.frostMax - 1);
    g.addRush(100);
    const t = Math.min(S.tierCap, g.rollTier(g.critChanceNow()) + 2);
    g.onCrit(t);
    g.deal(g.artLog(10000 * p) + g.critLog(t), 'art', t);
  },
  a_eclipse: (g, p) => { g.run.eclT = 10; g.run.eclMul = 3 * p; },
};
export { burnOn, frostOn, GR_ORDER };
