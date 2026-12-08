// 星間研究所: 研究データ(RD)を払って研究を始めると、実時間の経過で完了する (ゲームを閉じていても進む)。
// 研究は進行を「縛る」ものではなく、利便性・新しい遊び方・追加の伸びしろを与える。
import { fmtMulLog } from './util.js';

const lg = Math.log10;
const M = (l) => '×' + fmtMulLog(l);
const pc = (x) => `${Math.round(x * 100)}%`;

export const LAB_CATS = [
  { id: 'atk', name: '攻撃理論', icon: 'sword', color: '#ff8a5c' },
  { id: 'sat', name: '衛星工学', icon: 'sat', color: '#6dffb0' },
  { id: 'crit', name: '会心学', icon: 'crit', color: '#ffe14d' },
  { id: 'live', name: '生存術', icon: 'heart', color: '#ff7fa8' },
  { id: 'card', name: '星紋学', icon: 'card', color: '#c58bff' },
  { id: 'boss', name: '討伐学', icon: 'skull', color: '#ff5a6e' },
  { id: 'loop', name: '周回学', icon: 'rebirth', color: '#7cc8ff' },
  { id: 'forge', name: '鍛冶学', icon: 'hammer', color: '#ffc23d' },
  { id: 'area', name: '宙域学', icon: 'map', color: '#9ff3ff' },
  { id: 'auto', name: '自動化', icon: 'auto', color: '#b47bff' },
];
// rd: 最初のコスト / t: 最初の所要秒 / g: Lvごとの増加率 / req: 前提研究 / s: ラン中の能力 / p: 永続ボーナス
const R = (id, cat, name, max, rd, t, g, d, o = {}) => ({ id, cat, name, max, rd, t, g, d, ...o });
export const RESEARCH = [
  R('at_tap', 'atk', '打撃理論', 5, 10, 120, 2.2, (lv) => `タップダメージ${M(lg(3) * lv)}`, { s: (S, lv) => { S.lgTap += lg(3) * lv; } }),
  R('at_all', 'atk', '総合火力論', 5, 30, 300, 2.3, (lv) => `全ダメージ${M(lg(2) * lv)}`, { req: ['at_tap'], s: (S, lv) => { S.lgAll += lg(2) * lv; } }),
  R('at_elem', 'atk', '属性工学', 3, 60, 900, 2.5, (lv) => `焔・雷・氷のダメージ${M(lg(5) * lv)}`, { req: ['at_tap'], s: (S, lv) => { S.lgElemAdd += lg(5) * lv; } }),
  R('at_double', 'atk', '連撃理論', 3, 80, 1200, 2.5, (lv) => `タップの2回攻撃+${5 * lv}%`, { req: ['at_all'], s: (S, lv) => { S.doubleHit += 0.05 * lv; } }),
  R('at_art', 'atk', '必殺技研究', 3, 100, 1800, 2.5, (lv) => `必殺技のダメージ${M(lg(3) * lv)}`, { req: ['at_all'], sys: 'arts', s: (S, lv) => { S.artPow += lg(3) * lv; } }),
  R('at_link', 'atk', '衛星連携', 2, 200, 3600, 3, (lv) => `タップに衛星DPSの${5 * lv}%が加わる`, { req: ['at_double'], s: (S, lv) => { S.tapFromAuto += 0.05 * lv; } }),

  R('st_orbit', 'sat', '軌道力学', 5, 10, 120, 2.2, (lv) => `衛星DPS${M(lg(3) * lv)}`, { s: (S, lv) => { S.lgAuto += lg(3) * lv; } }),
  R('st_slot1', 'sat', '編成拡張I', 1, 80, 1800, 1, () => '衛星の編成枠+1', { req: ['st_orbit'], sys: 'sats' }),
  R('st_slot2', 'sat', '編成拡張II', 1, 600, 7200, 1, () => '衛星の編成枠+1', { req: ['st_slot1', 'st_maint'], sys: 'sats' }),
  R('st_maint', 'sat', '衛星整備', 3, 60, 900, 2.5, (lv) => `衛星の強化に必要な星屑-${15 * lv}%`, { req: ['st_orbit'], sys: 'sats' }),
  R('st_speed', 'sat', '高速演算', 3, 120, 1800, 2.5, (lv) => `衛星の攻撃速度+${10 * lv}%`, { req: ['st_slot1'], sys: 'sats', s: (S, lv) => { S.satSpd += 0.1 * lv; } }),

  R('cr_stat', 'crit', '会心統計', 5, 15, 180, 2.2, (lv) => `会心率+${2 * lv}%`, { s: (S, lv) => { S.critChance += 0.02 * lv; } }),
  R('cr_amp', 'crit', '会心増幅', 5, 30, 400, 2.3, (lv) => `会心倍率+${(0.3 * lv).toFixed(1)}`, { req: ['cr_stat'], s: (S, lv) => { S.critDmg += 0.3 * lv; } }),
  R('cr_tier', 'crit', '段階理論', 1, 400, 7200, 1, () => '会心段階の上限+1', { req: ['cr_amp'], s: (S) => { S.tierCap += 1; } }),
  R('cr_alch', 'crit', '会心錬金', 3, 80, 1200, 2.5, (lv) => `会心のたび、敵${(0.2 * lv).toFixed(1)}体分×段階の光子`, { req: ['cr_stat'], s: (S, lv) => { S.alchemy += 0.2 * lv; } }),

  R('lv_life', 'live', '延命術', 2, 50, 900, 3, (lv) => `最大ライフ+${lv}`, { s: (S, lv) => { S.lives += lv; } }),
  R('lv_time', 'live', '時間延長', 5, 20, 300, 2.2, (lv) => `ボスの制限時間+${3 * lv}秒`, { s: (S, lv) => { S.bossTime += 3 * lv; } }),
  R('lv_guard', 'live', '不屈', 3, 80, 1200, 2.5, (lv) => `時間切れでライフを失わない確率+${5 * lv}%`, { req: ['lv_life'], s: (S, lv) => { S.guard += 0.05 * lv; } }),
  R('lv_revive', 'live', '再起', 1, 300, 5400, 1, () => '復活+1回', { req: ['lv_guard'], s: (S) => { S.revive += 1; } }),

  R('cd_luck', 'card', '星紋解析', 5, 15, 240, 2.2, (lv) => `運+${10 * lv}%`, { s: (S, lv) => { S.luck += 0.1 * lv; } }),
  R('cd_reroll', 'card', 'リロール研究', 3, 40, 600, 2.5, (lv) => `リロール+${lv}`, { req: ['cd_luck'], s: (S, lv) => { S.rerolls += lv; } }),
  R('cd_choice', 'card', '選択肢拡張', 1, 500, 10800, 1, () => '星紋の選択肢+1', { req: ['cd_reroll'], s: (S) => { S.choices += 1; } }),
  R('cd_evo', 'card', '進化研究', 3, 100, 1800, 2.5, (lv) => `星紋の進化・覚醒の特典×${(1 + 0.2 * lv).toFixed(1)}`, { req: ['cd_luck'], s: (S, lv) => { S.evoBoost *= 1 + 0.2 * lv; } }),

  R('bs_dmg', 'boss', 'ボス解析', 5, 20, 300, 2.2, (lv) => `ボスへのダメージ${M(lg(2) * lv)}`, { s: (S, lv) => { S.bossDmgMul *= 2 ** lv; } }),
  R('bs_sp', 'boss', '特殊ボス研究', 3, 80, 1200, 2.5, (lv) => `特殊ボスへのダメージ${M(lg(3) * lv)}`, { req: ['bs_dmg'], s: (S, lv) => { S.spBossDmg *= 3 ** lv; } }),
  R('bs_key', 'boss', '鍵の複製', 2, 150, 3600, 2.5, (lv) => `特殊戦の鍵の上限+${lv}`, { req: ['bs_dmg'], sys: 'arena' }),
  R('bs_loot', 'boss', '戦利品学', 3, 120, 2400, 2.5, (lv) => `特殊ボスの素材+${30 * lv}%`, { req: ['bs_sp'] }),

  R('lp_core', 'loop', '星核効率', 5, 20, 300, 2.3, (lv) => `獲得星核${M(lg(1.5) * lv)}`, { s: (S, lv) => { S.lgCore += lg(1.5) * lv; } }),
  R('lp_pt', 'loop', '階層理論', 5, 60, 900, 2.4, (lv) => `全ての階層ポイント×${(1.2 ** lv).toFixed(2)}`, { req: ['lp_core'], s: (S, lv) => { for (let k = 1; k <= 5; k++) S.ptRun[k] += lg(1.2) * lv; } }),
  R('lp_off', 'loop', '放置理論', 4, 40, 900, 2.5, (lv) => `放置報酬の上限+${2 * lv}時間・研究の放置上限+${3 * lv}時間`, { p: (P, lv) => { P.offCap += 2 * lv; } }),
  R('lp_rd', 'loop', '研究効率', 4, 30, 600, 2.4, (lv) => `研究データの獲得量+${25 * lv}%`, { s: (S, lv) => { S.rdMul += 0.25 * lv; } }),

  R('fg_enh', 'forge', '鍛冶術', 3, 30, 600, 2.4, (lv) => `装備の強化に必要な星屑-${10 * lv}%`, { sys: 'forge' }),
  R('fg_salv', 'forge', '分解効率', 3, 30, 600, 2.4, (lv) => `分解で得る星屑+${25 * lv}%`, { sys: 'forge' }),
  R('fg_lock', 'forge', '追加能力の固定', 1, 120, 2400, 1, () => '再抽選のとき追加能力を固定できるようになる', { req: ['fg_enh'], sys: 'forge' }),
  R('fg_area', 'forge', '宙域レシピ', 1, 200, 3600, 1, () => '宙域素材から、その宙域限定の装備を製造できる', { req: ['fg_salv'], sys: 'forge' }),
  R('fg_synth', 'forge', '星屑圧縮', 2, 100, 1800, 2.5, (lv) => `素材合成の必要数-${20 * lv}%`, { req: ['fg_salv'], sys: 'forge' }),

  R('ar_nav', 'area', '宙域航法', 3, 60, 1200, 2.5, (lv) => `宙域の敵HP補正-${10 * lv}%`, { sys: 'map' }),
  R('ar_mat', 'area', '素材探知', 5, 30, 600, 2.3, (lv) => `素材の獲得量+${20 * lv}%`, { s: (S, lv) => { S.matMul += 0.2 * lv; } }),
  R('ar_rew', 'area', '踏破報酬', 2, 150, 3600, 2.5, (lv) => `宙域の再踏破報酬×${1 + 0.5 * lv}`, { req: ['ar_nav'], sys: 'map' }),
  R('ar_drop', 'area', '限定品探索', 3, 100, 1800, 2.5, (lv) => `装備のドロップ率+${15 * lv}%`, { req: ['ar_mat'], s: (S, lv) => { S.gearDrop += 0.15 * lv; } }),

  R('au_salv', 'auto', '自動分解', 1, 20, 300, 1, () => '設定したレア度以下の装備を、拾った時に自動で分解できる', { sys: 'forge' }),
  R('au_equip', 'auto', '自動装備', 1, 40, 600, 1, () => '今の装備より強い装備を拾うと自動で装備できる', { sys: 'gear' }),
  R('au_art', 'auto', '自動詠唱', 1, 60, 900, 1, () => '必殺技ごとに条件を決めて自動で発動できる', { sys: 'arts' }),
  R('au_sat', 'auto', '自動整備', 1, 80, 1200, 1, () => '星屑が余ったとき編成中の衛星を自動で強化できる', { req: ['st_maint'], sys: 'sats' }),
  R('au_synth', 'auto', '自動合成', 1, 80, 1200, 1, () => '星屑が貯まると自動で光晶に合成できる', { req: ['fg_synth'], sys: 'forge' }),
  R('au_lab', 'auto', '自動研究', 1, 150, 2400, 1, () => '研究が空いたとき、安い研究を自動で始められる'),
  R('au_q2', 'auto', '研究枠拡張', 1, 300, 5400, 1, () => '同時に進められる研究+1', { req: ['au_lab'] }),
  R('au_preset', 'auto', 'ビルド記録', 2, 60, 900, 2.5, (lv) => `ビルドプリセットの枠+${lv}`),
  R('au_stop', 'auto', '停止条件', 1, 100, 1800, 1, () => '自動周回の停止条件(高レア装備・新記録・特殊ボス)を設定できる'),
  R('au_arena', 'auto', '自動特殊戦', 1, 250, 3600, 1, () => '特殊戦の鍵が上限まで貯まると、自動でボスラッシュに挑む', { req: ['bs_key'], sys: 'arena' }),
];
export const RES_MAP = Object.fromEntries(RESEARCH.map((r) => [r.id, r]));

export function newLabState() { return { rd: 0, rdTotal: 0, q: [], done: {}, auto: false }; }
export const labLv = (meta, id) => (meta.lab && meta.lab.done[id]) || 0;
export function resCost(r, lv) { return Math.ceil(r.rd * r.g ** lv); }
export function resTime(r, lv) { return Math.ceil(r.t * Math.max(1, r.g * 0.75) ** lv); }
export function labSlots(meta) { return 1 + (labLv(meta, 'au_q2') ? 1 : 0); }
/** 研究を始められるか (コスト以外の条件) */
export function resAvail(meta, r, sysOn) {
  const lv = labLv(meta, r.id) + meta.lab.q.filter((x) => x.id === r.id).length;
  if (lv >= r.max) return false;
  if (r.sys && !sysOn(meta, r.sys)) return false;
  if (r.req && !r.req.every((id) => labLv(meta, id) > 0)) return false;
  return true;
}
/** 研究を進める。完了した研究の配列を返す */
export function tickLab(meta, now = Date.now()) {
  const L = meta.lab;
  if (!L || !L.q.length) return [];
  const done = [];
  const capMs = (12 + 3 * labLv(meta, 'lp_off')) * 3600 * 1000;
  const slots = labSlots(meta);
  // 同時に進む研究 (先頭 slots 件) の開始時刻を整える
  for (let guard = 0; guard < 50 && L.q.length; guard++) {
    let changed = false;
    for (let i = 0; i < Math.min(slots, L.q.length); i++) {
      const q = L.q[i];
      if (!q.s) { q.s = now; changed = true; }
      // 放置上限: 長く閉じていた場合、上限を超えた分は進まない
      if (q.s < now - capMs) { q.s = now - capMs; }
      if (now >= q.s + q.t * 1000) {
        L.done[q.id] = (L.done[q.id] || 0) + 1;
        done.push(q.id);
        const endAt = q.s + q.t * 1000;
        L.q.splice(i, 1);
        // 次の研究はこの研究が終わった時刻から始まる
        if (L.q.length >= slots && L.q[slots - 1] && !L.q[slots - 1].s) L.q[slots - 1].s = endAt;
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  return done;
}
export function labApplyS(meta, S) {
  if (!meta.lab) return;
  for (const r of RESEARCH) {
    const lv = meta.lab.done[r.id];
    if (lv > 0 && r.s) r.s(S, Math.min(lv, r.max));
  }
}
export function labApplyPerm(meta, P) {
  if (!meta.lab) return;
  for (const r of RESEARCH) {
    const lv = meta.lab.done[r.id];
    if (lv > 0 && r.p) r.p(P, Math.min(lv, r.max));
  }
}
export { pc as labPct };
