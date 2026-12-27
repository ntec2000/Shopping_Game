/** 개인정보 보기·고치기·지우기 요청. 로그인했으면 운영자에게 보내고(답은 #/help), 아니면 전자우편을 연다 */
import '../ui/legal-extra.css';
import '../talk.css';
import { CO } from '../company.ts';
import { h, toast, tr, withBusy } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { askMail, ASKS, askText } from './data-ask-text.ts';
import { TALK } from './flag.ts';

export async function openDataAsk() {
  const s = TALK ? await import('./session.ts') : null; s?.restore(); const c = s?.client ?? null;
  const what = h('select', { class: 'inp' }, ...ASKS.map((t, i) => h('option', { value: String(i) }, t))), more = h('textarea', { class: 'inp', rows: 4, maxlength: 400 });
  const send = h('button', { type: 'button', class: 'btn btn--block', onclick: () => void withBusy(send, async () => {
    const text = askText(Number(what.value), more.value); if (!c) { location.href = askMail(text); return; }
    try { const x = await import('./care.ts'); await x.care(c, { do: 'help', kind: 'other', text }); x.sentHelp(); m.close(); toast('요청을 보냈어요. 답은 도움 요청 화면에서 볼 수 있어요.'); } catch (e) { toast((e as Error).message, 'err'); }
  }) }, c ? '요청 보내기' : '전자우편으로 보내기') as HTMLButtonElement;
  const m = openModal(h('section', { class: 'sheet talk-ask' }, h('h2', {}, '개인정보 요청'), h('p', {}, '내 정보를 보거나 고치거나 지워 달라고 할 수 있어요. 본인인지 확인한 뒤 10일 안에 답해요.'),
    h('label', { class: 'field' }, '무엇을 원하나요?', what), h('label', { class: 'field' }, '자세한 내용 (선택)', more), h('p', { class: 'muted' }, '비밀번호와 주민등록번호는 적지 마세요.'), send,
    h('p', { class: 'muted' }, h('span', {}, tr('전자우편으로도 받아요: {0}').replace('{0}', CO.email))),
    c ? h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => { m.close(); void import('../ui/withdraw.ts').then((x) => x.openWithdraw()); } }, '계정까지 모두 지우려면 탈퇴하기') : null), { label: '개인정보 요청' });
}
