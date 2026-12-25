/**
 * 로또 추첨기 애니메이션 (캔버스 · 그림·소리 모두 직접 만든 것).
 * 투명한 둥근 통 안에서 번호 공이 바람에 날려 계속 구르고, 하나씩 아래 관으로 빠져나온다.
 * 번호는 밖에서 정해 넘긴다(뽑기 규칙은 lotto.ts·stats.ts). 이 파일은 보여 주기만 한다.
 */
import { APP_FONT } from '../ui/font.ts';
import { play } from '../ui/sfx.ts';
import { prefersReducedMotion } from '../ui/dom.ts';

const TONE = (n: number) => n <= 10 ? '#fbc400' : n <= 20 ? '#4fa8f0' : n <= 30 ? '#ff5f55' : n <= 40 ? '#a9a9a9' : '#6fcf5f';
interface Ball { n: number; x: number; y: number; vx: number; vy: number; a: number; out?: number }

const sprites = new Map<string, HTMLCanvasElement>();
/** 공 그림을 미리 그려 둔다 (매 프레임 그라데이션을 새로 만들지 않도록) */
function sprite(n: number, r: number, dpr: number) {
  const key = `${n}-${r}-${dpr}`;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = Math.ceil(r * 2 * dpr);
  const g = c.getContext('2d')!; g.scale(dpr, dpr);
  const base = TONE(n), grd = g.createRadialGradient(r * .7, r * .55, r * .1, r, r, r);
  grd.addColorStop(0, '#fff'); grd.addColorStop(.25, base); grd.addColorStop(1, shade(base, -.45));
  g.fillStyle = grd; g.beginPath(); g.arc(r, r, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,.92)'; g.beginPath(); g.arc(r, r, r * .55, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#111'; g.font = `800 ${Math.round(r * .78)}px ${APP_FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(n), r, r + r * .05);
  sprites.set(key, c);
  return c;
}
function shade(hex: string, k: number) {
  const v = parseInt(hex.slice(1), 16), f = (x: number) => Math.max(0, Math.min(255, Math.round(x + (k < 0 ? x * k : (255 - x) * k))));
  return `rgb(${f(v >> 16)},${f((v >> 8) & 255)},${f(v & 255)})`;
}

const CALM_KEY = 'kkb-lotto-calm';
let calm = (() => { try { return localStorage.getItem(CALM_KEY) === '1'; } catch { return false; } })();
/** '움직임 끄기'를 누른 기기에서만 공을 멈춘다. 기기의 '애니메이션 줄이기'는 멈추지 않고 천천히 돌린다(추첨은 사람이 누른 동작이라) */
export const drumCalm = () => calm;
export function setDrumCalm(on: boolean) { calm = on; try { if (on) localStorage.setItem(CALM_KEY, '1'); else localStorage.removeItem(CALM_KEY); } catch { /* 저장소를 쓸 수 없는 환경 */ } }
export interface Drum { spin(on: boolean): void; draw(nums: number[], onEach?: (n: number, i: number) => void, gapMs?: number): Promise<void>; /** 남은 공을 기다리지 않고 바로 보여 준다 */ skip(): void; reset(): void; dispose(): void }

/** 공 사이의 쉬는 시간. 건너뛰면 기다리던 것과 남은 것이 모두 바로 끝난다 */
export function hurryUp() {
  let on = false, wake: (() => void) | null = null;
  return {
    get on() { return on; }, start() { on = false; },
    now() { on = true; wake?.(); },
    wait: (ms: number) => on ? Promise.resolve() : new Promise<void>((res) => { const id = setTimeout(done, ms); function done() { clearTimeout(id); wake = null; res(); } wake = done; }),
  };
}

/** mini: 홈 카드용 (공 18개, 소리 없음, 관 없음) */
export function createDrum(canvas: HTMLCanvasElement, opt: { mini?: boolean } = {}): Drum {
  const W = opt.mini ? 180 : 360, H = opt.mini ? 196 : 400;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr; canvas.height = H * dpr;
  const g = canvas.getContext('2d')!; g.scale(dpr, dpr);
  const cx = W / 2, cy = opt.mini ? 92 : 165, R = opt.mini ? 78 : 140, r = opt.mini ? 9 : 14;
  const gentle = prefersReducedMotion();
  let balls: Ball[] = [], spinning = !!opt.mini, raf = 0, last = 0, visible = true, wind = 0, alive = true;
  let flying: Ball | null = null, flyT = 0, flyDone: (() => void) | null = null;

  const rest = hurryUp();

  function fill() {
    const nums = opt.mini ? [3, 7, 11, 14, 19, 22, 24, 27, 31, 33, 36, 38, 41, 42, 44, 5, 16, 29] : Array.from({ length: 45 }, (_, i) => i + 1);
    balls = nums.map((n, i) => { const a = i * 2.4, d = R * .7 * Math.sqrt((i + 1) / nums.length); return { n, x: cx + Math.cos(a) * d, y: cy + R * .35 + Math.sin(a) * d * .45, vx: 0, vy: 0, a: 0 }; });
  }
  fill();

  function step(dt: number) {
    const gr = 900, jet = spinning ? 2200 : 0;
    wind += dt;
    for (const b of balls) {
      b.vy += gr * dt;
      if (jet) { // 아래에서 부는 바람: 바닥 근처 공을 위로, 좌우로 소용돌이
        const low = Math.max(0, (b.y - cy) / R);
        b.vy -= jet * (0.35 + low) * dt * (0.6 + Math.random() * .8);
        b.vx += (Math.sin(wind * 3 + b.n) * 900 + (cx - b.x) * 2) * dt;
      }
      b.vx *= 0.995; b.vy *= 0.995;
      b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.vx * dt / r;
      const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy), lim = R - r;
      if (d > lim) { // 통 벽에 부딪힘
        const nx = dx / d, ny = dy / d; b.x = cx + nx * lim; b.y = cy + ny * lim;
        const vn = b.vx * nx + b.vy * ny;
        if (vn > 0) { b.vx -= 1.75 * vn * nx; b.vy -= 1.75 * vn * ny; if (vn > 260 && !opt.mini) play('tick'); }
      }
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) { // 공끼리 부딪힘
      const p = balls[i]!, q = balls[j]!, dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy, m = 2 * r;
      if (d2 > m * m || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, o = (m - d) / 2;
      p.x -= nx * o; p.y -= ny * o; q.x += nx * o; q.y += ny * o;
      const rv = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
      if (rv < 0) { const k = -0.9 * rv; p.vx -= k * nx; p.vy -= k * ny; q.vx += k * nx; q.vy += k * ny; }
    }
  }

  function paint() {
    g.clearRect(0, 0, W, H);
    // 받침대
    g.fillStyle = '#d8f34e'; g.beginPath(); g.roundRect(cx - R * .38, cy + R + 4, R * .76, opt.mini ? 12 : 22, 6); g.fill();
    g.fillStyle = '#8fa32a'; g.fillRect(cx - R * .14, cy + R - 4, R * .28, 10);
    if (!opt.mini) { // 공이 나오는 관
      g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 2; g.beginPath(); g.roundRect(cx - 17, cy + R - 6, 34, 58, 12); g.stroke();
    }
    // 통 뒤쪽 유리
    const glass = g.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R);
    glass.addColorStop(0, 'rgba(255,255,255,.22)'); glass.addColorStop(.7, 'rgba(255,255,255,.05)'); glass.addColorStop(1, 'rgba(216,243,78,.18)');
    g.fillStyle = glass; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
    for (const b of balls) drawBall(b);
    // 앞쪽 유리 반사·테두리
    g.strokeStyle = 'rgba(216,243,78,.55)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = opt.mini ? 3 : 5; g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy, R * .86, Math.PI * 1.12, Math.PI * 1.42); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(cx, cy, R * .86, Math.PI * 1.5, Math.PI * 1.56); g.stroke();
    if (flying) drawBall(flying);
  }
  function drawBall(b: Ball) {
    const s = sprite(b.n, r, dpr);
    g.save(); g.translate(b.x, b.y); g.rotate(b.a); g.drawImage(s, -r, -r, r * 2, r * 2); g.restore();
  }

  function frame(t: number) {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(0.033, last ? (t - last) / 1000 : 0.016); last = t;
    if (!calm) { if (gentle) step(dt / 2); else { step(dt / 2); step(dt / 2); } }
    if (flying) { // 공이 관을 따라 내려간다
      flyT += dt / 0.7; const k = Math.min(1, flyT), e = k * k;
      flying.x = cx; flying.y = cy + R * .7 + e * (R * .3 + 42); flying.a += dt * 8;
      if (k >= 1) { flying = null; const f = flyDone; flyDone = null; f?.(); }
    }
    paint();
    // 뽑는 중 화면 밖으로 스크롤해도 공 이동 완료와 다음 번호 표시가 멈추지 않는다.
    if (flying || (visible && (spinning || balls.some((b) => Math.abs(b.vy) > 5)))) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => { if (!raf && alive) raf = requestAnimationFrame(frame); };
  const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; if (visible) kick(); });
  io.observe(canvas);
  paint(); kick();

  return {
    spin(on) { spinning = on; if (on && !opt.mini) play('whoosh'); kick(); },
    async draw(nums, onEach, gapMs = 1100) {
      spinning = true; rest.start(); kick();
      if (!opt.mini) play('whoosh');
      for (let i = 0; i < nums.length && alive; i++) {
        await rest.wait(calm ? 150 : gapMs);
        const n = nums[i]!, idx = balls.findIndex((b) => b.n === n);
        const b = idx >= 0 ? balls.splice(idx, 1)[0]! : { n, x: cx, y: cy, vx: 0, vy: 0, a: 0 };
        flying = b; flyT = 0; kick();
        await new Promise<void>((res) => {
          let finished = false;
          const finish = () => { if (finished) return; finished = true; clearTimeout(fallback); flying = null; flyDone = null; res(); };
          const fallback = setTimeout(finish, 1200);
          flyDone = finish;
          if (calm || rest.on || !alive) finish();
        });
        if (!alive) break;
        if (!rest.on) play('popup');
        onEach?.(n, i);
      }
      spinning = false; kick();
    },
    skip() { rest.now(); flyDone?.(); },
    reset() { fill(); flying = null; kick(); },
    dispose() { alive = false; io.disconnect(); if (raf) cancelAnimationFrame(raf); flyDone?.(); },
  };
}
