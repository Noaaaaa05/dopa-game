// バランス検証用ヘッドレスシミュレーター
// 使い方:
//   node tools/sim.mjs [runs] [tapsPerSec]          … 星図のみの周回 (従来)
//   FIRST=1 node tools/sim.mjs [runs]                … 初回ランの分布
//   LAYERS=1 HOURS=60 node tools/sim.mjs             … 多層リセットを含む長期シミュレーション
//   GEAR=1 (上と併用)                                … 装備の最適化・強化と必殺技の使用も行う (v3)
import { Game, newMeta, BAL, enemyHpAt } from '../js/game.js';
import { LAYERS, SKILLS } from '../js/layers.js';
import { CARD_MAP, UPGRADE_MAP } from '../js/data.js';
import { fmt } from '../js/util.js';
import { N } from '../js/big.js';
import { GEAR_CAP } from '../js/gear.js';

const RUNS = +(process.argv[2] || 12);
// プロファイル: manual (手動6回/秒+自動光撃) / idle (出撃直後30秒だけ手動、以後は放置) / noas (自動光撃OFF) / beginner (手動3回/秒・購入が遅い) / veteran (手動8回/秒)
const PROFILE = process.env.PROFILE || 'manual';
const TPS = process.argv[3] !== undefined ? +process.argv[3] : ({ idle: 0, beginner: 3, veteran: 8 }[PROFILE] ?? 6);
// idle: 出撃直後の30秒だけ手動タップし (最初の敵を倒す程度)、あとは自動光撃・衛星に任せる
const IDLE_TAP_T = 30;
const BUY_DT = PROFILE === 'beginner' ? 3 : 0.5;
const DT = 0.05;
const GEAR = process.env.GEAR === '1';

function simRun(g, opts = {}) {
  const meta = g.meta;
  g.asOn = PROFILE !== 'noas';
  g.startRun(opts.core || 'white', { chal: opts.chal });
  let t = 0, tapAcc = 0, buyAcc = 0;
  const checkpoints = {};
  let summary = null;
  const off = [];
  const onEnd = (s) => { summary = s; };
  g.handlers.runEnd = [onEnd];
  const marks = [30, 60, 120, 300, 600, 900];
  const maxT = opts.maxT || 3600;
  const stall = opts.stall || 90;
  const dt = opts.dt || DT;
  while (g.run && t < maxT) {
    g.autoChoose();
    t += dt;
    g.update(dt);
    g.tick(dt);
    if (!g.run) break;
    const r = g.run;
    const tps = PROFILE === 'idle' ? (t < IDLE_TAP_T ? 6 : 0) : TPS;
    if (tps > 0) {
      tapAcc += dt * tps;
      while (tapAcc >= 1) { tapAcc--; g.tap(); if (!g.run) break; }
    }
    if (!g.run) break;
    if (r.rushReady) g.startRush();
    if (r.star && r.star.t > 0.3 && Math.random() < 0.02) g.catchStar();
    buyAcc += dt;
    if (buyAcc > BUY_DT) { buyAcc = 0; g.autoBuy(); if (GEAR && process.env.NOART !== '1' && g.equippedArts) for (const id of g.equippedArts()) g.castArt(id); }
    if (r.farming) {
      r.farmT += dt;
      if (r.farmT > 25 || (r.farmT > 5 && g.bossWinnable())) { r.farmT = 0; g.challengeBoss(); }
    }
    for (const m of marks) if (!checkpoints[m] && t >= m) checkpoints[m] = r.depth;
    // 人間的な帰還判断: 一定時間深度が伸びなければ帰還
    if (r.stats.time - r.lastProgT > stall && !r.queue.length) { g.endRun('retire'); break; }
    if (opts.layerCheck && opts.layerCheck(t)) { break; }
  }
  if (g.run) { summary = g.endRun('timeout'); }
  if (!summary) summary = { depth: 0, cores: N.from(0), t };
  summary.t = t;
  summary.checkpoints = checkpoints;
  return summary;
}

// 環境変数で BAL を上書き (例: BAL_hpB=0.0003)。GEARK=… で装備の上限係数を上書き
if (process.env.GEARK) GEAR_CAP.k = +process.env.GEARK;
for (const k of Object.keys(process.env)) {
  if (k.startsWith('BAL_')) BAL[k.slice(4)] = +process.env[k];
  if (k.startsWith('UP_')) { const [, id, key] = k.split('_'); UPGRADE_MAP[id][key] = +process.env[k]; }
}

if (process.env.FIRST === '1') {
  const ds = [];
  for (let i = 0; i < RUNS; i++) {
    const g = new Game(newMeta());
    const s = simRun(g);
    ds.push(s.depth);
    const cp = Object.entries(s.checkpoints).map(([k, v]) => `${k}s:${v}`).join(' ');
    console.log(`first-run depth ${s.depth} ${(s.t / 60).toFixed(1)}min cores ${fmt(s.cores)} maxHit ${fmt(s.maxHit)} | ${cp}`);
  }
  ds.sort((a, b) => a - b);
  console.log('median', ds[Math.floor(ds.length / 2)], 'min', ds[0], 'max', ds[ds.length - 1]);
  process.exit(0);
}

if (process.env.LAYERS === '1') {
  // 多層シミュレーション: 星図は自動、スキルは安い順、リセットは「獲得量 ≥ 累計」で実行
  const HOURS = +(process.env.HOURS || 30);
  const meta = newMeta();
  const g = new Game(meta);
  let total = 0, runs = 0;
  const t0 = Date.now();
  let lastLog = 0;
  const log = (msg) => console.log(`[${(total / 3600).toFixed(2)}h run${runs}] ${msg}`);
  g.on('prestige', ({ k, gain }) => { if (k >= 2 || meta.L[1].count <= 3 || meta.L[1].count % 10 === 0) log(`★${LAYERS[k].name} #${meta.L[k].count} +${fmt(gain)} (bestEver ${meta.best}) auto`); });
  while (total < HOURS * 3600) {
    const s = simRun(g, { stall: 60, dt: 0.1 });
    total += s.t; runs++;
    g.autoSpendMeta();
    if (GEAR) { g.autoBest(); for (const it of g.meta.gear.inv) if (g.isEquipped(it)) { g.enhance(it, 99); if (g.canEvolve(it)) g.evolve(it); } }
    for (let k = 1; k <= 5; k++) g.autoBuySkills(k);
    // リセット判断 (上位から)
    for (let k = 5; k >= 1; k--) {
      if (!g.canPrestige(k)) continue;
      const L = meta.L[k];
      const pend = g.pending(k);
      if (L.total.zero || pend.gte(L.total.mul(+(process.env.RATIO || 1)))) {
        g.prestige(k);
        for (let j = 1; j <= 5; j++) g.autoBuySkills(j);
        break;
      }
    }
    // 次元炉・律
    if (g.P.furnace) { g.tickFurnace(s.t); for (let i = 0; i < 50; i++) { let bi = 0, bc = Infinity; for (let j = 0; j < 3; j++) { const c = g.meta.furnace.lv[j]; if (c < bc) { bc = c; bi = j; } } if (!g.buyFurnace(bi)) break; } }
    if (total - lastLog > 3600 * (+(process.env.LOGH || 2))) {
      lastLog = total;
      const pts = [1, 2, 3, 4, 5].map((k) => `${LAYERS[k].ps}${fmt(meta.L[k].pts)}/${meta.L[k].best}`).join(' ');
      log(`depth ${s.depth} (${(s.t / 60).toFixed(1)}m) best ${meta.best} cores ${fmt(meta.cores)} | ${pts} | lgAll ${g.P.lgAll.toFixed(1)}`);
    }
  }
  console.log('sim cpu', ((Date.now() - t0) / 1000).toFixed(1), 's; runs', runs, 'pc', meta.life.pc.join(','));
  process.exit(0);
}

const meta = newMeta();
const g = new Game(meta);
let total = 0;
for (let i = 1; i <= RUNS; i++) {
  const s = simRun(g);
  total += s.t;
  const cp = Object.entries(s.checkpoints).map(([k, v]) => `${k}s:${v}`).join(' ');
  console.log(`#${String(i).padStart(2)} depth ${String(s.depth).padStart(3)}  ${(s.t / 60).toFixed(1)}min  cores+${fmt(s.cores).padStart(6)}  maxHit ${fmt(s.maxHit).padStart(8)}  combo ${s.maxCombo}  cards ${Object.keys(s.cards || {}).length} | ${cp} | total ${(total / 60).toFixed(0)}min bank ${fmt(meta.cores)}`);
  g.autoSpendMeta();
}
console.log('HP@10', fmt(enemyHpAt(10)), 'HP@50', fmt(enemyHpAt(50)), 'HP@100', fmt(enemyHpAt(100)), 'HP@200', fmt(enemyHpAt(200)), 'HP@300', fmt(enemyHpAt(300)));
