// 多層リセット (転生・覚醒・超越・次元昇華・創世) とスキルボード・試練・次元炉・創世の律
// DOM 非依存。永続ボーナスはすべて computePerm(meta) で集計する。
import { N, ZERO } from './big.js';
import { fmtMulLog, fmt } from './util.js';
import { CARDS, RARITY } from './data.js';
import { smApplyPerm } from './constel.js';
import { labApplyPerm } from './lab.js';

/** 収集による永続ボーナス (装備図鑑・衛星・ボス図鑑・宙域踏破) */
export function collectPerm(meta, P) {
  const nG = meta.gear ? Object.keys(meta.gear.codex || {}).length : 0;
  const nS = meta.sats ? Object.keys(meta.sats.own || {}).length : 0;
  const nB = meta.dex ? Object.keys(meta.dex.boss || {}).length : 0;
  const nA = meta.area ? Object.values(meta.area.clr || {}).filter((v) => v > 0).length : 0;
  P.lgAll += lg(1.02) * nG + lg(1.05) * nB + lg(2) * nA;
  P.lgAuto += lg(1.03) * nS;
  P.lgCore += lg(1.5) * nA;
  P.collect = { nG, nS, nB, nA };
}

const LG2 = Math.log10(2);
const lg = (x) => Math.log10(x);
const M = (l) => '×' + fmtMulLog(l); // 倍率表示 (log10)

// ───────────────────────────── 階層定義 ─────────────────────────────
// T: 解放に必要な「この階層の周期内での最高深度」 / c, s: ポイント式 floor(c * 10^(s * (B - T) / 10))
export const LAYERS = [null,
  { k: 1, id: 'tensei', name: '転生', pt: '転生ポイント', ps: '転', icon: 'rebirth', T: 150, c: 3, s: 0.15,
    color: '#ff9a5c', color2: '#ff4d6d', glow: 'rgba(255,140,90,.55)',
    tag: '輪廻の炎で、すべてを最初から。',
    desc: '星核・星図・ラン内の強化をすべて手放し、転生ポイントを得る。転生ポイントで「転生ボード」のスキルを習得でき、次の周回はより速く、より深くへ進める。',
    resets: ['現在のラン(光子・強化・星紋)', '星核と星図', '転生周期の最高深度'],
    passive: 0.5 },
  { k: 2, id: 'kakusei', name: '覚醒', pt: '覚醒ポイント', ps: '覚', icon: 'awaken', T: 550, c: 2, s: 0.1,
    color: '#45e6ff', color2: '#3d7bff', glow: 'rgba(70,220,255,.55)',
    tag: '眠っていた力が目を覚ます。',
    desc: '転生の成果もすべて手放し、覚醒ポイントを得る。神話の星紋・星紋覚醒・星紋融合・自動周回など、遊び方そのものを変える力が手に入る。',
    resets: ['転生でリセットされる全て', '転生ポイントと転生スキル', '転生回数'],
    passive: 1 },
  { k: 3, id: 'choetsu', name: '超越', pt: '超越ポイント', ps: '超', icon: 'transcend', T: 900, c: 2, s: 0.1,
    color: '#b98cff', color2: '#ff5ad8', glow: 'rgba(185,140,255,.55)',
    tag: '理(ことわり)の外側へ。',
    desc: '覚醒までの全てを手放し、超越ポイントを得る。「試練」への挑戦、神域の星紋、ゲームのルールそのものを書き換えるスキルが解放される。',
    resets: ['覚醒でリセットされる全て', '覚醒ポイントと覚醒スキル', '覚醒回数'],
    passive: 1.5 },
  { k: 4, id: 'jigen', name: '次元昇華', pt: '次元ポイント', ps: '次', icon: 'dimension', T: 1300, c: 2, s: 0.07,
    color: '#4dffb5', color2: '#2dd4ff', glow: 'rgba(77,255,181,.5)',
    tag: '次元の壁の向こうに、新しい世界がある。',
    desc: '超越までの全てを手放し、次元ポイントを得る。放置でエネルギーを生み出す「次元炉」と、超越レアの星紋、深度1000以降の「次元界」が開かれる。',
    resets: ['超越でリセットされる全て', '超越ポイントと超越スキル', '試練の達成状況'],
    passive: 2 },
  { k: 5, id: 'sousei', name: '創世', pt: '創世ポイント', ps: '創', icon: 'genesis', T: 1600, c: 1, s: 0.05,
    color: '#fff3b0', color2: '#ffb84d', glow: 'rgba(255,236,170,.6)',
    tag: '新しい宇宙を、その手で。',
    desc: '全てを手放し、創世ポイントを得て新しい宇宙を創る。上限のない「創世の律」と創世の星紋で、終わりなく成長し続けられる。',
    resets: ['次元昇華でリセットされる全て', '次元ポイントと次元スキル', '次元炉'],
    passive: 3 },
];

export function hpLog(d) { const x = d - 1; return 0.2 * x + 0.0002 * x * x; }

/** その階層の周期内最高深度 B で得られる基礎ポイント (log10) */
export function layerBaseLog(k, B) {
  const L = LAYERS[k];
  if (B < L.T) return -Infinity;
  // 深度10ごとに 10^s 倍 (到達深度が深いほど指数的に増える)
  return lg(L.c) + L.s * (B - L.T) / 10;
}

// ───────────────────────────── 永続ボーナス ─────────────────────────────
export function newPerm() {
  return {
    lgAll: 0, lgTap: 0, lgAuto: 0, lgGold: 0, lgCore: 0, lgCost: 0, lgElem: 0, lgBossHp: 0, lgHp: 0, lgCrit: 0,
    lgFurn: 0, lgPt: [0, 0, 0, 0, 0, 0],
    critChance: 0, critDmg: 0, critTier: 0, luck: 0, luckHigh: 0, rarBoost: { M: 0, D: 0, T: 0, G: 0 },
    comboCap: 0, comboPer: 0, comboWin: 0, rushDur: 0, rushMul: 0,
    bossTime: 0, bossTimeMul: 1, lives: 0, rerolls: 0, choices: 0, starRate: 0, starPower: 0, golden: 0,
    head: 0, warp: 0, startGold: 0, startPicks: 0, startRush: false, slots: 0,
    offEff: 0, offCap: 0, offCore: 0, offFurn: 0,
    need: 0, overkill: 0, stepTap: 0, stepAuto: 0, growthCut: 0,
    timeGrow: 0, timeCap: 0, depthGrow: 0, comboBig: 0, mythDmg: 0,
    evo: 0, evoBoost: 1, fusion: false, fusionRate: 1, fusionMul: 1, inherit: 0, setNeed: 3, setMul: 1, synNeed: 0,
    chal: false, chalMul: 1, furnace: false, furnRate: 1, furnEff: [1, 1, 1], laws: false, lawMul: 1, univMul: 1,
    rar: { M: false, D: false, T: false, G: false },
    auto: {}, keepAuto: {}, keepAll: {}, keepChal: false, keepMeta: 0, startPts: [0, 0, 0, 0, 0, 0],
    rules: {},
    asSpd: 0, asLg: 0, asTier: 0,
  };
}

// ───────────────────────────── スキルボード ─────────────────────────────
// x: 0..6 / y: 0..9 の格子に配置。req: [id] または [[id, lv]]。any: true なら いずれか1つ。
// eff(P, lv, meta): 永続ボーナスに効果を加える。d(lv): そのLvでの効果説明。
// kind: 'auto' 自動化 / 'unlock' 特殊解放 / 'key' 頂点 / 'syn' 相乗 / 'rule' ルール変更(切替可) / 'hidden' 隠し
function nd(id, x, y, name, icon, max, c0, g, req, eff, d, o = {}) {
  return { id, x, y, name, icon, max, c0, g, req, eff, d, ...o };
}
const tot = (m, k) => (m.L[k] && m.L[k].total ? m.L[k].total.l : -Infinity);
/** log10(1 + 累計ポイント) */
export const totLg1 = (m, k) => { const t = tot(m, k); return t === -Infinity ? 0 : t > 15 ? t : Math.log10(1 + 10 ** t); };

export const SKILLS = {
  // ═══════════ 転生 ═══════════
  1: [
    nd('t_root', 3, 0, '輪廻の灯', 'rebirth', 1, 1, 1, [], (P) => { P.lgAll += lg(3); P.lgCore += LG2; },
      () => '全ダメージ×3、獲得星核×2', { kind: 'unlock' }),
    nd('t_all', 3, 1, '業火の記憶', 'fire', 40, 1, 1.6, ['t_root'], (P, lv) => { P.lgAll += LG2 * lv; }, (lv) => `全ダメージ${M(LG2 * lv)}`),
    nd('t_gold', 1, 1, '光子の記憶', 'gain', 30, 1, 1.5, ['t_root'], (P, lv) => { P.lgGold += LG2 * lv; }, (lv) => `光子獲得${M(LG2 * lv)}`),
    nd('t_core', 5, 1, '星核の記憶', 'core', 30, 2, 1.55, ['t_root'], (P, lv) => { P.lgCore += lg(1.6) * lv; }, (lv) => `獲得星核${M(lg(1.6) * lv)}`),
    nd('t_strike', 3, 2, '光撃の自律', 'laser', 25, 2, 1.55, ['t_all'], (P, lv) => { P.asSpd += 0.06 * lv; P.asLg += lg(1.5) * lv; }, (lv) => `自動光撃の回数+${6 * lv}%・ダメージ${M(lg(1.5) * lv)}`),
    nd('t_tap', 2, 2, '光撃の継承', 'tap', 25, 2, 1.5, ['t_all'], (P, lv) => { P.lgTap += lg(2.5) * lv; }, (lv) => `タップダメージ${M(lg(2.5) * lv)}`),
    nd('t_auto', 4, 2, '衛星の継承', 'orbit', 25, 2, 1.5, ['t_all'], (P, lv) => { P.lgAuto += lg(2.5) * lv; }, (lv) => `衛星DPS${M(lg(2.5) * lv)}`),
    nd('t_cost', 0, 2, '倹約の知恵', 'gem', 15, 2, 1.7, ['t_gold'], (P, lv) => { P.lgCost += lg(0.85) * lv; }, (lv) => `光子強化のコスト×${(0.85 ** lv).toFixed(3)}`),
    nd('t_luck', 6, 2, '幸運の星', 'luck', 10, 3, 1.8, ['t_core'], (P, lv) => { P.luck += 0.15 * lv; }, (lv) => `運+${15 * lv}%(希少以上の星紋が出やすい)`),
    nd('t_crit', 2, 3, '会心の輪廻', 'crit', 10, 4, 1.7, ['t_tap'], (P, lv) => { P.critChance += 0.02 * lv; P.critDmg += 0.25 * lv; }, (lv) => `会心率+${2 * lv}%、会心倍率+${(0.25 * lv).toFixed(2)}`),
    nd('t_autobuy', 4, 3, '自動強化', 'auto', 1, 4, 1, ['t_auto'], (P) => { P.auto.buy = true; }, () => 'ラン中、光子強化(光撃・衛星・集光・共鳴・収光)を自動で購入する', { kind: 'auto' }),
    nd('t_pt', 3, 3, '輪廻の加速', 'rebirth', 25, 5, 1.9, ['t_tap', 't_auto'], (P, lv) => { P.lgPt[1] += lg(1 + 0.4 * lv); }, (lv) => `転生ポイント×${(1 + 0.4 * lv).toFixed(1)}`, { any: true }),
    nd('t_head', 0, 3, '先行投資Ⅱ', 'boost', 10, 3, 1.6, ['t_cost'], (P, lv) => { P.head += 10 * lv; }, (lv) => `ラン開始時、光撃と衛星のLv+${10 * lv}`),
    nd('t_choice', 6, 3, '星紋の選眼', 'eye', 1, 10, 1, ['t_luck'], (P) => { P.choices += 1; }, () => '星紋の選択肢+1'),
    nd('t_start', 0, 4, '初期資金', 'photon', 10, 5, 1.7, ['t_head'], (P, lv) => { P.startGold += 30 * lv; }, (lv) => `ラン開始時、開始深度の敵${30 * lv}体分の光子を持って出発`),
    nd('t_combo', 2, 4, '共鳴の記憶', 'combo', 10, 4, 1.6, ['t_crit'], (P, lv) => { P.comboCap += 20 * lv; P.comboPer += 0.002 * lv; }, (lv) => `コンボ上限+${20 * lv}、コンボ1につき+${(0.2 * lv).toFixed(1)}%`),
    nd('t_autoboss', 4, 4, '自動再挑戦', 'sword', 1, 6, 1, ['t_autobuy'], (P) => { P.auto.boss = true; }, () => 'ボスに敗れて待機中、勝てそうになると自動でボスに再挑戦する', { kind: 'auto' }),
    nd('t_reroll', 6, 4, '運命の再編', 'reroll', 5, 6, 2, ['t_choice'], (P, lv) => { P.rerolls += lv; }, (lv) => `星紋のリロール+${lv}`),
    nd('t_life', 3, 4, '不屈の魂', 'heart', 2, 15, 3, ['t_pt'], (P, lv) => { P.lives += lv; }, (lv) => `最大ライフ+${lv}`),
    nd('t_warp', 0, 5, '近道', 'wind', 10, 10, 1.9, ['t_start'], (P, lv) => { P.warp += 10 * lv; }, (lv) => `開始深度+${10 * lv}(最高到達深度の半分まで)。飛ばした分の星紋は開始時に選べる`),
    nd('t_rush', 2, 5, '昂揚の記憶Ⅱ', 'rush', 10, 6, 1.7, ['t_combo'], (P, lv) => { P.rushDur += lv; P.rushMul += 0.5 * lv; }, (lv) => `ラッシュ時間+${lv}秒、ラッシュ倍率+${(0.5 * lv).toFixed(1)}`),
    nd('t_autocard', 4, 5, '自動星紋', 'card', 1, 12, 1, ['t_autoboss'], (P) => { P.auto.card = true; }, () => '星紋と航路を自動で選ぶ(方針は自動化設定で変更可)', { kind: 'auto' }),
    nd('t_evo', 6, 5, '星紋進化', 'spark', 1, 20, 1, ['t_reroll'], (P) => { P.evo = Math.max(P.evo, 1); }, () => '最大Lvの星紋が「真・」へ進化できるようになる(属性数+2と属性ごとの特典)', { kind: 'unlock' }),
    nd('t_power', 3, 5, '輪廻の業', 'gravity', 20, 20, 1.8, ['t_life'], (P, lv, m) => { P.lgAll += 0.04 * lv * totLg1(m, 1); }, (lv) => `累計転生ポイント+1 の ${(0.04 * lv).toFixed(2)} 乗だけ全ダメージ上昇`),
    nd('t_offline', 0, 6, '夢見の光', 'clock', 10, 8, 1.7, ['t_warp'], (P, lv) => { P.offEff += 0.25 * lv; P.offCap += 2 * lv; }, (lv) => `放置報酬の効率+${25 * lv}%、上限+${2 * lv}時間`),
    nd('t_boss', 2, 6, '時の記憶', 'clock', 10, 8, 1.6, ['t_rush'], (P, lv) => { P.bossTime += 2 * lv; }, (lv) => `ボスの制限時間+${2 * lv}秒`),
    nd('t_autometa', 4, 6, '自動星図', 'constellation', 1, 15, 1, ['t_autocard'], (P) => { P.auto.meta = true; }, () => '帰還時、星核で星図を自動で強化する', { kind: 'auto' }),
    nd('t_slot', 5, 6, '星紋の器', 'card', 5, 10, 2.2, ['t_star', 't_autometa'], (P, lv) => { P.slots += 2 * lv; }, (lv) => `星紋枠+${2 * lv}(1回のランで持てる星紋の種類)`, { any: true }),
    nd('t_star', 6, 6, '流星の記憶', 'shoot', 10, 8, 1.6, ['t_evo'], (P, lv) => { P.starRate += 0.2 * lv; P.starPower += 0.3 * lv; }, (lv) => `流れ星の出現+${20 * lv}%、報酬+${30 * lv}%`),
    nd('t_rare', 6, 7, '希少の扉', 'gem', 5, 15, 2, ['t_star'], (P, lv) => { P.luckHigh += 0.2 * lv; }, (lv) => `超希少以上の星紋の出現率+${20 * lv}%`),
    nd('t_first', 5, 8, '始まりの星紋Ⅱ', 'card', 3, 25, 3, ['t_rare'], (P, lv) => { P.startPicks += lv; }, (lv) => `ラン開始時に選べる星紋+${lv}枚`),
    nd('t_golden', 1, 7, '黄金の嗅覚', 'gem', 10, 10, 1.7, ['t_offline', 't_boss'], (P, lv) => { P.golden += 0.02 * lv; P.lgGold += lg(1.3) * lv; }, (lv) => `黄金の虚晶の出現+${2 * lv}%、光子獲得${M(lg(1.3) * lv)}`, { any: true }),
    nd('t_trinity', 3, 7, '三位一体', 'spark', 1, 60, 1, [['t_tap', 10], ['t_auto', 10], ['t_crit', 5]], (P) => { P.lgTap += 1; P.lgAuto += 1; P.critDmg += 1; },
      () => 'タップ×10、衛星×10、会心倍率+1', { kind: 'syn' }),
    nd('t_need', 0, 8, '疾風の記憶', 'wind', 1, 40, 1, ['t_golden'], (P) => { P.need += 1; }, () => '各ステージの必要撃破数-1'),
    nd('t_merchant', 1, 8, '商才', 'gem', 1, 80, 1, [['t_gold', 15], ['t_cost', 10]], (P) => { P.lgGold += 1; P.lgCost += lg(0.5); },
      () => '光子獲得×10、光子強化のコスト×0.5', { kind: 'syn' }),
    nd('t_time', 2, 8, '加速する時', 'clock', 10, 30, 1.8, ['t_boss'], (P, lv) => { P.timeGrow += 0.1 * lv; P.timeCap += lv; }, (lv) => `ラン開始から1分ごとに全ダメージ+${10 * lv}%(最大×${1 + lv})`),
    nd('t_depthpow', 4, 8, '深淵の呼び声', 'gravity', 10, 30, 1.8, ['t_autometa'], (P, lv) => { P.depthGrow += lg(1 + 0.03 * lv) / 10; }, (lv) => `ラン中、深度10ごとに全ダメージ×${(1 + 0.03 * lv).toFixed(2)}(累積)`),
    nd('t_key', 3, 9, '輪廻の頂', 'crown', 1, 3000, 1, [['t_power', 10], ['t_trinity', 1]], (P) => { P.lgAll += 2; P.lgPt[1] += lg(3); P.lgCore += 1; },
      () => '全ダメージ×100、転生ポイント×3、獲得星核×10', { kind: 'key' }),
    nd('t_hid1', 6, 9, '千手観音', 'combo', 1, 200, 1, [], (P) => { P.comboBig += lg(5); }, () => 'コンボ500以上の間、全ダメージ×5',
      { kind: 'hidden', reveal: (m) => m.life.maxCombo >= 1000, hint: '最大コンボ1000で姿を現す' }),
    nd('t_hid2', 0, 9, '夜明けの残光', 'shoot', 1, 300, 1, [], (P) => { P.lgPt[1] += LG2; P.startRush = true; }, () => '転生ポイント×2。ラン開始時にラッシュゲージが満タン',
      { kind: 'hidden', reveal: (m) => (m.life.pc[1] || 0) >= 10, hint: '転生を10回行うと姿を現す' }),
  ],
  // ═══════════ 覚醒 ═══════════
  2: [
    nd('a_root', 3, 0, '覚醒の瞳', 'awaken', 1, 1, 1, [], (P) => { P.lgAll += 1; P.lgPt[1] += lg(3); },
      () => '全ダメージ×10、転生ポイント×3。神話の星紋が出現するようになる', { kind: 'unlock' }),
    nd('a_all', 3, 1, '覚醒の力', 'awaken', 40, 1, 1.7, ['a_root'], (P, lv) => { P.lgAll += lg(4) * lv; }, (lv) => `全ダメージ${M(lg(4) * lv)}`),
    nd('a_tp', 1, 1, '輪廻の奔流', 'rebirth', 30, 1, 1.6, ['a_root'], (P, lv) => { P.lgPt[1] += lg(1 + lv); }, (lv) => `転生ポイント×${1 + lv}`),
    nd('a_keepauto', 5, 1, '輪廻の記憶', 'auto', 1, 2, 1, ['a_root'], (P) => { P.keepAuto[1] = true; }, () => '覚醒以上のリセットでも、転生ボードの自動化スキルを失わない', { kind: 'auto' }),
    nd('a_startTP', 1, 2, '輪廻の種', 'rebirth', 10, 3, 1.8, ['a_tp'], (P, lv) => { P.startPts[1] = Math.max(P.startPts[1], lg(5) + lg(4) * (lv - 1)); }, (lv) => `覚醒以上のリセット後、転生ポイント${fmt(5 * 4 ** (lv - 1))}を持って始める`),
    nd('a_strike', 2, 1, '自律の覚醒', 'laser', 20, 3, 1.7, ['a_all'], (P, lv) => { P.asSpd += 0.05 * lv; P.asLg += lg(2) * lv; }, (lv) => `自動光撃の回数+${5 * lv}%・ダメージ${M(lg(2) * lv)}`),
    nd('a_tapauto', 2, 2, '双極の覚醒', 'orbit', 25, 2, 1.6, ['a_all'], (P, lv) => { P.lgTap += lg(3) * lv; P.lgAuto += lg(3) * lv; }, (lv) => `タップと衛星${M(lg(3) * lv)}`),
    nd('a_autorun', 4, 2, '自動周回', 'auto', 1, 3, 1, ['a_keepauto'], (P) => { P.auto.run = true; }, () => '進行が止まったら自動で帰還して再出撃する(放置で周回できる)', { kind: 'auto' }),
    nd('a_mythic', 6, 2, '神話の鍵', 'gem', 5, 4, 2, ['a_keepauto'], (P, lv) => { P.rarBoost.M += 0.3 * lv; }, (lv) => `神話の星紋の出現率+${30 * lv}%`),
    nd('a_gold', 0, 3, '黄金律', 'gain', 25, 3, 1.6, ['a_startTP'], (P, lv) => { P.lgGold += lg(3) * lv; P.lgCore += lg(3) * lv; }, (lv) => `光子と星核${M(lg(3) * lv)}`),
    nd('a_crit', 2, 3, '覚醒会心', 'crit', 10, 5, 1.8, ['a_tapauto'], (P, lv) => { P.critChance += 0.03 * lv; P.critDmg += 0.5 * lv; }, (lv) => `会心率+${3 * lv}%、会心倍率+${(0.5 * lv).toFixed(1)}`),
    nd('a_autop1', 4, 3, '自動転生', 'auto', 1, 8, 1, ['a_autorun'], (P) => { P.auto.p1 = true; }, () => '設定した条件を満たすと自動で転生する', { kind: 'auto' }),
    nd('a_slot', 5, 3, '星紋の大器', 'card', 5, 8, 2.2, ['a_awaken', 'a_autop1'], (P, lv) => { P.slots += 3 * lv; }, (lv) => `星紋枠+${3 * lv}`, { any: true }),
    nd('a_awaken', 6, 3, '星紋覚醒', 'spark', 1, 15, 1, ['a_mythic'], (P) => { P.evo = Math.max(P.evo, 2); }, () => '「真・」へ進化した星紋が、さらに「極・」へ覚醒できるようになる', { kind: 'unlock' }),
    nd('a_pt', 3, 3, '覚醒の加速', 'awaken', 25, 8, 2, ['a_all'], (P, lv) => { P.lgPt[2] += lg(1 + 0.25 * lv); }, (lv) => `覚醒ポイント×${(1 + 0.25 * lv).toFixed(2)}`),
    nd('a_keepmeta', 1, 4, '星図の残響', 'constellation', 5, 6, 2.2, ['a_gold'], (P, lv) => { P.keepMeta = Math.max(P.keepMeta, 0.2 * lv); }, (lv) => `転生しても星図のLvを${20 * lv}%保持する`),
    nd('a_power', 3, 4, '覚醒の業', 'gravity', 20, 10, 1.9, ['a_pt'], (P, lv, m) => { P.lgAll += 0.1 * lv * totLg1(m, 2); }, (lv) => `累計覚醒ポイント+1 の ${(0.1 * lv).toFixed(1)} 乗だけ全ダメージ上昇`),
    nd('a_inherit', 5, 4, '星紋継承', 'card', 3, 10, 3, ['a_awaken', 'a_autop1'], (P, lv) => { P.inherit += lv; }, (lv) => `ラン開始時、図鑑で選んだ星紋${lv}枚をLv1で宿す`, { any: true, kind: 'unlock' }),
    nd('a_fusion', 6, 4, '星紋融合', 'spark', 1, 25, 1, ['a_awaken'], (P) => { P.fusion = true; }, () => '素材となる2つの星紋を持っていると「融合星紋」が出現するようになる', { kind: 'unlock' }),
    nd('a_warp', 0, 5, '星渡り', 'wind', 10, 10, 1.9, ['a_keepmeta'], (P, lv) => { P.warp += 30 * lv; }, (lv) => `開始深度+${30 * lv}`),
    nd('a_combo', 2, 5, '永劫の連鎖', 'combo', 10, 8, 1.8, ['a_crit'], (P, lv) => { P.comboCap += 50 * lv; P.comboWin += 0.2 * lv; }, (lv) => `コンボ上限+${50 * lv}、コンボ猶予+${(0.2 * lv).toFixed(1)}秒`),
    nd('a_autosk1', 4, 5, '自動輪廻術', 'auto', 1, 40, 1, ['a_autop1'], (P) => { P.auto.s1 = true; }, () => '転生ポイントで転生スキルを自動で習得する(ルール変更スキルを除く)', { kind: 'auto' }),
    nd('a_synergy', 6, 5, '共鳴の極意', 'wave', 2, 20, 4, ['a_fusion'], (P, lv) => { P.synNeed += lv; }, (lv) => `属性シナジーの必要数-${lv}`),
    nd('a_offline', 0, 6, '夢の周回', 'clock', 5, 12, 2, ['a_warp'], (P, lv) => { P.offCore += 0.2 * lv; }, (lv) => `放置中、1時間ごとに帰還${(0.2 * lv).toFixed(1)}回分の星核を獲得`),
    nd('a_elem', 1, 6, '元素の覚醒', 'fire', 10, 12, 1.8, ['a_keepmeta'], (P, lv) => { P.lgElem += lg(3) * lv; }, (lv) => `燃焼・落雷・粉砕ダメージ${M(lg(3) * lv)}`),
    nd('a_boss', 2, 6, '断罪', 'sword', 10, 10, 1.8, ['a_combo'], (P, lv) => { P.lgBossHp += lg(0.8) * lv; P.bossTime += 3 * lv; }, (lv) => `ボスのHP×${(0.8 ** lv).toFixed(3)}、ボスの制限時間+${3 * lv}秒`),
    nd('a_life', 4, 6, '永遠の灯', 'heart', 2, 40, 4, ['a_power'], (P, lv) => { P.lives += lv; }, (lv) => `最大ライフ+${lv}`),
    nd('a_set', 5, 6, 'セットの理', 'card', 1, 30, 1, ['a_synergy'], (P) => { P.setNeed = Math.min(P.setNeed, 2); }, () => 'セット効果が2枚で発動するようになる'),
    nd('a_rarity', 6, 6, '天啓', 'luck', 10, 15, 1.9, ['a_fusion'], (P, lv) => { P.luckHigh += 0.25 * lv; }, (lv) => `英雄以上の星紋の出現率+${25 * lv}%`),
    nd('a_need', 0, 7, '早駆け', 'wind', 1, 30, 1, ['a_offline'], (P) => { P.need += 1; }, () => '各ステージの必要撃破数-1'),
    nd('a_time', 2, 7, '時の覚醒', 'clock', 10, 25, 1.9, ['a_boss'], (P, lv) => { P.timeGrow += 0.2 * lv; P.timeCap += 2 * lv; }, (lv) => `ラン開始から1分ごとに全ダメージ+${20 * lv}%(最大×${1 + 2 * lv})`),
    nd('a_trinity', 3, 7, '天地人', 'spark', 1, 150, 1, [['a_tapauto', 15], ['a_crit', 5], ['a_combo', 5]], (P) => { P.lgAll += 3; P.critTier += 1; },
      () => '全ダメージ×1000、会心段階+1', { kind: 'syn' }),
    nd('a_tpkeep', 5, 7, '転生の継承', 'rebirth', 1, 300, 1, ['a_inherit'], (P) => { P.keepAll[1] = true; }, () => '覚醒以上のリセットでも、転生スキルを全て保持する', { kind: 'auto' }),
    nd('a_choice', 6, 7, '選択の極意', 'eye', 1, 100, 1, ['a_rarity'], (P) => { P.choices += 1; }, () => '星紋の選択肢+1'),
    nd('a_depth', 0, 8, '深淵の覚醒', 'gravity', 10, 25, 1.9, ['a_need'], (P, lv) => { P.depthGrow += lg(1 + 0.05 * lv) / 10; }, (lv) => `ラン中、深度10ごとに全ダメージ×${(1 + 0.05 * lv).toFixed(2)}(累積)`),
    nd('a_tpmul', 1, 8, '輪廻の奔流Ⅱ', 'rebirth', 20, 30, 2, ['a_elem'], (P, lv, m) => { P.lgPt[1] += 0.05 * lv * lg(1 + (m.L[1].count || 0)); }, (lv) => `(現在の周期の転生回数+1) の ${(0.05 * lv).toFixed(2)} 乗だけ転生ポイント上昇`),
    nd('a_star', 5, 8, '星降る夜', 'shoot', 10, 20, 1.8, ['a_rarity'], (P, lv) => { P.starRate += 0.3 * lv; P.starPower += 0.5 * lv; }, (lv) => `流れ星の出現+${30 * lv}%、報酬+${50 * lv}%`),
    nd('a_key', 3, 9, '覚醒の極光', 'crown', 1, 5000, 1, [['a_power', 10], ['a_trinity', 1]], (P) => { P.lgAll += 5; P.lgPt[2] += lg(3); P.lgPt[1] += 1; },
      () => '全ダメージ×10万、覚醒ポイント×3、転生ポイント×10', { kind: 'key' }),
    nd('a_hid1', 6, 9, '神話の囁き', 'eye', 1, 500, 1, [], (P) => { P.mythDmg += lg(3); }, () => 'ランで所持している神話以上の星紋1種につき全ダメージ×3',
      { kind: 'hidden', reveal: (m) => countCodexRank(m, 5) >= 3, hint: '神話以上の星紋を3種発見すると姿を現す' }),
    nd('a_hid2', 0, 9, '無限回廊', 'auto', 1, 400, 1, [], (P) => { P.lgCore += 2; P.warp += 50; }, () => '獲得星核×100、開始深度+50',
      { kind: 'hidden', reveal: (m) => (m.life.autoRuns || 0) >= 50, hint: '自動周回で50回帰還すると姿を現す' }),
  ],
  // ═══════════ 超越 ═══════════
  3: [
    nd('c_root', 3, 0, '超越の門', 'transcend', 1, 1, 1, [], (P) => { P.lgAll += 3; P.lgPt[2] += lg(3); P.chal = true; },
      () => '全ダメージ×1000、覚醒ポイント×3。「試練」が解放され、神域の星紋が出現する', { kind: 'unlock' }),
    nd('c_all', 3, 1, '超越の力', 'transcend', 40, 1, 1.8, ['c_root'], (P, lv) => { P.lgAll += lv; }, (lv) => `全ダメージ${M(lv)}`),
    nd('c_ap', 1, 1, '覚醒の奔流', 'awaken', 30, 1, 1.7, ['c_root'], (P, lv) => { P.lgPt[2] += lg(1 + 0.5 * lv); }, (lv) => `覚醒ポイント×${(1 + 0.5 * lv).toFixed(1)}`),
    nd('c_tp', 5, 1, '輪廻の大河', 'rebirth', 30, 1, 1.6, ['c_root'], (P, lv) => { P.lgPt[1] += lg(1 + lv); }, (lv) => `転生ポイント×${1 + lv}`),
    nd('c_keepA', 0, 2, '覚醒の記憶', 'auto', 1, 3, 1, ['c_ap'], (P) => { P.keepAuto[2] = true; P.keepAuto[1] = true; }, () => '超越以上のリセットでも、覚醒・転生ボードの自動化スキルを失わない', { kind: 'auto' }),
    nd('c_gold', 1, 2, '富の超越', 'gain', 25, 2, 1.7, ['c_ap'], (P, lv) => { P.lgGold += lv; P.lgCore += lv; }, (lv) => `光子と星核${M(lv)}`),
    nd('c_strike', 3, 2, '超越光撃', 'laser', 10, 5, 2, ['c_all'], (P, lv) => { P.asLg += 0.5 * lv; if (lv >= 10) P.asTier += 1; }, (lv) => `自動光撃のダメージ${M(0.5 * lv)}${lv >= 10 ? '・会心段階+1' : ' (Lv10で会心段階+1)'}`),
    nd('c_step', 2, 2, '光撃の律', 'tap', 10, 3, 2.2, ['c_all'], (P, lv) => { P.stepTap += 0.1 * lv; }, (lv) => `光撃の「10Lvごとの倍率」×2 → ×${(2 + 0.1 * lv).toFixed(1)}`),
    nd('c_astep', 4, 2, '衛星の律', 'orbit', 10, 3, 2.2, ['c_all'], (P, lv) => { P.stepAuto += 0.1 * lv; }, (lv) => `衛星の「10Lvごとの倍率」×2 → ×${(2 + 0.1 * lv).toFixed(1)}`),
    nd('c_divine', 6, 2, '神域の鍵', 'gem', 5, 5, 2, ['c_tp'], (P, lv) => { P.rarBoost.D += 0.3 * lv; }, (lv) => `神域の星紋の出現率+${30 * lv}%`),
    nd('c_startAP', 0, 3, '覚醒の種', 'awaken', 10, 4, 1.9, ['c_keepA'], (P, lv) => { P.startPts[2] = Math.max(P.startPts[2], lg(3) + lg(4) * (lv - 1)); P.startPts[1] = Math.max(P.startPts[1], 2 + lg(3) * lv); }, (lv) => `超越以上のリセット後、覚醒ポイント${fmt(3 * 4 ** (lv - 1))}・転生ポイント${fmt(100 * 3 ** lv)}を持って始める`),
    nd('c_growth', 2, 3, 'コストの律', 'gem', 10, 5, 2, ['c_step'], (P, lv) => { P.growthCut += 0.004 * lv; }, (lv) => `光撃・衛星の強化コストの上昇率-${(0.4 * lv).toFixed(1)}%`),
    nd('c_autop2', 4, 3, '自動覚醒', 'auto', 1, 10, 1, ['c_astep'], (P) => { P.auto.p2 = true; }, () => '設定した条件を満たすと自動で覚醒する', { kind: 'auto' }),
    nd('c_cp', 5, 3, '超越の加速', 'transcend', 25, 10, 2, ['c_tp'], (P, lv) => { P.lgPt[3] += lg(1 + 0.2 * lv); }, (lv) => `超越ポイント×${(1 + 0.2 * lv).toFixed(1)}`),
    nd('c_chal', 6, 3, '試練の加護', 'flag', 10, 8, 1.9, ['c_divine'], (P, lv) => { P.chalMul += 0.5 * lv; }, (lv) => `試練の報酬効果+${50 * lv}%`),
    nd('c_keepT', 0, 4, '転生の記憶', 'rebirth', 1, 20, 1, ['c_startAP'], (P) => { P.keepAll[1] = true; }, () => '超越以上のリセットでも、転生スキルを全て保持する', { kind: 'auto' }),
    nd('c_crit', 1, 4, '天元の会心', 'crit', 3, 15, 3, ['c_gold'], (P, lv) => { P.critTier += lv; }, (lv) => `会心段階+${lv}`),
    nd('c_slot', 2, 4, '星紋の聖杯', 'card', 5, 10, 2.2, ['c_growth'], (P, lv) => { P.slots += 4 * lv; }, (lv) => `星紋枠+${4 * lv}`),
    nd('c_boss', 3, 4, '時の超越', 'clock', 1, 20, 1, ['c_step', 'c_astep'], (P) => { P.bossTimeMul *= 2; }, () => 'ボスの制限時間×2', { any: true }),
    nd('c_autosk2', 4, 4, '自動覚醒術', 'auto', 1, 30, 1, ['c_autop2'], (P) => { P.auto.s2 = true; }, () => '覚醒ポイントで覚醒スキルを自動で習得する', { kind: 'auto' }),
    nd('c_inherit', 5, 4, '継承の拡張', 'card', 2, 50, 4, ['c_cp'], (P, lv) => { P.inherit += lv; }, (lv) => `継承できる星紋+${lv}枚`),
    nd('c_rarity', 6, 4, '神域の導き', 'luck', 10, 20, 1.9, ['c_chal'], (P, lv) => { P.rarBoost.M += 0.2 * lv; P.rarBoost.D += 0.2 * lv; }, (lv) => `神話・神域の星紋の出現率+${20 * lv}%`),
    nd('c_need', 0, 5, '一閃の律', 'wind', 1, 40, 1, ['c_keepT'], (P) => { P.need += 1; }, () => '各ステージの必要撃破数-1'),
    nd('c_elem', 1, 5, '元素の超越', 'bolt', 10, 20, 2, ['c_crit'], (P, lv) => { P.lgElem += lv; }, (lv) => `燃焼・落雷・粉砕ダメージ${M(lv)}`),
    nd('c_overkill', 2, 5, '余剰の律', 'spark', 1, 25, 1, ['c_growth'], (P) => { P.overkill = 1; }, () => 'オーバーキルしたダメージが常に次の敵へ引き継がれる'),
    nd('c_power', 3, 5, '超越の業', 'gravity', 20, 15, 2, ['c_boss'], (P, lv, m) => { P.lgAll += 0.2 * lv * totLg1(m, 3); }, (lv) => `累計超越ポイント+1 の ${(0.2 * lv).toFixed(1)} 乗だけ全ダメージ上昇`),
    nd('c_evo', 6, 5, '星紋の極致', 'spark', 1, 50, 1, ['c_rarity'], (P) => { P.evoBoost *= 2; }, () => '進化・覚醒による特典の効果×2'),
    nd('c_warp', 0, 6, '次元跳躍', 'wind', 10, 30, 2, ['c_need'], (P, lv) => { P.warp += 50 * lv; }, (lv) => `開始深度+${50 * lv}`),
    nd('c_rule1', 1, 6, '時間停止の律', 'clock', 1, 60, 1, ['c_elem'], (P) => { P.rules.noTimer = true; P.lgBossHp += 1; }, () => '【ルール変更】ボスの制限時間が無くなる。代償: ボスのHP×10', { kind: 'rule' }),
    nd('c_rule3', 3, 6, '反転の律', 'eye', 1, 100, 1, ['c_power'], (P) => { P.rules.invert = true; }, () => '【ルール変更】会心が発生しなくなる。その代わり 全ダメージ×(会心率×会心倍率)の3乗', { kind: 'rule' }),
    nd('c_rule2', 5, 6, '一点集中の律', 'eye', 1, 60, 1, ['c_inherit'], (P) => { P.choices -= 1; P.lgAll += 3; }, () => '【ルール変更】星紋の選択肢-1。その代わり 全ダメージ×1000', { kind: 'rule' }),
    nd('c_fusion', 6, 6, '融合の理', 'spark', 1, 80, 1, ['c_evo'], (P) => { P.fusionRate *= 3; P.fusionMul *= 2; }, () => '融合星紋の出現率×3、融合星紋が2回分の効果を持つ'),
    nd('c_offline', 1, 7, '永劫の夢', 'clock', 10, 30, 1.9, ['c_rule1', 'c_warp'], (P, lv) => { P.offCap += 4 * lv; P.offEff += 0.5 * lv; }, (lv) => `放置の上限+${4 * lv}時間、効率+${50 * lv}%`, { any: true }),
    nd('c_trinity', 3, 7, '超越三角', 'spark', 1, 400, 1, [['c_step', 5], ['c_astep', 5], ['c_growth', 5]], (P) => { P.stepTap += 0.5; P.stepAuto += 0.5; },
      () => '光撃・衛星の「10Lvごとの倍率」+0.5', { kind: 'syn' }),
    nd('c_depth', 2, 8, '深淵の超越', 'gravity', 10, 50, 2, ['c_trinity'], (P, lv) => { P.depthGrow += lg(1 + 0.1 * lv) / 10; }, (lv) => `ラン中、深度10ごとに全ダメージ×${(1 + 0.1 * lv).toFixed(1)}(累積)`),
    nd('c_combo', 4, 8, '無限の律動', 'combo', 10, 40, 2, ['c_trinity'], (P, lv) => { P.comboPer += 0.005 * lv; P.rushMul += 2 * lv; }, (lv) => `コンボ1につき+${(0.5 * lv).toFixed(1)}%、ラッシュ倍率+${2 * lv}`),
    nd('c_cp2', 5, 8, '超越の奔流', 'transcend', 20, 80, 2, ['c_rule2'], (P, lv, m) => { P.lgPt[3] += 0.1 * lv * lg(1 + chalTotal(m)); }, (lv) => `(試練の達成段階の合計+1) の ${(0.1 * lv).toFixed(1)} 乗だけ超越ポイント上昇`),
    nd('c_key', 3, 9, '超越の玉座', 'crown', 1, 1e4, 1, [['c_power', 10], ['c_trinity', 1]], (P) => { P.lgAll += 10; P.lgPt[3] += lg(3); P.lgPt[2] += 1; },
      () => '全ダメージ×100億、超越ポイント×3、覚醒ポイント×10', { kind: 'key' }),
    nd('c_hid1', 6, 9, '試練の覇者', 'flag', 1, 2000, 1, [], (P) => { P.chalMul += 2; P.lgAll += 6; }, () => '試練の報酬効果+200%、全ダメージ×100万',
      { kind: 'hidden', reveal: (m) => chalKinds(m) >= 8, hint: '全ての試練を達成すると姿を現す' }),
    nd('c_hid2', 0, 9, '無量の会心', 'crit', 1, 1500, 1, [], (P) => { P.lgCrit += lg(3); }, () => '会心倍率×3',
      { kind: 'hidden', reveal: (m) => m.life.maxTier >= 8, hint: '会心段階8に到達すると姿を現す' }),
  ],
  // ═══════════ 次元昇華 ═══════════
  4: [
    nd('j_root', 3, 0, '次元の扉', 'dimension', 1, 1, 1, [], (P) => { P.lgAll += 6; P.lgPt[3] += lg(3); P.furnace = true; },
      () => '全ダメージ×100万、超越ポイント×3。「次元炉」が解放され、超越レアの星紋が出現する', { kind: 'unlock' }),
    nd('j_all', 3, 1, '次元の力', 'dimension', 40, 1, 1.9, ['j_root'], (P, lv) => { P.lgAll += 2 * lv; }, (lv) => `全ダメージ${M(2 * lv)}`),
    nd('j_cp', 1, 1, '超越の奔流Ⅱ', 'transcend', 30, 1, 1.8, ['j_root'], (P, lv) => { P.lgPt[3] += lg(1 + 0.5 * lv); }, (lv) => `超越ポイント×${(1 + 0.5 * lv).toFixed(1)}`),
    nd('j_keepC', 5, 1, '試練の記憶', 'flag', 1, 2, 1, ['j_root'], (P) => { P.keepChal = true; }, () => '次元昇華以上のリセットでも、試練の達成状況を保持する', { kind: 'auto' }),
    nd('j_startCP', 0, 2, '超越の種', 'transcend', 10, 4, 2, ['j_cp'], (P, lv) => { P.startPts[3] = Math.max(P.startPts[3], lg(3) + lg(4) * (lv - 1)); P.startPts[2] = Math.max(P.startPts[2], 2 + lg(3) * lv); }, (lv) => `次元昇華以上のリセット後、超越ポイント${fmt(3 * 4 ** (lv - 1))}・覚醒ポイント${fmt(100 * 3 ** lv)}を持って始める`),
    nd('j_tp', 1, 2, '万象の輪廻', 'rebirth', 30, 2, 1.7, ['j_cp'], (P, lv) => { P.lgPt[1] += lg(1 + lv); P.lgPt[2] += lg(1 + lv); }, (lv) => `転生・覚醒ポイント×${1 + lv}`),
    nd('j_strike', 4, 1, '次元光撃', 'laser', 10, 5, 2, ['j_all'], (P, lv) => { P.asSpd += 0.15 * lv; P.asLg += lv; }, (lv) => `自動光撃の回数+${15 * lv}%・ダメージ${M(lv)}`),
    nd('j_gold', 2, 2, '次元の富', 'gain', 25, 3, 1.8, ['j_all'], (P, lv) => { P.lgGold += 2 * lv; P.lgCore += 2 * lv; }, (lv) => `光子と星核${M(2 * lv)}`),
    nd('j_furn', 3, 2, '炉心強化', 'fire', 30, 2, 1.7, ['j_all'], (P, lv) => { P.lgFurn += LG2 * lv; }, (lv) => `次元炉のエネルギー生成${M(LG2 * lv)}`),
    nd('j_autop3', 5, 2, '自動超越', 'auto', 1, 6, 1, ['j_keepC'], (P) => { P.auto.p3 = true; }, () => '設定した条件を満たすと自動で超越する', { kind: 'auto' }),
    nd('j_trans', 6, 2, '超越の鍵', 'gem', 5, 10, 2.2, ['j_keepC'], (P, lv) => { P.rarBoost.T += 0.3 * lv; }, (lv) => `超越レアの星紋の出現率+${30 * lv}%`),
    nd('j_slot', 1, 3, '次元の宝物庫', 'card', 4, 10, 2.5, ['j_tp'], (P, lv) => { P.slots += 5 * lv; }, (lv) => `星紋枠+${5 * lv}`),
    nd('j_heat', 2, 3, '熱炉の拡張', 'fire', 10, 5, 2, ['j_furn'], (P, lv) => { P.furnEff[0] += 0.5 * lv; }, (lv) => `熱炉1Lvあたりの効果+${50 * lv}%`),
    nd('j_goldF', 4, 3, '金炉の拡張', 'gem', 10, 5, 2, ['j_furn'], (P, lv) => { P.furnEff[1] += 0.5 * lv; }, (lv) => `金炉1Lvあたりの効果+${50 * lv}%`),
    nd('j_autoF', 5, 3, '自動炉', 'auto', 1, 10, 1, ['j_furn'], (P) => { P.auto.furnace = true; }, () => '次元エネルギーで最も安い炉を自動で強化する', { kind: 'auto' }),
    nd('j_autosk3', 6, 3, '自動超越術', 'auto', 1, 20, 1, ['j_autop3'], (P) => { P.auto.s3 = true; }, () => '超越ポイントで超越スキルを自動で習得する(ルール変更を除く)', { kind: 'auto' }),
    nd('j_warp', 0, 4, '次元の門', 'wind', 10, 30, 2, ['j_startCP'], (P, lv) => { P.warp += 100 * lv; }, (lv) => `開始深度+${100 * lv}`),
    nd('j_step', 2, 4, '光撃の律Ⅱ', 'tap', 10, 10, 2.3, ['j_heat'], (P, lv) => { P.stepTap += 0.15 * lv; P.stepAuto += 0.15 * lv; }, (lv) => `光撃・衛星の「10Lvごとの倍率」+${(0.15 * lv).toFixed(2)}`),
    nd('j_lawF', 3, 4, '律炉の拡張', 'rebirth', 10, 8, 2, ['j_furn'], (P, lv) => { P.furnEff[2] += 0.5 * lv; }, (lv) => `律炉1Lvあたりの効果+${50 * lv}%`),
    nd('j_keepA', 4, 4, '覚醒の残響', 'auto', 1, 30, 1, ['j_autop3'], (P) => { P.keepAll[1] = true; P.keepAll[2] = true; P.keepAuto[3] = true; }, () => '次元昇華以上のリセットでも、転生・覚醒スキルを全て保持し、超越の自動化スキルも失わない', { kind: 'auto' }),
    nd('j_crit', 6, 4, '次元会心', 'crit', 10, 30, 2, ['j_trans'], (P, lv) => { P.lgCrit += LG2 * lv; }, (lv) => `会心倍率${M(LG2 * lv)}`),
    nd('j_need', 0, 5, '瞬滅の律', 'wind', 1, 60, 1, ['j_warp'], (P) => { P.need += 1; }, () => '各ステージの必要撃破数-1'),
    nd('j_boss', 1, 5, '王殺し', 'sword', 10, 30, 2, ['j_tp'], (P, lv) => { P.lgBossHp -= lv; }, (lv) => `ボスのHP${M(-lv)}`),
    nd('j_power', 3, 5, '次元の業', 'gravity', 20, 20, 2, ['j_lawF'], (P, lv, m) => { P.lgAll += 0.5 * lv * totLg1(m, 4); }, (lv) => `累計次元ポイント+1 の ${(0.5 * lv).toFixed(1)} 乗だけ全ダメージ上昇`),
    nd('j_jp', 5, 5, '次元の加速', 'dimension', 25, 15, 2, ['j_keepA'], (P, lv) => { P.lgPt[4] += lg(1 + 0.2 * lv); }, (lv) => `次元ポイント×${(1 + 0.2 * lv).toFixed(1)}`),
    nd('j_zone', 6, 5, '次元界の観測', 'eye', 1, 40, 1, ['j_crit'], (P) => { P.depthGrow += 0.05; }, () => 'ラン中、深度10ごとに全ダメージ×1.12(累積)'),
    nd('j_offline', 0, 6, '時の外側', 'clock', 10, 50, 2, ['j_need'], (P, lv) => { P.offCap += 12 * lv; P.offFurn += lv; }, (lv) => `放置の上限+${12 * lv}時間、放置中の次元炉の稼働${100 + 100 * lv}%`),
    nd('j_rule1', 1, 6, '刹那の律', 'clock', 1, 200, 1, ['j_boss'], (P) => { P.lgHp -= 3; P.rules.shortBoss = true; }, () => '【ルール変更】全ての敵のHPが1/1000。代償: ボスの制限時間が常に8秒', { kind: 'rule' }),
    nd('j_set', 2, 6, '星座の完成', 'card', 1, 150, 1, ['j_step'], (P) => { P.setMul *= 2; }, () => 'セット効果が2回分発動する'),
    nd('j_rule2', 5, 6, '単極の律', 'tap', 1, 200, 1, ['j_jp'], (P) => { P.rules.noAuto = true; P.lgTap += 20; }, () => '【ルール変更】衛星が停止する。その代わり タップダメージ×1垓(10の20乗)', { kind: 'rule' }),
    nd('j_choice', 6, 6, '全知の眼', 'eye', 1, 200, 1, ['j_zone'], (P) => { P.choices += 1; P.rerolls += 3; }, () => '星紋の選択肢+1、リロール+3'),
    nd('j_trinity', 3, 7, '三炉共鳴', 'spark', 1, 1000, 1, [['j_heat', 5], ['j_goldF', 5], ['j_lawF', 5]], (P) => { for (let i = 0; i < 3; i++) P.furnEff[i] *= 2; },
      () => '全ての炉の効果×2', { kind: 'syn' }),
    nd('j_elem', 2, 8, '元素の次元', 'snow', 10, 60, 2, ['j_set'], (P, lv) => { P.lgElem += 2 * lv; }, (lv) => `燃焼・落雷・粉砕ダメージ${M(2 * lv)}`),
    nd('j_combo', 4, 8, '次元の律動', 'combo', 10, 60, 2, ['j_trinity'], (P, lv) => { P.comboCap += 200 * lv; P.rushMul += 5 * lv; }, (lv) => `コンボ上限+${200 * lv}、ラッシュ倍率+${5 * lv}`),
    nd('j_jp2', 5, 8, '次元の奔流', 'dimension', 20, 100, 2.2, ['j_rule2', 'j_jp'], (P, lv, m) => { P.lgPt[4] += 0.05 * lv * lg(1 + furnTotal(m)); }, (lv) => `(炉の総Lv+1) の ${(0.05 * lv).toFixed(2)} 乗だけ次元ポイント上昇`, { any: true }),
    nd('j_key', 3, 9, '次元の王冠', 'crown', 1, 1e5, 1, [['j_power', 10], ['j_trinity', 1]], (P) => { P.lgAll += 20; P.lgPt[4] += lg(3); P.lgPt[3] += 1; },
      () => '全ダメージ×1垓(10の20乗)、次元ポイント×3、超越ポイント×10', { kind: 'key' }),
    nd('j_hid1', 6, 9, '虚数の星', 'star', 1, 5000, 1, [], (P) => { P.lgFurn += 3; }, () => '次元炉のエネルギー生成×1000',
      { kind: 'hidden', reveal: (m) => furnTotal(m) >= 100, hint: '炉の総Lvが100になると姿を現す' }),
    nd('j_hid2', 0, 9, '観測者', 'eye', 1, 5000, 1, [], (P) => { P.lgAll += 8; }, () => '全ダメージ×1億',
      { kind: 'hidden', reveal: (m) => codexPct(m) >= 0.9, hint: '図鑑の収集率90%で姿を現す' }),
  ],
  // ═══════════ 創世 ═══════════
  5: [
    nd('g_root', 3, 0, '創世の光', 'genesis', 1, 1, 1, [], (P) => { P.lgAll += 10; P.lgPt[4] += lg(3); P.laws = true; },
      () => '全ダメージ×100億、次元ポイント×3。上限のない「創世の律」が解放され、創世の星紋が出現する', { kind: 'unlock' }),
    nd('g_all', 3, 1, '創世の力', 'genesis', 50, 1, 2, ['g_root'], (P, lv) => { P.lgAll += 3 * lv; }, (lv) => `全ダメージ${M(3 * lv)}`),
    nd('g_jp', 1, 1, '次元の奔流Ⅱ', 'dimension', 30, 1, 1.8, ['g_root'], (P, lv) => { P.lgPt[4] += lg(1 + 0.5 * lv); }, (lv) => `次元ポイント×${(1 + 0.5 * lv).toFixed(1)}`),
    nd('g_keepAll', 5, 1, '万象の記憶', 'auto', 1, 3, 1, ['g_root'], (P) => { for (let k = 1; k <= 4; k++) P.keepAuto[k] = true; P.keepChal = true; }, () => '創世しても、全ての下位ボードの自動化スキルと試練の達成状況を保持する', { kind: 'auto' }),
    nd('g_startJP', 0, 2, '次元の種', 'dimension', 10, 5, 2, ['g_jp'], (P, lv) => { P.startPts[4] = Math.max(P.startPts[4], lg(3) + lg(4) * (lv - 1)); P.startPts[3] = Math.max(P.startPts[3], 2 + lg(3) * lv); }, (lv) => `創世後、次元ポイント${fmt(3 * 4 ** (lv - 1))}・超越ポイント${fmt(100 * 3 ** lv)}を持って始める`),
    nd('g_furn', 1, 2, '創世炉', 'fire', 20, 3, 2, ['g_jp'], (P, lv) => { P.lgFurn += lv; }, (lv) => `次元炉のエネルギー生成${M(lv)}`),
    nd('g_allpt', 2, 2, '万象の奔流', 'rebirth', 30, 3, 1.9, ['g_all'], (P, lv) => { for (let k = 1; k <= 3; k++) P.lgPt[k] += lg(1 + lv); }, (lv) => `転生・覚醒・超越ポイント×${1 + lv}`),
    nd('g_autop4', 5, 2, '自動次元昇華', 'auto', 1, 5, 1, ['g_keepAll'], (P) => { P.auto.p4 = true; }, () => '設定した条件を満たすと自動で次元昇華する', { kind: 'auto' }),
    nd('g_autosk4', 6, 2, '自動次元術', 'auto', 1, 10, 1, ['g_keepAll'], (P) => { P.auto.s4 = true; }, () => '次元ポイントで次元スキルを自動で習得する(ルール変更を除く)', { kind: 'auto' }),
    nd('g_universe', 3, 3, '宇宙の記憶', 'genesis', 10, 10, 2.2, ['g_all'], (P, lv) => { P.univMul += 0.5 * lv; }, (lv) => `宇宙番号のボーナス+${50 * lv}%`),
    nd('g_lawbuy', 4, 3, '律の自動化', 'auto', 1, 20, 1, ['g_autop4'], (P) => { P.auto.law = true; }, () => '創世ポイントで創世の律を自動で強化する', { kind: 'auto' }),
    nd('g_genesis', 6, 3, '創世の鍵', 'gem', 5, 10, 2.5, ['g_autosk4'], (P, lv) => { P.rarBoost.G += 0.3 * lv; }, (lv) => `創世の星紋の出現率+${30 * lv}%`),
    nd('g_warp', 0, 4, '創世の門', 'wind', 10, 50, 2, ['g_startJP'], (P, lv) => { P.warp += 200 * lv; }, (lv) => `開始深度+${200 * lv}`),
    nd('g_slot', 1, 4, '創世の宝冠', 'card', 5, 20, 2.5, ['g_furn'], (P, lv) => { P.slots += 10 * lv; }, (lv) => `星紋枠+${10 * lv}`),
    nd('g_step', 2, 4, '根源の律', 'tap', 10, 20, 2.3, ['g_universe'], (P, lv) => { P.stepTap += 0.2 * lv; P.stepAuto += 0.2 * lv; }, (lv) => `光撃・衛星の「10Lvごとの倍率」+${(0.2 * lv).toFixed(1)}`),
    nd('g_growth', 4, 4, '無償の律', 'gem', 10, 20, 2.3, ['g_universe'], (P, lv) => { P.growthCut += 0.003 * lv; }, (lv) => `光撃・衛星の強化コストの上昇率-${(0.3 * lv).toFixed(1)}%`),
    nd('g_choice', 6, 4, '創造主の眼', 'eye', 2, 300, 5, ['g_genesis'], (P, lv) => { P.choices += lv; }, (lv) => `星紋の選択肢+${lv}`),
    nd('g_offline', 0, 5, '永遠の夢', 'clock', 10, 50, 2, ['g_warp'], (P, lv) => { P.offCap += 24 * lv; P.offEff += lv; }, (lv) => `放置の上限+${24 * lv}時間、効率+${100 * lv}%`),
    nd('g_crit', 2, 5, '創世会心', 'crit', 3, 100, 4, ['g_step'], (P, lv) => { P.critTier += lv; }, (lv) => `会心段階+${lv}`),
    nd('g_power', 3, 5, '創世の業', 'gravity', 20, 30, 2.2, ['g_universe'], (P, lv, m) => { P.lgAll += lv * totLg1(m, 5); }, (lv) => `累計創世ポイント+1 の ${lv} 乗だけ全ダメージ上昇`),
    nd('g_gp', 5, 5, '創世の加速', 'genesis', 25, 20, 2, ['g_power'], (P, lv) => { P.lgPt[5] += lg(1 + 0.2 * lv); }, (lv) => `創世ポイント×${(1 + 0.2 * lv).toFixed(1)}`),
    nd('g_fusion', 6, 5, '創世の融合', 'spark', 1, 400, 1, ['g_choice'], (P) => { P.fusionMul *= 2; P.fusionRate *= 2; }, () => '融合星紋の効果がさらに2倍、出現率×2'),
    nd('g_need', 0, 6, '天地の一閃', 'wind', 1, 300, 1, ['g_offline'], (P) => { P.need += 1; }, () => '各ステージの必要撃破数-1(最低1体)'),
    nd('g_boss', 1, 6, '神殺し', 'sword', 10, 60, 2, ['g_crit'], (P, lv) => { P.lgBossHp -= 2 * lv; }, (lv) => `ボスのHP${M(-2 * lv)}`),
    nd('g_lawpow', 4, 6, '律の増幅', 'law', 10, 100, 2.5, ['g_power'], (P, lv) => { P.lawMul += 0.2 * lv; }, (lv) => `創世の律の効果+${20 * lv}%`),
    nd('g_rule1', 5, 6, '混沌の律', 'reroll', 1, 500, 1, ['g_gp'], (P) => { P.rules.chaos = true; P.lgAll += 30; }, () => '【ルール変更】星紋を選べなくなり、常にランダムに決まる。その代わり 全ダメージ×10の30乗', { kind: 'rule' }),
    nd('g_evo', 6, 6, '星紋の神化', 'spark', 1, 400, 1, ['g_fusion'], (P) => { P.evoBoost *= 3; }, () => '進化・覚醒による特典の効果×3'),
    nd('g_rule2', 1, 7, '終焉の律', 'heart', 1, 500, 1, ['g_boss'], (P) => { P.rules.oneLife = true; P.lgAll += 40; }, () => '【ルール変更】最大ライフが1になる。その代わり 全ダメージ×10の40乗', { kind: 'rule' }),
    nd('g_trinity', 3, 7, '天地創造', 'spark', 1, 5000, 1, [['g_step', 5], ['g_growth', 5], ['g_universe', 5]], (P) => { P.lgAll += 50; },
      () => '全ダメージ×10の50乗', { kind: 'syn' }),
    nd('g_elem', 2, 8, '元素の創世', 'fire', 10, 200, 2, ['g_trinity'], (P, lv) => { P.lgElem += 4 * lv; }, (lv) => `燃焼・落雷・粉砕ダメージ${M(4 * lv)}`),
    nd('g_life', 4, 8, '不滅', 'heart', 3, 1000, 5, ['g_trinity'], (P, lv) => { P.lives += lv; }, (lv) => `最大ライフ+${lv}`),
    nd('g_gp2', 5, 8, '創世の奔流', 'genesis', 20, 500, 2.2, ['g_rule1', 'g_gp'], (P, lv, m) => { P.lgPt[5] += 0.2 * lv * lg(1 + (m.universe || 0)); }, (lv) => `(宇宙番号+1) の ${(0.2 * lv).toFixed(1)} 乗だけ創世ポイント上昇`, { any: true }),
    nd('g_key', 3, 9, '創世の玉座', 'crown', 1, 1e6, 1, [['g_power', 10], ['g_trinity', 1]], (P) => { P.lgAll += 100; P.lgPt[5] += lg(5); },
      () => '全ダメージ×10の100乗、創世ポイント×5', { kind: 'key' }),
    nd('g_hid1', 6, 9, '多元宇宙', 'genesis', 1, 1e4, 1, [], (P) => { P.univMul *= 10; }, () => '宇宙番号のボーナス×10',
      { kind: 'hidden', reveal: (m) => (m.universe || 0) >= 5, hint: '第6宇宙に到達すると姿を現す' }),
    nd('g_hid2', 0, 9, '完全なる図鑑', 'book', 1, 1e4, 1, [], (P) => { P.lgAll += 30; for (let k = 1; k <= 5; k++) P.lgPt[k] += 1; }, () => '全ダメージ×10の30乗、全ての階層ポイント×10',
      { kind: 'hidden', reveal: (m) => codexPct(m) >= 1, hint: '図鑑を100%にすると姿を現す' }),
  ],
};
export const SKILL_MAP = {};
for (let k = 1; k <= 5; k++) for (const n of SKILLS[k]) { n.layer = k; SKILL_MAP[n.id] = n; }

/** ノードの Lv→Lv+1 のコスト (N) */
export function nodeCost(n, lv) { return N.fromLog(Math.log10(n.c0) + lv * Math.log10(n.g)); }
export function skLv(meta, id) { const n = SKILL_MAP[id]; return (meta.L[n.layer].sk[id]) || 0; }
export function nodeReqMet(meta, n) {
  if (!n.req.length) return true;
  const ok = (r) => (Array.isArray(r) ? skLv(meta, r[0]) >= r[1] : skLv(meta, r) >= 1);
  return n.any ? n.req.some(ok) : n.req.every(ok);
}
export function nodeVisible(meta, n) {
  if (n.kind !== 'hidden') return true;
  return skLv(meta, n.id) > 0 || !!n.reveal(meta);
}

// ───────────────────────────── 試練 (超越で解放) ─────────────────────────────
// 達成するたび段階が上がり(最大10段階)、目標深度が上がる。報酬は段階に応じて永続。
export const CHALLENGES = [
  { id: 'ch_nocard', name: '無紋の試練', icon: 'card', goal: 180, step: 40, rule: '星紋を一切獲得できない(核の初期星紋のみ)',
    rew: (t) => `全ダメージ${M(3 * t)}`, eff: (P, t) => { P.lgAll += 3 * t; } },
  { id: 'ch_noauto', name: '孤高の試練', icon: 'tap', goal: 200, step: 40, rule: '衛星が停止する',
    rew: (t) => `タップダメージ${M(4 * t)}`, eff: (P, t) => { P.lgTap += 4 * t; } },
  { id: 'ch_notap', name: '静観の試練', icon: 'orbit', goal: 200, step: 40, rule: 'タップでダメージを与えられない',
    rew: (t) => `衛星DPS${M(4 * t)}`, eff: (P, t) => { P.lgAuto += 4 * t; } },
  { id: 'ch_poor', name: '清貧の試練', icon: 'gem', goal: 160, step: 40, rule: '光子獲得×0.0001',
    rew: (t) => `光子獲得${M(4 * t)}、星核${M(t)}`, eff: (P, t) => { P.lgGold += 4 * t; P.lgCore += t; } },
  { id: 'ch_swift', name: '刹那の試練', icon: 'clock', goal: 180, step: 40, rule: 'ボスの制限時間1/3、最大ライフ1',
    rew: (t) => `ボスの制限時間+${3 * t}秒、全ダメージ${M(t)}`, eff: (P, t) => { P.bossTime += 3 * t; P.lgAll += t; } },
  { id: 'ch_void', name: '虚無の試練', icon: 'eye', goal: 150, step: 30, rule: '星図と転生スキルの効果が無くなる',
    rew: (t) => `転生ポイント×${(1 + t).toFixed(1)}`, eff: (P, t) => { P.lgPt[1] += lg(1 + t); } },
  { id: 'ch_heavy', name: '重圧の試練', icon: 'gravity', goal: 200, step: 40, rule: '深度が深いほど敵HPがさらに増える(深度100ごとに×1000)',
    rew: (t) => `覚醒ポイント×${(1 + 0.5 * t).toFixed(1)}`, eff: (P, t) => { P.lgPt[2] += lg(1 + 0.5 * t); } },
  // ── v3: 特殊戦の解放(深度200 または 転生)で挑める試練 ──
  { id: 'ch_nocrit', name: '凡撃の試練', icon: 'crit', goal: 100, step: 30, arena: true, rule: '会心が一切発生しない',
    rew: (t) => `会心倍率+${(0.2 * t).toFixed(1)}、全ダメージ${M(0.5 * t)}`, eff: (P, t) => { P.critDmg += 0.2 * t; P.lgAll += 0.5 * t; } },
  { id: 'ch_cardlim', name: '五紋の試練', icon: 'card', goal: 100, step: 30, arena: true, rule: '星紋は5種類までしか持てない',
    rew: (t) => `星紋の運+${5 * t}%、全ダメージ${M(0.5 * t)}`, eff: (P, t) => { P.luck += 0.05 * t; P.lgAll += 0.5 * t; } },
  { id: 'ch_time', name: '十分の試練', icon: 'hourglass', goal: 80, step: 25, arena: true, rule: 'ランは10分で終了する',
    rew: (t) => `ラン開始時の光子+${10 * t}体分、全ダメージ${M(0.5 * t)}`, eff: (P, t) => { P.startGold += 10 * t; P.lgAll += 0.5 * t; } },
  { id: 'ch_onelife', name: '一命の試練', icon: 'heart', goal: 100, step: 30, arena: true, rule: '最大ライフが1になる',
    rew: (t) => `ボスの制限時間+${t}秒、全ダメージ${M(0.5 * t)}`, eff: (P, t) => { P.bossTime += t; P.lgAll += 0.5 * t; } },
  { id: 'ch_rgear', name: '無作為の試練', icon: 'weapon', goal: 100, step: 30, arena: true, rule: '装備が無作為な装備に置き換わり、ボスを倒すたびに入れ替わる',
    rew: (t) => `獲得星核${M(0.3 * t)}、全ダメージ${M(0.5 * t)}`, eff: (P, t) => { P.lgCore += 0.3 * t; P.lgAll += 0.5 * t; } },
  { id: 'ch_dream', name: '夢幻の試練', icon: 'star', goal: 100, step: 30, arena: true, rule: 'ボスを倒すたび、別の宙域の特殊ルールが掛かる',
    rew: (t) => `流れ星の報酬+${10 * t}%、全ダメージ${M(0.5 * t)}`, eff: (P, t) => { P.starPower += 0.1 * t; P.lgAll += 0.5 * t; } },
  { id: 'ch_mono', name: '単色の試練', icon: 'wave', goal: 200, step: 40, rule: '最初に獲得した星紋と同じ属性の星紋しか出現しない',
    rew: (t) => `属性シナジーが強化(全ダメージ${M(2 * t)}、シナジー必要数-${Math.min(1, Math.floor(t / 5))})`, eff: (P, t) => { P.lgAll += 2 * t; if (t >= 5) P.synNeed += 1; } },
];
export const CHAL_MAP = Object.fromEntries(CHALLENGES.map((c) => [c.id, c]));
export const CHAL_MAX = 10;
export function chalGoal(c, tier) { return c.goal + c.step * tier; }
export function chalTotal(m) { let s = 0; for (const id in (m.chal || {})) s += m.chal[id]; return s; }
export function chalKinds(m) { let s = 0; for (const id in (m.chal || {})) if (m.chal[id] > 0) s++; return s; }

// ───────────────────────────── 次元炉 (次元昇華で解放) ─────────────────────────────
export const FURNACES = [
  { id: 0, name: '熱炉', icon: 'fire', color: '#ff7a4d', c0: 10, g: 4, d: (lv, e) => `全ダメージ${M(lv * e)}` },
  { id: 1, name: '金炉', icon: 'gem', color: '#ffd04d', c0: 25, g: 4, d: (lv, e) => `光子${M(lv * e)}、星核${M(0.5 * lv * e)}` },
  { id: 2, name: '律炉', icon: 'rebirth', color: '#9d7bff', c0: 60, g: 5, d: (lv, e) => `転生〜超越ポイント×${(1 + 0.1 * lv * e).toFixed(1)}` },
];
export function furnCost(f, lv) { return N.fromLog(Math.log10(f.c0) + lv * Math.log10(f.g)); }
export function furnTotal(m) { return m.furnace ? m.furnace.lv.reduce((a, b) => a + b, 0) : 0; }
/** 次元エネルギー生成量/秒 (log10) */
export function furnRateLog(P, meta) {
  if (!P.furnace) return -Infinity;
  return P.lgFurn + 0.5 * totLg1(meta, 4);
}

// ───────────────────────────── 創世の律 (創世で解放・上限なし) ─────────────────────────────
export const LAWS = [
  { id: 'law_power', name: '力の律', icon: 'sword', c0: 1, g: 2, d: (lv, m) => `全ダメージ${M(5 * lv * m)}`, eff: (P, lv, m) => { P.lgAll += 5 * lv * m; } },
  { id: 'law_wealth', name: '富の律', icon: 'gem', c0: 1, g: 2, d: (lv, m) => `光子・星核${M(5 * lv * m)}`, eff: (P, lv, m) => { P.lgGold += 5 * lv * m; P.lgCore += 5 * lv * m; } },
  { id: 'law_cycle', name: '循環の律', icon: 'rebirth', c0: 2, g: 2.5, d: (lv, m) => `転生〜次元ポイント×${fmt(1 + lv * m)}`, eff: (P, lv, m) => { for (let k = 1; k <= 4; k++) P.lgPt[k] += lg(1 + lv * m); } },
  { id: 'law_genesis', name: '創世の律', icon: 'genesis', c0: 5, g: 3, d: (lv, m) => `創世ポイント${M(lg(1.3) * lv * m)}`, eff: (P, lv, m) => { P.lgPt[5] += lg(1.3) * lv * m; } },
  { id: 'law_furnace', name: '炉の律', icon: 'fire', c0: 2, g: 2.5, d: (lv, m) => `次元炉の生成${M(2 * lv * m)}`, eff: (P, lv, m) => { P.lgFurn += 2 * lv * m; } },
  { id: 'law_depth', name: '深淵の律', icon: 'gravity', c0: 3, g: 2.5, d: (lv) => `開始深度+${100 * lv}`, eff: (P, lv) => { P.warp += 100 * lv; } },
];
export function lawCost(l, lv) { return N.fromLog(Math.log10(l.c0) + lv * Math.log10(l.g)); }

// ───────────────────────────── 図鑑 ─────────────────────────────
export const CODEX_TOTAL = CARDS.length;
export function codexCount(m) { let n = 0; for (const id in (m.codex || {})) if (m.codex[id].n > 0) n++; return n; }
/** 収集率の基準 (v3.1 で追加した星紋はボーナス扱い: 追加で既存の収集率が下がらないように) */
export const CODEX_BASE = CARDS.filter((c) => !c.v31).length;
export function codexPct(m) { return Math.min(1, codexCount(m) / CODEX_BASE); }
export function countCodexRank(m, rank) { let n = 0; for (const c of CARDS) if (m.codex && m.codex[c.id] && RARITY[c.r].rank >= rank && c.r !== 'F') n++; return n; }
/** 熟練度の星 (同じ星紋を何度も獲得すると増える) */
export function masteryStars(n) { return n >= 30 ? 3 : n >= 10 ? 2 : n >= 3 ? 1 : 0; }
export const CODEX_MILESTONES = [
  { pct: 0.1, d: '全ダメージ×2', eff: (P) => { P.lgAll += LG2; } },
  { pct: 0.25, d: '光子獲得×5、星核×2', eff: (P) => { P.lgGold += lg(5); P.lgCore += LG2; } },
  { pct: 0.4, d: '運+25%', eff: (P) => { P.luck += 0.25; } },
  { pct: 0.55, d: '全ダメージ×10、リロール+1', eff: (P) => { P.lgAll += 1; P.rerolls += 1; } },
  { pct: 0.7, d: '獲得星核×10、全ての階層ポイント×1.5', eff: (P) => { P.lgCore += 1; for (let k = 1; k <= 5; k++) P.lgPt[k] += lg(1.5); } },
  { pct: 0.85, d: '全ダメージ×100、星紋の選択肢+1', eff: (P) => { P.lgAll += 2; P.choices += 1; } },
  { pct: 1, d: '全ダメージ×1万、全ての階層ポイント×2', eff: (P) => { P.lgAll += 4; for (let k = 1; k <= 5; k++) P.lgPt[k] += LG2; } },
];

// ───────────────────────────── 集計 ─────────────────────────────
/**
 * 永続ボーナスを集計する。
 * opts.noL1: 虚無の試練 (転生スキルを無効化)
 */
export function computePerm(meta, opts = {}) {
  const P = newPerm();
  const pc = meta.life.pc || [];
  P.rar.M = (pc[2] || 0) >= 1; P.rar.D = (pc[3] || 0) >= 1; P.rar.T = (pc[4] || 0) >= 1; P.rar.G = (pc[5] || 0) >= 1;
  for (let k = 1; k <= 5; k++) {
    const Lk = meta.L[k];
    if (!Lk) continue;
    if (k === 1 && opts.noL1) continue;
    // 階層ボーナス: 累計ポイントに応じて全ダメージ上昇
    P.lgAll += LAYERS[k].passive * totLg1(meta, k);
    for (const n of SKILLS[k]) {
      const lv = Lk.sk[n.id] || 0;
      if (lv <= 0) continue;
      if (n.kind === 'rule' && Lk.off && Lk.off[n.id]) continue;
      n.eff(P, Math.min(lv, n.max), meta);
    }
  }
  // 星図 (放置報酬など永続側に効くノード)
  if (!opts.noL1) smApplyPerm(meta, P);
  // 研究・収集 (v3)
  labApplyPerm(meta, P);
  collectPerm(meta, P);
  // 試練
  for (const c of CHALLENGES) {
    const t = (meta.chal && meta.chal[c.id]) || 0;
    if (t > 0) c.eff(P, t * P.chalMul);
  }
  // 次元炉
  if (meta.furnace && P.furnace) {
    const lv = meta.furnace.lv;
    P.lgAll += lv[0] * P.furnEff[0];
    P.lgGold += lv[1] * P.furnEff[1]; P.lgCore += 0.5 * lv[1] * P.furnEff[1];
    for (let k = 1; k <= 3; k++) P.lgPt[k] += lg(1 + 0.1 * lv[2] * P.furnEff[2]);
  }
  // 創世の律・宇宙
  if (meta.laws) for (const l of LAWS) { const lv = meta.laws[l.id] || 0; if (lv > 0) l.eff(P, lv, P.lawMul); }
  if (meta.universe > 0) P.lgAll += 5 * lg(1 + meta.universe) * P.univMul;
  // 図鑑
  const pct = codexPct(meta);
  for (const ms of CODEX_MILESTONES) if (pct >= ms.pct - 1e-9) ms.eff(P);
  let stars = 0;
  for (const id in (meta.codex || {})) stars += masteryStars(meta.codex[id].n);
  P.lgAll += lg(1.05) * stars;
  P.mastery = stars;
  return P;
}
