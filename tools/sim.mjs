// バランス検証用ヘッドレスシミュレーター
// 使い方: node tools/sim.mjs [runs] [tapsPerSec]
import { Game, newMeta, BAL, enemyHpAt } from '../js/game.js';
import { META, CARD_MAP, RARITY, UPGRADE_MAP } from '../js/data.js';
import { fmt } from '../js/util.js';

const RUNS = +(process.argv[2] || 12);
const TPS = +(process.argv[3] || 6);
const VERBOSE = process.env.V === '1';
const DT = 0.05;
const RAR = { C: 0, R: 1, E: 2, L: 3 };

function botBuy(g) {
  const r = g.run;
  for (let guard = 0; guard < 400; guard++) {
    // 最も安い強化から買う (典型的プレイヤー)
    let best = null, bestCost = Infinity;
    for (const id of ['tap', 'auto', 'crit', 'combo', 'gain']) {
      if (r.up[id] >= UPGRADE_MAP[id].max) continue;
      let c = g.upCost(id);
      if (id === 'crit' || id === 'combo' || id === 'gain') c *= 2.2; // 補助系はやや控えめ
      if (id === 'auto') c *= 1.3;
      if (c < bestCost) { bestCost = c; best = id; }
    }
    if (!best || g.upCost(best) > r.photons) break;
    if (!g.buyUp(best, 1)) break;
  }
}

function botChoose(g) {
  const r = g.run;
  while (r.queue.length) {
    const q = r.queue[0];
    if (q.type === 'card') {
      const sorted = q.choices.slice().sort((a, b) => RAR[CARD_MAP[b].r] - RAR[CARD_MAP[a].r] + (g.tagCounts[CARD_MAP[b].tag] || 0) * 0.3 - (g.tagCounts[CARD_MAP[a].tag] || 0) * 0.3);
      g.pickCard(sorted[0]);
    } else {
      g.pickRoute(q.choices[Math.floor(Math.random() * q.choices.length)]);
    }
  }
}

function simRun(meta, log) {
  const g = new Game(meta);
  g.startRun('white');
  let t = 0, tapAcc = 0, buyAcc = 0, farmT = 0;
  const checkpoints = {};
  let summary = null;
  g.on('runEnd', (s) => { summary = s; });
  if (process.env.TRACE === '1') {
    let lastT = 0;
    g.on('stage', ({ depth }) => {
      if (depth % 5 === 0 || depth < 12) {
        const r = g.run;
        const S = g.S;
        console.log(`  d${depth} t=${t.toFixed(0)}s (+${(t - lastT).toFixed(1)}) tapLv ${r.up.tap} autoLv ${r.up.auto} c${r.up.crit}/${r.up.combo}/${r.up.gain} tap ${fmt(g.tapBase())} auto ${fmt(g.autoDps())} hp ${fmt(enemyHpAt(depth) * g.S.enemyHpMul)} gold ${fmt(r.photons)} cards ${Object.keys(r.cards).length} lives ${r.lives}`);
        console.log(`     all×${fmt(S.allMul)} glob×${fmt(g.globalMul())} tapAdd ${S.tapAdd.toFixed(1)} tapMul ${fmt(S.tapMul)} combo ${r.combo} ×${g.comboMul().toFixed(1)} crit ${(S.critChance * 100).toFixed(0)}% ×${(S.critDmg * S.critDmgMul).toFixed(1)} gold×${fmt(g.goldMulTotal())} route ${r.route} | ${Object.entries(r.cards).map(([id, lv]) => CARD_MAP[id].name + lv).join(' ')}`);
      }
      lastT = t;
    });
    g.on('bossFail', () => console.log(`  !! boss fail at t=${t.toFixed(0)} depth ${g.run.depth}`));
  }
  const marks = [30, 60, 120, 300, 600, 900];
  while (g.run && t < 3600) {
    botChoose(g);
    t += DT;
    g.update(DT);
    if (!g.run) break;
    tapAcc += DT * TPS;
    while (tapAcc >= 1) { tapAcc--; g.tap(); if (!g.run) break; }
    if (!g.run) break;
    if (g.run.rushReady) g.startRush();
    if (g.run.star && g.run.star.t > 0.3 && Math.random() < 0.02) g.catchStar();
    buyAcc += DT;
    if (buyAcc > 0.5) { buyAcc = 0; botBuy(g); }
    if (g.run.farming) {
      farmT += DT;
      if (farmT > 25) { farmT = 0; g.challengeBoss(); }
    } else farmT = 0;
    for (const m of marks) if (!checkpoints[m] && t >= m) checkpoints[m] = g.run.depth;
  }
  if (g.run) summary = g.endRun('timeout');
  if (process.env.CARDS === '1') {
    console.log('   cards:', Object.entries(summary.cards).map(([id, lv]) => `${CARD_MAP[id].name}${lv}`).join(' '));
  }
  summary.t = t;
  summary.checkpoints = checkpoints;
  return summary;
}

function spendMeta(meta) {
  const g = new Game(meta);
  for (let guard = 0; guard < 500; guard++) {
    let best = null, bestC = Infinity;
    for (const m of META) {
      const lv = g.metaLv(m.id);
      if (lv >= m.max || !g.metaUnlocked(m.id)) continue;
      let c = g.metaCost(m.id);
      if (['m_tap', 'm_auto', 'm_power'].includes(m.id)) c *= 0.7;
      if (c < bestC) { bestC = c; best = m.id; }
    }
    if (!best || g.metaCost(best) > meta.cores) break;
    g.buyMeta(best);
  }
}

// 環境変数で BAL を上書き (例: BAL_hpG=1.5)
for (const k of Object.keys(process.env)) {
  if (k.startsWith('BAL_')) BAL[k.slice(4)] = +process.env[k];
  if (k.startsWith('UP_')) { const [, id, key] = k.split('_'); UPGRADE_MAP[id][key] = +process.env[k]; }
}
if (process.env.FIRST === '1') {
  // 初回ランの分布を見る (毎回まっさらなメタ)
  const ds = [];
  for (let i = 0; i < RUNS; i++) {
    const s = simRun(newMeta());
    ds.push(s.depth);
    const cp = Object.entries(s.checkpoints).map(([k, v]) => `${k}s:${v}`).join(' ');
    console.log(`first-run depth ${s.depth} ${(s.t / 60).toFixed(1)}min cores ${s.cores} maxHit ${fmt(s.maxHit)} | ${cp}`);
  }
  ds.sort((a, b) => a - b);
  console.log('median', ds[Math.floor(ds.length / 2)], 'min', ds[0], 'max', ds[ds.length - 1]);
  process.exit(0);
}
const meta = newMeta();
let total = 0;
for (let i = 1; i <= RUNS; i++) {
  const s = simRun(meta);
  total += s.t;
  const cp = Object.entries(s.checkpoints).map(([k, v]) => `${k}s:${v}`).join(' ');
  console.log(`#${String(i).padStart(2)} depth ${String(s.depth).padStart(3)}  ${(s.t / 60).toFixed(1)}min  cores+${fmt(s.cores).padStart(6)}  maxHit ${fmt(s.maxHit).padStart(8)}  combo ${s.maxCombo}  cards ${Object.keys(s.cards).length} | ${cp} | total ${(total / 60).toFixed(0)}min bank ${fmt(meta.cores)}`);
  spendMeta(meta);
  if (VERBOSE) console.log('   meta', JSON.stringify(meta.up));
}
console.log('HP@10', fmt(enemyHpAt(10)), 'HP@50', fmt(enemyHpAt(50)), 'HP@100', fmt(enemyHpAt(100)), 'HP@200', fmt(enemyHpAt(200)), 'HP@300', fmt(enemyHpAt(300)));
