// v2/v3 の主要な流れの動作確認 (自動周回・自動リセット・リセット可能チップ・試練・進化・融合・高レア演出)
// 使い方: node tools/flow-test.mjs [スクリーンショット出力先]
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const URL = process.env.URL || 'http://127.0.0.1:8080/';
const OUT = process.argv[2] || './shots-flow';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices[process.env.DEVICE || 'iPhone 14'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + e.stack));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
const wait = (ms) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  OK   ' : '  FAIL ') + msg); if (!cond) fails++; };
const ev = (fn, arg) => page.evaluate(fn, arg);

await page.goto(URL);
await wait(500);
await ev(() => { window.__app.save = () => {}; localStorage.clear(); });
await page.reload();
await wait(800);
// 覚醒済みの状態を用意 (自動化・進化・融合を解放)
await ev(() => {
  const a = window.__app, g = a.game, m = g.meta;
  m.best = 400; m.life.pc[1] = 5; m.life.pc[2] = 1;
  const sk1 = m.L[1].sk, sk2 = m.L[2].sk;
  Object.assign(sk1, { t_root: 1, t_all: 5, t_tap: 3, t_auto: 3, t_autobuy: 1, t_autoboss: 1, t_autocard: 1, t_luck: 1, t_choice: 1, t_reroll: 1, t_evo: 1 });
  Object.assign(sk2, { a_root: 1, a_keepauto: 1, a_autorun: 1, a_mythic: 1, a_autop1: 1, a_awaken: 1, a_fusion: 1 });
  m.auto.pOn[1] = false; // 自動転生は後で個別に確認
  // v3 の新機能の紹介と出撃準備画面は別のテストで確認するので省く
  for (const k of ['gear', 'forge', 'sats', 'arts', 'map', 'pact', 'lab', 'arena', 'raid']) m.seen['sys_' + k] = true;
  a.settings.prep = false;
  g.refreshPerm();
  a.ui.closeAll();
  a.ui.updateTitle();
});
await page.tap('#btn-start');
await wait(800);
await ev(() => { const a = window.__app; a.ui.closeAll(); a.game.run.queue.length = 0; });

console.log('■ 自動周回');
// 強敵 (深度5) を倒すと周回中でも進行扱いになるため、通常の敵しか出ない深度で停滞させる
await ev(() => { const g = window.__app.game; g.meta.auto.stall = 20; g.run.depth = 3; g.run.kills = 0; g.spawnEnemy(); g.run.farming = true; g.run.lastProgT = -100; g.run.stats.time = 10; });
await wait(1500);
let s = await ev(() => { const a = window.__app; return { run: !!a.game.run, depth: a.game.run && a.game.run.depth, screen: a.screen, modals: document.querySelectorAll('#modal-root .modal:not(.closing) .result-hero').length, autoRuns: a.game.meta.life.autoRuns }; });
ok(s.run && s.screen === 'game', '停滞したら自動で帰還して再出撃');
ok(s.modals === 0, 'リザルト画面で止まらない');
ok(s.autoRuns === 1, `自動周回の回数を記録 (${s.autoRuns})`);

console.log('■ リセット可能チップ → 輪廻 (一時停止)');
await ev(() => { const a = window.__app; a.ui.closeAll(); a.game.run.queue.length = 0; a.game.meta.L[1].best = 220; });
await wait(600);
ok(await page.locator('#btn-layer').isVisible(), 'リセット可能になるとチップを表示');
await shot('01-chip');
// v3 は衛星・必殺技の分だけ強いので、撮影中にボスを倒して報酬の選択画面が出ることがある
await ev(() => { const a = window.__app, r = a.game.run; a.ui.closeAll(); r.queue.length = 0; const N = r.photons.constructor; r.enemy.hp = r.enemy.maxHp = N.fromLog(300); });
await wait(300);
await page.locator('#btn-layer').tap();
await wait(500);
s = await ev(() => ({ paused: window.__app.paused, hub: !!document.querySelector('.hub-modal') }));
ok(s.hub && s.paused, '輪廻を開くとゲームが一時停止');
await page.locator('.hub-modal .sheet-close').tap();
await wait(400);
s = await ev(() => ({ paused: window.__app.paused }));
ok(!s.paused, '閉じると再開');

console.log('■ 自動転生 (ラン中)');
await ev(() => { const g = window.__app.game; g.meta.auto.pOn[1] = true; g.meta.auto.pRatio[1] = 0; });
await wait(1600);
s = await ev(() => { const a = window.__app, m = a.game.meta; return { pc: m.life.pc[1], pts: m.L[1].pts.l, run: !!a.game.run, screen: a.screen, best: m.L[1].best }; });
ok(s.pc === 6 && s.pts > 0, `条件を満たすと自動で転生 (累計${s.pc}回)`);
ok(s.run && s.screen === 'game', '転生後すぐに次の周回へ');
await shot('02-auto-prestige');
await ev(() => { window.__app.game.meta.auto.pOn[1] = false; });

console.log('■ 進化・融合・高レア演出');
await ev(() => {
  const a = window.__app, g = a.game, r = g.run;
  g.meta.auto.card = false; g.meta.auto.buy = false; // 手動で選ぶ
  a.ui.closeAll(); r.queue.length = 0;
  r.cards.hi_tane = 5; r.cards.ra_seiden = 3; g.recalc();
  r.queue.push({ type: 'card', src: 'boss', choices: ['hi_tane+', 'f_plasma', 'hm_shinkai' in {} ? '' : 'ho_matataki'] });
  g.emit('queue', r.queue[0]);
});
await wait(1200);
await shot('03-evo-fusion-choice');
s = await ev(() => [...document.querySelectorAll('.scard')].map((x) => x.className));
ok(s.some((c) => c.includes('evo')) && s.some((c) => c.includes(' F ')), '進化・融合の選択肢を表示');
await page.locator('.scard[data-id="f_plasma"]').tap();
await wait(200);
await page.locator('.confirm-btn').tap();
await wait(500);
await shot('04-fusion-fx');
s = await ev(() => { const r = window.__app.game.run; return { f: r.cards.f_plasma, a: r.cards.hi_tane, b: r.cards.ra_seiden, fx: !!document.querySelector('.rfx'), fusion: window.__app.game.meta.life.fusion }; });
ok(s.f === 1 && !s.a && !s.b, '融合で素材を消費して融合星紋を獲得');
ok(s.fx, '融合星紋の獲得演出');
await wait(2400);
await ev(() => {
  const a = window.__app, g = a.game, r = g.run;
  a.ui.closeAll(); r.queue.length = 0;
  r.cards.ho_matataki = 5; g.recalc();
  r.queue.push({ type: 'card', src: 'boss', choices: ['ho_matataki+'] });
  g.emit('queue', r.queue[0]);
});
await wait(1200);
await page.locator('.scard').first().tap();
await wait(150);
await page.locator('.confirm-btn').tap();
await wait(400);
s = await ev(() => { const g = window.__app.game; return { evo: g.run.evo.ho_matataki, cx: g.meta.codex.ho_matataki && g.meta.codex.ho_matataki.evo }; });
ok(s.evo === 1 && s.cx === 1, '進化して図鑑にも記録');
const myth = await ev(() => { const { CARDS } = window.__mods || {}; return null; });
await ev(() => {
  const a = window.__app, g = a.game, r = g.run;
  a.ui.closeAll(); r.queue.length = 0;
  const ids = Object.keys(g.meta.codex);
  const c = (window.__cards || []).find((x) => x.r === 'M');
  r.queue.push({ type: 'card', src: 'boss', choices: g.rollCards('boss', true) });
  g.emit('queue', r.queue[0]);
});
await wait(1300);
await shot('05-rare-choice');
await page.locator('.scard').first().tap();
await wait(150);
await page.locator('.confirm-btn').tap();
await wait(300);
await shot('06-after-rare');

console.log('■ 試練の達成');
await ev(() => { const g = window.__app.game; g.meta.L[3].sk.c_root = 1; g.meta.life.pc[3] = 1; g.refreshPerm(); });
await ev(() => window.__app.startChallenge('ch_poor'));
await wait(900);
await ev(() => { const a = window.__app; a.ui.closeAll(); a.game.run.queue.length = 0; });
s = await ev(() => ({ chal: window.__app.game.run.chal, depth: window.__app.game.run.depth }));
ok(s.chal === 'ch_poor' && s.depth <= 10, `試練は最初から開始 (${s.chal} 深度${s.depth})`);
await ev(() => { const g = window.__app.game, r = g.run; r.depth = 159; r.maxDepth = 159; r.kills = 0; r.farming = false; g.spawnEnemy(r.photons.constructor.fromNumber(0)); g.advance(); });
await wait(1200);
s = await ev(() => ({ tier: window.__app.game.meta.chal.ch_poor, res: document.querySelector('.r-title') && document.querySelector('.r-title').textContent }));
ok(s.tier === 1, `試練の段階が上がる (${s.tier})`);
ok(s.res === '試練達成！', `リザルトに試練達成を表示 (${s.res})`);
await shot('07-chal-clear');

console.log('■ 終盤の巨大な数値でのFPS');
await ev(() => { const a = window.__app; a.ui.closeAll(); });
await ev(() => {
  const g = window.__app.game, m = g.meta;
  m.L[4].sk.j_root = 1; m.L[5].sk.g_root = 1; m.L[5].sk.g_all = 50; m.laws.law_power = 300; m.life.pc[4] = 1; m.life.pc[5] = 1; m.universe = 3;
  g.refreshPerm();
});
await page.tap('#btn-start');
await wait(800);
await ev(() => { const a = window.__app; a.ui.closeAll(); a.game.run.queue.length = 0; a.game.run.depth = 1500; a.game.spawnEnemy(a.game.run.photons.constructor.fromNumber(0)); });
const box = await page.locator('#battle').boundingBox();
const t0 = Date.now();
let frames = await ev(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 2000) requestAnimationFrame(f); else res(n / 2); }; requestAnimationFrame(f); }));
for (let i = 0; i < 20; i++) { await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.5); await wait(40); }
await shot('08-late-game');
s = await ev(() => ({ hp: document.getElementById('hp-text').textContent, tap: document.getElementById('tap-dmg').textContent, depth: window.__app.game.run && window.__app.game.run.depth }));
console.log('  fps', frames, s);
ok(frames > 40, `終盤でも滑らか (${frames}fps)`);
ok(!/NaN|Infinity|undefined/.test(JSON.stringify(s)), '巨大数の表示が正常');

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'ERRORS: none');
console.log(fails ? `${fails} 件の失敗` : 'すべて成功');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
