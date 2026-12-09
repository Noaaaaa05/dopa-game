// ビルド共鳴: ランの構成から「型」を判定し、長所と短所を与える (同時に最大2つ)
// 判定は数秒ごと。値は控えめにして、型を作る楽しさと選択の意味を出す
const LG = Math.log10;

/** cond は 0 以上の「強さ」を返す (1 以上で成立)。強い順に2つまで発動 */
export const BUILDS = [
  { id: 'b_tap', name: '光撃の型', icon: 'tap', color: '#5ef0ff', pros: '光撃のダメージ×2', cons: '衛星DPS×0.8',
    cond: (g, r) => (r.mtr || 0) / 4, apply: (S) => { S.lgTap += LG(2); S.lgAuto += LG(0.8); } },
  { id: 'b_as', name: '自律の型', icon: 'laser', color: '#ffe9a8', pros: '自動光撃の回数×1.3', cons: '手動の光撃ダメージ×0.85',
    cond: (g) => (g.asRate ? g.asRate() : 0) / 8, apply: (S) => { S.asRateMul *= 1.3; S.manualLg = (S.manualLg || 0) + LG(0.85); } },
  { id: 'b_sat', name: '艦隊の型', icon: 'orbit', color: '#7dffb2', pros: '衛星DPS×2・衛星の攻撃速度+15%', cons: '光撃のダメージ×0.8',
    cond: (g, r) => (r.up.auto || 0) / Math.max(30, (r.up.tap || 0) * 1.1), apply: (S) => { S.lgAuto += LG(2); S.satSpd += 0.15; S.lgTap += LG(0.8); } },
  { id: 'b_crit', name: '会心連鎖の型', icon: 'crit', color: '#ffe14d', pros: '会心倍率×1.15・上位会心+5%', cons: 'コンボ上限-10%',
    cond: (g, r, S) => Math.min(S.critChance / 0.6, S.tierUp / 0.12), apply: (S) => { S.critDmgMul *= 1.15; S.tierUp += 0.05; S.comboCap = Math.floor(S.comboCap * 0.9); } },
  { id: 'b_multi', name: '多重星の型', icon: 'combo', color: '#ffb35c', pros: '多重攻撃+15%', cons: '会心率-5%',
    cond: (g, r, S) => S.doubleHit / 0.4, apply: (S) => { S.doubleHit += 0.15; S.critChance -= 0.05; } },
  { id: 'b_chase', name: '追撃の型', icon: 'chain', color: '#ff80ec', pros: '追撃の威力+40%・連鎖+1', cons: 'ボスの制限時間-2秒',
    cond: (g, r, S) => S.chase / 0.25, apply: (S) => { S.chaseMul += 0.4; S.chaseChain += 1; S.bossTime -= 2; } },
  { id: 'b_combo', name: '共鳴の型', icon: 'wave', color: '#ff6fd8', pros: 'コンボの効果×1.2', cons: 'コンボの猶予-0.3秒',
    cond: (g, r, S) => Math.min(S.comboCap / 160, (r.up.comboPow || 0) / 15), apply: (S) => { S.comboPer *= 1.2; S.comboWindow = Math.max(0.6, S.comboWindow - 0.3); } },
  { id: 'b_art', name: '秘技の型', icon: 'sparkle', color: '#c58bff', pros: '必殺技の再使用-15%・威力×2', cons: '光撃のダメージ×0.85',
    cond: (g, r) => ((g.equippedArts ? g.equippedArts().length : 0) / 3) * Math.min(1, ((r.up.artPow || 0) + (r.up.artCd || 0)) / 20), apply: (S) => { S.artCd /= 1.15; S.artPow += 1; S.lgTap += LG(0.85); } },
  { id: 'b_rush', name: '流星の型', icon: 'rush', color: '#ff7be6', pros: 'ラッシュ時間+2秒・倍率+1', cons: 'ラッシュ以外の衛星DPS×0.85',
    cond: (g, r) => ((r.up.rushPow || 0) + (r.up.rushGain || 0)) / 25, apply: (S) => { S.rushDur += 2; S.rushMul += 1; S.lgAuto += LG(0.85); } },
  { id: 'b_gold', name: '光子の型', icon: 'gain', color: '#7cc8ff', pros: '光子獲得×2・黄金の虚晶+3%', cons: '全ダメージ×0.9',
    cond: (g, r) => ((r.up.gain || 0) + (r.up.luck || 0) + (r.up.thrift || 0)) / 70, apply: (S) => { S.goldMul *= 2; S.goldenChance += 0.03; S.allMul *= 0.9; } },
  { id: 'b_gear', name: '収集家の型 (装備)', icon: 'weapon', color: '#ffc23d', pros: '素材×1.4・装備の出現+25%', cons: '星紋の選択肢-1 (最低3)',
    cond: (g, r) => ((g.gearSets || []).filter((x) => x.t > 0).length) * Math.min(1, (r.up.mats || 0) / 15), apply: (S) => { S.matMul *= 1.4; S.gearDrop *= 1.25; S.choices = Math.max(3, S.choices - 1); } },
  { id: 'b_cards', name: '収集家の型 (星紋)', icon: 'book', color: '#9ff3ff', pros: '持っている星紋1種ごとに全ダメージ+3% (最大×2.5)', cons: '星紋の強化に必要な枚数が増えやすい (リロール-1)',
    cond: (g) => (g.distinctCards ? g.distinctCards() : 0) / 22, apply: (S, g) => { S.allMul *= Math.min(2.5, 1 + 0.03 * g.distinctCards()); S.rerolls = Math.max(0, S.rerolls - 1); } },
  { id: 'b_boss', name: '討伐の型', icon: 'sword', color: '#ff5a6e', pros: 'ボスへのダメージ×1.5・ボスの制限時間+3秒', cons: '通常の敵の光子-20%',
    cond: (g, r, S) => Math.max((r.up.boss || 0) / 25, S.exec / 0.06), apply: (S) => { S.bossDmgMul *= 1.5; S.bossTime += 3; S.goldMul *= 0.8; } },
  { id: 'b_layer', name: '求道の型', icon: 'rebirth', color: '#c58bff', pros: '輪廻ポイント×1.25', cons: '光子獲得×0.8',
    cond: (g, r) => (g.layerUnlocked && g.layerUnlocked(1) ? 1 : 0) * Math.min(1.2, r.depth / 150) * (r.chal ? 0 : 1) * ((r.up.thrift || 0) + (r.up.luck || 0) > 10 ? 1 : 0.5), apply: (S) => { for (let k = 1; k <= 5; k++) S.ptRun[k] = (S.ptRun[k] || 0) + LG(1.25); S.goldMul *= 0.8; } },
  { id: 'b_idle', name: '放置の型', icon: 'auto', color: '#a8b4ff', pros: '自動光撃と衛星×1.5', cons: '手動の光撃ダメージ×0.5 (60秒触らないと成立)',
    cond: (g, r) => (r.stats.time - (r.lastTapT || 0) >= 60 ? 1.05 : 0), apply: (S) => { S.asLg += LG(1.5); S.lgAuto += LG(1.5); S.manualLg = (S.manualLg || 0) + LG(0.5); } },
  { id: 'b_hybrid', name: '均衡の型', icon: 'compare', color: '#ffffff', pros: '全ダメージ×1.3', cons: '他の型と同時に発動しない',
    cond: (g, r) => (r.hyb || 0), apply: (S) => { S.allMul *= 1.3; } },
];
export const BUILD_MAP = Object.fromEntries(BUILDS.map((b) => [b.id, b]));

/** 今の構成で成立する型 (強い順に最大2つ。均衡の型は単独) */
export function detectBuilds(g) {
  const r = g.run, S = g.S;
  if (!r || !S) return [];
  const sc = [];
  for (const b of BUILDS) {
    let v = 0;
    try { v = b.cond(g, r, S) || 0; } catch (e) { v = 0; }
    if (v >= 1) sc.push([b.id, v]);
  }
  sc.sort((a, b) => b[1] - a[1]);
  const hyb = sc.find((x) => x[0] === 'b_hybrid');
  if (hyb && hyb[1] >= (sc[0] ? sc[0][1] : 0)) return ['b_hybrid'];
  return sc.filter((x) => x[0] !== 'b_hybrid').slice(0, 2).map((x) => x[0]);
}
