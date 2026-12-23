/** 수상한 링크를 누르면 열기 전에 한 번 멈춘다 */
import { h, raw } from '../../ui/dom.ts';
import { openModal } from '../../ui/modal.ts';
import { checkLink } from './link.ts';

export function guardLink(ev: Event, href: string, shown = '') {
  // 이 앱 안의 화면 링크(상품·가게·예약)는 새 창 없이 바로 연다. 주소·경로가 정확히 같을 때만
  try { const u = new URL(href, location.href); if (u.origin === location.origin && u.pathname === location.pathname && u.hash.startsWith('#/') && !u.search) { ev.preventDefault(); location.hash = u.hash; return; } } catch { /* 주소가 아니면 아래 검사로 */ }
  const r = checkLink(href, shown); if (r.level === 'ok') return; ev.preventDefault();
  const m = openModal(h('div', { class: 'sheet talk-ask gd' }, h('h2', {}, r.level === 'block' ? '위험한 주소일 수 있어요' : '잠깐, 주소를 확인하세요'), h('p', { class: 'gd-host' }, raw(r.host || href.slice(0, 80))), h('ul', {}, ...r.why.map((x) => h('li', {}, x))),
    h('p', { class: 'muted' }, '비밀번호, 인증 번호, 카드 번호를 넣으라고 하면 바로 닫으세요.'), h('button', { class: 'btn btn--block', type: 'button', onclick: () => m.close() }, '열지 않기'),
    h('a', { class: 'btn btn--ghost btn--block', href, target: '_blank', rel: 'noopener noreferrer nofollow', onclick: () => m.close() }, '위험을 알고 열기')), { label: '주소 확인' });
}
