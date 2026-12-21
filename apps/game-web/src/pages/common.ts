import { TALK } from '../talk/flag.ts';
import { savedTalkSession, shopGate } from '../api/talk-shop.ts';
import { ApiFailure } from '../api/index.ts';
import { haptic } from '../bridge.ts';
import { fmtNum, h, toast, withBusy } from '../ui/dom.ts';
import type { Auction } from '../api/index.ts';
import { SHOW_EXAMPLE_TAGS } from '../config.ts';

/** 가상값 꼬리표 (보상·가격이 예시일 때) */
export const exTag = (label = '예시 값') => SHOW_EXAMPLE_TAGS ? h('span', { class: 'v-tag' }, label) : null;

export function showError(e: unknown) {
  haptic('error');
  toast(e instanceof ApiFailure ? e.message : '연결이 불안정합니다. 잠시 후 다시 시도하세요.', 'err');
}

export function loading(n = 3) {
  return h('div', { 'aria-busy': 'true', 'aria-label': '불러오는 중' }, ...Array.from({ length: n }, () => h('div', { class: 'skeleton' })));
}

export function retryView(onRetry: () => void) {
  if (TALK && !savedTalkSession()) return h('div', { class: 'empty' }, // 까까바톡: 로그인 전에는 연결 문제가 아니다
    h('h2', {}, '톡에 로그인하면 이용할 수 있어요'),
    h('p', {}, '포인트와 할인권은 톡 계정에 모여요.'),
    h('a', { class: 'btn', href: '#/talk' }, '로그인하기'));
  if (TALK && shopGate.closed) return h('div', { class: 'empty' },
    h('h2', {}, '쇼핑을 준비하고 있어요'),
    h('p', {}, '쇼핑 서버를 연결하는 중이에요. 톡에서 여는 가게와 동네 장터는 지금도 쓸 수 있어요.'),
    h('a', { class: 'btn', href: '#/shops' }, '가게 톡 열기'), ' ', h('a', { class: 'btn btn--ghost', href: '#/market-talk' }, '동네 장터 열기'));
  return h('div', { class: 'empty', role: 'alert' },
    h('h2', {}, '정보를 불러오지 못했어요'),
    h('p', {}, '네트워크 연결을 확인한 뒤 다시 시도하세요.'),
    h('button', { class: 'btn', type: 'button', onclick: onRetry }, '다시 시도'));
}

/** 가벼운 1초 틱 (화면이 보일 때만). */
export function everySecond(fn: () => void) {
  const id = window.setInterval(() => { if (!document.hidden) fn(); }, 1000);
  return () => clearInterval(id);
}

export const thumb = (label: string, hue: number, cls = 'thumb') => {
  const el = h('div', { class: cls, 'aria-hidden': 'true' }, label);
  el.style.background = `linear-gradient(140deg, hsl(${hue} 70% 58%), hsl(${(hue + 40) % 360} 65% 46%))`;
  return el;
};

/** 정답·보상 순간의 작은 입자 터짐 (CSS 애니메이션, 끝나면 지움) */
export function burst(target: HTMLElement, n = 10) {
  const box = h('span', { class: 'burst', 'aria-hidden': 'true' });
  for (let i = 0; i < n; i++) {
    const p = h('i', {});
    const a = (i / n) * Math.PI * 2, d = 36 + (i % 3) * 18;
    p.style.setProperty('--x', `${Math.cos(a) * d}px`);
    p.style.setProperty('--y', `${Math.sin(a) * d}px`);
    p.style.setProperty('--c', i % 2 ? 'var(--mint)' : 'var(--purple)');
    box.append(p);
  }
  target.append(box);
  setTimeout(() => box.remove(), 800);
}

export const isPremium = (a: Auction) => Number(a.startPrice) >= 1_000_000;

/** 경매 상품 그림: 예시 일러스트(이모지 + 상품 색). 실제 브랜드 사진은 쓰지 않는다 */
export function auctionArt(a: Auction, cls = 'aart') {
  const el = h('div', { class: `${cls}${isPremium(a) ? ' is-premium' : ''}${a.img ? ' has-img' : ''}`, role: 'img', 'aria-label': `${a.name} ${a.img ? '참고 사진' : '예시 그림'}` },
    a.img ? h('img', { src: a.img, alt: '', loading: 'lazy', decoding: 'async' }) : h('i', { 'aria-hidden': 'true' }, a.emoji ?? a.thumb), h('span', { class: 'aart__tag' }, a.img ? '참고 사진' : '예시'));
  el.style.setProperty('--hue', String(a.hue));
  return el;
}

/** 참여자 수 (실제 입찰 회원 수만, 가상 경쟁자 없음) */
export function participantsLine(a: Auction) {
  if (a.participants === undefined) return null;
  return h('p', { class: 'people num' }, h('span', { class: 'people__dot', 'aria-hidden': 'true' }), a.activeParticipants ? h('b', {}, `지금 ${fmtNum(a.activeParticipants)}명이 깎는 중`) : null, a.activeParticipants ? ' · ' : null,
    a.participants ? `${fmtNum(a.participants)}명 참여 · 오늘 ${fmtNum(a.todayParticipants ?? 0)}명` : '아직 참여자가 없어요. 첫 참여자가 되어 보세요');
}

/** 누르면 끝날 때까지 잠기는 큰 단추 */
export const claimBtn = (label: string, disabled: boolean, fn: () => Promise<void>) => {
  const b = h('button', { type: 'button', class: 'btn btn--block btn--lg', disabled }, label);
  b.addEventListener('click', () => void withBusy(b, async () => { try { await fn(); } catch (e) { showError(e); } }));
  return b;
};
