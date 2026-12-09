// 宇宙探索 (宙域)・特殊ボス・レイド・契約のデータ。DOM 非依存。
import { fmtMulLog } from './util.js';

const lg = Math.log10;
const M = (l) => '×' + fmtMulLog(l);
const kadd = (S, kinds, v) => { for (const k of kinds) S.kindLg[k] = (S.kindLg[k] || 0) + v; };
const TAPK = ['tap', 'autotap', 'double', 'chase'], FIREK = ['burn', 'flare'], ICEK = ['shatter'], THK = ['thunder', 'chain'], SATK = ['auto', 'sat'];

// ───────────── 宙域 ─────────────
// x, y: 星域図上の位置 / goal: 踏破深度 / hp: 敵HPの追加 (log10) / req: 解放条件 (from: いずれかを踏破済み)
// rule: そのランに掛かる特殊ルール (S を書き換える)。ハードな宙域ほど星核・階層ポイントが増える (hp に比例)
const AR = (o) => o;
export const AREAS = [
  AR({ id: 'origin', name: '原初宇宙', icon: 'galaxy', hue: 205, hue2: 260, x: 500, y: 1240, goal: 100, hp: 0, links: ['crimson', 'zero'],
    d: '全てが始まった宇宙。8つのゾーンが巡り、深く潜るほど次元界へ通じる。', rd: '特殊ルールなし', rule: null }),
  AR({ id: 'crimson', name: '紅蓮銀河', icon: 'fire', hue: 12, hue2: 345, x: 270, y: 1060, goal: 80, hp: 1.5, req: { best: 70 }, links: ['storm', 'machina'],
    d: '星々が燃え盛る銀河。炎が力を増し、冷気は掻き消える。', rd: '燃焼・フレア×100 / 粉砕×0.01',
    rule: (S) => { kadd(S, FIREK, 2); kadd(S, ICEK, -2); },
    enemies: ['焔の胞子', '溶岩の甲殻獣', '灼熱の眼', '火輪の精'], boss: '紅蓮の巨像', mat: 'ember' }),
  AR({ id: 'zero', name: '絶対零度領域', icon: 'snow', hue: 195, hue2: 220, x: 730, y: 1060, goal: 90, hp: 2, req: { best: 70 }, links: ['storm', 'machina'],
    d: '時間すら凍りつく静寂の領域。冷気が鋭くなり、炎は燃え上がらない。', rd: '粉砕×100・ボスの制限時間+10秒 / 燃焼・フレア×0.01',
    rule: (S) => { kadd(S, ICEK, 2); kadd(S, FIREK, -2); S.bossTime += 10; },
    enemies: ['氷結の精', '霜の大狼', '凍てつく柱', '永久氷晶'], boss: '白銀の氷帝', mat: 'frost' }),
  AR({ id: 'storm', name: '雷鳴星域', icon: 'bolt', hue: 52, hue2: 230, x: 300, y: 860, goal: 110, hp: 3, req: { from: ['crimson', 'zero'] }, links: ['aurum', 'nebula'],
    d: '絶え間なく雷が走る星域。雷撃が連鎖しやすく、素手の攻撃は散らされる。', rd: '雷撃×100・連鎖+2 / タップ×0.1',
    rule: (S) => { kadd(S, THK, 2); S.thunderChains += 2; kadd(S, TAPK, -1); },
    enemies: ['雷雲の欠片', '帯電クラゲ', '稲妻の蛇', '避雷の巨人'], boss: '雷鳴の巨鳥', mat: 'spark' }),
  AR({ id: 'machina', name: '機械宇宙', icon: 'gear', hue: 150, hue2: 190, x: 700, y: 860, goal: 120, hp: 3.5, req: { from: ['crimson', 'zero'] }, links: ['aurum', 'nebula'],
    d: '機械仕掛けの星々。衛星が本来の力を発揮し、手で殴っても装甲は貫けない。', rd: '衛星×1000 / タップ×0.001',
    rule: (S) => { kadd(S, SATK, 3); kadd(S, TAPK, -3); },
    enemies: ['歯車の虫', '装甲ドローン', '機巧の番兵', '蒸気の巨兵'], boss: '機神の工廠', mat: 'cog' }),
  AR({ id: 'aurum', name: '黄金星団', icon: 'gem', hue: 44, hue2: 28, x: 260, y: 660, goal: 140, hp: 5, req: { from: ['storm', 'machina'] }, links: ['prism', 'void'],
    d: '黄金に輝く星団。富があふれるが、守りも堅い。', rd: '光子×1000・黄金の虚晶+10% / 敵がさらに硬い',
    rule: (S) => { S.lgGold += 3; S.goldenChance += 0.1; },
    enemies: ['金貨の群れ', '黄金の守護像', '砂金の竜', '宝石の亀'], boss: '黄金の大蛇', mat: 'gold' }),
  AR({ id: 'nebula', name: '暗黒星雲', icon: 'eye', hue: 270, hue2: 300, x: 740, y: 660, goal: 160, hp: 6, req: { from: ['storm', 'machina'] }, links: ['prism', 'void'],
    d: '光の届かない星雲。狙いは定まりにくいが、当たれば深く刺さる。', rd: '会心率×0.5 / 会心段階+1・会心倍率×2',
    rule: (S) => { S.critChance *= 0.5; S.critTierBonus += 1; S.critDmgMul *= 2; },
    enemies: ['闇の眼', '無貌の影', '星喰いの霧', '黒曜の騎士'], boss: '暗黒の魔眼', mat: 'dark' }),
  AR({ id: 'prism', name: '虹晶回廊', icon: 'wave', hue: 300, hue2: 180, x: 290, y: 460, goal: 200, hp: 8, req: { from: ['aurum', 'nebula'] }, links: ['mirror', 'collapse'],
    d: '光が七色に屈折する回廊。連撃が光を増幅するが、リズムを崩すと途切れる。', rd: 'コンボ1ごとの倍率×3 / コンボの猶予×0.6',
    rule: (S) => { S.comboPer *= 3; S.comboWindow *= 0.6; },
    enemies: ['虹色の蝶', 'プリズムの精', '光の屈折体', '虹晶ゴーレム'], boss: '虹晶の聖獣', mat: 'rainbow' }),
  AR({ id: 'void', name: '虚無空間', icon: 'eye', hue: 280, hue2: 250, x: 710, y: 460, goal: 220, hp: 9, req: { from: ['aurum', 'nebula'] }, links: ['mirror', 'collapse'],
    d: '何も無い空間。多くを持つほど力は薄れる。', rd: '星紋枠が10に / 星紋10種以下で全ダメージ×1000',
    rule: (S) => { S.slots = Math.min(S.slots, 10); S.loneMul *= 1000; },
    enemies: ['虚の残響', '空っぽの殻', '無の欠片', '消えかけの星'], boss: '虚無の番人', mat: 'null' }),
  AR({ id: 'mirror', name: '鏡界', icon: 'compare', hue: 210, hue2: 320, x: 300, y: 270, goal: 280, hp: 12, req: { from: ['prism', 'void'], pc: [1, 1] }, links: ['divine'],
    d: '全てが映し返される世界。衛星の力はタップに映り込み、衛星そのものは姿を消す。', rd: 'タップに衛星DPSの100%が加わる / 衛星が攻撃しない',
    rule: (S) => { S.tapFromAuto += 1; S.mirrorSats = true; },
    enemies: ['映し身', '逆さ月', '鏡写しの虚晶', '虚像の騎士'], boss: '反転の女王', mat: 'mirror' }),
  AR({ id: 'collapse', name: '崩壊次元', icon: 'gravity', hue: 18, hue2: 280, x: 700, y: 270, goal: 340, hp: 15, req: { from: ['prism', 'void'], pc: [1, 1] }, links: ['divine'],
    d: '崩れ続ける次元。時が経つほど力が溢れるが、ボスは待ってくれない。', rd: '1分ごとに全ダメージ+300%(最大×31) / ボスの制限時間×0.6',
    rule: (S) => { S.timeGrow += 3; S.timeCap += 30; S.bossTimeMul = (S.bossTimeMul || 1) * 0.6; },
    enemies: ['崩れる立方体', '位相の歪み', '砕けた星', '次元の泡'], boss: '崩壊の龍', mat: 'chaos' }),
  AR({ id: 'divine', name: '神域', icon: 'sparkle', hue: 50, hue2: 200, x: 500, y: 120, goal: 450, hp: 22, req: { from: ['mirror', 'collapse'], pc: [2, 1] }, links: ['end'],
    d: '神々の住まう領域。会心は神の領域に届くが、全てが恐ろしく硬い。', rd: '会心段階+2・会心段階の上限+2',
    rule: (S) => { S.critTierBonus += 2; S.tierCap += 2; },
    enemies: ['天使の残光', '聖なる番兵', '光輪の精', '神域の獅子'], boss: '熾天の番人', mat: 'halo' }),
  AR({ id: 'end', name: '終焉宇宙', icon: 'history', hue: 0, hue2: 30, x: 500, y: -60, goal: 550, hp: 28, req: { from: ['divine'], pc: [2, 1] }, links: ['genesis', 'abyss'],
    d: '終わりを迎えた宇宙。一度の過ちも許されないが、得られるものは計り知れない。', rd: '最大ライフ1・復活なし / 星核×100',
    rule: (S) => { S.oneLife = true; S.revive = 0; S.lgCore += 2; },
    enemies: ['灰の巨人', '終わりの残響', '燃え尽きた星', '黄昏の竜'], boss: '終焉の獣', mat: 'ash' }),
  AR({ id: 'genesis', name: '創世領域', icon: 'genesis', hue: 48, hue2: 0, x: 300, y: -240, goal: 700, hp: 40, req: { from: ['end'], pc: [3, 1] }, links: [],
    d: '宇宙が生まれる場所。全ての素材が手に入り、星紋の巡りが良い。', rd: '運+200%・全ての宙域素材が手に入る',
    rule: (S) => { S.luck += 2; S.allMats = true; },
    enemies: ['原初の火花', '星の胎児', '光の種子', '銀河の卵'], boss: '始原の巨神', mat: 'seed' }),
  AR({ id: 'abyss', name: '無限深淵', icon: 'gravity', hue: 245, hue2: 280, x: 700, y: -240, goal: 0, hp: 40, req: { from: ['end'], pc: [3, 1] }, links: [],
    d: '底の無い深淵。深度50ごとに敵がさらに硬くなる。どこまで潜れるかが全て。', rd: '深度50ごとに敵HP×10 / 報酬が深度に比例して増える',
    rule: null, endless: true,
    enemies: ['深淵の触手', '無限の眼', '底無しの口', '落ちてゆく星'], boss: '深淵の王', mat: 'abyss' }),
  AR({ id: 'dream', name: '夢幻宇宙', icon: 'star', hue: 320, hue2: 260, x: 120, y: 760, goal: 300, hp: 10, req: { from: ['storm', 'machina'] }, links: [], hidden: true,
    reveal: (m) => (m.life.stars || 0) >= 300 && Object.keys(m.area.clr || {}).length >= 4,
    hint: '流れ星を300個捕まえ、4つの宙域を踏破した者の夢に、その宇宙は現れる。',
    d: '夢と現の狭間にある宇宙。ボスを倒すたびに、別の宙域のルールが混ざり込む。', rd: 'ボスを倒すたび、他の宙域のルールが無作為に掛かる',
    rule: null, dream: true,
    enemies: ['眠り羊', '夢喰いの蝶', '浮かぶ時計', '揺り籠の星'], boss: '夢喰いバク', mat: 'dream' }),
];
export const AREA_MAP = Object.fromEntries(AREAS.map((a) => [a.id, a]));
export const DREAM_RULES = ['crimson', 'zero', 'storm', 'machina', 'aurum', 'nebula', 'prism', 'void', 'collapse'];
// 宙域の初踏破報酬
export const AREA_FIRST = {
  origin: { prism: 10, awk: 1 },
  crimson: { ember: 30, prism: 15, awk: 1, sat: 't_forge', art: 'a_inferno' },
  zero: { frost: 30, prism: 15, awk: 1, sat: 't_crys', art: 'a_zero' },
  storm: { spark: 30, prism: 20, awk: 1, sat: 't_thor', art: 'a_thor' },
  machina: { cog: 30, prism: 20, awk: 1, sat: 't_swarm', art: 'a_overdrive' },
  aurum: { gold: 30, prism: 25, awk: 2, sat: 't_aurum', art: 'a_harvest' },
  nebula: { dark: 30, prism: 25, awk: 2, sat: 't_eagle', art: 'a_void' },
  prism: { rainbow: 30, prism: 30, awk: 2, sat: 't_aurora', art: 'a_resonance' },
  void: { null: 30, prism: 30, awk: 2, sat: 't_hole', art: 'a_unseal' },
  mirror: { mirror: 30, prism: 40, awk: 3, sat: 't_harmo', art: 'a_mirror' },
  collapse: { chaos: 30, prism: 40, awk: 3, sat: 't_crush', art: 'a_collapse' },
  divine: { halo: 30, prism: 50, awk: 4, sat: 't_pallas', art: 'a_rewind' },
  end: { ash: 30, prism: 60, awk: 5, art: 'a_time' },
  genesis: { seed: 30, prism: 80, awk: 6, art: 'a_genesis' },
  abyss: { abyss: 30, prism: 80, awk: 6, sat: 't_horiz' },
  dream: { dream: 30, prism: 40, awk: 3, sat: 't_somnia', art: 'a_eclipse' },
};
export function areaUnlocked(meta, a) {
  if (!a.req) return true;
  if (a.hidden && !(meta.area.clr[a.id] || a.reveal(meta))) return false;
  const q = a.req;
  if (q.best && meta.best < q.best) return false;
  if (q.pc && (meta.life.pc[q.pc[0]] || 0) < q.pc[1]) return false;
  if (q.from && !q.from.some((id) => (meta.area.clr[id] || 0) > 0)) return false;
  return true;
}
export function areaReqText(a) {
  const q = a.req || {};
  const out = [];
  if (q.best) out.push(`最高深度${q.best}`);
  if (q.from) out.push(q.from.map((id) => AREA_MAP[id].name).join('か') + 'を踏破');
  if (q.pc) out.push(['', '転生', '覚醒', '超越', '次元昇華', '創世'][q.pc[0]] + 'する');
  return out.join('・');
}
/** 宙域のゾーン表示 (原初宇宙以外) */
export function areaZone(a, depth) {
  const zi = Math.floor((depth - 1) / 10);
  const cyc = Math.floor(zi / 4);
  return {
    index: zi, cycle: cyc, area: a.id,
    name: `${a.name} 第${zi + 1}層`,
    hue: (a.hue + cyc * 11) % 360, hue2: (a.hue2 + cyc * 11) % 360,
    boss: a.boss, enemies: a.enemies, baseIndex: (zi + AREAS.indexOf(a)) % 8,
  };
}
/** 宙域による敵HP補正 (log10) */
export function areaHpLog(a, depth, labLv = 0) {
  if (!a || !a.hp) return 0;
  let h = a.hp * (1 - 0.1 * labLv);
  if (a.endless) h += Math.floor(depth / 50);
  if (a.id === 'aurum') h += 1;
  return h;
}

// ───────────── 特殊ボス ─────────────
// ab (能力): regen 毎秒の回復率 / barrier 最大HPに対する障壁 / absorb 吸収する属性 / weak 弱点属性 /
//   critRes 会心耐性 / tapRes タップ耐性 / satRes 衛星耐性 / cap 1撃の上限(最大HP比) / haste 時間の流れ /
//   summon 召喚体の数 / seal 必殺技の封印 / forms 形態数 / timeRes 時間操作無効 / pctRes 割合ダメージ無効 / mirror タップと衛星の耐性が交互に入れ替わる
export const BOSS_KINDS = {
  area: { name: '宙域の主', color: '#ffb35c' },
  guard: { name: '世界の守護者', color: '#7cc8ff' },
  rein: { name: '輪廻の守護者', color: '#c58bff' },
  legend: { name: '伝説の魔物', color: '#ffcc4d' },
  myth: { name: '神話の魔物', color: '#ff5f7e' },
  genesis: { name: '創世級', color: '#ffffff' },
  hidden: { name: '隠しボス', color: '#ff9df0' },
  raid: { name: 'レイドボス', color: '#ff5a6e' },
};
export const ABIL = {
  regen: { name: '再生', icon: 'heal', d: (v) => `毎秒最大HPの${(v * 100).toFixed(1)}%回復` },
  barrier: { name: '障壁', icon: 'shield', d: (v) => `最大HPの${Math.round(v * 100)}%の障壁。超会心以上か次元斬で貫ける` },
  absorb: { name: '吸収', icon: 'eye', d: (v) => `${{ fire: '焔', frost: '氷', thunder: '雷', all: '全属性' }[v]}のダメージを吸収して回復` },
  weak: { name: '弱点', icon: 'target', d: (v) => `${{ fire: '焔', frost: '氷', thunder: '雷', tap: 'タップ', sat: '衛星', art: '必殺技' }[v]}に弱い(×100)` },
  critRes: { name: '会心耐性', icon: 'crit', d: () => '会心の効果が半分' },
  tapRes: { name: 'タップ耐性', icon: 'tap', d: () => 'タップのダメージ×0.01' },
  satRes: { name: '衛星耐性', icon: 'sat', d: () => '衛星のダメージ×0.01' },
  cap: { name: '被ダメ上限', icon: 'seal', d: (v) => `1撃で最大HPの${(v * 100).toFixed(1)}%までしか受けない` },
  haste: { name: '加速', icon: 'hourglass', d: (v) => `制限時間が${v}倍速で減る` },
  summon: { name: '召喚', icon: 'skull', d: (v) => `${v}体の眷属を呼び、眷属がいる間は被ダメージ×0.1` },
  seal: { name: '封印', icon: 'lock', d: () => '定期的に必殺技を封印する' },
  forms: { name: '形態変化', icon: 'awaken', d: (v) => `${v}つの形態を持つ` },
  timeRes: { name: '時間耐性', icon: 'clock', d: () => '時間停止・巻き戻しが効かない' },
  pctRes: { name: '割合耐性', icon: 'gravity', d: () => '割合ダメージが効かない' },
  mirror: { name: '鏡写し', icon: 'compare', d: () => 'タップ耐性と衛星耐性が8秒ごとに入れ替わる' },
};
const B = (id, name, kind, hp, time, ab, o = {}) => ({ id, name, kind, hp, time, ab, ...o });
export const SPB = [
  // 宙域の主 (宙域ランで深度50ごと・踏破深度で出現)
  B('ar_crimson', '紅蓮帝イグニス', 'area', 1.5, 1.2, { absorb: 'frost', regen: 0.01 }, { area: 'crimson', gear: 'w_ignis' }),
  B('ar_zero', '氷河帝グラキエス', 'area', 1.5, 1.2, { absorb: 'fire', barrier: 0.25 }, { area: 'zero', gear: 'c_glacies' }),
  B('ar_storm', '雷帝フルグル', 'area', 2, 1.2, { tapRes: 1, haste: 1.3, weak: 'thunder' }, { area: 'storm', gear: 'r_fulgur' }),
  B('ar_machina', '機神帝マキナス', 'area', 2, 1.2, { summon: 3, weak: 'sat' }, { area: 'machina', gear: 'e_machinus' }),
  B('ar_aurum', '黄金獅子レオ', 'area', 2.5, 1.2, { regen: 0.015, forms: 2 }, { area: 'aurum', gear: 'am_leo' }),
  B('ar_nebula', '冥星ノクス', 'area', 2.5, 1.2, { critRes: 1, seal: 1 }, { area: 'nebula' }),
  B('ar_prism', '虹晶竜イリス', 'area', 3, 1.3, { cap: 0.03, forms: 2 }, { area: 'prism' }),
  B('ar_void', '虚空王ヴァクウス', 'area', 3, 1.3, { absorb: 'all', barrier: 0.3 }, { area: 'void', gear: 're_vacuus' }),
  B('ar_mirror', '鏡の女王スペクラ', 'area', 3.5, 1.3, { mirror: 1, forms: 2 }, { area: 'mirror' }),
  B('ar_collapse', '崩壊龍ルイナ', 'area', 3.5, 1.3, { haste: 1.4, regen: 0.015, forms: 2 }, { area: 'collapse' }),
  B('ar_divine', '熾天使セラフ', 'area', 4, 1.4, { barrier: 0.4, critRes: 1, seal: 1 }, { area: 'divine' }),
  B('ar_end', '終焉の獣テロス', 'area', 4, 1.4, { haste: 1.5, forms: 3, summon: 3 }, { area: 'end' }),
  B('ar_genesis', '原初神アルケー', 'area', 5, 1.5, { barrier: 0.3, regen: 0.01, forms: 3, timeRes: 1 }, { area: 'genesis' }),
  B('ar_abyss', '深淵王アビス', 'area', 4, 1.5, { regen: 0.01, cap: 0.05, summon: 4 }, { area: 'abyss' }),
  B('ar_dream', '夢喰いバク', 'area', 3, 1.3, { dream: 1, forms: 2 }, { area: 'dream' }),
  // 世界の守護者 (原初宇宙の節目の深度)
  B('gd_1', '第一の門・星門のゴーレム', 'guard', 1, 1.2, { barrier: 0.2 }, { depth: 100 }),
  B('gd_2', '第二の門・双子星の番兵', 'guard', 1.5, 1.2, { summon: 2, regen: 0.008 }, { depth: 250 }),
  B('gd_3', '第三の門・時計塔の巨人', 'guard', 2, 1.3, { haste: 1.3, timeRes: 1, forms: 2 }, { depth: 500 }),
  B('gd_4', '第四の門・次元の監視者', 'guard', 2.5, 1.4, { cap: 0.04, barrier: 0.3, seal: 1 }, { depth: 1000 }),
  B('gd_5', '第五の門・宇宙樹ユグド', 'guard', 3, 1.5, { regen: 0.015, forms: 3, summon: 3, pctRes: 1 }, { depth: 2000 }),
  // 輪廻の守護者 (各階層リセットの解放深度)
  B('rn_1', '転生の門番', 'rein', 1.2, 1.2, { regen: 0.01, critRes: 1 }, { layer: 1 }),
  B('rn_2', '覚醒の門番', 'rein', 1.8, 1.3, { barrier: 0.3, forms: 2 }, { layer: 2 }),
  B('rn_3', '超越の門番', 'rein', 2.4, 1.3, { mirror: 1, haste: 1.2 }, { layer: 3 }),
  B('rn_4', '次元の門番', 'rein', 3, 1.4, { cap: 0.03, summon: 3, seal: 1 }, { layer: 4 }),
  B('rn_5', '創世の門番', 'rein', 3.6, 1.5, { forms: 3, regen: 0.012, timeRes: 1, pctRes: 1 }, { layer: 5 }),
  // 伝説 (深度80以降のボスがまれに入れ替わる)
  B('lg_wander', 'さまよう星喰い', 'legend', 1.2, 1.2, { regen: 0.01 }, { minD: 80 }),
  B('lg_knight', '流星の騎士', 'legend', 1.2, 1.2, { critRes: 1, weak: 'thunder' }, { minD: 80 }),
  B('lg_giant', '黒鉄の巨人', 'legend', 1.5, 1.3, { tapRes: 1, weak: 'fire' }, { minD: 120 }),
  B('lg_wyrm', '銀翼の天竜', 'legend', 1.5, 1.3, { satRes: 1, weak: 'frost' }, { minD: 120 }),
  // 神話 (覚醒後・深度300以降)
  B('my_jorm', '神話の蛇ヨルム', 'myth', 2.5, 1.3, { regen: 0.02, forms: 2 }, { minD: 300, pc: 2 }),
  B('my_astrea', '天秤の神アストレア', 'myth', 2.5, 1.3, { mirror: 1, cap: 0.05 }, { minD: 300, pc: 2 }),
  B('my_chronos', '時の神クロノス', 'myth', 3, 1.4, { haste: 1.6, timeRes: 1 }, { minD: 400, pc: 2 }),
  // 創世級
  B('gn_echo', '創世の残響', 'genesis', 5, 1.6, { barrier: 0.4, forms: 3, regen: 0.01, pctRes: 1, timeRes: 1 }, { minD: 1500, pc: 5 }),
  // 隠しボス (特定の条件でボスと入れ替わる)
  B('hd_watcher', '虚ろな観測者', 'hidden', 1.5, 1.3, { critRes: 1, cap: 0.05 }, { hint: '深度77以降で、ちょうど7種類の星紋を持ってボスに挑むと…' }),
  B('hd_tyrant', '黄金の暴君', 'hidden', 1.5, 1.3, { regen: 0.02, weak: 'tap' }, { hint: '1回の出撃で黄金の虚晶を7体倒した後、深度50以降のボスで…' }),
  B('hd_ghost', '星の亡霊', 'hidden', 2, 1.3, { tapRes: 1, weak: 'sat' }, { hint: '深度120以降、60秒以上タップせずにボスを迎えると…' }),
  B('hd_asura', '千手の修羅', 'hidden', 2, 1.3, { satRes: 1, weak: 'tap', haste: 1.2 }, { hint: 'コンボを1000以上繋いだままボスを迎えると…' }),
];
export const SPB_MAP = Object.fromEntries(SPB.map((b) => [b.id, b]));
// レイドボス (特殊戦)
export const RAIDS = [
  { id: 'rd_draco', name: '星喰竜ドラコ', icon: 'raid', color: '#ff5a6e', hp: 3, forms: 3, ab: { regen: 0.006, barrier: 0.15 }, d: '星を喰らう古竜。炎に弱い。', weak: 'fire' },
  { id: 'rd_ark', name: '機神アーク', icon: 'engine', color: '#7dffb2', hp: 3.5, forms: 3, ab: { summon: 4, tapRes: 1 }, d: '眷属の機兵を次々と送り出す古代兵器。衛星で戦え。', weak: 'sat' },
  { id: 'rd_titan', name: '虚無の巨神', icon: 'eye', color: '#b47bff', hp: 4, forms: 3, ab: { cap: 0.02, critRes: 1 }, d: '一撃では崩せない巨体。手数で削れ。', weak: 'thunder' },
  { id: 'rd_seraph', name: '堕天の女王', icon: 'sparkle', color: '#fff4c4', hp: 4.5, forms: 3, ab: { mirror: 1, seal: 1, haste: 1.2 }, d: 'タップと衛星への耐性を入れ替える気まぐれな女王。', weak: 'art', req: 2 },
];
export const RAID_MAP = Object.fromEntries(RAIDS.map((r) => [r.id, r]));

// ───────────── 契約 ─────────────
// heat: 危険度。合計危険度に応じて星核・素材・装備・階層ポイントの報酬が増える
const C = (id, name, icon, heat, d, apply, o = {}) => ({ id, name, icon, heat, d, apply, ...o });
export const PACTS = [
  C('pc_heavy', '重装の契約', 'shield', 1, '敵のHP×10', (S) => { S.hpLgAdd2 += 1; }),
  C('pc_steel', '鋼鉄の契約', 'shield', 3, '敵のHP×1000', (S) => { S.hpLgAdd2 += 3; }, { req: 5 }),
  C('pc_brief', '刹那の契約', 'clock', 2, 'ボスの制限時間-30%', (S) => { S.bossTimeMul = (S.bossTimeMul || 1) * 0.7; }),
  C('pc_blind', '盲目の契約', 'eye', 2, '会心率-50%', (S) => { S.critChance *= 0.5; }),
  C('pc_rust', '錆の契約', 'sat', 1, '衛星のダメージ×0.1', (S) => { kadd(S, SATK, -1); }),
  C('pc_frail', '脆弱の契約', 'heart', 2, '最大ライフ-1', (S) => { S.lives -= 1; }),
  C('pc_drain', '枯渇の契約', 'photon', 1, '光子獲得×0.1', (S) => { S.lgGold -= 1; }),
  C('pc_narrow', '選別の契約', 'card', 2, '星紋の選択肢-1', (S) => { S.choices -= 1; }),
  C('pc_sealcard', '封紋の契約', 'lock', 2, '星紋枠-10', (S) => { S.slots -= 10; }),
  C('pc_silence', '沈黙の契約', 'seal', 2, '必殺技のクールタイム×2', (S) => { S.artCd *= 2; }),
  C('pc_stagnant', '停滞の契約', 'rush', 1, 'ラッシュゲージの上昇×0.5', (S) => { S.rushGain *= 0.5; }),
  C('pc_frozen', '凍結の契約', 'combo', 1, 'コンボ上限-50%', (S) => { S.comboCap = Math.floor(S.comboCap * 0.5); }),
  C('pc_lonely', '孤独の契約', 'orbit', 3, '衛星の編成が1機だけになる', (S) => { S.satMax = 1; }, { req: 5 }),
  C('pc_bind', '呪縛の契約', 'weapon', 3, '装備の主能力が半分になる', (S) => { S.gearHalf = true; }, { req: 5 }),
  C('pc_tyrant', '覇者の契約', 'heal', 3, '全てのボスが再生能力を持つ', (S) => { S.bossAb.regen = 0.008; }, { req: 8 }),
  C('pc_wall', '障壁の契約', 'shield', 3, '全てのボスが障壁を持つ', (S) => { S.bossAb.barrier = 0.2; }, { req: 8 }),
  C('pc_swarm', '増殖の契約', 'skull', 1, 'ステージの必要撃破数+2', (S) => { S.need -= 2; }),
  C('pc_frenzy', '狂乱の契約', 'skull', 3, 'ボスのHP×100', (S) => { S.lgBoss += 2; }, { req: 10 }),
  C('pc_starless', '無星の契約', 'shoot', 1, '流れ星が出現しない', (S) => { S.noStar = true; }),
  C('pc_poor', '貧者の契約', 'gem', 1, '黄金の虚晶が出現しない', (S) => { S.goldenChance = 0; S.noGolden = true; }),
  C('pc_unlucky', '不運の契約', 'luck', 1, '運-50%', (S) => { S.luck -= 0.5; }),
  C('pc_judgement', '断罪の契約', 'flag', 4, 'ボスの時間切れで即座にラン終了', (S) => { S.judgement = true; }, { req: 15 }),
  C('pc_timer', '時限の契約', 'hourglass', 2, 'ランは15分で終了する', (S) => { S.runLimit = 900; }, { req: 10 }),
  C('pc_abyss', '深淵の契約', 'gravity', 4, '深度100ごとに敵のHPがさらに×10', (S) => { S.deepHp = 1; }, { req: 20 }),
];
export const PACT_MAP = Object.fromEntries(PACTS.map((p) => [p.id, p]));
export function pactHeat(ids) { let h = 0; for (const id of ids || []) if (PACT_MAP[id]) h += PACT_MAP[id].heat; return h; }
export function pactReward(h) {
  return { core: lg(1 + 0.25 * h), pt: lg(1 + 0.08 * h), mat: 0.1 * h, luck: 0.05 * h };
}
export function pactRewardText(h) {
  const r = pactReward(h);
  return `星核${M(r.core)}・階層ポイント${M(r.pt)}・素材+${Math.round(r.mat * 100)}%・装備の高レア率+${Math.round(r.luck * 100)}%`;
}
