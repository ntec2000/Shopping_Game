/** 수상한 링크를 누르면 열기 전에 한 번 멈춘다 */
import { h, raw } from '../../ui/dom.ts';
import { openModal } from '../../ui/modal.ts';
import { checkLink } from './link.ts';

export function guardLink(ev: Event, href: string, shown = '') {
  // 이 앱 안의 화면 링크(상품·가게·예약)는 새 창 없이 바로 연다. 주소·경로가 정확히 같을 때만
  // 대화 속 링크에 실린 추천 코드(r=)는 떼고 연다. 출석·광장처럼 바로 무언가 하는 화면은 한 번 묻는다
  try {
    const u = new URL(href, location.href);
    if (u.origin === location.origin && u.pathname === location.pathname && u.hash.startsWith('#/') && !u.search) {
      ev.preventDefault();
      const [path, q = ''] = u.hash.split('?'), p = new URLSearchParams(q); p.delete('r'); const rest = p.toString(), go = () => { location.hash = rest ? `${path}?${rest}` : path!; };
      const ask = /^#\/club\/[^/]+\/att\./.test(path!) ? '출석할까요?' : /^#\/flea\b/.test(path!) ? '광장에 들어갈까요?' : '';
      if (!ask) { go(); return; }
      const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, ask), h('button', { class: 'btn btn--block', type: 'button', onclick: () => { m.close(); go(); } }, '네'),
        h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => m.close() }, '아니요')), { label: ask });
      return;
    }
  } catch { /* 주소가 아니면 아래 검사로 */ }
  const r = checkLink(href, shown); if (r.level === 'ok') return; ev.preventDefault();
  const m = openModal(h('div', { class: 'sheet talk-ask gd' }, h('h2', {}, r.level === 'block' ? '위험한 주소일 수 있어요' : '잠깐, 주소를 확인하세요'), h('p', { class: 'gd-host' }, raw(r.host || href.slice(0, 80))), h('ul', {}, ...r.why.map((x) => h('li', {}, x))),
    h('p', { class: 'muted' }, '비밀번호, 인증 번호, 카드 번호를 넣으라고 하면 바로 닫으세요.'), h('button', { class: 'btn btn--block', type: 'button', onclick: () => m.close() }, '열지 않기'),
    h('a', { class: 'btn btn--ghost btn--block', href, target: '_blank', rel: 'noopener noreferrer nofollow', onclick: () => m.close() }, '위험을 알고 열기')), { label: '주소 확인' });
}
