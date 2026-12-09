// ゲームロジック本体 (DOM非依存: シミュレーションからも利用)
// 大きな量 (光子・HP・ダメージ・コスト・星核・階層ポイント) はすべて巨大数 N (log10 表現) で扱う。
import { N, ZERO, ONE } from './big.js';
import {
  baseStats, CARDS, CARD_MAP, SYNERGY, UPGRADES, UPGRADE_MAP, META, META_MAP, asBaseRate, AS_UNLOCK,
  CORES, CORE_MAP, ROUTES, ROUTE_MAP, RARITY, ACHIEVEMENTS, zoneOf, TAG_ORDER,
  FUSIONS, EVO_PERK, SETS,
} from './data.js';
import {
  LAYERS, SKILLS, SKILL_MAP, computePerm, layerBaseLog, nodeCost, nodeReqMet, nodeVisible,
  CHALLENGES, CHAL_MAP, chalGoal, CHAL_MAX, chalTotal, chalKinds, FURNACES, furnCost, furnRateLog,
  LAWS, lawCost, codexPct, masteryStars, newPerm,
} from './layers.js';
import { weightedPick } from './util.js';
import { SPB_MAP } from './world.js';
import { sysOn } from './unlock.js';
import { FORGE } from './forge.js';
import { labLv } from './lab.js';
import { STARMAP, SM_MAP, smCost, smCanLevel } from './constel.js';
import { V3, v3MetaDefaults, v3LifeDefaults, ensureRunV3 } from './v3game.js';
import { installFeats } from './feats.js';
import { BUILD_MAP, detectBuilds } from './builds.js';

installFeats();

/** 「交響曲」などコンボ数に比例して累積する倍率の上限コンボ (自動光撃でコンボが際限なく伸びるため) */
export const COMBO_K_CAP = 5000;
export const BAL = {
  hp0: 6, hpA: 0.2, hpB: 0.0002,
  g0: 0.7, gR: 0.915,
  need: 4,
  eliteHp: 4.5, bossHp: 11, goldenHp: 0.6,
  eliteGold: 5, bossGold: 14, goldenGold: 10,
  autoBase: 4,
  cLin: 2, cK: 0.004, cAlpha: 0.25,
  warn: 1.4,
};

const COMBO_MILESTONES = [10, 25, 50, 100, 150, 200, 300, 500, 750, 1000, 1500, 2000, 3000, 5000, 7500, 10000];
const LOG = Math.log10;
const lgs = (x) => (x > 0 ? Math.log10(x) : -Infinity);
/** log10(10^a + 10^b) */
function lsum(a, b) {
  if (a === -Infinity) return b; if (b === -Infinity) return a;
  return a > b ? a + LOG(1 + 10 ** (b - a)) : b + LOG(1 + 10 ** (a - b));
}

export function hpLog(d) { const x = d - 1; return BAL.hpA * x + BAL.hpB * x * x; }
export function enemyHpLog(d) { return LOG(BAL.hp0) + hpLog(d); }
export function enemyHpAt(d) { return N.fromLog(enemyHpLog(d)); }
export function enemyGoldLog(d) { return LOG(BAL.g0) + hpLog(d) * BAL.gR; }
export function enemyGoldAt(d) { return N.fromLog(enemyGoldLog(d)); }
/** 強化の基礎値 (log10)。stepAdd: 10Lvごとの倍率への加算 */
export function upValueLog(id, L, stepAdd = 0) {
  const u = UPGRADE_MAP[id];
  if (id === 'tap') return L <= 0 ? -Infinity : LOG(L) + Math.floor(L / u.step) * LOG(u.stepMul + stepAdd);
  if (id === 'auto') return L <= 0 ? -Infinity : LOG(BAL.autoBase * L) + Math.floor(L / u.step) * LOG(u.stepMul + stepAdd);
  return lgs(L);
}
export function coreRewardAt(depth) {
  // 線形部分 (序盤の安定感) + 敵HPの桁数に連動する指数部分 (深く潜るほど爆発的に増える)
  const lin = N.fromNumber(BAL.cLin * depth);
  const ex = N.fromLog(LOG(BAL.cK) + BAL.cAlpha * hpLog(depth) + 0.5 * LOG(Math.max(1, depth)));
  return lin.add(ex).floor();
}

export function newLayerState() { return { pts: ZERO, total: ZERO, count: 0, best: 0, sk: {}, off: {} }; }
export function defaultAuto() {
  return {
    buy: true, boss: true, card: true, route: true, meta: true, run: true, stall: 40, policy: 'rarity',
    pOn: [false, true, true, true, true, true], pRatio: [0, 1, 1, 1, 1, 1],
    s1: true, s2: true, s3: true, s4: true, furnace: true, law: true,
  };
}
export function newMeta() {
  const L = {};
  for (let k = 1; k <= 5; k++) L[k] = newLayerState();
  return {
    v: 3,
    cores: ZERO, best: 0, up: {}, core: 'white', ach: {}, hints: {}, bestByCore: {},
    life: {
      kills: 0, taps: 0, runs: 0, stars: 0, golden: 0, bossKills: 0, maxHit: ZERO, maxCombo: 0, maxTier: 0, legendary: 0, synMax: 0,
      playTime: 0, coresEarned: ZERO, pc: [0, 0, 0, 0, 0, 0], myth: 0, evo: 0, awaken: 0, fusion: 0, sets: 0, hidden: 0,
      codexPct: 0, chal: 0, chalKinds: 0, autoRuns: 0,
      ...v3LifeDefaults(),
    },
    discovered: {},
    L, codex: {}, hist: [], inherit: [], auto: defaultAuto(),
    chal: {}, furnace: { e: ZERO, lv: [0, 0, 0] }, laws: {}, universe: 0, seen: {},
    ...v3MetaDefaults(),
  };
}

export class Game {
  constructor(meta, rng = Math.random) {
    this.meta = meta;
    this.rand = rng;
    this.run = null;
    this.S = baseStats();
    this.P = computePerm(meta);
    this.tagCounts = {};
    this.handlers = {};
    this.autoRush = false;
    this.achTimer = 0;
    this.income = ZERO; // 光子/秒 (移動平均)
    this._incomeAcc = ZERO; this._incomeT = 0;
    this._autoT = 0; this._metaAutoT = 0;
    this.autoRestart = false;
    this.activeSets = [];
    this.form = []; this.gearSets = []; this.combos = []; this.satSup = 0;
    this.asOn = true; // 自動光撃の ON/OFF (設定から反映)
  }

  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  emit(ev, d) { const h = this.handlers[ev]; if (h) for (const f of h) f(d); }

  /** 永続ボーナスを再集計 (スキル習得・リセット・図鑑更新などの後に呼ぶ) */
  refreshPerm() {
    this.P = computePerm(this.meta);
    this.Pvoid = null;
    if (this.run) this.recalc();
  }
  permFor(run) {
    if (this.probe && this.probe.perm) return (this._emptyP ||= newPerm());
    if (run && run.chal === 'ch_void') return (this.Pvoid ||= computePerm(this.meta, { noL1: true }));
    return this.P;
  }

  // ───────── 星図 (星核で強化) ─────────
  metaLv(id) { return this.meta.up[id] || 0; }
  metaCost(id) { return smCost(SM_MAP[id], this.metaLv(id)); }
  metaUnlocked(id) { const m = SM_MAP[id]; return !!m && smCanLevel(this.meta, m); }
  buyMeta(id) {
    const m = SM_MAP[id];
    if (!m) return false;
    const lv = this.metaLv(id);
    if (lv >= m.max || !this.metaUnlocked(id)) return false;
    const c = this.metaCost(id);
    if (this.meta.cores.lt(c)) return false;
    this.meta.cores = this.meta.cores.sub(c);
    this.meta.up[id] = lv + 1;
    return true;
  }
  /** 星核で星図を自動強化 (安い順・主力を優先) */
  autoSpendMeta(limit = 3000) {
    let n = 0;
    for (; n < limit; n++) {
      let best = null, bestC = Infinity;
      for (const m of STARMAP) {
        const lv = this.metaLv(m.id);
        if (lv >= m.max || !this.metaUnlocked(m.id)) continue;
        let c = this.metaCost(m.id).l;
        if (m.id === 'm_tap' || m.id === 'm_auto' || m.id === 'm_power') c += LOG(0.7);
        else if (m.max === 1) c += LOG(0.5); // 1回きりの強力なノードは優先
        if (c < bestC) { bestC = c; best = m.id; }
      }
      if (!best || !this.buyMeta(best)) break;
    }
    return n;
  }
  coreUnlocked(id) { return this.meta.best >= CORE_MAP[id].req; }

  // ───────── ラン開始/再開 ─────────
  startRun(coreId = this.meta.core, opts = {}) {
    if (!this.coreUnlocked(coreId)) coreId = 'white';
    const core = CORE_MAP[coreId];
    const P = this.P;
    const chal = opts.chal && CHAL_MAP[opts.chal] && this.chalAvail(opts.chal) ? opts.chal : null;
    const r = this.run = {
      v: 2, core: coreId, depth: 1, maxDepth: 1, startDepth: 1, kills: 0, farming: false,
      photons: ZERO, up: {}, cards: {}, evo: {}, lives: 3, rerolls: 1,
      combo: 0, comboT: 0, rush: 0, rushT: 0, rushReady: false,
      burn: 0, burnT: 0, frost: 0, charge: 0, starRead: 0, ocT: 0, oc: 0,
      gluttony: 0, massProd: 0, blessT: 0, revives: 0, factoryT: 0, autoTapT: 0,
      star: null, starT: 22, bossT: 0, warnT: 0,
      route: null, coreBonus: 0, queue: [], enemy: null,
      autoT: 0, burnTickT: 0, cloudT: 0, flareT: 0, farmT: 0, lastProgT: 0,
      chal, monoTag: null, sets: [], v3: true,
      stats: { kills: 0, taps: 0, maxHit: ZERO, maxCombo: 0, crits: 0, bossKills: 0, bossFails: 0, stars: 0, golden: 0, shatters: 0, dmg: ZERO, time: 0, maxTier: 0 },
    };
    this.Pvoid = null;
    const su = this.runSetup();
    r.area = chal ? 'origin' : (opts.area || su.area);
    r.pacts = chal ? [] : su.pacts;
    ensureRunV3(r, this.meta);
    const Pr = this.permFor(r);
    for (const u of UPGRADES) r.up[u.id] = u.start;
    const head = (chal === 'ch_void' ? 0 : this.metaLv('m_head') * 5) + Pr.head;
    r.up.tap += head; r.up.auto += head;
    if (core.up) for (const k in core.up) r.up[k] += core.up[k];
    for (const id in core.start) r.cards[id] = core.start[id];
    // 星紋継承 (試練「無紋」では無効)
    if (Pr.inherit > 0 && chal !== 'ch_nocard') {
      let n = 0;
      for (const id of this.meta.inherit || []) {
        if (n >= Pr.inherit) break;
        const c = CARD_MAP[id];
        if (!c || c.r === 'F' || !this.meta.codex[id]) continue;
        if (!r.cards[id]) r.cards[id] = 1;
        n++;
      }
    }
    // 開始深度 (近道): 最高到達深度の半分まで
    let warp = Math.min(Pr.warp, Math.floor(this.meta.best / 2));
    warp = Math.floor(warp / 10) * 10;
    if (chal) warp = 0;
    if (warp >= 10) { r.depth = warp + 1; r.maxDepth = r.depth; r.startDepth = r.depth; }
    this.recalc();
    r.lives = this.S.lives;
    r.rerolls = this.S.rerolls;
    this.meta.core = coreId;
    // 開始時の光子
    const goldN = Pr.startGold + (warp >= 10 ? 40 : 0);
    if (goldN > 0) r.photons = this.killReward('normal', r.depth).mul(goldN);
    if (Pr.startRush) { r.rush = 100; r.rushReady = true; }
    if (chal === 'ch_rgear') this.rollRandomGear();
    if (chal === 'ch_dream') r.dream = 'crimson';
    for (const k of [1, 2, 3, 4, 5]) if (this.meta.L[k].best < r.depth) this.meta.L[k].best = r.depth;
    const picks = (chal === 'ch_void' ? 0 : this.metaLv('m_first')) + Pr.startPicks + Math.min(12, Math.floor(warp / 10));
    for (let i = 0; i < picks; i++) this.queueCard(i < Math.floor(warp / 10) ? 'warp' : 'start');
    this.spawnEnemy(ZERO);
    this.emit('runStart', r);
    return r;
  }

  loadRun(run) {
    ensureRunV3(run, this.meta);
    for (const u of UPGRADES) if (typeof run.up[u.id] !== 'number' || !(run.up[u.id] >= 0)) run.up[u.id] = u.start;
    this.run = run;
    this.Pvoid = null;
    this.recalc();
    if (!run.enemy) this.spawnEnemy(ZERO);
  }

  // ───────── ステータス再計算 ─────────
  recalc() {
    const r = this.run;
    const S = baseStats();
    const P = this.permFor(r);
    const voidChal = r && r.chal === 'ch_void';
    const pb = this.probe || {};
    if (!voidChal && !pb.star) for (const m of STARMAP) { const lv = this.metaLv(m.id); if (lv > 0) m.apply(S, Math.min(lv, m.max)); }
    this.v3Pre(S, r, P);
    // 永続ボーナス (階層スキル・試練・炉・律・図鑑)
    S.critChance += P.critChance; S.critDmg += P.critDmg; S.critTierBonus += P.critTier; S.luck += P.luck;
    S.comboCap += P.comboCap; S.comboPer += P.comboPer; S.comboWindow += P.comboWin;
    S.rushDur += P.rushDur; S.rushMul += P.rushMul;
    S.bossTime += P.bossTime; S.lives += P.lives; S.rerolls += P.rerolls; S.choices += P.choices; S.slots += P.slots;
    S.starRate += P.starRate; S.starPower += P.starPower; S.goldenChance += P.golden;
    S.overkill = Math.max(S.overkill, P.overkill); S.depthGrow += P.depthGrow;
    S.timeGrow += P.timeGrow; S.timeCap += P.timeCap; S.need += P.need;
    S.stepTap += P.stepTap; S.stepAuto += P.stepAuto; S.growthCut += P.growthCut;
    S.evoBoost *= P.evoBoost; S.fusionMul *= P.fusionMul; S.setMul *= P.setMul; S.setNeed = Math.min(S.setNeed, P.setNeed);
    S.asRateMul *= 1 + (P.asSpd || 0); S.asLg += P.asLg || 0; S.asTier += P.asTier || 0;
    if (!r) { this.S = S; return S; }
    const core = CORE_MAP[r.core];
    if (core.tapMul) S.tapMul *= core.tapMul;
    if (core.coreMul) S.coreMul *= core.coreMul;
    // 通常強化 (効果と節目のボーナス)
    for (const u of UPGRADES) {
      const L = r.up[u.id] || 0;
      if (L <= 0 || (pb.up && u.id !== 'tap' && u.id !== 'auto')) continue;
      if (u.apply) u.apply(S, L);
      if (u.miles) for (const [lv, , fn] of u.miles) if (L >= lv) fn(S);
    }
    // 星紋
    const counts = {};
    let evoTotal = 0, myth = 0;
    for (const id in r.cards) {
      const c = CARD_MAP[id]; const lv = r.cards[id];
      if (!c || lv <= 0) continue;
      const times = c.r === 'F' ? S.fusionMul : 1;
      if (!pb.cards) for (let i = 0; i < times; i++) c.apply(S, lv);
      const evo = (r.evo && r.evo[id]) || 0;
      if (evo > 0) {
        const f = RARITY[c.r].f * S.evoBoost;
        for (let e = 0; e < evo; e++) EVO_PERK[c.tag].a(S, f);
        evoTotal += evo;
      }
      if (RARITY[c.r].rank >= 5 && c.r !== 'F') myth++;
      const add = (c.r === 'F' ? 3 : lv) + 2 * evo;
      for (const t of c.tags) counts[t] = (counts[t] || 0) + add;
    }
    S.evoTotal = evoTotal; S.mythCount = myth;
    for (const t in S.tagAdd) counts[t] = (counts[t] || 0) + S.tagAdd[t];
    if (S.mirror) {
      let top = null; for (const t of TAG_ORDER) if ((counts[t] || 0) > (counts[top] || 0)) top = t;
      if (top) counts[top] += 2;
    }
    // セット効果
    const prevSets = r.sets || [];
    const sets = [];
    for (const st of SETS) {
      let n = 0; for (const id of st.cards) if (r.cards[id]) n++;
      if (n >= S.setNeed) { if (!pb.sets) for (let i = 0; i < S.setMul; i++) st.apply(S); sets.push(st.id); }
    }
    if (!this.probe) {
      for (const id of sets) if (!prevSets.includes(id)) { this.meta.life.sets++; this.emit('set', { id }); }
      r.sets = sets; this.activeSets = sets;
    }
    // シナジー
    const prevTiers = this.synTiers || {};
    const tiers = {};
    const need = P.synNeed || 0;
    for (const tag of TAG_ORDER) {
      const n = counts[tag] || 0; let t = 0;
      for (const s of SYNERGY[tag]) if (n >= Math.max(1, s.n - need)) { if (!pb.syn) s.apply(S); t++; }
      if (S.synBonus > 0 && t > 0) for (let i = 0; i < S.synBonus && t < SYNERGY[tag].length; i++) { if (!pb.syn) SYNERGY[tag][t].apply(S); t++; }
      tiers[tag] = t;
      if (this.probe) continue;
      if (t > (prevTiers[tag] || 0) && this.synTiers) this.emit('synergy', { tag, tier: t });
      if (t > this.meta.life.synMax) this.meta.life.synMax = t;
    }
    if (!this.probe) {
      this.synTiers = tiers;
      this.tagCounts = counts;
      this.checkSynHidden(tiers);
    }
    // ビルド共鳴 (判定は tick で数秒ごと)
    if (!pb.builds) for (const id of r.builds || []) { const b = BUILD_MAP[id]; if (b) b.apply(S, this); }
    // 航路
    if (r.route) {
      const rt = ROUTE_MAP[r.route];
      S.enemyHpMul *= rt.hp; S.goldMul *= rt.gold;
      if (rt.need) S.stageNeedMul *= rt.need;
      if (rt.bossTime) S.bossTime += rt.bossTime;
      if (rt.cost) S.costMul *= rt.cost;
      if (rt.star) S.starRate *= rt.star;
      if (rt.rush) { S.rushGain *= rt.rush; S.rushMul += 2; }
    }
    this.v3Post(S, r);
    // 試練の制約
    if (r.chal === 'ch_noauto') S.autoZero = true;
    if (r.chal === 'ch_notap') S.noTap = true;
    if (r.chal === 'ch_poor') S.goldMul *= 1e-4;
    if (r.chal === 'ch_swift') { S.bossTimeMul = (S.bossTimeMul || 1) / 3; S.lives = 1; }
    // ルール変更
    if (P.rules.noAuto) S.autoZero = true;
    if (P.rules.oneLife) S.lives = 1;
    // 派生
    if (S.critHalf) S.critChance *= 0.5;
    if (S.thunderOver && S.thunderChance > 1) {
      S.thunderChains += Math.floor((S.thunderChance - 1) / 0.2);
      S.thunderChance = 1;
    }
    S.bossTime = Math.max(8, S.bossTime * (S.bossTimeMul || 1) * P.bossTimeMul);
    if (r.chal === 'ch_swift') S.bossTime = Math.max(5, S.bossTime);
    if (P.rules.shortBoss) S.bossTime = 8;
    S.lives = Math.max(1, S.lives);
    if (P.rules.oneLife || r.chal === 'ch_swift' || S.oneLife) S.lives = 1;
    S.choices = Math.max(1, S.choices);
    if (S.noReroll) S.rerolls = 0;
    // 対数倍率 (巨大になりうる部分)
    S.gStatic = LOG(S.allMul) + S.lgAll + P.lgAll;
    if (P.rules.invert) { S.gStatic += 3 * Math.max(0, LOG(Math.max(1e-9, S.critChance * S.critDmg * S.critDmgMul))); }
    S.tapLgMul = LOG(1 + S.tapAdd) + LOG(S.tapMul) + S.lgTap + P.lgTap;
    S.autoLgMul = LOG(1 + S.autoAdd) + LOG(S.autoMul) + S.lgAuto + P.lgAuto;
    S.goldLg = LOG((1 + S.goldAdd) * S.goldMul) + S.lgGold + P.lgGold;
    S.critLg = LOG(S.critDmg * S.critDmgMul) + P.lgCrit + S.lgCritAdd;
    S.elemLg = P.lgElem + S.lgElemAdd;
    S.costLg = LOG(S.costMul) + P.lgCost;
    S.coreLg = LOG(S.coreMul) + S.lgCore + P.lgCore;
    S.hpLgAdd = LOG(S.enemyHpMul) + P.lgHp + S.hpLgAdd2;
    S.bossHpLg = P.lgBossHp + S.lgBoss;
    S.ptLg = [0, 1, 2, 3, 4, 5].map((k) => P.lgPt[k] + (S.ptRun[k] || 0));
    this.S = S;
    if (r.lives > S.lives) r.lives = S.lives;
    return S;
  }

  // ───────── 数値計算 (log10) ─────────
  totalUpLevels() { const u = this.run.up; let n = 0; for (const k in u) n += u[k] || 0; return n; }
  /** その強化が解放済みか (最高深度・機能の解放) */
  upVisible(id) {
    const u = UPGRADE_MAP[id], m = this.meta;
    if (!u) return false;
    if (u.need && m.best < u.need && !(this.run && this.run.up[id] > 0)) return false;
    if (u.sys && !sysOn(m, u.sys)) return false;
    return true;
  }
  // ───────── 自動光撃 ─────────
  asUnlocked() { return this.meta.best >= AS_UNLOCK || (this.S.autoTap || 0) > 0; }
  /** 自動光撃の毎秒の回数 (OFF・試練などで 0) */
  asRate() {
    const r = this.run, S = this.S;
    if (!r || !this.asOn || S.noTap || !this.asUnlocked()) return 0;
    const base = (this.meta.best >= AS_UNLOCK ? asBaseRate(r.up.asSpd || 0) : 0) + (S.autoTap || 0);
    return Math.min(400, base * S.asRateMul * (r.rushT > 0 ? 1.5 : 1));
  }
  /** 自動光撃の1回あたりのダメージ (log10、会心・コンボを除く) */
  asHitLog() { return this.tapLog() + this.S.asLg; }
  distinctCards() { let n = 0; for (const id in this.run.cards) if (this.run.cards[id] > 0) n++; return n; }
  /** 全体倍率 (log10)。ラン中の状態で変化する要素を含む */
  globalLog() {
    const S = this.S, r = this.run, P = this.permFor(r);
    let m = S.gStatic;
    if (S.investor) m += LOG(1 + S.investor * this.totalUpLevels());
    if (S.gluttony) m += LOG(1 + 0.01 * r.gluttony);
    if (r.rushT > 0) m += LOG(S.rushMul);
    if (r.blessT > 0) m += LOG(5 * S.blessMul);
    if (S.burnAll && r.burn > 0) m += S.burnAll * Math.floor(r.burn);
    if (S.comboHigh && r.combo >= 100) m += LOG(1 + S.comboHigh);
    if (S.comboK) m += S.comboK * Math.min(r.combo, COMBO_K_CAP);
    if (P.comboBig && r.combo >= 500) m += P.comboBig;
    if (S.loneMul > 1 && this.distinctCards() <= 10) m += LOG(S.loneMul);
    if (S.lowLifeMul > 1 && r.lives === 1) m += LOG(S.lowLifeMul);
    if (S.wealthDmg) m += LOG(1 + S.wealthDmg * Math.max(0, r.photons.l));
    if (S.variety) { let v = 0; for (const t of TAG_ORDER) if (this.tagCounts[t] > 0) v++; m += S.variety * v; }
    if (S.evoDmg) m += S.evoDmg * (S.evoTotal || 0);
    if (P.mythDmg) m += P.mythDmg * (S.mythCount || 0);
    if (S.depthGrow) m += S.depthGrow * (r.depth - 1);
    if (S.timeGrow) m += LOG(Math.min(1 + S.timeGrow * (r.stats.time / 60), 1 + S.timeCap));
    if (r.enemy && r.enemy.type === 'boss' && S.bossDmgMul > 1) m += LOG(S.bossDmgMul);
    if (r.enemy && r.enemy.sp && S.spBossDmg > 1) m += LOG(S.spBossDmg);
    if (S.openMul && r.stats.time < 90) m += S.openMul;
    if (r.weakT > 0) m += LOG(r.weakMul);
    if (r.wpOn > 0) m += LOG(S.wpMul);
    if (r.genT > 0) m += LOG(r.genMul);
    return m;
  }
  autoRawLog() {
    const S = this.S, r = this.run;
    if (S.autoZero) return -Infinity;
    let d = upValueLog('auto', r.up.auto, S.stepAuto) + S.autoLgMul;
    if (S.massProd) d += LOG(1 + S.massProd * r.massProd);
    if (r.ocT > 0) d += LOG(1 + r.oc);
    if (S.upAutoMul) d += S.upAutoMul * this.totalUpLevels();
    if (S.satSpd !== 1) d += LOG(S.satSpd);
    return d;
  }
  autoLog() { return this.autoRawLog() + this.globalLog(); }
  autoDps() { return N.fromLog(this.autoLog()); }
  tapRawLog() {
    const S = this.S, r = this.run;
    let d = upValueLog('tap', r.up.tap, S.stepTap) + S.tapLgMul;
    if (S.tapFromAuto) d = lsum(d, this.autoRawLog() + LOG(S.tapFromAuto));
    if (S.burnTap) d += LOG(1 + S.burnTap * Math.floor(r.burn));
    if (S.burnMaxTap && S.burnMax > 0 && r.burn >= S.burnMax) d += LOG(1 + S.burnMaxTap);
    return d;
  }
  tapLog() { return this.tapRawLog() + this.globalLog(); }
  tapBase() { return N.fromLog(this.tapLog()); }
  comboMul() {
    const S = this.S, c = this.run.combo;
    let eff = Math.min(c, S.comboCap);
    if (S.comboInfinite && c > S.comboCap) eff = S.comboCap + (c - S.comboCap) * 0.5;
    return 1 + eff * S.comboPer;
  }
  enemyAmpLog() {
    const S = this.S, f = Math.floor(this.run.frost);
    if (f <= 0 || S.frostMax <= 0) return 0;
    return S.frostExp ? f * LOG(1 + S.frostAmp) : LOG(1 + f * S.frostAmp);
  }
  critChanceNow() {
    const S = this.S, r = this.run, P = this.permFor(r);
    if (P.rules.invert) return 0;
    if (S.critNo) return 0;
    return S.critChance + (r.rushT > 0 ? S.rushCrit : 0) + r.starRead + (r.lives === 1 ? S.lowLifeCrit : 0) + (r.eclT > 0 ? 0.3 : 0);
  }
  /** 会心段階を決める。bonus: 会心したときに加える段階 (自動光撃・追撃など) */
  rollTier(chance, bonus = 0) {
    const S = this.S;
    let t = Math.floor(chance);
    if (this.rand() < chance - t) t++;
    if (this.run && this.run.focusT > 0) t = Math.max(1, t) + 2;
    if (t > 0) {
      t += S.critTierBonus + bonus;
      if (t < S.critMinTier) t = S.critMinTier;
      // 上位会心: 一定確率でさらに1段階 (連続することもある)
      if (S.tierUp > 0) for (let i = 0; i < 3 && t < S.tierCap && this.rand() < S.tierUp; i++) t++;
    }
    return Math.min(t, S.tierCap);
  }
  critLog(t) { return t <= 0 ? 0 : (this.S.critLg + (this.run && this.run.eclT > 0 ? LOG(this.run.eclMul) : 0)) * t; }
  burnLog() {
    const S = this.S, r = this.run;
    if (r.burn <= 0 || S.burnMax <= 0) return -Infinity;
    return LOG(Math.floor(r.burn) * S.burnPct * S.burnMul) + S.elemLg + this.tapLog();
  }
  goldLog() { const S = this.S; return S.goldLg + (this.run.rushT > 0 ? LOG(S.rushGold) : 0); }
  killReward(type = 'normal', depth = this.run.depth) {
    let g = enemyGoldLog(depth) + this.goldLog();
    if (type === 'elite') g += LOG(BAL.eliteGold * this.S.eliteGold);
    else if (type === 'boss') g += LOG(BAL.bossGold * this.S.eliteGold);
    else if (type === 'golden') g += LOG(BAL.goldenGold * this.S.goldenMul);
    return N.fromLog(g);
  }
  stageNeed() { return Math.max(1, Math.round(BAL.need * this.S.stageNeedMul) - this.S.need); }

  // ───────── 強化 (光子) ─────────
  upGrowth(id) {
    const u = UPGRADE_MAP[id];
    if (id === 'tap' || id === 'auto') return Math.max(1.03, u.growth - this.S.growthCut);
    return u.growth;
  }
  upCostLog(id, L = this.run.up[id]) {
    const u = UPGRADE_MAP[id];
    return LOG(u.cost0) + (L - u.start) * LOG(this.upGrowth(id)) + this.S.costLg;
  }
  upCost(id, L) { return N.fromLog(this.upCostLog(id, L)); }
  upCostN(id, n) {
    const g = this.upGrowth(id);
    const c = this.upCostLog(id);
    return N.fromLog(c + n * LOG(g) + LOG(1 - g ** -n) - LOG(g - 1));
  }
  upMaxAffordable(id, budget = this.run.photons) {
    const u = UPGRADE_MAP[id];
    const r = this.run;
    const g = this.upGrowth(id);
    const c = this.upCostLog(id);
    if (budget.l < c) return 0;
    const x = budget.l - c + LOG(g - 1);
    const lx = x > 15 ? x : LOG(1 + 10 ** x);
    let n = Math.floor(lx / LOG(g) + 1e-9);
    n = Math.min(n, u.max - r.up[id]);
    while (n > 0 && this.upCostN(id, n).l > budget.l + 1e-12) n--;
    return Math.max(0, n);
  }
  buyUp(id, mode = 1, budget) {
    const r = this.run, u = UPGRADE_MAP[id];
    if (!r || r.up[id] >= u.max) return 0;
    let n;
    if (mode === 'max') n = this.upMaxAffordable(id, budget || r.photons);
    else {
      n = Math.min(mode, u.max - r.up[id]);
      if (this.upCostN(id, n).gt(r.photons)) n = Math.min(n, this.upMaxAffordable(id));
    }
    if (n <= 0) return 0;
    const cost = this.upCostN(id, n);
    if (cost.l > r.photons.l + 1e-12) return 0;
    const before = r.up[id];
    r.photons = r.photons.sub(cost);
    r.up[id] += n;
    this.recalc();
    const milestone = !!u.step && Math.floor(r.up[id] / u.step) > Math.floor(before / u.step);
    const miles = (u.miles || []).filter((x) => before < x[0] && r.up[id] >= x[0]).map((x) => x[1]);
    this.emit('upgrade', { id, lv: r.up[id], n, milestone, miles, auto: !!budget });
    return n;
  }
  /** 自動強化: 安いものから順に購入 (主力2種を優先) */
  autoBuy() {
    const r = this.run;
    if (!r) return 0;
    let bought = 0;
    for (let guard = 0; guard < 24; guard++) {
      let best = null, bestC = Infinity;
      for (const u of UPGRADES) {
        const id = u.id;
        if (r.up[id] >= u.max || !this.upVisible(id)) continue;
        if (this.autoSkip(id)) continue;
        const c = this.upCostLog(id) + LOG(u.aw || 2);
        if (c < bestC) { bestC = c; best = id; }
      }
      if (!best) break;
      const raw = this.upCostLog(best);
      if (raw > r.photons.l) break;
      // 資金に余裕があるときはまとめ買い (所持の4割まで)
      const n = (best === 'tap' || best === 'auto') && r.photons.l - raw > 2
        ? this.buyUp(best, 'max', r.photons.mul(0.4)) : this.buyUp(best, 1, r.photons);
      if (!n) break;
      bought += n;
    }
    return bought;
  }

  /** 自動購入で買わない強化 (今のランで効果が無いもの) */
  autoSkip(id) {
    const S = this.S;
    if (id === 'auto') return S.autoZero;
    if (id === 'asPow' || id === 'asSpd') return !this.asOn || S.noTap || !this.asUnlocked();
    if (id === 'satSpd') return S.autoZero;
    if (id === 'artPow' || id === 'artCd') return !(this.equippedArts && this.equippedArts().length);
    return false;
  }

  // ───────── 敵 ─────────
  spawnEnemy(carry) {
    const r = this.run, S = this.S, d = r.depth;
    let type = 'normal';
    if (!r.farming) {
      if (d % 10 === 0) type = 'boss';
      else if (d % 10 === 5) type = 'elite';
    }
    if (type === 'normal' && !S.noGolden && this.rand() < S.goldenChance) type = 'golden';
    let hl = enemyHpLog(d) + S.hpLgAdd + this.depthHp(d);
    if (r.chal === 'ch_heavy') hl += 3 * d / 100;
    if (type === 'elite') hl += LOG(BAL.eliteHp);
    else if (type === 'boss') hl += LOG(BAL.bossHp) + S.bossHpLg;
    else if (type === 'golden') hl += LOG(BAL.goldenHp);
    const z = this.zoneAt(d);
    const seed = this.rand();
    let name;
    if (type === 'boss') name = z.boss;
    else name = z.enemies[Math.floor(seed * z.enemies.length) % z.enemies.length];
    if (type === 'golden') name = '黄金の' + name;
    const hp = N.fromLog(hl);
    const e = { type, hp, maxHp: hp, depth: d, seed, name, zone: z.baseIndex, hue: z.hue };
    r.enemy = e;
    if (type === 'boss') {
      const P = this.permFor(r);
      let tMul = 1;
      const sid = this.pickSpecial(d);
      if (sid) { tMul = this.makeSpecial(e, SPB_MAP[sid], hl); hl = e.maxHp.l; }
      else if (Object.keys(S.bossAb).length) e.ab = { ...S.bossAb };
      if (e.ab) this.initAbilities(e);
      r.spT = 0;
      r.bossT = P.rules.noTimer ? Infinity : S.bossTime * tMul; r.bossMax = r.bossT;
      // 圧倒的に強いときは警告を短縮してテンポを保つ
      r.warnT = this.tapLog() + LOG(3) >= hl ? 0.35 : BAL.warn;
      if (S.bigBang) e.hp = e.hp.mul(1 - S.bigBang);
      if (S.bossRush > 0) this.addRush(S.bossRush / Math.max(0.01, S.rushGain));
      this.emit('bossWarn', e);
    } else r.warnT = 0;
    if (carry && !carry.zero && type !== 'boss') e.hp = N.max(e.maxHp.mul(0.02), e.hp.sub(carry));
    if (!S.burnCarry) { r.burn = 0; }
    r.frost = 0;
    this.emit('spawn', e);
  }

  /** ダメージを与える (amountLog: log10) */
  deal(amountLog, kind, tier = 0) {
    const r = this.run, e = r.enemy;
    if (!e || e.hp.zero || !(amountLog > -Infinity) || amountLog !== amountLog) return;
    const kl = this.S.kindLg[kind];
    if (kl) amountLog += kl;
    if (e.ab) { const a2 = this.abMod(e, amountLog, kind, tier); if (a2 === null || !(a2 > -Infinity)) return; amountLog = a2; }
    // 処刑: 残りHPが少ない敵への追加ダメージ
    const S = this.S;
    const low = S.exec > 0 && e.hp.l - e.maxHp.l < LOG(S.exec);
    if (low && S.execMul > 1) amountLog += LOG(S.execMul);
    const amount = N.fromLog(amountLog);
    if (e.sp && amountLog >= e.maxHp.l + 3 && e.hp.l >= e.maxHp.l - 1e-9 && !this.meta.dex.hid['g:w_cut'] && this.hid('g:w_cut')) this.hiddenGear('w_cut');
    r.stats.dmg = r.stats.dmg.add(amount);
    if (amount.gt(r.stats.maxHit)) {
      r.stats.maxHit = amount;
      if (amount.gt(this.meta.life.maxHit)) this.meta.life.maxHit = amount;
    }
    this.emit('hit', { amount, kind, tier, type: e.type });
    const killed = amount.gte(e.hp);
    let left = killed ? ZERO : e.hp.sub(amount);
    // 処刑: 通常の敵 (と強敵) は残りHPが一定以下になった瞬間に倒れる
    if (!killed && !left.zero && S.exec > 0 && left.l - e.maxHp.l < LOG(S.exec) && !e.sp && !e.ev
      && (e.type === 'normal' || e.type === 'golden' || (e.type === 'elite' && S.execElite))) {
      left = ZERO;
      r.stats.execs = (r.stats.execs || 0) + 1;
      this.emit('execute', { type: e.type });
    }
    // 残りHPが桁の丸めで 0 になった時 (ダメージがHPとほぼ同じ) も撃破として扱う。でないと HP 0 のまま倒せなくなる
    if (killed || left.zero) {
      if (e.ab && this.formChange(e)) return;
      const over = killed ? amount.sub(e.hp) : ZERO;
      e.hp = ZERO;
      this.kill(over);
    } else e.hp = left;
  }

  kill(over) {
    const r = this.run, S = this.S, e = r.enemy;
    if (e.ev) {
      r.stats.kills++; this.meta.life.kills++;
      r.stats.bossKills++; this.meta.life.bossKills++;
      const reward = this.killReward('boss', e.depth);
      this.addGold(reward, 'kill');
      this.addRush(35);
      this.emit('kill', { enemy: e, reward, n: 1 });
      this.onKillV3(e, 1);
      if (this.run && this.run.ev) this.evKill(e);
      return;
    }
    // 圧倒: 余剰ダメージが敵のHPを上回るぶん、同じステージの敵をまとめて倒す
    let n = 1;
    if (!r.farming && (e.type === 'normal' || e.type === 'golden') && over.l >= e.maxHp.l) {
      const left = this.stageNeed() - r.kills - 1;
      if (left > 0) n += Math.min(left, Math.floor(Math.min(1e6, over.div(e.maxHp).toNumber())));
    }
    r.stats.kills += n; this.meta.life.kills += n;
    const reward = this.killReward(e.type, e.depth).mul(n);
    this.addGold(reward, 'kill');
    if (e.type === 'golden') { r.stats.golden++; this.meta.life.golden++; }
    if (S.gluttony) r.gluttony += n;
    this.addRush(e.type === 'boss' ? 35 : e.type === 'elite' ? 12 : 3);
    this.emit('kill', { enemy: e, reward, n });
    this.onKillV3(e, n);
    if (!this.run) return;
    let rem = n > 1 ? over.sub(e.maxHp.mul(n - 1)) : over;
    let carry = S.overkill ? rem.mul(S.overkill) : ZERO;
    if (e.type === 'boss') {
      r.stats.bossKills++; this.meta.life.bossKills++;
      r.bossT = 0; r.farming = false;
      if (S.blessBoss) r.blessT = Math.max(r.blessT, S.blessBoss * S.blessDur);
      if (S.bossHeal > 0 && r.lives < S.lives && this.rand() < S.bossHeal) this.healLife(1);
      if (S.triumph > 0) r.triumph = Math.min(2, (r.triumph || 0) + S.triumph);
      const trial = r.route === 'trial';
      this.advance();
      if (!this.run) return;
      this.queueCard('boss', trial);
      this.queueRoute();
      carry = ZERO;
    } else if (e.type === 'elite') {
      this.advance();
      if (!this.run) return;
      this.queueCard('elite');
    } else if (!r.farming) {
      r.kills += n;
      if (r.kills >= this.stageNeed()) {
        this.advance();
        if (!this.run) return;
        // 疾走: 余剰ダメージで次のステージ (通常の敵のみ) も一気に突破する
        for (let i = 0; i < 40 && r.depth % 5 !== 0 && r.queue.length === 0; i++) {
          const need = this.stageNeed();
          const stageHp = N.fromLog(enemyHpLog(r.depth) + S.hpLgAdd + this.depthHp(r.depth) + (r.chal === 'ch_heavy' ? 3 * r.depth / 100 : 0) + LOG(need));
          if (rem.lt(stageHp)) break;
          rem = rem.sub(stageHp);
          r.stats.kills += need; this.meta.life.kills += need;
          this.addGold(this.killReward('normal').mul(need), 'kill');
          this.advance();
          if (!this.run) return;
        }
        if (S.overkill) carry = rem.mul(S.overkill);
      }
    }
    this.spawnEnemy(carry);
  }

  advance() {
    const r = this.run, S = this.S;
    const prevZone = Math.floor((r.depth - 1) / 10);
    const prevMax = r.maxDepth;
    r.depth++; r.kills = 0;
    if (r.depth > r.maxDepth) { r.maxDepth = r.depth; r.lastProgT = r.stats.time; }
    // 装備の上限は到達深度 10 ごとに上がる
    if (Math.ceil(r.maxDepth / 10) !== Math.ceil(prevMax / 10) && this.meta.gear) this.recalc();
    if (S.massProd) r.massProd++;
    if (S.interest > 0) {
      const cap = this.killReward('normal').mul(this.stageNeed() * 20);
      this.addGold(N.min(r.photons.mul(S.interest), cap), 'interest');
    }
    const m = this.meta;
    if (S.depthHeal && r.depth % S.depthHeal === 0 && r.lives < S.lives) this.healLife(1);
    for (let k = 1; k <= 5; k++) if (r.depth > m.L[k].best) m.L[k].best = r.depth;
    if (r.depth > m.best) {
      const before = m.best;
      m.best = r.depth;
      for (const c of CORES) if (c.req > before && c.req <= r.depth) this.emit('coreUnlock', c);
      const ups = UPGRADES.filter((u) => u.need && u.need > before && u.need <= r.depth);
      if (ups.length) this.emit('upUnlock', { ids: ups.map((u) => u.id), as: AS_UNLOCK > before && AS_UNLOCK <= r.depth });
      for (let k = 1; k <= 5; k++) if (LAYERS[k].T > before && LAYERS[k].T <= r.depth) this.emit('layerReady', k);
    }
    this.onAdvanceV3();
    this.emit('stage', { depth: r.depth });
    if (Math.floor((r.depth - 1) / 10) !== prevZone) this.emit('zone', this.zoneAt(r.depth));
    // 試練の達成
    if (r.chal) {
      const c = CHAL_MAP[r.chal];
      const tier = m.chal[r.chal] || 0;
      if (tier < CHAL_MAX && r.depth >= chalGoal(c, tier)) this.completeChallenge();
    }
  }

  addGold(g, src) {
    if (!g || g.zero) return;
    this.run.photons = this.run.photons.add(g);
    this._incomeAcc = this._incomeAcc.add(g);
    this.emit('gold', { amount: g, src });
  }

  addRush(n) {
    const r = this.run;
    if (r.rushT > 0) return;
    r.rush = Math.min(100, r.rush + n * this.S.rushGain);
    if (r.rush >= 100 && !r.rushReady) {
      r.rushReady = true;
      this.emit('rushReady');
      if (this.autoRush) this.startRush();
    }
  }
  startRush() {
    const r = this.run;
    if (!r || r.rush < 100 || r.rushT > 0) return false;
    r.rush = 0; r.rushReady = false;
    r.rushT = this.S.rushDur; r.rushMax = this.S.rushDur;
    this.emit('rushStart');
    return true;
  }

  healLife(n) {
    const r = this.run;
    r.lives = Math.min(this.S.lives, r.lives + n);
    this.emit('life', r.lives);
  }

  // ───────── 入力 ─────────
  canAct() {
    const r = this.run;
    return r && r.enemy && r.queue.length === 0 && r.warnT <= 0;
  }

  /** コンボを n 増やす (自動光撃は 0.5 回分ずつ) */
  addCombo(n) {
    const r = this.run, S = this.S;
    if (r.comboT <= 0) { r.combo = 0; r.comboAcc = 0; }
    r.comboAcc = (r.comboAcc || 0) + n;
    const add = Math.floor(r.comboAcc);
    r.comboAcc -= add;
    const before = r.combo;
    r.combo += add;
    if (r.combo === 0 && n >= 1) r.combo = 1;
    r.comboT = Math.max(r.comboT, S.comboWindow);
    if (r.combo > r.stats.maxCombo) {
      r.stats.maxCombo = r.combo;
      if (r.combo > this.meta.life.maxCombo) this.meta.life.maxCombo = r.combo;
    }
    for (const c of COMBO_MILESTONES) if (before < c && r.combo >= c) { this.emit('comboMilestone', c); break; }
    if (before < 2000 && r.combo >= 2000 && this.hid('g:e_hidden')) this.hiddenGear('e_hidden');
  }
  /** タップ (auto=true: 自動光撃の1回) */
  tap(auto = false) {
    const r = this.run;
    if (!this.canAct() || this.S.noTap) return null;
    const S = this.S;
    r.stats.taps++;
    if (!auto) { this.meta.life.taps++; r.lastTapT = r.stats.time; r.mtc = (r.mtc || 0) + 1; } else r.stats.asHits = (r.stats.asHits || 0) + 1;
    // コンボ (自動光撃は半分ずつ)
    if (!auto) { this.addCombo(1); r.comboT = S.comboWindow; }
    else this.addCombo(S.asComboK);
    // オーバークロック
    if (S.overclock > 0) { r.oc = Math.min(S.overclock, r.oc + (auto ? 0.01 : 0.03)); r.ocT = 2; }
    this.addRush(auto ? (S.asRush ? 0.16 : 0.08) : 0.8);
    const base = this.tapLog() + LOG(this.comboMul()) + this.enemyAmpLog() + (auto ? S.asLg : (S.manualLg || 0));
    const chance = this.critChanceNow() + (auto ? S.asCrit : 0);
    const bonus = auto ? S.asTier : 0;
    const hits = 1 + (this.rand() < S.doubleHit ? 1 : 0) + (S.doubleHit > 1 && this.rand() < S.doubleHit - 1 ? 1 : 0) + (r.mirrorT > 0 ? 1 : 0);
    let maxTier = 0;
    for (let i = 0; i < hits; i++) {
      if (!this.run || !r.enemy || r.queue.length) break;
      const tier = this.rollTier(chance, bonus);
      if (tier > maxTier) maxTier = tier;
      this.onCrit(tier);
      this.deal(base + this.critLog(tier), i === 0 ? (auto ? 'autotap' : 'tap') : 'double', tier);
    }
    if (!this.run) return maxTier;
    // 追撃 (連鎖することもある)
    if (S.chase > 0 && (!auto || S.asChase)) this.chaseHits(base, chance, bonus);
    if (!this.run) return maxTier;
    if (S.starRead) r.starRead = maxTier > 0 ? 0 : r.starRead + S.starRead;
    if (!r.enemy || r.queue.length) return maxTier;
    this.elemOnHit(auto ? 0.5 : 1);
    return maxTier;
  }
  chaseHits(base, chance, bonus) {
    const r = this.run, S = this.S;
    let p = Math.min(0.95, S.chase), k = 0;
    while (k <= S.chaseChain && this.rand() < p) {
      if (!this.run || !r.enemy || r.queue.length || r.enemy.hp.zero) break;
      const t = this.rollTier(chance, bonus + S.chaseTier);
      this.onCrit(t);
      this.deal(base + LOG(S.chaseMul) + this.critLog(t), 'chase', t);
      k++; p *= 0.6;
    }
    if (k > 0 && this.run) { r.stats.chases = (r.stats.chases || 0) + k; this.emit('chase', { n: k }); }
  }
  /** 自動光撃をまとめて処理する (毎秒の回数が多いとき)。n 回分のダメージを1回で与える */
  strikeVolley(n) {
    const r = this.run, S = this.S;
    if (!this.canAct() || S.noTap || n <= 0) return;
    r.stats.taps += n; r.stats.asHits = (r.stats.asHits || 0) + n;
    this.addCombo(n * S.asComboK);
    if (S.overclock > 0) { r.oc = Math.min(S.overclock, r.oc + 0.01 * n); r.ocT = 2; }
    this.addRush(0.08 * n);
    const base = this.tapLog() + LOG(this.comboMul()) + this.enemyAmpLog() + S.asLg;
    const chance = this.critChanceNow() + S.asCrit;
    // 会心は最大8回分を抽選し、その平均を n 回分に当てはめる
    const m = Math.min(n, 8);
    let lse = -Infinity, maxTier = 0, tierSum = 0;
    for (let i = 0; i < m; i++) {
      const t = this.rollTier(chance, S.asTier);
      if (t > maxTier) maxTier = t;
      tierSum += t;
      if (t > 0) this.onCrit(t);
      lse = lsum(lse, this.critLog(t));
    }
    if (S.alchemy && n > m && tierSum > 0) this.addGold(this.killReward('normal').mul(S.alchemy * tierSum * (n - m) / m), 'alchemy');
    if (n > m) r.stats.crits += Math.round((tierSum > 0 ? 1 : 0) * (n - m) * chance);
    // 多重攻撃と追撃の期待値
    let mult = 1 + (r.mirrorT > 0 ? 1 : 0) + Math.min(2, S.doubleHit);
    if (S.asChase && S.chase > 0) { let p = Math.min(0.95, S.chase), e = 0; for (let k = 0; k <= S.chaseChain; k++) { e += p; p *= Math.min(0.95, S.chase) * 0.6; } mult += e * S.chaseMul; }
    const dmg = base + LOG(n) + LOG(mult) + lse - LOG(m);
    this.emit('volley', { n, tier: maxTier });
    this.deal(dmg, 'autotap', maxTier);
    if (!this.run || !r.enemy || r.queue.length) return;
    this.elemOnHit(Math.min(4, 0.5 * n));
  }
  /** 攻撃に付随する属性効果 (焔・氷・雷) */
  elemOnHit(scale) {
    const r = this.run, S = this.S;
    if (S.burnMax > 0) this.addBurn(S.burnRate * scale);
    if (!this.run || r.queue.length) return;
    if (S.frostMax > 0) this.addFrost(S.frostRate * scale);
    if (!this.run || r.queue.length) return;
    if (S.thunderChance > 0) {
      if (this.rand() < S.thunderChance * scale) this.thunder(1);
      else if (S.thunderCharge) r.charge = Math.min(30, r.charge + 1);
    }
  }

  onCrit(tier) {
    if (tier <= 0) return;
    const r = this.run, S = this.S;
    r.stats.crits++;
    if (tier > r.stats.maxTier) r.stats.maxTier = tier;
    if (tier > this.meta.life.maxTier) this.meta.life.maxTier = tier;
    if (S.alchemy) this.addGold(this.killReward('normal').mul(S.alchemy * tier), 'alchemy');
    if (S.superNovaRush && tier >= 2) this.addRush(4);
  }

  addBurn(n) {
    const r = this.run, S = this.S;
    r.burn = Math.min(S.burnMax, r.burn + n);
    r.burnT = 3;
  }
  addFrost(n) {
    const r = this.run, S = this.S;
    r.frost += n;
    if (r.frost >= S.frostMax) {
      const f = S.frostMax;
      let tier = 0;
      if (S.shatterCrit) { tier = this.rollTier(this.critChanceNow()); this.onCrit(tier); }
      const dmg = this.tapLog() + LOG(S.shatterMul * (f / 10)) + this.enemyAmpLog() + S.elemLg + this.critLog(tier);
      r.frost = S.frostKeepAll ? f - 1 : S.frostKeep ? Math.floor(f / 2) : 0;
      r.stats.shatters++;
      if (S.shatterBossTime && r.enemy && r.enemy.type === 'boss' && r.bossT < Infinity) r.bossT = Math.min(r.bossMax, r.bossT + S.shatterBossTime);
      this.emit('shatter', { amount: N.fromLog(dmg) });
      if (S.shatterGold) this.addGold(this.killReward('normal').mul(S.shatterGold), 'shatter');
      this.deal(dmg, 'shatter', tier);
    }
  }
  thunder(scale) {
    const r = this.run, S = this.S;
    const mul = S.thunderMul * (1 + r.charge * S.thunderCharge);
    r.charge = 0;
    let tier = this.rollTier(this.critChanceNow());
    if (S.thunderTier && tier > 0) tier = Math.min(S.tierCap, tier + 1);
    this.onCrit(tier);
    if (S.thunderRush && tier >= 1) this.addRush(3);
    if (S.thunderRushGain) this.addRush(S.thunderRushGain);
    if (S.thunderGold) this.addGold(this.killReward('normal').mul(S.thunderGold), 'thunder');
    const base = this.tapLog() + LOG(mul * scale * this.comboMul()) + this.critLog(tier) + this.enemyAmpLog() + S.elemLg;
    const chains = S.thunderChains;
    this.emit('thunder', { chains, tier });
    this.deal(base, 'thunder', tier);
    const decay = S.thunderNoDecay ? 0 : LOG(0.8);
    for (let i = 1; i <= chains; i++) {
      if (!this.run || !r.enemy || r.queue.length || r.enemy.hp.zero) break;
      this.deal(base + decay * i, 'chain', tier);
    }
  }

  // ───────── 時間経過 ─────────
  update(dt) {
    const r = this.run;
    if (!r) return;
    this._incomeT += dt;
    if (this._incomeT >= 1) {
      this.income = this.income.mul(0.7).add(this._incomeAcc.div(this._incomeT).mul(0.3));
      this._incomeAcc = ZERO; this._incomeT = 0;
    }
    if (r.queue.length) return;
    const S = this.S;
    r.stats.time += dt;
    this.meta.life.playTime += dt;
    // コンボ
    if (r.comboT > 0 && !S.comboNoBreak) {
      r.comboT -= dt;
      if (r.comboT <= 0) {
        const c = r.combo;
        r.combo = S.comboKeep ? Math.floor(c / 2) : 0;
        if (S.comboKeep && r.combo > 0) r.comboT = S.comboWindow;
        if (c >= 10) this.emit('comboBreak', c);
      }
    }
    if (r.rushT > 0) {
      r.rushT -= dt;
      if (r.rushT <= 0) { r.rushT = 0; if (S.rushRefill) r.rush = Math.max(r.rush, S.rushRefill); this.emit('rushEnd'); }
    }
    if (r.blessT > 0) r.blessT = Math.max(0, r.blessT - dt);
    if (r.ocT > 0) { r.ocT -= dt; if (r.ocT <= 0) r.oc = 0; }
    this.updateV3(dt);
    if (!this.run) return;
    // 安全策: 何らかの理由で HP 0 のまま残った敵 (古いセーブなど) は撃破として扱う
    if (r.enemy && r.enemy.hp.zero && !r.queue.length) { if (!(r.enemy.ab && this.formChange(r.enemy))) this.kill(ZERO); if (!this.run) return; }
    // 流れ星
    this.updateStar(dt);
    // ボス警告
    if (r.warnT > 0) { r.warnT -= dt; return; }
    // 自動工場
    if (S.factory) {
      r.factoryT += dt;
      if (r.factoryT >= 30) {
        r.factoryT = 0;
        const add = Math.min(S.factory, (S.factoryCap || 0) - (r.factoryGot || 0));
        if (add > 0) { r.factoryGot = (r.factoryGot || 0) + add; r.up.auto += add; this.recalc(); this.emit('factory', add); }
      }
    }
    // 自動光撃: 少ないときは1回ずつ、多いときは 0.1 秒ごとにまとめて処理する (描画とイベントの数を抑える)
    const asR = this.asRate();
    if (asR > 0) {
      r.autoTapT = Math.min(r.autoTapT + dt * asR, asR * 0.5 + 2);
      const n = Math.floor(r.autoTapT);
      if (asR <= 12) {
        for (let i = 0; i < n; i++) { if (!this.run || r.queue.length) return; r.autoTapT -= 1; this.tap(true); }
      } else if (n >= asR * 0.1) {
        r.autoTapT -= n;
        this.strikeVolley(n);
      }
      if (!this.run) return;
    }
    // 弱点看破: 一定間隔で弱点をさらす
    if (S.wpMul > 1 && r.enemy) {
      if (r.wpOn > 0) r.wpOn = Math.max(0, r.wpOn - dt);
      else {
        r.wpCd = (r.wpCd || S.wpEvery) - dt;
        if (r.wpCd <= 0) { r.wpCd = S.wpEvery; r.wpOn = S.wpDur; this.emit('weakpt', { dur: S.wpDur }); }
      }
    }
    // 衛星
    r.autoT += dt;
    while (r.autoT >= 0.25) {
      r.autoT -= 0.25;
      if (!this.run || r.queue.length) return;
      this.autoTick();
    }
    if (!this.run) return;
    // 燃焼
    if (r.burn > 0) {
      r.burnT -= dt;
      r.burnTickT += dt;
      while (r.burnTickT >= 0.5) {
        r.burnTickT -= 0.5;
        if (!this.run || r.queue.length) return;
        const dmgBase = this.burnLog() + LOG(0.5) + this.enemyAmpLog();
        let tier = 0;
        if (S.burnCrit) { tier = this.rollTier(this.critChanceNow()); this.onCrit(tier); }
        this.deal(dmgBase + this.critLog(tier), 'burn', tier);
      }
      if (!this.run) return;
      if (r.burnT <= 0) r.burn = 0;
      // フレア
      if (S.flare && r.burn >= S.burnMax) {
        r.flareT += dt;
        if (r.flareT >= 3) {
          r.flareT = 0;
          const dmg = this.burnLog() + LOG(40) + this.enemyAmpLog();
          this.emit('flare', { amount: N.fromLog(dmg) });
          this.deal(dmg, 'flare', 0);
          if (!this.run) return;
        }
      }
    } else r.burnTickT = 0;
    // 雷雲
    if (S.thunderCloud > 0) {
      r.cloudT += dt;
      if (r.cloudT >= S.thunderCloud) { r.cloudT = 0; if (!r.queue.length) this.thunder(1); }
      if (!this.run) return;
    }
    // ボス制限時間
    if (r.enemy && r.enemy.type === 'boss' && r.queue.length === 0 && r.bossT < Infinity) {
      const slow = S.frostSlow && r.frost >= 5 ? 0.5 : 1;
      if (r.timeStopT <= 0) r.bossT -= dt * slow * ((r.enemy.ab && r.enemy.ab.haste) || 1);
      if (r.bossT <= 0) this.bossFail();
    }
    // 実績チェック
    this.achTimer += dt;
    if (this.achTimer >= 1) { this.achTimer = 0; this.checkAch(); }
  }

  autoTick() {
    const r = this.run, S = this.S;
    if (S.autoZero) return;
    let tier = 0;
    if (S.autoCrit) { tier = this.rollTier(this.critChanceNow()); this.onCrit(tier); }
    if (S.autoCombo && r.combo > 0) r.comboT = Math.max(r.comboT, S.comboWindow);
    this.deal(this.autoLog() + LOG(0.25) + this.critLog(tier) + this.enemyAmpLog(), 'auto', tier);
    if (!this.run || r.queue.length) return;
    if (S.burnAllHit && S.burnMax > 0) this.addBurn(0.5);
    if (S.autoElem && this.run.queue.length === 0) {
      if (S.burnMax > 0 && !S.burnAllHit) this.addBurn(0.5);
      if (S.frostMax > 0) this.addFrost(0.25);
      if (!this.run || r.queue.length) return;
      if (S.thunderChance > 0 && this.rand() < S.thunderChance * 0.15) this.thunder(1);
    }
  }

  bossFail() {
    const r = this.run, S = this.S;
    if (r.ev) { this.endEvent(false); return; }
    let guarded = S.guard > 0 && this.rand() < S.guard;
    if (!guarded && r.shield) { r.shield = false; guarded = true; }
    if (guarded) {
      this.emit('guard', {});
      this.meta.life.guarded = (this.meta.life.guarded || 0) + 1;
      if (this.meta.life.guarded >= 10) this.hiddenSat('t_eternal');
    } else if (S.judgement) { r.lives = 0; r.revives = S.revive; }
    else r.lives--;
    r.stats.bossFails++;
    r.combo = 0; r.comboT = 0;
    if (r.lives <= 0 && S.revive > r.revives) {
      r.revives++;
      r.lives = S.lives;
      this.emit('revive', {});
    }
    this.emit('bossFail', { lives: r.lives });
    if (r.lives <= 0) { this.endRun('dead'); return; }
    r.farming = true; r.farmT = 0;
    r.depth = r.depth - 1;
    r.kills = 0;
    this.spawnEnemy(ZERO);
  }
  challengeBoss() {
    const r = this.run;
    if (!r || !r.farming) return;
    r.farming = false;
    r.depth += 1;
    this.spawnEnemy(ZERO);
  }
  /** ボスに勝てそうか (自動再挑戦の判断) */
  /**
   * ダメージの内訳: 要素ごとに「その要素を外した場合」と比べた倍率 (log10)。
   * 光撃 1撃・衛星DPS・自動光撃DPS それぞれについて返す
   */
  damageBreakdown() {
    const r = this.run;
    if (!r) return [];
    const measure = () => {
      const tap = this.tapLog(), auto = this.S.autoZero ? -Infinity : this.autoLog();
      const asR = this.asRate();
      return { tap, auto, as: asR > 0 ? this.asHitLog() + LOG(asR) : -Infinity };
    };
    const base = measure();
    const srcs = [['star', '星図'], ['perm', '輪廻スキル・研究・図鑑'], ['up', '通常強化 (光撃・衛星以外)'], ['cards', '星紋'], ['sets', '星紋セット'], ['syn', 'シナジー'], ['builds', 'ビルド共鳴'], ['gear', '装備']];
    const out = [];
    try {
      for (const [k, name] of srcs) {
        if (k === 'gear' && !sysOn(this.meta, 'gear')) continue;
        this.probe = { [k]: true };
        this.recalc();
        const m = measure();
        const d = (a, b) => (a > -Infinity && b > -Infinity ? a - b : a > -Infinity ? Infinity : 0);
        out.push({ k, name, tap: d(base.tap, m.tap), auto: d(base.auto, m.auto), as: d(base.as, m.as) });
      }
    } finally {
      this.probe = null;
      this.recalc();
    }
    return { base, rows: out };
  }
  /** ビルド共鳴の判定 (数秒ごと)。変わったら再計算して知らせる */
  updateBuilds(dt = 2) {
    const r = this.run;
    if (!r) return;
    r.mtr = (r.mtr || 0) * 0.6 + ((r.mtc || 0) / dt) * 0.4; r.mtc = 0;
    // 均衡: 手動・自動光撃・衛星がそれぞれ火力の2割以上
    const S = this.S;
    const a = S.noTap || r.mtr < 0.5 ? -Infinity : this.tapLog() + LOG(r.mtr);
    const asR = this.asRate();
    const b = asR > 0 ? this.asHitLog() + LOG(asR) : -Infinity;
    const c = S.autoZero ? -Infinity : this.autoLog();
    const mx = Math.max(a, b, c);
    if (mx > -Infinity) {
      const fa = 10 ** (a - mx), fb = 10 ** (b - mx), fc = 10 ** (c - mx), tot = fa + fb + fc;
      r.hyb = Math.min(fa, fb, fc) / tot >= 0.2 ? 1.5 : 0;
    }
    const ids = detectBuilds(this);
    const prev = r.builds || [];
    if (ids.join() === prev.join()) return;
    r.builds = ids;
    this.recalc();
    const added = ids.filter((x) => !prev.includes(x));
    if (added.length) this.emit('build', { ids, added });
  }
  /** 敵の危険度 1〜5 (今の火力で制限時間内に倒しきれるかの目安) */
  dangerOf(e) {
    const r = this.run, S = this.S;
    if (!r || !e || !e.maxHp) return 1;
    let dps = lsum(this.autoLog(), S.noTap ? -Infinity : this.tapLog() + LOG(4 * this.comboMul()));
    const asR = this.asRate();
    if (asR > 0) dps = lsum(dps, this.asHitLog() + LOG(asR * this.comboMul()));
    dps += Math.min(this.critChanceNow(), S.tierCap) * S.critLg * 0.7;
    const time = r.bossMax > 0 && r.bossMax < Infinity ? r.bossMax : 60;
    const m = dps + LOG(time * 0.6) - e.maxHp.l;
    if (!(m === m)) return 3;
    return m > 1.5 ? 1 : m > 0.6 ? 2 : m > 0 ? 3 : m > -0.8 ? 4 : 5;
  }
  bossWinnable() {
    const r = this.run, S = this.S;
    const d = r.depth + 1;
    const bossHp = enemyHpLog(d) + S.hpLgAdd + this.depthHp(d) + LOG(BAL.bossHp) + S.bossHpLg + (r.chal === 'ch_heavy' ? 3 * d / 100 : 0);
    let dps = lsum(this.autoLog(), S.noTap ? -Infinity : this.tapLog() + LOG(4 * this.comboMul()));
    const asR = this.asRate();
    if (asR > 0) dps = lsum(dps, this.asHitLog() + LOG(asR * this.comboMul()));
    const avgCrit = Math.min(this.critChanceNow(), S.tierCap) * S.critLg * 0.7;
    const time = r.bossMax && r.bossMax < Infinity ? S.bossTime : 60;
    return dps + avgCrit + LOG(time * 0.6) >= bossHp;
  }

  // ───────── 流れ星 ─────────
  updateStar(dt) {
    const r = this.run, S = this.S;
    if (r.star) {
      r.star.t += dt / r.star.dur;
      if (r.star.t >= 1) { r.star = null; this.emit('starMiss'); }
      return;
    }
    if (S.noStar) return;
    r.starT -= dt * S.starRate;
    if (r.starT <= 0) {
      const fromLeft = this.rand() < 0.5;
      r.star = {
        t: 0, dur: 5.5,
        x0: fromLeft ? -0.1 : 1.1, y0: 0.12 + this.rand() * 0.3,
        x1: fromLeft ? 1.1 : -0.1, y1: 0.2 + this.rand() * 0.45,
        arc: 0.08 + this.rand() * 0.1,
      };
      r.starT = 45 + this.rand() * 40;
      this.emit('starSpawn', r.star);
    }
  }
  starPos() {
    const s = this.run && this.run.star;
    if (!s) return null;
    const t = s.t;
    return { x: s.x0 + (s.x1 - s.x0) * t, y: s.y0 + (s.y1 - s.y0) * t - Math.sin(t * Math.PI) * s.arc };
  }
  catchStar() {
    const r = this.run, S = this.S;
    if (!r || !r.star) return null;
    r.star = null;
    r.stats.stars++; this.meta.life.stars++;
    if (r.stats.stars === 7 && this.hid('g:r_hidden')) this.hiddenGear('r_hidden');
    const kinds = [
      { id: 'rain', w: 40 }, { id: 'rush', w: 22 }, { id: 'bless', w: 26 }, { id: 'card', w: 12 },
    ];
    const k = weightedPick(kinds, (x) => x.w, this.rand).id;
    let amount = ZERO;
    if (k === 'rain') { amount = this.killReward('normal').mul(this.stageNeed() * 6 * S.starPower); this.addGold(amount, 'star'); }
    else if (k === 'rush') { if (r.rushT > 0) r.rushT += 5; else { r.rush = 100; r.rushReady = true; this.startRush(); } }
    else if (k === 'bless') { r.blessT = 15 * S.starPower * S.blessDur; }
    else if (k === 'card') this.queueCard('star');
    this.emit('starCatch', { kind: k, amount });
    return k;
  }

  // ───────── 星紋選択 ─────────
  queueCard(src, rareOnly = false) {
    const r = this.run;
    const choices = this.rollCards(src, rareOnly);
    if (!choices.length) return;
    r.queue.push({ type: 'card', src, rareOnly, choices });
    this.emit('queue', r.queue[0]);
    // 混沌の律: 選べずランダムに決まる
    if (this.permFor(r).rules.chaos && r.queue[0].type === 'card') {
      const q = r.queue[0];
      this.pickCard(q.choices[Math.floor(this.rand() * q.choices.length)]);
    }
  }
  queueRoute() {
    const r = this.run;
    const pool = ROUTES.slice();
    const choices = [];
    for (let i = 0; i < 3 && pool.length; i++) {
      const idx = Math.floor(this.rand() * pool.length);
      choices.push(pool.splice(idx, 1)[0].id);
    }
    r.queue.push({ type: 'route', choices });
    this.emit('queue', r.queue[0]);
  }
  rarityUnlocked(k) {
    const R = RARITY[k];
    if (!R.layer) return true;
    return !!this.P.rar[k];
  }
  rarityWeights(src, rareOnly) {
    const S = this.S, P = this.P, luck = S.luck;
    const lm = { C: 0, R: 1, S: 1.25, E: 1.5, L: 2, M: 2.5, D: 3, T: 3.5, G: 4 };
    const rw = {};
    for (const k of ['C', 'R', 'S', 'E', 'L', 'M', 'D', 'T', 'G']) {
      if (!this.rarityUnlocked(k)) { rw[k] = 0; continue; }
      let w = RARITY[k].weight * (1 + luck * lm[k]);
      if (RARITY[k].rank >= 2) w *= 1 + P.luckHigh * (RARITY[k].rank - 1) * 0.5;
      if (P.rarBoost[k]) w *= 1 + P.rarBoost[k];
      rw[k] = w;
    }
    if (src === 'boss') { rw.C *= 0.6; rw.R *= 1.2; rw.S *= 1.5; for (const k of ['E', 'L', 'M', 'D', 'T', 'G']) rw[k] *= k === 'E' ? 1.8 : 2; }
    else if (src === 'star' || src === 'route') { rw.C *= 0.85; for (const k of ['E', 'L', 'M', 'D', 'T', 'G']) rw[k] *= 1.2; }
    if (rareOnly) { rw.C = 0; rw.R = 0; rw.S = 0; }
    return rw;
  }
  rollCards(src, rareOnly) {
    const r = this.run, S = this.S, P = this.P;
    if (r.chal === 'ch_nocard') return [];
    const core = CORE_MAP[r.core];
    const rw = this.rarityWeights(src, rareOnly);
    const owned = r.cards;
    const evo = r.evo || (r.evo = {});
    const mono = r.chal === 'ch_mono' ? r.monoTag : null;
    const full = this.distinctCards() >= S.slots;
    const avail = CARDS.filter((c) => {
      if ((owned[c.id] || 0) >= c.max) return false;
      if (full && !owned[c.id]) return false;
      if (c.r === 'F' || c.hidden) return false;
      if (!this.rarityUnlocked(c.r)) return false;
      if (c.gate && !((this.meta.life.pc[1] || 0) >= 1)) return false;
      if (mono && !c.tags.includes(mono)) return false;
      return true;
    });
    // 進化候補・融合候補・隠し星紋
    const evoCands = P.evo > 0 ? Object.keys(owned).filter((id) => {
      const c = CARD_MAP[id];
      return c && c.r !== 'F' && owned[id] >= c.max && (evo[id] || 0) < P.evo && (!mono || c.tags.includes(mono));
    }) : [];
    const fuseCands = P.fusion ? FUSIONS.filter((f) => !owned[f.id] && f.mat.every((m) => owned[m] > 0) && (!mono || f.tags.includes(mono))) : [];
    const hidCands = full ? [] : CARDS.filter((c) => c.hidden && !owned[c.id] && (!mono || c.tags.includes(mono)) && c.cond(this));
    const chosen = [];
    const used = new Set();
    const nChoice = S.choices + (src === 'boss' ? S.bossChoices : 0);
    for (let i = 0; i < nChoice; i++) {
      const roll = this.rand();
      const fc = fuseCands.filter((f) => !used.has(f.id));
      if (fc.length && roll < Math.min(0.6, 0.18 * P.fusionRate)) { const f = fc[Math.floor(this.rand() * fc.length)]; used.add(f.id); chosen.push(f.id); continue; }
      const hc = hidCands.filter((h) => !used.has(h.id));
      if (hc.length && this.rand() < 0.3) { const h = hc[Math.floor(this.rand() * hc.length)]; used.add(h.id); chosen.push(h.id); continue; }
      const ec = evoCands.filter((id) => !used.has(id));
      if (ec.length && this.rand() < 0.28) { const id = ec[Math.floor(this.rand() * ec.length)]; used.add(id); chosen.push(id + '+'); continue; }
      const left = avail.filter((c) => !used.has(c.id));
      if (!left.length) {
        if (ec.length) { const id = ec[Math.floor(this.rand() * ec.length)]; used.add(id); chosen.push(id + '+'); }
        continue;
      }
      const rarities = Object.keys(rw).filter((k) => rw[k] > 0 && left.some((c) => c.r === k));
      const rar = weightedPick(rarities, (k) => rw[k], this.rand);
      let cands = left.filter((c) => c.r === rar);
      if (!cands.length) cands = left;
      const c = weightedPick(cands, (c) => {
        let w = 1 + 0.35 * Math.min(this.tagCounts[c.tag] || 0, 5);
        if (core.bias === c.tag) w += 1.6;
        if (owned[c.id]) w *= 1.15;
        if (c.tag === 'void' && core.bias !== 'void') w *= 0.55;
        return w;
      }, this.rand);
      used.add(c.id);
      chosen.push(c.id);
    }
    return chosen;
  }
  /** 選択肢の文字列を解釈 ('id' / 'id+' = 進化) */
  parseChoice(ch) {
    if (typeof ch !== 'string') return { id: null, evo: false, card: null };
    const evo = ch.endsWith('+');
    const id = evo ? ch.slice(0, -1) : ch;
    return { id, evo, card: CARD_MAP[id] };
  }
  pickCard(ch) {
    const r = this.run;
    const q = r.queue[0];
    if (!q || q.type !== 'card' || !q.choices.includes(ch)) return false;
    const { id, evo, card: c } = this.parseChoice(ch);
    if (!c) return false;
    const m = this.meta;
    r.evo ||= {};
    let lv = r.cards[id] || 0, e = r.evo[id] || 0;
    if (evo) {
      e = r.evo[id] = e + 1;
      if (e === 1) m.life.evo++; else m.life.awaken++;
    } else {
      if (c.mat) for (const mid of c.mat) { delete r.cards[mid]; delete r.evo[mid]; }
      lv = r.cards[id] = lv + 1;
      if (c.mat) m.life.fusion++;
    }
    if (!r.monoTag) r.monoTag = c.tag;
    r.picks = (r.picks || 0) + 1;
    m.discovered[id] = true;
    // 図鑑・履歴
    const cx = m.codex[id] || (m.codex[id] = { n: 0, lv: 0, evo: 0, t: Date.now() });
    const isNew = cx.n === 0;
    const starsBefore = masteryStars(cx.n);
    cx.n++; cx.lv = Math.max(cx.lv, lv); cx.evo = Math.max(cx.evo, e);
    if (isNew && c.hidden) m.life.hidden++;
    if (c.r === 'L' && lv === 1 && !evo) m.life.legendary++;
    if (RARITY[c.r].rank >= 5 && c.r !== 'F' && isNew) m.life.myth++;
    m.hist.unshift({ id, e, t: Date.now(), d: r.depth });
    if (m.hist.length > 60) m.hist.length = 60;
    const pct = codexPct(m);
    if (isNew || masteryStars(cx.n) !== starsBefore) { m.life.codexPct = pct; this.P = computePerm(m); this.Pvoid = null; }
    r.queue.shift();
    this.recalc();
    if (c.onPick && !evo) c.onPick(this);
    this.emit('card', { id, lv, evo: e, evolved: evo, isNew, rarity: c.r, fusion: !!c.mat });
    if (r.queue.length) this.emit('queue', r.queue[0]);
    return true;
  }
  skipCard() {
    const r = this.run;
    const q = r.queue[0];
    if (!q || q.type !== 'card') return ZERO;
    r.queue.shift();
    const g = this.killReward('normal').mul(this.stageNeed() * 4);
    this.addGold(g, 'skip');
    this.emit('skip', { amount: g });
    if (r.queue.length) this.emit('queue', r.queue[0]);
    return g;
  }
  reroll() {
    const r = this.run;
    const q = r.queue[0];
    if (!q || q.type !== 'card' || r.rerolls <= 0) return false;
    r.rerolls--;
    q.choices = this.rollCards(q.src, q.rareOnly);
    if (!q.choices.length) { r.queue.shift(); if (r.queue.length) this.emit('queue', r.queue[0]); return true; }
    this.emit('reroll', q);
    return true;
  }
  pickRoute(id) {
    const r = this.run;
    const q = r.queue[0];
    if (!q || q.type !== 'route' || !q.choices.includes(id)) return false;
    r.queue.shift();
    r.route = id;
    this.recalc();
    const rt = ROUTE_MAP[id];
    if (rt.onPick) rt.onPick(this);
    this.emit('route', { id });
    // 新ゾーンの敵を航路補正で作り直す
    if (r.enemy && r.enemy.type !== 'boss' && r.enemy.hp.l === r.enemy.maxHp.l) this.spawnEnemy(ZERO);
    if (r.queue.length) this.emit('queue', r.queue[0]);
    return true;
  }
  /** 自動選択用の評価値 */
  scoreChoice(ch) {
    const { id, evo, card: c } = this.parseChoice(ch);
    if (!c) return -99;
    const core = CORE_MAP[this.run.core];
    const pol = this.meta.auto.policy;
    let s = RARITY[c.r].rank * 10;
    if (evo) s += 6;
    if (c.mat) s += 20;
    if (c.hidden) s += 8;
    const tagW = pol === 'synergy' ? 4 : 1.2;
    for (const t of c.tags) s += Math.min(this.tagCounts[t] || 0, 8) * tagW;
    if (core.bias && c.tags.includes(core.bias)) s += pol === 'synergy' ? 10 : 4;
    for (const st of SETS) if (st.cards.includes(id) && !this.run.cards[id]) {
      const have = st.cards.filter((x) => this.run.cards[x]).length;
      s += have * (pol === 'synergy' ? 6 : 3);
    }
    if (c.curse && core.bias !== 'void') s -= 6;
    if (c.id === 'ko_shodo' && !this.S.autoZero) s -= 15;
    return s;
  }
  autoChoose() {
    const r = this.run;
    let guard = 0;
    while (r && r.queue.length && guard++ < 20) {
      const q = r.queue[0];
      if (q.type === 'card') {
        let best = q.choices[0], bs = -Infinity;
        for (const ch of q.choices) { const s = this.scoreChoice(ch); if (s > bs) { bs = s; best = ch; } }
        this.pickCard(best);
      } else {
        const pref = ['gift', 'abyss', 'rich', 'forge', 'fever', 'storm', 'swift', 'trial', 'calm'];
        let pick = q.choices[0];
        if (r.lives < this.S.lives && q.choices.includes('calm')) pick = 'calm';
        else for (const p of pref) if (q.choices.includes(p)) { pick = p; break; }
        this.pickRoute(pick);
      }
    }
  }

  // ───────── ラン終了 ─────────
  coreRewardFor(run = this.run) {
    const base = coreRewardAt(run.maxDepth);
    const core = CORE_MAP[run.core];
    const mult = (1 + 0.15 * this.metaLv('m_corebonus') + run.coreBonus + (run.triumph || 0)) * (core.coreMul || 1);
    let lg = this.permFor(run).lgCore;
    if (this.run === run) lg += this.S.lgCore;
    return N.max(ONE, base.mul(mult).mulLog(lg)).floor();
  }
  endRun(reason = 'retire') {
    const r = this.run;
    if (!r) return null;
    const cores = this.coreRewardFor(r);
    const m = this.meta;
    const prevBest = m.bestByCore[r.core] || 0;
    this.gainRd(Math.floor(r.maxDepth / 25));
    m.cores = m.cores.add(cores);
    m.life.coresEarned = m.life.coresEarned.add(cores);
    m.life.runs++;
    if (reason === 'auto') m.life.autoRuns = (m.life.autoRuns || 0) + 1;
    m.bestByCore[r.core] = Math.max(prevBest, r.maxDepth);
    const summary = {
      reason, depth: r.maxDepth, cores, core: r.core, chal: r.chal,
      kills: r.stats.kills, time: r.stats.time, maxHit: r.stats.maxHit, maxCombo: r.stats.maxCombo,
      maxTier: r.stats.maxTier, bossKills: r.stats.bossKills, stars: r.stats.stars, cards: { ...r.cards }, evo: { ...(r.evo || {}) },
      newBest: r.maxDepth > prevBest, best: m.best,
      area: r.area, heat: r.heat || 0, pacts: [...(r.pacts || [])], gear: r.stats.gear || 0, rare: r.stats.rare ?? -1, mats: { ...(r.stats.mats || {}) },
    };
    this.run = null;
    // 自動周回の停止条件: 記録を更新した
    if (reason === 'auto' && summary.newBest && m.stop.rec && labLv(m, 'au_stop') && m.auto.run) { m.auto.run = false; summary.stopped = true; this.emit('autoStop', { why: '記録を更新' }); }
    let metaBought = 0;
    if (this.P.auto.meta && m.auto.meta) metaBought = this.autoSpendMeta();
    summary.metaBought = metaBought;
    this.checkAch();
    this.emit('runEnd', summary);
    return summary;
  }

  // ───────── 試練 ─────────
  chalAvail(id) {
    const c = CHAL_MAP[id];
    if (!c) return false;
    return c.arena ? sysOn(this.meta, 'arena') || !!this.P.chal : !!this.P.chal;
  }
  completeChallenge() {
    const r = this.run, m = this.meta;
    const id = r.chal;
    const tier = (m.chal[id] || 0) + 1;
    m.chal[id] = tier;
    m.life.chal = chalTotal(m); m.life.chalKinds = chalKinds(m);
    this.refreshPerm();
    this.emit('chalClear', { id, tier });
    this.endRun('chal');
  }

  // ───────── 階層リセット ─────────
  layerBest(k) { return this.meta.L[k].best; }
  /** 今リセットした場合に得られるポイント (N, 整数) */
  pending(k) {
    const base = layerBaseLog(k, this.meta.L[k].best);
    if (base === -Infinity) return ZERO;
    const P = this.P;
    const run = this.run ? (this.S.ptRun[k] || 0) : 0;
    const v = N.fromLog(base + P.lgPt[k] + run).floor();
    return v.l < 0 ? ZERO : v;
  }
  layerUnlocked(k) { return (this.meta.life.pc[k] || 0) > 0 || this.meta.L[k].best >= LAYERS[k].T; }
  canPrestige(k) { return this.meta.L[k].best >= LAYERS[k].T && this.pending(k).gte(1); }
  prestige(k, auto = false) {
    if (!this.canPrestige(k)) return null;
    const m = this.meta;
    const gain = this.pending(k);
    const Pb = this.P; // リセット前の永続ボーナス (保持系の判定に使う)
    this.run = null;
    const Lk = m.L[k];
    Lk.pts = Lk.pts.add(gain); Lk.total = Lk.total.add(gain); Lk.count++;
    m.life.pc[k] = (m.life.pc[k] || 0) + 1;
    for (let j = 1; j < k; j++) {
      const Lj = m.L[j];
      const keepAll = !!Pb.keepAll[j], keepAuto = !!Pb.keepAuto[j];
      const sk = {};
      if (keepAll || keepAuto) for (const n of SKILLS[j]) { const lv = Lj.sk[n.id] || 0; if (lv > 0 && (keepAll || n.kind === 'auto')) sk[n.id] = lv; }
      const sp = Pb.startPts[j] > 0 ? N.fromLog(Pb.startPts[j]).floor() : ZERO;
      m.L[j] = { pts: sp, total: sp, count: 0, best: 0, sk, off: Lj.off || {} };
    }
    for (let j = 1; j <= k; j++) m.L[j].best = 0;
    // 星核・星図
    m.cores = ZERO;
    const up = {};
    if (Pb.keepMeta > 0) for (const id in m.up) { const lv = Math.floor(m.up[id] * Math.min(1, Pb.keepMeta)); if (lv > 0) up[id] = lv; }
    m.up = up;
    if (k >= 4 && !Pb.keepChal) m.chal = {};
    if (k >= 5) { m.furnace = { e: ZERO, lv: [0, 0, 0] }; m.universe = (m.universe || 0) + 1; }
    this.refreshPerm();
    this.checkAch();
    this.emit('prestige', { k, gain, auto });
    return gain;
  }
  // スキル
  canBuySkill(k, id) {
    const n = SKILL_MAP[id]; const Lk = this.meta.L[k];
    if (!n || n.layer !== k) return false;
    const lv = Lk.sk[id] || 0;
    if (lv >= n.max || !nodeVisible(this.meta, n) || !nodeReqMet(this.meta, n)) return false;
    return Lk.pts.gte(nodeCost(n, lv));
  }
  buySkill(k, id) {
    if (!this.canBuySkill(k, id)) return false;
    const n = SKILL_MAP[id]; const Lk = this.meta.L[k];
    const lv = Lk.sk[id] || 0;
    Lk.pts = Lk.pts.sub(nodeCost(n, lv));
    Lk.sk[id] = lv + 1;
    this.refreshPerm();
    this.emit('skill', { k, id, lv: lv + 1 });
    return true;
  }
  toggleRule(k, id) {
    const Lk = this.meta.L[k];
    if (!(Lk.sk[id] > 0) || SKILL_MAP[id].kind !== 'rule') return false;
    Lk.off ||= {};
    Lk.off[id] = !Lk.off[id];
    this.refreshPerm();
    return true;
  }
  autoBuySkills(k) {
    const Lk = this.meta.L[k];
    let n = 0;
    for (let guard = 0; guard < 60; guard++) {
      let best = null, bc = Infinity;
      for (const nd of SKILLS[k]) {
        if (nd.kind === 'rule') continue;
        const lv = Lk.sk[nd.id] || 0;
        if (lv >= nd.max || !nodeVisible(this.meta, nd) || !nodeReqMet(this.meta, nd)) continue;
        const c = nodeCost(nd, lv).l;
        if (c < bc) { bc = c; best = nd; }
      }
      if (!best || Lk.pts.l < bc) break;
      const lv = Lk.sk[best.id] || 0;
      Lk.pts = Lk.pts.sub(nodeCost(best, lv));
      Lk.sk[best.id] = lv + 1;
      n++;
    }
    if (n) { this.refreshPerm(); this.emit('skill', { k, auto: true, n }); }
    return n;
  }
  // 次元炉
  furnRateLog() { return furnRateLog(this.P, this.meta); }
  tickFurnace(dt) {
    if (!this.P.furnace || dt <= 0) return;
    const f = this.meta.furnace;
    f.e = f.e.add(N.fromLog(this.furnRateLog() + LOG(dt)));
  }
  buyFurnace(i) {
    const f = this.meta.furnace, F = FURNACES[i];
    if (!this.P.furnace) return false;
    const c = furnCost(F, f.lv[i]);
    if (f.e.lt(c)) return false;
    f.e = f.e.sub(c); f.lv[i]++;
    this.refreshPerm();
    this.emit('furnace', { i, lv: f.lv[i] });
    return true;
  }
  // 創世の律
  buyLaw(id) {
    const l = LAWS.find((x) => x.id === id);
    const L5 = this.meta.L[5];
    if (!l || !this.P.laws) return false;
    const lv = this.meta.laws[id] || 0;
    const c = lawCost(l, lv);
    if (L5.pts.lt(c)) return false;
    L5.pts = L5.pts.sub(c);
    this.meta.laws[id] = lv + 1;
    this.refreshPerm();
    this.emit('law', { id, lv: lv + 1 });
    return true;
  }

  // ───────── 自動化 ─────────
  /** ラン外も含めた時間経過 (次元炉・自動スキル・自動リセット)。App とシミュレーターが毎フレーム呼ぶ */
  tick(dt) {
    this.tickFurnace(dt);
    this._autoT += dt;
    if (this._autoT < 0.25) return;
    const t = this._autoT; this._autoT = 0;
    const P = this.P, A = this.meta.auto, r = this.run;
    if (r) {
      this._bT = (this._bT || 0) + t;
      if (this._bT >= 2) { this.updateBuilds(this._bT); this._bT = 0; }
      if (P.auto.card && A.card && r.queue.length) this.autoChoose();
      if (P.auto.buy && A.buy && !r.queue.length) this.autoBuy();
      if (r.farming && !r.ev) {
        r.farmT += t;
        if (P.auto.boss && A.boss && r.farmT > 4 && (this.bossWinnable() || r.farmT > 30)) { r.farmT = 0; this.challengeBoss(); }
      }
      if (P.auto.run && A.run && !r.queue.length && !r.ev && r.stats.time - r.lastProgT > (A.stall || 40) && (r.farming || r.stats.time - r.lastProgT > (A.stall || 40) * 2)) {
        this.endRun('auto');
        this.autoRestart = !!A.run; // 停止条件で止まったときは再出撃しない
      }
    }
    this._metaAutoT += t;
    if (this._metaAutoT >= 1) {
      this._metaAutoT = 0;
      this.tickV3();
      for (let k = 1; k <= 4; k++) if (P.auto['s' + k] && A['s' + k]) this.autoBuySkills(k);
      if (P.auto.furnace && A.furnace) for (let g = 0; g < 30; g++) {
        const f = this.meta.furnace; let bi = -1, bc = Infinity;
        for (let i = 0; i < 3; i++) { const c = furnCost(FURNACES[i], f.lv[i]).l; if (c < bc) { bc = c; bi = i; } }
        if (bi < 0 || !this.buyFurnace(bi)) break;
      }
      if (P.auto.law && A.law) for (let g = 0; g < 30; g++) {
        let bl = null, bc = Infinity;
        for (const l of LAWS) { const c = lawCost(l, this.meta.laws[l.id] || 0).l; if (c < bc) { bc = c; bl = l; } }
        if (!bl || !this.buyLaw(bl.id)) break;
      }
      // 自動リセット (上位から判定)
      for (let k = 5; k >= 1; k--) {
        if (!P.auto['p' + k] || !A.pOn[k] || !this.canPrestige(k)) continue;
        if (this.run && (this.run.chal || this.run.ev)) continue;
        const Lk = this.meta.L[k];
        const need = Lk.total.zero ? ONE : N.max(ONE, Lk.total.mul(A.pRatio[k] || 1));
        if (this.pending(k).gte(need)) {
          this.prestige(k, true);
          this.autoRestart = true;
          break;
        }
      }
    }
  }

  // ───────── 実績 ─────────
  checkAch() {
    const m = this.meta;
    for (const a of ACHIEVEMENTS) {
      if (m.ach[a.id]) continue;
      if (a.check(m)) {
        m.ach[a.id] = true;
        m.cores = m.cores.add(N.from(a.reward));
        this.emit('ach', a);
      }
    }
  }

  // ───────── 放置報酬 ─────────
  /** o.run=false: ラン分を計算しない / o.furnace=false: 次元炉を計算しない (二重計上の防止) */
  applyOffline(sec, o = {}) {
    const res = { gold: ZERO, cores: ZERO, energy: ZERO, sec: 0 };
    if (sec < 60) return res;
    const P = this.P;
    const capH = 4 + P.offCap;
    const t = Math.min(sec, capH * 3600);
    res.sec = t;
    const r = this.run;
    if (r && o.run !== false && !r.queue.length) {
      const hp = enemyHpLog(r.depth) + this.S.hpLgAdd + this.depthHp(r.depth);
      let dps = this.autoRawLog() + this.S.gStatic;
      // 自動光撃も放置中の撃破に数える (会心・コンボは含めない控えめな計算)
      const asR = this.asRate();
      if (asR > 0) dps = lsum(dps, this.tapRawLog() + this.S.asLg + this.S.gStatic + LOG(asR));
      if (dps > -Infinity) {
        const ktLog = Math.max(LOG(0.5), hp - dps);
        const killsLog = LOG(t) - ktLog + LOG(0.5 * (1 + P.offEff));
        const g = this.killReward('normal').mulLog(killsLog);
        if (!g.zero) { this.addGold(g, 'offline'); res.gold = g; }
      }
      if (P.offCore > 0) {
        const c = this.coreRewardFor(r).mul(P.offCore * t / 3600).floor();
        if (!c.zero) { this.meta.cores = this.meta.cores.add(c); res.cores = c; }
      }
    }
    if (P.furnace && o.furnace !== false) {
      const before = this.meta.furnace.e;
      this.tickFurnace(t * (1 + P.offFurn));
      res.energy = this.meta.furnace.e.sub(before);
    }
    return res;
  }
}

Object.assign(Game.prototype, V3, FORGE);
