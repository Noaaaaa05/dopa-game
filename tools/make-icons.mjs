// アプリアイコン生成 (Playwright で canvas を描画して PNG 化)
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { writeFileSync } from 'node:fs';

const html = `<!DOCTYPE html><html><body style="margin:0;background:#000"><canvas id="c"></canvas><script>
function draw(size) {
  const c = document.getElementById('c'); c.width = c.height = size;
  const x = c.getContext('2d'); const s = size / 512;
  const bg = x.createRadialGradient(256*s, 230*s, 10*s, 256*s, 256*s, 360*s);
  bg.addColorStop(0, '#23286b'); bg.addColorStop(0.5, '#0d0f2e'); bg.addColorStop(1, '#04050d');
  x.fillStyle = bg; x.fillRect(0, 0, size, size);
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 70; i++) { x.fillStyle = 'rgba(255,255,255,' + (0.2 + Math.random() * 0.5) + ')'; const r = Math.random() < 0.85 ? 1.2 : 2.4; x.fillRect(Math.random() * size, Math.random() * size, r * s, r * s); }
  const glow = (cx, cy, r, col, a) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', 0)); x.fillStyle = g; x.fillRect(0, 0, size, size); };
  glow(256*s, 256*s, 260*s, 'rgba(255,79,216,A)', 0.35);
  glow(256*s, 256*s, 200*s, 'rgba(94,240,255,A)', 0.5);
  x.globalCompositeOperation = 'source-over';
  // 結晶
  const pts = [[256, 70], [372, 210], [330, 400], [182, 400], [140, 210]];
  const cx = 250, cy = 245;
  const cols = ['#9ff5ff', '#5bb8ff', '#3a6cff', '#7a4bff', '#c49bff'];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    x.beginPath(); x.moveTo(cx*s, cy*s); x.lineTo(p[0]*s, p[1]*s); x.lineTo(q[0]*s, q[1]*s); x.closePath();
    x.fillStyle = cols[i]; x.fill();
  }
  x.lineJoin = 'round'; x.strokeStyle = 'rgba(230,252,255,0.95)'; x.lineWidth = 7*s;
  x.beginPath(); pts.forEach((p, i) => i ? x.lineTo(p[0]*s, p[1]*s) : x.moveTo(p[0]*s, p[1]*s)); x.closePath(); x.stroke();
  x.lineWidth = 3*s; x.strokeStyle = 'rgba(230,252,255,0.6)';
  for (const p of pts) { x.beginPath(); x.moveTo(cx*s, cy*s); x.lineTo(p[0]*s, p[1]*s); x.stroke(); }
  // ひび割れ
  x.strokeStyle = '#ffffff'; x.lineWidth = 6*s; x.lineCap = 'round';
  x.beginPath(); x.moveTo(300*s, 120*s); x.lineTo(262*s, 200*s); x.lineTo(296*s, 238*s); x.lineTo(240*s, 330*s); x.stroke();
  // 光の核
  x.globalCompositeOperation = 'lighter';
  glow(262*s, 228*s, 120*s, 'rgba(255,255,255,A)', 0.9);
  glow(262*s, 228*s, 40*s, 'rgba(255,255,255,A)', 1);
  // 十字の光芒
  x.fillStyle = 'rgba(255,255,255,0.85)';
  x.beginPath(); x.ellipse(262*s, 228*s, 150*s, 5*s, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(262*s, 228*s, 5*s, 150*s, 0, 0, Math.PI * 2); x.fill();
  return c.toDataURL('image/png');
}
</script></body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html);
for (const [name, size] of [['icon-512.png', 512], ['icon-192.png', 192], ['apple-touch-icon.png', 180]]) {
  const url = await page.evaluate((s) => draw(s), size);
  writeFileSync(new URL(`../icons/${name}`, import.meta.url), Buffer.from(url.split(',')[1], 'base64'));
  console.log('wrote', name);
}
await browser.close();
