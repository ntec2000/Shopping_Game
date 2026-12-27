/** 오픈 투표(#/poll): 주소를 받은 회원이 이름 없이 한 표씩. 표와 결과는 가게 서버가 세고(docs/API-POLL.md), 누가 골랐는지는 아무에게도 주지 않는다 */
import './plus-menu.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { Page } from '../ui/shell.ts';
import { api } from '../api/index.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { bannedWord, WAGER } from './app/safety.ts';
import { actBtn, message, txnId } from './session.ts';
import { sure } from '../ui/sure.ts';

export const OPENPOLL = 'com.kkakkabatalk.openpoll';
interface View { id: string; title: string; note: string; options: string[]; endsAt: number; ended: boolean; own: boolean; mine: number | null; total: number; votes: number[] | null }
const linkOf = (id: string) => `${location.origin}${location.pathname}#/poll?id=${id}`;
export const idOk = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{12}$/.test(id);
export const day = (t: number) => new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(t);

export async function shareLink(title: string, url: string) { try { if (navigator.share) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); toast('주소를 복사했어요.'); } } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) throw e; } }

/** room이 있으면 만든 뒤 그 방에 올린다 */
export function makePoll(c: MatrixClient | null, r?: Room, done?: (id: string) => void) {
  const title = h('input', { class: 'inp', maxlength: 40, placeholder: '예: 점심 뭐 먹을까요?' }), note = h('input', { class: 'inp', maxlength: 200, placeholder: '설명 (없어도 돼요)', 'aria-label': '설명' }), opts = h('div', { class: 'op-opts' });
  const days = h('select', { class: 'inp' }, ...[1, 3, 7, 14, 30].map((d) => h('option', { value: String(d), selected: d === 7 }, `${d}일 동안`)));
  const add = () => { const n = opts.children.length + 1; if (n <= 10) opts.append(h('input', { class: 'inp', maxlength: 40, 'aria-label': tr('항목 {0}').replace('{0}', String(n)), placeholder: tr('항목 {0}').replace('{0}', String(n)) })); more.hidden = opts.children.length >= 10; };
  const more = h('button', { type: 'button', class: 'btn btn--line btn--sm', onclick: () => { add(); (opts.lastElementChild as HTMLElement).focus(); } }, '항목 더하기'); add(); add(); let id = ''; const txn = txnId();
  const m = openModal(h('section', { class: 'sheet talk-ask op' }, h('h2', {}, '오픈 투표 만들기'), h('p', { class: 'muted' }, '주소를 받은 회원이 이름 없이 한 표씩 골라요. 누가 무엇을 골랐는지는 만든 사람에게도 보이지 않아요.'), h('label', { class: 'field' }, '제목', title), note, opts, more, h('label', { class: 'field' }, '기간', days),
    actBtn(r ? '만들어서 대화방에 올리기' : '투표 만들기', 'btn--block', async () => {
      const list = [...opts.querySelectorAll('input')].map((x) => x.value.trim()).filter(Boolean), all = [title.value, note.value, ...list].join(' ');
      if (!title.value.trim() || new Set(list).size < 2) throw new Error(tr('제목과 서로 다른 항목 2개를 넣어 주세요.')); if (bannedWord(all) || WAGER.test(all)) throw new Error(tr('내용을 확인해 주세요. 내기·금지 품목은 올릴 수 없어요.'));
      id ||= (await api.raw<View>('POST', '/v1/open-polls', { title: title.value, note: note.value, options: list, days: Number(days.value) })).id; // 글이 안 올라가면 다시 눌러 글만 보낸다
      if (c && r) await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `🗳️ ${title.value.trim()}\n${linkOf(id)}`, [OPENPOLL]: { id, title: title.value.trim() } }, txn); m.close(); done?.(id);
    })), { label: '오픈 투표 만들기' });
}
function box(id: string, gone?: () => void) {
  const el = h('section', { class: 'op' }, h('p', { role: 'status' }, '불러오는 중이에요.')); let v: View;
  const load = async (method: 'GET' | 'POST' = 'GET', act = '', body?: Record<string, unknown>) => { v = await api.raw<View>(method, `/v1/open-polls/${id}${act}`, body); draw(); };
  const draw = () => { const most = Math.max(...v.votes ?? [0]);
    set(el, h('h2', {}, raw(v.title)), v.note ? h('p', {}, raw(v.note)) : null, h('div', { class: 'op-opts', role: 'group', 'aria-label': '투표 항목' }, ...v.options.map((o, i) => { const n = v.votes?.[i] ?? 0, pc = v.total ? Math.round(n / v.total * 100) : 0;
      const b = h('button', { type: 'button', class: 'op-pick', 'aria-pressed': String(v.mine === i), disabled: v.ended, onclick: () => void load('POST', '/vote', { pick: i }).then(() => toast('투표했어요. 끝나기 전에는 바꿀 수 있어요.')).catch((e: unknown) => toast(message(e), 'err')) }, v.votes ? h('i', { 'aria-hidden': 'true' }) : null, h('span', {}, raw(`${v.ended && most > 0 && n === most ? '🏆 ' : ''}${o}`)), v.votes ? h('small', { class: 'num' }, `${n}표 · ${pc}%`) : null); b.style.setProperty('--w', `${pc}%`); return b; })),
      h('p', { class: 'muted' }, v.ended ? `${v.total}명이 골랐어요. 끝난 투표예요.` : `${v.total}명이 골랐어요. ${day(v.endsAt)}에 끝나요.`), v.votes ? null : h('p', { class: 'muted' }, '하나를 고르면 결과가 보여요. 이름은 남지 않아요.'),
      actBtn('주소 나누기', 'btn--ghost btn--block', () => shareLink(v.title, linkOf(id))),
      v.own && !v.ended ? actBtn('투표 끝내기', 'btn--line btn--block', () => load('POST', '/close')) : null, v.own ? actBtn('투표 지우기', 'btn--line btn--block', async () => { if (!await sure(tr('투표와 결과를 모두 지울까요? 되돌릴 수 없어요.'))) return; await api.raw('POST', `/v1/open-polls/${id}/remove`); gone?.(); }) : null); };
  void load().catch((e: unknown) => set(el, h('p', { role: 'alert' }, message(e)))); return el;
}
/** 대화방에 올린 오픈 투표 */
export function pollCard(m: Msg): HTMLElement | null {
  const x = m.content?.[OPENPOLL] as { id?: unknown; title?: unknown } | undefined; if (m.deleted || !x || !idOk(x.id) || typeof x.title !== 'string') return null; const id = x.id;
  return h('section', { class: 'op-card' }, h('small', {}, '오픈 투표'), h('b', {}, raw(x.title.slice(0, 40))), h('small', {}, '이름 없이 한 사람 한 표'), h('button', { type: 'button', class: 'btn btn--block', onclick: () => { const d = openModal(h('div', { class: 'sheet talk-ask' }, box(id, () => d.close())), { label: '오픈 투표' }); } }, '투표하기'));
}
export function pollPage(id: string | null): Page {
  if (idOk(id)) return { title: '오픈 투표', el: h('div', { class: 'op-page' }, box(id, () => { location.hash = '#/poll'; })) };
  const list = h('ul', { class: 'op-list' }, h('li', {}, '불러오는 중이에요.'));
  void api.raw<{ items: { id: string; title: string; ended: boolean; total: number }[] }>('GET', '/v1/open-polls').then((x) => set(list, ...x.items.map((p) => h('li', {}, h('a', { href: `#/poll?id=${p.id}` }, h('b', {}, raw(p.title)), h('small', {}, `${p.ended ? '끝난 투표' : '진행 중'} · ${p.total}명 참여`)))), x.items.length ? null : h('li', { class: 'muted' }, '아직 만든 투표가 없어요.')), (e: unknown) => set(list, h('li', {}, h('p', { role: 'alert' }, message(e)))));
  return { title: '오픈 투표', el: h('div', { class: 'op op-page' }, h('p', { class: 'muted' }, '주소 하나로 여러 사람의 생각을 물어보세요. 이름은 남지 않고 한 사람이 한 표만 골라요.'), h('button', { type: 'button', class: 'btn btn--block', onclick: () => makePoll(null, undefined, (x) => { location.hash = `#/poll?id=${x}`; }) }, '오픈 투표 만들기'), h('h2', {}, '내 투표'), list) };
}
