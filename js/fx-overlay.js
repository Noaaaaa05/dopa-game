// 全画面の演出 (輪廻・帰還)。canvas 1枚で描き、タップで飛ばせる
const TAU = Math.PI * 2;

function hexRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * k: 0 帰還 / 1 転生 / 2 覚醒 / 3 超越 / 4 次元昇華 / 5 創世
 * 演出の長さ: full 約2.6秒 (創世は3.4秒)、short 約1.2秒
 */
export function playPrestigeAnim(k, { color = '#9ff3ff', color2 = '#c58bff', short = false, onDone } = {}) {
  const cv = document.createElement('canvas');
  cv.className = 'pfx-cv';
  document.getElementById('app').appendChild(cv);
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = window.innerWidth, H = window.innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const [r1, g1, b1] = hexRgb(color), [r2, g2, b2] = hexRgb(color2);
  const C1 = `${r1},${g1},${b1}`, C2 = `${r2},${g2},${b2}`;
  const dur = (short ? 1.2 : k === 5 ? 3.4 : 2.6);
  const cx = W / 2, cy = H * 0.45, M = Math.max(W, H);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pts = Array.from({ length: short ? 60 : 140 }, () => ({ a: Math.random() * TAU, d: rnd(0.3, 1.2) * M * 0.6, s: rnd(1, 3), sp: rnd(0.6, 1.4) }));
  const frags = Array.from({ length: 12 }, (_, i) => ({ a: (i / 12) * TAU, d: rnd(0.5, 0.9) * M * 0.5, r: rnd(0, TAU) }));
  let t = 0, last = performance.now(), done = false;
  const finish = () => {
    if (done) return;
    done = true;
    cv.classList.add('out');
    setTimeout(() => cv.remove(), 400);
    if (onDone) onDone();
  };
  cv.addEventListener('pointerdown', finish);
  const glow = (x, y, r, col, a) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${col},${a})`); g.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const ring = (r, w, col, a) => { c.strokeStyle = `rgba(${col},${a})`; c.lineWidth = w; c.beginPath(); c.arc(cx, cy, Math.max(0.1, r), 0, TAU); c.stroke(); };
  const frame = (now) => {
    if (done) return;
    try { draw(now); } catch (e) { console.warn('prestige fx', e); finish(); }
  };
  const draw = (now) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    t += dt;
    const p = Math.min(1, t / dur);
    c.globalCompositeOperation = 'source-over';
    // 背景 (徐々に暗く、最後に明ける)
    const bgA = p < 0.15 ? p / 0.15 * 0.9 : p > 0.82 ? 0.9 * (1 - (p - 0.82) / 0.18) : 0.9;
    c.clearRect(0, 0, W, H);
    c.fillStyle = `rgba(3,3,12,${bgA})`; c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'lighter';
    const q = short ? Math.min(1, p * 1.1) : p;
    switch (k) {
      case 0: case 1: {
        // 帰還: 光が中心へ集まる / 転生: 欠片が集まって核が組み直される
        const gather = Math.min(1, q / 0.6);
        for (const s of pts) {
          const d = s.d * (1 - gather ** (0.8 * s.sp));
          const a = s.a + gather * 1.6 * s.sp;
          const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
          c.fillStyle = `rgba(${k ? C2 : C1},${0.4 + 0.6 * gather})`;
          c.fillRect(x - s.s / 2, y - s.s / 2, s.s, s.s);
        }
        if (k === 1) {
          for (const f of frags) {
            const d = f.d * (1 - Math.min(1, q / 0.55));
            const x = cx + Math.cos(f.a + q * 2) * d, y = cy + Math.sin(f.a + q * 2) * d;
            c.save(); c.translate(x, y); c.rotate(f.r + q * 6);
            c.fillStyle = `rgba(${C1},0.8)`;
            c.beginPath(); c.moveTo(0, -12); c.lineTo(8, 0); c.lineTo(0, 12); c.lineTo(-8, 0); c.closePath(); c.fill();
            c.restore();
          }
          if (q > 0.55) {
            // 組み上がった核 (回転する多面体)
            const e = Math.min(1, (q - 0.55) / 0.2);
            c.save(); c.translate(cx, cy); c.rotate(t * 0.8);
            c.strokeStyle = `rgba(${C1},${e})`; c.lineWidth = 2;
            for (let i = 0; i < 2; i++) {
              c.beginPath();
              for (let j = 0; j <= 6; j++) { const a = j * TAU / 6 + i * TAU / 12; c[j ? 'lineTo' : 'moveTo'](Math.cos(a) * 46 * e, Math.sin(a) * 46 * e); }
              c.stroke();
            }
            c.restore();
          }
        }
        glow(cx, cy, 60 + gather * 140, k ? C2 : C1, 0.25 + gather * 0.5);
        if (q > 0.6) { const b = (q - 0.6) / 0.4; ring(b * M * 0.9, 10 * (1 - b) + 1, '255,255,255', 1 - b); glow(cx, cy, 300 * b + 100, '255,255,255', 0.6 * (1 - b)); }
        break;
      }
      case 2: {
        // 覚醒: 巨大な光輪と光の翼
        const e = Math.min(1, q / 0.4);
        for (let i = 0; i < 3; i++) {
          c.save(); c.translate(cx, cy - 20); c.scale(1, 0.28 + i * 0.05);
          c.strokeStyle = `rgba(${i === 1 ? C2 : C1},${0.8 * e})`; c.lineWidth = 6 - i * 1.5;
          c.beginPath(); c.arc(0, 0, Math.max(0.1, (120 + i * 46) * e + Math.sin(t * 2 + i) * 4), 0, TAU); c.stroke();
          c.restore();
        }
        for (const sd of [-1, 1]) {
          for (let f = 0; f < 6; f++) {
            const ang = sd * (0.25 + f * 0.17) * e;
            const len = (M * 0.35 - f * 18) * e;
            c.save(); c.translate(cx, cy); c.rotate(-Math.PI / 2 + ang + sd * 0.6);
            const g = c.createLinearGradient(0, 0, len, 0);
            g.addColorStop(0, `rgba(${C1},0.5)`); g.addColorStop(1, `rgba(${C1},0)`);
            c.fillStyle = g;
            c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -22, len, 0); c.quadraticCurveTo(len * 0.5, 8, 0, 0); c.fill();
            c.restore();
          }
        }
        // 光条
        c.save(); c.translate(cx, cy); c.rotate(t * 0.3);
        for (let i = 0; i < 24; i++) { c.rotate(TAU / 24); c.fillStyle = `rgba(${C2},${0.12 * e})`; c.beginPath(); c.moveTo(0, 0); c.lineTo(M, -12); c.lineTo(M, 12); c.fill(); }
        c.restore();
        glow(cx, cy, 200, C1, 0.6 * e);
        break;
      }
      case 3: {
        // 超越: 限界の壁にひびが入り、上へ砕け散る
        const wallY = cy + 40;
        const crack = Math.min(1, q / 0.45), br = Math.max(0, (q - 0.45) / 0.55);
        if (br <= 0) {
          c.fillStyle = `rgba(${C1},0.25)`; c.fillRect(0, wallY - 3, W, 6);
          c.strokeStyle = `rgba(255,255,255,${crack})`; c.lineWidth = 1.5;
          c.beginPath();
          for (let i = 0; i < 7; i++) { let x = cx, y = wallY; c.moveTo(x, y); for (let j = 0; j < 4 * crack; j++) { x += (i - 3) * 14 + Math.sin(i * 7 + j) * 20; y += (j % 2 ? -1 : 1) * 16; c.lineTo(x, y); } }
          c.stroke();
          glow(cx, wallY, 80 + crack * 120, '255,255,255', 0.5 * crack);
        } else {
          for (let i = 0; i < 40; i++) {
            const x = (i / 40) * W + Math.sin(i * 13) * 10, sp = 300 + (i * 37 % 200);
            const y = wallY - br * sp * (1 + (i % 3) * 0.3);
            c.save(); c.translate(x, y); c.rotate(br * (i % 5 - 2));
            c.fillStyle = `rgba(${i % 2 ? C1 : C2},${1 - br})`; c.fillRect(-8, -3, 16, 6);
            c.restore();
          }
          glow(cx, wallY, M * br, '255,255,255', 0.5 * (1 - br));
          c.fillStyle = `rgba(255,255,255,${0.5 * (1 - br)})`; c.fillRect(cx - 3, 0, 6, wallY);
        }
        break;
      }
      case 4: {
        // 次元昇華: 格子の次元壁が中心へ崩れ落ちる
        const col = Math.min(1, q / 0.75);
        const n = 10;
        c.strokeStyle = `rgba(${C1},${0.7 * (1 - col * 0.6)})`; c.lineWidth = 1.2;
        c.beginPath();
        for (let i = -n; i <= n; i++) {
          for (let j = -n; j < n; j++) {
            const map = (u, v) => { const x = u * M * 0.08, y = v * M * 0.08; const d = Math.hypot(x, y) + 1; const s = 1 - col * Math.min(1, 80 / d + col * 0.6); const a = col * 2.5 / (1 + d / 200); return [cx + (x * Math.cos(a) - y * Math.sin(a)) * s, cy + (x * Math.sin(a) + y * Math.cos(a)) * s]; };
            const [ax, ay] = map(i, j), [bx, by] = map(i, j + 1), [dx, dy] = map(j, i), [ex, ey] = map(j + 1, i);
            c.moveTo(ax, ay); c.lineTo(bx, by); c.moveTo(dx, dy); c.lineTo(ex, ey);
          }
        }
        c.stroke();
        glow(cx, cy, 80 + col * 220, C2, 0.3 + col * 0.5);
        if (q > 0.75) { const b = (q - 0.75) / 0.25; ring(b * M, 14 * (1 - b) + 1, C1, 1 - b); }
        break;
      }
      case 5: {
        // 創世: 宇宙が一点に崩れ、虹の光とともに生まれ直す
        const imp = Math.min(1, q / 0.5), bang = Math.max(0, (q - 0.55) / 0.45);
        if (bang <= 0) {
          for (const s of pts) {
            const d = s.d * (1 - imp ** 1.5);
            const a = s.a + imp * 4 * s.sp;
            c.fillStyle = `hsla(${(s.a * 57) % 360},80%,75%,${0.5 + imp * 0.5})`;
            c.fillRect(cx + Math.cos(a) * d - 1, cy + Math.sin(a) * d - 1, s.s, s.s);
          }
          c.globalCompositeOperation = 'source-over';
          c.fillStyle = `rgba(0,0,0,${0.9 * imp})`; c.beginPath(); c.arc(cx, cy, 30 + imp * 30, 0, TAU); c.fill();
          c.globalCompositeOperation = 'lighter';
          ring(32 + imp * 30, 2, '255,220,180', imp);
        } else {
          glow(cx, cy, M * (0.2 + bang), '255,255,255', 0.9 * (1 - bang));
          for (let i = 0; i < 6; i++) { c.strokeStyle = `hsla(${i * 60 + t * 120},100%,70%,${1 - bang})`; c.lineWidth = 8 * (1 - bang) + 1; c.beginPath(); c.arc(cx, cy, Math.max(0.1, bang * M * (0.4 + i * 0.12)), 0, TAU); c.stroke(); }
          for (const s of pts) {
            const d = s.d * bang * 1.4 * s.sp;
            c.fillStyle = `hsla(${(s.a * 57) % 360},90%,80%,${1 - bang})`;
            c.fillRect(cx + Math.cos(s.a) * d, cy + Math.sin(s.a) * d, s.s + 1, s.s + 1);
          }
        }
        break;
      }
    }
    if (p >= 1) { finish(); return; }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  // 万一描画が止まっても (タブの非表示など) 一定時間で必ず閉じる
  setTimeout(finish, (dur + 1.5) * 1000);
  return { skip: finish, dur };
}
