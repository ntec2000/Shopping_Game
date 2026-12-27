/** 날씨 화면의 하늘: 잡음으로 직접 만든 구름에 빛과 그림자를 넣고 비·눈·별·해를 더한다. 사진 파일을 쓰지 않는다.
 *  흰 글자가 늘 읽히게 어두운 무채색 안에서만 그린다. 구름은 잠깐 흐르다 멈추고(docs/움직임_규칙.md), 동작 줄이기면 처음부터 멈춰 있다 */
import '../sky.css';
import { h } from './dom.ts';
import type { Sky } from './city-weather.ts';

const N = 256, REST_MS = 14_000;
/** 이음매 없이 이어지는 구름 짙기 0..1 */
export function cloudField(seed = 7): Float32Array {
  const out = new Float32Array(N * N); let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let cell = 64, amp = .5; cell >= 2; cell /= 2, amp *= .52) {
    const g = N / cell, v = Float32Array.from({ length: g * g }, rnd), ease = (t: number) => t * t * (3 - 2 * t);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const gx = Math.floor(x / cell), gy = Math.floor(y / cell), fx = ease(x / cell - gx), fy = ease(y / cell - gy), at = (a: number, b: number) => v[(b % g) * g + a % g]!;
      out[y * N + x]! += amp * ((at(gx, gy) * (1 - fx) + at(gx + 1, gy) * fx) * (1 - fy) + (at(gx, gy + 1) * (1 - fx) + at(gx + 1, gy + 1) * fx) * fy);
    }
  }
  let lo = Infinity, hi = -Infinity; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return out.map((v) => (v - lo) / (hi - lo));
}
/** 하늘마다: 위·아래 밝기, 구름이 덮는 정도, 구름의 가장 밝은 곳(흰 글자와 4.5:1이 되는 118 아래) */
type Look = { top: number; low: number; cover: number; light: number };
export const lookOf = (sky: Sky, night: boolean, text = ''): Look =>
  sky === 'sun' ? night ? { top: 8, low: 34, cover: .2, light: 60 } : { top: 58, low: 104, cover: .3, light: 116 }
    : sky === 'cloud' ? text.startsWith('흐') ? { top: night ? 10 : 24, low: night ? 30 : 52, cover: .74, light: night ? 96 : 104 } : { top: night ? 8 : 40, low: night ? 30 : 84, cover: .52, light: night ? 104 : 116 }
      : sky === 'rain' ? { top: night ? 8 : 18, low: night ? 24 : 46, cover: .82, light: night ? 80 : 92 } : { top: night ? 12 : 44, low: night ? 36 : 84, cover: .7, light: night ? 100 : 114 };

let field: Float32Array | null = null;
function cloudTile(look: Look): HTMLCanvasElement {
  field ??= cloudField(); const cv = h('canvas', { width: N, height: N }), g = cv.getContext('2d')!, img = g.createImageData(N, N), edge = 1 - look.cover, f = field;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, d = f[i]!, a = Math.min(1, Math.max(0, (d - edge * .92) / .3)), lit = Math.min(1, Math.max(0, .5 + (d - f[((y + N - 6) % N) * N + (x + 5) % N]!) * 3.2)); // 오른쪽 위에서 오는 빛
    const v = look.low * .55 + (look.light - look.low * .55) * lit * (.55 + .45 * a); img.data.set([v, v, v * .97, a * a * (3 - 2 * a) * 235], i * 4);
  }
  g.putImageData(img, 0, 0); return cv;
}

/** 글 뒤에 까는 하늘. 화면에서 사라지면 저절로 멈춘다. rest면 움직이지 않는 한 장(홈 위젯) */
export function skyScene(sky: Sky, night: boolean, text: string, rest = false): HTMLCanvasElement {
  const cv = h('canvas', { class: 'wea-sky', 'aria-hidden': 'true' }), look = lookOf(sky, night, text), tile = cloudTile(look), g = cv.getContext('2d')!;
  let s = 42; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, bits = Array.from({ length: sky === 'rain' ? 130 : sky === 'snow' ? 90 : 70 }, () => [rnd(), rnd(), rnd()] as const);
  let W = 0, H = 0;
  const paint = (t: number) => {
    const sky0 = g.createLinearGradient(0, 0, 0, H), tone = (v: number) => `rgb(${v} ${v} ${Math.round(v * .96)})`; sky0.addColorStop(0, tone(look.top)); sky0.addColorStop(1, tone(look.low)); g.globalAlpha = 1; g.fillStyle = sky0; g.fillRect(0, 0, W, H);
    if (night && sky !== 'rain' && sky !== 'snow') for (const [x, y, z] of bits) { g.fillStyle = `rgb(255 255 255 / ${(.25 + z * .65).toFixed(2)})`; g.beginPath(); g.arc(x * W, y * H * .8, .4 + z * .9, 0, 7); g.fill(); }
    if (!text.startsWith('흐') && sky !== 'rain' && sky !== 'snow') { const x = W * .56, y = H * .3, r = night ? W * .34 : W * .6, glow = g.createRadialGradient(x, y, 0, x, y, r); glow.addColorStop(0, `rgb(236 255 150 / ${night ? .16 : .3})`); glow.addColorStop(1, 'rgb(236 255 150 / 0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H); }
    for (const [size, speed, alpha, dy] of [[W * 2.4, 6, .8, -.3], [W * 1.5, 13, .8, -.62]] as const) { g.globalAlpha = alpha; const w = size, tall = w * .7, x0 = -((t / 1000 * speed) % w); for (let y = tall * dy; y < H; y += tall) for (let x = x0; x < W; x += w) g.drawImage(tile, x, y, w + 1, tall + 1); } // 이음매 없는 무늬라 옆으로도 아래로도 이어 붙인다
    g.globalAlpha = 1;
    if (sky === 'rain') { g.strokeStyle = 'rgb(255 255 255 / .34)'; for (const [x, y, z] of bits) { const len = 9 + z * 13, py = ((y + t / 1000 * (.95 + z * .6)) % 1.1) * H, px = x * W * 1.1 - py * .12; g.lineWidth = .6 + z * .7; g.beginPath(); g.moveTo(px, py); g.lineTo(px - len * .14, py + len); g.stroke(); } }
    if (sky === 'snow') for (const [x, y, z] of bits) { g.fillStyle = `rgb(255 255 255 / ${(.4 + z * .5).toFixed(2)})`; g.beginPath(); g.arc(x * W + Math.sin(t / 1400 + x * 20) * 7, ((y + t / 1000 * (.05 + z * .07)) % 1.04) * H, .9 + z * 1.9, 0, 7); g.fill(); }
  };
  const still = rest || matchMedia('(prefers-reduced-motion: reduce)').matches; let began = 0, last = 0, shown = false;
  const gone = () => { if (cv.isConnected) shown = true; return shown && !cv.isConnected; }; // 화면에 붙기 전에 불릴 수도 있다(받아 둔 날씨를 바로 그릴 때)
  const frame = (t: number) => { if (gone()) { size.disconnect(); return; } began ||= t; if (t - last > 32) { last = t; paint(t - began + 4000); } if (t - began < REST_MS) requestAnimationFrame(frame); };
  const size = new ResizeObserver(() => { if (gone()) { size.disconnect(); return; } const dpr = Math.min(2, devicePixelRatio || 1); W = cv.clientWidth; H = cv.clientHeight; if (!W || !H) return; cv.width = W * dpr; cv.height = H * dpr; g.setTransform(dpr, 0, 0, dpr, 0, 0); paint(last ? last - began + 4000 : 4000); });
  size.observe(cv); if (!still) requestAnimationFrame(frame);
  return cv;
}
