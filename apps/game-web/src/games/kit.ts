/**
 * 게임 라운지 공통 도구. 고급 10·3D 5·해외 인기 6·카지노식 10·보드 10이 같이 쓴다.
 * - 카드 그림은 public/cards/(CC0), 화투는 public/hwatu/(CC BY-SA 4.0), 주사위는 cards-art.ts. 체스 규칙만 chess.js(BSD-2-Clause)를 쓴다.
 * - 포인트·할인권과 연결하지 않는다. 기록은 이 기기에만 저장한다.
 * - 카지노식 게임의 '재미 칩'은 이 기기 안의 놀이용 숫자일 뿐, 포인트·현금·경품으로 바꿀 수 없다.
 */
import { h } from '../ui/dom.ts';
import { play, type GameSfx } from '../ui/sfx-game.ts';
import { isGameKeyboardTarget, normalizeGameKey } from './keyboard.ts';
import { canStartSwipe, SwipeInput } from './swipe.ts';

export type Cat = 'open' | 'adv' | '3d' | 'world' | 'casino' | 'board' | 'strat' | 'mini';
export interface GameCtx {
  stage: HTMLElement;
  /** 한 판이 끝났을 때 (점수, 높을수록 좋은지) */
  end(score: number, text?: string, judged?: boolean): void; // judged: 서버가 확인하고 스스로 적립하는 게임
  sfx(s: GameSfx, n?: number): void;
  /** 정리할 일 등록 (타이머·키 이벤트 등) */
  onDispose(f: () => void): void;
}
export interface GameDef { id: string; cat: Cat; name: string; desc: string; art: string; unit: string; better: 'high' | 'low'; credit?: string; /** 재미로만 하는 게임: 포인트를 주지 않고 오늘의 포인트 표시도 없다 */ fun?: true; /** 목록에 보일 실제 게임 화면 */ thumb?: string; /** 공개 게임의 갈래 */ tag?: string; run(c: GameCtx): void }

export const rand = (n: number) => Math.floor(Math.random() * n);
export const shuffle = <T,>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j]!, a[i]!]; } return a; };
export const btn = (text: string, cls = 'btn', on?: () => void) => { const b = h('button', { class: cls, type: 'button' }, text); if (on) b.addEventListener('click', on); return b; };
const delays = new WeakMap<GameCtx, { active: boolean; timers: Set<number> }>();
/** 한 판의 대기는 한 묶음으로 관리해 나가기·다시 하기 때 모두 취소한다. */
export function later(c: GameCtx, run: () => void, ms: number) {
  let group = delays.get(c);
  if (!group) {
    group = { active: true, timers: new Set() }; delays.set(c, group);
    const own = group;
    c.onDispose(() => { own.active = false; own.timers.forEach(clearTimeout); own.timers.clear(); });
  }
  if (!group.active) return;
  const own = group, id = window.setTimeout(() => { own.timers.delete(id); if (own.active) run(); }, ms);
  own.timers.add(id);
}
export const sleep = (ms: number, c: GameCtx) => new Promise<void>((r) => later(c, r, ms));

/** 선명한 캔버스 (CSS 크기 w×h, 기기 배율 반영) */
export function canvas(w: number, hgt: number, label: string) {
  const cv = h('canvas', { class: 'gx-cv', role: 'img', 'aria-label': label });
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = w * dpr; cv.height = hgt * dpr; cv.style.aspectRatio = `${w} / ${hgt}`;
  const g = cv.getContext('2d')!; g.scale(dpr, dpr);
  return { cv, g };
}
/** requestAnimationFrame 반복 (dt 초). 화면이 숨으면 멈춘다 */
export function loop(c: GameCtx, f: (dt: number) => boolean | void) {
  let raf = 0, last = 0, on = true;
  const fr = (t: number) => { raf = 0; if (!on || document.hidden) return; const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t; if (f(dt) === false) { on = false; return; } if (on && !document.hidden) raf = requestAnimationFrame(fr); };
  const vis = () => { cancelAnimationFrame(raf); raf = 0; last = 0; if (on && !document.hidden) raf = requestAnimationFrame(fr); };
  vis();
  document.addEventListener('visibilitychange', vis);
  c.onDispose(() => { on = false; cancelAnimationFrame(raf); document.removeEventListener('visibilitychange', vis); });
}
/** 방향 입력: 키보드 화살표·WASD + 화면 밀기 + 버튼 패드 */
export function dirs(c: GameCtx, el: HTMLElement, on: (d: 'up' | 'down' | 'left' | 'right' | 'act') => void) {
  const K: Record<string, 'up' | 'down' | 'left' | 'right' | 'act'> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', ' ': 'act' };
  const key = (e: KeyboardEvent) => { if (!isGameKeyboardTarget(e.target)) return; const d = K[normalizeGameKey(e.key)]; if (d) { e.preventDefault(); on(d); } };
  window.addEventListener('keydown', key);
  const swipe = new SwipeInput();
  el.addEventListener('pointerdown', (e) => { if (canStartSwipe(e)) swipe.down(e.pointerId, e.clientX, e.clientY); });
  el.addEventListener('pointercancel', (e) => swipe.cancel(e.pointerId));
  el.addEventListener('pointerleave', (e) => swipe.cancel(e.pointerId));
  el.addEventListener('pointerup', (e) => { const direction = swipe.up(e.pointerId, e.clientX, e.clientY); if (direction) on(direction); });
  el.style.touchAction = 'pinch-zoom';
  c.onDispose(() => window.removeEventListener('keydown', key));
}
export function pad(on: (d: 'up' | 'down' | 'left' | 'right' | 'act') => void, act = '') {
  const b = (d: 'up' | 'down' | 'left' | 'right' | 'act', t: string, label: string) => { const x = h('button', { class: `gx-pad__${d}`, type: 'button', 'aria-label': label }, t); x.addEventListener('click', () => on(d)); return x; };
  return h('div', { class: 'gx-pad' }, b('left', '◀', '왼쪽'), b('up', '▲', '위'), b('down', '▼', '아래'), b('right', '▶', '오른쪽'), act ? b('act', act, act) : null);
}

/** 최고 기록 */
import { readGameNumber } from './storage.ts';
export const best = (id: string) => readGameNumber(() => localStorage.getItem(`kkb-gx-${id}`), 0);
export function saveBest(g: GameDef, v: number) {
  const b = best(g.id), better = !b || (g.better === 'low' ? v < b : v > b);
  if (better) { try { localStorage.setItem(`kkb-gx-${g.id}`, String(v)); } catch { /* 무시 */ } }
  return better;
}

/* ── 재미 칩 (카지노식 게임 공용, 놀이용) ── */
const CHIP = 'kkb-fun-chips';
export const chips = () => readGameNumber(() => localStorage.getItem(CHIP), 1000);
export function setChips(v: number) { try { localStorage.setItem(CHIP, String(Math.max(0, Math.round(v)))); } catch { /* 무시 */ } document.dispatchEvent(new Event('kkb-chips')); }
/** 칩 표시 + 걸 칩 고르기. 칩이 없으면 무료로 다시 채운다 (놀이용이라) */
export function betBar(c: GameCtx, opts: number[] = [10, 50, 100]) {
  let bet = opts[0]!;
  const num = h('b', { class: 'num' });
  const paint = () => { num.textContent = chips().toLocaleString('ko-KR'); };
  const sel = h('div', { class: 'gx-bets', role: 'radiogroup', 'aria-label': '걸 칩' }, ...opts.map((v) => {
    const b = h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === bet), class: 'gx-chip' }, String(v));
    b.addEventListener('click', () => { bet = v; sel.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b))); play('chip'); });
    return b;
  }));
  const refill = btn('칩 다시 받기', 'btn btn--ghost', () => { setChips(1000); play('coin'); });
  const bar = h('div', { class: 'gx-chips' }, h('span', { class: 'gx-chips__c', 'aria-hidden': 'true' }), h('span', {}, '재미 칩 ', num), sel, refill);
  const upd = () => { paint(); refill.hidden = chips() >= opts[0]!; };
  document.addEventListener('kkb-chips', upd); c.onDispose(() => document.removeEventListener('kkb-chips', upd)); upd();
  return { el: bar, get bet() { return Math.min(bet, chips()); }, take(n: number) { if (chips() < n || n <= 0) { play('wrong'); return false; } setChips(chips() - n); return true; }, give(n: number) { setChips(chips() + n); } };
}

/* ── 카드 (52장) ── */
export const SUITS = ['♠', '♥', '♦', '♣'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export interface Card { r: number; s: number } // r 0..12 (A..K), s 0..3
export const deck = (n = 1) => shuffle(Array.from({ length: 52 * n }, (_, i) => ({ r: i % 13, s: Math.floor(i / 13) % 4 })));
/** 카드 그림 (Adrian Kennard 트럼프 카드, CC0 — public/cards/) */
export const cardSrc = (cd: Card) => `cards/${'SHDC'[cd.s]}${RANKS[cd.r]}.svg`;
export function cardEl(cd: Card | null, small = false) {
  if (!cd) return h('span', { class: `gx-card is-back${small ? ' is-sm' : ''}`, 'aria-label': '뒤집힌 카드' });
  const red = cd.s === 1 || cd.s === 2;
  const el = h('span', { class: `gx-card is-face${red ? ' is-red' : ''}${small ? ' is-sm' : ''}`, role: 'img', 'aria-label': `${['스페이드', '하트', '다이아', '클로버'][cd.s]} ${RANKS[cd.r]}` });
  el.append(h('img', { src: cardSrc(cd), alt: '', width: '120', height: '168', decoding: 'async', draggable: 'false' }));
  return el;
}
export const note = (t: string) => h('p', { class: 'lx-fine gx-note' }, t);
export const FUN_NOTE = '재미로 하는 게임이에요. 재미 칩은 이 기기 안의 놀이용 숫자라 포인트·현금·상품으로 바꿀 수 없어요.';

/** 라운지 게임 완성 보상 (벽돌 깨기 판 전부 깨기). 서버가 하루 횟수·최소 시간을 확인하고 포인트를 준다 */
export async function loungeReward(game: string, level: number, ms: number) {
  try {
    const [{ api }, { toast }, { refreshPoints }] = await Promise.all([import('../api/index.ts'), import('../ui/dom.ts'), import('../ui/shell.ts')]);
    const r = await api.raw<{ credited: number; points: number; left: number }>('POST', '/v1/lounge/clear', { game, level, ms: Math.round(ms) });
    if (r.credited > 0) { toast(`판 완성! +${r.credited.toLocaleString('ko-KR')}P (오늘 ${r.left}번 더)`); void refreshPoints(r.points); }
  } catch { /* 보상이 없어도 게임은 계속 */ }
}
