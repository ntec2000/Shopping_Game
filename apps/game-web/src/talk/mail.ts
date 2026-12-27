/** 내 이메일 확인: 가입한 주소를 보여 주고, 주소에 맞는 메일함을 새 창으로 연다. 메일 내용은 앱이 읽지 않는다 */
import { h, set, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient } from './matrix.ts';

export const MAILS: [string, string, RegExp][] = [['지메일', 'https://mail.google.com/', /^(gmail|googlemail)\.com$/], ['네이버 메일', 'https://mail.naver.com/', /^naver\.com$/], ['다음 메일', 'https://mail.daum.net/', /^(daum\.net|hanmail\.net|kakao\.com)$/],
  ['네이트 메일', 'https://mail.nate.com/', /^nate\.com$/], ['아웃룩', 'https://outlook.live.com/mail/', /^(outlook|hotmail|live|msn)\.[a-z.]+$/], ['아이클라우드', 'https://www.icloud.com/mail', /^(icloud|me|mac)\.com$/], ['야후 메일', 'https://mail.yahoo.com/', /^yahoo\.[a-z.]+$/]];
/** 주소에 맞는 메일함. 모르는 회사면 null */
export const mailOf = (addr: string) => { const d = addr.split('@')[1]?.toLowerCase() ?? ''; return MAILS.find(([, , re]) => re.test(d)) ?? null; };
const MINE = 'kkb-mail', OK = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;

export async function openMail(c: MatrixClient) {
  // 서버에 등록된 주소가 있으면 그것을, 없으면 이 기기에만 적어 둔 주소를 쓴다 (새 개인정보를 서버에 모으지 않는다)
  const on = await c.call<{ threepids?: { medium: string; address: string }[] }>('GET', '/account/3pid').then((r) => r.threepids?.find((x) => x.medium === 'email')?.address ?? '', () => '');
  let addr = on || (() => { try { return localStorage.getItem(MINE) ?? ''; } catch { return ''; } })();
  const body = h('div', {}), inp = h('input', { class: 'inp', type: 'email', maxlength: 120, autocomplete: 'email', placeholder: '예: name@naver.com', 'aria-label': '내 이메일 주소' });
  const go = (url: string) => { window.open(url, '_blank', 'noopener'); };
  const draw = () => {
    const known = addr ? mailOf(addr) : null;
    set(body, addr ? h('p', {}, '내 이메일 ', h('b', {}, addr)) : h('p', { class: 'muted' }, '등록된 이메일이 없어요. 아래에 적으면 이 기기에만 기억해요.'),
      known ? h('button', { class: 'btn btn--block', type: 'button', onclick: () => go(known[1]) }, `${known[0]} 열기`) : null,
      h('h3', {}, known ? '다른 메일함' : '메일함 고르기'), h('div', { class: 'club-row' }, ...MAILS.filter((x) => x !== known).map(([n, url]) => h('button', { class: 'btn btn--ghost btn--sm', type: 'button', onclick: () => go(url) }, n))),
      on ? null : h('div', { class: 'club-row' }, inp, h('button', { class: 'btn btn--sm', type: 'button', onclick: () => { const v = inp.value.trim(); if (v && !OK.test(v)) { toast('이메일 주소를 다시 확인해 주세요.', 'err'); return; } addr = v; try { if (v) localStorage.setItem(MINE, v); else localStorage.removeItem(MINE); } catch { /* 저장소를 쓸 수 없는 환경 */ } draw(); toast(v ? '이 기기에 기억했어요.' : '지웠어요.'); } }, '저장')),
      h('p', { class: 'muted' }, '메일함은 그 회사의 사이트에서 열려요. 까까바톡은 메일 내용을 읽거나 저장하지 않아요.'));
    inp.value = on ? '' : addr;
  };
  draw(); openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '내 이메일 확인'), body), { label: '내 이메일 확인' });
}
