/** 예약함: 정한 시각에 갈 메시지, 글, 카드를 한곳에서 보고 고친다 */
import '../cheer.css';
import { acts, h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { whenPick, whenText } from '../ui/when-pick.ts';
import type { Page } from '../ui/shell.ts';
import { icPlus, iconBtn } from '../talk/menu-ui.ts';
import { isChat, isSpace, kindOf, roomTitle, type MatrixClient } from '../talk/matrix.ts';
import { richEditor } from '../ui/rich-editor.ts';
import { plainRich, readRich, RICH, styled } from '../ui/rich.ts';
import { CARD } from '../talk/app/anniv.ts';
import { book, change, drop, queue, sendNow, type Queued } from '../talk/later.ts';
import { actBtn, client, message, talkPage } from '../talk/session.ts';

const placeOf = (c: MatrixClient, id: string) => { const r = c.rooms.get(id); if (!r) return tr('나간 대화방'); const club = [...c.rooms.values()].find((x) => isSpace(x) && x.state.has(`m.space.child|${id}`)); return [club && roomTitle(club, c.session.userId), roomTitle(r, c.session.userId)].filter(Boolean).join(' · '); };
const plain = (q: Queued) => Object.keys(q.content).every((k) => k === 'msgtype' || k === 'body' || k === RICH);
/** 예약 메시지 쓰기. room을 주면 그 방으로, 없으면 고른다 */
export async function writeLater(c: MatrixClient, o: { room?: string; text?: string; old?: Queued; done?: () => void; active?: () => boolean } = {}) {
  const limit = await c.scheduleLimit(); if (o.active && !o.active()) return;
  const had = readRich(o.old?.content[RICH]), first = o.old ? String(o.old.content.body ?? '') : o.text ?? '', ed = richEditor({ label: '보낼 내용', light: true, start: had.length ? had : first ? plainRich(first) : [] });
  const rooms = [...c.rooms.values()].filter((r) => isChat(r) && !r.invite && !r.encrypted).sort((a, b) => (b.msgs.at(-1)?.ts ?? 0) - (a.msgs.at(-1)?.ts ?? 0)), where = o.room || o.old ? null : h('select', { class: 'inp', 'aria-label': '보낼 대화방' }, ...rooms.map((r) => h('option', { value: r.id }, raw(roomTitle(r, c.session.userId))))), when = whenPick(limit, o.old?.at ?? 0, true), edit = !o.old || plain(o.old);
  const m = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, o.old ? '예약 고치기' : '예약 메시지'), where, edit ? ed.el : h('p', { class: 'muted' }, '사진, 카드, 게시글은 시각만 고칠 수 있어요.'), when.el, acts(actBtn(o.old ? '저장' : '예약하기', 'btn--primary btn--block', async () => {
    const body = ed.text(), rich = ed.read(), msg = { msgtype: 'm.text', body, ...(styled(rich) ? { [RICH]: rich } : {}) }, id = o.room ?? where?.value ?? o.old?.room ?? ''; if (edit && !body) throw new Error('내용을 넣어 주세요.'); if (body.length > 4000) throw new Error('4,000자까지 쓸 수 있어요.'); if (!id) throw new Error('보낼 대화방을 골라 주세요.'); const at = when.value();
    if (o.old) await change(c, o.old, edit ? msg : o.old.content, at); else await book(c, id, msg, at);
    m.close(); toast(tr('{0}에 보내요').replace('{0}', whenText(at))); o.done?.();
  }))), { label: '예약 메시지' });
}
export function laterPage(): Page {
  let draw = () => {}, box: HTMLElement | null = null, t = 0, turn = 0, disposed = false, opening = false;
  const write = (c: MatrixClient, old?: Queued) => { if (disposed || opening) return; opening = true; void writeLater(c, { old, active: () => !disposed, done: () => draw() }).catch((e: unknown) => { if (!disposed) toast(message(e), 'err'); }).finally(() => { opening = false; }); };
  const page = talkPage('예약함', (c) => {
    if (box) return [box]; const el = box = h('div', { class: 'later' }), row = (q: Queued) => {
      const late = q.at - Date.now() < 60_000 && q.by === 'plan', kind = CARD in q.content ? '카드' : kindOf(c.rooms.get(q.room) ?? { state: new Map() } as never) ? '글' : '메시지', run = (fn: () => Promise<unknown>, say: string) => async () => { await fn(); toast(say); draw(); };
      return h('li', { class: late ? 'is-late' : '' }, h('div', {}, h('b', { class: 'num' }, late ? tr('시각이 지났어요') : whenText(q.at)), h('small', {}, tr(kind), ' · ', raw(placeOf(c, q.room))), h('p', {}, raw(String(q.content.body ?? '').slice(0, 120)))),
        h('div', { class: 'later-acts' }, h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => write(c, q) }, '고치기'), actBtn('지금 보내기', 'btn--ghost btn--sm', run(() => sendNow(c, q), '보냈어요.')), actBtn('예약 취소', 'btn--ghost btn--sm', run(() => drop(c, q), '예약을 취소했어요.'))));
    };
    draw = () => { if (disposed) return; const my = ++turn, current = () => !disposed && my === turn; clearTimeout(t); void (async () => {
      const supported = await c.supportsSchedule(); if (!current()) return;
      if (!supported) { set(el, h('div', { class: 'talk-hello' }, h('p', {}, '이 서버는 예약 전송을 지원하지 않아요.'))); return; }
      const list = await queue(c); if (!current()) return;
      const next = list.find((q) => q.by === 'server'); if (next) t = window.setTimeout(() => { if (el.isConnected) draw(); }, Math.min(2 ** 31 - 1, Math.max(5000, next.at - Date.now() + 3000))); // 보낸 뒤 목록에서 뺀다
      set(el, list.length ? h('ul', {}, ...list.map(row)) : h('div', { class: 'talk-hello' }, h('p', {}, '예약한 것이 없어요. 생일 카드나 아침 인사를 미리 써 두면 정한 시각에 보내요.')), h('button', { type: 'button', class: 'btn btn--primary btn--block', onclick: () => write(c) }, '예약 메시지 쓰기'),
        h('a', { class: 'btn btn--ghost btn--block', href: '#/anniv' }, '생일·기념일 카드 예약하기'));
    })().catch((e: unknown) => { if (current()) set(el, h('p', {}, message(e))); }); };
    set(el, h('p', { class: 'muted' }, '불러오고 있어요')); draw(); return [el];
  });
  return { ...page, dispose: () => { disposed = true; turn++; clearTimeout(t); page.dispose?.(); }, tools: [iconBtn(icPlus, '예약 메시지 쓰기', () => { if (client) write(client); })] };
}
