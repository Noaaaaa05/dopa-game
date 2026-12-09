// 衛星 (編成・強化・進化) と必殺技 (アクティブスキル) のデータと計算。DOM 非依存。
import { GRAR } from './gear.js';

const lg = Math.log10;

// ───────────── 衛星 ─────────────
export const SAT_TYPES = {
  beam:    { name: '光線型', color: '#7cf7ff', icon: 'laser', d: '安定した光線で撃ち続ける' },
  missile: { name: '砲撃型', color: '#ff9a4d', icon: 'bomb', d: '間隔は長いが一撃が重い。ボスに強い' },
  laser:   { name: '収束型', color: '#ff5ad8', icon: 'target', d: '同じ敵を撃ち続けるほど威力が上がる' },
  fire:    { name: '焔型', color: '#ff6a3d', icon: 'fire', d: '命中した敵に燃焼を付与する' },
  frost:   { name: '氷晶型', color: '#7fe8ff', icon: 'snow', d: '命中した敵に凍気を蓄積する' },
  thunder: { name: '雷撃型', color: '#ffe14d', icon: 'bolt', d: '命中時に雷撃を誘発する' },
  gold:    { name: '採掘型', color: '#ffc23d', icon: 'gem', d: '命中するたび光子を採掘する' },
  crit:    { name: '照準型', color: '#ff4d6a', icon: 'crit', d: '必ず会心し、会心段階が上がる' },
  gravity: { name: '重力型', color: '#9a7bff', icon: 'gravity', d: '敵の最大HPの割合ダメージ(ボスには弱い・自分の火力の100倍まで)' },
  shield:  { name: '守護型', color: '#8dffb5', icon: 'shield', d: '編成中、ボスの時間切れからライフを守る' },
  support: { name: '支援型', color: '#fff0a8', icon: 'sparkle', d: '編成中、他の衛星とタップを強化する' },
  drone:   { name: '群機型', color: '#b8c8ff', icon: 'chain', d: '小さな連続攻撃。コンボを保ち属性効果も誘発' },
};
export const SAT_ORDER = Object.keys(SAT_TYPES);

// [id, 名前, 型, レア, 1発の威力, 間隔(秒), 特殊値, 入手元]
const T = (id, name, type, r, k, cd, p = 0, src = '') => ({ id, name, type, r, k, cd, p, src });
export const SATS = [
  T('t_lux', '観測衛星ルクス', 'beam', 'n', 1, 1), T('t_alta', '光線衛星アルタ', 'beam', 'u', 1.4, 1),
  T('t_vega', '光帯衛星ヴェガ', 'beam', 'r', 2, 1), T('t_aurora', '極光衛星オーロラ', 'beam', 'e', 3, 0.9, 0, 'a:prism'),
  T('t_echo', '星の残響エコー', 'beam', 'l', 5, 0.8, 0, 'h'),
  T('t_volca', '砲撃衛星ボルカ', 'missile', 'n', 3, 3, 2), T('t_halba', 'ミサイル衛星ハルバ', 'missile', 'u', 4.5, 3, 2.5),
  T('t_titan', '重砲衛星ティタン', 'missile', 'r', 7, 3.2, 3), T('t_crush', '星砕きメテオラ', 'missile', 'e', 12, 3.5, 4, 'a:collapse'),
  T('t_apoca', '終末砲台アポカリプス', 'missile', 'm', 30, 4, 6, 'raid'),
  T('t_prisma', '収束衛星プリズマ', 'laser', 'u', 0.6, 0.5, 0.15), T('t_sol', '集光衛星ソル', 'laser', 'r', 0.8, 0.5, 0.2),
  T('t_helios', '焦点衛星ヘリオス', 'laser', 'l', 1.2, 0.45, 0.3, 'a:divine'),
  T('t_igni', '火花衛星イグニ', 'fire', 'n', 0.8, 1.2, 1), T('t_forge', '溶鉱衛星フォルジ', 'fire', 'r', 1.2, 1.2, 2, 'a:crimson'),
  T('t_sala', '紅蓮衛星サラマンドラ', 'fire', 'e', 2, 1.1, 3, 'a:crimson'),
  T('t_fros', '霜衛星フロス', 'frost', 'n', 0.8, 1.2, 1), T('t_crys', '氷晶衛星クリスタ', 'frost', 'r', 1.2, 1.2, 2, 'a:zero'),
  T('t_nibl', '絶対零度衛星ニブル', 'frost', 'e', 2, 1.1, 3, 'a:zero'),
  T('t_spark', '放電衛星スパーク', 'thunder', 'u', 0.8, 1.3, 0.3), T('t_thor', '雷霆衛星トール', 'thunder', 'e', 1.5, 1.2, 0.6, 'a:storm'),
  T('t_raijin', '神鳴衛星ライジン', 'thunder', 'l', 2.5, 1, 1, 'a:storm'),
  T('t_mine', '採掘衛星ミネラ', 'gold', 'n', 0.5, 2, 0.5), T('t_aurum', '黄金衛星オーラム', 'gold', 'r', 0.8, 2, 1.5, 'a:aurum'),
  T('t_alche', '錬金衛星アルケミア', 'gold', 'l', 1.2, 1.8, 4, 'a:aurum'),
  T('t_scope', '照準衛星スコープ', 'crit', 'u', 1.2, 2, 1), T('t_eagle', '狙撃衛星イーグル', 'crit', 'e', 2.5, 2.5, 2, 'a:nebula'),
  T('t_artem', '必中衛星アルテミス', 'crit', 'm', 4, 2.5, 3, 'L2'),
  T('t_gravi', '重力衛星グラビ', 'gravity', 'r', 0.6, 3, 0.01), T('t_hole', '特異点衛星ホール', 'gravity', 'l', 1, 3, 0.02, 'a:void'),
  T('t_horiz', '事象の地平ホライズン', 'gravity', 'm', 1.5, 3, 0.03, 'a:abyss'),
  T('t_aegis', '守護衛星アイギス', 'shield', 'u', 0.6, 2, 0.08), T('t_pallas', '聖盾衛星パラス', 'shield', 'e', 1, 2, 0.15, 'a:divine'),
  T('t_eternal', '不滅衛星イージス', 'shield', 'l', 1.5, 2, 0.25, 'h'),
  T('t_muse', '支援衛星ミューズ', 'support', 'u', 0.4, 2, 0.3), T('t_harmo', '共鳴衛星ハーモニア', 'support', 'r', 0.6, 2, 0.6, 'a:mirror'),
  T('t_cond', '指揮衛星コンダクタ', 'support', 'l', 1, 2, 1.2, 'raid'),
  T('t_bit', '子機衛星ビット', 'drone', 'n', 0.3, 0.6, 2), T('t_swarm', '群体衛星スウォーム', 'drone', 'r', 0.4, 0.6, 3, 'a:machina'),
  T('t_legion', '無限機関レギオン', 'drone', 'l', 0.6, 0.5, 5, 'a:machina'), T('t_deus', '機神衛星デウス', 'drone', 'a', 1, 0.4, 8, 'raid'),
  T('t_somnia', '夢見の衛星ソムニア', 'support', 'm', 1.5, 1.5, 1.5, 'a:dream'),
];
export const SAT_MAP = Object.fromEntries(SATS.map((s) => [s.id, s]));
export const HIDDEN_SATS = {
  t_echo: { hint: '星紋をひとつも選ばずに(スキップだけで)深度50へ到達すると、どこかで星の残響が聞こえる。' },
  t_eternal: { hint: 'ボスの時間切れを守護の力で10回防ぐと、不滅の盾が姿を現す。' },
};

export function newSatState() { return { own: {}, form: [], auto: false }; }
export const satMaxLv = (s) => GRAR[s.r].max;
/** 1発の威力倍率 */
export function satK(def, o) { return def.k * (1 + 0.1 * (o.lv || 0)) * (1 + 0.5 * (o.ev || 0)); }
/** 特殊値 (燃焼量・会心段階・割合など) */
export function satP(def, o) { return def.p * (1 + 0.03 * (o.lv || 0)) * (1 + 0.25 * (o.ev || 0)); }
export function satDesc(def, o = { lv: 0, ev: 0 }) {
  const p = satP(def, o);
  switch (def.type) {
    case 'beam': return '途切れない光線。素直に強い';
    case 'missile': return `ボスへのダメージ×${p.toFixed(1)}`;
    case 'laser': return `同じ敵に当てるたび威力+${(p * 100).toFixed(0)}%(最大10回分)`;
    case 'fire': return `燃焼を${p.toFixed(1)}付与 (燃焼が無くても発動)`;
    case 'frost': return `凍気を${p.toFixed(1)}蓄積 (凍気が無くても発動)`;
    case 'thunder': return `${Math.min(100, p * 100).toFixed(0)}%の確率で雷撃を誘発`;
    case 'gold': return `命中ごとに敵${p.toFixed(1)}体分の光子`;
    case 'crit': return `必ず会心し、段階+${Math.round(p)}`;
    case 'gravity': return `最大HPの${(p * 100).toFixed(1)}%ダメージ(ボスは1/10・特殊ボスは1/50・通常の100倍まで)`;
    case 'shield': return `ボスの時間切れを${Math.min(60, p * 100).toFixed(0)}%で防ぐ`;
    case 'support': return `他の衛星のダメージ×${(1 + p).toFixed(2)}、タップ×${(1 + p * 0.5).toFixed(2)}`;
    case 'drone': return `${Math.round(p)}連射。命中ごとにコンボ維持・属性効果`;
    default: return '';
  }
}
export function satLvCost(def, o) {
  const i = GRAR[def.r].i;
  const lv = o.lv || 0;
  const c = { dust: Math.ceil(5 * (1 + i) ** 1.5 * 1.15 ** lv) };
  if ((lv + 1) % 10 === 0) c.shard = 1;
  return c;
}
export function satEvoCost(def, o) { const e = o.ev || 0, i = GRAR[def.r].i; return { shard: 3 * (e + 1), prism: 10 * (e + 1) * (1 + i) }; }

/** 編成枠の数 */
export function satSlotCount(meta, extra = 0) {
  if (!meta.sats) return 0;
  let n = 1;
  for (const d of [80, 150, 300]) if (meta.best >= d) n++;
  if ((meta.life.pc[1] || 0) >= 1) n++;
  n += Math.min(1, meta.up.s_unit || 0);
  n += extra;
  return Math.max(0, Math.min(8, n));
}

// ───────────── 必殺技 ─────────────
// cd: 基本クールタイム(秒) / once: ボス1体につき1回まで / pct: 割合ダメージ (ボスには上限)
// src: 'start' 最初から / 'd:N' 深度N到達 / 'a:宙域' 初踏破 / 'b:種別' 特殊ボス初撃破 / 'h' 隠し
const A = (id, name, icon, color, cd, src, d, o = {}) => ({ id, name, icon, color, cd, src, d, ...o });
export const ARTS = [
  A('a_meteor', '流星群', 'shoot', '#ffe9a8', 20, 'start', (p) => `タップダメージ×${(6 * p).toFixed(0)}の流星を8発落とす`),
  A('a_bless', '星の加護', 'star', '#fff0a8', 60, 'start', (p) => `${(12 * Math.sqrt(p)).toFixed(0)}秒間 祝福(全ダメージ×5)`),
  A('a_rush', 'ラッシュ解放', 'rush', '#ff6fd8', 50, 'start', () => 'ラッシュゲージを満タンにして即発動'),
  A('a_salvo', '一斉射撃', 'sat', '#7cf7ff', 25, 'd:80', (p) => `編成中の衛星が${Math.round(3 + p)}回ずつ一斉に撃つ`),
  A('a_focus', '会心の極意', 'crit', '#ffe14d', 45, 'd:100', (p) => `${(6 + 2 * p).toFixed(0)}秒間 会心が必ず発生し段階+2`),
  A('a_rapid', '千手連撃', 'tap', '#9ff3ff', 30, 'd:120', (p) => `一瞬で${Math.round(25 + 5 * p)}回タップする(コンボも伸びる)`),
  A('a_alch', '黄金錬成', 'gem', '#ffc23d', 60, 'd:150', (p) => `敵${Math.round(120 * p)}体分の光子を錬成`),
  A('a_gravity', '重力崩壊', 'gravity', '#9a7bff', 40, 'd:200', (p) => `最大HPの25%(ボス2%・特殊ボス0.5%)か、タップ×${(20 * p).toFixed(0)}の大きい方 (割合はタップ×${(2000 * p).toFixed(0)}まで)`, { pct: true }),
  A('a_weak', '弱点看破', 'target', '#ff8a5c', 50, 'd:250', (p) => `8秒間 敵の被ダメージ×${(10 * p).toFixed(0)}`),
  A('a_finale', '終焉の一撃', 'sword', '#ff5a6e', 150, 'd:400', (p) => `タップダメージ×${(2000 * p).toFixed(0)}の一撃`),
  A('a_inferno', '劫火', 'fire', '#ff6a3d', 35, 'a:crimson', (p) => `燃焼を最大まで重ね、フレア×${(5 * p).toFixed(0)}`),
  A('a_zero', '絶対零度', 'snow', '#7fe8ff', 35, 'a:zero', (p) => `凍気を最大まで溜めて粉砕×${(5 * p).toFixed(0)}`),
  A('a_thor', '雷神降臨', 'bolt', '#ffe14d', 35, 'a:storm', (p) => `雷撃を${Math.round(6 + 2 * p)}回落とす`),
  A('a_overdrive', '過負荷駆動', 'engine', '#7dffb2', 60, 'a:machina', (p) => `${(8 + 2 * p).toFixed(0)}秒間 衛星の攻撃速度×3`),
  A('a_harvest', '星の収穫', 'dust', '#cfe0ff', 120, 'a:aurum', (p) => `星屑を${Math.round(4 * p)}個、まれに光晶を採取`),
  A('a_void', '虚無', 'eye', '#b47bff', 80, 'a:nebula', () => '通常の敵を消し去る(タップ×5万まで)。ボスには3%・特殊ボスには1%の割合ダメージ(タップ×5000まで)', { pct: true }),
  A('a_resonance', '共鳴爆発', 'wave', '#ff9df0', 50, 'a:prism', (p) => `シナジー段階の合計+1ごとにタップ×${(10 * p).toFixed(0)}`),
  A('a_unseal', '封印解除', 'seal', '#d7e3ff', 60, 'a:void', () => 'ボスの封印を解き、ラッシュゲージ+50'),
  A('a_mirror', '鏡像', 'compare', '#d7e3ff', 70, 'a:mirror', (p) => `${(8 + 2 * p).toFixed(0)}秒間 タップが2回当たる`),
  A('a_collapse', '崩壊の律', 'gravity', '#ff8a5c', 100, 'a:collapse', () => '敵の残りHPを半分に(ボス10%・特殊ボス4%・タップ×5000まで)', { pct: true }),
  A('a_rewind', '時の巻き戻し', 'history', '#fff4c4', 120, 'a:divine', (p) => `ボスの制限時間+${(8 + p * 2).toFixed(0)}秒(特殊ボスは半分)`, { once: true }),
  A('a_time', '時間停止', 'hourglass', '#9ff3ff', 90, 'a:end', (p) => `${(4 + p).toFixed(1)}秒間ボスの時間を止める(特殊ボスは半分)`, { once: true }),
  A('a_genesis', '創世の光', 'genesis', '#ffffff', 180, 'a:genesis', (p) => `12秒間 全ダメージ×${(100 * p).toFixed(0)}`),
  A('a_break', '次元斬', 'laser', '#9ff3ff', 40, 'b:guard', (p) => `バリアと召喚体を切り裂き、タップ×${(60 * p).toFixed(0)}`),
  A('a_antiregen', '再生阻害', 'heal', '#ff7fa8', 45, 'b:rein', () => '15秒間 敵の再生を止め、被ダメージ×3'),
  A('a_shield', '光の盾', 'shield', '#8dffb5', 120, 'b:legend', () => '次のボスの時間切れを1回だけ防ぐ'),
  A('a_summon', '星霊召喚', 'sparkle', '#fff0a8', 60, 'b:myth', (p) => `12秒間 星霊が衛星DPS×${(3 * p).toFixed(0)}で攻撃`),
  A('a_starfall', '流星雨', 'shoot', '#ffe9a8', 90, 'b:hidden', () => '流れ星を呼び寄せる'),
  A('a_phoenix', '不死鳥', 'heartf', '#ff7043', 300, 'b:raid', () => 'ライフを1回復(満タンならラッシュゲージ+100)'),
  A('a_combo', '連鎖の極み', 'combo', '#ff6fd8', 40, 'b:area', (p) => `コンボ+${Math.round(80 + 20 * p)}、途切れるまでの猶予を回復`),
  A('a_cosmos', '宇宙開闢', 'galaxy', '#ffffff', 240, 'h', (p) => `タップ×${(10000 * p).toFixed(0)}の一撃と、あらゆる状態異常の最大化`),
  A('a_eclipse', '日蝕', 'eye', '#ffb84d', 100, 'a:dream', (p) => `10秒間 会心倍率×${(3 * p).toFixed(1)}、会心率+30%`),
];
export const ART_MAP = Object.fromEntries(ARTS.map((a) => [a.id, a]));
export const HIDDEN_ARTS = {
  a_cosmos: { hint: '8つ以上の宙域を踏破し、必殺技を累計500回使った者に、宇宙は開かれる。' },
};
export function newArtState() { return { own: {}, eq: [], cond: {} }; }
export const ART_MAX = 10;
export function artPow(o, S) { return (1 + 0.15 * (o.lv || 0)) * (o.ev ? 1.5 : 1) * 10 ** Math.min(30, (S && S.artPow) || 0); }
export function artCd(def, o, S) { return Math.max(5, def.cd * ((S && S.artCd) || 1) * (o.ev ? 0.8 : 1)); }
export function artLvCost(o) { const lv = o.lv || 0; return { dust: Math.ceil(30 * (lv + 1) ** 1.5), prism: 2 + 2 * lv }; }
export function artEvoCost() { return { awk: 2, prism: 30 }; }
export function artSlotCount(meta, extra = 0) {
  if (!meta.arts) return 0;
  let n = 2;
  if (meta.best >= 150) n++;
  if ((meta.life.pc[1] || 0) >= 1) n++;
  if ((meta.life.pc[2] || 0) >= 1) n++;
  return Math.min(6, n + extra);
}
export const ART_CONDS = [
  ['off', '手動'], ['ready', '即時'], ['boss', 'ボス戦'], ['low', '残り半分'], ['sp', '特殊ボス'],
];
export const lgSafe = (x) => (x > 0 ? lg(x) : -Infinity);
