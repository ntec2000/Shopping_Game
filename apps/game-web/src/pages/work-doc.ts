/** 함께 쓰는 문서 편집 창: 쓰는 대로 저장되고, 다른 사람이 고친 곳도 바로 보인다 */
import { h, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import type { MatrixClient, Room } from '../talk/matrix.ts';
import { LiveDoc, moveCaret, PAGE_MAX, readSave } from '../talk/live-doc.ts';
import { W_PAGE } from '../talk/work-data.ts';
import { client, txnId } from '../talk/session.ts';
import { field } from './club.ts';
import { nameOf } from './post-card.ts';

export async function openDoc(c: MatrixClient, r: Room, key: string, head0 = '') {
  const last = () => (c.rooms.get(r.id) ?? r).state.get(`${W_PAGE}|${key}`);
  const doc = new LiveDoc(async (id) => {
    const e = await c.call<{ content?: Record<string, unknown> }>('GET', `/rooms/${encodeURIComponent(r.id)}/event/${encodeURIComponent(id)}`);
    return readSave(id, e.content ?? {});
  });
  const first = last()?.event_id || head0; if (!first || !await doc.follow(first)) { toast('지워진 문서예요.', 'err'); return; }
  const title = field('문서 이름', 60), body = field('내용', PAGE_MAX, true), state = h('p', { class: 'bd-note', role: 'status' }, '쓰는 대로 저장돼요. 여러 사람이 함께 고쳐도 돼요.');
  title.value = doc.title; body.value = doc.text; body.rows = 14;
  const say = (t: string) => { const x = tr(t); if (state.textContent !== x) state.textContent = x; };
  let busy = false, closed = 0, gone = false, typed = 0, sentAt = 0, tries = 0, looseAt = 0, composing = false, touched = false;
  const edit = () => { typed = Date.now(); touched = true; doc.title = title.value.trim(); doc.text = body.value; say('저장하는 중'); };
  for (const x of [title, body]) { x.addEventListener('input', edit); x.addEventListener('compositionstart', () => { composing = true; }); x.addEventListener('compositionend', () => { composing = false; }); }
  /** 합친 글을 화면에 옮긴다. 커서와 보던 자리는 지킨다 */
  const show = () => {
    if (title.value.trim() !== doc.title && document.activeElement !== title) title.value = doc.title;
    if (body.value === doc.text) return;
    touched = true;
    const [a, b] = [body.selectionStart, body.selectionEnd].map((p) => moveCaret(body.value, doc.text, p)), top = body.scrollTop, dir = body.selectionDirection;
    body.value = doc.text; if (document.activeElement === body) body.setSelectionRange(a!, b!, dir); body.scrollTop = top;
  };
  const follow = async (id: string) => { if (await doc.follow(id)) show(); else { gone = true; say('다른 사람이 이 문서를 지웠어요. 필요한 글은 복사해 두세요.'); } };
  const tick = async (now = false) => {
    if (busy || gone) return; busy = true;
    try {
      const t = Date.now(), e = last();
      if (e && !(composing && t - typed < 1500)) await follow(e.event_id); // 한글을 조합하는 동안에는 글을 바꾸지 않는다
      if (gone) return;
      looseAt = doc.loose ? looseAt || t : 0; // 동시에 고쳐 합친 글은 마지막에 저장한 사람이 다시 저장하고, 그 사람이 나갔으면 4초 뒤 남은 사람이 한다
      if (doc.text.length > PAGE_MAX) { say('15,000자가 넘어 저장하지 못했어요. 글을 줄여 주세요.'); return; }
      const rest = 1500 + doc.text.length / 1.5; // 긴 문서는 덜 자주 저장한다
      if ((doc.dirty && (now || (t - typed > 800 && t - sentAt > rest))) || (looseAt && t - sentAt > 1500 && (doc.mine || t - looseAt > 4000))) {
        sentAt = t;
        const id = await doc.save(async (v) => (await c.call<{ event_id: string }>('PUT', `/rooms/${encodeURIComponent(r.id)}/state/${W_PAGE}/${encodeURIComponent(key)}`, v)).event_id, txnId());
        await follow(id);
      }
      tries = 0;
      if (touched && !gone && !doc.dirty) { const x = last(); say(`저장했어요. 마지막으로 고친 사람: ${x ? nameOf(r, x.sender) : ''}`); }
    } catch { tries++; sentAt = Date.now() + Math.min(tries, 6) * 2000; say('아직 저장하지 못했어요. 이 창을 닫지 말고 잠시 기다려 주세요.'); }
    finally { busy = false; }
  };
  const hide = () => { if (document.hidden) void tick(true); };
  // 닫은 뒤에도 10초는 지켜본다: 거의 동시에 저장한 다른 사람의 글과 합칠 것이 남았을 수 있다
  const timer = setInterval(() => {
    if (client !== c || (closed && (gone || Date.now() - closed > (doc.dirty || doc.loose ? 60_000 : 10_000)))) { clearInterval(timer); document.removeEventListener('visibilitychange', hide); return; }
    void tick();
  }, 400);
  document.addEventListener('visibilitychange', hide);
  openModal(h('div', { class: 'sheet club' }, h('h2', {}, '문서 고치기'), title, body, state), { label: '문서 고치기', onClose: () => { closed = Date.now(); void tick(true); } });
}
