// 상단 홍보 문구: 몇 초마다 바꿔 보여 준다. 움직임 줄이기 설정이면 바꾸기만 하고 효과는 뺀다.
import { h, prefersReducedMotion } from './dom.ts';
import { loadInterests, rankByInterest, type Interest } from '../interests/interests.ts';

export const PROMO_LINES: { icon: string; text: string; href: string; tags?: Interest[] }[] = [
  { icon: '🔨', text: '15분마다 실시간 경매가 열려요', href: '#/live' },
  { icon: '🎟️', text: '10,000P를 모으면 까까바 1,000원 할인권', href: '#/exchange', tags: ['money'] },
  { icon: '📅', text: '7일 연속 출석하면 10,000P 보너스', href: '#/', tags: ['money'] },
  { icon: '🧠', text: '상식 퀴즈 7만 문제, 맞히면 포인트', href: '#/trivia', tags: ['tech'] },
  { icon: '🎬', text: '영상 끝까지 보면 400P', href: '#/videos', tags: ['leisure'] },
  { icon: '🏪', text: '동네 매장 할인 소식은 까까바에서', href: '#/play' },
  { icon: '🔮', text: '오늘의 운세, 사주·타로도 무료로', href: '#/fortune', tags: ['leisure'] },
  { icon: '🎮', text: '무료 게임 11종, 포인트 없이 마음껏', href: '#/arcade', tags: ['leisure'] },
  { icon: '🎯', text: '관심사 고르고 맞춤 퀴즈·습관 체크', href: '#/interests', tags: ['health', 'tech'] },
];

// 관심사를 고른 사람은 맞는 문구부터 (뉴스 티커도 같은 태그로 연동 예정)
const LINES = rankByInterest(PROMO_LINES, loadInterests());
let idx = loadInterests().length ? 0 : Math.floor(Math.random() * LINES.length);
const link = h('a', { class: 'promo__link', href: LINES[idx]!.href });
export const promoBar = h('div', { class: 'promo', role: 'marquee', 'aria-live': 'off' }, link);
function paint() {
  const p = LINES[idx]!;
  link.href = p.href;
  link.replaceChildren(h('span', { class: 'promo__icon', 'aria-hidden': 'true' }, p.icon), h('span', { class: 'promo__text' }, p.text));
  if (!prefersReducedMotion()) link.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'ease-out' });
}
paint();
setInterval(() => { if (document.hidden) return; idx = (idx + 1) % LINES.length; paint(); }, 4500);
