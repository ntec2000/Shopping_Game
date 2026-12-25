/**
 * 화면 전환 부품. 언제 무엇을 쓰고 무엇을 안 쓰는지는 docs/화면_전환.md
 * push(다음 단계로 밀기), ring(테마를 바꿀 때 원형 리빌), flyIn·flyOut(누른 사진이 커져 큰 사진이 되기). 창은 modal.ts(바텀 시트), 화면 이동은 main.ts(페이드).
 * '동작 줄이기'와 쉬운 화면에서는 모두 바로 바뀐다. 내용은 늘 먼저 바꾸고 움직임은 그 위에 얹으므로, 움직임이 안 돼도 화면은 그대로 쓸 수 있다.
 */
import './turn.css';
import { h, prefersReducedMotion } from './dom.ts';
import { easyOn } from './easy.ts';

const GLIDE = 'cubic-bezier(.22,1,.36,1)', still = () => prefersReducedMotion() || easyOn() || document.visibilityState !== 'visible';

/** 단계 바꾸기. dir이 0보다 크면 다음(왼쪽으로 민다), 작으면 이전, 0이면 움직이지 않는다. draw는 box 안을 새로 그린다 */
export function push(box: HTMLElement, draw: () => void, dir: number) {
  const room = box.parentElement; room?.querySelector(':scope > .push-old')?.remove(); // 빠르게 두 번 누르면 앞의 것은 바로 끝낸다
  if (!dir || !room || !box.firstChild || still()) { draw(); return; }
  const was = box.getBoundingClientRect(), old = box.cloneNode(true) as HTMLElement; // 떠나는 화면은 그림일 뿐이다: 누를 수 없고 읽어 주지도 않는다
  for (const x of [old, ...old.querySelectorAll('[id], [name]')]) { x.removeAttribute('id'); x.removeAttribute('name'); }
  old.inert = true; old.classList.add('push-old');
  draw();
  if (!box.isConnected) return;
  room.classList.add('push-in'); const now = box.getBoundingClientRect(), far = Math.min(room.clientWidth, now.width + 48) * Math.sign(dir), wide = room.clientWidth > now.width + 80;
  old.style.width = `${was.width}px`; old.style.left = `${box.offsetLeft}px`; old.style.top = `${box.offsetTop + was.top - now.top}px`; box.after(old);
  const time = { duration: 240, easing: GLIDE }, dim = wide ? { opacity: 0 } : {}, full = wide ? { opacity: 1 } : {}; // 넓은 화면에서는 옆이 비어 있어 흐려지며 지나간다
  old.animate([{ transform: 'none', ...full }, { transform: `translateX(${-far}px)`, ...dim }], { ...time, fill: 'forwards' });
  const end = () => { old.remove(); if (!room.querySelector(':scope > .push-old')) room.classList.remove('push-in'); };
  box.animate([{ transform: `translateX(${far}px)`, ...dim }, { transform: 'none', ...full }], time).finished.then(end, end);
}

/** 누른 단추에서 새 색이 둥글게 퍼진다. 앱 전체 색이 바뀌는 설정에서만 쓴다 */
export function ring(apply: () => void, from: Element) {
  const start = (document as { startViewTransition?: (f: () => void) => { ready: Promise<void>; finished: Promise<void> } }).startViewTransition;
  if (!start || still()) { apply(); return; }
  const b = from.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), root = document.documentElement, at = `at ${x}px ${y}px`;
  root.classList.add('vt-ring'); const t = start.call(document, apply), end = () => root.classList.remove('vt-ring');
  t.ready.then(() => root.animate({ clipPath: [`circle(0 ${at})`, `circle(${r}px ${at})`] }, { duration: 300, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  t.finished.then(end, end);
}

export interface Box { left: number; top: number; width: number; height: number }
/** 큰 자리(to)에 있는 그림을 작은 자리(at)에 겹쳐 보이게 하는 모양. 비율이 다르면 넘치는 쪽을 가린다 */
export function tuck(at: Box, to: Box, round = 0): { transform: string; clipPath: string } {
  const s = Math.max(at.width / to.width, at.height / to.height), x = at.left + at.width / 2 - to.left - to.width / 2, y = at.top + at.height / 2 - to.top - to.height / 2;
  return { transform: `translate(${x}px, ${y}px) scale(${s})`, clipPath: `inset(${Math.max(0, to.height - at.height / s) / 2}px ${Math.max(0, to.width - at.width / s) / 2}px round ${round / s}px)` };
}
/** 비율(w:h)을 지키며 자리 안에 꽉 차게 */
export function contain(w: number, high: number, b: Box): Box { const s = Math.min(b.width / w, b.height / high); return { left: b.left + (b.width - w * s) / 2, top: b.top + (b.height - high * s) / 2, width: w * s, height: high * s }; }

/** 화면에 보이는 작은 사진의 자리와 모서리. 화면 밖이면 null */
function spot(img: HTMLImageElement): { at: Box; round: number } | null {
  if (!img.isConnected || !img.naturalWidth) return null;
  const hold = img.closest<HTMLElement>('button, a'), a = img.getBoundingClientRect(), b = hold?.getBoundingClientRect() ?? a; // 단추가 사진을 잘라 보이면 보이는 만큼만
  const left = Math.max(a.left, b.left), top = Math.max(a.top, b.top), width = Math.min(a.right, b.right) - left, height = Math.min(a.bottom, b.bottom) - top;
  if (width < 24 || height < 24 || top > innerHeight - 24 || top + height < 24 || left > innerWidth - 24 || left + width < 24) return null;
  const corner = (x: Element | null) => { const v = x ? getComputedStyle(x).borderTopLeftRadius : '0'; return v.endsWith('%') ? parseFloat(v) / 100 * width : parseFloat(v) || 0; };
  return { at: { left, top, width, height }, round: Math.min(width / 2, Math.max(corner(img), corner(hold))) };
}
/** 크게 보는 칸(el)이 누른 카드에서 자라거나(back이면) 카드로 돌아간다 */
export function growFrom(card: Element, el: HTMLElement, back = false): Promise<unknown> {
  if (still() || !card.isConnected) return Promise.resolve();
  const round = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, small = tuck(card.getBoundingClientRect(), el.getBoundingClientRect(), 16), big = { transform: 'none', clipPath: `inset(0px 0px round ${round}px)` };
  return el.animate(back ? [big, small] : [small, big], { duration: back ? 200 : 280, easing: GLIDE, fill: back ? 'forwards' : 'none' }).finished.catch(() => {});
}
const flyer = (src: string, to: Box) => { const x = h('img', { class: 'fly', src, alt: '', 'aria-hidden': 'true' }); for (const k of ['left', 'top', 'width', 'height'] as const) x.style[k] = `${to[k]}px`; document.body.append(x); return x; };
const FULL = { transform: 'none', clipPath: 'inset(0px 0px round 0px)' };

/** 누른 사진(thumb)이 stage의 큰 사진 자리로 자란다. 큰 사진을 다 불러올 때까지 그 자리를 지킨다. 돌려받은 함수는 바로 끝낸다 */
export function flyIn(thumb: HTMLImageElement | null, stage: HTMLElement): () => void {
  const s = thumb && !still() ? spot(thumb) : null; if (!s) return () => {};
  const to = contain(thumb!.naturalWidth, thumb!.naturalHeight, stage.getBoundingClientRect()), pic = flyer(thumb!.currentSrc || thumb!.src, to), began = performance.now(); let done = false;
  const end = () => { if (done) return; done = true; pic.remove(); stage.classList.remove('is-coming'); };
  stage.classList.add('is-coming'); stage.addEventListener('pointerdown', end, { once: true });
  const wait = () => { const big = stage.querySelector('img'); if (done || !stage.isConnected || !big || big.complete && big.naturalWidth || performance.now() - began > 1500) end(); else requestAnimationFrame(wait); };
  pic.animate([tuck(s.at, to, s.round), FULL], { duration: 280, easing: GLIDE }).finished.then(wait, end);
  return end;
}
/** 닫을 때 큰 사진이 눌렀던 자리로 돌아간다. 그 자리가 화면에 없으면 그냥 흐려진다 */
export function flyOut(thumb: HTMLImageElement | null, stage: HTMLElement) {
  const big = stage.querySelector('img'), s = thumb && big?.naturalWidth && !still() ? spot(thumb) : null; if (!s) return;
  const pic = flyer(big!.currentSrc || big!.src, contain(big!.naturalWidth, big!.naturalHeight, big!.getBoundingClientRect())), end = () => pic.remove();
  const to = pic.getBoundingClientRect(); stage.classList.add('is-coming');
  pic.animate([FULL, tuck(s.at, to, s.round)], { duration: 200, easing: GLIDE, fill: 'forwards' }).finished.then(end, end);
}
