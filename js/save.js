// セーブデータ (localStorage) — 自動保存・エクスポート・インポート
import { newMeta } from './game.js';

const KEY = 'lumina-break-save-v1';
const BACKUP = 'lumina-break-save-v1-bak';

export function defaultSettings() {
  return {
    sfx: true, bgm: true, sfxVol: 0.8, bgmVol: 0.5,
    haptic: true, shake: true, dmg: 'all', notation: 'jp', quality: 'high', autoRush: false, buyMode: 1,
  };
}

function merge(base, data) {
  if (!data || typeof data !== 'object') return base;
  for (const k of Object.keys(base)) {
    if (data[k] === undefined) continue;
    if (base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) base[k] = merge(base[k], data[k]);
    else base[k] = data[k];
  }
  // 未知のキー (動的マップ) も保持
  for (const k of Object.keys(data)) if (base[k] === undefined) base[k] = data[k];
  return base;
}

export function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY) || localStorage.getItem(BACKUP); } catch (e) { /* private mode */ }
  const data = { meta: newMeta(), run: null, settings: defaultSettings(), savedAt: Date.now() };
  if (!raw) return data;
  try {
    const d = JSON.parse(raw);
    data.meta = merge(newMeta(), d.meta);
    data.settings = merge(defaultSettings(), d.settings);
    data.run = d.run && d.run.v === 1 ? d.run : null;
    data.savedAt = d.savedAt || Date.now();
  } catch (e) {
    console.warn('save parse failed', e);
  }
  return data;
}

let lastJson = '';
export function save(meta, run, settings) {
  const json = JSON.stringify({ v: 1, meta, run, settings, savedAt: Date.now() });
  if (json === lastJson) return true;
  try {
    localStorage.setItem(KEY, json);
    lastJson = json;
    return true;
  } catch (e) {
    console.warn('save failed', e);
    return false;
  }
}
export function backup() {
  try { const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(BACKUP, raw); } catch (e) { /* noop */ }
}

export function exportString(meta, run, settings) {
  const json = JSON.stringify({ v: 1, meta, run, settings, savedAt: Date.now() });
  return 'LB1:' + btoa(unescape(encodeURIComponent(json)));
}
export function importString(str) {
  str = (str || '').trim();
  if (!str.startsWith('LB1:')) throw new Error('形式が正しくありません');
  const json = decodeURIComponent(escape(atob(str.slice(4))));
  const d = JSON.parse(json);
  if (!d.meta) throw new Error('データが壊れています');
  localStorage.setItem(KEY, json);
  lastJson = '';
  return true;
}
export function wipe() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(BACKUP); } catch (e) { /* noop */ }
  lastJson = '';
}
