// 첫 방문 안내: 3장으로 이 화면에서 할 수 있는 일을 보여 준다. 한 번 보면(닫으면) 다시 안 뜬다.
import { h } from './dom.ts';
import { openModal } from './modal.ts';

const KEY = 'kkb-intro-v1';
const STEPS = [
  { icon: '🔨', title: '경매로 값을 깎아요', body: '입찰가를 정하고 할인 요청을 눌러요. 현재가가 입찰가와 딱 맞으면 낙찰이에요.' },
  { icon: '🎯', title: '매일 포인트를 모아요', body: '출석, 퀴즈, 영상, 미니게임으로 포인트가 쌓여요. 하루 받을 수 있는 양은 정해져 있어요.' },
  { icon: '🎟️', title: '포인트로 할인권을 받아요', body: '모은 포인트는 내 정보 탭에서 까까바 할인권으로 바꿀 수 있어요.' },
];

export function introPending(): boolean {
  try { return localStorage.getItem(KEY) !== '1'; } catch { return false; }
}

export function openIntro(): void {
  let i = 0;
  const dots = STEPS.map(() => h('i', {}));
  const icon = h('div', { class: 'intro__icon', 'aria-hidden': 'true' });
  const title = h('h2', { class: 'intro__title', id: 'intro-t' });
  const body = h('p', { class: 'intro__body' });
  const skip = h('button', { class: 'btn btn--line', type: 'button' }, '건너뛰기');
  const next = h('button', { class: 'btn', type: 'button' });
  const paint = () => {
    const st = STEPS[i]!;
    icon.textContent = st.icon; title.textContent = st.title; body.textContent = st.body;
    dots.forEach((d, k) => d.classList.toggle('is-on', k === i));
    next.textContent = i === STEPS.length - 1 ? '시작하기' : '다음';
  };
  const m = openModal(h('div', { class: 'intro' }, h('div', { class: 'intro__dots', 'aria-hidden': 'true' }, ...dots), icon, title, body,
    h('p', { class: 'sr-only', 'aria-live': 'polite' }), h('div', { class: 'intro__actions' }, skip, next)),
  { label: '처음 오셨나요? 이용 안내', onClose: () => { try { localStorage.setItem(KEY, '1'); } catch { /* 무시 */ } } });
  skip.addEventListener('click', m.close);
  next.addEventListener('click', () => { if (i === STEPS.length - 1) m.close(); else { i++; paint(); next.focus(); } });
  paint();
}
