/** 채팅방 더보기. 호출하는 화면과 스타일을 건드리지 않는 독립 부품. */
import { h, set, raw, tr, toast, locale } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { shrinkKeep } from '../ui/image.ts';
import { qrImg } from '../ui/qr.ts';
import { actBtn, avatar, jpegBlob, message, roomHref, txnId } from './session.ts';
import { codeBox } from './invite.ts';
import { roomTitle, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { friendsOf, blockedOf } from './friends.ts';
import { friendList } from './kit/contacts.ts';
import { openPerson } from './people.ts';
import { CONTACT, KEYWORDS, contactOf, savedKeywords, keywordWords, canRoomState, isLinkRoom, canInviteLink, canCloseLink, linkOpen,
  loadedMessages, roomSearch, firstOnDate, exportChatText, type Contact } from './room-more-data.ts';

export { contactOf, keywordHit, savedKeywords } from './room-more-data.ts';
export type { Contact } from './room-more-data.ts';
const button = (label: string, fn: () => Promise<unknown>) => actBtn(label, 'btn--ghost btn--block', fn);
const sheet = (title: string, ...children: HTMLElement[]) => openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, title), ...children), { label: title });
const field = (label: string, input: HTMLElement) => h('label', { class: 'field' }, label, input);

export function openRoomSearch(c: MatrixClient, rooms: Room[], jump: (eventId: string) => void): void {
  const query = h('input', { class: 'inp', type: 'search', placeholder: '대화에서 찾을 말을 입력해 주세요' });
  const sender = h('select', { class: 'inp' }), date = h('input', { class: 'inp', type: 'date' });
  const results = h('div', { class: 'talk-people', 'aria-live': 'polite' }), status = h('p', { class: 'muted', role: 'status' });
  let closed = false;
  const current = () => [...new Map(rooms.map((r) => [r.id, c.rooms.get(r.id) ?? r])).values()];
  const exhausted = new Set<string>();
  const more = button('이전 대화에서 더 찾기', async () => {
    let calls = 0;
    for (const initial of current()) {
      for (let n = 0; n < 5 && !closed; n++) {
        const r = c.rooms.get(initial.id) ?? initial;
        if (!r.prev || exhausted.has(r.id)) break;
        const from = r.prev;
        try { await c.older(r); calls++; } catch (e) { if (!closed) render(); throw e; }
        if (r.prev === from || !r.prev) exhausted.add(r.id);
        if (!closed) render();
      }
    }
    if (!closed) {
      render();
      status.textContent = tr(current().every((r) => !r.prev || exhausted.has(r.id)) ? '더 불러올 이전 대화가 없어요.' : calls ? '이전 대화를 더 찾아봤어요. 더 찾으려면 다시 눌러 주세요.' : '더 불러올 이전 대화가 없어요.');
    }
  });
  const go = (id: string) => { modal.close(); jump(id); };
  const render = () => {
    const rs = current(), selected = sender.value;
    const names = new Map<string, string>();
    for (const { room, message: m } of loadedMessages(rs)) names.set(m.sender, room.members[m.sender]?.name || m.sender);
    set(sender, h('option', { value: '' }, '모든 사람'), ...[...names].map(([id, name]) => h('option', { value: id }, raw(name))));
    sender.value = names.has(selected) ? selected : '';
    const hits = roomSearch(rs, query.value, sender.value);
    set(results, ...hits.map((hit) => {
      const row = button('', async () => go(hit.eventId)); row.classList.add('talk-row');
      set(row, h('b', {}, raw(names.get(hit.sender) || hit.sender)), h('span', {}, raw(hit.snippet)),
        h('small', { class: 'muted' }, raw(new Date(hit.ts).toLocaleString(locale()))));
      return row;
    }));
    status.textContent = tr(!query.value.trim() ? '불러온 대화에서 먼저 찾아요.' : hits.length ? `${hits.length}개의 대화를 찾았어요.` : '찾은 대화가 없어요. 이전 대화에서 더 찾아보세요.');
  };
  const modal = openModal(h('div', { class: 'sheet talk-ask' }, h('h2', {}, '대화 검색'), field('검색어', query), field('보낸 사람', sender),
    field('날짜', date), button('그날 이후 첫 대화로 가기', async () => {
      if (!date.value) { toast('날짜를 골라 주세요.', 'err'); return; }
      const id = firstOnDate(current(), date.value, sender.value);
      if (id) go(id); else toast('해당 날짜 이후 대화가 없어요. 이전 대화를 더 불러와 주세요.');
    }), status, results, more), { label: '대화 검색', onClose: () => { closed = true; } });
  query.addEventListener('input', render); sender.addEventListener('change', render); render();
}

export function openRoomSettings(c: MatrixClient, room: Room): void {
  const current = () => c.rooms.get(room.id) ?? room, me = c.session.userId;
  const requirePower = (type: string) => { if (!canRoomState(current(), me, type)) throw new Error('이 설정을 바꿀 권한이 없어요.'); };
  const box = h('div', { class: 'sheet talk-ask' }, h('h2', {}, '방 설정'));
  for (const spec of [{ type: 'm.room.name', key: 'name', label: '방 이름', max: 40 }, { type: 'm.room.topic', key: 'topic', label: '방 설명', max: 200 }]) {
    const value = stateOf(current(), spec.type)[spec.key], initial = typeof value === 'string' ? value : spec.key === 'name' ? current().title : '';
    const input = h('input', { class: 'inp', maxlength: spec.max, value: initial, readonly: !canRoomState(current(), me, spec.type) });
    box.append(field(spec.label, input));
    if (canRoomState(current(), me, spec.type)) box.append(button(`${spec.label} 바꾸기`, async () => {
      const text = input.value.trim();
      if (text.length > spec.max) throw new Error(`${spec.label}은 ${spec.max}자까지 쓸 수 있어요.`);
      requirePower(spec.type); await c.setState(room.id, spec.type, { [spec.key]: text }); toast('바꿨어요');
    }));
  }
  const face = stateOf(current(), 'm.room.avatar').url;
  const preview = h('div', {}, avatar(roomTitle(current(), me), typeof face === 'string' ? face : undefined));
  box.append(h('p', {}, '방 사진'), preview);
  if (canRoomState(current(), me, 'm.room.avatar')) {
    const photo = h('input', { class: 'inp', type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    box.append(field('새 방 사진', photo), button('방 사진 바꾸기', async () => {
      const file = photo.files?.[0]; if (!file) throw new Error('사진을 골라 주세요.');
      requirePower('m.room.avatar'); const url = await shrinkKeep(file, 512);
      requirePower('m.room.avatar'); const mxc = await c.upload(jpegBlob(url), 'room-avatar.jpg');
      requirePower('m.room.avatar'); await c.setState(room.id, 'm.room.avatar', { url: mxc });
      set(preview, h('img', { src: url, width: 96, alt: '방 사진' })); toast('바꿨어요');
    }));
  }
  const historyType = 'm.room.history_visibility', old = stateOf(current(), historyType).history_visibility;
  const history = h('select', { class: 'inp', disabled: !canRoomState(current(), me, historyType) },
    h('option', { value: 'shared' }, '새로 들어온 사람도 이전 대화를 볼 수 있어요'), h('option', { value: 'joined' }, '들어온 뒤의 대화만 볼 수 있어요'));
  if (typeof old === 'string' && !['shared', 'joined'].includes(old)) history.append(h('option', { value: old, disabled: true }, '현재 서버 설정을 사용하고 있어요'));
  history.value = typeof old === 'string' ? old : 'shared';
  box.append(field('이전 대화 공개', history));
  if (canRoomState(current(), me, historyType)) box.append(button('이전 대화 공개 바꾸기', async () => {
    if (!['shared', 'joined'].includes(history.value)) throw new Error('이전 대화 공개 범위를 골라 주세요.');
    requirePower(historyType); await c.setState(room.id, historyType, { history_visibility: history.value }); toast('바꿨어요');
  }));
  box.append(h('p', { class: 'muted' }, '권한이 있는 설정만 바꿀 수 있어요.'));
  openModal(box, { label: '방 설정' });
}

export function openInviteLink(c: MatrixClient, room: Room): void {
  const me = c.session.userId, current = () => c.rooms.get(room.id) ?? room;
  if (!linkOpen(current()) && !isLinkRoom(current(), me)) { toast('1:1 방과 이름 없는 방에서는 초대 링크를 쓸 수 없어요.'); return; }
  if (!canCloseLink(current(), me) && !canInviteLink(current(), me)) { toast('초대 링크는 방장만 관리할 수 있어요.', 'err'); return; }
  const url = `${location.origin}${location.pathname}${roomHref(room.id)}`, body = h('div');
  const codes = h('section', {}, h('h3', {}, '초대 코드'), h('p', { class: 'muted' }, '코드가 든 링크를 보내면 누른 사람이 이 방으로 바로 들어와요.'), codeBox(c, [current()], false));
  let how = String(stateOf(current(), 'm.room.join_rules').join_rule ?? 'invite');
  const check = () => { if (!canInviteLink(current(), me)) throw new Error('초대 링크를 바꿀 권한이 없어요.'); };
  const change = async (rule: 'public' | 'knock' | 'invite') => {
    if (rule !== 'invite' || !canCloseLink(current(), me)) check();
    await c.setState(room.id, 'm.room.join_rules', { join_rule: rule });
    how = rule; render(); toast('바꿨어요');
  };
  const render = () => {
    const ways = [['invite', '초대한 사람과 코드를 받은 사람만'], ['knock', '링크로 신청하면 방장이 받아 주기'], ['public', '링크를 아는 사람은 누구나']] as const;
    set(body, codes, h('fieldset', { class: 'inv-ways' }, h('legend', {}, '코드 없이 들어오는 방법'), ...ways.map(([v, t]) => h('label', {}, h('input', { type: 'radio', name: 'inv-way', checked: how === v, onchange: () => void pick(v) }), h('span', {}, t)))));
    if (how !== 'invite') body.append(h('p', { class: 'inv-url' }, raw(url)), qrImg(url, '방 초대 링크 QR 코드'),
      button('링크 복사하기', async () => { check(); await navigator.clipboard.writeText(url); toast('링크를 복사했어요.'); }),
      ...(typeof navigator.share === 'function' ? [button('링크 보내기', async () => { check(); try { await navigator.share({ title: roomTitle(current(), me), url }); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) throw e; } })] : []));
  };
  /** 누구나 들어오게 하는 것만 한 번 더 묻는다 */
  const pick = async (v: 'invite' | 'knock' | 'public') => { try { if (v === 'public' && !confirm(tr('링크를 아는 사람은 누구나 들어올 수 있어요. 켤까요?'))) { render(); return; } await change(v); } catch (e) { toast(message(e), 'err'); render(); } };
  sheet('사람 부르기', body); render();
}

export function exportChat(rooms: Room[], me: string): void {
  const modal = sheet('대화 내보내기', h('p', {}, '다른 사람의 대화도 들어 있으니 함부로 보내지 마세요'), h('p', { class: 'muted' }, '불러온 대화만 글 파일로 저장해요.'),
    button('확인하고 저장하기', async () => {
      const blob = new Blob([exportChatText(rooms, me)], { type: 'text/plain;charset=utf-8' }), url = URL.createObjectURL(blob);
      const link = h('a', { href: url, download: `까까바톡-대화-${new Date().toISOString().slice(0, 10)}.txt` });
      document.body.append(link);
      try { link.click(); modal.close(); } finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000); }
    }), button('취소', async () => modal.close()));
}

export function openContactShare(c: MatrixClient, roomId: string): void {
  const names = new Map<string, string>();
  for (const room of c.rooms.values()) for (const [id, p] of Object.entries(room.members)) names.set(id, p.name);
  const list = h('div', { class: 'talk-people' }), input = h('input', { class: 'inp', type: 'search' });
  const modal = sheet('친구 연락처 보내기', field('친구 찾기', input), list);
  let sending = false;
  const render = () => {
    const rows = friendList(friendsOf(c), names, blockedOf(c), input.value);
    set(list, ...rows.map((f) => {
      const name = f.name.slice(0, 40), contact = contactOf({ [CONTACT]: { user_id: f.id, name } });
      if (!contact) return null;
      const txn = txnId();
      const row = button('', async () => {
        if (sending) return;
        if (!friendList(friendsOf(c), names, blockedOf(c)).some((p) => p.id === f.id)) throw new Error('보낼 수 있는 친구가 아니에요.');
        sending = true;
        try { await c.event(roomId, 'm.room.message', { msgtype: 'm.text', body: `👤 ${name} (${f.id})`, [CONTACT]: { user_id: f.id, name } }, txn); modal.close(); toast('연락처를 보냈어요.'); }
        finally { sending = false; }
      });
      row.classList.add('talk-row'); set(row, avatar(name), h('span', {}, raw(name)), h('small', { class: 'muted' }, raw(f.id))); return row;
    }));
    if (!list.childElementCount) set(list, h('p', { class: 'muted' }, '보낼 수 있는 친구가 없어요.'));
  };
  input.addEventListener('input', render); render();
}

export function contactCard(c: MatrixClient, contact: Contact): HTMLElement {
  const valid = contactOf({ [CONTACT]: { user_id: contact.userId, name: contact.name } });
  if (!valid) return h('p', { class: 'muted' }, '확인할 수 없는 연락처예요.');
  return h('div', { class: 'talk-row' }, avatar(valid.name), h('b', {}, raw(valid.name)), h('p', { class: 'muted' }, raw(valid.userId)),
    button('프로필 보기', async () => openPerson(c, valid.userId, valid.name)));
}

export function openKeywords(c: MatrixClient): void {
  let words = savedKeywords(c);
  const list = h('div', { class: 'talk-people' }), input = h('input', { class: 'inp', maxlength: 20 });
  const render = () => set(list, ...words.map((word) => h('div', { class: 'talk-row' }, h('span', {}, raw(word)), button('삭제하기', async () => { words = words.filter((v) => v !== word); render(); }))));
  const modal = sheet('키워드 알림', h('p', { class: 'muted' }, '1~20자로 최대 10개까지 저장해요.'), list, field('새 키워드', input),
    button('추가하기', async () => {
      const word = input.value.trim();
      if (words.length >= 10) throw new Error('키워드는 10개까지 저장할 수 있어요.');
      if (keywordWords([word]).length !== 1) throw new Error('키워드는 1~20자로 입력해 주세요.');
      if (words.some((v) => v.toLowerCase() === word.toLowerCase())) throw new Error('이미 넣은 키워드예요.');
      words.push(word); input.value = ''; render();
    }), button('저장하기', async () => {
      if (input.value.trim()) throw new Error('입력한 키워드를 추가하거나 지운 뒤 저장해 주세요.');
      await c.setAccount(KEYWORDS, { words: [...words] }); modal.close(); toast('바꿨어요');
    }));
  render();
}
