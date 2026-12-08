// ゲームデータ定義: 星紋(カード)・シナジー・強化・星図・核・航路・ゾーン・実績
import { fmt } from './util.js';

const fmtMul = (x) => (x < 100 ? x.toFixed(2) : fmt(x));

export const TAGS = {
  fire:    { name: '焔', color: '#ff7043', icon: 'fire' },
  thunder: { name: '雷', color: '#ffe14d', icon: 'bolt' },
  frost:   { name: '氷', color: '#6fe3ff', icon: 'snow' },
  star:    { name: '星', color: '#fff0a8', icon: 'star' },
  machine: { name: '機', color: '#7dffb2', icon: 'gear' },
  wealth:  { name: '富', color: '#ffc23d', icon: 'gem' },
  combo:   { name: '連', color: '#ff6fd8', icon: 'wave' },
  void:    { name: '虚', color: '#b47bff', icon: 'eye' },
  light:   { name: '光', color: '#dff1ff', icon: 'spark' },
};
export const TAG_ORDER = ['fire', 'thunder', 'frost', 'star', 'machine', 'wealth', 'combo', 'void', 'light'];

export const RARITY = {
  C: { name: 'コモン', en: 'COMMON', color: '#b9c6da', weight: 60 },
  R: { name: 'レア', en: 'RARE', color: '#53a9ff', weight: 28 },
  E: { name: 'エピック', en: 'EPIC', color: '#c27bff', weight: 9 },
  L: { name: 'レジェンド', en: 'LEGEND', color: '#ffcc4d', weight: 2 },
};

export function baseStats() {
  return {
    tapAdd: 0, tapMul: 1, autoAdd: 0, autoMul: 1, allMul: 1,
    critChance: 0.05, critDmg: 2.0, critDmgMul: 1, critTierBonus: 0, critHalf: false,
    comboWindow: 1.4, comboPer: 0.02, comboCap: 50, comboInfinite: false, comboKeep: false,
    rushGain: 1, rushDur: 7, rushMul: 3, rushCrit: 0.3, rushGold: 1.5,
    goldAdd: 0, goldMul: 1, costMul: 1,
    bossTime: 30, lives: 3, choices: 3, rerolls: 1, luck: 0,
    goldenChance: 0.04, starRate: 1, starPower: 1,
    stageNeedMul: 1, enemyHpMul: 1, coreMul: 1,
    // 焔
    burnPct: 0, burnMax: 0, burnMul: 1, burnRate: 1, burnCrit: false, burnCarry: false, flare: false, burnTap: 0,
    // 雷
    thunderChance: 0, thunderMul: 3, thunderChains: 0, thunderCloud: 0, thunderRush: false, thunderCharge: 0, thunderOver: false,
    // 氷
    frostMax: 0, frostAmp: 0, frostRate: 1, shatterMul: 0, frostSlow: false, shatterGold: 0, frostKeep: false, frostExp: false,
    // 星
    doubleHit: 0, starRead: 0, superNovaRush: false,
    // 機
    autoCrit: false, overclock: 0, tapFromAuto: 0, massProd: 0, autoElem: false, autoCombo: false,
    // 富
    interest: 0, investor: 0, alchemy: 0,
    // 虚
    gluttony: false, autoZero: false,
    // 汎用
    overkill: 0, bigBang: 0,
  };
}

const enableBurn = (S) => { S.burnMax = Math.max(S.burnMax, 6); if (S.burnPct === 0) S.burnPct = 0.2; };
const enableThunder = (S) => { S.thunderChance = Math.max(S.thunderChance, 0.08); };
const enableFrost = (S) => { S.frostMax = Math.max(S.frostMax, 10); if (S.frostAmp === 0) S.frostAmp = 0.03; if (S.shatterMul === 0) S.shatterMul = 8; };

// ───────────────────────────── 星紋 ─────────────────────────────
// desc(lv): そのLvでの総効果を説明
export const CARDS = [
  // ── 焔 ──
  { id: 'hi_tane', name: '種火', tag: 'fire', r: 'C', max: 5,
    desc: (lv) => `タップで敵に燃焼を付与。燃焼1つにつき毎秒タップダメージの${20 + 20 * lv}%を与える。`,
    apply: (S, lv) => { enableBurn(S); S.burnPct += 0.2 * lv; } },
  { id: 'hi_ko', name: '火の粉', tag: 'fire', r: 'C', max: 5,
    desc: (lv) => `燃焼を付与可能に。燃焼ダメージ+${60 * lv}%。`,
    apply: (S, lv) => { enableBurn(S); S.burnMul *= 1 + 0.6 * lv; } },
  { id: 'hi_goka', name: '業火', tag: 'fire', r: 'R', max: 3,
    desc: (lv) => `燃焼の最大スタック+${6 * lv}。タップダメージ+${30 * lv}%。`,
    apply: (S, lv) => { enableBurn(S); S.burnMax += 6 * lv; S.tapAdd += 0.3 * lv; } },
  { id: 'hi_ensho', name: '延焼', tag: 'fire', r: 'R', max: 1,
    desc: () => `敵を倒しても燃焼スタックが次の敵へ燃え移る。燃焼ダメージ+50%。`,
    apply: (S) => { enableBurn(S); S.burnCarry = true; S.burnMul *= 1.5; } },
  { id: 'hi_kokuin', name: '烈火の刻印', tag: 'fire', r: 'E', max: 3,
    desc: (lv) => `燃焼スタック1つにつき、タップダメージ+${5 * lv}%。`,
    apply: (S, lv) => { enableBurn(S); S.burnTap += 0.05 * lv; } },
  { id: 'hi_shakunetsu', name: '灼熱核', tag: 'fire', r: 'E', max: 1,
    desc: () => `燃焼ダメージが会心するようになる。燃焼ダメージ×2。`,
    apply: (S) => { enableBurn(S); S.burnCrit = true; S.burnMul *= 2; } },
  { id: 'hi_flare', name: '太陽フレア', tag: 'fire', r: 'L', max: 1,
    desc: () => `燃焼が最大スタックの間、3秒ごとに「フレア」が発生し燃焼ダメージ×40の大爆発。`,
    apply: (S) => { enableBurn(S); S.flare = true; } },

  // ── 雷 ──
  { id: 'ra_seiden', name: '静電気', tag: 'thunder', r: 'C', max: 5,
    desc: (lv) => `タップ時${6 + 6 * lv}%の確率で落雷(タップダメージ×3以上)。`,
    apply: (S, lv) => { S.thunderChance += 0.06 + 0.06 * lv; } },
  { id: 'ra_hiraishin', name: '避雷針', tag: 'thunder', r: 'C', max: 5,
    desc: (lv) => `落雷を起こせるように。落雷ダメージ+${150 * lv}%。`,
    apply: (S, lv) => { enableThunder(S); S.thunderMul += 4.5 * lv; } },
  { id: 'ra_rensa', name: '連鎖雷', tag: 'thunder', r: 'R', max: 3,
    desc: (lv) => `落雷が追加で${lv}回連鎖する(連鎖ごとに威力80%)。`,
    apply: (S, lv) => { enableThunder(S); S.thunderChains += lv; } },
  { id: 'ra_raiun', name: '雷雲', tag: 'thunder', r: 'R', max: 3,
    desc: (lv) => `${[2, 1.2, 0.7][lv - 1]}秒ごとに自動で落雷が発生する。`,
    apply: (S, lv) => { enableThunder(S); S.thunderCloud = [2, 1.2, 0.7][lv - 1]; } },
  { id: 'ra_tsuchi', name: '雷神の槌', tag: 'thunder', r: 'E', max: 1,
    desc: () => `落雷ダメージ×2.5。落雷が会心するとラッシュゲージ+3。`,
    apply: (S) => { enableThunder(S); S.thunderMul *= 2.5; S.thunderRush = true; } },
  { id: 'ra_chikuden', name: '蓄電', tag: 'thunder', r: 'E', max: 3,
    desc: (lv) => `落雷しなかったタップ1回ごとに、次の落雷ダメージ+${40 * lv}%(最大30回分)。`,
    apply: (S, lv) => { enableThunder(S); S.thunderCharge += 0.4 * lv; } },
  { id: 'ra_tenrai', name: '天雷', tag: 'thunder', r: 'L', max: 1,
    desc: () => `落雷確率+30%。100%を超えた確率は連鎖数に変換。落雷ダメージ×3。`,
    apply: (S) => { S.thunderChance += 0.3; S.thunderOver = true; S.thunderMul *= 3; } },

  // ── 氷 ──
  { id: 'hy_shimo', name: '霜の指先', tag: 'frost', r: 'C', max: 5,
    desc: (lv) => `タップで凍気を付与。凍気1つにつき被ダメージ+${3 + 2 * lv}%。上限で「粉砕」の大ダメージ。`,
    apply: (S, lv) => { enableFrost(S); S.frostAmp += 0.02 * lv; } },
  { id: 'hy_tsurara', name: '氷柱', tag: 'frost', r: 'C', max: 5,
    desc: (lv) => `凍気を付与可能に。粉砕ダメージ+${120 * lv}%。`,
    apply: (S, lv) => { enableFrost(S); S.shatterMul *= 1 + 1.2 * lv; } },
  { id: 'hy_eikyu', name: '永久凍土', tag: 'frost', r: 'R', max: 3,
    desc: (lv) => `凍気の最大スタック+${5 * lv}(粉砕の威力も上昇)。`,
    apply: (S, lv) => { enableFrost(S); S.frostMax += 5 * lv; } },
  { id: 'hy_kogoe', name: '凍える時', tag: 'frost', r: 'R', max: 1,
    desc: () => `凍気が5以上の間、ボスの制限時間の進みが半分になる。`,
    apply: (S) => { enableFrost(S); S.frostSlow = true; } },
  { id: 'hy_bakusan', name: '氷晶爆散', tag: 'frost', r: 'E', max: 1,
    desc: () => `粉砕するたびに光子を獲得(敵報酬×1)。粉砕ダメージ×2。`,
    apply: (S) => { enableFrost(S); S.shatterGold = 1; S.shatterMul *= 2; } },
  { id: 'hy_zero', name: '絶対零度', tag: 'frost', r: 'E', max: 1,
    desc: () => `粉砕後も凍気が半分残る。被ダメージ増加+2%/スタック。`,
    apply: (S) => { enableFrost(S); S.frostKeep = true; S.frostAmp += 0.02; } },
  { id: 'hy_hyogaki', name: '氷河期', tag: 'frost', r: 'L', max: 1,
    desc: () => `凍気による被ダメージ増加が「乗算」になる。凍気が溜まるほど指数的に脆くなる。`,
    apply: (S) => { enableFrost(S); S.frostExp = true; } },

  // ── 星 ──
  { id: 'ho_matataki', name: '星の瞬き', tag: 'star', r: 'C', max: 5,
    desc: (lv) => `会心率+${7 * lv}%。`,
    apply: (S, lv) => { S.critChance += 0.07 * lv; } },
  { id: 'ho_ryusei', name: '流星の刃', tag: 'star', r: 'C', max: 5,
    desc: (lv) => `会心倍率+${(0.6 * lv).toFixed(1)}。`,
    apply: (S, lv) => { S.critDmg += 0.6 * lv; } },
  { id: 'ho_futago', name: '双子星', tag: 'star', r: 'R', max: 3,
    desc: (lv) => `タップ時${25 * lv}%の確率でもう一撃。`,
    apply: (S, lv) => { S.doubleHit += 0.25 * lv; } },
  { id: 'ho_hoshiyomi', name: '星読み', tag: 'star', r: 'R', max: 3,
    desc: (lv) => `会心しなかったタップごとに会心率+${5 * lv}%(会心でリセット)。`,
    apply: (S, lv) => { S.starRead += 0.05 * lv; } },
  { id: 'ho_chosinsei', name: '超新星', tag: 'star', r: 'E', max: 1,
    desc: () => `会心率+25%。超会心以上でラッシュゲージ+4。`,
    apply: (S) => { S.critChance += 0.25; S.superNovaRush = true; } },
  { id: 'ho_seiza', name: '星座の加護', tag: 'star', r: 'E', max: 2,
    desc: (lv) => `会心倍率×${(1.5 ** lv).toFixed(2)}。`,
    apply: (S, lv) => { S.critDmgMul *= 1.5 ** lv; } },
  { id: 'ho_kami', name: '神の一撃', tag: 'star', r: 'L', max: 1,
    desc: () => `会心が発生すると、会心段階がさらに1つ上がる。`,
    apply: (S) => { S.critTierBonus += 1; } },

  // ── 機 ──
  { id: 'ki_eisei', name: '追加衛星', tag: 'machine', r: 'C', max: 5,
    desc: (lv) => `衛星DPS+${80 * lv}%。`,
    apply: (S, lv) => { S.autoAdd += 0.8 * lv; } },
  { id: 'ki_overclock', name: 'オーバークロック', tag: 'machine', r: 'C', max: 5,
    desc: (lv) => `タップするたび衛星DPS+3%(最大+${40 * lv}%、2秒持続)。`,
    apply: (S, lv) => { S.overclock += 0.4 * lv; } },
  { id: 'ki_shoujun', name: '照準補正', tag: 'machine', r: 'R', max: 1,
    desc: () => `衛星の攻撃が会心するようになる。衛星DPS+60%。`,
    apply: (S) => { S.autoCrit = true; S.autoAdd += 0.6; } },
  { id: 'ki_kyoushin', name: '共振回路', tag: 'machine', r: 'R', max: 3,
    desc: (lv) => `衛星DPSの${15 * lv}%をタップダメージに加算。`,
    apply: (S, lv) => { S.tapFromAuto += 0.15 * lv; } },
  { id: 'ki_ryousan', name: '量産ライン', tag: 'machine', r: 'E', max: 1,
    desc: () => `ステージを突破するたびに衛星DPS+4%(累積)。`,
    apply: (S) => { S.massProd = 0.04; } },
  { id: 'ki_jiritsu', name: '自律砲台', tag: 'machine', r: 'E', max: 1,
    desc: () => `衛星の攻撃が燃焼・凍気を付与し、確率で落雷を起こす(各効果の星紋が必要)。衛星DPS×1.5。`,
    apply: (S) => { S.autoElem = true; S.autoMul *= 1.5; } },
  { id: 'ki_eikyu', name: '永久機関', tag: 'machine', r: 'L', max: 1,
    desc: () => `衛星DPS×3。衛星の攻撃でもコンボが途切れない。`,
    apply: (S) => { S.autoMul *= 3; S.autoCombo = true; } },

  // ── 富 ──
  { id: 'to_hiroi', name: '拾い屋', tag: 'wealth', r: 'C', max: 5,
    desc: (lv) => `光子獲得+${50 * lv}%。`,
    apply: (S, lv) => { S.goldAdd += 0.5 * lv; } },
  { id: 'to_negiri', name: '値切り', tag: 'wealth', r: 'C', max: 5,
    desc: (lv) => `強化コスト-${Math.round((1 - 0.92 ** lv) * 100)}%。`,
    apply: (S, lv) => { S.costMul *= 0.92 ** lv; } },
  { id: 'to_risoku', name: '利息', tag: 'wealth', r: 'R', max: 3,
    desc: (lv) => `ステージ突破ごとに所持光子の${4 * lv}%を獲得(上限あり)。`,
    apply: (S, lv) => { S.interest += 0.04 * lv; } },
  { id: 'to_ougon', name: '黄金の導き', tag: 'wealth', r: 'R', max: 3,
    desc: (lv) => `黄金の虚晶(光子×10)の出現率+${5 * lv}%。`,
    apply: (S, lv) => { S.goldenChance += 0.05 * lv; } },
  { id: 'to_toushika', name: '投資家', tag: 'wealth', r: 'E', max: 2,
    desc: (lv) => `強化Lvの合計1につき全ダメージ+${(0.4 * lv).toFixed(1)}%。`,
    apply: (S, lv) => { S.investor += 0.004 * lv; } },
  { id: 'to_renkin', name: '錬金術', tag: 'wealth', r: 'E', max: 1,
    desc: () => `会心するたび、敵報酬の4%×会心段階の光子を獲得。`,
    apply: (S) => { S.alchemy = 0.04; } },
  { id: 'to_midas', name: 'ミダスの手', tag: 'wealth', r: 'L', max: 1,
    desc: () => `光子獲得×3。黄金の虚晶の出現率+8%。`,
    apply: (S) => { S.goldMul *= 3; S.goldenChance += 0.08; } },

  // ── 連 ──
  { id: 're_rhythm', name: 'リズム', tag: 'combo', r: 'C', max: 5,
    desc: (lv) => `コンボ猶予+${(0.3 * lv).toFixed(1)}秒。コンボ上限+${15 * lv}。`,
    apply: (S, lv) => { S.comboWindow += 0.3 * lv; S.comboCap += 15 * lv; } },
  { id: 're_rendan', name: '連打の心得', tag: 'combo', r: 'C', max: 5,
    desc: (lv) => `コンボ1につきダメージ+${(1 * lv).toFixed(0)}%追加。`,
    apply: (S, lv) => { S.comboPer += 0.01 * lv; } },
  { id: 're_nekkyo', name: '熱狂', tag: 'combo', r: 'R', max: 3,
    desc: (lv) => `ラッシュゲージ上昇+${50 * lv}%。`,
    apply: (S, lv) => { S.rushGain += 0.5 * lv; } },
  { id: 're_encho', name: 'ラッシュ延長', tag: 'combo', r: 'R', max: 3,
    desc: (lv) => `ラッシュ時間+${3 * lv}秒。`,
    apply: (S, lv) => { S.rushDur += 3 * lv; } },
  { id: 're_high', name: 'ハイテンション', tag: 'combo', r: 'E', max: 2,
    desc: (lv) => `ラッシュ中のダメージ倍率+${4 * lv}。`,
    apply: (S, lv) => { S.rushMul += 4 * lv; } },
  { id: 're_omoi', name: '途切れぬ想い', tag: 'combo', r: 'E', max: 1,
    desc: () => `コンボが途切れても半分残る。コンボ上限+40。`,
    apply: (S) => { S.comboKeep = true; S.comboCap += 40; } },
  { id: 're_mugen', name: '無限連鎖', tag: 'combo', r: 'L', max: 1,
    desc: () => `コンボ上限が無くなる(上限超過分の効果は半分)。コンボ猶予+0.5秒。`,
    apply: (S) => { S.comboInfinite = true; S.comboWindow += 0.5; } },

  // ── 虚 (代償付き) ──
  { id: 'ko_keiyaku', name: '虚の契約', tag: 'void', r: 'R', max: 1, curse: true,
    desc: () => `全ダメージ×2。代償: ボスの制限時間-25%。`,
    apply: (S) => { S.allMul *= 2; S.bossTimeMul = (S.bossTimeMul || 1) * 0.75; } },
  { id: 'ko_chi', name: '血の盟約', tag: 'void', r: 'R', max: 1, curse: true,
    desc: () => `全ダメージ×2.2。代償: 最大ライフ-1(最低1)。`,
    apply: (S) => { S.allMul *= 2.2; S.lives -= 1; } },
  { id: 'ko_boshoku', name: '暴食', tag: 'void', r: 'E', max: 1, curse: true,
    desc: () => `敵を倒すたびに全ダメージ+1%(累積・上限なし)。代償: 敵HP+40%。`,
    apply: (S) => { S.gluttony = true; S.enemyHpMul *= 1.4; } },
  { id: 'ko_shodo', name: '虚無の衝動', tag: 'void', r: 'E', max: 1, curse: true,
    desc: () => `タップダメージ×5。代償: 衛星が停止する。`,
    apply: (S) => { S.tapMul *= 5; S.autoZero = true; } },
  { id: 'ko_manazashi', name: '深淵の眼差し', tag: 'void', r: 'E', max: 1, curse: true,
    desc: () => `会心倍率×2.5。代償: 会心率が半分になる。`,
    apply: (S) => { S.critDmgMul *= 2.5; S.critHalf = true; } },
  { id: 'ko_tokui', name: '特異点', tag: 'void', r: 'L', max: 1, curse: true,
    desc: () => `全ダメージ×4。代償: 光子獲得-50%。`,
    apply: (S) => { S.allMul *= 4; S.goldMul *= 0.5; } },

  // ── 光 (汎用) ──
  { id: 'hk_kenma', name: '光の研磨', tag: 'light', r: 'C', max: 5,
    desc: (lv) => `タップダメージ+${70 * lv}%。`,
    apply: (S, lv) => { S.tapAdd += 0.7 * lv; } },
  { id: 'hk_suna', name: '時の砂', tag: 'light', r: 'C', max: 3,
    desc: (lv) => `ボスの制限時間+${4 * lv}秒。`,
    apply: (S, lv) => { S.bossTime += 4 * lv; } },
  { id: 'hk_fukutsu', name: '不屈の灯', tag: 'light', r: 'R', max: 2,
    desc: (lv) => `最大ライフ+${lv}。獲得時にライフを1回復。`,
    apply: (S, lv) => { S.lives += lv; }, onPick: (g) => { g.healLife(1); } },
  { id: 'hk_yojo', name: '余剰エネルギー', tag: 'light', r: 'R', max: 1,
    desc: () => `オーバーキルしたダメージを次の敵に与える。全ダメージ×1.2。`,
    apply: (S) => { S.overkill = 1; S.allMul *= 1.2; } },
  { id: 'hk_kiseki', name: '奇跡の星', tag: 'light', r: 'R', max: 3,
    desc: (lv) => `流れ星の出現率+${60 * lv}%、報酬+${30 * lv}%。`,
    apply: (S, lv) => { S.starRate += 0.6 * lv; S.starPower += 0.3 * lv; } },
  { id: 'hk_lens', name: '収束レンズ', tag: 'light', r: 'E', max: 3,
    desc: (lv) => `全ダメージ×${(1.5 ** lv).toFixed(2)}。`,
    apply: (S, lv) => { S.allMul *= 1.5 ** lv; } },
  { id: 'hk_bigbang', name: 'ビッグバン', tag: 'light', r: 'L', max: 1,
    desc: () => `ボス出現時、ボスの最大HPの30%を即座に削る。全ダメージ×1.5。`,
    apply: (S) => { S.bigBang = 0.3; S.allMul *= 1.5; } },
];
export const CARD_MAP = Object.fromEntries(CARDS.map((c) => [c.id, c]));

// ───────────────────────────── シナジー ─────────────────────────────
export const SYNERGY = {
  fire: [
    { n: 2, desc: '燃焼ダメージ+80%', apply: (S) => { S.burnMul *= 1.8; } },
    { n: 4, desc: '燃焼の最大スタック+10、タップ+50%', apply: (S) => { S.burnMax += 10; S.tapAdd += 0.5; } },
    { n: 6, desc: '燃焼ダメージ×3、燃焼が2倍速で溜まる', apply: (S) => { S.burnMul *= 3; S.burnRate = 2; } },
  ],
  thunder: [
    { n: 2, desc: '落雷確率+10%', apply: (S) => { S.thunderChance += 0.1; } },
    { n: 4, desc: '落雷の連鎖+2', apply: (S) => { S.thunderChains += 2; } },
    { n: 6, desc: '落雷ダメージ×3', apply: (S) => { S.thunderMul *= 3; } },
  ],
  frost: [
    { n: 2, desc: '凍気の最大スタック+5', apply: (S) => { S.frostMax += 5; } },
    { n: 4, desc: '粉砕ダメージ×3', apply: (S) => { S.shatterMul *= 3; } },
    { n: 6, desc: '凍気が2倍速で溜まり、被ダメージ増加×2', apply: (S) => { S.frostRate = 2; S.frostAmp *= 2; } },
  ],
  star: [
    { n: 2, desc: '会心率+15%', apply: (S) => { S.critChance += 0.15; } },
    { n: 4, desc: '会心倍率+1.5', apply: (S) => { S.critDmg += 1.5; } },
    { n: 6, desc: '会心率+80%(超会心へ届く)', apply: (S) => { S.critChance += 0.8; } },
  ],
  machine: [
    { n: 2, desc: '衛星DPS+100%', apply: (S) => { S.autoAdd += 1; } },
    { n: 4, desc: '衛星DPS×2.5', apply: (S) => { S.autoMul *= 2.5; } },
    { n: 6, desc: '衛星DPS×3', apply: (S) => { S.autoMul *= 3; } },
  ],
  wealth: [
    { n: 2, desc: '光子獲得+80%', apply: (S) => { S.goldAdd += 0.8; } },
    { n: 4, desc: '強化コスト-20%', apply: (S) => { S.costMul *= 0.8; } },
    { n: 6, desc: '光子獲得×2、全ダメージ×2', apply: (S) => { S.goldMul *= 2; S.allMul *= 2; } },
  ],
  combo: [
    { n: 2, desc: 'コンボ上限+30', apply: (S) => { S.comboCap += 30; } },
    { n: 4, desc: 'ラッシュ倍率+3', apply: (S) => { S.rushMul += 3; } },
    { n: 6, desc: 'コンボの効果×2', apply: (S) => { S.comboPer *= 2; } },
  ],
  void: [
    { n: 2, desc: '全ダメージ×1.3', apply: (S) => { S.allMul *= 1.3; } },
    { n: 4, desc: '全ダメージ×1.6', apply: (S) => { S.allMul *= 1.6; } },
    { n: 6, desc: '全ダメージ×2.5', apply: (S) => { S.allMul *= 2.5; } },
  ],
  light: [
    { n: 2, desc: 'タップダメージ+80%', apply: (S) => { S.tapAdd += 0.8; } },
    { n: 4, desc: '全ダメージ×1.8', apply: (S) => { S.allMul *= 1.8; } },
    { n: 6, desc: '全ダメージ×2.5', apply: (S) => { S.allMul *= 2.5; } },
  ],
};

// ───────────────────────────── ラン内強化 (光子) ─────────────────────────────
export const UPGRADES = [
  { id: 'tap', name: '光撃', icon: 'tap', desc: 'タップダメージ', start: 1,
    cost0: 5, growth: 1.16, max: Infinity, step: 10, stepMul: 2 },
  { id: 'auto', name: '衛星', icon: 'orbit', desc: '毎秒の自動ダメージ', start: 0,
    cost0: 40, growth: 1.165, max: Infinity, step: 10, stepMul: 2 },
  { id: 'crit', name: '集光', icon: 'crit', desc: '会心率+1% / 会心倍率+0.1', start: 0,
    cost0: 150, growth: 1.85, max: 30 },
  { id: 'combo', name: '共鳴', icon: 'combo', desc: 'コンボ上限+2', start: 0,
    cost0: 250, growth: 1.85, max: 30 },
  { id: 'gain', name: '収光', icon: 'gain', desc: '光子獲得+15%', start: 0,
    cost0: 400, growth: 1.95, max: 50 },
];
export const UPGRADE_MAP = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

// ───────────────────────────── 星図 (永続強化) ─────────────────────────────
export const META = [
  { id: 'm_tap', name: '原初の光', icon: 'tap', max: 200, base: 4, growth: 1.22,
    desc: (lv) => `タップダメージ×${(1 + 0.3 * lv).toFixed(1)}`,
    apply: (S, lv) => { S.tapMul *= 1 + 0.3 * lv; } },
  { id: 'm_auto', name: '衛星の記憶', icon: 'orbit', max: 200, base: 4, growth: 1.22,
    desc: (lv) => `衛星DPS×${(1 + 0.3 * lv).toFixed(1)}`,
    apply: (S, lv) => { S.autoMul *= 1 + 0.3 * lv; } },
  { id: 'm_gold', name: '光子の泉', icon: 'gain', max: 200, base: 6, growth: 1.24,
    desc: (lv) => `光子獲得×${(1 + 0.25 * lv).toFixed(2)}`,
    apply: (S, lv) => { S.goldMul *= 1 + 0.25 * lv; } },
  { id: 'm_crit', name: '会心の才', icon: 'crit', max: 25, base: 10, growth: 1.3,
    desc: (lv) => `会心率+${lv}%`,
    apply: (S, lv) => { S.critChance += 0.01 * lv; } },
  { id: 'm_critdmg', name: '会心の極意', icon: 'star', max: 50, base: 10, growth: 1.28,
    desc: (lv) => `会心倍率+${(0.1 * lv).toFixed(1)}`,
    apply: (S, lv) => { S.critDmg += 0.1 * lv; } },
  { id: 'm_life', name: '灯火の加護', icon: 'heart', max: 2, base: 80, growth: 4,
    desc: (lv) => `最大ライフ+${lv}`,
    apply: (S, lv) => { S.lives += lv; } },
  { id: 'm_time', name: '時の砂', icon: 'clock', max: 15, base: 15, growth: 1.45,
    desc: (lv) => `ボスの制限時間+${lv}秒`,
    apply: (S, lv) => { S.bossTime += lv; } },
  { id: 'm_reroll', name: '運命の書き換え', icon: 'reroll', max: 5, base: 40, growth: 2.2,
    desc: (lv) => `星紋のリロール回数+${lv}`,
    apply: (S, lv) => { S.rerolls += lv; } },
  { id: 'm_luck', name: '星の導き', icon: 'luck', max: 10, base: 30, growth: 1.7,
    desc: (lv) => `レア以上の星紋が出やすくなる (+${lv * 12}%)`,
    apply: (S, lv) => { S.luck += 0.12 * lv; } },
  { id: 'm_rush', name: '昂揚の記憶', icon: 'rush', max: 10, base: 25, growth: 1.6,
    desc: (lv) => `ラッシュ時間+${(0.6 * lv).toFixed(1)}秒、倍率+${(0.3 * lv).toFixed(1)}`,
    apply: (S, lv) => { S.rushDur += 0.6 * lv; S.rushMul += 0.3 * lv; } },
  { id: 'm_star', name: '流星の加護', icon: 'shoot', max: 10, base: 20, growth: 1.6,
    desc: (lv) => `流れ星の出現率+${15 * lv}%、報酬+${25 * lv}%`,
    apply: (S, lv) => { S.starRate += 0.15 * lv; S.starPower += 0.25 * lv; } },
  { id: 'm_head', name: '先行投資', icon: 'boost', max: 10, base: 30, growth: 1.75,
    desc: (lv) => `開始時に光撃と衛星のLv+${5 * lv}`,
    apply: () => {} },
  { id: 'm_corebonus', name: '星核共鳴', icon: 'core', max: 100, base: 40, growth: 1.3, req: 20,
    desc: (lv) => `獲得星核+${15 * lv}%`,
    apply: () => {} },
  { id: 'm_first', name: '始まりの星紋', icon: 'card', max: 2, base: 150, growth: 4, req: 25,
    desc: (lv) => `ラン開始時に星紋を${lv}枚選べる`,
    apply: () => {} },
  { id: 'm_power', name: '星の重力', icon: 'gravity', max: 2000, base: 50, growth: 1.2, req: 40,
    desc: (lv) => `全ダメージ×${fmtMul(1.15 ** lv)} (1Lvごとに×1.15)`,
    apply: (S, lv) => { S.allMul *= 1.15 ** lv; } },
  { id: 'm_choice', name: '選択の眼', icon: 'eye', max: 1, base: 1500, growth: 1, req: 50,
    desc: (lv) => `星紋の選択肢+${lv}`,
    apply: (S, lv) => { S.choices += lv; } },
];
export const META_MAP = Object.fromEntries(META.map((m) => [m.id, m]));

// ───────────────────────────── 核 (キャラクター) ─────────────────────────────
export const CORES = [
  { id: 'white', name: '白灯の核', color: '#dff1ff', color2: '#7cc8ff', req: 0,
    desc: '均整の取れた始まりの核。あらゆる星紋に適応する。', start: {}, bias: null },
  { id: 'flame', name: '紅蓮の核', color: '#ffb199', color2: '#ff5a2a', req: 15,
    desc: '「種火」Lv2を宿して開始。焔の星紋が現れやすい。', start: { hi_tane: 2 }, bias: 'fire' },
  { id: 'thunder', name: '蒼雷の核', color: '#fff6b0', color2: '#ffd400', req: 25,
    desc: '「静電気」Lv2を宿して開始。雷の星紋が現れやすい。', start: { ra_seiden: 2 }, bias: 'thunder' },
  { id: 'frost', name: '氷晶の核', color: '#d8fbff', color2: '#3fd6ff', req: 35,
    desc: '「霜の指先」Lv2を宿して開始。氷の星紋が現れやすい。', start: { hy_shimo: 2 }, bias: 'frost' },
  { id: 'machine', name: '機巧の核', color: '#c9ffe0', color2: '#2dff8a', req: 45,
    desc: '「追加衛星」Lv2・衛星Lv10で開始。タップは弱いが衛星が強力。', start: { ki_eisei: 2 }, up: { auto: 10 }, tapMul: 0.6, bias: 'machine' },
  { id: 'gold', name: '黄金の核', color: '#fff0c2', color2: '#ffb300', req: 60,
    desc: '「拾い屋」Lv2を宿して開始。富の星紋が現れやすい。', start: { to_hiroi: 2 }, bias: 'wealth' },
  { id: 'star', name: '星詠みの核', color: '#fff7dc', color2: '#ffe066', req: 75,
    desc: '「星の瞬き」Lv2を宿して開始。星の星紋が現れやすい。', start: { ho_matataki: 2 }, bias: 'star' },
  { id: 'void', name: '虚無の核', color: '#e7d4ff', color2: '#8a3dff', req: 100,
    desc: '「血の盟約」を宿して開始。虚の星紋が頻出し、獲得星核+50%。', start: { ko_chi: 1 }, bias: 'void', coreMul: 1.5 },
];
export const CORE_MAP = Object.fromEntries(CORES.map((c) => [c.id, c]));

// ───────────────────────────── 航路 (ゾーン修飾) ─────────────────────────────
export const ROUTES = [
  { id: 'calm', name: '静穏の航路', icon: 'heart', color: '#8fd3ff',
    desc: 'ライフを1回復する。次のゾーンは穏やか。', hp: 1, gold: 1, onPick: (g) => g.healLife(1) },
  { id: 'rich', name: '黄金の航路', icon: 'gem', color: '#ffcf4d',
    desc: '光子獲得×2.5。代わりに敵HP×1.6。', hp: 1.6, gold: 2.5 },
  { id: 'trial', name: '試練の航路', icon: 'sword', color: '#ff6b6b',
    desc: '敵HP×2。次のボスの星紋はエピック以上が確定。', hp: 2, gold: 1.3, rare: true },
  { id: 'storm', name: '流星の航路', icon: 'shoot', color: '#c3a6ff',
    desc: '流れ星が5倍出現する。敵HP×1.3。', hp: 1.3, gold: 1, star: 5 },
  { id: 'swift', name: '疾風の航路', icon: 'wind', color: '#7dffc8',
    desc: '各ステージの敵数が半分になる。ボス制限時間-5秒。', hp: 1, gold: 1.2, need: 0.5, bossTime: -5 },
  { id: 'abyss', name: '深淵の航路', icon: 'core', color: '#b47bff',
    desc: '敵HP×1.8。このランの獲得星核+20%。', hp: 1.8, gold: 1.2, onPick: (g) => { g.run.coreBonus += 0.2; } },
  { id: 'forge', name: '鍛錬の航路', icon: 'tap', color: '#ffa860',
    desc: '強化コスト-35%。敵HP×1.4。', hp: 1.4, gold: 1, cost: 0.65 },
  { id: 'fever', name: '熱狂の航路', icon: 'rush', color: '#ff6fd8',
    desc: 'ラッシュゲージ上昇×2.5、ラッシュ倍率+2。敵HP×1.3。', hp: 1.3, gold: 1, rush: 2.5 },
  { id: 'gift', name: '星紋の航路', icon: 'card', color: '#ffe9a8',
    desc: '今すぐ星紋を1枚獲得。敵HP×1.5。', hp: 1.5, gold: 1.1, onPick: (g) => g.queueCard('route') },
];
export const ROUTE_MAP = Object.fromEntries(ROUTES.map((r) => [r.id, r]));

// ───────────────────────────── ゾーン ─────────────────────────────
export const ZONES = [
  { name: '星雲の浅瀬', hue: 205, hue2: 260, boss: '星喰いのクラゲ',
    enemies: ['ネビュラ・ポリプ', '蒼晶の芽', '星屑スライム', '漂う虚晶'] },
  { name: '琥珀の回廊', hue: 32, hue2: 8, boss: '琥珀の大蛇',
    enemies: ['琥珀の甲虫', '樹脂の番人', '夕焼けの欠片', '琥珀ゴーレム'] },
  { name: '翠玉の森', hue: 145, hue2: 185, boss: '翠晶の古樹',
    enemies: ['翠玉の胞子', '苔むす晶獣', '森の眼', '蔦の虚晶'] },
  { name: '紅蓮の炉', hue: 355, hue2: 20, boss: '紅蓮の鍛冶神',
    enemies: ['溶鉱の欠片', '火喰い蜥蜴', '紅の晶殻', '炉心の亡霊'] },
  { name: '紫晶の深淵', hue: 275, hue2: 320, boss: '紫晶の魔眼',
    enemies: ['深淵の触手', '紫晶の蝶', '囁く結晶', '虚ろな仮面'] },
  { name: '白銀の氷河', hue: 190, hue2: 215, boss: '白銀の巨像',
    enemies: ['氷河の眠り子', '白銀の狼', '霜の精', '凍てつく柱'] },
  { name: '黄金の砂海', hue: 46, hue2: 28, boss: '黄金の獅子王',
    enemies: ['砂金の蟲', '蜃気楼', '黄金の守護像', '砂海の鯨'] },
  { name: '虚空の果て', hue: 300, hue2: 240, boss: '虚空の王',
    enemies: ['虚の残響', '無貌の影', '終焉の欠片', '星喰い'] },
];
const ROMAN = ['', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ', 'Ⅷ', 'Ⅸ', 'Ⅹ'];
export function zoneOf(depth) {
  const zi = Math.floor((depth - 1) / 10);
  const base = ZONES[zi % ZONES.length];
  const cycle = Math.floor(zi / ZONES.length);
  return {
    index: zi, cycle,
    name: cycle > 0 ? `${base.name}・${ROMAN[Math.min(cycle, 9)]}` : base.name,
    hue: (base.hue + cycle * 23) % 360, hue2: (base.hue2 + cycle * 23) % 360,
    boss: base.boss, enemies: base.enemies, baseIndex: zi % ZONES.length,
  };
}

// ───────────────────────────── 実績 ─────────────────────────────
const L = (m) => m.life;
export const ACHIEVEMENTS = [
  { id: 'd10', name: '最初の一歩', desc: '深度10に到達', reward: 10, check: (m) => m.best >= 10 },
  { id: 'd25', name: '深みへ', desc: '深度25に到達', reward: 30, check: (m) => m.best >= 25 },
  { id: 'd50', name: '深淵を覗く者', desc: '深度50に到達', reward: 120, check: (m) => m.best >= 50 },
  { id: 'd75', name: '光の航海者', desc: '深度75に到達', reward: 400, check: (m) => m.best >= 75 },
  { id: 'd100', name: '百層踏破', desc: '深度100に到達', reward: 1500, check: (m) => m.best >= 100 },
  { id: 'd150', name: '星海の覇者', desc: '深度150に到達', reward: 8000, check: (m) => m.best >= 150 },
  { id: 'd200', name: '虚空を越えて', desc: '深度200に到達', reward: 50000, check: (m) => m.best >= 200 },
  { id: 'd300', name: '無量の果て', desc: '深度300に到達', reward: 1e6, check: (m) => m.best >= 300 },
  { id: 'h_man', name: '万の閃光', desc: '1撃で1万ダメージ', reward: 5, check: (m) => L(m).maxHit >= 1e4 },
  { id: 'h_oku', name: '億の閃光', desc: '1撃で1億ダメージ', reward: 20, check: (m) => L(m).maxHit >= 1e8 },
  { id: 'h_cho', name: '兆の閃光', desc: '1撃で1兆ダメージ', reward: 60, check: (m) => L(m).maxHit >= 1e12 },
  { id: 'h_kei', name: '京の閃光', desc: '1撃で1京ダメージ', reward: 200, check: (m) => L(m).maxHit >= 1e16 },
  { id: 'h_gai', name: '垓の閃光', desc: '1撃で1垓ダメージ', reward: 600, check: (m) => L(m).maxHit >= 1e20 },
  { id: 'h_ko', name: '溝の閃光', desc: '1撃で1溝ダメージ', reward: 3000, check: (m) => L(m).maxHit >= 1e32 },
  { id: 'h_goku', name: '極の閃光', desc: '1撃で1極ダメージ', reward: 2e4, check: (m) => L(m).maxHit >= 1e48 },
  { id: 'h_fuka', name: '不可思議', desc: '1撃で1不可思議ダメージ', reward: 2e5, check: (m) => L(m).maxHit >= 1e64 },
  { id: 'h_muryo', name: '無量大数', desc: '1撃で1無量大数ダメージ', reward: 1e6, check: (m) => L(m).maxHit >= 1e68 },
  { id: 'c50', name: 'リズムに乗って', desc: '最大コンボ50', reward: 5, check: (m) => L(m).maxCombo >= 50 },
  { id: 'c200', name: '止まらない指先', desc: '最大コンボ200', reward: 25, check: (m) => L(m).maxCombo >= 200 },
  { id: 'c500', name: '連撃の極み', desc: '最大コンボ500', reward: 100, check: (m) => L(m).maxCombo >= 500 },
  { id: 'c1000', name: '千手', desc: '最大コンボ1000', reward: 400, check: (m) => L(m).maxCombo >= 1000 },
  { id: 't2', name: '超会心', desc: '超会心を発生させる', reward: 10, check: (m) => L(m).maxTier >= 2 },
  { id: 't3', name: '極会心', desc: '極会心を発生させる', reward: 50, check: (m) => L(m).maxTier >= 3 },
  { id: 't4', name: '神会心', desc: '神会心を発生させる', reward: 300, check: (m) => L(m).maxTier >= 4 },
  { id: 't5', name: '天元突破', desc: '天元突破(会心5段階)を発生させる', reward: 2000, check: (m) => L(m).maxTier >= 5 },
  { id: 'leg', name: '伝説との邂逅', desc: 'レジェンドの星紋を獲得', reward: 30, check: (m) => L(m).legendary >= 1 },
  { id: 'syn3', name: '完全共鳴', desc: 'いずれかのシナジーを最終段階にする', reward: 80, check: (m) => L(m).synMax >= 3 },
  { id: 'star10', name: '願い星', desc: '流れ星を10個捕まえる', reward: 20, check: (m) => L(m).stars >= 10 },
  { id: 'star100', name: '星の収集家', desc: '流れ星を100個捕まえる', reward: 200, check: (m) => L(m).stars >= 100 },
  { id: 'gold20', name: '黄金狩り', desc: '黄金の虚晶を20体倒す', reward: 30, check: (m) => L(m).golden >= 20 },
  { id: 'k1000', name: '千の破片', desc: '累計1000体を撃破', reward: 20, check: (m) => L(m).kills >= 1000 },
  { id: 'k10000', name: '万の破片', desc: '累計10000体を撃破', reward: 200, check: (m) => L(m).kills >= 10000 },
  { id: 'b10', name: '虚晶狩り', desc: 'ボスを累計10体撃破', reward: 30, check: (m) => L(m).bossKills >= 10 },
  { id: 'b100', name: '虚晶の天敵', desc: 'ボスを累計100体撃破', reward: 500, check: (m) => L(m).bossKills >= 100 },
  { id: 'r5', name: '再び灯る', desc: 'ランを5回終える', reward: 15, check: (m) => L(m).runs >= 5 },
  { id: 'r30', name: '輪廻の光', desc: 'ランを30回終える', reward: 150, check: (m) => L(m).runs >= 30 },
  { id: 'cores', name: '万象の核', desc: '全ての核を解放する', reward: 5000, check: (m) => m.best >= 100 },
];

export const TIER_NAMES = ['', '会心', '超会心', '極会心', '神会心', '天元突破', '無量会心', '無量会心', '無量会心'];
export const TIER_COLORS = ['#ffffff', '#ffe14d', '#ff9a2e', '#ff3d7f', '#c06bff', '#4df0ff', '#ffffff', '#ffffff', '#ffffff'];
