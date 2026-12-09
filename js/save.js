// セーブデータ (localStorage) — 自動保存・バックアップ・旧形式からの移行・エクスポート/インポート
import { N, ZERO } from './big.js';
import { newMeta, newLayerState, defaultAuto } from './game.js';

const KEY = 'lumina-break-save-v1';      // 互換性のためキー名は据え置き (中身は v2)
const BACKUP = 'lumina-break-save-v1-bak';
const PRE2 = 'lumina-break-save-v1-pre2'; // v1 → v2 移行前の原本 (念のため保管)
const PRE3 = 'lumina-break-save-v1-pre3'; // v2 → v3 移行前の原本
export const SAVE_VERSION = 3;

export function defaultSettings() {
  return {
    sfx: true, bgm: true, sfxVol: 0.8, bgmVol: 0.5,
    haptic: true, shake: true, dmg: 'all', notation: 'jp', quality: 'high', autoRush: false, buyMode: 1,
    fx: 'high', prep: true, gearSort: 'pow',
    // v3.1
    autoStrike: true, upCat: 'all',
    gfx: 'high', bgAnim: true, particles: 'high', glow: true, artFx: true, prestigeFx: 'full',
    fpsCap: 60, reduceFlash: false, dynQ: true,
  };
}

/** 画質プリセット (個別設定をまとめて切り替える) */
export const GFX_PRESETS = {
  low: { quality: 'low', bgAnim: false, particles: 'low', fx: 'low', glow: false, artFx: true, prestigeFx: 'short', fpsCap: 30 },
  std: { quality: 'high', bgAnim: true, particles: 'mid', fx: 'mid', glow: true, artFx: true, prestigeFx: 'full', fpsCap: 60 },
  high: { quality: 'high', bgAnim: true, particles: 'high', fx: 'high', glow: true, artFx: true, prestigeFx: 'full', fpsCap: 60 },
  max: { quality: 'max', bgAnim: true, particles: 'max', fx: 'high', glow: true, artFx: true, prestigeFx: 'full', fpsCap: 60 },
};
export function applyGfxPreset(s, id) {
  const p = GFX_PRESETS[id]; if (!p) return;
  Object.assign(s, p); s.gfx = id;
}
/** 旧バージョンの設定から v3.1 の画質設定を作る */
function migrateSettings(s, raw) {
  if (!raw || raw.gfx === undefined) {
    const id = (raw && raw.quality === 'low') ? 'low' : 'high';
    const keepFx = raw && raw.fx;
    applyGfxPreset(s, id);
    if (keepFx) s.fx = keepFx;
  }
  if (!GFX_PRESETS[s.gfx] && s.gfx !== 'custom') s.gfx = 'high';
  if (![30, 60].includes(+s.fpsCap)) s.fpsCap = 60;
  s.fpsCap = +s.fpsCap;
  return s;
}

function isN(v) { return v instanceof N; }

/** base の形に data を流し込む (未知のキーも保持)。N は値として扱う */
function merge(base, data) {
  if (!data || typeof data !== 'object') return base;
  for (const k of Object.keys(base)) {
    const d = data[k];
    if (d === undefined || d === null) continue;
    const b = base[k];
    if (isN(b)) base[k] = N.from(d);
    else if (b && typeof b === 'object' && !Array.isArray(b)) base[k] = merge(b, d);
    else if (Array.isArray(b)) base[k] = Array.isArray(d) ? b.map((x, i) => (d[i] === undefined || d[i] === null ? x : d[i])).concat(d.slice(b.length)) : b;
    else if (typeof b === 'number') base[k] = typeof d === 'number' && d === d ? d : b;
    else base[k] = d;
  }
  for (const k of Object.keys(data)) if (base[k] === undefined) base[k] = data[k];
  return base;
}

const num = (v, def = 0) => (typeof v === 'number' && v === v ? v : def);

/** 旧形式 (v1) や欠損のあるメタデータを最新形式に揃える */
export function migrateMeta(raw) {
  const m = merge(newMeta(), raw || {});
  m.v = SAVE_VERSION;
  m.cores = N.from(m.cores);
  m.life.maxHit = N.from(m.life.maxHit);
  m.life.coresEarned = N.from(m.life.coresEarned);
  for (let k = 1; k <= 5; k++) {
    const L = m.L[k] = merge(newLayerState(), m.L[k] || {});
    L.pts = N.from(L.pts); L.total = N.from(L.total);
    L.count = num(L.count); L.best = num(L.best);
    if (!L.sk || typeof L.sk !== 'object') L.sk = {};
    if (!L.off || typeof L.off !== 'object') L.off = {};
  }
  if (!m.furnace || !Array.isArray(m.furnace.lv)) m.furnace = { e: ZERO, lv: [0, 0, 0] };
  m.furnace.e = N.from(m.furnace.e);
  m.furnace.lv = [0, 1, 2].map((i) => num(m.furnace.lv[i]));
  m.auto = merge(defaultAuto(), m.auto || {});
  if (!Array.isArray(m.hist)) m.hist = [];
  if (!Array.isArray(m.inherit)) m.inherit = [];
  if (!m.codex || typeof m.codex !== 'object') m.codex = {};
  // v1 で発見済みの星紋を図鑑へ取り込む (取得回数は1として扱う)
  for (const id in (m.discovered || {})) if (m.discovered[id] && !m.codex[id]) m.codex[id] = { n: 1, lv: 1, evo: 0, t: 0 };
  if (!Array.isArray(m.life.pc)) m.life.pc = [0, 0, 0, 0, 0, 0];
  m.universe = num(m.universe);
  // v3: 装備・衛星・必殺技・宙域・研究などの器を整える (壊れていても進行を失わないよう個別に修復)
  const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const arr = (v) => (Array.isArray(v) ? v : []);
  m.gear.inv = arr(m.gear.inv).filter((it) => it && typeof it === 'object' && typeof it.b === 'string' && typeof it.r === 'string');
  for (const it of m.gear.inv) { it.il = num(it.il, 1); it.lv = num(it.lv); it.ev = num(it.ev); it.aw = num(it.aw); it.a = arr(it.a); it.u = num(it.u); }
  if (!obj(m.gear.eq)) m.gear.eq = {};
  for (const s in m.gear.eq) if (!m.gear.inv.some((it) => it.u === m.gear.eq[s])) delete m.gear.eq[s];
  m.gear.uid = Math.max(num(m.gear.uid, 1), ...m.gear.inv.map((it) => it.u + 1), 1);
  if (!obj(m.gear.codex)) m.gear.codex = {};
  if (!obj(m.mats)) m.mats = {};
  for (const k in m.mats) m.mats[k] = Math.max(0, Math.floor(num(m.mats[k])));
  if (!obj(m.sats.own)) m.sats.own = {};
  m.sats.form = arr(m.sats.form).filter((id) => m.sats.own[id]);
  if (!obj(m.arts.own)) m.arts.own = {};
  m.arts.eq = arr(m.arts.eq).filter((id) => m.arts.own[id]);
  if (!obj(m.arts.cond)) m.arts.cond = {};
  if (!obj(m.area.clr)) m.area.clr = {};
  if (!obj(m.area.best)) m.area.best = {};
  // v2 以前の記録はすべて原初宇宙でのもの
  if (!(raw && raw.area) && !(m.area.best.origin > 0)) m.area.best.origin = num(m.best);
  m.pact.on = arr(m.pact.on);
  m.lab.q = arr(m.lab.q).filter((q) => q && typeof q.id === 'string');
  if (!obj(m.lab.done)) m.lab.done = {};
  m.lab.rd = num(m.lab.rd); m.lab.rdTotal = num(m.lab.rdTotal);
  for (const k of ['boss', 'en', 'hid']) if (!obj(m.dex[k])) m.dex[k] = {};
  m.presets = arr(m.presets);
  if (!obj(m.life.spByKind)) m.life.spByKind = {};
  m.arena.keys = num(m.arena.keys, 1);
  return m;
}

/** ラン状態の移行。復元できない場合は null (メタ進行は失われない) */
export function migrateRun(run) {
  if (!run || typeof run !== 'object' || !run.up || !run.cards) return null;
  if (run.v !== 1 && run.v !== 2) return null;
  try {
    run.photons = N.from(run.photons);
    run.evo ||= {};
    run.startDepth ||= 1;
    run.revives ||= 0; run.factoryT ||= 0; run.autoTapT ||= 0; run.farmT ||= 0;
    if (typeof run.lastProgT !== 'number') run.lastProgT = run.stats ? run.stats.time || 0 : 0;
    run.chal ||= null; run.monoTag ||= null; run.sets ||= [];
    run.queue ||= [];
    const st = run.stats ||= {};
    st.maxHit = N.from(st.maxHit || 0); st.dmg = N.from(st.dmg || 0);
    st.bossFails ||= 0; st.shatters ||= 0;
    for (const k of ['kills', 'taps', 'maxCombo', 'crits', 'bossKills', 'stars', 'golden', 'time', 'maxTier']) st[k] = num(st[k]);
    if (run.enemy) {
      run.enemy.hp = N.from(run.enemy.hp); run.enemy.maxHp = N.from(run.enemy.maxHp);
      if (!(run.enemy.maxHp.l > -Infinity)) run.enemy = null;
    }
    // JSON は Infinity を保存できないため null になる (時間停止の律)
    if (typeof run.bossT !== 'number') run.bossT = Infinity;
    if (typeof run.bossMax !== 'number') run.bossMax = run.bossT;
    run.v = 2;
    return run;
  } catch (e) {
    console.warn('run migrate failed', e);
    return null;
  }
}

function parse(raw) {
  const d = JSON.parse(raw, N.reviver);
  if (!d || typeof d !== 'object' || !d.meta || typeof d.meta !== 'object') throw new Error('invalid save');
  return d;
}

function fromParsed(d) {
  return {
    meta: migrateMeta(d.meta),
    run: migrateRun(d.run),
    settings: migrateSettings(merge(defaultSettings(), d.settings || {}), d.settings),
    savedAt: num(d.savedAt, Date.now()),
    fromV: d.v || 1,
  };
}

function storage() { try { return window.localStorage; } catch (e) { return null; } }

export function load() {
  const ls = storage();
  const fresh = { meta: newMeta(), run: null, settings: defaultSettings(), savedAt: Date.now(), fromV: SAVE_VERSION };
  if (!ls) return fresh;
  for (const key of [KEY, BACKUP]) {
    let raw = null;
    try { raw = ls.getItem(key); } catch (e) { /* private mode */ }
    if (!raw) continue;
    try {
      const d = parse(raw);
      const out = fromParsed(d);
      const fromV = d.v || 1;
      if (fromV < SAVE_VERSION) { const pk = fromV < 2 ? PRE2 : PRE3; try { if (!ls.getItem(pk)) ls.setItem(pk, raw); } catch (e) { /* noop */ } }
      if (key === BACKUP) out.restored = true;
      return out;
    } catch (e) {
      console.warn('save parse failed:', key, e);
    }
  }
  return fresh;
}

let lastJson = '';
let lastBackup = 0;
export function save(meta, run, settings) {
  const ls = storage();
  if (!ls) return false;
  let json;
  try { json = JSON.stringify({ v: SAVE_VERSION, meta, run, settings, savedAt: Date.now() }); } catch (e) { console.warn('serialize failed', e); return false; }
  if (json === lastJson) return true;
  try {
    // 5分ごとに直前の正常なセーブをバックアップへ退避
    const now = Date.now();
    if (now - lastBackup > 5 * 60 * 1000) {
      const prev = ls.getItem(KEY);
      if (prev) ls.setItem(BACKUP, prev);
      lastBackup = now;
    }
    ls.setItem(KEY, json);
    lastJson = json;
    return true;
  } catch (e) {
    console.warn('save failed', e);
    return false;
  }
}
export function backup() {
  const ls = storage();
  try { const raw = ls && ls.getItem(KEY); if (raw) ls.setItem(BACKUP, raw); lastBackup = Date.now(); } catch (e) { /* noop */ }
}

export function exportString(meta, run, settings) {
  const json = JSON.stringify({ v: SAVE_VERSION, meta, run, settings, savedAt: Date.now() });
  return 'LB1:' + btoa(unescape(encodeURIComponent(json)));
}
export function importString(str) {
  str = (str || '').trim();
  if (!str.startsWith('LB1:')) throw new Error('形式が正しくありません');
  let json;
  try { json = decodeURIComponent(escape(atob(str.slice(4)))); } catch (e) { throw new Error('データを読み取れません'); }
  const d = parse(json); // 壊れていればここで例外
  fromParsed(d);         // 移行できるか検証
  const ls = storage();
  backup();
  ls.setItem(KEY, json);
  lastJson = '';
  return true;
}
export function wipe() {
  const ls = storage();
  try { ls.removeItem(KEY); ls.removeItem(BACKUP); } catch (e) { /* noop */ }
  lastJson = '';
}
