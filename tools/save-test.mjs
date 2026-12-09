// セーブ互換・データ保護のテスト (iPhone エミュレーション)
// 使い方: node tools/save-test.mjs <v1セーブJSONのパス> [v2セーブJSONのパス]
//   v1 セーブは旧バージョン (v1.0)、v2 セーブは v2.0 のゲームで作ったもの。
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');

const URL = process.env.URL || 'http://127.0.0.1:8080/';
const KEY = 'lumina-break-save-v1';
const v1 = fs.readFileSync(process.argv[2], 'utf8');
const v1d = JSON.parse(v1);
const v2 = process.argv[3] ? fs.readFileSync(process.argv[3], 'utf8') : null;
const v2d = v2 ? JSON.parse(v2) : null;

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 14'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
const wait = (ms) => page.waitForTimeout(ms);
let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  OK   ' : '  FAIL ') + msg); if (!cond) fails++; };
// 再読み込み時の自動保存 (pagehide) で上書きされないよう、保存を止めてから書き換える
const setLS = async (obj) => { await page.evaluate((o) => { window.__app.save = () => {}; localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); }, obj); };
const reload = async () => { await page.reload(); await wait(900); };
// 新機能の紹介などタイトルに出る案内を閉じる
const closeModals = async () => { for (let i = 0; i < 6; i++) { const b = page.locator('#modal-root .sheet-close, #modal-root button:has-text("閉じる")'); if (!(await b.count())) break; await b.last().tap().catch(() => {}); await wait(250); } };
const st = () => page.evaluate(() => {
  const a = window.__app, g = a.game, m = g.meta;
  return {
    v: m.v, best: m.best, cores: m.cores.l, up: m.up, codex: Object.keys(m.codex).length, disc: Object.keys(m.discovered || {}).length,
    ach: Object.keys(m.ach).length, pending: a.pendingRun ? { depth: a.pendingRun.depth, ph: a.pendingRun.photons.l } : null,
    run: g.run ? { depth: g.run.depth, ph: g.run.photons.l } : null, L1: { pts: m.L[1].pts.l, best: m.L[1].best, total: m.L[1].total.l },
    pc1: m.life.pc[1], keys: Object.keys(localStorage), settings: a.settings,
  };
});

await page.goto(URL);
await wait(600);

console.log('■ A: v1 セーブの移行');
await setLS({ [KEY]: v1 });
await reload();
let s = await st();
ok(s.v === 3, `meta.v が 3 に更新 (${s.v})`);
ok(s.best === v1d.meta.best, `最高深度を維持 (${s.best})`);
ok(Math.abs(10 ** s.cores - v1d.meta.cores) < 1e-6 * Math.max(1, v1d.meta.cores), `星核を維持 (${10 ** s.cores})`);
ok(JSON.stringify(s.up) === JSON.stringify(v1d.meta.up), '星図のLvを維持');
ok(s.ach === Object.keys(v1d.meta.ach).length, `実績を維持 (${s.ach})`);
ok(s.codex >= Object.keys(v1d.meta.discovered).length, `発見済み星紋を図鑑へ反映 (${s.codex})`);
ok(s.pending && s.pending.depth === v1d.run.depth, `進行中のランを維持 (深度 ${s.pending && s.pending.depth})`);
ok(s.pending && Math.abs(10 ** s.pending.ph - v1d.run.photons) / v1d.run.photons < 1e-9, '光子を維持');
ok(s.keys.includes(KEY + '-pre2'), '移行前のデータを別キーに保管');
ok(s.settings.buyMode === 10 && s.settings.bgm === false, '設定を維持');
await wait(600);
await closeModals();
await page.tap('#btn-start');
await wait(1200);
const offline = await page.locator('.modal .meta-bank').count();
ok(offline > 0, '「続きから」で放置報酬を表示');
await page.locator('.modal .btn.primary').first().tap().catch(() => {});
await wait(500);
const box = await page.locator('#battle').boundingBox();
for (let i = 0; i < 20; i++) { await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height * 0.5); await wait(60); }
s = await st();
ok(s.run && s.run.depth >= v1d.run.depth, `ランを続行できる (深度 ${s.run && s.run.depth})`);
await page.evaluate(() => window.__app.save());
await reload();
s = await st();
ok(s.v === 3 && s.best >= v1d.meta.best && s.pending, '再読み込み後もデータを保持');

console.log('■ B: v1 書き出し文字列の読み込み');
const str = 'LB1:' + Buffer.from(v1, 'utf8').toString('base64');
await setLS({});
await reload();
await page.evaluate((x) => { try { window.__app.importSave(x); } catch (e) { window.__impErr = e.message; } }, str);
await wait(1200);
s = await st();
ok(s.best === v1d.meta.best && s.pending, `読み込み成功 (最高深度 ${s.best})`);
const bad = await page.evaluate(() => { try { window.__app.importSave('LB1:@@@'); return 'no error'; } catch (e) { return e.message; } });
ok(bad !== 'no error', `壊れた文字列は拒否 (${bad})`);
s = await st();
ok(s.best === v1d.meta.best, '拒否後もデータは無事');

console.log('■ C: 破損したセーブからの復旧');
const good = await page.evaluate((k) => localStorage.getItem(k), KEY);
await setLS({ [KEY]: '{"v":2,"meta":', [KEY + '-bak']: good });
await reload();
s = await st();
ok(s.best === v1d.meta.best, `バックアップから復旧 (最高深度 ${s.best})`);
await setLS({ [KEY]: JSON.stringify({ v: 2, meta: { cores: 'N:NaN', best: 'abc', L: { 1: { pts: 'N:Infinity', best: -5 } } }, run: null }) });
await reload();
s = await st();
ok(Number.isFinite(s.cores) || s.cores === -Infinity, `不正な数値を除去 (星核 log=${s.cores})`);
ok(Number.isFinite(s.best) && s.best >= 0, `不正な深度を除去 (${s.best})`);
ok(s.L1.pts === -Infinity || Number.isFinite(s.L1.pts), `不正なポイントを除去 (${s.L1.pts})`);

console.log('■ D: リセットでの二重獲得の防止');
await setLS({ [KEY]: v1 });
await reload();
await wait(600);
await closeModals();
await page.evaluate(() => { const g = window.__app.game; g.meta.L[1].best = 300; g.meta.best = Math.max(g.meta.best, 300); g.refreshPerm(); window.__app.ui.updateTitle(); });
const gain = await page.evaluate(() => window.__app.game.pending(1).l);
await page.tap('[data-open=hub]');
await wait(500);
await page.locator('[data-reset="1"]').tap();
await wait(500);
await page.locator('.pc-modal .btn.lh-go').tap();
await wait(3200);
s = await st();
ok(Math.abs(s.L1.pts - gain) < 1e-9, `獲得ポイントは表示どおり (${10 ** s.L1.pts})`);
ok(s.pending === null && s.run === null, '保存中のランは破棄 (持ち越し不可)');
ok(s.L1.best === 0, '周期の最高深度をリセット');
const again = await page.evaluate(() => window.__app.game.prestige(1));
ok(again === null, '直後にもう一度リセットしても何も得られない');
const coresBefore = 10 ** (await page.evaluate(() => 0)); // (実績報酬の星核のみ残る)
// リセット後に残るのは、その場で達成した実績の報酬の星核だけ (v3 で実績が増えたため上限は緩め)
ok(s.cores < 9 && s.up && Object.keys(s.up).length === 0, `星核・星図はリセット (実績報酬の星核 ${10 ** s.cores})`);
await page.evaluate(() => window.__app.save());
await reload();
s = await st();
ok(Math.abs(s.L1.pts - gain) < 1e-9 && s.pc1 === 1, '再読み込み後もポイントは1回分だけ');

console.log('■ E: 新規データ');
await setLS({});
await reload();
s = await st();
ok(s.v === 3 && s.best === 0 && s.cores === -Infinity && !s.pending, '新規データで開始');
await page.tap('#btn-start');
await wait(900);
s = await st();
ok(s.run && s.run.depth === 1, '新規ランを開始できる');

if (v2) {
  console.log('■ F: v2.0 セーブの移行 (v3 の新システム)');
  await setLS({ [KEY]: v2 });
  await reload();
  s = await st();
  const m2 = v2d.meta;
  ok(s.v === 3, `meta.v が 3 に更新 (${s.v})`);
  ok(s.best === m2.best && s.pc1 === (m2.life.pc[1] || 0), `最高深度・転生回数を維持 (${s.best} / ${s.pc1})`);
  ok(s.codex === Object.keys(m2.codex).length, `図鑑を維持 (${s.codex})`);
  ok(s.pending && s.pending.depth === v2d.run.depth, `進行中のランを維持 (深度 ${s.pending && s.pending.depth})`);
  const v3s = await page.evaluate(() => { const m = window.__app.game.meta; return { origin: m.area.best.origin, inv: m.gear.inv.length, sats: Object.keys(m.sats.own), arts: Object.keys(m.arts.own), keys: m.arena.keys, mats: m.mats, intro: document.querySelector('#modal-root .sys-intro h2')?.textContent || '' }; });
  ok(v3s.origin === m2.best, `原初宇宙の最高深度に過去の記録を反映 (${v3s.origin})`);
  ok(/解放/.test(v3s.intro), `新機能の案内を表示 (${v3s.intro})`);
  ok(v3s.sats.length >= 2 && v3s.arts.length >= 1, `最初の衛星・必殺技を受け取る (${v3s.sats.join(',')} / ${v3s.arts.join(',')})`);
  ok(v3s.keys >= 1, `特殊戦の鍵を受け取る (${v3s.keys})`);
  await closeModals();
  await page.tap('#btn-start');
  await wait(1200);
  await page.locator('.modal .btn.primary').first().tap().catch(() => {});
  await wait(500);
  await closeModals();
  const box2 = await page.locator('#battle').boundingBox();
  for (let i = 0; i < 20; i++) { await page.touchscreen.tap(box2.x + box2.width / 2, box2.y + box2.height * 0.5); await wait(60); }
  s = await st();
  ok(s.run && s.run.depth >= v2d.run.depth, `v2 のランを続行できる (深度 ${s.run && s.run.depth})`);
  const arts = await page.locator('#art-bar .art-btn').count();
  ok(arts >= 1, `必殺技ボタンが表示される (${arts}個)`);
  const ev = await page.evaluate(() => { const g = window.__app.game; const r = []; for (let i = 0; i < 3000 && g.run; i++) { g.tick(0.05); g.update(0.05); g.tap(); while (g.run && g.run.queue.length) g.autoChoose(); } return { depth: g.run && g.run.depth, inv: g.meta.gear.inv.length, dust: g.meta.mats.dust }; });
  ok(ev.depth > v2d.run.depth, `続けて進行できる (深度 ${ev.depth} ・ 装備 ${ev.inv}個 ・ 星屑 ${ev.dust})`);
  await page.evaluate(() => window.__app.save());
  await reload();
  s = await st();
  const after = await page.evaluate(() => { const m = window.__app.game.meta; return { inv: m.gear.inv.length, sats: Object.keys(m.sats.own).length }; });
  ok(s.v === 3 && s.best >= m2.best && after.inv === ev.inv && after.sats >= 2, `再読み込み後も v3 のデータを保持 (装備 ${after.inv}個)`);
  const bak = await page.evaluate((k) => Object.keys(localStorage).filter((x) => x.startsWith(k)), KEY);
  ok(bak.includes(KEY + '-pre3'), `移行前のデータを別キーに保管 (${bak.join(', ')})`);
}

console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'ERRORS: none');
console.log(fails ? `${fails} 件の失敗` : 'すべて成功');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
