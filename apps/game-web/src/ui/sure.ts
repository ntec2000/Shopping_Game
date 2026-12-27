import { message } from '../talk/session.ts';
import { acts, h, toast, withBusy } from './dom.ts';
import { holdBtn } from './alive.ts';
import { openModal } from './modal.ts';

/** 되돌릴 수 없는 일인지. 이때만 1초 꾹 눌러야 한다 */
export const FINAL = /되돌릴 수 없|다시 열 수 없|모두 지울|내보낼까요|영구/;
/** 한 번 더 묻는 창. 브라우저의 confirm 대신 쓴다. run을 주면 창 안에서 일하고, 안 되면 창을 그대로 둔다. 그만두면 false */
export const sure = (text: string, run?: () => Promise<unknown>) => new Promise<boolean>((done) => {
  let yes = false;
  const ok = async () => { try { await run?.(); yes = true; m.close(); } catch (e) { toast(message(e), 'err'); } };
  const go = FINAL.test(text) ? holdBtn('꾹 눌러 진행하기', ok) : h('button', { type: 'button', class: 'btn btn--block', onclick: (e: Event) => void withBusy(e.currentTarget as HTMLButtonElement, ok) }, '확인');
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '다시 확인해 주세요'), h('p', {}, text), acts(go, h('button', { type: 'button', class: 'btn btn--ghost btn--block', onclick: () => m.close() }, '취소'))), { label: '다시 확인해 주세요', onClose: () => done(yes) });
});
