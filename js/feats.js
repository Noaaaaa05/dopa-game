// 実績の拡張 (200種以上)・称号・プロフィールの飾り・隠し組み合わせ (星辰の共鳴)
import { ACHIEVEMENTS } from './data.js';
import { GEAR_MAP, BASES, GR_ORDER, GRAR } from './gear.js';
import { SATS, ARTS } from './sats.js';
import { AREAS, SPB, BOSS_KINDS } from './world.js';
import { RESEARCH } from './lab.js';
import { fmtMulLog } from './util.js';

const lg = Math.log10;
const L = (m) => m.life;
const n = (v) => v || 0;
const M = (l) => '×' + fmtMulLog(l);

// ───────────── 称号 (1つだけ身につけられる。小さな限定能力つき) ─────────────
export const TITLES = [
  { id: 'tt_novice', name: '駆け出しの星守', icon: 'star', d: '光子獲得×1.5', s: (S) => { S.goldMul *= 1.5; } },
  { id: 'tt_breaker', name: '虚晶砕き', icon: 'tap', d: 'タップダメージ×2', s: (S) => { S.tapMul *= 2; } },
  { id: 'tt_orbit', name: '軌道の支配者', icon: 'sat', d: '衛星DPS×2', s: (S) => { S.autoMul *= 2; } },
  { id: 'tt_crit', name: '会心の申し子', icon: 'crit', d: '会心率+5%', s: (S) => { S.critChance += 0.05; } },
  { id: 'tt_combo', name: '千手の使い手', icon: 'combo', d: 'コンボ上限+50', s: (S) => { S.comboCap += 50; } },
  { id: 'tt_hunter', name: 'ボスハンター', icon: 'skull', d: 'ボスへのダメージ×2', s: (S) => { S.bossDmgMul *= 2; } },
  { id: 'tt_smith', name: '星屑の鍛冶師', icon: 'hammer', d: '素材の獲得量+20%', s: (S) => { S.matMul += 0.2; } },
  { id: 'tt_collector', name: '収集家', icon: 'book', d: '装備のドロップ率+20%', s: (S) => { S.gearDrop += 0.2; } },
  { id: 'tt_explorer', name: '星海の探索者', icon: 'map', d: '宙域の敵HP補正-10%', s: (S) => { S.areaCut += 0.1; } },
  { id: 'tt_slayer', name: '特殊ボス殺し', icon: 'raid', d: '特殊ボスへのダメージ×3', s: (S) => { S.spBossDmg *= 3; } },
  { id: 'tt_pact', name: '契約者', icon: 'contract', d: '契約の報酬(星核)×1.5', s: (S) => { S.lgCore += lg(1.5); } },
  { id: 'tt_scholar', name: '星間の学者', icon: 'lab', d: '研究データ+30%', s: (S) => { S.rdMul += 0.3; } },
  { id: 'tt_lucky', name: '幸運の星', icon: 'luck', d: '運+25%', s: (S) => { S.luck += 0.25; } },
  { id: 'tt_survivor', name: '不屈の魂', icon: 'heart', d: '最大ライフ+1', s: (S) => { S.lives += 1; } },
  { id: 'tt_artist', name: '必殺の求道者', icon: 'sparkle', d: '必殺技のクールタイム-15%', s: (S) => { S.artCd *= 0.85; } },
  { id: 'tt_raider', name: '竜を狩る者', icon: 'raid', d: '全ダメージ×3', s: (S) => { S.allMul *= 3; } },
  { id: 'tt_reborn', name: '輪廻を識る者', icon: 'rebirth', d: '転生ポイント×1.5', s: (S) => { S.ptRun[1] += lg(1.5); } },
  { id: 'tt_awake', name: '目覚めし者', icon: 'awaken', d: '覚醒ポイント×1.5', s: (S) => { S.ptRun[2] += lg(1.5); } },
  { id: 'tt_trans', name: '理の外の者', icon: 'transcend', d: '超越ポイント×1.5', s: (S) => { S.ptRun[3] += lg(1.5); } },
  { id: 'tt_dim', name: '次元を渡る者', icon: 'dimension', d: '次元ポイント×1.5', s: (S) => { S.ptRun[4] += lg(1.5); } },
  { id: 'tt_creator', name: '創造主', icon: 'genesis', d: '創世ポイント×1.5', s: (S) => { S.ptRun[5] += lg(1.5); } },
  { id: 'tt_hidden', name: '秘密を暴く者', icon: 'eye', d: '流れ星の出現+50%', s: (S) => { S.starRate += 0.5; } },
  { id: 'tt_deep', name: '深淵を歩む者', icon: 'gravity', d: '深度10ごとに全ダメージ×1.02(累積)', s: (S) => { S.depthGrow += lg(1.02) / 10; } },
  { id: 'tt_master', name: '星の支配者', icon: 'crown', d: '全ダメージ×10', s: (S) => { S.lgAll += 1; } },
];
export const TITLE_MAP = Object.fromEntries(TITLES.map((t) => [t.id, t]));
export const FRAMES = [
  { id: 'f_base', name: '星屑', need: 0, c1: '#7cc8ff', c2: '#c58bff' },
  { id: 'f_ember', name: '紅蓮', need: 30, c1: '#ff7043', c2: '#ffcc4d' },
  { id: 'f_frost', name: '氷晶', need: 60, c1: '#6fe3ff', c2: '#ffffff' },
  { id: 'f_gold', name: '黄金', need: 100, c1: '#ffc23d', c2: '#fff0a8' },
  { id: 'f_void', name: '虚無', need: 140, c1: '#9a7bff', c2: '#ff5ad8' },
  { id: 'f_prism', name: '虹晶', need: 180, c1: '#ff9df0', c2: '#9ff3ff' },
  { id: 'f_genesis', name: '創世', need: 220, c1: '#ffffff', c2: '#fff3b0' },
];

// ───────────── 星辰の共鳴 (特定の装備・衛星・必殺技の組み合わせで発動する隠し効果) ─────────────
export const COMBOS = [
  { id: 'cb_thor', name: '雷神の再臨', gear: ['w_thor', 'r_fulgur', 's_st_w', 's_st_r'], sat: ['t_thor', 't_raijin'], art: ['a_thor'],
    d: '雷撃ダメージ×100・連鎖+3', s: (S) => { S.thunderMul *= 100; S.thunderChains += 3; } },
  { id: 'cb_flame', name: '紅蓮の舞', gear: ['w_fire', 'w_ignis', 's_fl_w', 'r_fire'], sat: ['t_sala', 't_forge'], art: ['a_inferno'],
    d: '燃焼ダメージ×100・燃焼の最大数+10', s: (S) => { S.burnMul *= 100; S.burnMax += 10; } },
  { id: 'cb_frost', name: '絶対零度の檻', gear: ['w_ice', 'c_glacies', 's_fr_w', 'r_ice'], sat: ['t_nibl', 't_crys'], art: ['a_zero'],
    d: '粉砕ダメージ×100・凍気5以上でボスの時間が半分の速さに', s: (S) => { S.shatterMul *= 100; S.frostSlow = true; } },
  { id: 'cb_machine', name: '機神降臨', gear: ['e_machinus', 'e_mach', 's_ma_e', 're_gearcore'], sat: ['t_deus', 't_legion', 't_swarm'], art: ['a_overdrive'],
    d: '衛星DPS×1000', s: (S) => { S.lgAuto += 3; } },
  { id: 'cb_star', name: '星詠みの奇跡', gear: ['re_lens', 's_sr_re', 'c_dream', 'r_hidden'], sat: ['t_echo', 't_somnia'], art: ['a_starfall'],
    d: '流れ星の出現+200%・報酬×5', s: (S) => { S.starRate += 2; S.starPower += 4; } },
  { id: 'cb_time', name: '時の支配者', gear: ['c_chrono', 're_coll', 'w_coll'], sat: ['t_horiz', 't_hole'], art: ['a_time', 'a_rewind'],
    d: 'ボスの制限時間+30秒・時間経過で全ダメージ上昇', s: (S) => { S.bossTime += 30; S.timeGrow += 1; S.timeCap += 9; } },
];
/** 発動中の星辰の共鳴 */
export function activeCombos(meta) {
  if (!meta.gear || !meta.sats || !meta.arts) return [];
  const eq = new Set();
  for (const s in meta.gear.eq) { const it = meta.gear.inv.find((x) => x.u === meta.gear.eq[s]); if (it) eq.add(it.b); }
  const form = new Set(meta.sats.form || []);
  const arts = new Set(meta.arts.eq || []);
  return COMBOS.filter((c) => c.gear.some((g) => eq.has(g)) && c.sat.some((s) => form.has(s)) && c.art.some((a) => arts.has(a)));
}

// ───────────── 実績の追加 ─────────────
const A = (id, name, desc, reward, check, o = {}) => ACHIEVEMENTS.push({ id, name, desc, reward, check, ...o });
const tiers = (pre, cat, label, get, list, rewards, names, o = {}) => list.forEach((v, i) => A(`${pre}${i}`, names[i], label(v), rewards[i], (m) => get(m) >= v, { cat, ...(o[i] || {}) }));
let done = false;
export function installFeats() {
  if (done) return;
  done = true;
  // 既存の実績にカテゴリを付ける
  for (const a of ACHIEVEMENTS) if (!a.cat) a.cat = a.id.startsWith('d') ? 'depth' : a.id.startsWith('p') ? 'layer' : 'battle';
  // ── 進行 ──
  tiers('dp', 'depth', (v) => `深度${v}に到達`, (m) => m.best, [3000, 5000, 10000], [1e35, 1e50, 1e80], ['三千世界', '五千の深淵', '万層の果て']);
  tiers('kl', 'battle', (v) => `累計${v.toLocaleString()}体を撃破`, (m) => L(m).kills, [1e5, 1e6, 1e7], [5000, 1e5, 1e7], ['十万の破片', '百万の破片', '千万の破片'], { 0: { title: 'tt_breaker' } });
  tiers('bk', 'battle', (v) => `ボスを累計${v.toLocaleString()}体撃破`, (m) => L(m).bossKills, [1000, 10000], [1e5, 1e8], ['虚晶の宿敵', '虚晶の災厄'], { 0: { title: 'tt_hunter' } });
  tiers('tp', 'battle', (v) => `累計${v.toLocaleString()}回タップ`, (m) => L(m).taps, [1000, 10000, 1e5, 1e6], [10, 100, 2000, 1e5], ['指先の光', '光の指', '閃光の指', '神速の指']);
  tiers('cb', 'battle', (v) => `最大コンボ${v.toLocaleString()}`, (m) => L(m).maxCombo, [2000, 5000, 10000], [5000, 1e5, 1e7], ['二千手', '五千手', '万手'], { 0: { title: 'tt_combo' } });
  tiers('sr', 'battle', (v) => `流れ星を${v}個捕まえる`, (m) => L(m).stars, [500, 1000], [5000, 1e5], ['流星の友', '星降る夜']);
  tiers('gd', 'battle', (v) => `黄金の虚晶を${v}体倒す`, (m) => L(m).golden, [100, 1000], [500, 5e4], ['黄金の狩人', '黄金郷']);
  tiers('rn', 'battle', (v) => `ランを${v}回終える`, (m) => L(m).runs, [100, 500, 1000], [2000, 1e5, 1e7], ['百の旅路', '五百の旅路', '千の旅路'], { 0: { title: 'tt_novice' } });
  tiers('pt', 'battle', (v) => `累計${v}時間プレイ`, (m) => L(m).playTime / 3600, [1, 10, 50, 100], [100, 1e4, 1e7, 1e10], ['一刻', '十刻', '五十刻', '百刻']);
  tiers('tr', 'battle', (v) => `会心${v}段階を発生させる`, (m) => L(m).maxTier, [6, 7, 8], [1e5, 1e8, 1e12], ['無量会心', '那由他会心', '不可思議会心'], { 0: { title: 'tt_crit' } });
  tiers('hx', 'battle', (v) => `1撃で10の${v}乗ダメージ`, (m) => (L(m).maxHit ? L(m).maxHit.l : 0), [5000, 10000], [1e30, 1e50], ['五千桁の閃光', '万桁の閃光']);
  tiers('lp1', 'layer', (v) => `転生を累計${v}回`, (m) => n(L(m).pc[1]), [100], [1e8], ['輪廻の常連'], { 0: { title: 'tt_reborn' } });
  tiers('lp2', 'layer', (v) => `覚醒を累計${v}回`, (m) => n(L(m).pc[2]), [10], [1e10], ['幾度も目覚める者'], { 0: { title: 'tt_awake' } });
  tiers('lp3', 'layer', (v) => `超越を累計${v}回`, (m) => n(L(m).pc[3]), [10], [1e14], ['理を越え続ける者'], { 0: { title: 'tt_trans' } });
  tiers('lp4', 'layer', (v) => `次元昇華を累計${v}回`, (m) => n(L(m).pc[4]), [10], [1e18], ['次元の巡礼者'], { 0: { title: 'tt_dim' } });
  tiers('lp5', 'layer', (v) => `創世を累計${v}回`, (m) => n(L(m).pc[5]), [10], [1e25], ['幾千の創世'], { 0: { title: 'tt_creator' } });
  tiers('un', 'layer', (v) => `第${v + 1}宇宙に到達`, (m) => n(m.universe), [1, 4, 9], [1e22, 1e30, 1e40], ['新たな宇宙', '五つの宇宙', '十の宇宙']);
  // ── 装備 ──
  tiers('ge', 'gear', (v) => `装備を累計${v}個入手`, (m) => n(L(m).gearGot), [1, 10, 100, 500, 2000], [10, 100, 2000, 5e4, 1e6], ['初めての装備', '装備収集', '装備の山', '武器庫', '星の宝物庫'], { 2: { title: 'tt_collector' } });
  GR_ORDER.slice(1).forEach((k, i) => A('gr' + k, `${GRAR[k].name}の輝き`, `${GRAR[k].name}以上の装備を入手`, [20, 100, 1000, 1e5, 1e8, 1e12][i], (m) => n(L(m).gearRar) >= GRAR[k].i, { cat: 'gear' }));
  tiers('en', 'gear', (v) => `装備を累計${v}回強化`, (m) => n(L(m).enh), [10, 100, 1000], [50, 2000, 1e5], ['鍛える者', '鍛冶の心得', '鍛冶の極み'], { 1: { title: 'tt_smith' } });
  tiers('ev', 'gear', (v) => `装備を${v}回進化させる`, (m) => n(L(m).gEvo), [1, 10], [500, 5e4], ['真なる装備', '進化の探求']);
  tiers('aw', 'gear', (v) => `装備を${v}回覚醒させる`, (m) => n(L(m).gAwk), [1, 10], [1e4, 1e7], ['覚醒の装備', '覚醒の連鎖']);
  tiers('sv', 'gear', (v) => `装備を累計${v}個分解`, (m) => n(L(m).salv), [100, 1000], [500, 2e4], ['分解職人', '星屑の山']);
  tiers('cf', 'gear', (v) => `装備を${v}回製造`, (m) => n(L(m).craft), [1, 50], [100, 2e4], ['はじめての製造', '量産体制']);
  tiers('gs', 'gear', (v) => `装備のセット効果を${v}部位で発動`, (m) => n(L(m).setMax), [2, 4, 6], [200, 1e4, 1e10], ['揃いの装い', '聖装の完成', '創世の聖装']);
  tiers('gx', 'gear', (v) => `装備図鑑を${v}%埋める`, (m) => 100 * Object.keys((m.gear && m.gear.codex) || {}).length / BASES.length, [25, 50, 75, 100], [1000, 1e5, 1e8, 1e14], ['装備学者', '装備博士', '装備の権威', '万象の装備']);
  // ── 衛星・必殺技 ──
  tiers('so', 'sat', (v) => `衛星を${v}機所持`, (m) => Object.keys((m.sats && m.sats.own) || {}).length, [1, 5, 15, 30, SATS.length], [20, 500, 2e4, 1e7, 1e12], ['初めての衛星', '小さな艦隊', '星の艦隊', '大艦隊', '全ての衛星'], { 2: { title: 'tt_orbit' } });
  tiers('se', 'sat', (v) => `衛星を${v}回進化させる`, (m) => n(L(m).satEvo), [1, 10], [1000, 1e6], ['進化する衛星', '衛星工学の極み']);
  A('sfull', '全機出撃', '衛星を8機編成する', 1e8, (m) => (m.sats && m.sats.form.length) >= 8, { cat: 'sat' });
  A('smax', '最高の相棒', 'いずれかの衛星を最大レベルにする', 5000, (m) => n(L(m).satMaxed) >= 1, { cat: 'sat' });
  tiers('ao', 'sat', (v) => `必殺技を${v}種習得`, (m) => Object.keys((m.arts && m.arts.own) || {}).length, [3, 10, 20, ARTS.length], [50, 5000, 1e7, 1e14], ['技の心得', '技の探求者', '奥義の継承者', '全ての奥義']);
  tiers('au', 'sat', (v) => `必殺技を累計${v}回使う`, (m) => n(L(m).artUse), [100, 1000, 10000], [500, 5e4, 1e7], ['技を磨く', '技の熟達', '技の極意'], { 1: { title: 'tt_artist' } });
  A('aevo', '奥義開眼', '必殺技を進化させる', 1e5, (m) => n(L(m).artEvo) >= 1, { cat: 'sat' });
  // ── 宇宙探索 ──
  const areaCnt = (m) => Object.keys((m.area && m.area.clr) || {}).filter((k) => m.area.clr[k] > 0).length;
  tiers('ac', 'area', (v) => `${v}つの宙域を踏破`, areaCnt, [1, 4, 8, 12, AREAS.length], [500, 1e5, 1e9, 1e14, 1e20], ['最初の踏破', '星海を渡る', '八つの宙域', '十二の宙域', '全宙域踏破'], { 1: { title: 'tt_explorer' } });
  for (const a of AREAS) A('ar_' + a.id, `${a.name}踏破`, `${a.name}を踏破する`, a.hidden ? 1e10 : Math.max(100, 10 ** Math.min(20, 2 + a.hp * 0.5)), (m) => n(m.area && m.area.clr[a.id]) > 0, { cat: 'area', hid: !!a.hidden });
  A('ab500', '深淵の五百', '無限深淵で深度500に到達', 1e20, (m) => n(m.area && m.area.best.abyss) >= 500, { cat: 'area' });
  // ── ボス ──
  const spk = (m) => n(L(m).spKills);
  tiers('sp', 'boss', (v) => `特殊ボスを累計${v}体撃破`, spk, [1, 10, 100, 1000], [200, 1e4, 1e7, 1e12], ['特殊な獲物', '特殊ボス狩り', '百の強敵', '千の強敵'], { 2: { title: 'tt_slayer' } });
  for (const k in BOSS_KINDS) if (k !== 'raid') A('bk_' + k, `${BOSS_KINDS[k].name}を討つ`, `${BOSS_KINDS[k].name}を初めて倒す`, { area: 1000, guard: 500, rein: 2000, legend: 5000, myth: 1e7, genesis: 1e20, hidden: 1e5 }[k], (m) => n((L(m).spByKind || {})[k]) > 0, { cat: 'boss', hid: k === 'hidden' || k === 'genesis' });
  for (const b of SPB.filter((x) => x.kind === 'hidden')) A('hb_' + b.id, b.name, `${b.name}を倒す`, 1e6, (m) => !!(m.dex && m.dex.boss[b.id]), { cat: 'boss', hid: true, hint: b.hint, ...(b.id === 'hd_watcher' ? { title: 'tt_hidden' } : {}) });
  A('gdall', '五つの門', '世界の守護者を全て倒す', 1e18, (m) => SPB.filter((x) => x.kind === 'guard').every((x) => m.dex && m.dex.boss[x.id]), { cat: 'boss' });
  A('rnall', '輪廻の守り手', '輪廻の守護者を全て倒す', 1e25, (m) => SPB.filter((x) => x.kind === 'rein').every((x) => m.dex && m.dex.boss[x.id]), { cat: 'boss' });
  const bossPct = (m) => 100 * SPB.filter((x) => m.dex && m.dex.boss[x.id]).length / SPB.length;
  tiers('bx', 'boss', (v) => `ボス図鑑を${v}%埋める`, bossPct, [25, 50, 100], [1e4, 1e8, 1e20], ['ボス研究家', 'ボス博士', 'ボス大全']);
  A('fast3', '電光石火', '特殊ボスを3秒以内に倒す', 1e5, (m) => n(L(m).fastBoss) > 0 && L(m).fastBoss <= 3, { cat: 'boss' });
  // ── 特殊戦 ──
  tiers('rd', 'arena', (v) => `レイドを${v}回撃破`, (m) => n(L(m).raidClear), [1, 5, 25], [1e5, 1e8, 1e12], ['竜殺し', '竜殺しの英雄', '伝説の竜殺し'], { 0: { title: 'tt_raider' } });
  A('rdlv10', 'レイドの覇者', 'いずれかのレイドをLv10まで撃破', 1e15, (m) => n(L(m).raidLvMax) >= 10, { cat: 'arena' });
  tiers('br', 'arena', (v) => `ボスラッシュを${v}回制覇`, (m) => n(L(m).rushClear), [1, 10], [1e4, 1e7], ['連戦の勝者', '連戦の覇者']);
  tiers('ir', 'arena', (v) => `無限ボスラッシュで${v}連勝`, (m) => n(L(m).infBest), [20, 50, 100], [1e5, 1e9, 1e15], ['二十連勝', '五十連勝', '百連勝']);
  // ── 契約・研究・試練 ──
  tiers('ht', 'pact', (v) => `危険度${v}以上の契約で深度100に到達`, (m) => n(L(m).heatMax), [5, 10, 20, 30, 40], [1000, 1e5, 1e9, 1e14, 1e20], ['契約者', '危険な契約', '禁忌の契約', '破滅の契約', '深淵の契約者'], { 1: { title: 'tt_pact' } });
  tiers('lb', 'lab', (v) => `研究を${v}回完了`, (m) => Object.values((m.lab && m.lab.done) || {}).reduce((a, b) => a + b, 0), [1, 10, 50, RESEARCH.reduce((a, r) => a + r.max, 0)], [100, 1e4, 1e9, 1e16], ['研究の始まり', '研究者', '大研究者', '全ての研究'], { 1: { title: 'tt_scholar' } });
  tiers('rdt', 'lab', (v) => `研究データを累計${v.toLocaleString()}集める`, (m) => n(m.lab && m.lab.rdTotal), [1000, 100000], [1e4, 1e10], ['データ収集', 'データの海']);
  tiers('ck', 'layer', (v) => `試練を合計${v}段階達成`, (m) => n(L(m).chal), [50, 100], [1e20, 1e30], ['試練の常連', '試練の覇者']);
  // ── 隠し ──
  tiers('hf', 'hidden', (v) => `隠された要素を${v}個発見`, (m) => Object.keys((m.dex && m.dex.hid) || {}).length, [5, 15], [1e5, 1e12], ['秘密の探求者', '星の秘密'], { 0: { title: 'tt_lucky' } });
  for (const c of COMBOS) A('cmb_' + c.id, c.name, `星辰の共鳴「${c.name}」を発動させる`, 1e7, (m) => !!(m.dex && m.dex.hid['cb:' + c.id]), { cat: 'hidden', hid: true, hint: '特定の装備・衛星・必殺技を同時に身につけると、星々が共鳴するという。' });
  tiers('du', 'gear', (v) => `星屑を累計${v.toLocaleString()}集める`, (m) => n(L(m).dustTotal), [10000, 1000000], [1e4, 1e9], ['星屑集め', '星屑の海']);
  A('ttl10', '称号の収集家', '称号を10個獲得', 1e10, (m) => TITLES.filter((t) => ACHIEVEMENTS.some((a) => a.title === t.id && m.ach[a.id])).length >= 10, { cat: 'hidden', title: 'tt_master' });
  A('deepm', '深淵を歩む者', '深度1500に到達', 1e22, (m) => m.best >= 1500, { cat: 'depth', title: 'tt_deep' });
  A('nolife', '一縷の望み', 'ライフ1のまま、残り1秒以内にボスを倒す', 1e5, (m) => !!(m.dex && m.dex.hid['g:am_hidden']), { cat: 'hidden', hid: true, title: 'tt_survivor', hint: HINT_AM });
}
const HINT_AM = 'ライフが1つしか無い時に、ぎりぎりでボスを倒すと…';
/** 称号の所持状況 */
export function ownedTitles(meta) {
  const s = new Set();
  for (const a of ACHIEVEMENTS) if (a.title && meta.ach[a.id]) s.add(a.title);
  return TITLES.filter((t) => s.has(t.id));
}
export const ACH_CATS = { depth: '到達', battle: '戦闘', layer: '輪廻', gear: '装備', sat: '衛星・必殺技', area: '宇宙探索', boss: 'ボス', arena: '特殊戦', pact: '契約', lab: '研究', hidden: '隠し' };
export { M as mulText };
