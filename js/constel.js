// 星図 (星核で永続強化する、中心から放射状に広がるノード型ボード)
// 旧版の星図の項目 (m_tap など) は同じ ID のまま配置しているので、既存セーブのLvはそのまま有効。
import { N } from './big.js';
import { META_MAP } from './data.js';
import { fmtMulLog } from './util.js';
import { sysOn } from './unlock.js';

const lg = Math.log10;
const M = (l) => '×' + fmtMulLog(l);

// 7本のルート (中心から時計回り)
export const SM_ROUTES = [
  { id: 'atk', name: '攻撃', icon: 'tap', color: '#ff8a5c', d: 'タップと全体火力を伸ばす。コンボ・ラッシュで爆発力を得る。' },
  { id: 'sat', name: '衛星', icon: 'orbit', color: '#6dffb0', d: '衛星の火力と攻撃速度。放置でも強いビルドの要。' },
  { id: 'crit', name: '会心', icon: 'crit', color: '#ffe14d', d: '会心率・会心倍率・会心段階。一撃の重さを極める。' },
  { id: 'live', name: '生存', icon: 'heart', color: '#ff7fa8', d: 'ライフ・復活・放置報酬。粘り強く深くへ潜る。' },
  { id: 'card', name: '星紋', icon: 'card', color: '#c58bff', d: '星紋の運・選択肢・リロール・枠。ビルドの自由度を上げる。' },
  { id: 'boss', name: '討伐', icon: 'sword', color: '#ff5a6e', d: 'ボス戦の補助・装備ドロップ・必殺技。強敵を狩る。' },
  { id: 'loop', name: '周回', icon: 'core', color: '#7cc8ff', d: '光子・星核・階層ポイント・素材。周回と転生を加速する。' },
];
export const SM_KIND = { root: '起点', base: '基礎', branch: '分岐', upper: '上位', special: '特殊', final: '極星', cross: '相乗', hidden: '秘星' };

// 旧項目の再配置 (route, ring, lane, kind, pre)
const OLD = {
  m_tap: [0, 1, 0, 'base', []], m_rush: [0, 2, -1, 'branch', ['m_tap']], m_power: [0, 2, 1, 'branch', [['m_tap', 5]]],
  m_auto: [1, 1, 0, 'base', []],
  m_crit: [2, 1, 0, 'base', []], m_critdmg: [2, 2, -1, 'branch', ['m_crit']],
  m_life: [3, 1, 0, 'base', []],
  m_luck: [4, 1, 0, 'base', []], m_reroll: [4, 2, -1, 'branch', ['m_luck']], m_star: [4, 2, 1, 'branch', ['m_luck']],
  m_first: [4, 3, -1, 'branch', ['m_reroll']], m_choice: [4, 4, 0, 'upper', ['m_first', 'k_slot'], true],
  m_time: [5, 1, 0, 'base', []],
  m_gold: [6, 1, 0, 'base', []], m_head: [6, 2, -1, 'branch', ['m_gold']], m_corebonus: [6, 2, 1, 'branch', ['m_gold']],
};

function nd(id, route, ring, lane, kind, name, icon, max, base, growth, pre, desc, apply, o = {}) {
  return { id, route, ring, lane, kind, name, icon, max, base, growth, pre, desc, apply, ...o };
}
const any = { any: true };

const NEW = [
  // ── 攻撃 ──
  nd('a_combo', 0, 3, -1, 'branch', '共鳴の律動', 'combo', 10, 80, 1.55, ['m_rush'],
    (lv) => `コンボ上限+${15 * lv}、コンボ1につき+${(0.3 * lv).toFixed(1)}%`, (S, lv) => { S.comboCap += 15 * lv; S.comboPer += 0.003 * lv; }),
  nd('a_blade', 0, 3, 1, 'branch', '光刃の極意', 'weapon', 15, 500, 1.8, ['m_power'],
    (lv) => `タップダメージ${M(lg(1.4) * lv)}`, (S, lv) => { S.lgTap += lg(1.4) * lv; }),
  nd('a_upper', 0, 4, 0, 'upper', '天光', 'sparkle', 10, 5000, 2.6, ['a_combo', 'a_blade'],
    (lv) => `全ダメージ${M(lg(2) * lv)}`, (S, lv) => { S.lgAll += lg(2) * lv; }, { ...any, req: 50 }),
  nd('a_double', 0, 5, -1, 'special', '双撃', 'tap', 10, 2e4, 2, ['a_upper'],
    (lv) => `タップが${5 * lv}%の確率で2回攻撃になる`, (S, lv) => { S.doubleHit += 0.05 * lv; }, { req: 80 }),
  nd('a_rushfin', 0, 5, 1, 'special', '昂揚の極致', 'rush', 5, 3e4, 2.4, ['a_upper'],
    (lv) => `ラッシュ時間+${lv}秒、ラッシュ中の会心率+${5 * lv}%`, (S, lv) => { S.rushDur += lv; S.rushCrit += 0.05 * lv; }, { req: 80 }),
  nd('a_final', 0, 6, 0, 'final', '星砕きの一撃', 'crown', 1, 1e7, 1, ['a_double', 'a_rushfin'],
    () => 'タップダメージ×100。コンボ100以上の間、全ダメージ×3', (S) => { S.lgTap += 2; S.comboHigh += 2; }, { req: 120 }),
  nd('a_strike', 0, 3, 0, 'branch', '光撃回路', 'laser', 10, 60, 1.6, ['m_power'],
    (lv) => `自動光撃の回数+${10 * lv}%・ダメージ${M(lg(1.3) * lv)}`, (S, lv) => { S.asRateMul *= 1 + 0.1 * lv; S.asLg += lg(1.3) * lv; }),
  nd('a_auto2', 0, 5, 0, 'special', '自律光輪', 'auto', 5, 2e4, 2, ['a_upper'],
    (lv) => `自動光撃のダメージ${M(lg(2) * lv)}・自動光撃の会心率+${4 * lv}%`, (S, lv) => { S.asLg += lg(2) * lv; S.asCrit += 0.04 * lv; }, { req: 80 }),
  // ── 衛星 ──
  nd('s_speed', 1, 2, -1, 'branch', '軌道加速', 'wind', 10, 40, 1.6, ['m_auto'],
    (lv) => `衛星の攻撃速度+${6 * lv}%(編成した衛星にも有効)`, (S, lv) => { S.satSpd += 0.06 * lv; }),
  nd('s_mass', 1, 2, 1, 'branch', '量産の記憶', 'gear', 15, 60, 1.6, ['m_auto'],
    (lv) => `衛星DPS${M(lg(1.25) * lv)}`, (S, lv) => { S.lgAuto += lg(1.25) * lv; }),
  nd('s_crit', 1, 3, -1, 'branch', '衛星照準', 'target', 1, 400, 1, ['s_speed'],
    () => '衛星の攻撃でも会心が発生する', (S) => { S.autoCrit = true; }),
  nd('s_elem', 1, 3, 1, 'branch', '属性回路', 'bolt', 1, 800, 1, ['s_mass'],
    () => '衛星の攻撃でも焔・氷・雷の属性効果が発生する', (S) => { S.autoElem = true; }),
  nd('s_upper', 1, 4, 0, 'upper', '星衛の陣', 'orbit', 10, 6000, 2.6, ['s_crit', 's_elem'],
    (lv) => `衛星DPS${M(lg(2) * lv)}`, (S, lv) => { S.lgAuto += lg(2) * lv; }, { ...any, req: 50 }),
  nd('s_unit', 1, 5, -1, 'special', '編成拡張', 'sat', 1, 5e4, 1, ['s_upper'],
    () => '衛星の編成枠+1', (S) => { S.satSlots += 1; }, { req: 80, sys: 'sats' }),
  nd('s_pow', 1, 5, 1, 'special', '衛星炉心', 'engine', 10, 3e4, 2.2, ['s_upper'],
    (lv) => `編成した衛星のダメージ${M(lg(2) * lv)}`, (S, lv) => { S.satPow += lg(2) * lv; }, { req: 80, sys: 'sats' }),
  nd('s_final', 1, 6, 0, 'final', '機神降臨', 'crown', 1, 1e7, 1, ['s_unit', 's_pow'],
    () => '衛星DPS×100。タップにも衛星DPSの10%が加わる', (S) => { S.lgAuto += 2; S.tapFromAuto += 0.1; }, { req: 120 }),
  // ── 会心 ──
  nd('c_mul', 2, 2, 1, 'branch', '会心の素質', 'star', 10, 150, 1.7, ['m_crit'],
    (lv) => `会心ダメージ×${(1 + 0.1 * lv).toFixed(1)}`, (S, lv) => { S.critDmgMul *= 1 + 0.1 * lv; }),
  nd('c_chain', 2, 3, -1, 'branch', '会心連鎖', 'crit', 10, 600, 1.8, ['m_critdmg'],
    (lv) => `会心率+${2 * lv}%(100%を超えた分は会心の段階が上がりやすくなる)`, (S, lv) => { S.critChance += 0.02 * lv; }),
  nd('c_alch', 2, 3, 1, 'branch', '会心錬成', 'gem', 5, 500, 1.9, ['c_mul'],
    (lv) => `会心のたびに、敵${(0.2 * lv).toFixed(1)}体分×会心段階の光子を得る`, (S, lv) => { S.alchemy += 0.2 * lv; }),
  nd('c_upper', 2, 4, 0, 'upper', '天元の扉', 'eye', 2, 1e5, 20, ['c_chain', 'c_alch'],
    (lv) => `会心段階の上限+${lv}`, (S, lv) => { S.tierCap += lv; }, { ...any, req: 50 }),
  nd('c_dmg', 2, 5, -1, 'special', '会心の深奥', 'crit', 10, 2e4, 2, ['c_upper'],
    (lv) => `会心倍率+${(0.5 * lv).toFixed(1)}`, (S, lv) => { S.critDmg += 0.5 * lv; }, { req: 80 }),
  nd('c_rush', 2, 5, 1, 'special', '会心の昂揚', 'rush', 1, 3e4, 1, ['c_upper'],
    () => '超会心以上でラッシュゲージ+4', (S) => { S.superNovaRush = true; }, { req: 80 }),
  nd('c_final', 2, 6, 0, 'final', '無量会心', 'crown', 1, 1e8, 1, ['c_dmg', 'c_rush'],
    () => '会心が発生したとき、会心の段階が常に+1される', (S) => { S.critTierBonus += 1; }, { req: 120 }),
  // ── 生存 ──
  nd('v_off', 3, 2, -1, 'branch', '夢見の灯', 'clock', 5, 100, 1.9, ['m_life'],
    (lv) => `放置報酬の効率+${20 * lv}%、上限+${lv}時間`, () => {}, { perm: (P, lv) => { P.offEff += 0.2 * lv; P.offCap += lv; } }),
  nd('v_revive', 3, 2, 1, 'branch', '不死鳥の灯', 'fire', 1, 400, 1, ['m_life'],
    () => 'ライフが尽きたとき、1度だけ全回復して復活する', (S) => { S.revive += 1; }),
  nd('v_heal', 3, 3, -1, 'branch', '癒しの星', 'heal', 5, 800, 2, ['v_off'],
    (lv) => `ボス撃破時、${10 * lv}%の確率でライフ1回復`, (S, lv) => { S.bossHeal += 0.1 * lv; }),
  nd('v_guard', 3, 3, 1, 'branch', '守護の結界', 'shield', 5, 1500, 2, ['v_revive'],
    (lv) => `ボスの制限時間切れでライフを失わない確率${8 * lv}%`, (S, lv) => { S.guard += 0.08 * lv; }),
  nd('v_upper', 3, 4, 0, 'upper', '不滅の灯', 'heart', 1, 5e4, 1, ['v_heal', 'v_guard'],
    () => '最大ライフ+1', (S) => { S.lives += 1; }, { ...any, req: 50 }),
  nd('v_low', 3, 5, -1, 'special', '背水の陣', 'gravity', 5, 2e5, 2.5, ['v_upper'],
    (lv) => `ライフが1のとき全ダメージ×${1 + lv}`, (S, lv) => { S.lowLifeMul *= 1 + lv; }, { req: 80 }),
  nd('v_regen', 3, 5, 1, 'special', '星の息吹', 'heal', 1, 3e5, 1, ['v_upper'],
    () => '深度50ごとにライフが1回復する', (S) => { S.depthHeal = 50; }, { req: 80 }),
  nd('v_final', 3, 6, 0, 'final', '永劫の灯', 'crown', 1, 1e8, 1, ['v_low', 'v_regen'],
    () => '最大ライフ+1、復活+1、ボスの制限時間+5秒', (S) => { S.lives += 1; S.revive += 1; S.bossTime += 5; }, { req: 120 }),
  // ── 星紋 ──
  nd('k_slot', 4, 3, 1, 'branch', '星紋の器', 'card', 5, 300, 2.2, ['m_star'],
    (lv) => `星紋枠+${2 * lv}`, (S, lv) => { S.slots += 2 * lv; }),
  nd('k_syn', 4, 5, -1, 'special', '共鳴増幅', 'wave', 1, 5e6, 1, ['m_choice'],
    () => '発動中の属性シナジーが1段階上がる', (S) => { S.synBonus += 1; }, { req: 100 }),
  nd('k_evo', 4, 5, 1, 'special', '進化の触媒', 'spark', 4, 1e5, 3, ['m_choice'],
    (lv) => `星紋の進化・覚醒の特典×${(1 + 0.25 * lv).toFixed(2)}`, (S, lv) => { S.evoBoost *= 1 + 0.25 * lv; }, { req: 80 }),
  nd('k_final', 4, 6, 0, 'final', '星紋の王', 'crown', 1, 1e9, 1, ['k_syn', 'k_evo'],
    () => '星紋の選択肢+1、リロール+2', (S) => { S.choices += 1; S.rerolls += 2; }, { req: 120 }),
  // ── 討伐 ──
  nd('b_dmg', 5, 2, -1, 'branch', '討伐の刃', 'sword', 10, 100, 1.7, ['m_time'],
    (lv) => `ボスへのダメージ×${(1 + 0.5 * lv).toFixed(1)}`, (S, lv) => { S.bossDmgMul *= 1 + 0.5 * lv; }),
  nd('b_weak', 5, 2, 1, 'branch', '弱点看破', 'eye', 10, 120, 1.75, ['m_time'],
    (lv) => `ボスのHP×${(0.8 ** lv).toFixed(3)}`, (S, lv) => { S.lgBoss += lg(0.8) * lv; }),
  nd('b_elite', 5, 3, -1, 'branch', '強敵狩り', 'skull', 5, 500, 2, ['b_dmg'],
    (lv) => `強敵とボスの撃破報酬(光子)×${2 ** lv}`, (S, lv) => { S.eliteGold *= 2 ** lv; }),
  nd('b_art', 5, 3, 1, 'branch', '必殺の心得', 'sparkle', 8, 800, 2, ['b_weak'],
    (lv) => `必殺技のクールタイム-${Math.round((1 - 0.94 ** lv) * 100)}%`, (S, lv) => { S.artCd *= 0.94 ** lv; }, { sys: 'arts' }),
  nd('b_upper', 5, 4, 0, 'upper', '狩人の誓い', 'flag', 5, 2e4, 3, ['b_elite', 'b_art'],
    (lv) => `ボスの制限時間+${3 * lv}秒、ボスへのダメージ×${2 ** lv}`, (S, lv) => { S.bossTime += 3 * lv; S.bossDmgMul *= 2 ** lv; }, { ...any, req: 50 }),
  nd('b_drop', 5, 5, -1, 'special', '戦利品の目利き', 'weapon', 5, 1e5, 2.5, ['b_upper'],
    (lv) => `装備のドロップ率+${15 * lv}%、高レア装備が出やすい(+${10 * lv}%)`, (S, lv) => { S.gearDrop += 0.15 * lv; S.gearLuck += 0.1 * lv; }, { req: 80, sys: 'gear' }),
  nd('b_sp', 5, 5, 1, 'special', '特級討伐', 'raid', 3, 2e5, 4, ['b_upper'],
    (lv) => `特殊能力を持つボスへのダメージ×${3 ** lv}`, (S, lv) => { S.spBossDmg *= 3 ** lv; }, { req: 80 }),
  nd('b_final', 5, 6, 0, 'final', '星界の狩人', 'crown', 1, 1e9, 1, ['b_drop', 'b_sp'],
    () => 'ボスへのダメージ×10。ボス戦の開始時にラッシュゲージ+50', (S) => { S.bossDmgMul *= 10; S.bossRush += 50; }, { req: 120 }),
  // ── 周回 ──
  nd('o_cost', 6, 3, -1, 'branch', '倹約術', 'gem', 10, 150, 1.8, ['m_head'],
    (lv) => `光子強化のコスト×${(0.92 ** lv).toFixed(3)}`, (S, lv) => { S.costMul *= 0.92 ** lv; }),
  nd('o_mat', 6, 3, 1, 'branch', '採集の心得', 'dust', 10, 300, 1.9, ['m_corebonus'],
    (lv) => `素材の獲得量+${15 * lv}%`, (S, lv) => { S.matMul += 0.15 * lv; }, { sys: 'gear' }),
  nd('o_upper', 6, 4, 0, 'upper', '輪廻の羅針盤', 'rebirth', 10, 1e5, 3, ['o_cost', 'o_mat'],
    (lv) => `転生〜創世ポイント×${(1.2 ** lv).toFixed(2)}`, (S, lv) => { for (let k = 1; k <= 5; k++) S.ptRun[k] += lg(1.2) * lv; }, { ...any, req: 50 }),
  nd('o_golden', 6, 5, -1, 'special', '黄金律', 'gain', 5, 2e5, 2.5, ['o_upper'],
    (lv) => `黄金の虚晶の出現+${lv}%、報酬×${(1 + 0.5 * lv).toFixed(1)}`, (S, lv) => { S.goldenChance += 0.01 * lv; S.goldenMul += 0.5 * lv; }, { req: 80 }),
  nd('o_rd', 6, 5, 1, 'special', '星間の知見', 'lab', 5, 3e5, 2.5, ['o_upper'],
    (lv) => `研究データの獲得量+${20 * lv}%`, (S, lv) => { S.rdMul += 0.2 * lv; }, { req: 80, sys: 'lab' }),
  nd('o_final', 6, 6, 0, 'final', '永劫回帰', 'crown', 1, 1e9, 1, ['o_golden', 'o_rd'],
    () => '獲得星核×3、転生〜創世ポイント×2', (S) => { S.coreMul *= 3; for (let k = 1; k <= 5; k++) S.ptRun[k] += lg(2); }, { req: 120 }),
  // ── 相乗 (隣り合うルートの上位ノードを両方習得すると解放) ──
  nd('x_01', 0.5, 5, 0, 'cross', '光衛共振', 'spark', 1, 1e6, 1, ['a_upper', 's_upper'],
    () => 'タップダメージ×5、衛星DPS×5', (S) => { S.lgTap += lg(5); S.lgAuto += lg(5); }, { req: 100 }),
  nd('x_12', 1.5, 5, 0, 'cross', '精密射撃', 'target', 1, 1e6, 1, ['s_upper', 'c_upper'],
    () => '衛星DPS×3、会心率+5%', (S) => { S.lgAuto += lg(3); S.critChance += 0.05; }, { req: 100 }),
  nd('x_23', 2.5, 5, 0, 'cross', '窮地の閃き', 'crit', 1, 1e6, 1, ['c_upper', 'v_upper'],
    () => 'ライフが1のとき会心率+50%', (S) => { S.lowLifeCrit += 0.5; }, { req: 100 }),
  nd('x_34', 3.5, 5, 0, 'cross', '生き延びる知恵', 'shield', 1, 1e6, 1, ['v_upper', 'm_choice'],
    () => 'リロール+2、ボスの制限時間+5秒', (S) => { S.rerolls += 2; S.bossTime += 5; }, { req: 100 }),
  nd('x_45', 4.5, 5, 0, 'cross', '星紋狩り', 'card', 1, 1e6, 1, ['m_choice', 'b_upper'],
    () => 'ボス撃破時の星紋の選択肢+1', (S) => { S.bossChoices += 1; }, { req: 100 }),
  nd('x_56', 5.5, 5, 0, 'cross', '凱旋', 'flag', 1, 1e6, 1, ['b_upper', 'o_upper'],
    () => 'ボスを倒すたび、このランの獲得星核+2%(最大+200%)', (S) => { S.triumph += 0.02; }, { req: 100 }),
  nd('x_60', 6.5, 5, 0, 'cross', '開幕の光', 'sparkle', 1, 1e6, 1, ['o_upper', 'a_upper'],
    () => 'ラン開始から90秒間、全ダメージ×10', (S) => { S.openMul += 1; }, { req: 100 }),
  // ── 秘星 (条件を満たすと姿を現す) ──
  nd('h_seven', 3.5, 7, 0, 'hidden', '七つ星の加護', 'shoot', 3, 7e5, 7, [],
    (lv) => `流れ星の出現+${50 * lv}%、流れ星の報酬×${1 + lv}`, (S, lv) => { S.starRate += 0.5 * lv; S.starPower += lv; },
    { reveal: (m) => m.life.stars >= 77, hint: '流れ星を数多く捕まえた者に、七つの星が微笑むという。' }),
  nd('h_abyss', 0, 7, 0, 'hidden', '深淵の瞳', 'eye', 5, 1e10, 10, [],
    (lv) => `深度100ごとに全ダメージ${M(lg(1 + 0.5 * lv))}(累積)`, (S, lv) => { S.depthGrow += lg(1 + 0.5 * lv) / 100; },
    { reveal: (m) => m.best >= 777, hint: '深度777の底から、何かがこちらを見ている。' }),
];

export const STARMAP = [];
for (const id in OLD) {
  const [route, ring, lane, kind, pre, anyPre] = OLD[id];
  const b = META_MAP[id];
  STARMAP.push({ ...b, route, ring, lane, kind, pre, any: !!anyPre, legacy: true });
}
// 外側のリングほど費用を大きくして、長く伸ばせる強化先にする (序盤で全て揃うと周回の壁が消えてしまうため)
// 解放に必要な最高深度も外側ほど深くする (1周目の壁が旧版と同程度になるように)
const COST_K = { branch: [10, 1.1], upper: [1e4, 1.4], special: [1e8, 1.3], final: [1e14, 1], cross: [1e10, 1] };
const REQ_K = { upper: 550, special: 800, final: 1100, cross: 700 };
for (const n of NEW) {
  const k = COST_K[n.kind]; if (k) { n.base *= k[0]; if (n.growth > 1) n.growth *= k[1]; }
  if (REQ_K[n.kind]) n.req = Math.max(n.req || 0, REQ_K[n.kind]);
}
STARMAP.push(...NEW);
export const SM_MAP = Object.fromEntries(STARMAP.map((n) => [n.id, n]));

// 座標 (ボード座標系: 中心 0,0 / 1リング = 95)
const RING = 95;
const LANE = { 2: 13, 3: 12, 4: 0, 5: 10, 6: 0, 7: 0 };
export const SM_RADIUS = RING * 7 + 60;
export function smPos(n) {
  if (n.id === 'root') return { x: 0, y: 0 };
  const deg = -90 + n.route * (360 / 7) + n.lane * (LANE[n.ring] || 0);
  const r = RING * n.ring;
  const a = deg * Math.PI / 180;
  return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}
for (const n of STARMAP) { const p = smPos(n); n.x = p.x; n.y = p.y; }

export function smLv(meta, id) { return meta.up[id] || 0; }
export function smCost(n, lv) { return N.fromLog(lg(n.base) + lv * lg(n.growth)).ceil(); }
/** 前提ノードを満たしているか (習得済みのノードは前提に関わらず強化を続けられる) */
export function smPreMet(meta, n) {
  if (!n.pre.length) return true;
  const ok = (r) => (Array.isArray(r) ? smLv(meta, r[0]) >= r[1] : smLv(meta, r) >= 1);
  return n.any ? n.pre.some(ok) : n.pre.every(ok);
}
/** 秘星は条件を満たすまで、システム依存のノードはその機能が解放されるまで「未知の星」 */
export function smVisible(meta, n) {
  if (smLv(meta, n.id) > 0) return true;
  if (n.kind === 'hidden') return !!n.reveal(meta);
  if (n.sys) return sysOn(meta, n.sys);
  return true;
}
export function smDepthOk(meta, n) { return !n.req || meta.best >= n.req; }
export function smCanLevel(meta, n) {
  const lv = smLv(meta, n.id);
  if (lv >= n.max || !smVisible(meta, n) || !smDepthOk(meta, n)) return false;
  return lv > 0 || smPreMet(meta, n);
}
/** 永続側 (P) に効くノード */
export function smApplyPerm(meta, P) {
  for (const n of STARMAP) if (n.perm) { const lv = smLv(meta, n.id); if (lv > 0) n.perm(P, Math.min(lv, n.max)); }
}
