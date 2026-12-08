// iPhone エミュレーションでの動作確認 (スクリーンショット + コンソールエラー検出)
// 使い方: node tools/play-test.mjs [出力ディレクトリ]
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const OUT = process.argv[2] || './shots';
const URL = process.env.URL || 'http://127.0.0.1:8080/';
const fs = await import('node:fs');
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 14'], deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message + '\n' + e.stack));

const shot = async (name) => { await page.screenshot({ path: `${OUT}/${name}.png` }); console.log('shot', name); };
const wait = (ms) => page.waitForTimeout(ms);
// 開いている選択モーダル (星紋/航路) を全て処理する
const resolveModals = async () => {
  for (let i = 0; i < 6; i++) {
    const c = page.locator('#modal-root .modal:not(.closing) .scard, #modal-root .modal:not(.closing) .route');
    if (!(await c.count())) return;
    await wait(600);
    const bb = await c.first().boundingBox();
    await c.first().tap();
    await wait(120);
    const st = await page.evaluate(([x, y]) => ({ sel: document.querySelectorAll('#modal-root .sel').length, top: document.elementFromPoint(x, y)?.className, modals: [...document.querySelectorAll('#modal-root .modal')].map((m) => m.className) }), [bb.x + bb.width / 2, bb.y + bb.height / 2]);
    if (!st.sel) { console.log('resolveModals: 選択されず', JSON.stringify(st)); await shot('zz-debug'); }
    await page.locator('#modal-root .modal:not(.closing) .confirm-btn').tap({ timeout: 5000 });
    await wait(700);
  }
};

await page.goto(URL);
await wait(800);
await shot('01-title');

await page.tap('#btn-start');
await wait(700);
await shot('02-game-start');

// 連打
const box = await page.locator('#battle').boundingBox();
const tapN = async (n, gap = 70) => {
  for (let i = 0; i < n; i++) {
    await page.touchscreen.tap(box.x + box.width * (0.3 + Math.random() * 0.4), box.y + box.height * (0.35 + Math.random() * 0.3));
    await wait(gap);
  }
};
await tapN(25);
await shot('03-tapping');
// 強化購入
for (let i = 0; i < 6; i++) { await page.tap('.up-row[data-id=tap] .up-buy').catch(() => {}); await wait(60); }
await tapN(40);
await shot('04-after-buy');

// 進行を早める: 深度5 (強敵) へ
await page.evaluate(() => {
  const g = window.__app.game;
  g.run.photons += 5000;
  for (let i = 0; i < 25; i++) g.buyUp('tap', 1);
  g.buyUp('auto', 5);
  g.run.depth = 5; g.run.kills = 0; g.spawnEnemy(0);
});
await wait(400);
await shot('05-elite');
await page.evaluate(() => { const g = window.__app.game; g.deal(g.run.enemy.hp + 1, 'tap', 3); });
await wait(1200);
await shot('06-card-choice');
// カード選択
const cards = page.locator('.scard');
if (await cards.count()) {
  await cards.first().tap();
  await wait(200);
  await shot('07-card-selected');
  await page.tap('.confirm-btn');
  await wait(600);
}
await resolveModals();
await page.tap('#tabs [data-tab=cards]');
await wait(300);
await shot('08-cards-tab');
await page.tap('#tabs [data-tab=stats]');
await wait(300);
await shot('09-stats-tab');
await page.tap('#tabs [data-tab=up]');

// ボス
await page.evaluate(() => { const g = window.__app.game; g.run.depth = 10; g.run.kills = 0; g.spawnEnemy(0); });
await wait(600);
await shot('10-boss-warning');
await wait(1200);
await tapN(15, 60);
await shot('11-boss-fight');
// ラッシュ
await page.evaluate(() => { const g = window.__app.game; g.run.enemy.hp = g.run.enemy.maxHp = 1e12; g.run.rush = 100; g.run.rushReady = true; });
await wait(200);
await shot('12-rush-ready');
await page.tap('#btn-rush', { force: true });
await wait(300);
await tapN(15, 50);
await shot('13-rush-active');
// 雷・氷・炎を付与して演出確認
await page.evaluate(() => {
  const g = window.__app.game;
  g.run.cards.ra_seiden = 5; g.run.cards.hy_shimo = 3; g.run.cards.hi_tane = 3; g.run.cards.ho_matataki = 5; g.run.cards.ho_kami = 1;
  g.recalc();
});
await tapN(30, 50);
await shot('14-elements');
// ボス撃破 → 星紋 → 航路
await page.evaluate(() => { const g = window.__app.game; g.deal(g.run.enemy.hp + 1, 'tap', 4); });
await wait(1500);
await shot('15-boss-kill-card');
for (let k = 0; k < 2; k++) {
  const c = page.locator('#modal-root .modal:not(.closing) .scard, #modal-root .modal:not(.closing) .route');
  if (await c.count()) { await c.first().tap(); await wait(150); await page.locator('#modal-root .modal:not(.closing) .confirm-btn').tap(); await wait(900); }
  await shot('16-route-' + k);
}
// 流れ星
await resolveModals();
await page.evaluate(() => { const g = window.__app.game; g.run.starT = 0; });
await wait(1500);
await shot('17-shooting-star');
await resolveModals();
// メニュー
await page.tap('#btn-menu');
await wait(400);
await shot('18-menu');
await page.locator('.menu-list [data-a=retire]').tap();
await wait(400);
await page.locator('.modal.center .btn.primary').last().tap();
await wait(2200);
await shot('19-result');
await page.locator('.sheet-foot .btn.gold').tap();
await wait(800);
await shot('20-meta');
await page.locator('.sheet-close').tap();
await wait(400);
await page.tap('[data-open=cores]');
await wait(400);
await shot('21-cores');
await page.locator('.sheet-close').tap();
await wait(300);
await page.tap('[data-open=ach]');
await wait(400);
await shot('22-ach');
await page.locator('.sheet-close').tap();
await wait(300);
await page.tap('[data-open=settings]');
await wait(400);
await shot('23-settings');

const perf = await page.evaluate(() => new Promise((res) => {
  let n = 0; const t0 = performance.now();
  const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else res(n); };
  requestAnimationFrame(f);
}));
console.log('fps(title)', perf);
console.log('ERRORS:', errors.length ? '\n' + errors.join('\n') : 'none');
await browser.close();
