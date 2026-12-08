// 汎用ユーティリティ: 数値表記・乱数・補間など

const JP_UNITS = ['', '万', '億', '兆', '京', '垓', '秭', '穣', '溝', '澗', '正', '載', '極', '恒河沙', '阿僧祇', '那由他', '不可思議', '無量大数'];

let notation = 'jp'; // 'jp' | 'sci'
export function setNotation(n) { notation = n; }

function trunc(v, digits) {
  const p = 10 ** digits;
  return Math.floor(v * p + 1e-9) / p;
}

function short(v) {
  // v: 1 <= v < 10000
  if (v < 10) return trunc(v, 2).toFixed(2);
  if (v < 100) return trunc(v, 1).toFixed(1);
  return Math.floor(v).toString();
}

/** 数値を日本式単位 (万・億・兆…無量大数) で整形。巨大数 N (log10 表現) にも対応 */
export function fmt(n) {
  if (n && typeof n === 'object') return fmtLog(n.l);
  if (n === Infinity) return '∞';
  if (!(n === n)) return '0';
  if (n < 0) return '-' + fmt(-n);
  if (n < 10) return n < 1 && n > 0 ? trunc(n, 2).toString() : (Math.floor(n * 10) / 10).toString();
  if (n < 1e4) return Math.floor(n).toLocaleString('ja-JP');
  return fmtLog(Math.log10(n));
}

/** log10 値から表示文字列を作る (1e308 を超える数も表示できる) */
export function fmtLog(l) {
  if (l === -Infinity || !(l === l)) return '0';
  if (l === Infinity) return '∞';
  if (l < 4) return fmt(10 ** l);
  const e10 = Math.floor(l + 1e-12);
  const mant = 10 ** (l - e10);
  if (notation === 'sci' || e10 >= (JP_UNITS.length + 0) * 4) {
    if (e10 >= 1e12) return 'ee' + (Math.log10(l)).toFixed(2);
    return trunc(mant, 2).toFixed(2) + 'e' + e10.toLocaleString('en-US');
  }
  const idx = Math.floor(e10 / 4);
  const v = mant * 10 ** (e10 - idx * 4);
  if (v >= 9999.5 && idx + 1 < JP_UNITS.length) return '1.00' + JP_UNITS[idx + 1];
  return short(v) + JP_UNITS[idx];
}

/** 倍率表示 (×1.50 / ×120 / ×1.2億 / ×1.0e500) */
export function fmtMul(x) {
  if (x && typeof x === 'object') return fmtLog(x.l);
  return x < 100 ? (Math.round(x * 100) / 100).toString() : fmt(x);
}
export function fmtMulLog(l) { return l < 2 ? fmtMul(10 ** l) : fmtLog(l); }

/** 整数のみのシンプルな表記 (小数を出さない) */
export function fmtInt(n) {
  if (n && typeof n === 'object') return n.l < 4 ? Math.floor(10 ** n.l + 1e-6).toLocaleString('ja-JP') : fmtLog(n.l);
  if (n < 1e4) return Math.floor(n).toLocaleString('ja-JP');
  return fmt(n);
}

export function fmtPct(x, digits = 0) {
  return (x * 100).toFixed(digits) + '%';
}

export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h > 0) return `${h}時間${m}分`;
  if (m > 0) return `${m}分${s.toString().padStart(2, '0')}秒`;
  return `${s}秒`;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function weightedPick(items, weightFn, rng = Math.random) {
  let total = 0;
  for (const it of items) total += Math.max(0, weightFn(it));
  if (total <= 0) return null;
  let r = rng() * total;
  for (const it of items) {
    r -= Math.max(0, weightFn(it));
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

/** シード付き乱数 (mulberry32) — 敵の見た目を安定させるため */
export function seeded(seed) {
  let a = (seed * 4294967296) >>> 0 || 1;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ease = {
  outCubic: (t) => 1 - (1 - t) ** 3,
  outBack: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2; },
  outElastic: (t) => t === 0 ? 0 : t === 1 ? 1 : 2 ** (-10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI / 3)) + 1,
  inOutSine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
};

export function hsl(h, s, l, a = 1) {
  return a >= 1 ? `hsl(${h},${s}%,${l}%)` : `hsla(${h},${s}%,${l}%,${a})`;
}
