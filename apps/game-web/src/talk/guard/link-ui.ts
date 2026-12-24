/** 수상한 링크를 누르면 열기 전에 한 번 멈춘다 */
import { acts, h, raw } from '../../ui/dom.ts';
import { openModal } from '../../ui/modal.ts';
import { appLink, checkLink } from './link.ts';

export function guardLink(ev: Event, href: string, shown = '') {
  // 이 앱 안의 화면 링크(상품·가게·예약)는 새 창 없이 바로 연다. 추천 코드는 떼고, 출석·광장은 한 번 묻는다
  const a = appLink(href, location.href);
  if (a) {
    ev.preventDefault(); if (!a.hash) return; // 풀리지 않는 주소는 열지 않는다
    const go = () => { location.hash = a.hash; };
    if (!a.ask) { go(); return; }
    const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, a.ask), acts(h('button', { class: 'btn btn--block', type: 'button', onclick: () => { m.close(); go(); } }, '네'),
      h('button', { class: 'btn btn--ghost btn--block', type: 'button', onclick: () => m.close() }, '아니요'))), { label: a.ask });
    return;
  }
  const r = checkLink(href, shown); if (r.level === 'ok') return; ev.preventDefault();
  const m = openModal(h('div', { class: 'sheet talk-ask gd' }, h('h2', {}, r.level === 'block' ? '위험한 주소일 수 있어요' : '잠깐, 주소를 확인하세요'), h('p', { class: 'gd-host' }, raw(r.host || href.slice(0, 80))), h('ul', {}, ...r.why.map((x) => h('li', {}, x))),
    h('p', { class: 'muted' }, '비밀번호, 인증 번호, 카드 번호를 넣으라고 하면 바로 닫으세요.'), acts(h('button', { class: 'btn btn--block', type: 'button', onclick: () => m.close() }, '열지 않기'),
    h('a', { class: 'btn btn--ghost btn--block', href, target: '_blank', rel: 'noopener noreferrer nofollow', onclick: () => m.close() }, '위험을 알고 열기'))), { label: '주소 확인' });
}
