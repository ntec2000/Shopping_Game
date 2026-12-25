/**
 * 손가락에 답하는 효과 두 가지: 누른 자리에서 번지는 물결(리플), 누른 쪽으로 기우는 카드(틸트).
 * 보이기만 한다: 누름을 막거나 바꾸지 않고, 화면에 새 조각을 넣지 않는다. 모양은 touch-fx.css, 고른 까닭은 docs/커서_효과.md
 */
import { prefersReducedMotion } from './dom.ts';

/** 물결을 넣는 곳: 가로로 긴 줄만. 단추와 타일은 alive.css에서 이미 작게 눌리므로 겹쳐 넣지 않는다(한 번 누를 때 움직임 하나) */
const WAVE = ':is(.talk-row, .talk-item, .set-row, .d-row, .me__link):not(.btn)';
/** 조용한 곳: 하단 메뉴, 대화방, 글쓰기, 일하는 중인 줄 */
const QUIET = '.tabbar, .talk-log, .talk-send, .rich, [data-st], :disabled, [aria-disabled=true]';
/** 기우는 카드. 한 화면에 한 장뿐인 큰 카드만 */
const TILT = '.pcard, .mr-card';
const PRESS = 'a, button, label, input, select, textarea, summary';
const KEY = 'kkb-tilt', MAX = 6, WAVE_MS = 420, WAIT_MS = 60;

type Device = { reduced: boolean; easy: boolean; memory?: number; cores?: number };
/** 동작 줄이기와 쉬운 화면은 모두 끄고, 느린 기기는 물결만 남긴다. 아이폰은 메모리를 알려 주지 않고 코어 수도 줄여 말해서 느린 기기로 보지 않는다 */
export const fxLevel = (d: Device): 'off' | 'wave' | 'all' => d.reduced || d.easy ? 'off' : d.memory !== undefined && (d.memory < 4 || (d.cores ?? 8) < 4) ? 'wave' : 'all';
/** 누른 자리에서 가장 먼 모서리까지의 거리 */
export const reach = (w: number, h: number, x: number, y: number) => Math.ceil(Math.hypot(Math.max(x, w - x), Math.max(y, h - y)));
/** 손가락 쪽이 눌리는 각도. 카드 밖으로 나가도 MAX를 넘지 않는다 */
export const lean = (w: number, h: number, x: number, y: number) => {
  const at = (v: number, all: number) => Math.max(-1, Math.min(1, v / all * 2 - 1)) * MAX;
  return { rx: -at(y, h) || 0, ry: at(x, w) || 0 };
};

export const tiltOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export function setTilt(on: boolean) { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch { /* 저장소를 쓸 수 없는 환경 */ } }

const level = () => { const n = navigator as Navigator & { deviceMemory?: number }; return fxLevel({ reduced: prefersReducedMotion(), easy: document.documentElement.classList.contains('big-ui'), memory: n.deviceMemory, cores: n.hardwareConcurrency }); };

const waves = new WeakMap<HTMLElement, Animation>();
function wave(el: HTMLElement, cx: number, cy: number) {
  if (!el.isConnected || !el.animate) return;
  waves.get(el)?.cancel();
  if (getComputedStyle(el).backgroundImage !== 'none') return; // 바탕 그림이 있는 줄은 그대로 둔다
  const r = el.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
  el.style.setProperty('--wave-x', `${x}px`); el.style.setProperty('--wave-y', `${y}px`); el.classList.add('is-wave');
  const a = el.animate({ '--wave-r': ['0px', `${reach(r.width, r.height, x, y)}px`], '--wave-a': ['1', '1', '0'] } as PropertyIndexedKeyframes, { duration: WAVE_MS, easing: 'cubic-bezier(.22, 1, .36, 1)' });
  waves.set(el, a);
  a.onfinish = a.oncancel = () => { if (waves.get(el) !== a) return; waves.delete(el); el.classList.remove('is-wave'); el.style.removeProperty('--wave-x'); el.style.removeProperty('--wave-y'); };
}

function tilt(card: HTMLElement, e: PointerEvent) {
  const box = card.getBoundingClientRect(), id = e.pointerId, stop = new AbortController(), on = { signal: stop.signal, passive: true };
  const to = (p: PointerEvent) => { if (p.pointerId !== id) return; const { rx, ry } = lean(box.width, box.height, p.clientX - box.left, p.clientY - box.top); card.style.transform = `perspective(700px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`; };
  const end = (p: PointerEvent) => { if (p.pointerId !== id) return; stop.abort(); card.classList.remove('is-lean'); card.style.removeProperty('transform'); };
  card.classList.add('is-lean'); to(e);
  document.addEventListener('pointermove', to, on); document.addEventListener('pointerup', end, on); document.addEventListener('pointercancel', end, on);
}

let started = false;
/** 앱을 열 때 한 번. 문서 전체에서 듣기만 한다 */
export function startTouchFx() {
  if (started) return; started = true;
  let wait = 0, now: (() => void) | null = null;
  const drop = () => { clearTimeout(wait); now = null; };
  document.addEventListener('pointerdown', (e) => {
    drop(); if (e.button || !e.isPrimary) return;
    const t = e.target as Element, how = level(); if (how === 'off' || !t.closest) return;
    const press = t.closest<HTMLElement>(PRESS);
    if (press) {
      if (!press.matches(WAVE) || press.closest(QUIET)) return;
      now = () => { drop(); wave(press, e.clientX, e.clientY); }; wait = window.setTimeout(now, WAIT_MS); // 화면을 밀려고 댄 손가락에는 번지지 않게 잠깐 기다린다
      return;
    }
    const card = how === 'all' && tiltOn() ? t.closest<HTMLElement>(TILT) : null; if (card) tilt(card, e);
  }, { passive: true });
  document.addEventListener('pointerup', () => now?.(), { passive: true, capture: true });
  document.addEventListener('pointercancel', drop, { passive: true });
}
