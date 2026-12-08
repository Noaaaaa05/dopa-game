// ゲームロジック本体 (DOM非依存: シミュレーションからも利用)
import {
  baseStats, CARDS, CARD_MAP, SYNERGY, UPGRADES, UPGRADE_MAP, META, META_MAP,
  CORES, CORE_MAP, ROUTES, ROUTE_MAP, RARITY, ACHIEVEMENTS, zoneOf, TAG_ORDER,
} from './data.js';
import { weightedPick } from './util.js';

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

function hpLog(d) { const x = d - 1; return BAL.hpA * x + BAL.hpB * x * x; }
export function enemyHpAt(d) { return BAL.hp0 * 10 ** hpLog(d); }
export function enemyGoldAt(d) { return BAL.g0 * 10 ** (hpLog(d) * BAL.gR); }
export function upValue(id, L) {
  const u = UPGRADE_MAP[id];
  if (id === 'tap') return L * u.stepMul ** Math.floor(L / u.step);
  if (id === 'auto') return L <= 0 ? 0 : BAL.autoBase * L * u.stepMul ** Math.floor(L / u.step);
  return L;
}
export function coreRewardAt(depth) {
  // 線形部分 (序盤の安定感) + 敵HPの桁数に連動する指数部分 (深く潜るほど爆発的に増える)
  return Math.floor(BAL.cLin * depth + BAL.cK * 10 ** (BAL.cAlpha * hpLog(depth)) * Math.sqrt(depth));
}

export function newMeta() {
  return {
    cores: 0, best: 0, up: {}, core: 'white', ach: {}, hints: {}, bestByCore: {},
    life: { kills: 0, taps: 0, runs: 0, stars: 0, golden: 0, bossKills: 0, maxHit: 0, maxCombo: 0, maxTier: 0, legendary: 0, synMax: 0, playTime: 0, coresEarned: 0 },
    discovered: {},
  };
}

export class Game {
  constructor(meta, rng = Math.random) {
    this.meta = meta;
    this.rand = rng;
    this.run = null;
    this.S = baseStats();
    this.tagCounts = {};
    this.handlers = {};
    this.autoRush = false;
    this.achTimer = 0;
    this.income = 0; // 光子/秒 (移動平均)
    this._incomeAcc = 0; this._incomeT = 0;
  }

  on(ev, fn) { (this.handlers[ev] ||= []).push(fn); }
  emit(ev, d) { const h = this.handlers[ev]; if (h) for (const f of h) f(d); }

  metaLv(id) { return this.meta.up[id] || 0; }
  metaCost(id) { const m = META_MAP[id]; return Math.ceil(m.base * m.growth ** this.metaLv(id)); }
  metaUnlocked(id) { const m = META_MAP[id]; return !m.req || this.meta.best >= m.req; }
  buyMeta(id) {
    const m = META_MAP[id];
    const lv = this.metaLv(id);
    if (lv >= m.max || !this.metaUnlocked(id)) return false;
    const c = this.metaCost(id);
    if (this.meta.cores < c) return false;
    this.meta.cores -= c;
    this.meta.up[id] = lv + 1;
    return true;
  }
  coreUnlocked(id) { return this.meta.best >= CORE_MAP[id].req; }

  // ───────── ラン開始/再開 ─────────
  startRun(coreId = this.meta.core) {
    if (!this.coreUnlocked(coreId)) coreId = 'white';
    const core = CORE_MAP[coreId];
    const r = this.run = {
      v: 1, core: coreId, depth: 1, maxDepth: 1, kills: 0, farming: false,
      photons: 0, up: {}, cards: {}, lives: 3, rerolls: 1,
      combo: 0, comboT: 0, rush: 0, rushT: 0, rushReady: false,
      burn: 0, burnT: 0, frost: 0, charge: 0, starRead: 0, ocT: 0, oc: 0,
      gluttony: 0, massProd: 0, blessT: 0,
      star: null, starT: 22, bossT: 0, warnT: 0,
      route: null, coreBonus: 0, queue: [], enemy: null,
      autoT: 0, burnTickT: 0, cloudT: 0, flareT: 0,
      stats: { kills: 0, taps: 0, maxHit: 0, maxCombo: 0, crits: 0, bossKills: 0, stars: 0, golden: 0, dmg: 0, time: 0, maxTier: 0 },
    };
    for (const u of UPGRADES) r.up[u.id] = u.start;
    const head = this.metaLv('m_head') * 5;
    r.up.tap += head; r.up.auto += head;
    if (core.up) for (const k in core.up) r.up[k] += core.up[k];
    for (const id in core.start) r.cards[id] = core.start[id];
    this.recalc();
    r.lives = this.S.lives;
    r.rerolls = this.S.rerolls;
    this.meta.core = coreId;
    for (let i = 0; i < this.metaLv('m_first'); i++) this.queueCard('start');
    this.spawnEnemy(0);
    this.emit('runStart', r);
    return r;
  }

  loadRun(run) {
    this.run = run;
    this.recalc();
    if (!run.enemy) this.spawnEnemy(0);
  }

  // ───────── ステータス再計算 ─────────
  recalc() {
    const r = this.run;
    const S = baseStats();
    for (const m of META) { const lv = this.metaLv(m.id); if (lv > 0) m.apply(S, lv); }
    if (!r) { this.S = S; return S; }
    const core = CORE_MAP[r.core];
    if (core.tapMul) S.tapMul *= core.tapMul;
    if (core.coreMul) S.coreMul *= core.coreMul;
    // 強化
    S.critChance += 0.01 * r.up.crit; S.critDmg += 0.1 * r.up.crit;
    S.comboCap += 2 * r.up.combo;
    S.goldAdd += 0.15 * r.up.gain;
    // 星紋
    const counts = {};
    for (const id in r.cards) {
      const c = CARD_MAP[id]; const lv = r.cards[id];
      if (!c || lv <= 0) continue;
      c.apply(S, lv);
      counts[c.tag] = (counts[c.tag] || 0) + lv;
    }
    // シナジー
    const prevTiers = this.synTiers || {};
    const tiers = {};
    for (const tag of TAG_ORDER) {
      const n = counts[tag] || 0; let t = 0;
      for (const s of SYNERGY[tag]) if (n >= s.n) { s.apply(S); t++; }
      tiers[tag] = t;
      if (t > (prevTiers[tag] || 0) && this.synTiers) this.emit('synergy', { tag, tier: t });
      if (t > this.meta.life.synMax) this.meta.life.synMax = t;
    }
    this.synTiers = tiers;
    this.tagCounts = counts;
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
    // 派生
    if (S.critHalf) S.critChance *= 0.5;
    if (S.thunderOver && S.thunderChance > 1) {
      S.thunderChains += Math.floor((S.thunderChance - 1) / 0.2);
      S.thunderChance = 1;
    }
    S.bossTime = Math.max(8, S.bossTime * (S.bossTimeMul || 1));
    S.lives = Math.max(1, S.lives);
    this.S = S;
    if (r.lives > S.lives) r.lives = S.lives;
    return S;
  }

  // ───────── 数値計算 ─────────
  totalUpLevels() { const u = this.run.up; return u.tap + u.auto + u.crit + u.combo + u.gain; }
  globalMul() {
    const S = this.S, r = this.run;
    let m = S.allMul;
    if (S.investor) m *= 1 + S.investor * this.totalUpLevels();
    if (S.gluttony) m *= 1 + 0.01 * r.gluttony;
    if (r.rushT > 0) m *= S.rushMul;
    if (r.blessT > 0) m *= 5;
    return m;
  }
  autoDpsRaw() {
    const S = this.S, r = this.run;
    if (S.autoZero) return 0;
    let d = upValue('auto', r.up.auto) * (1 + S.autoAdd) * S.autoMul;
    if (S.massProd) d *= 1 + S.massProd * r.massProd;
    if (r.ocT > 0) d *= 1 + r.oc;
    return d;
  }
  autoDps() { return this.autoDpsRaw() * this.globalMul(); }
  tapBaseRaw() {
    const S = this.S, r = this.run;
    let d = upValue('tap', r.up.tap) * (1 + S.tapAdd) * S.tapMul;
    if (S.tapFromAuto) d += this.autoDpsRaw() * S.tapFromAuto;
    if (S.burnTap) d *= 1 + S.burnTap * Math.floor(r.burn);
    return d;
  }
  tapBase() { return this.tapBaseRaw() * this.globalMul(); }
  comboMul() {
    const S = this.S, c = this.run.combo;
    let eff = Math.min(c, S.comboCap);
    if (S.comboInfinite && c > S.comboCap) eff = S.comboCap + (c - S.comboCap) * 0.5;
    return 1 + eff * S.comboPer;
  }
  enemyAmp() {
    const S = this.S, f = Math.floor(this.run.frost);
    if (f <= 0 || S.frostMax <= 0) return 1;
    return S.frostExp ? (1 + S.frostAmp) ** f : 1 + f * S.frostAmp;
  }
  critChanceNow() {
    const S = this.S, r = this.run;
    return S.critChance + (r.rushT > 0 ? S.rushCrit : 0) + r.starRead;
  }
  rollTier(chance) {
    let t = Math.floor(chance);
    if (this.rand() < chance - t) t++;
    if (t > 0) t += this.S.critTierBonus;
    return Math.min(t, 8);
  }
  critMul(t) { return t <= 0 ? 1 : (this.S.critDmg * this.S.critDmgMul) ** t; }
  burnDps() {
    const S = this.S, r = this.run;
    if (r.burn <= 0 || S.burnMax <= 0) return 0;
    return Math.floor(r.burn) * S.burnPct * S.burnMul * this.tapBase();
  }
  goldMulTotal() {
    const S = this.S;
    return (1 + S.goldAdd) * S.goldMul * (this.run.rushT > 0 ? S.rushGold : 1);
  }
  killReward(type = 'normal', depth = this.run.depth) {
    let g = enemyGoldAt(depth) * this.goldMulTotal();
    if (type === 'elite') g *= BAL.eliteGold;
    else if (type === 'boss') g *= BAL.bossGold;
    else if (type === 'golden') g *= BAL.goldenGold;
    return g;
  }
  stageNeed() { return Math.max(1, Math.round(BAL.need * this.S.stageNeedMul)); }

  // ───────── 強化 ─────────
  upCost(id, L = this.run.up[id]) {
    const u = UPGRADE_MAP[id];
    return u.cost0 * u.growth ** (L - u.start) * this.S.costMul;
  }
  upCostN(id, n) {
    const u = UPGRADE_MAP[id];
    const c = this.upCost(id);
    return c * (u.growth ** n - 1) / (u.growth - 1);
  }
  upMaxAffordable(id) {
    const u = UPGRADE_MAP[id];
    const r = this.run;
    const c = this.upCost(id);
    let n = Math.floor(Math.log(1 + r.photons * (u.growth - 1) / c) / Math.log(u.growth) + 1e-9);
    n = Math.min(n, u.max - r.up[id]);
    while (n > 0 && this.upCostN(id, n) > r.photons * (1 + 1e-12)) n--;
    return Math.max(0, n);
  }
  buyUp(id, mode = 1) {
    const r = this.run, u = UPGRADE_MAP[id];
    if (!r || r.up[id] >= u.max) return 0;
    let n;
    if (mode === 'max') n = this.upMaxAffordable(id);
    else {
      n = Math.min(mode, u.max - r.up[id]);
      if (this.upCostN(id, n) > r.photons) n = Math.min(n, this.upMaxAffordable(id));
    }
    if (n <= 0) return 0;
    const cost = this.upCostN(id, n);
    if (cost > r.photons * (1 + 1e-12)) return 0;
    const before = r.up[id];
    r.photons = Math.max(0, r.photons - cost);
    r.up[id] += n;
    this.recalc();
    const milestone = u.step && Math.floor(r.up[id] / u.step) > Math.floor(before / u.step);
    this.emit('upgrade', { id, lv: r.up[id], n, milestone });
    return n;
  }

  // ───────── 敵 ─────────
  spawnEnemy(carry) {
    const r = this.run, S = this.S, d = r.depth;
    let type = 'normal';
    if (!r.farming) {
      if (d % 10 === 0) type = 'boss';
      else if (d % 10 === 5) type = 'elite';
    }
    if (type === 'normal' && this.rand() < S.goldenChance) type = 'golden';
    let hp = enemyHpAt(d) * S.enemyHpMul;
    if (type === 'elite') hp *= BAL.eliteHp;
    else if (type === 'boss') hp *= BAL.bossHp;
    else if (type === 'golden') hp *= BAL.goldenHp;
    const z = zoneOf(d);
    const seed = this.rand();
    let name;
    if (type === 'boss') name = z.boss;
    else name = z.enemies[Math.floor(seed * z.enemies.length) % z.enemies.length];
    if (type === 'golden') name = '黄金の' + name;
    const e = { type, hp, maxHp: hp, depth: d, seed, name, zone: z.baseIndex, hue: z.hue };
    r.enemy = e;
    if (type === 'boss') {
      r.bossT = S.bossTime; r.bossMax = S.bossTime; r.warnT = BAL.warn;
      if (S.bigBang) e.hp -= e.maxHp * S.bigBang;
      this.emit('bossWarn', e);
    } else r.warnT = 0;
    if (carry > 0 && type !== 'boss') e.hp = Math.max(e.maxHp * 0.02, e.hp - carry);
    if (!S.burnCarry) { r.burn = 0; }
    r.frost = 0;
    this.emit('spawn', e);
  }

  deal(amount, kind, tier = 0) {
    const r = this.run, e = r.enemy;
    if (!e || e.hp <= 0 || !(amount > 0)) return;
    e.hp -= amount;
    r.stats.dmg += amount;
    if (amount > r.stats.maxHit) {
      r.stats.maxHit = amount;
      if (amount > this.meta.life.maxHit) this.meta.life.maxHit = amount;
    }
    this.emit('hit', { amount, kind, tier, type: e.type });
    if (e.hp <= 0) this.kill(-e.hp);
  }

  kill(over) {
    const r = this.run, S = this.S, e = r.enemy;
    r.stats.kills++; this.meta.life.kills++;
    const reward = this.killReward(e.type, e.depth);
    this.addGold(reward, 'kill');
    if (e.type === 'golden') { r.stats.golden++; this.meta.life.golden++; }
    if (S.gluttony) r.gluttony++;
    this.addRush(e.type === 'boss' ? 35 : e.type === 'elite' ? 12 : 3);
    this.emit('kill', { enemy: e, reward });
    let carry = over * S.overkill;
    if (e.type === 'boss') {
      r.stats.bossKills++; this.meta.life.bossKills++;
      r.bossT = 0; r.farming = false;
      const trial = r.route === 'trial';
      this.advance();
      this.queueCard('boss', trial);
      this.queueRoute();
      carry = 0;
    } else if (e.type === 'elite') {
      this.advance();
      this.queueCard('elite');
    } else if (!r.farming) {
      r.kills++;
      if (r.kills >= this.stageNeed()) this.advance();
    }
    this.spawnEnemy(carry);
  }

  advance() {
    const r = this.run, S = this.S;
    const prevZone = Math.floor((r.depth - 1) / 10);
    r.depth++; r.kills = 0;
    if (r.depth > r.maxDepth) r.maxDepth = r.depth;
    if (S.massProd) r.massProd++;
    if (S.interest > 0) {
      const cap = this.killReward('normal') * this.stageNeed() * 20;
      this.addGold(Math.min(r.photons * S.interest, cap), 'interest');
    }
    if (r.depth > this.meta.best) {
      const before = this.meta.best;
      this.meta.best = r.depth;
      for (const c of CORES) if (c.req > before && c.req <= r.depth) this.emit('coreUnlock', c);
    }
    this.emit('stage', { depth: r.depth });
    if (Math.floor((r.depth - 1) / 10) !== prevZone) this.emit('zone', zoneOf(r.depth));
  }

  addGold(g, src) {
    if (!(g > 0)) return;
    this.run.photons += g;
    this._incomeAcc += g;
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

  tap() {
    const r = this.run;
    if (!this.canAct()) return null;
    const S = this.S;
    r.stats.taps++; this.meta.life.taps++;
    // コンボ
    r.combo = r.comboT > 0 ? r.combo + 1 : 1;
    r.comboT = S.comboWindow;
    if (r.combo > r.stats.maxCombo) {
      r.stats.maxCombo = r.combo;
      if (r.combo > this.meta.life.maxCombo) this.meta.life.maxCombo = r.combo;
    }
    if (COMBO_MILESTONES.includes(r.combo)) this.emit('comboMilestone', r.combo);
    // オーバークロック
    if (S.overclock > 0) { r.oc = Math.min(S.overclock, r.oc + 0.03); r.ocT = 2; }
    this.addRush(0.8);
    const base = this.tapBase();
    const cm = this.comboMul();
    const hits = 1 + (this.rand() < S.doubleHit ? 1 : 0) + (S.doubleHit > 1 && this.rand() < S.doubleHit - 1 ? 1 : 0);
    let maxTier = 0;
    for (let i = 0; i < hits; i++) {
      if (!r.enemy || r.queue.length) break;
      const tier = this.rollTier(this.critChanceNow());
      if (tier > maxTier) maxTier = tier;
      this.onCrit(tier);
      this.deal(base * cm * this.critMul(tier) * this.enemyAmp(), i === 0 ? 'tap' : 'double', tier);
    }
    if (S.starRead) r.starRead = maxTier > 0 ? 0 : r.starRead + S.starRead;
    if (!r.enemy || r.queue.length) return maxTier;
    // 焔
    if (S.burnMax > 0) this.addBurn(S.burnRate);
    // 氷
    if (S.frostMax > 0) this.addFrost(S.frostRate);
    // 雷
    if (S.thunderChance > 0 && r.queue.length === 0) {
      if (this.rand() < S.thunderChance) this.thunder(1);
      else if (S.thunderCharge) r.charge = Math.min(30, r.charge + 1);
    }
    return maxTier;
  }

  onCrit(tier) {
    if (tier <= 0) return;
    const r = this.run, S = this.S;
    r.stats.crits++;
    if (tier > r.stats.maxTier) r.stats.maxTier = tier;
    if (tier > this.meta.life.maxTier) this.meta.life.maxTier = tier;
    if (S.alchemy) this.addGold(this.killReward('normal') * S.alchemy * tier, 'alchemy');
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
      const dmg = this.tapBase() * S.shatterMul * (f / 10) * this.enemyAmp();
      r.frost = S.frostKeep ? Math.floor(f / 2) : 0;
      this.emit('shatter', { amount: dmg });
      if (S.shatterGold) this.addGold(this.killReward('normal') * S.shatterGold, 'shatter');
      this.deal(dmg, 'shatter', 0);
    }
  }
  thunder(scale) {
    const r = this.run, S = this.S;
    const mul = S.thunderMul * (1 + r.charge * S.thunderCharge);
    r.charge = 0;
    const tier = this.rollTier(this.critChanceNow());
    this.onCrit(tier);
    if (S.thunderRush && tier >= 1) this.addRush(3);
    const base = this.tapBase() * mul * scale * this.critMul(tier) * this.enemyAmp() * this.comboMul();
    const chains = S.thunderChains;
    this.emit('thunder', { chains, tier });
    this.deal(base, 'thunder', tier);
    for (let i = 1; i <= chains; i++) {
      if (!r.enemy || r.queue.length || r.enemy.hp <= 0) break;
      this.deal(base * 0.8 ** i, 'chain', tier);
    }
  }

  // ───────── 時間経過 ─────────
  update(dt) {
    const r = this.run;
    if (!r) return;
    this._incomeT += dt;
    if (this._incomeT >= 1) {
      this.income = this.income * 0.7 + (this._incomeAcc / this._incomeT) * 0.3;
      this._incomeAcc = 0; this._incomeT = 0;
    }
    if (r.queue.length) return;
    const S = this.S;
    r.stats.time += dt;
    this.meta.life.playTime += dt;
    // コンボ
    if (r.comboT > 0) {
      r.comboT -= dt;
      if (r.comboT <= 0) {
        const c = r.combo;
        r.combo = S.comboKeep ? Math.floor(c / 2) : 0;
        if (S.comboKeep && r.combo > 0) r.comboT = S.comboWindow;
        if (c >= 10) this.emit('comboBreak', c);
      }
    }
    if (r.rushT > 0) { r.rushT -= dt; if (r.rushT <= 0) { r.rushT = 0; this.emit('rushEnd'); } }
    if (r.blessT > 0) r.blessT = Math.max(0, r.blessT - dt);
    if (r.ocT > 0) { r.ocT -= dt; if (r.ocT <= 0) r.oc = 0; }
    // 流れ星
    this.updateStar(dt);
    // ボス警告
    if (r.warnT > 0) { r.warnT -= dt; return; }
    // 衛星
    r.autoT += dt;
    while (r.autoT >= 0.25) {
      r.autoT -= 0.25;
      if (r.queue.length || !this.run) return;
      this.autoTick();
    }
    // 燃焼
    if (r.burn > 0) {
      r.burnT -= dt;
      r.burnTickT += dt;
      while (r.burnTickT >= 0.5) {
        r.burnTickT -= 0.5;
        if (r.queue.length || !this.run) return;
        const dmgBase = this.burnDps() * 0.5 * this.enemyAmp();
        let tier = 0;
        if (S.burnCrit) { tier = this.rollTier(this.critChanceNow()); this.onCrit(tier); }
        this.deal(dmgBase * this.critMul(tier), 'burn', tier);
      }
      if (r.burnT <= 0) r.burn = 0;
      // フレア
      if (S.flare && r.burn >= S.burnMax) {
        r.flareT += dt;
        if (r.flareT >= 3) {
          r.flareT = 0;
          const dmg = this.burnDps() * 40 * this.enemyAmp();
          this.emit('flare', { amount: dmg });
          this.deal(dmg, 'flare', 0);
        }
      }
    } else r.burnTickT = 0;
    // 雷雲
    if (S.thunderCloud > 0) {
      r.cloudT += dt;
      if (r.cloudT >= S.thunderCloud) { r.cloudT = 0; if (!r.queue.length) this.thunder(1); }
    }
    // ボス制限時間
    if (r.enemy && r.enemy.type === 'boss' && r.queue.length === 0) {
      const slow = S.frostSlow && r.frost >= 5 ? 0.5 : 1;
      r.bossT -= dt * slow;
      if (r.bossT <= 0) this.bossFail();
    }
    // 実績チェック
    this.achTimer += dt;
    if (this.achTimer >= 1) { this.achTimer = 0; this.checkAch(); }
  }

  autoTick() {
    const r = this.run, S = this.S;
    const dps = this.autoDps();
    if (dps <= 0) return;
    let tier = 0;
    if (S.autoCrit) { tier = this.rollTier(this.critChanceNow()); this.onCrit(tier); }
    if (S.autoCombo && r.combo > 0) r.comboT = Math.max(r.comboT, S.comboWindow);
    this.deal(dps * 0.25 * this.critMul(tier) * this.enemyAmp(), 'auto', tier);
    if (S.autoElem && this.run.queue.length === 0) {
      if (S.burnMax > 0) this.addBurn(0.5);
      if (S.frostMax > 0) this.addFrost(0.25);
      if (S.thunderChance > 0 && this.rand() < S.thunderChance * 0.15) this.thunder(1);
    }
  }

  bossFail() {
    const r = this.run;
    r.lives--;
    r.combo = 0; r.comboT = 0;
    this.emit('bossFail', { lives: r.lives });
    if (r.lives <= 0) { this.endRun('dead'); return; }
    r.farming = true;
    r.depth = r.depth - 1;
    r.kills = 0;
    this.spawnEnemy(0);
  }
  challengeBoss() {
    const r = this.run;
    if (!r || !r.farming) return;
    r.farming = false;
    r.depth += 1;
    this.spawnEnemy(0);
  }

  // ───────── 流れ星 ─────────
  updateStar(dt) {
    const r = this.run, S = this.S;
    if (r.star) {
      r.star.t += dt / r.star.dur;
      if (r.star.t >= 1) { r.star = null; this.emit('starMiss'); }
      return;
    }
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
    const kinds = [
      { id: 'rain', w: 40 }, { id: 'rush', w: 22 }, { id: 'bless', w: 26 }, { id: 'card', w: 12 },
    ];
    const k = weightedPick(kinds, (x) => x.w, this.rand).id;
    let amount = 0;
    if (k === 'rain') { amount = this.killReward('normal') * this.stageNeed() * 6 * S.starPower; this.addGold(amount, 'star'); }
    else if (k === 'rush') { if (r.rushT > 0) r.rushT += 5; else { r.rush = 100; r.rushReady = true; this.startRush(); } }
    else if (k === 'bless') { r.blessT = 15 * S.starPower; }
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
  rollCards(src, rareOnly) {
    const r = this.run, S = this.S;
    const core = CORE_MAP[r.core];
    const luck = S.luck;
    const rw = {
      C: RARITY.C.weight, R: RARITY.R.weight * (1 + luck), E: RARITY.E.weight * (1 + luck * 1.5), L: RARITY.L.weight * (1 + luck * 2),
    };
    if (src === 'boss') { rw.C *= 0.6; rw.R *= 1.2; rw.E *= 1.8; rw.L *= 2; }
    else if (src === 'star' || src === 'route') { rw.C *= 0.85; rw.E *= 1.2; rw.L *= 1.2; }
    if (rareOnly) { rw.C = 0; rw.R = 0; }
    const owned = r.cards;
    const avail = CARDS.filter((c) => (owned[c.id] || 0) < c.max);
    const chosen = [];
    for (let i = 0; i < S.choices; i++) {
      const left = avail.filter((c) => !chosen.includes(c));
      if (!left.length) break;
      const rarities = ['C', 'R', 'E', 'L'].filter((k) => rw[k] > 0 && left.some((c) => c.r === k));
      let rar = weightedPick(rarities, (k) => rw[k], this.rand);
      let cands = left.filter((c) => c.r === rar);
      if (!cands.length) cands = left;
      const c = weightedPick(cands, (c) => {
        let w = 1 + 0.35 * Math.min(this.tagCounts[c.tag] || 0, 5);
        if (core.bias === c.tag) w += 1.6;
        if (owned[c.id]) w *= 1.15;
        if (c.tag === 'void' && core.bias !== 'void') w *= 0.55;
        return w;
      }, this.rand);
      chosen.push(c);
    }
    return chosen.map((c) => c.id);
  }
  pickCard(id) {
    const r = this.run;
    const q = r.queue[0];
    if (!q || q.type !== 'card' || !q.choices.includes(id)) return false;
    const c = CARD_MAP[id];
    const lv = (r.cards[id] || 0) + 1;
    r.cards[id] = lv;
    this.meta.discovered[id] = true;
    if (c.r === 'L' && lv === 1) this.meta.life.legendary++;
    r.queue.shift();
    this.recalc();
    if (c.onPick) c.onPick(this);
    this.emit('card', { id, lv });
    if (r.queue.length) this.emit('queue', r.queue[0]);
    return true;
  }
  skipCard() {
    const r = this.run;
    const q = r.queue[0];
    if (!q || q.type !== 'card') return 0;
    r.queue.shift();
    const g = this.killReward('normal') * this.stageNeed() * 4;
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
    if (r.enemy && r.enemy.hp === r.enemy.maxHp && r.enemy.type !== 'boss') this.spawnEnemy(0);
    if (r.queue.length) this.emit('queue', r.queue[0]);
    return true;
  }

  // ───────── ラン終了 ─────────
  coreRewardFor(run = this.run) {
    const base = coreRewardAt(run.maxDepth);
    const core = CORE_MAP[run.core];
    const mult = (1 + 0.15 * this.metaLv('m_corebonus') + run.coreBonus) * (core.coreMul || 1);
    return Math.max(1, Math.floor(base * mult));
  }
  endRun(reason = 'retire') {
    const r = this.run;
    if (!r) return null;
    const cores = this.coreRewardFor(r);
    const m = this.meta;
    const prevBest = m.bestByCore[r.core] || 0;
    m.cores += cores;
    m.life.coresEarned += cores;
    m.life.runs++;
    m.bestByCore[r.core] = Math.max(prevBest, r.maxDepth);
    const summary = {
      reason, depth: r.maxDepth, cores, core: r.core,
      kills: r.stats.kills, time: r.stats.time, maxHit: r.stats.maxHit, maxCombo: r.stats.maxCombo,
      maxTier: r.stats.maxTier, bossKills: r.stats.bossKills, stars: r.stats.stars, cards: { ...r.cards },
      newBest: r.maxDepth > prevBest, best: m.best,
    };
    this.run = null;
    this.checkAch();
    this.emit('runEnd', summary);
    return summary;
  }

  // ───────── 実績 ─────────
  checkAch() {
    const m = this.meta;
    for (const a of ACHIEVEMENTS) {
      if (m.ach[a.id]) continue;
      if (a.check(m)) {
        m.ach[a.id] = true;
        m.cores += a.reward;
        this.emit('ach', a);
      }
    }
  }

  // ───────── 放置報酬 ─────────
  applyOffline(sec) {
    const r = this.run;
    if (!r || sec < 60 || r.queue.length) return 0;
    const t = Math.min(sec, 4 * 3600);
    const hp = enemyHpAt(r.depth) * this.S.enemyHpMul;
    const dps = this.autoDpsRaw() * this.S.allMul;
    if (dps <= 0) return 0;
    const killTime = Math.max(0.5, hp / dps);
    const kills = (t / killTime) * 0.5;
    const g = kills * this.killReward('normal');
    if (g > 0) this.addGold(g, 'offline');
    return g;
  }
}
