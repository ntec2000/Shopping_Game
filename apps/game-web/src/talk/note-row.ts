/**
 * 채팅 목록 맨 위의 한 줄 메모: 내 얼굴 위에 짧은 글을 하루 동안 띄우고, 친구의 메모를 눌러 바로 답한다.
 * 메모는 내 전체 공개 스토리 방의 상태로 두어, 스토리를 함께 보는 친구에게 저절로 전해진다. 24시간이 지나면 보이지 않는다.
 */
import { h, raw, toast, tr, withBusy } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { avatar, draftKeyOf, message, roomHref, time } from './session.ts';
import { kindOf, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { blockedOf, friendsOf } from './friends.ts';
import { ownerOf, safeText } from '../pages/club.ts';
import { NOTE, NOTE_LEN, noteContent, readNote } from './kit/note.ts';

const open = (r: Room) => !r.encrypted && !r.invite && kindOf(r) === 'story' && stateOf(r, 'm.room.join_rules').join_rule === 'public';
const cut = (s: string) => [...s].length > 18 ? [...s].slice(0, 18).join('') + '…' : s;
const fail = (e: unknown) => toast(message(e), 'err');

function edit(c: MatrixClient, mine: Room | undefined, now: string) {
  const text = h('textarea', { class: 'inp', rows: 2, maxlength: NOTE_LEN, 'aria-label': '한 줄 메모', placeholder: tr('지금 무슨 생각을 하나요?') }) as HTMLTextAreaElement; text.value = now;
  const put = async (v: string) => {
    const id = mine?.id ?? await (await import('../pages/story.ts')).makeStory(c), r = c.rooms.get(id) ?? await c.seen(id); if (!r) throw new Error('잠시 뒤에 다시 눌러 주세요.');
    await c.setState(id, NOTE, v ? noteContent(safeText(r, c.session.userId, v), Date.now()) : {}); m.close(); toast(v ? '메모를 올렸어요. 24시간 동안 보여요.' : '메모를 지웠어요.');
  };
  const go = (label: string, look: string, fn: () => Promise<void>) => { const b = h('button', { type: 'button', class: `btn ${look}`, onclick: () => void withBusy(b, () => fn().catch(fail)) }, label); return b; };
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '한 줄 메모'), h('p', {}, '내 스토리를 볼 수 있는 까까바톡 회원에게 24시간 동안 보여요. 연락처 같은 개인정보는 적지 마세요.'), text, go('올리기', 'btn--block', async () => { const v = text.value.trim(); if (!v) throw new Error('메모를 적어 주세요.'); await put(v); }), now ? go('메모 지우기', 'btn--ghost btn--block', () => put('')) : null), { label: '한 줄 메모' });
  text.focus();
}
function read(c: MatrixClient, r: Room, user: string, name: string, face: string | undefined, note: { text: string; at: number }) {
  const say = h('input', { class: 'inp', type: 'text', maxlength: 500, 'aria-label': '답장', placeholder: tr('답장 쓰기') }) as HTMLInputElement;
  const send = h('button', { type: 'button', class: 'btn btn--block', onclick: () => { send.disabled = true; void (async () => { const id = await c.openDm(user); try { if (say.value.trim()) sessionStorage.setItem(draftKeyOf(c.session.userId, id), say.value.trim()); } catch { /* 저장소를 쓸 수 없으면 빈 칸으로 연다 */ } m.close(); location.hash = roomHref(id); })().catch((e) => { send.disabled = false; fail(e); }); } }, '대화방에서 보내기');
  const m = openModal(h('div', { class: 'sheet talk-ask nt-read' }, avatar(name, face, user), h('b', {}, raw(name)), h('small', {}, time(note.at)), h('p', { class: 'nt-say' }, raw(note.text)), say, send, h('a', { class: 'btn btn--ghost btn--block', href: `#/story/${encodeURIComponent(r.id)}` }, '스토리 보기')), { label: '한 줄 메모' });
}
let checked = false;
/** 톡 맨 위의 '한 줄 메모 남기기' 단추 */
export function noteBar(c: MatrixClient): HTMLElement {
  const mine = [...c.rooms.values()].filter(open).find((r) => ownerOf(r) === c.session.userId), own = mine && readNote(stateOf(mine, NOTE), Date.now());
  return h('button', { type: 'button', class: 'ly-memo', onclick: () => edit(c, mine, own?.text ?? '') }, emoji3d('✍️', 20), h('span', {}, own ? raw(`${tr('내 메모')} · ${cut(own.text)}`) : '한 줄 메모 남기기'));
}
/** 내 메모와 친구 메모 줄. 메모가 있는 친구만 보인다. 친구 메모가 없으면 위쪽 단추만으로 넉넉해 빈칸 */
export function noteRow(c: MatrixClient): HTMLElement | null {
  const me = c.session.userId, now = Date.now(), pals = friendsOf(c).friends, off = new Set(blockedOf(c)), rooms = [...c.rooms.values()].filter(open), mine = rooms.find((r) => ownerOf(r) === me), own = mine && readNote(stateOf(mine, NOTE), now);
  if (mine && !checked) { checked = true; void import('../pages/story.ts').then((x) => x.fixLevels(c)).catch(() => {}); }
  const list = rooms.flatMap((r) => { const u = ownerOf(r), n = u !== me && pals[u] && !pals[u]!.hidden && !off.has(u) ? readNote(stateOf(r, NOTE), now) : null; return n ? [{ r, u, n }] : []; }).sort((a, b) => b.n.at - a.n.at).slice(0, 30);
  const one = (label: string, bubble: Node | string, name: string, face: string | undefined, id: string, under: string, run: () => void, empty = false) => h('button', { type: 'button', class: empty ? 'nt is-empty' : 'nt', 'aria-label': label, onclick: run }, h('span', { class: 'nt-b' }, bubble), avatar(name, face, id), h('small', {}, under === '내 메모' ? under : raw(under)));
  if (!list.length) return null;
  return h('nav', { class: 'nt-row', 'aria-label': '한 줄 메모' }, one(own ? '내 메모 고치기' : '메모 남기기', own ? raw(cut(own.text)) : '메모 남기기', c.me.name, c.me.avatar, me, '내 메모', () => edit(c, mine, own?.text ?? ''), !own),
    ...list.map(({ r, u, n }) => { const name = pals[u]!.name || r.members[u]?.name || u.slice(1).split(':')[0]!, face = r.members[u]?.avatar; return one(tr('{0}님의 메모: {1}').replace('{0}', name).replace('{1}', n.text), raw(cut(n.text)), name, face, u, name, () => read(c, r, u, name, face, n)); }));
}
