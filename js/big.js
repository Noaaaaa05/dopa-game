// 巨大数クラス N — 正の数を常用対数 (log10) で保持する不変オブジェクト。
// 1e308 を超えても扱える (指数部は JS の数値なので実質無限)。0 は l = -Infinity。
// 負の数は扱わない (引き算は 0 で下げ止まる)。
export class N {
  constructor(l) { this.l = l; }

  static fromNumber(x) { return x > 0 && x === x ? new N(Math.log10(x)) : ZERO; }
  static fromLog(l) { return l === l && l !== -Infinity ? new N(l) : ZERO; }
  /** number / 文字列 ("N:<log>" or 数値) / N を N に変換 */
  static from(x) {
    if (x instanceof N) return x;
    if (typeof x === 'number') return N.fromNumber(x);
    if (typeof x === 'string') {
      if (x.charCodeAt(0) === 78 && x.charCodeAt(1) === 58) return N.safeLog(parseFloat(x.slice(2)));
      return N.fromNumber(parseFloat(x));
    }
    if (x && typeof x.l === 'number') return N.safeLog(x.l);
    return ZERO;
  }
  /** 読み込んだデータ用: 有限でない値 (NaN・無限大) は 0 として扱う */
  static safeLog(l) { return Number.isFinite(l) ? new N(l) : ZERO; }
  /** JSON.parse 用の復元関数 */
  static reviver(k, v) {
    return typeof v === 'string' && v.length > 2 && v.charCodeAt(0) === 78 && v.charCodeAt(1) === 58 ? N.safeLog(parseFloat(v.slice(2))) : v;
  }
  static max(a, b) { return N.from(a).l >= N.from(b).l ? N.from(a) : N.from(b); }
  static min(a, b) { return N.from(a).l <= N.from(b).l ? N.from(a) : N.from(b); }

  get zero() { return this.l === -Infinity; }
  log10() { return this.l; }
  toNumber() {
    const l = this.l;
    if (l === -Infinity) return 0;
    if (l > 308.25) return Infinity;
    const v = 10 ** l;
    return v < 1e9 ? Math.round(v * 1e6) / 1e6 : v;
  }
  valueOf() { return this.toNumber(); }
  toJSON() { return 'N:' + this.l; }
  toString() { return this.l < 15 ? String(this.toNumber()) : `${(10 ** (this.l - Math.floor(this.l))).toFixed(3)}e${Math.floor(this.l)}`; }

  add(b) {
    if (!(b instanceof N)) b = N.from(b);
    const a = this.l, c = b.l;
    if (c === -Infinity) return this;
    if (a === -Infinity) return b;
    if (a >= c) { const d = c - a; return d < -17 ? this : new N(a + Math.log10(1 + 10 ** d)); }
    const d = a - c; return d < -17 ? b : new N(c + Math.log10(1 + 10 ** d));
  }
  /** this - b (b >= this なら 0) */
  sub(b) {
    if (!(b instanceof N)) b = N.from(b);
    if (b.l === -Infinity) return this;
    const d = b.l - this.l;
    if (d > -1e-13) return ZERO;
    if (d < -17) return this;
    return new N(this.l + Math.log10(1 - 10 ** d));
  }
  mul(b) {
    if (typeof b === 'number') {
      if (!(b > 0) || this.l === -Infinity) return ZERO;
      return b === 1 ? this : new N(this.l + Math.log10(b));
    }
    if (!(b instanceof N)) b = N.from(b);
    if (b.l === -Infinity || this.l === -Infinity) return ZERO;
    return new N(this.l + b.l);
  }
  /** 10^l 倍 */
  mulLog(l) { return this.l === -Infinity || l === 0 ? this : new N(this.l + l); }
  div(b) {
    if (typeof b === 'number') return b > 0 ? (this.l === -Infinity ? ZERO : new N(this.l - Math.log10(b))) : this;
    if (!(b instanceof N)) b = N.from(b);
    if (b.l === -Infinity) return this;
    return this.l === -Infinity ? ZERO : new N(this.l - b.l);
  }
  pow(p) { return this.l === -Infinity ? (p === 0 ? ONE : ZERO) : new N(this.l * p); }
  /** 小さい数の切り捨て (大きい数はそのまま) */
  floor() { return this.l < 15 ? N.fromNumber(Math.floor(this.toNumber() + 1e-9)) : this; }
  ceil() { return this.l < 15 ? N.fromNumber(Math.ceil(this.toNumber() - 1e-9)) : this; }

  cmp(b) {
    const c = b instanceof N ? b.l : typeof b === 'number' ? (b > 0 ? Math.log10(b) : -Infinity) : N.from(b).l;
    return this.l > c ? 1 : this.l < c ? -1 : 0;
  }
  gt(b) { return this.cmp(b) > 0; }
  gte(b) { return this.cmp(b) >= 0; }
  lt(b) { return this.cmp(b) < 0; }
  lte(b) { return this.cmp(b) <= 0; }
}
export const ZERO = new N(-Infinity);
export const ONE = new N(0);
export const L10 = (x) => (x > 0 ? Math.log10(x) : -Infinity);
