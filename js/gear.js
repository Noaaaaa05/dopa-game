// 装備 (星遺物) ・素材・星工房の計算。DOM 非依存。
// 装備はどのリセットでも失われない。主能力は「装備レベル(拾った深度)」に応じて伸び、深い場所の装備ほど強い。
// 装備の力は今の敵の強さ(深度)に比例するので、強い装備→より深く→さらに強い装備…の循環は一定の値に収束する。
import { fmt, fmtMulLog } from './util.js';
import { TAGS, TAG_ORDER } from './data.js';

const lg = Math.log10;
const M = (l) => '×' + fmtMulLog(l);
const pct = (x) => `${Math.round(x * 100)}%`;
const f2 = (x) => (x >= 100 ? fmt(x) : x.toFixed(x >= 10 ? 1 : 2));

export const SLOTS = [
  { id: 'weapon', name: '武器', icon: 'weapon', main: 'タップダメージ', d: 'タップの威力を高める' },
  { id: 'crown', name: '王冠', icon: 'crown', main: '全ダメージ', d: 'すべての攻撃を底上げする' },
  { id: 'ring', name: '指輪', icon: 'ring', main: '会心ダメージ(段階ごと)', d: '会心を研ぎ澄ます' },
  { id: 'amulet', name: '護符', icon: 'amulet', main: '光子獲得', d: '生存と富をもたらす' },
  { id: 'relic', name: '星遺物', icon: 'relic', main: '獲得星核', d: '特殊な力を宿す古の遺物' },
  { id: 'engine', name: '動力核', icon: 'engine', main: '衛星DPS', d: '衛星と必殺技を動かす' },
];
export const SLOT_MAP = Object.fromEntries(SLOTS.map((s) => [s.id, s]));
const MAIN = { weapon: 1, crown: 0.5, ring: 0.12, amulet: 0.8, relic: 0.3, engine: 1 };

// レアリティ (n 通常 → a 天極)。minD: その深度以上で出現 / pc: 必要な階層リセット
export const GRAR = {
  n: { i: 0, name: '通常', color: '#aab6cc', f: 1, aff: 0, max: 10, w: 60, minD: 1, pot: 0.6 },
  u: { i: 1, name: '上質', color: '#6fe39a', f: 1.15, aff: 1, max: 15, w: 30, minD: 1, pot: 0.75 },
  r: { i: 2, name: '希少', color: '#4ea8ff', f: 1.3, aff: 2, max: 20, w: 11, minD: 15, pot: 0.9 },
  e: { i: 3, name: '英雄', color: '#c27bff', f: 1.5, aff: 3, max: 25, w: 3.4, minD: 50, pot: 1 },
  l: { i: 4, name: '伝説', color: '#ffcc4d', f: 1.7, aff: 4, max: 30, w: 0.8, minD: 110, pot: 1.15 },
  m: { i: 5, name: '神話', color: '#ff5f7e', f: 1.95, aff: 4, max: 40, w: 0.2, minD: 300, pot: 1.3, pc: 2 },
  a: { i: 6, name: '天極', color: '#9ff3ff', f: 2.2, aff: 5, max: 50, w: 0.05, minD: 650, pot: 1.5, pc: 3 },
};
export const GR_ORDER = ['n', 'u', 'r', 'e', 'l', 'm', 'a'];

// ───────────── 素材 ─────────────
export const MATS = {
  dust: { name: '星屑', icon: 'dust', color: '#cfe0ff', d: '敵・ボス・分解から。装備の強化に使う' },
  prism: { name: '光晶', icon: 'crystal', color: '#9ff3ff', d: 'ボスや宙域攻略から。再抽選・製造・進化に使う' },
  awk: { name: '覚醒石', icon: 'sparkle', color: '#ffd27a', d: '特殊ボス・レイドから。装備の覚醒・昇格に使う' },
  ember: { name: '紅蓮の残り火', icon: 'fire', color: '#ff7043', area: 'crimson', d: '紅蓮銀河の敵から' },
  frost: { name: '永久凍晶', icon: 'snow', color: '#6fe3ff', area: 'zero', d: '絶対零度領域の敵から' },
  spark: { name: '雷鳴の欠片', icon: 'bolt', color: '#ffe14d', area: 'storm', d: '雷鳴星域の敵から' },
  cog: { name: '機巧の歯車', icon: 'gear', color: '#7dffb2', area: 'machina', d: '機械宇宙の敵から' },
  gold: { name: '星金', icon: 'gem', color: '#ffc23d', area: 'aurum', d: '黄金星団の敵から' },
  dark: { name: '暗黒物質', icon: 'eye', color: '#9a7bff', area: 'nebula', d: '暗黒星雲の敵から' },
  rainbow: { name: '虹晶片', icon: 'wave', color: '#ff9df0', area: 'prism', d: '虹晶回廊の敵から' },
  null: { name: '虚無の雫', icon: 'eye', color: '#b47bff', area: 'void', d: '虚無空間の敵から' },
  mirror: { name: '鏡片', icon: 'compare', color: '#d7e3ff', area: 'mirror', d: '鏡界の敵から' },
  chaos: { name: '崩壊片', icon: 'gravity', color: '#ff8a5c', area: 'collapse', d: '崩壊次元の敵から' },
  halo: { name: '神域の羽', icon: 'sparkle', color: '#fff4c4', area: 'divine', d: '神域の敵から' },
  ash: { name: '終焉の灰', icon: 'history', color: '#8f98b8', area: 'end', d: '終焉宇宙の敵から' },
  seed: { name: '創世の種', icon: 'genesis', color: '#fff3b0', area: 'genesis', d: '創世領域の敵から' },
  abyss: { name: '深淵の核', icon: 'gravity', color: '#6b5cff', area: 'abyss', d: '無限深淵の敵から' },
  dream: { name: '夢の結晶', icon: 'star', color: '#ffb8f0', area: 'dream', d: '夢幻宇宙の敵から' },
  scale: { name: '竜鱗', icon: 'raid', color: '#ff5a6e', d: 'レイドボスから。レイド装備の製造に使う' },
};
export const AREA_MAT = Object.fromEntries(Object.entries(MATS).filter(([, v]) => v.area).map(([k, v]) => [v.area, k]));

// ───────────── 固有能力 (p: 強さ。レア度・進化・覚醒で上がる) ─────────────
const burn = (S) => { S.burnMax = Math.max(S.burnMax, 6); if (S.burnPct === 0) S.burnPct = 0.2; };
const thunder = (S) => { S.thunderChance = Math.max(S.thunderChance, 0.08); };
const frost = (S) => { S.frostMax = Math.max(S.frostMax, 10); if (S.frostAmp === 0) S.frostAmp = 0.03; if (S.shatterMul === 0) S.shatterMul = 8; };
const r1 = (p) => Math.max(1, Math.round(p));
export const UNI = {
  tapMul: [(p) => `タップダメージ×${f2(1 + 1.5 * p)}`, (S, p) => { S.tapMul *= 1 + 1.5 * p; }],
  autoMul: [(p) => `衛星DPS×${f2(1 + 1.5 * p)}`, (S, p) => { S.autoMul *= 1 + 1.5 * p; }],
  allMul: [(p) => `全ダメージ×${f2(1 + p)}`, (S, p) => { S.allMul *= 1 + p; }],
  double: [(p) => `タップが${pct(0.1 * p)}の確率で2回攻撃`, (S, p) => { S.doubleHit += 0.1 * p; }],
  critC: [(p) => `会心率+${pct(0.03 * p)}`, (S, p) => { S.critChance += 0.03 * p; }],
  critD: [(p) => `会心倍率+${(0.4 * p).toFixed(2)}`, (S, p) => { S.critDmg += 0.4 * p; }],
  critHeavy: [(p) => `会心率が半分になるが、会心ダメージ×${f2(1 + 3 * p)}`, (S, p) => { S.critHalf = true; S.critDmgMul *= 1 + 3 * p; }],
  critMin: [() => '会心は必ず超会心以上になる', (S) => { S.critMinTier = Math.max(S.critMinTier, 2); }],
  tierCap: [() => '会心段階の上限+1', (S) => { S.tierCap += 1; }],
  tierBonus: [() => '会心が発生したとき、段階+1', (S) => { S.critTierBonus += 1; }],
  starRate: [(p) => `流れ星の出現+${pct(0.4 * p)}`, (S, p) => { S.starRate += 0.4 * p; }],
  starPower: [(p) => `流れ星の報酬×${f2(1 + p)}`, (S, p) => { S.starPower += p; }],
  bossDmg: [(p) => `ボスへのダメージ×${f2(1 + 2 * p)}`, (S, p) => { S.bossDmgMul *= 1 + 2 * p; }],
  spBoss: [(p) => `特殊ボスへのダメージ×${f2(1 + 3 * p)}`, (S, p) => { S.spBossDmg *= 1 + 3 * p; }],
  overkill: [(p) => `倒した敵の余剰ダメージの${pct(Math.min(1, 0.25 * p))}を次の敵へ`, (S, p) => { S.overkill = Math.max(S.overkill, Math.min(1, 0.25 * p)); }],
  bigBang: [(p) => `ボスのHPが${pct(Math.min(0.3, 0.04 * p))}減った状態で現れる`, (S, p) => { S.bigBang = Math.min(0.5, S.bigBang + Math.min(0.3, 0.04 * p)); }],
  comboKeep: [() => 'コンボが途切れても半分残る', (S) => { S.comboKeep = true; }],
  comboNoBreak: [() => 'コンボが時間で途切れない', (S) => { S.comboNoBreak = true; }],
  comboPer: [(p) => `コンボ上限+${Math.round(20 * p)}、コンボ1につき+${(0.4 * p).toFixed(1)}%`, (S, p) => { S.comboCap += Math.round(20 * p); S.comboPer += 0.004 * p; }],
  elemDmg: [(p) => `焔・雷・氷のダメージ×${f2(1 + 2 * p)}`, (S, p) => { S.lgElemAdd += lg(1 + 2 * p); }],
  burnMax: [(p) => `燃焼を付与。燃焼の最大数+${r1(3 * p)}`, (S, p) => { burn(S); S.burnMax += r1(3 * p); }],
  burnMul: [(p) => `燃焼を付与。燃焼ダメージ×${f2(1 + 2 * p)}`, (S, p) => { burn(S); S.burnMul *= 1 + 2 * p; }],
  flare: [() => '燃焼を付与。燃焼が最大のとき3秒ごとにフレア', (S) => { burn(S); S.flare = true; }],
  shatter: [(p) => `氷結を付与。粉砕ダメージ×${f2(1 + 2 * p)}`, (S, p) => { frost(S); S.shatterMul *= 1 + 2 * p; }],
  frostAmp: [(p) => `氷結を付与。凍結1つにつき被ダメージ+${(p).toFixed(1)}%`, (S, p) => { frost(S); S.frostAmp += 0.01 * p; }],
  frostSlow: [() => '氷結を付与。凍結5以上でボスの時間の進みが半分', (S) => { frost(S); S.frostSlow = true; }],
  shatterTime: [(p) => `氷結を付与。粉砕でボスの制限時間+${f2(p)}秒`, (S, p) => { frost(S); S.shatterBossTime += p; }],
  chain: [(p) => `雷撃の発生率+${pct(0.05 * p)}、連鎖+${r1(p)}`, (S, p) => { thunder(S); S.thunderChance += 0.05 * p; S.thunderChains += r1(p); }],
  thunderCloud: [(p) => `${Math.max(1.5, 6 / p).toFixed(1)}秒ごとに雷雲から雷撃`, (S, p) => { thunder(S); const t = Math.max(1.5, 6 / p); S.thunderCloud = S.thunderCloud ? Math.min(S.thunderCloud, t) : t; }],
  autoTap: [(p) => `自動光撃+毎秒${f2(1.5 * p)}回・自動光撃ダメージ×${f2(1 + p)}`, (S, p) => { S.autoTap += 1.5 * p; S.asLg += lg(1 + p); }],
  alchemy: [(p) => `会心のたび、敵${f2(0.4 * p)}体分×段階の光子`, (S, p) => { S.alchemy += 0.4 * p; }],
  interest: [(p) => `ステージ突破時、所持光子の${(0.5 * p).toFixed(1)}%を利子として得る`, (S, p) => { S.interest += 0.005 * p; }],
  golden: [(p) => `黄金の虚晶の出現+${pct(0.02 * p)}、報酬×${f2(1 + p)}`, (S, p) => { S.goldenChance += 0.02 * p; S.goldenMul += p; }],
  goldMul: [(p) => `光子獲得×${f2(1 + 3 * p)}`, (S, p) => { S.goldMul *= 1 + 3 * p; }],
  coreMul: [(p) => `獲得星核×${f2(1 + 0.3 * p)}`, (S, p) => { S.coreMul *= 1 + 0.3 * p; }],
  ptMul: [(p) => `転生〜創世ポイント×${f2(1 + 0.25 * p)}`, (S, p) => { for (let k = 1; k <= 5; k++) S.ptRun[k] += lg(1 + 0.25 * p); }],
  variety: [(p) => `持っている属性1種につき全ダメージ×${f2(1 + 0.15 * p)}`, (S, p) => { S.variety += lg(1 + 0.15 * p); }],
  lone: [(p) => `星紋が10種以下のとき全ダメージ×${f2(1 + 3 * p)}`, (S, p) => { S.loneMul *= 1 + 3 * p; }],
  lowLife: [(p) => `ライフが1のとき全ダメージ×${f2(1 + 3 * p)}`, (S, p) => { S.lowLifeMul *= 1 + 3 * p; }],
  mirror: [() => '最も多い属性の数+2(シナジーが発動しやすい)', (S) => { S.mirror = true; }],
  synBonus: [() => '発動中の属性シナジーが1段階上がる', (S) => { S.synBonus += 1; }],
  setNeed: [() => '星紋セットの必要数-1', (S) => { S.setNeed = Math.max(2, S.setNeed - 1); }],
  timeGrow: [(p) => `ラン開始から1分ごとに全ダメージ+${pct(0.2 * p)}(最大×${f2(1 + 3 * p)})`, (S, p) => { S.timeGrow += 0.2 * p; S.timeCap += 3 * p; }],
  depthGrow: [(p) => `ラン中、深度10ごとに全ダメージ×${(1 + 0.05 * p).toFixed(3)}(累積)`, (S, p) => { S.depthGrow += lg(1 + 0.05 * p) / 10; }],
  rushMul: [(p) => `ラッシュ倍率+${f2(2 * p)}、ラッシュ時間+${f2(p)}秒`, (S, p) => { S.rushMul += 2 * p; S.rushDur += p; }],
  rushGain: [(p) => `ラッシュゲージ上昇×${f2(1 + 0.5 * p)}`, (S, p) => { S.rushGain *= 1 + 0.5 * p; }],
  lives: [(p) => `最大ライフ+${r1(p)}`, (S, p) => { S.lives += r1(p); }],
  revive: [(p) => `ライフが尽きたとき復活(+${r1(p)}回)`, (S, p) => { S.revive += r1(p); }],
  bossTime: [(p) => `ボスの制限時間+${f2(3 * p)}秒`, (S, p) => { S.bossTime += 3 * p; }],
  guard: [(p) => `時間切れでライフを失わない確率+${pct(Math.min(0.5, 0.1 * p))}`, (S, p) => { S.guard += Math.min(0.5, 0.1 * p); }],
  bossHeal: [(p) => `ボス撃破時、${pct(Math.min(1, 0.12 * p))}の確率でライフ1回復`, (S, p) => { S.bossHeal += Math.min(1, 0.12 * p); }],
  choices: [() => '星紋の選択肢+1', (S) => { S.choices += 1; }],
  rerolls: [(p) => `リロール+${r1(p)}`, (S, p) => { S.rerolls += r1(p); }],
  slots: [(p) => `星紋枠+${r1(3 * p)}`, (S, p) => { S.slots += r1(3 * p); }],
  luck: [(p) => `運+${pct(0.2 * p)}(高レアの星紋が出やすい)`, (S, p) => { S.luck += 0.2 * p; }],
  evoBoost: [(p) => `星紋の進化・覚醒の特典×${f2(1 + 0.25 * p)}`, (S, p) => { S.evoBoost *= 1 + 0.25 * p; }],
  gearDrop: [(p) => `装備のドロップ率+${pct(0.2 * p)}、高レア+${pct(0.1 * p)}`, (S, p) => { S.gearDrop += 0.2 * p; S.gearLuck += 0.1 * p; }],
  matMul: [(p) => `素材の獲得量+${pct(0.3 * p)}`, (S, p) => { S.matMul += 0.3 * p; }],
  satSpd: [(p) => `衛星の攻撃速度+${pct(0.12 * p)}`, (S, p) => { S.satSpd += 0.12 * p; }],
  satPow: [(p) => `編成した衛星のダメージ×${f2(1 + 3 * p)}`, (S, p) => { S.satPow += lg(1 + 3 * p); }],
  artCd: [(p) => `必殺技のクールタイム-${pct(Math.min(0.4, 0.08 * p))}`, (S, p) => { S.artCd *= 1 - Math.min(0.4, 0.08 * p); }],
  artPow: [(p) => `必殺技のダメージ×${f2(1 + 3 * p)}`, (S, p) => { S.artPow += lg(1 + 3 * p); }],
  rdMul: [(p) => `研究データの獲得量+${pct(0.3 * p)}`, (S, p) => { S.rdMul += 0.3 * p; }],
  tapFromAuto: [(p) => `タップに衛星DPSの${pct(0.1 * p)}が加わる`, (S, p) => { S.tapFromAuto += 0.1 * p; }],
  autoCrit: [() => '衛星の攻撃でも会心が発生する', (S) => { S.autoCrit = true; }],
  autoElem: [() => '衛星の攻撃でも属性効果が発生する', (S) => { S.autoElem = true; }],
  blessBoss: [(p) => `ボス撃破で祝福(全ダメージ×5)を${f2(6 * p)}秒`, (S, p) => { S.blessBoss += 6 * p; }],
  eliteGold: [(p) => `強敵・ボスの光子×${f2(1 + 2 * p)}`, (S, p) => { S.eliteGold *= 1 + 2 * p; }],
  triumph: [(p) => `ボスを倒すたびこのランの星核+${(p).toFixed(1)}%(最大+200%)`, (S, p) => { S.triumph += 0.01 * p; }],
  openMul: [(p) => `ラン開始から90秒間、全ダメージ×${f2(1 + 5 * p)}`, (S, p) => { S.openMul += lg(1 + 5 * p); }],
  curseTap: [(p) => `【呪】タップでダメージを与えられない。代わりに衛星DPS${M(1 + p)}`, (S, p) => { S.noTap = true; S.lgAuto += 1 + p; }, true],
  curseAuto: [(p) => `【呪】衛星が停止する。代わりにタップダメージ${M(1 + p)}`, (S, p) => { S.autoZero = true; S.lgTap += 1 + p; }, true],
  glass: [(p) => `【呪】最大ライフが1になる。代わりに全ダメージ${M(0.5 + p)}`, (S, p) => { S.oneLife = true; S.lgAll += 0.5 + p; }, true],
};

// ───────────── 追加能力 (ランダム) ─────────────
// lg: 装備レベルに比例して伸びる倍率 (log10) / flat: [最小, 最大]
const ALL = ['weapon', 'crown', 'ring', 'amulet', 'relic', 'engine'];
export const AFF = [
  { id: 'tap', name: 'タップダメージ', slots: ['weapon', 'ring', 'crown', 'amulet'], lg: 0.35, a: (S, v) => { S.lgTap += v; } },
  { id: 'auto', name: '衛星DPS', slots: ['engine', 'crown', 'relic', 'amulet'], lg: 0.35, a: (S, v) => { S.lgAuto += v; } },
  { id: 'all', name: '全ダメージ', slots: ALL, lg: 0.18, a: (S, v) => { S.lgAll += v; } },
  { id: 'gold', name: '光子獲得', slots: ALL, lg: 0.4, a: (S, v) => { S.lgGold += v; } },
  { id: 'core', name: '獲得星核', slots: ['relic', 'crown', 'amulet'], lg: 0.1, a: (S, v) => { S.lgCore += v; } },
  { id: 'boss', name: 'ボスへのダメージ', slots: ['weapon', 'ring', 'crown', 'engine'], lg: 0.3, a: (S, v) => { S.bossDmgMul *= 10 ** v; } },
  { id: 'elem', name: '属性ダメージ', slots: ['weapon', 'ring', 'engine', 'relic'], lg: 0.3, a: (S, v) => { S.lgElemAdd += v; } },
  { id: 'satpow', name: '衛星のダメージ', slots: ['engine', 'relic'], lg: 0.3, a: (S, v) => { S.satPow += v; } },
  { id: 'art', name: '必殺技ダメージ', slots: ['engine', 'crown', 'relic', 'weapon'], lg: 0.35, a: (S, v) => { S.artPow += v; } },
  { id: 'aspow', name: '自動光撃ダメージ', slots: ['weapon', 'engine', 'ring'], lg: 0.35, a: (S, v) => { S.asLg += v; } },
  { id: 'asspd', name: '自動光撃の回数', slots: ['weapon', 'engine', 'ring', 'amulet'], flat: [0.03, 0.1], fmt: (v) => `+${(v * 100).toFixed(1)}%`, a: (S, v) => { S.asRateMul *= 1 + v; } },
  { id: 'chase', name: '追撃率', slots: ['weapon', 'ring'], flat: [0.01, 0.04], fmt: (v) => `+${(v * 100).toFixed(1)}%`, a: (S, v) => { S.chase += v; } },
  { id: 'multi', name: '多重攻撃', slots: ['weapon', 'ring', 'crown'], flat: [0.02, 0.06], fmt: (v) => `+${(v * 100).toFixed(1)}%`, a: (S, v) => { S.doubleHit += v; } },
  { id: 'crit', name: '会心率', slots: ['ring', 'weapon', 'crown'], flat: [0.01, 0.04], fmt: (v) => `+${(v * 100).toFixed(1)}%`, a: (S, v) => { S.critChance += v; } },
  { id: 'critd', name: '会心倍率', slots: ['ring', 'weapon'], flat: [0.1, 0.4], fmt: (v) => `+${v.toFixed(2)}`, a: (S, v) => { S.critDmg += v; } },
  { id: 'combo', name: 'コンボ上限', slots: ['weapon', 'ring', 'amulet'], flat: [5, 20], int: true, fmt: (v) => `+${v}`, a: (S, v) => { S.comboCap += v; } },
  { id: 'rush', name: 'ラッシュ時間', slots: ['crown', 'amulet', 'engine'], flat: [0.3, 1.2], fmt: (v) => `+${v.toFixed(1)}秒`, a: (S, v) => { S.rushDur += v; } },
  { id: 'btime', name: 'ボスの制限時間', slots: ['amulet', 'crown', 'relic'], flat: [0.5, 2], fmt: (v) => `+${v.toFixed(1)}秒`, a: (S, v) => { S.bossTime += v; } },
  { id: 'luck', name: '運', slots: ['relic', 'ring', 'amulet'], flat: [0.03, 0.1], fmt: (v) => `+${(v * 100).toFixed(0)}%`, a: (S, v) => { S.luck += v; } },
  { id: 'drop', name: '装備ドロップ率', slots: ['relic', 'amulet', 'crown'], flat: [0.03, 0.1], fmt: (v) => `+${(v * 100).toFixed(0)}%`, a: (S, v) => { S.gearDrop += v; } },
  { id: 'mat', name: '素材獲得量', slots: ['relic', 'amulet', 'engine'], flat: [0.04, 0.12], fmt: (v) => `+${(v * 100).toFixed(0)}%`, a: (S, v) => { S.matMul += v; } },
  { id: 'cd', name: '必殺技のクールタイム', slots: ['engine', 'crown', 'relic'], flat: [0.02, 0.06], fmt: (v) => `-${(v * 100).toFixed(1)}%`, a: (S, v) => { S.artCd *= 1 - v; } },
  { id: 'satspd', name: '衛星の攻撃速度', slots: ['engine', 'ring'], flat: [0.03, 0.08], fmt: (v) => `+${(v * 100).toFixed(1)}%`, a: (S, v) => { S.satSpd += v; } },
  { id: 'pt', name: '階層ポイント', slots: ['crown', 'relic'], flat: [0.03, 0.1], fmt: (v) => `+${(v * 100).toFixed(0)}%`, a: (S, v) => { for (let k = 1; k <= 5; k++) S.ptRun[k] += lg(1 + v); } },
  { id: 'star', name: '流れ星の出現', slots: ['amulet', 'relic', 'crown'], flat: [0.05, 0.15], fmt: (v) => `+${(v * 100).toFixed(0)}%`, a: (S, v) => { S.starRate += v; } },
  { id: 'heal', name: 'ボス撃破時の回復率', slots: ['amulet'], flat: [0.03, 0.08], fmt: (v) => `+${(v * 100).toFixed(1)}%`, a: (S, v) => { S.bossHeal += v; } },
  { id: 'golden', name: '黄金の虚晶の出現', slots: ['amulet', 'relic', 'ring'], flat: [0.005, 0.015], fmt: (v) => `+${(v * 100).toFixed(1)}%`, a: (S, v) => { S.goldenChance += v; } },
  // 属性の星紋の数+1 (英雄以上の王冠・星遺物・指輪のみ)
  { id: 'tag', name: '属性の星紋の数', slots: ['crown', 'relic', 'ring'], minR: 3, flat: [1, 1], int: true, tag: true, fmt: (v, t) => `${TAGS[t] ? TAGS[t].name : ''}+${v}`, a: (S, v, t) => { S.tagAdd[t] = (S.tagAdd[t] || 0) + v; } },
];
export const AFF_MAP = Object.fromEntries(AFF.map((a) => [a.id, a]));

// ───────────── セット ─────────────
export const GEAR_SETS = [
  { id: 'flame', name: '紅蓮の聖装', color: '#ff7043', b: [
    [2, '燃焼ダメージ×5', (S) => { burn(S); S.burnMul *= 5; }],
    [4, '燃焼の最大数+10・フレア・全ダメージ×10', (S) => { burn(S); S.burnMax += 10; S.flare = true; S.lgAll += 1; }]] },
  { id: 'frost', name: '氷晶の聖装', color: '#6fe3ff', b: [
    [2, '粉砕ダメージ×5', (S) => { frost(S); S.shatterMul *= 5; }],
    [4, '凍結の被ダメージ増加が累乗になる・全ダメージ×10', (S) => { frost(S); S.frostExp = true; S.lgAll += 1; }]] },
  { id: 'storm', name: '雷霆の聖装', color: '#ffe14d', b: [
    [2, '雷撃ダメージ×5', (S) => { thunder(S); S.thunderMul *= 5; }],
    [4, '雷撃の連鎖+3・3秒ごとに雷雲・全ダメージ×10', (S) => { thunder(S); S.thunderChains += 3; S.thunderCloud = S.thunderCloud ? Math.min(S.thunderCloud, 3) : 3; S.lgAll += 1; }]] },
  { id: 'mach', name: '機神の聖装', color: '#7dffb2', b: [
    [2, '衛星DPS×10', (S) => { S.lgAuto += 1; }],
    [4, '衛星の会心・属性効果・衛星DPS×100', (S) => { S.autoCrit = true; S.autoElem = true; S.lgAuto += 2; }]] },
  { id: 'star', name: '星詠みの聖装', color: '#fff0a8', b: [
    [2, '流れ星の出現+100%', (S) => { S.starRate += 1; }],
    [4, '流れ星の報酬×5・会心率+10%・全ダメージ×10', (S) => { S.starPower += 4; S.critChance += 0.1; S.lgAll += 1; }]] },
  { id: 'gold', name: '黄金の聖装', color: '#ffc23d', b: [
    [2, '光子獲得×100', (S) => { S.lgGold += 2; }],
    [4, '獲得星核×3・ステージ突破で利子1%', (S) => { S.coreMul *= 3; S.interest += 0.01; }]] },
  { id: 'hunter', name: '狩人の聖装', color: '#ff5a6e', b: [
    [2, 'ボスへのダメージ×10', (S) => { S.bossDmgMul *= 10; }],
    [4, '特殊ボスへのダメージ×10・ボスの制限時間+10秒', (S) => { S.spBossDmg *= 10; S.bossTime += 10; }]] },
  { id: 'genesis', name: '創世の聖装', color: '#ffffff', b: [
    [2, '全ダメージ×100', (S) => { S.lgAll += 2; }],
    [4, '会心段階+1・全ての階層ポイント×3', (S) => { S.critTierBonus += 1; for (let k = 1; k <= 5; k++) S.ptRun[k] += lg(3); }],
    [6, '全ダメージ×10000・星紋の選択肢+1', (S) => { S.lgAll += 4; S.choices += 1; }]] },
];
export const GSET_MAP = Object.fromEntries(GEAR_SETS.map((s) => [s.id, s]));

// ───────────── 装備の種類 ─────────────
// [id, 名前, 部位, 最低レア, 固有能力, 強さ, 入手元, セット]
// 入手元: '' どこでも / 'a:宙域' その宙域限定 / 'b:ボス' 特定のボス限定 / 'sp' 特殊ボス / 'h' 隠し / 'L2' 覚醒以降 / 'raid' レイド
const B = (id, name, slot, r, u, p, src = '', set = null) => ({ id, name, slot, r, u, p, src, set });
export const BASES = [
  // ── 武器 ──
  B('w_dagger', '星屑の短剣', 'weapon', 'n', 'double', 0.5), B('w_saber', '光線剣', 'weapon', 'n', 'tapMul', 0.6),
  B('w_spear', '結晶の槍', 'weapon', 'u', 'critD', 0.8), B('w_bow', '流星の弓', 'weapon', 'u', 'starRate', 1),
  B('w_staff', '星雲の杖', 'weapon', 'u', 'elemDmg', 0.8), B('w_rapier', '閃光の細剣', 'weapon', 'r', 'critC', 1),
  B('w_great', '星鉄の大剣', 'weapon', 'r', 'bossDmg', 1), B('w_scythe', '彗星の鎌', 'weapon', 'r', 'overkill', 1),
  B('w_hammer', '銀河の槌', 'weapon', 'r', 'bigBang', 1), B('w_scepter', '黄金の錫杖', 'weapon', 'r', 'alchemy', 1),
  B('w_twin', '双星の双剣', 'weapon', 'e', 'double', 1.5), B('w_katana', '蒼穹の刀', 'weapon', 'e', 'comboKeep', 1),
  B('w_axe', '重力の戦斧', 'weapon', 'e', 'spBoss', 1), B('w_fork', '共鳴の音叉剣', 'weapon', 'l', 'variety', 1),
  B('w_fire', '紅蓮の焔剣', 'weapon', 'r', 'burnMax', 1, 'a:crimson'), B('w_ice', '絶氷の槍', 'weapon', 'r', 'shatter', 1, 'a:zero'),
  B('w_thor', '雷神の槌', 'weapon', 'e', 'chain', 1, 'a:storm'), B('w_gun', '機巧の銃剣', 'weapon', 'r', 'autoTap', 1, 'a:machina'),
  B('w_gold', '黄金律の剣', 'weapon', 'r', 'goldMul', 1, 'a:aurum'), B('w_knife', '闇夜の短刀', 'weapon', 'e', 'critMin', 1, 'a:nebula'),
  B('w_prism', '虹晶の弓', 'weapon', 'e', 'comboPer', 1, 'a:prism'), B('w_void', '虚無の刃', 'weapon', 'l', 'lone', 1, 'a:void'),
  B('w_mirror', '鏡写しの剣', 'weapon', 'l', 'mirror', 1, 'a:mirror'), B('w_coll', '崩壊の大剣', 'weapon', 'l', 'timeGrow', 1, 'a:collapse'),
  B('w_holy', '神域の聖剣', 'weapon', 'm', 'tierCap', 1, 'a:divine'), B('w_end', '終焉の大鎌', 'weapon', 'm', 'lowLife', 1.2, 'a:end'),
  B('w_gen', '創世の光剣', 'weapon', 'a', 'tierBonus', 1, 'a:genesis'), B('w_abyss', '深淵の牙', 'weapon', 'm', 'depthGrow', 1, 'a:abyss'),
  B('w_dream', '夢幻の扇', 'weapon', 'l', 'starPower', 1.2, 'a:dream'), B('w_kaku', '覚醒の剣', 'weapon', 'e', 'rushMul', 1, 'L2'),
  B('w_dim', '次元断ち', 'weapon', 'm', 'tapMul', 2, 'L4'), B('w_cut', '星を断つもの', 'weapon', 'l', 'tapMul', 3, 'h'),
  B('w_dragon', '竜殺しの星剣', 'weapon', 'm', 'spBoss', 2, 'raid'), B('w_ignis', '紅蓮帝の牙剣', 'weapon', 'e', 'flare', 1, 'b:ignis'),
  // ── 王冠 ──
  B('c_circlet', '星屑の額冠', 'crown', 'n', 'allMul', 0.4), B('c_laurel', '月桂の冠', 'crown', 'n', 'ptMul', 0.6),
  B('c_tiara', '結晶のティアラ', 'crown', 'u', 'luck', 1), B('c_halo', '光輪', 'crown', 'u', 'blessBoss', 1),
  B('c_king', '星王の冠', 'crown', 'r', 'allMul', 1), B('c_sage', '賢者の冠', 'crown', 'r', 'evoBoost', 1),
  B('c_thorn', '茨の冠', 'crown', 'r', 'lowLife', 1), B('c_comet', '彗星の冠', 'crown', 'e', 'openMul', 1),
  B('c_aurora', '極光の冠', 'crown', 'e', 'variety', 1), B('c_chrono', '時の冠', 'crown', 'e', 'timeGrow', 1),
  B('c_emperor', '星帝の冠', 'crown', 'l', 'synBonus', 1, 'L3'),
  B('c_fire', '炎帝の冠', 'crown', 'r', 'burnMul', 1, 'a:crimson'), B('c_ice', '氷華の冠', 'crown', 'r', 'frostAmp', 1, 'a:zero'),
  B('c_storm', '雷鳴の冠', 'crown', 'e', 'thunderCloud', 1, 'a:storm'), B('c_gear', '歯車の冠', 'crown', 'r', 'autoMul', 1, 'a:machina'),
  B('c_gold', '黄金の王冠', 'crown', 'e', 'golden', 1, 'a:aurum'), B('c_night', '夜の冠', 'crown', 'e', 'critHeavy', 1, 'a:nebula'),
  B('c_prism', '虹の冠', 'crown', 'e', 'rushGain', 1, 'a:prism'), B('c_void', '虚ろの冠', 'crown', 'l', 'rerolls', 1.5, 'a:void'),
  B('c_mirror', '反転の冠', 'crown', 'l', 'setNeed', 1, 'a:mirror'), B('c_coll', '崩れゆく冠', 'crown', 'l', 'depthGrow', 1, 'a:collapse'),
  B('c_divine', '神域の光冠', 'crown', 'm', 'allMul', 2.5, 'a:divine'), B('c_end', '終焉の冠', 'crown', 'm', 'glass', 1, 'a:end'),
  B('c_gen', '創世の冠', 'crown', 'a', 'ptMul', 3, 'a:genesis'), B('c_abyss', '深淵王の冠', 'crown', 'm', 'spBoss', 2, 'a:abyss'),
  B('c_dream', '夢見の冠', 'crown', 'l', 'starRate', 2, 'a:dream'), B('c_trans', '超越の冠', 'crown', 'm', 'tierCap', 1, 'L3'),
  B('c_hidden', '名もなき王の冠', 'crown', 'l', 'choices', 1, 'h'), B('c_raid', '星喰いの王冠', 'crown', 'm', 'bossDmg', 3, 'raid'),
  B('c_glacies', '氷河帝の冠', 'crown', 'e', 'frostSlow', 1, 'b:glacies'),
  // ── 指輪 ──
  B('r_band', '星屑の指輪', 'ring', 'n', 'critC', 0.5), B('r_silver', '銀の指輪', 'ring', 'n', 'critD', 0.6),
  B('r_ruby', '紅玉の指輪', 'ring', 'u', 'burnMul', 0.6), B('r_sapph', '蒼玉の指輪', 'ring', 'u', 'frostAmp', 0.6),
  B('r_topaz', '黄玉の指輪', 'ring', 'u', 'chain', 0.5), B('r_emer', '翠玉の指輪', 'ring', 'u', 'autoMul', 0.6),
  B('r_onyx', '黒曜の指輪', 'ring', 'r', 'critHeavy', 0.8), B('r_moon', '月光の指輪', 'ring', 'r', 'critC', 1),
  B('r_sun', '陽光の指輪', 'ring', 'r', 'critD', 1.2), B('r_lucky', '幸運の指輪', 'ring', 'r', 'luck', 1.2),
  B('r_twin', '双子座の指輪', 'ring', 'e', 'double', 1), B('r_binary', '連星の指輪', 'ring', 'e', 'critMin', 1),
  B('r_inf', '無限の指輪', 'ring', 'l', 'comboNoBreak', 1),
  B('r_fire', '灼熱の指輪', 'ring', 'r', 'burnMax', 1, 'a:crimson'), B('r_ice', '霜の指輪', 'ring', 'r', 'shatterTime', 1, 'a:zero'),
  B('r_storm', '雷の指輪', 'ring', 'r', 'thunderCloud', 0.8, 'a:storm'), B('r_mach', '回路の指輪', 'ring', 'e', 'autoCrit', 1, 'a:machina'),
  B('r_gold', '金貨の指輪', 'ring', 'r', 'interest', 1, 'a:aurum'), B('r_night', '暗黒の指輪', 'ring', 'e', 'critC', 2, 'a:nebula'),
  B('r_prism', '虹晶の指輪', 'ring', 'e', 'comboPer', 1.5, 'a:prism'), B('r_void', '虚空の指輪', 'ring', 'l', 'lone', 1.5, 'a:void'),
  B('r_mirror', '鏡の指輪', 'ring', 'l', 'critD', 3, 'a:mirror'), B('r_coll', '崩壊の指輪', 'ring', 'l', 'bigBang', 2, 'a:collapse'),
  B('r_divine', '神域の指輪', 'ring', 'm', 'tierCap', 1, 'a:divine'), B('r_end', '終焉の指輪', 'ring', 'm', 'lowLife', 2, 'a:end'),
  B('r_gen', '創世の指輪', 'ring', 'a', 'tierBonus', 1, 'a:genesis'), B('r_abyss', '深淵の指輪', 'ring', 'm', 'critD', 4, 'a:abyss'),
  B('r_dream', '夢の指輪', 'ring', 'l', 'starPower', 1.5, 'a:dream'), B('r_hidden', '七つ星の指輪', 'ring', 'l', 'starRate', 3, 'h'),
  B('r_raid', '竜眼の指輪', 'ring', 'm', 'critD', 5, 'raid'), B('r_fulgur', '雷帝の指輪', 'ring', 'e', 'chain', 2, 'b:fulgur'),
  // ── 護符 ──
  B('am_charm', '星屑のお守り', 'amulet', 'n', 'bossTime', 0.6), B('am_locket', '光のロケット', 'amulet', 'n', 'goldMul', 0.6),
  B('am_feather', '羽根の護符', 'amulet', 'u', 'guard', 0.6), B('am_scarab', '甲虫の護符', 'amulet', 'u', 'golden', 0.6),
  B('am_heart', '灯火の護符', 'amulet', 'r', 'lives', 1), B('am_hourglass', '砂時計の護符', 'amulet', 'r', 'bossTime', 1.5),
  B('am_clover', '四葉の護符', 'amulet', 'r', 'luck', 1), B('am_merchant', '商人の護符', 'amulet', 'r', 'eliteGold', 1),
  B('am_phoenix', '不死鳥の護符', 'amulet', 'e', 'revive', 1), B('am_angel', '天使の護符', 'amulet', 'e', 'bossHeal', 1),
  B('am_shield', '守護星の護符', 'amulet', 'e', 'guard', 1.5), B('am_sage', '学者の護符', 'amulet', 'l', 'rdMul', 2),
  B('am_fire', '火蜥蜴の護符', 'amulet', 'r', 'flare', 1, 'a:crimson'), B('am_ice', '雪結晶の護符', 'amulet', 'r', 'frostSlow', 1, 'a:zero'),
  B('am_storm', '避雷の護符', 'amulet', 'r', 'rushGain', 1, 'a:storm'), B('am_mach', '修理の護符', 'amulet', 'r', 'satSpd', 1, 'a:machina'),
  B('am_gold', '富の護符', 'amulet', 'e', 'goldMul', 2, 'a:aurum'), B('am_night', '月影の護符', 'amulet', 'e', 'guard', 2, 'a:nebula'),
  B('am_prism', '七色の護符', 'amulet', 'e', 'comboKeep', 1, 'a:prism'), B('am_void', '虚無の護符', 'amulet', 'l', 'glass', 1.2, 'a:void'),
  B('am_mirror', '写し身の護符', 'amulet', 'l', 'revive', 1, 'a:mirror'), B('am_coll', '綻びの護符', 'amulet', 'l', 'bossTime', 3, 'a:collapse'),
  B('am_divine', '神域の護符', 'amulet', 'm', 'lives', 2, 'a:divine'), B('am_end', '終焉の護符', 'amulet', 'm', 'lowLife', 2, 'a:end'),
  B('am_gen', '創世の護符', 'amulet', 'a', 'revive', 2, 'a:genesis'), B('am_abyss', '深淵の護符', 'amulet', 'm', 'bossHeal', 2, 'a:abyss'),
  B('am_dream', '夢の護符', 'amulet', 'l', 'golden', 2, 'a:dream'), B('am_hidden', '迷子の星の護符', 'amulet', 'l', 'lives', 2, 'h'),
  B('am_raid', '竜鱗の護符', 'amulet', 'm', 'guard', 3, 'raid'), B('am_leo', '黄金獅子の護符', 'amulet', 'e', 'eliteGold', 2, 'b:leo'),
  // ── 星遺物 ──
  B('re_shard', '星の欠片', 'relic', 'n', 'matMul', 0.6), B('re_compass', '星の羅針盤', 'relic', 'n', 'gearDrop', 0.6),
  B('re_orb', '記憶の宝珠', 'relic', 'u', 'slots', 0.7), B('re_dice', '運命の賽', 'relic', 'u', 'rerolls', 0.6),
  B('re_lens', '星詠みのレンズ', 'relic', 'r', 'starPower', 1), B('re_tome', '星紋の書', 'relic', 'r', 'evoBoost', 1),
  B('re_cog', '永久機関', 'relic', 'r', 'satPow', 1), B('re_scroll', '秘伝の巻物', 'relic', 'r', 'artCd', 1),
  B('re_crystal', '共鳴の結晶', 'relic', 'e', 'setNeed', 1), B('re_heart', '星の心臓', 'relic', 'e', 'coreMul', 1),
  B('re_eye', '選択の瞳', 'relic', 'l', 'choices', 1), B('re_mask', '虚ろな仮面', 'relic', 'l', 'curseAuto', 1),
  B('re_gearcore', '機神の心核', 'relic', 'l', 'curseTap', 1),
  B('re_fire', '紅蓮の心核', 'relic', 'e', 'burnMul', 2, 'a:crimson'), B('re_ice', '永久凍土の核', 'relic', 'e', 'shatter', 2, 'a:zero'),
  B('re_storm', '雷雲の瓶', 'relic', 'e', 'thunderCloud', 1.5, 'a:storm'), B('re_mach', '機巧の設計図', 'relic', 'e', 'autoElem', 1, 'a:machina'),
  B('re_gold', '黄金の天秤', 'relic', 'e', 'interest', 1.5, 'a:aurum'), B('re_night', '闇の聖杯', 'relic', 'e', 'spBoss', 1.5, 'a:nebula'),
  B('re_prism', '虹のプリズム', 'relic', 'l', 'variety', 1.5, 'a:prism'), B('re_void', '虚無の器', 'relic', 'l', 'synBonus', 1, 'a:void'),
  B('re_mirror', '鏡の欠片', 'relic', 'l', 'mirror', 1, 'a:mirror'), B('re_coll', '崩壊の砂時計', 'relic', 'l', 'timeGrow', 2, 'a:collapse'),
  B('re_divine', '神域の聖杯', 'relic', 'm', 'ptMul', 3, 'a:divine'), B('re_end', '終焉の時計', 'relic', 'm', 'triumph', 2, 'a:end'),
  B('re_gen', '創世の種子', 'relic', 'a', 'coreMul', 3, 'a:genesis'), B('re_abyss', '深淵の羅針盤', 'relic', 'm', 'gearDrop', 3, 'a:abyss'),
  B('re_dream', '夢幻の砂', 'relic', 'l', 'luck', 3, 'a:dream'), B('re_hidden', '原初の星', 'relic', 'l', 'synBonus', 1, 'h'),
  B('re_raid', '竜の心臓', 'relic', 'm', 'allMul', 4, 'raid'), B('re_vacuus', '虚空王の遺骸', 'relic', 'l', 'lone', 2, 'b:vacuus'),
  // ── 動力核 ──
  B('e_core', '星屑の動力核', 'engine', 'n', 'autoMul', 0.5), B('e_coil', '光子コイル', 'engine', 'n', 'satSpd', 0.6),
  B('e_battery', '蓄光電池', 'engine', 'u', 'rushGain', 0.6), B('e_turbine', '星風タービン', 'engine', 'u', 'satSpd', 1),
  B('e_reactor', '小型星炉', 'engine', 'r', 'autoMul', 1.2), B('e_overdrive', '過給機', 'engine', 'r', 'tapFromAuto', 1),
  B('e_cpu', '演算核', 'engine', 'r', 'autoCrit', 1), B('e_satctl', '衛星管制核', 'engine', 'r', 'satPow', 1),
  B('e_spectro', '分光炉', 'engine', 'e', 'autoElem', 1), B('e_art', '秘術炉', 'engine', 'e', 'artPow', 1),
  B('e_cycle', '循環炉', 'engine', 'e', 'artCd', 1.5), B('e_singular', '特異点炉', 'engine', 'l', 'autoMul', 3),
  B('e_fire', '溶鉱炉心', 'engine', 'r', 'burnMul', 1, 'a:crimson'), B('e_ice', '冷却炉心', 'engine', 'r', 'frostAmp', 1.5, 'a:zero'),
  B('e_storm', '発電炉心', 'engine', 'e', 'chain', 1.5, 'a:storm'), B('e_mach', '機神炉心', 'engine', 'e', 'satPow', 2, 'a:machina'),
  B('e_gold', '錬金炉心', 'engine', 'e', 'alchemy', 2, 'a:aurum'), B('e_night', '暗黒炉心', 'engine', 'e', 'critC', 1.5, 'a:nebula'),
  B('e_prism', '虹晶炉心', 'engine', 'e', 'rushMul', 1.5, 'a:prism'), B('e_void', '虚無炉心', 'engine', 'l', 'autoMul', 3, 'a:void'),
  B('e_mirror', '鏡像炉心', 'engine', 'l', 'tapFromAuto', 2, 'a:mirror'), B('e_coll', '崩壊炉心', 'engine', 'l', 'openMul', 2, 'a:collapse'),
  B('e_divine', '神域炉心', 'engine', 'm', 'satSpd', 3, 'a:divine'), B('e_end', '終焉炉心', 'engine', 'm', 'artPow', 3, 'a:end'),
  B('e_gen', '創世炉心', 'engine', 'a', 'autoMul', 5, 'a:genesis'), B('e_abyss', '深淵炉心', 'engine', 'm', 'satPow', 3, 'a:abyss'),
  B('e_dream', '夢幻炉心', 'engine', 'l', 'artCd', 2, 'a:dream'), B('e_hidden', '星の鼓動', 'engine', 'l', 'satSpd', 3, 'h'),
  B('e_raid', '竜炉', 'engine', 'm', 'autoMul', 5, 'raid'), B('e_machinus', '機神帝の炉', 'engine', 'e', 'satPow', 2, 'b:machinus'),
  // ── セット装備 ──
  B('s_fl_w', '紅蓮の聖剣', 'weapon', 'e', 'burnMul', 0.6, 'a:crimson', 'flame'), B('s_fl_c', '紅蓮の聖冠', 'crown', 'e', 'burnMax', 0.6, 'a:crimson', 'flame'),
  B('s_fl_r', '紅蓮の聖環', 'ring', 'e', 'critD', 0.8, 'a:crimson', 'flame'), B('s_fl_a', '紅蓮の聖符', 'amulet', 'e', 'flare', 1, 'a:crimson', 'flame'),
  B('s_fr_w', '氷晶の聖槍', 'weapon', 'e', 'shatter', 0.6, 'a:zero', 'frost'), B('s_fr_c', '氷晶の聖冠', 'crown', 'e', 'frostAmp', 0.6, 'a:zero', 'frost'),
  B('s_fr_r', '氷晶の聖環', 'ring', 'e', 'shatterTime', 0.8, 'a:zero', 'frost'), B('s_fr_e', '氷晶の聖炉', 'engine', 'e', 'frostSlow', 1, 'a:zero', 'frost'),
  B('s_st_w', '雷霆の聖槌', 'weapon', 'e', 'chain', 0.6, 'a:storm', 'storm'), B('s_st_r', '雷霆の聖環', 'ring', 'e', 'thunderCloud', 0.6, 'a:storm', 'storm'),
  B('s_st_a', '雷霆の聖符', 'amulet', 'e', 'rushGain', 0.8, 'a:storm', 'storm'), B('s_st_e', '雷霆の聖炉', 'engine', 'e', 'elemDmg', 0.8, 'a:storm', 'storm'),
  B('s_ma_e', '機神の聖炉', 'engine', 'e', 'autoMul', 1, 'a:machina', 'mach'), B('s_ma_re', '機神の聖核', 'relic', 'e', 'satPow', 0.8, 'a:machina', 'mach'),
  B('s_ma_r', '機神の聖環', 'ring', 'e', 'satSpd', 0.8, 'a:machina', 'mach'), B('s_ma_c', '機神の聖冠', 'crown', 'e', 'autoTap', 0.6, 'a:machina', 'mach'),
  B('s_sr_c', '星詠みの聖冠', 'crown', 'e', 'starRate', 0.8, '', 'star'), B('s_sr_r', '星詠みの聖環', 'ring', 'e', 'critC', 0.8, '', 'star'),
  B('s_sr_re', '星詠みの聖遺物', 'relic', 'e', 'starPower', 0.8, '', 'star'), B('s_sr_a', '星詠みの聖符', 'amulet', 'e', 'luck', 0.8, '', 'star'),
  B('s_go_w', '黄金の聖剣', 'weapon', 'e', 'alchemy', 0.8, 'a:aurum', 'gold'), B('s_go_c', '黄金の聖冠', 'crown', 'e', 'goldMul', 0.8, 'a:aurum', 'gold'),
  B('s_go_a', '黄金の聖符', 'amulet', 'e', 'golden', 0.8, 'a:aurum', 'gold'), B('s_go_re', '黄金の聖遺物', 'relic', 'e', 'coreMul', 0.8, 'a:aurum', 'gold'),
  B('s_hu_w', '狩人の聖剣', 'weapon', 'e', 'bossDmg', 0.8, 'sp', 'hunter'), B('s_hu_r', '狩人の聖環', 'ring', 'e', 'spBoss', 0.6, 'sp', 'hunter'),
  B('s_hu_a', '狩人の聖符', 'amulet', 'e', 'bossTime', 0.8, 'sp', 'hunter'), B('s_hu_e', '狩人の聖炉', 'engine', 'e', 'artCd', 0.8, 'sp', 'hunter'),
  B('s_ge_w', '創世の聖剣', 'weapon', 'm', 'tapMul', 1.5, 'L5', 'genesis'), B('s_ge_c', '創世の聖冠', 'crown', 'm', 'allMul', 1.5, 'L5', 'genesis'),
  B('s_ge_r', '創世の聖環', 'ring', 'm', 'critD', 2, 'L5', 'genesis'), B('s_ge_a', '創世の聖符', 'amulet', 'm', 'lives', 1, 'L5', 'genesis'),
  B('s_ge_re', '創世の聖遺物', 'relic', 'm', 'ptMul', 2, 'L5', 'genesis'), B('s_ge_e', '創世の聖炉', 'engine', 'm', 'autoMul', 1.5, 'L5', 'genesis'),
];
export const GEAR_MAP = Object.fromEntries(BASES.map((b) => [b.id, b]));

// 隠し装備の入手条件 (ヒントは図鑑に表示)
export const HIDDEN_GEAR = {
  w_cut: { hint: '特殊ボスを、その最大HPの1000倍を超える一撃で葬ると、星が裂ける音がするという。' },
  c_hidden: { hint: '星紋をほとんど持たずに深度100まで辿り着いた者に、名もなき王の冠が託される。' },
  r_hidden: { hint: '1回の出撃で流れ星を7つ捕まえると、七つ星が指に宿る。' },
  am_hidden: { hint: 'ライフ1、残り時間わずか1秒でボスを討てば、迷子の星が寄り添う。' },
  re_hidden: { hint: '3つの属性シナジーを同時に最終段階まで高めると、原初の星が目を覚ます。' },
  e_hidden: { hint: 'コンボを2000まで繋げると、星の鼓動が聞こえる。' },
};

// ───────────── 計算 ─────────────
/** 装備レベル (拾った深度) による力の基準 */
const hpLog = (d) => { const x = d - 1; return 0.2 * x + 0.0002 * x * x; };
export function gearPw(il) { return 0.1 + 0.02 * hpLog(Math.max(1, il)); }
export function maxLv(it) { return GRAR[it.r].max; }
const EVO_F = [1, 1.15, 1.3];
/** 主能力 (log10) */
export function mainLog(it) {
  const b = GEAR_MAP[it.b];
  return MAIN[b.slot] * GRAR[it.r].f * gearPw(it.il) * (1 + 0.03 * it.lv) * EVO_F[it.ev || 0] * (it.aw ? 1.15 : 1);
}
export function uniPot(it) { return GEAR_MAP[it.b].p * GRAR[it.r].pot * (1 + 0.25 * (it.ev || 0) + (it.aw ? 0.5 : 0)); }
export function affVal(it, a) {
  const d = AFF_MAP[a[0]];
  if (!d) return 0;
  const q = a[1];
  if (d.lg) return d.lg * gearPw(it.il) * GRAR[it.r].f * (0.5 + 0.5 * q) * (1 + 0.02 * it.lv);
  const v = (d.flat[0] + (d.flat[1] - d.flat[0]) * q) * (0.7 + 0.15 * GRAR[it.r].i);
  return d.int ? Math.max(1, Math.round(v)) : v;
}
export function affText(it, a) {
  const d = AFF_MAP[a[0]];
  if (!d) return '';
  const v = affVal(it, a);
  return d.lg ? `${d.name}${M(v)}` : `${d.tag ? '' : d.name}${d.fmt(v, a[2])}${d.tag ? ' (星紋の数)' : ''}`;
}
export function mainText(it) {
  const s = GEAR_MAP[it.b].slot;
  const v = mainLog(it);
  return `${SLOT_MAP[s].main}${M(v)}`;
}
export function isCursed(it) { const b = GEAR_MAP[it.b]; return !!(b && UNI[b.u] && UNI[b.u][2]); }
export function uniText(it) { const u = UNI[GEAR_MAP[it.b].u]; return u ? u[0](uniPot(it)) : ''; }
export function itemName(it) {
  const b = GEAR_MAP[it.b];
  return (it.aw ? '覚醒・' : it.ev === 2 ? '極・' : it.ev === 1 ? '真・' : '') + b.name;
}

/** 装備の倍率 (主能力と倍率系の追加能力の合計) の上限 (log10)。
 *  装備はリセットでも残り、拾った深度に比例して強くなる。上限が無いと「深く潜る → 強い装備 → リセット直後から無双」が続いてしまう。
 *  上限は「今回のランで到達した深度」で決まり、ランの中で深く潜るほど上がる (10 深度ごとに更新)。
 *  敵HP (の桁数) の平方根に比例させ、序盤は装備がよく効き、終盤は他の強化が主役になるようにしている。
 *  (敵HPに比例させると、深度ごとの成長と掛け合わさって終盤の到達深度が大きく伸びすぎる) */
export const GEAR_CAP = { k: 0.9, eco: 0.6 };
export function gearCapLog(d) { return 1 + GEAR_CAP.k * Math.sqrt(hpLog(Math.max(1, d))); }
/** 上限の基準深度: 到達深度を 10 単位で切り上げたもの */
export function gearCapRef(depth) { return Math.max(10, Math.ceil(Math.max(1, depth) / 10) * 10); }
const GEAR_LG_KEYS = ['lgTap', 'lgAll', 'lgCritAdd', 'lgGold', 'lgCore', 'lgAuto', 'satPow', 'artPow', 'lgElemAdd', 'asLg'];
/** 装備の倍率系の合計と上限。S を渡すと倍率以外の追加能力・固有能力も S に適用する */
function gearLg(list, half, S, ref) {
  const T = { bossDmgMul: 1 };
  for (const k of GEAR_LG_KEYS) T[k] = 0;
  let il = 1;
  const sets = {};
  for (const it of list) {
    const b = GEAR_MAP[it.b];
    if (!b) continue;
    il = Math.max(il, it.il || 1);
    const v = mainLog(it) * half;
    const sl = b.slot;
    if (sl === 'weapon') T.lgTap += v;
    else if (sl === 'crown') T.lgAll += v;
    else if (sl === 'ring') T.lgCritAdd += v;
    else if (sl === 'amulet') T.lgGold += v;
    else if (sl === 'relic') T.lgCore += v;
    else if (sl === 'engine') T.lgAuto += v;
    for (const a of it.a) { const d = AFF_MAP[a[0]]; if (d && d.lg) d.a(T, affVal(it, a), a[2]); else if (d && S) d.a(S, affVal(it, a), a[2]); }
    if (S) { const u = UNI[b.u]; if (u) u[1](S, uniPot(it)); }
    if (b.set) sets[b.set] = (sets[b.set] || 0) + 1;
  }
  const boss = Math.log10(Math.max(1, T.bossDmgMul));
  const dmg = Math.max(T.lgTap + T.lgAll + T.lgCritAdd + boss + T.lgElemAdd, T.lgAuto + T.lgAll + T.satPow + boss + T.lgElemAdd, T.artPow + T.lgTap + T.lgAll + boss, T.asLg + T.lgTap + T.lgAll + T.lgCritAdd + boss);
  const eco = Math.max(T.lgGold, T.lgCore);
  // 基準深度が無いとき (ラン外) は装備レベルで代用する
  const cap = gearCapLog(ref > 0 ? ref : il);
  const capE = cap * GEAR_CAP.eco;
  return { T, boss, sets, dmg, eco, cap, capE, kD: dmg > cap ? cap / dmg : 1, kE: eco > capE ? capE / eco : 1 };
}
/** 装備中の倍率と上限 (画面表示用)。depth: 今のランの到達深度 (ラン外なら省略) */
export function gearCapInfo(meta, depth = 0) {
  const list = SLOTS.map((s) => equipped(meta, s.id)).filter(Boolean);
  const ref = depth > 0 ? gearCapRef(depth) : 0;
  const x = gearLg(list, 1, null, ref);
  return { dmg: x.dmg, eco: x.eco, cap: x.cap, ref, capped: x.kD < 1 || x.kE < 1 };
}
/** 装備の効果を S (ラン中のステータス) に適用。o.items: 装備の代わりに使う一時的な装備 / o.half: 主能力半減 (契約)
 *  o.depth: 今のランの到達深度 (上限の基準)。返り値: 発動中のセット [{id, n, t}] */
export function applyGear(meta, S, o = {}) {
  const g = meta.gear;
  if (!g) return [];
  const list = o.items || SLOTS.map((s) => equipped(meta, s.id)).filter(Boolean);
  const x = gearLg(list, o.half ? 0.5 : 1, S, o.depth > 0 ? gearCapRef(o.depth) : 0);
  const { T, sets, kD, kE } = x;
  for (const k of GEAR_LG_KEYS) S[k] += T[k] * (k === 'lgGold' || k === 'lgCore' ? kE : kD);
  if (x.boss > 0) S.bossDmgMul *= 10 ** (x.boss * kD);
  S.gearCap = { dmg: x.dmg, eco: x.eco, cap: x.cap, kD, kE };
  const out = [];
  for (const id in sets) {
    const st = GSET_MAP[id]; const n = sets[id];
    let t = 0;
    for (const [need, , fn] of st.b) if (n >= need) { fn(S); t++; }
    out.push({ id, n, t });
  }
  return out;
}
export function equipped(meta, slot) {
  const g = meta.gear; const u = g && g.eq[slot];
  if (!u) return null;
  return g.inv.find((x) => x.u === u) || null;
}

/** 戦力 (並べ替え・比較・自動装備の目安) */
const SLOT_W = { weapon: 1, crown: 2, ring: 2.2, amulet: 0.6, relic: 2.5, engine: 1 };
export function itemScore(it) {
  const b = GEAR_MAP[it.b];
  let s = mainLog(it) * SLOT_W[b.slot];
  for (const a of it.a) {
    const d = AFF_MAP[a[0]]; if (!d) continue;
    const v = affVal(it, a);
    if (d.lg) s += v * (d.id === 'all' ? 2 : d.id === 'core' ? 2.5 : d.id === 'gold' ? 0.5 : 1);
    else s += gearPw(it.il) * (d.id === 'tag' ? 1.5 : 0.25) * (d.id === 'crit' ? v * 12 : d.id === 'critd' ? v * 1.5 : 0.6);
  }
  s += gearPw(it.il) * (0.5 + 0.35 * GRAR[it.r].i) * (1 + 0.25 * (it.ev || 0) + (it.aw ? 0.5 : 0));
  return s;
}
export function power(it) { return Math.round(itemScore(it) * 100); }

// ───────────── ドロップ ─────────────
export function newGearState() { return { inv: [], eq: {}, uid: 1, codex: {}, auto: { equip: false, salvage: -1, keepSet: true }, got: 0 }; }
export const INV_CAP = 160;

/** レア度の抽選。ctx: { depth, kind ('normal'|'elite'|'boss'|'sp'|'raid'), luck, pc } */
export function rollRarity(ctx, rng) {
  const ws = [];
  for (const k of GR_ORDER) {
    const R = GRAR[k];
    let w = R.w;
    if (ctx.depth < R.minD || (R.pc && (ctx.pc[R.pc] || 0) < 1)) w = 0;
    const i = R.i;
    if (ctx.kind === 'elite') w *= 1.4 ** i;
    else if (ctx.kind === 'boss') w *= 1.8 ** i;
    else if (ctx.kind === 'sp') w *= i < 2 ? 0 : 2.6 ** i;
    else if (ctx.kind === 'raid') w *= i < 3 ? 0 : 3 ** i;
    w *= 1 + (ctx.luck || 0) * i * 0.5;
    ws.push([k, w]);
  }
  let tot = 0; for (const [, w] of ws) tot += w;
  if (tot <= 0) return 'n';
  let x = rng() * tot;
  for (const [k, w] of ws) { x -= w; if (x <= 0) return k; }
  return ws[ws.length - 1][0];
}
export function srcOk(b, ctx) {
  const s = b.src;
  if (!s) return true;
  if (s === 'h') return false;
  if (s.startsWith('a:')) return ctx.area === s.slice(2);
  if (s.startsWith('b:')) return ctx.boss === s.slice(2);
  if (s === 'sp') return ctx.kind === 'sp' || ctx.kind === 'raid';
  if (s === 'raid') return ctx.kind === 'raid';
  if (s[0] === 'L') return (ctx.pc[+s[1]] || 0) >= 1;
  return false;
}
/** 装備を1つ作る (base を指定しなければ抽選) */
export function makeItem(meta, ctx, rng, o = {}) {
  let r = o.r || rollRarity(ctx, rng);
  let b = o.b ? GEAR_MAP[o.b] : null;
  if (!b) {
    let pool = BASES.filter((x) => GRAR[x.r].i <= GRAR[r].i && srcOk(x, ctx) && (!o.slot || x.slot === o.slot));
    // 宙域・ボス限定品は当たりやすく
    const wt = (x) => (x.src && x.src !== '' ? (x.src.startsWith('b:') ? 6 : x.src === 'sp' ? 3 : 2.2) : 1);
    if (!pool.length) pool = BASES.filter((x) => !x.src && (!o.slot || x.slot === o.slot));
    let tot = 0; for (const x of pool) tot += wt(x);
    let v = rng() * tot;
    b = pool[pool.length - 1];
    for (const x of pool) { v -= wt(x); if (v <= 0) { b = x; break; } }
  }
  if (GRAR[r].i < GRAR[b.r].i) r = b.r;
  const it = { u: meta.gear.uid++, b: b.id, r, il: Math.max(1, Math.floor(ctx.depth)), lv: 0, ev: 0, aw: 0, a: [], f: 0, k: 0, n: 1 };
  for (let i = 0; i < GRAR[r].aff; i++) addAffix(it, rng);
  return it;
}
export function affPool(it) {
  const slot = GEAR_MAP[it.b].slot;
  return AFF.filter((d) => d.slots.includes(slot) && (!d.minR || GRAR[it.r].i >= d.minR));
}
export function addAffix(it, rng, keep = it.a) {
  const pool = affPool(it).filter((d) => !keep.some((a) => a[0] === d.id));
  if (!pool.length) return null;
  const d = pool[Math.floor(rng() * pool.length)];
  const a = [d.id, 0.15 + 0.85 * rng()];
  if (d.tag) a.push(TAG_ORDER[Math.floor(rng() * TAG_ORDER.length)]);
  it.a.push(a);
  return a;
}
export function affSlots(it) { return GRAR[it.r].aff + (it.ev || 0) + (it.aw ? 1 : 0); }

// ───────────── 星工房のコスト ─────────────
const RI = (it) => GRAR[it.r].i;
export function salvageValue(it) {
  const i = RI(it);
  const dust = Math.round((2 + 3 * i * i) * (1 + 0.5 * it.lv) * (1 + it.ev + (it.aw ? 2 : 0)));
  const prism = i >= 3 ? i - 2 + (it.ev || 0) : 0;
  return { dust, prism };
}
export function enhanceCost(it) { return { dust: Math.ceil((3 + 2 * RI(it)) * 1.16 ** it.lv) }; }
export function evolveCost(it) { const e = it.ev || 0; return { dust: 200 * (e + 1) * (1 + RI(it)), prism: 8 * (e + 1) * (1 + RI(it)) }; }
export function awakenCost(it) { return { prism: 60 + 20 * RI(it), awk: 2 + RI(it) }; }
export function promoteCost(it) { const i = RI(it); return { prism: 10 * (i + 1) * (i + 1), awk: i >= 3 ? i - 2 : 0 }; }
export function rerollCost(it) { const locks = it.a.filter((a) => a[3]).length; return { dust: 20 * (1 + RI(it)), prism: (1 + RI(it)) * 2 ** locks }; }
export function polishCost(it, a) { return { prism: Math.ceil((2 + RI(it)) * (1 + 4 * a[1])) }; }
export function reforgeCost(it, to) { return { dust: Math.ceil(30 * (1 + RI(it)) * Math.max(1, (to - it.il) / 50)), prism: Math.ceil((1 + RI(it)) * Math.max(1, (to - it.il) / 100)) }; }
export function craftCost(kind) {
  if (kind === 'area') return { dust: 300, prism: 10 };
  return { dust: 80, prism: 4 };
}
export const AREA_CRAFT = 25; // 宙域装備の製造に必要な宙域素材
export function canPay(meta, c) { for (const k in c) if ((meta.mats[k] || 0) < c[k]) return false; return true; }
export function pay(meta, c) { if (!canPay(meta, c)) return false; for (const k in c) meta.mats[k] = (meta.mats[k] || 0) - c[k]; return true; }
export function costText(c) { return Object.entries(c).filter(([, v]) => v > 0).map(([k, v]) => `${MATS[k].name}${fmt(v)}`).join('・'); }
// 素材の合成
export const SYNTH = [
  { id: 'd2p', from: { dust: 120 }, to: { prism: 1 }, d: '星屑を圧縮して光晶に' },
  { id: 'p2a', from: { prism: 40 }, to: { awk: 1 }, d: '光晶を束ねて覚醒石に' },
  { id: 'area2p', area: true, from: { _area: 10 }, to: { prism: 3 }, d: '宙域素材を光晶に' },
];
