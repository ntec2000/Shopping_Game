/**
 * 실제 트럼프 카드처럼 보이는 그림 (직접 그린 SVG) 과 입체 주사위.
 * 카드: 모서리 숫자·무늬 + 가운데 무늬 배열(A~10), J·Q·K는 액자 + 왕관 그림. 외부 이미지 없음.
 */
import { h } from '../ui/dom.ts';

const SUIT_PATH = [
  // ♠ 스페이드
  'M5 0C5 0 0 4 0 6.3A2.4 2.4 0 0 0 4.3 7.6L3.3 10H6.7L5.7 7.6A2.4 2.4 0 0 0 10 6.3C10 4 5 0 5 0Z',
  // ♥ 하트
  'M5 9.6C5 9.6 0 6.4 0 3.1A2.6 2.6 0 0 1 5 2A2.6 2.6 0 0 1 10 3.1C10 6.4 5 9.6 5 9.6Z',
  // ♦ 다이아
  'M5 0L9 5L5 10L1 5Z',
  // ♣ 클로버
  'M5 .4A2.3 2.3 0 1 1 5 5A2.3 2.3 0 1 1 5 5ZM2.6 3.6A2.3 2.3 0 1 0 2.6 8.2A2.3 2.3 0 1 0 2.6 3.6ZM7.4 3.6A2.3 2.3 0 1 1 7.4 8.2A2.3 2.3 0 1 1 7.4 3.6ZM4.4 6L3.4 10H6.6L5.6 6Z',
];
const L = 30, C = 50, R = 70;
/** A~10 가운데 무늬 자리 [x, y] (y는 0~1) */
const PIP: number[][][] = [
  [[C, .5]],
  [[C, .12], [C, .88]],
  [[C, .12], [C, .5], [C, .88]],
  [[L, .12], [R, .12], [L, .88], [R, .88]],
  [[L, .12], [R, .12], [C, .5], [L, .88], [R, .88]],
  [[L, .12], [R, .12], [L, .5], [R, .5], [L, .88], [R, .88]],
  [[L, .12], [R, .12], [C, .31], [L, .5], [R, .5], [L, .88], [R, .88]],
  [[L, .12], [R, .12], [C, .31], [L, .5], [R, .5], [C, .69], [L, .88], [R, .88]],
  [[L, .12], [R, .12], [L, .37], [R, .37], [C, .5], [L, .63], [R, .63], [L, .88], [R, .88]],
  [[L, .12], [R, .12], [C, .25], [L, .37], [R, .37], [L, .63], [R, .63], [C, .75], [L, .88], [R, .88]],
];
const RANK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const CROWN: Record<number, string> = {
  10: 'M38 62h24v6H38zM40 62l-2-12 7 6 5-10 5 10 7-6-2 12z', // J: 모자
  11: 'M36 64h28v6H36zM36 64l-2-16 9 9 7-13 7 13 9-9-2 16z', // Q: 작은 왕관
  12: 'M34 64h32v7H34zM34 64l-3-18 10 9 9-15 9 15 10-9-3 18z', // K: 큰 왕관
};

const suit = (s: number, x: number, y: number, size: number, flip = false) =>
  `<path d="${SUIT_PATH[s]}" transform="translate(${x - size / 2} ${y - size / 2}) scale(${size / 10})${flip ? ` rotate(180 5 5)` : ''}"/>`;

function cardSvg(r: number, s: number): string {
  const red = s === 1 || s === 2, ink = red ? '#c8161d' : '#16161a';
  const corner = `<text x="9" y="19" font-size="${r === 9 ? 15 : 17}" font-weight="800" text-anchor="middle" font-family="Georgia,'Times New Roman',serif">${RANK[r]}</text>${suit(s, 9, 28, 9)}`;
  let mid = '';
  if (r <= 9) {
    const big = r === 0 ? 34 : r >= 8 ? 15 : 17;
    mid = PIP[r]!.map(([x, y]) => suit(s, x!, 26 + y! * 88, big, y! > .5)).join('');
    if (r === 0 && s === 0) mid = suit(s, 50, 70, 40); // 스페이드 A는 크게
  } else {
    mid = `<rect x="22" y="22" width="56" height="96" rx="5" fill="${red ? '#fff1ee' : '#eef1ff'}" stroke="${ink}" stroke-width="1.2"/>`
      + `<g fill="#e7b21a" stroke="${ink}" stroke-width="1"><path d="${CROWN[r]}"/></g>`
      + `<circle cx="50" cy="${r === 10 ? 80 : 82}" r="10" fill="#f6d7b8" stroke="${ink}" stroke-width="1"/>`
      + `<text x="50" y="112" font-size="16" font-weight="800" text-anchor="middle" font-family="Georgia,serif">${RANK[r]}</text>`
      + suit(s, 30, 34, 10) + suit(s, 70, 106, 10, true);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 140" fill="${ink}"><rect x="1" y="1" width="98" height="138" rx="9" fill="#fff" stroke="#d6d6d0" stroke-width="1.5"/>`
    + `${corner}<g transform="rotate(180 50 70)">${corner}</g>${mid}</svg>`;
}

const parser = new DOMParser();
const cache = new Map<number, SVGElement>();
/** 카드 앞면 SVG (복제본) */
export function cardFace(r: number, s: number): SVGElement {
  const k = s * 13 + r;
  let svg = cache.get(k);
  if (!svg) { svg = parser.parseFromString(cardSvg(r, s), 'image/svg+xml').documentElement as unknown as SVGElement; cache.set(k, svg); }
  const el = svg.cloneNode(true) as SVGElement; el.setAttribute('aria-hidden', 'true'); return el;
}

/** 입체 주사위 (1~6). 점은 실제 주사위 배치 */
const DOTS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
export function dieEl(v: number): HTMLElement {
  const el = h('span', { class: 'gx-dice3', role: 'img' });
  setDie(el, v); return el;
}
export function setDie(el: HTMLElement, v: number) {
  el.setAttribute('aria-label', `주사위 ${v}`);
  el.dataset.v = String(v);
  el.replaceChildren(...Array.from({ length: 9 }, (_, i) => h('i', { class: DOTS[v - 1]!.includes(i) ? 'on' : '' })));
}
