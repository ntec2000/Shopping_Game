import { h, toast, raw, tr, locale } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { CONSENT, opted } from '../ui/access-gate.ts';
import { isChat, stateOf, sharedOf, HIDDEN, twins, type MatrixClient, type Room, type Msg } from './matrix.ts';
import type { TEvent } from './kit/event.ts';
import { canMeet, settled } from './meet-data.ts';
import { recentStickers, voiceContent, VOICE_MAX_MS, locationContent, readLocation } from './kit/media.ts';
import { TODOS, addTodo, toggleTodo, sortTodos, nudgeContent, urgentContent, urgentStatus, silent, NUDGE, SLOW, SLOW_CHOICES, URGENT, SILENT, type Todo } from './kit/world.ts';
import { BOOKMARKS, toggleBookmark, typingText, channelRoom, type Bookmark } from './kit/extras.ts';
import { NOTE, ALBUM, noteContent, notesOf, albumContent } from './kit/world2.ts';
import { DUELS, duelCard, openDuel, readDuel } from './duel.ts';
import { TOGETHER, togetherStart, togetherJoin, togetherLeave, togetherState, SCORE, GAME_ID, roomBoard } from './kit/together.ts';
import { GROUPBUY, groupBuyState, MEETUP, rsvpContent, rsvpCount, duesSummary, CHALLENGE, challengeStart, checkIn, challengeBoard, type Challenge, type Dues } from './app/together2.ts';
import { ROOM_EVENT, validate, type CalEvent } from './app/calendar.ts';
import { maskPii, bannedWord, WAGER, spamCheck } from './app/safety.ts';
import { withTtl, dueForRedaction, TTL } from './kit/secure.ts';
import { can, roleOf, ROLE_NAME } from './kit/groups.ts';
import { STICKER } from './media-name.ts';

const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
const text = (v: unknown, max = 2000): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const num = (v: unknown, min = 0, max = 8.64e15): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const integer = (v: unknown, min: number, max: number): v is number => num(v, min, max) && Number.isSafeInteger(v);
const mxc = (v: unknown): v is string => text(v, 500) && /^mxc:\/\/[A-Za-z0-9.:[\]-]+\/[A-Za-z0-9_-]+$/.test(v);
const uid = (v: unknown): v is string => text(v, 255) && /^@[^\s:]+:[^\s]+$/.test(v);
const id = (v: unknown): v is string => text(v, 255) && !/[\u0000-\u001f]/.test(v);
export const EMOJI = ['😊🌸', '🥰💗', '😂✨', '😭💧', '😎👍', '🙌🎉', '🙏💐', '💪🔥', '👋🌈', '🤗💕', '😴🌙', '🤔💭', '😋🍚', '☕🌞', '🐱🐾', '🐶❤️'] as const;
const EMOJI_KEY = 'com.kkakkabatalk.emoji';
export const RECENT_EMOJI = 'com.kkakkabatalk.recent_stickers';
export const recentEmoji = (c: MatrixClient) => { const v = c.account.get(RECENT_EMOJI)?.items; return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && EMOJI.some((e) => e === x)).slice(0, 24) : []; };
const ATTEND = 'com.kkakkabatalk.attendance', DUES = 'com.kkakkabatalk.dues';
export const asEvent = (m: Msg): TEvent => ({ event_id: m.id, sender: m.sender, type: 'm.room.message', origin_server_ts: m.ts, content: m.content ? obj(m.content) : { msgtype: 'm.text', body: m.body }, redacted: m.deleted });
export const powerOf = (r: Room, user: string) => { const p = stateOf(r, 'm.room.power_levels'), n = obj(p.users)[user] ?? p.users_default; return num(n, -1000, 1000) ? n : 0; };
const mayState = (r: Room, me: string, type: string) => { const p = stateOf(r, 'm.room.power_levels'), need = obj(p.events)[type] ?? p.state_default ?? 50; return num(need, -1000, 1000) && powerOf(r, me) >= need; };
export const readOnly = (r: Room, me: string) => { const p = stateOf(r, 'm.room.power_levels'), need = obj(p.events)['m.room.message'] ?? p.events_default ?? 0; return !num(need, -1000, 1000) || powerOf(r, me) < need; };

/** 순수 부품은 정상 입력을 받으므로 방에서 받은 값은 경계에서 먼저 거른다. */
export function validPlus(e: TEvent): boolean {
  if (!id(e.event_id) || !uid(e.sender) || !num(e.origin_server_ts) || e.redacted) return false;
  const c = obj(e.content);
  if ([TOGETHER, GROUPBUY, CHALLENGE, MEETUP, ATTEND, DUES, EMOJI_KEY, SCORE, ROOM_EVENT, ALBUM, NOTE, NUDGE].filter((key) => key in c).length > 1) return false;
  if (NUDGE in c) { const v = obj(c[NUDGE]); return uid(v.to) && typeof v.tail === 'string' && v.tail.length <= 20; }
  if (SCORE in c) { const v = obj(c[SCORE]); if ('duel' in v) return !!readDuel(e); return text(v.game, 40) && GAME_ID.test(v.game) && integer(v.score, 0, Number.MAX_SAFE_INTEGER); }
  if (ROOM_EVENT in c) { const v = obj(c[ROOM_EVENT]); return id(v.id) && text(v.title, 60) && num(v.start) && (v.end === undefined || num(v.end, v.start, v.start + 31 * 86400000)); }
  if (ALBUM in c) { const v = obj(c[ALBUM]); return text(v.name, 30) && Array.isArray(v.photos) && v.photos.length <= 300 && v.photos.every(mxc); }
  if (TOGETHER in c) { const v = obj(c[TOGETHER]); return integer(v.roundId, 1, Number.MAX_SAFE_INTEGER) && (v.action === 'start' ? num(v.startsAt) && text(v.item, 40) : v.action === 'join' || v.action === 'leave'); }
  if (GROUPBUY in c) {
    const v = obj(c[GROUPBUY]);
    return id(v.id) && (v.action === 'join' ? integer(v.qty, 0, 20) : v.action === 'start' && id(v.storeId) && text(v.item, 40) && integer(v.price, 1, 1e9) && integer(v.salePrice, 1, v.price - 1) && integer(v.goal, 2, 500) && integer(v.maxQty, 1, 20) && num(v.deadline) && text(v.pickup, 80));
  }
  if (CHALLENGE in c) { const v = obj(c[CHALLENGE]); return id(v.id) && (v.action === 'checkin' || v.action === 'start' && text(v.title, 30) && !WAGER.test(v.title) && !bannedWord(v.title) && integer(v.days, 3, 30) && num(v.start) && v.goal === 'checkin'); }
  if (MEETUP in c) { const v = obj(c[MEETUP]); return id(v.id) && ['yes', 'no', 'maybe'].includes(String(v.rsvp)); }
  if (ATTEND in c) { const v = obj(c[ATTEND]); return id(v.id) && uid(v.member) && num(v.at); }
  if (DUES in c) { const v = obj(c[DUES]); return id(v.id) && uid(v.member) && integer(v.amount, 1, 1e8) && num(v.paidAt); }
  if (c.msgtype === 'm.location') return text(c.geo_uri, 150) && readLocation(c) !== null;
  if (c.msgtype === 'm.audio') { const info = obj(c.info); return mxc(c.url) && num(info.duration, 1, VOICE_MAX_MS) && integer(info.size, 1, 20_000_000) && text(info.mimetype, 80) && /^audio\/(ogg|webm|mp4|mpeg|wav)(?:;.*)?$/.test(info.mimetype); }
  if (c.msgtype === NOTE) return text(c.body, 2100) && text(obj(c[NOTE]).title, 50);
  if (EMOJI_KEY in c) return c[EMOJI_KEY] === true ? EMOJI.some((x) => x === c.body) : integer(c[EMOJI_KEY], 0, 99) && text(c.body, 12); // 숫자면 움직이는 이모지 번호
  return false;
}
export const roomEvents = (r: Room) => [...r.msgs.map(asEvent), ...r.extra].filter(validPlus).sort((a, b) => a.origin_server_ts - b.origin_server_ts || a.event_id.localeCompare(b.event_id));
export function roomPlans(r: Room): (CalEvent & { by: string })[] {
  return sharedOf(r, ROOM_EVENT).filter((e) => settled(r, e)).flatMap((e) => {
    const c = obj(e.content);
    if (!id(e.state_key) || !text(c.title, 60) || !num(c.start) || c.end !== undefined && (!num(c.end) || c.end < c.start) || c.place !== undefined && !text(c.place, 80)) return [];
    try { return [{ ...validate({ id: e.state_key, title: c.title, start: c.start, end: c.end as number | undefined, place: c.place as string | undefined, kind: c.kind === 'meetup' ? 'meetup' : 'personal', roomId: r.id }), by: e.sender }]; } catch { return []; }
  });
}
export function savedTodos(c: MatrixClient): Todo[] {
  const list = c.account.get(TODOS)?.items;
  return Array.isArray(list) ? list.slice(0, 300).filter((v): v is Todo => { const x = obj(v); return id(x.id) && id(x.roomId) && id(x.eventId) && text(x.text, 100) && typeof x.done === 'boolean' && (x.due === undefined || num(x.due)); }) : [];
}
export function savedBookmarks(c: MatrixClient): Bookmark[] {
  const list = c.account.get(BOOKMARKS)?.items;
  return Array.isArray(list) ? list.slice(0, 500).filter((v): v is Bookmark => { const x = obj(v); return id(x.roomId) && id(x.eventId) && text(x.preview, 80) && num(x.at); }) : [];
}
export async function saveMessage(c: MatrixClient, r: Room, m: Msg, kind: 'todo' | 'bookmark') {
  if (r.encrypted || m.deleted) throw new Error('이 메시지는 저장할 수 없어요.');
  if (kind === 'todo') await c.setAccount(TODOS, { items: addTodo(savedTodos(c), r.id, asEvent(m)) });
  else await c.setAccount(BOOKMARKS, { items: toggleBookmark(savedBookmarks(c), { roomId: r.id, eventId: m.id, preview: m.body || '(사진·파일)', at: m.ts }) });
}
/** kick은 내보내고 다시 못 들어오게(ban) 한다: 켜 둔 초대 링크나 코드로 되돌아오지 못하게 */
export async function changeMember(c: MatrixClient, r: Room, user: string, action: 'promote' | 'kick' | 'unban') {
  const me = c.session.userId, mine = powerOf(r, me), target = powerOf(r, user), p = stateOf(r, 'm.room.power_levels');
  const need = num(p.ban, -1000, 1000) ? p.ban : 50;
  if (action === 'unban') { if (r.encrypted || r.members[user]?.membership !== 'ban' || mine < 100 || mine < need) throw new Error('방장만 풀어 줄 수 있어요.'); await c.unban(r.id, user); return; }
  if (r.encrypted || me === user || !(action === 'kick' ? /^(join|invite)$/ : /^join$/).test(r.members[user]?.membership ?? '') || mine < 100 || !can(action, mine, target, need)) throw new Error('방장만 낮은 권한의 참여자를 관리할 수 있어요.');
  if (action === 'kick') await c.ban(r.id, user);
  else { if (!mayState(r, me, 'm.room.power_levels')) throw new Error('권한을 바꿀 수 없어요.'); await c.setState(r.id, 'm.room.power_levels', { ...p, users: { ...obj(p.users), [user]: target >= 50 ? 0 : 50 } }); }
}
export async function expireMessages(c: MatrixClient, r: Room, now = Date.now()) {
  if (r.encrypted) return;
  const events = [...r.msgs.map(asEvent), ...r.extra].filter((e) => num(obj(e.content)[TTL], 1, 604800) && num(e.origin_server_ts));
  for (const eventId of dueForRedaction(events, c.session.userId, now)) await c.remove(r.id, eventId, `ttl.${eventId}`);
}

export async function mountRoomPlus(opts: { get: () => { c: MatrixClient; r: Room } | null; input: HTMLTextAreaElement; attach: () => void; sendFiles: (f: File[]) => void; capture: () => void }) {
  await import('./room-plus.css');
  const world = await import('./world-ui.ts');
  const wire = await import('./world-wire.ts');
  const [polls, menu] = await Promise.all([import('./open-poll.ts'), import('./plus-menu.ts')]);
  const { actBtn, dataUrl, jpegBlob, txnId, roomHref } = await import('./session.ts');
  const { shrinkKeep } = await import('../ui/image.ts');
  let disposed = false, lastNudge = 0, expiring = false, ticks = 0;
  const cleanups = new Set<() => void>(), mediaCache = new Map<string, HTMLElement>();
  const logs: { at: number; text: string }[] = [];
  const current = () => { const value = opts.get(); if (disposed || !value || value.r.encrypted) throw new Error('이 방에서는 사용할 수 없어요.'); return value; };
  const button = (label: string, fn: () => Promise<unknown>) => actBtn(label, 'btn--ghost', fn);
  const sheet = (title: string, ...children: (HTMLElement | null)[]) => openModal(h('div', { class: 'sheet room-plus' }, h('h2', {}, title), ...children), { label: title });
  const input = (label: string, type = 'text', max = 100) => h('input', { class: 'inp', type, 'aria-label': label, placeholder: label, maxlength: max });
  const confirm = (label: string, run: () => Promise<unknown>) => { const m = sheet('한 번 더 확인', h('p', {}, label), button('확인하고 진행', async () => { await run(); m.close(); })); };
  const send = async (content: Record<string, unknown>, roomId?: string) => {
    const { c, r } = current(), body = typeof content.body === 'string' ? content.body : '';
    const target = c.rooms.get(roomId ?? r.id); if (!target || readOnly(target, c.session.userId)) throw new Error('이 방에서는 운영자만 글을 보낼 수 있어요.');
    const checked = spamCheck(logs, body, Date.now()); if (!checked.ok) throw new Error('잠시 뒤에 다시 보내 주세요.');
    await c.event(roomId ?? r.id, 'm.room.message', content, txnId()); logs.push({ at: Date.now(), text: body }); if (logs.length > 20) logs.shift();
  };
  const safeText = (value: string, max: number) => { const s = maskPii(value.trim().slice(0, max)).text; if (!s || bannedWord(s) || WAGER.test(s)) throw new Error('내용을 확인해 주세요. 내기·금지 품목은 올릴 수 없어요.'); return s; };
  const write = (title: string, build: (title: string, body: string) => Record<string, unknown>) => {
    const name = input('제목', 'text', 50), body = h('textarea', { class: 'inp', rows: 4, maxlength: 2000, 'aria-label': '내용' });
    const m = sheet(title, name, body, button('보내기', async () => { await send(build(name.value, body.value)); m.close(); }));
  };
  const makePlan = (meetup: boolean) => {
    const { c, r } = current(); if (!mayState(r, c.session.userId, ROOM_EVENT)) throw new Error('방 설정 권한이 필요해요.');
    const name = input('일정 이름', 'text', 60), start = input('시작 시각', 'datetime-local'), end = input('끝 시각', 'datetime-local'), place = input('장소', 'text', 80);
    const m = sheet(meetup ? '모임 만들기' : '방 일정 만들기', name, h('label', {}, '시작', start), h('label', {}, '끝', end), place,
      button('저장', async () => {
        current(); const a = Date.parse(start.value), b = Date.parse(end.value); if (!num(a) || !num(b)) throw new Error('시작과 끝 시각을 넣어 주세요.');
        const e = validate({ id: txnId(), title: safeText(name.value, 60), start: a, end: b, place: place.value ? safeText(place.value, 80) : undefined, kind: meetup ? 'meetup' : 'personal', roomId: r.id });
        await c.setShared(r, ROOM_EVENT, e.id, e); m.close();
      }));
  };
  const plans = (source?: Room) => {
    const { c, r: active } = current(), r = source ?? active, me = c.session.userId, list = roomPlans(r);
    const all = sheet('방 일정·모임', button('일정 만들기', async () => { all.close(); makePlan(false); }), button('모임 만들기', async () => { all.close(); makePlan(true); }), ...list.map((e) => {
      const evs = roomEvents(r), count = rsvpCount(evs, e.id);
      const own = evs.filter((x) => x.sender === e.by);
      const dues = own.filter((x) => obj(x.content[DUES]).id === e.id).map((x) => obj(x.content[DUES]) as unknown as Dues);
      const sum = duesSummary(dues, count.yes, 0), attended = new Set(own.filter((x) => obj(x.content[ATTEND]).id === e.id).map((x) => obj(x.content[ATTEND]).member));
      const row = h('section', { class: 'room-plus-card' }, h('h3', {}, raw(e.title)), h('p', {}, `${new Date(e.start).toLocaleString(locale())} · ${e.place ?? ''}`));
      if (e.kind === 'meetup') {
        row.append(h('p', {}, `참석 ${count.yes.length} · 불참 ${count.no.length} · 미정 ${count.maybe.length} · 출석 ${attended.size}`), h('p', {}, `회비 기록 합계 ${sum.total.toLocaleString(locale())}원 · 돈은 앱이 받지 않아요.`));
        for (const [key, label] of [['yes', '참석'], ['no', '불참'], ['maybe', '미정']] as const) row.append(button(label, async () => { await send(rsvpContent(e.id, key), r.id); toast('참석 답을 보냈어요. 다시 열면 반영돼요.'); }));
        if (e.by === me) row.append(button('출석·회비 기록', async () => {
          const members = h('select', { class: 'inp', 'aria-label': '기록할 참여자' }, ...Object.entries(r.members).filter(([, v]) => v.membership === 'join').map(([u, p]) => h('option', { value: u }, p.name.slice(0, 50))));
          const amount = input('받은 회비 금액', 'number');
          const m = sheet('모임장 수동 기록', h('p', {}, '직접 확인한 출석·회비만 기록해요. 자동 인증·송금은 하지 않아요.'), members, amount,
            button('출석 기록', async () => confirm('이 사람의 출석을 기록할까요?', async () => { await send({ msgtype: 'm.notice', body: '출석 기록', [ATTEND]: { id: e.id, member: members.value, at: Date.now() } }, r.id); m.close(); })),
            button('받은 회비 기록', async () => { const n = Number(amount.value); if (!integer(n, 1, 1e8)) throw new Error('금액을 확인해 주세요.'); confirm(`${n.toLocaleString(locale())}원을 받은 기록을 남길까요?`, async () => { await send({ msgtype: 'm.notice', body: '회비 기록', [DUES]: { id: e.id, member: members.value, amount: n, paidAt: Date.now() } }, r.id); m.close(); }); }));
        }));
      }
      if (mayState(r, me, ROOM_EVENT) && (e.by === me || mayState(r, me, HIDDEN))) row.append(button('일정 지우기', async () => confirm('방 사람 모두의 달력에서 지울까요?', async () => { current(); await c.setShared(r, ROOM_EVENT, e.id, null, e.by); row.remove(); })));
      return row;
    }), list.length ? null : h('p', {}, '아직 일정이 없어요.'));
  };
  const album = (source?: Room) => {
    const { c, r: active } = current(), r = source ?? active, name = input('앨범 이름', 'text', 30), files = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, 'aria-label': '앨범 사진 선택' });
    const m = sheet('방 앨범', name, files, h('p', {}, '한 번에 사진 10장까지. 위치 정보는 지워서 올려요.'), button('앨범 올리기', async () => {
      if (!mayState(r, c.session.userId, ALBUM)) throw new Error('앨범을 올릴 방 설정 권한이 필요해요.');
      const chosen = [...(files.files ?? [])]; if (!chosen.length || chosen.length > 10) throw new Error('사진을 1~10장 골라 주세요.');
      const title = safeText(name.value, 30), photos: string[] = [];
      for (const f of chosen) { current(); if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error('사진 파일만 골라 주세요.'); const url = await shrinkKeep(f, 1600); photos.push(await c.upload(jpegBlob(url), 'album.jpg')); }
      current(); await c.setShared(r, ALBUM, txnId(), albumContent(undefined, c.session.userId, title, photos)); m.close();
    }), ...sharedOf(r, ALBUM).flatMap((e) => {
      const a = obj(e.content); if (!text(a.name, 30) || !Array.isArray(a.photos) || a.photos.length > 300 || !a.photos.every(mxc)) return [];
      return [button(`${a.name} · ${a.photos.length}장 보기`, async () => {
        const box = h('div', { class: 'room-plus-album' }); sheet(a.name as string, box);
        for (const url of a.photos as string[]) box.append(button('사진 보기', async () => { const blob = await c.image(url); if (blob.size > 20_000_000) throw new Error('사진이 너무 커요.'); sheet('앨범 사진', h('img', { alt: '앨범 사진', src: await dataUrl(blob) })); }));
      })];
    }));
  };
  const voice = async () => {
    current(); let stream: MediaStream | undefined, recorder: MediaRecorder | undefined, timer: ReturnType<typeof setTimeout> | undefined, aborted = false, chunks: Blob[] = [], size = 0;
    const stopTracks = () => stream?.getTracks().forEach((t) => t.stop());
    const cleanup = () => { aborted = true; if (timer) clearTimeout(timer); if (recorder?.state === 'recording') recorder.stop(); stopTracks(); cleanups.delete(cleanup); };
    cleanups.add(cleanup);
    const status = h('p', { role: 'status' }, '마이크를 준비하고 있어요.');
    const sendButton = button('녹음 끝내고 보내기', async () => { if (recorder?.state === 'recording') recorder.stop(); }); sendButton.disabled = true;
    const m = openModal(h('div', { class: 'sheet room-plus' }, h('h2', {}, '음성 메시지'), h('p', {}, '최대 5분. 닫으면 녹음을 취소해요.'), status, sendButton), { label: '음성 녹음', onClose: cleanup });
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true }); if (aborted || disposed) { stopTracks(); return; }
      const mimeType = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t));
      if (!mimeType) throw new Error('이 기기에서는 음성을 녹음할 수 없어요.');
      recorder = new MediaRecorder(stream, { mimeType }); const start = Date.now();
      recorder.ondataavailable = (e) => { size += e.data.size; if (size > 20_000_000) { toast('음성 파일이 너무 커서 취소했어요.', 'err'); m.close(); } else chunks.push(e.data); };
      recorder.onerror = () => { toast('녹음을 마치지 못했어요.', 'err'); m.close(); };
      recorder.onstop = () => {
        stopTracks(); if (timer) clearTimeout(timer); sendButton.disabled = true;
        if (aborted || disposed) return;
        const blob = new Blob(chunks, { type: mimeType }); chunks = []; status.textContent = tr('음성을 보내고 있어요.');
        void (async () => { const { c } = current(); if (!blob.size) throw new Error('녹음된 소리가 없어요.'); const duration = Math.min(VOICE_MAX_MS, Date.now() - start); const url = await c.upload(blob, mimeType.startsWith('audio/mp4') ? 'voice.m4a' : mimeType.startsWith('audio/ogg') ? 'voice.ogg' : 'voice.webm'); current(); await send(voiceContent(url, duration, blob.size, [], mimeType)); m.close(); })().catch((e: unknown) => { toast(e instanceof Error ? e.message : '음성을 보내지 못했어요.', 'err'); m.close(); });
      };
      recorder.start(1000); sendButton.disabled = false; status.textContent = tr('녹음 중이에요.');
      timer = setTimeout(() => { if (recorder?.state === 'recording') recorder.stop(); }, VOICE_MAX_MS);
    } catch (e) { m.close(); throw e; }
  };
  const locationOnce = async () => {
    if (!opted(current().c.account.get(CONSENT), 'loc')) { toast('위치기반서비스 이용약관에 동의하면 쓸 수 있어요. 아래 선택 동의에서 켜 주세요.'); location.hash = '#/my-info'; return; }
    confirm('현재 위치를 이 방 사람들에게 한 번 보낼까요?', async () => {
      const pos = await new Promise<GeolocationPosition>((yes, no) => navigator.geolocation.getCurrentPosition(yes, no, { enableHighAccuracy: false, timeout: 15000, maximumAge: 0 }));
      current(); await send(locationContent(pos.coords.latitude, pos.coords.longitude, num(pos.coords.accuracy, 0, 1e7) ? pos.coords.accuracy : undefined));
    });
  };
  const saved = () => {
    const { c } = current();
    sheet('내 할 일·책갈피', ...sortTodos(savedTodos(c), Date.now()).map((t) => {
      const row = h('div', { class: 'room-plus-card' }, h('p', {}, t.text), h('a', { href: roomHref(t.roomId) }, '대화방 열기'));
      const b = button(t.done ? '완료 취소' : '완료하기', async () => { await c.setAccount(TODOS, { items: toggleTodo(savedTodos(c), t.id) }); b.textContent = savedTodos(c).find((x) => x.id === t.id)?.done ? tr('완료 취소') : tr('완료하기'); }); row.append(b); return row;
    }), ...savedBookmarks(c).map((b) => h('div', { class: 'room-plus-card' }, h('p', {}, raw(b.preview)), h('a', { href: roomHref(b.roomId) }, '대화방 열기'), button('책갈피 해제', async () => { await c.setAccount(BOOKMARKS, { items: toggleBookmark(savedBookmarks(c), b) }); toast('해제했어요.'); }))), h('p', {}, '메시지 옆 ⋯ → 내 할 일·책갈피에서 추가해요.'));
  };
  const composeMode = (mode: 'urgent' | 'silent' | 'ttl') => {
    const { c, r } = current(), body = h('textarea', { class: 'inp', maxlength: 4000, rows: 4, 'aria-label': '보낼 내용' }); body.value = opts.input.value;
    const title = { urgent: '꼭 확인', silent: '조용히 보내기', ttl: '사라지는 메시지' }[mode];
    const m = sheet(title, body, h('p', {}, mode === 'ttl' ? '보낸 뒤 1분이 지나면, 보낸 사람의 이 방 화면이 열려 있을 때 지워져요. 복사·캡처는 지울 수 없어요.' : mode === 'silent' ? '받는 사람이 조용한 알림 규칙을 켠 기기에서 적용돼요. 다른 기기의 무음까지 보장하지 않아요.' : '방 참여자에게 확인 요청 표시를 보내요.'),
      mode === 'silent' ? button('받은 조용한 메시지는 알림 안 받기', async () => { await c.enableSilentRule(); toast('이 계정의 알림 규칙을 켰어요.'); }) : null,
      button('보내기', async () => {
        current(); const value = body.value.trim(); if (!value || value.length > 4000) throw new Error('내용을 넣어 주세요.');
        let content: Record<string, unknown> = { msgtype: 'm.text', body: value };
        if (mode === 'urgent') content = urgentContent(content, Object.keys(r.members).filter((u) => u !== c.session.userId && r.members[u]?.membership === 'join'));
        if (mode === 'silent') content = silent(content);
        if (mode === 'ttl') content = withTtl(content, 60);
        await send(content);
        m.close();
      }));
  };
  const stickers = async () => {
    const x = await import('./emoticon.ts'), d = await import('./emoticon-data.ts'), at = opts.get();
    if (!disposed && at?.r.encrypted) { x.pickEmoticon(at.c, (s, n) => at.c.event(at.r.id, 'm.room.message', d.emoContent(s, n), txnId()), () => h('div'), undefined, undefined, true); return; } // 비밀 대화: 잠가서 보내고, 무엇을 썼는지 계정에 남기지 않는다
    const { c } = current();
    x.pickEmoticon(c, (s, n) => send(d.emoContent(s, n)), (close) => h('div', { class: 'room-plus-emoji' }, ...[...new Set([...recentEmoji(c), ...EMOJI])].map((emoji) => button(emoji, async () => { await send({ msgtype: 'm.text', body: emoji, [EMOJI_KEY]: true }); close(); await c.setAccount(RECENT_EMOJI, { items: recentStickers(recentEmoji(c), emoji) }); }))), (i, glyph) => send({ msgtype: 'm.text', body: glyph, [EMOJI_KEY]: i }), async (png, size, text) => { const { c: now, r } = current(); await now.sendImage(r.id, png, size, size, txnId(), { [STICKER]: { text: text.slice(0, 20) } }); });
  };
  const open = async () => {
    const { c, r } = current();
    const tile = (em: LucideName, label: string, fn: () => Promise<unknown>) => { const b = button(label, async () => { m.close(); await fn(); }); b.prepend(h('span', {}, lucide(em))); return b; };
    const group = (title: string, ...tiles: (HTMLElement | null)[]) => h('section', { class: 'room-plus-group' }, h('h3', {}, title), h('div', {}, ...tiles));
    const ways = group('보내는 방법', tile('triangle-alert', '꼭 확인', async () => composeMode('urgent')), tile('moon', '조용히 보내기', async () => composeMode('silent')), tile('hourglass', '사라지는 메시지', async () => composeMode('ttl'))), records = group('함께 남기기', tile('notebook-pen', '노트 쓰기', async () => write('노트 쓰기', noteContent)),
      tile('book-open', '노트 모아 보기', async () => sheet('방 노트', ...notesOf(roomEvents(r)).map((e) => h('article', { class: 'room-plus-card' }, h('p', {}, raw(e.content.body as string)))))), tile('images', '방 앨범', async () => album()), tile('calendar-days', '방 일정·모임', async () => plans()), canMeet(c, r) ? tile('calendar-check', '약속 잡기', async () => (await import('./meet.ts')).openMeet(c, r)) : null, tile('bookmark', '내 할 일·책갈피', async () => saved()));
    const canRecord = typeof MediaRecorder !== 'undefined' && 'mediaDevices' in navigator;
    const more = [group('보내기', tile('camera', '한 번만 보기 사진', async () => world.composeOnce(c, r)),
      tile('party-popper', '축하 카드', async () => (await import('./cheer.ts')).writeCard(c, { room: r })), tile('pointer', '콕 찌르기', async () => sheet('누구를 콕 찌를까요?', ...Object.entries(r.members).filter(([u, p]) => u !== c.session.userId && p.membership === 'join').map(([u, p]) => button(p.name.slice(0, 50), async () => { const last = Math.max(lastNudge, ...r.msgs.filter((v) => v.sender === c.session.userId && NUDGE in obj(v.content)).map((v) => v.ts)); await send(nudgeContent(c.session.userId, u, c.me.name.slice(0, 30), p.name.slice(0, 30), '', last)); lastNudge = Date.now(); })))), tile('puzzle', '작은 앱 공유', async () => world.shareMini(c, r))),
      ways, group('라이브', tile('video', '라이브미팅', async () => (await import('./live-ui.ts')).startLive(c, r)), powerOf(r, c.session.userId) >= 50 ? tile('graduation-cap', '라이브 세미나', async () => (await import('./live-ui.ts')).startLive(c, r, 'seminar')) : null, powerOf(r, c.session.userId) >= 50 ? tile('radio', '라이브 방송', async () => (await import('./live-ui.ts')).startLive(c, r, 'broadcast')) : null), records, group('쇼핑·놀이', r.encrypted ? null : tile('calculator', '나누어 내기', async () => (await import('./own-room.ts')).openSplit(c, r)), tile('handshake', '함께 깎기', async () => { const round = input('경매 회차 번호', 'number'), name = input('상품 이름', 'text', 40), at = input('모집 마감 시각', 'datetime-local'); const box = sheet('함께 깎기', round, name, at, h('p', {}, '참여 의사만 모아요. 실제 할인 확정은 매장 확인이 필요해요.'), button('모집하기', async () => { const n = Number(round.value), end = Date.parse(at.value); if (!integer(n, 1, Number.MAX_SAFE_INTEGER) || !num(end, Date.now() + 60000, Date.now() + 14 * 86400000)) throw new Error('회차와 1분 뒤~14일 안 마감을 확인해 주세요.'); const content = togetherStart(n, end, safeText(name.value, 40)); await send({ ...content, body: '🤝 함께 깎기 참여 모집 · 할인은 매장 확인' }); box.close(); })); }), tile('shopping-cart', '공동구매', async () => sheet('공동구매', h('p', {}, '성인 확인을 연결하기 전에는 모집·참여할 수 없어요. 받은 모집 글만 확인할 수 있어요. 결제·수령은 매장에서 해요.'))),
      tile('swords', '게임 대결', async () => openDuel(c, r)), tile('flame', '챌린지 만들기', async () => { const name = input('챌린지 이름', 'text', 30), days = input('기간 (3~30일)', 'number'); days.value = '7'; const box = sheet('챌린지', name, days, h('p', {}, '매일 스스로 인증해요. 돈·포인트·경품은 걸지 않아요.'), button('시작', async () => { const n = Number(days.value); if (!integer(n, 3, 30)) throw new Error('기간은 3~30일이에요.'); await send(challengeStart({ id: txnId(), title: safeText(name.value, 30), days: n, start: Date.now(), goal: 'checkin' })); box.close(); })); }))].filter((x) => x !== null);
    const scored = roomEvents(r).filter((e) => SCORE in e.content && !('duel' in obj(e.content[SCORE])));
    if (scored.length) records.lastElementChild!.append(tile('trophy', '방 순위', async () => sheet('방 순위', h('p', {}, '방에 공유된 점수예요. 보상은 없어요.'), ...[...new Set(scored.map((e) => obj(e.content[SCORE]).game as string))].slice(0, 30).map((game) => h('section', { class: 'room-plus-card' }, h('h3', {}, game), ...roomBoard(scored, game).map((v) => h('p', {}, `${v.rank}위 · ${(r.members[v.user]?.name ?? v.user).slice(0, 50)} · ${v.score}점`)))))));
    if (powerOf(r, c.session.userId) >= 100 && mayState(r, c.session.userId, SLOW)) ways.lastElementChild!.append(tile('turtle', '천천히 모드', async () => sheet('천천히 모드', h('p', {}, '이 앱의 전송 간격을 제한해요. 다른 앱의 전송까지 막지는 못해요.'), ...SLOW_CHOICES.map((seconds) => button(seconds ? `${seconds}초 간격` : '끄기', async () => { current(); await c.setState(r.id, SLOW, { seconds }); toast('전송 간격을 바꿨어요.'); })))));
    const m = menu.openPlusMenu(c, r, { sendFiles: opts.sendFiles, attach: opts.attach, capture: opts.capture, voice: canRecord ? voice : null, place: 'geolocation' in navigator ? locationOnce : null, plan: () => makePlan(false), todo: addMine, text: opts.input.value }, more);
  };
  /** 나만 보는 할 일 하나 */
  const addMine = () => {
    const { c, r } = current(), what = input('할 일', 'text', 100), due = input('언제까지 (없어도 돼요)', 'datetime-local');
    const m = sheet('할 일 더하기', h('label', {}, '할 일', what), h('label', {}, '언제까지 (없어도 돼요)', due), button('저장', async () => {
      if (!what.value.trim()) throw new Error('할 일을 적어 주세요.'); const at = Date.parse(due.value);
      await c.setAccount(TODOS, { items: addTodo(savedTodos(c), r.id, { event_id: `my.${txnId()}`, sender: c.session.userId, type: 'm.room.message', origin_server_ts: Date.now(), content: { msgtype: 'm.text', body: what.value.trim() } }, Number.isFinite(at) ? at : undefined) });
      m.close(); toast('내 할 일에 넣었어요.');
    }));
  };
  const card = (c: MatrixClient, r: Room, m: Msg): HTMLElement | null => {
    if (r.encrypted || m.deleted) return null;
    const extra = polls.pollCard(m) ?? menu.songCard(m); if (extra) return extra;
    if (wire.isOnce(m)) return world.onceCard(c, r, m);
    if (m.content?.msgtype === 'com.kkakkabatalk.mini' || 'com.kkakkabatalk.mini' in (m.content ?? {})) return world.miniCard(r, m);
    const e = asEvent(m), content = e.content;
    if (!validPlus(e)) {
      if ([TOGETHER, GROUPBUY, CHALLENGE, MEETUP, ATTEND, DUES, EMOJI_KEY, SCORE, ROOM_EVENT, ALBUM, NUDGE].some((k) => k in content) || ['m.audio', 'm.location', NOTE].includes(String(content.msgtype))) return h('p', {}, '내용을 확인할 수 없는 메시지예요.');
      const u = obj(content[URGENT]);
      if (Array.isArray(u.targets) && u.targets.length > 0 && u.targets.length <= 50 && u.targets.every(uid)) { const status = urgentStatus(e, new Map(Object.entries(r.reads))); return h('div', { class: 'room-plus-card' }, h('b', {}, '꼭 확인'), h('p', {}, raw(m.body.slice(0, 4000))), h('small', {}, `읽음 ${status.read.length}명 · 아직 ${status.unread.length}명`)); }
      if (content[SILENT] === true || num(content[TTL], 1, 604800)) return h('div', { class: 'room-plus-card' }, h('small', {}, content[SILENT] === true ? '조용히 보낸 메시지' : '사라지는 메시지 · 보낸 사람 화면이 열려 있을 때 삭제'), h('p', {}, raw(m.body.slice(0, 4000))));
      return null;
    }
    const box = h('section', { class: 'room-plus-card' }), evs = roomEvents(r);
    if (ROOM_EVENT in content) { const v = obj(content[ROOM_EVENT]); box.append(h('h3', {}, raw(v.title as string)), h('p', {}, new Date(v.start as number).toLocaleString(locale())), button('방 일정·모임 보기', async () => plans(r))); }
    else if (ALBUM in content) { const v = obj(content[ALBUM]); box.append(h('h3', {}, raw(v.name as string)), h('p', {}, `사진 ${(v.photos as string[]).length}장`), button('앨범 보기', async () => album(r))); }
    else if (content.msgtype === 'm.location') { const loc = readLocation(content)!; box.append(h('p', {}, '보낸 위치'), h('a', { href: `https://map.kakao.com/link/map/${loc.lat},${loc.lon}`, target: '_blank', rel: 'noreferrer noopener' }, '카카오맵에서 보기')); }
    else if (content.msgtype === 'm.audio') {
      const cacheKey = `${r.id}|${m.id}`, old = mediaCache.get(cacheKey); if (old) return old;
      box.append(h('p', {}, '음성 메시지'), button('듣기', async () => {
        const blob = await c.media(content.url as string); if (blob.size > 20_000_000 || !/^audio\/(ogg|webm|mp4|mpeg|wav)(?:;.*)?$/.test(blob.type)) throw new Error('받을 수 없는 음성 파일이에요.');
        const url = URL.createObjectURL(blob), player = h('audio', { controls: true, src: url, 'aria-label': '음성 메시지 재생' }); cleanups.add(() => URL.revokeObjectURL(url));
        box.replaceChildren(h('p', {}, '음성 메시지'), player); void player.play().catch(() => {});
      })); mediaCache.set(cacheKey, box);
    } else if (NUDGE in content) { const v = obj(content[NUDGE]); box.append(h('p', {}, `${(r.members[m.sender]?.name ?? m.sender).slice(0, 50)}님이 ${(r.members[v.to as string]?.name ?? v.to as string).slice(0, 50)}님을 콕 찔렀어요 ${v.tail}`)); }
    else if (SCORE in content && 'duel' in obj(content[SCORE])) return duelCard(c, r, e, evs);
    else if (SCORE in content) { const v = obj(content[SCORE]); box.append(h('p', {}, `${DUELS.find(([g]) => g === v.game)?.[2] ?? v.game} · ${v.score}점 (공유된 점수)`)); }
    else if (content[EMOJI_KEY] === true) box.append(h('p', { class: 'room-plus-big' }, raw(content.body as string)));
    else if (typeof content[EMOJI_KEY] === 'number') { const i = content[EMOJI_KEY] as number; box.append(h('img', { class: 'room-plus-anim', src: `./emoji-anim/${String(i).padStart(2, '0')}.webp`, alt: content.body as string, width: 120, height: 120 })); }
    else if (TOGETHER in content) {
      const value = obj(content[TOGETHER]), state = togetherState(evs, value.roundId as number, Date.now());
      if (value.action !== 'start') return h('p', {}, value.action === 'join' ? '함께 깎기 참여' : '함께 깎기 취소');
      if (!state) return null;
      box.append(h('h3', {}, state.item), h('p', {}, `모인 사람 ${state.count}명 · ${state.count >= 10 ? '3단계' : state.count >= 5 ? '2단계' : state.count >= 3 ? '1단계' : '모집 중'}`), h('p', {}, '실제 할인 확정은 매장 확인이 필요해요.'));
      if (state.open && state.by !== c.session.userId) box.append(button(state.members.includes(c.session.userId) ? '참여 취소' : '함께 모이기', async () => { if (!togetherState(roomEvents(r), value.roundId as number, Date.now())?.open) throw new Error('모집이 끝났어요.'); await send((state.members.includes(c.session.userId) ? togetherLeave : togetherJoin)(value.roundId as number), r.id); }));
      else if (!state.open) box.append(h('small', {}, '모집이 끝났어요.'));
    } else if (GROUPBUY in content) {
      const v = obj(content[GROUPBUY]), g = groupBuyState(evs, v.id as string, Date.now());
      box.append(h('h3', {}, g?.item ?? '공동구매'), h('p', {}, g ? `참여 의사 ${g.people}명 · ${g.closed ? '마감' : '모집 중'}` : '참여 기록'), h('p', {}, '매장 확인 전에는 예약·가격이 확정되지 않아요. 성인 확인 연결 전에는 참여할 수 없어요. 결제·수령은 매장에서 해요.'));
    } else if (CHALLENGE in content) {
      const v = obj(content[CHALLENGE]); if (v.action !== 'start') return h('p', {}, '오늘 챌린지 인증');
      const ch = v as unknown as Challenge, board = challengeBoard(evs, ch);
      box.append(h('h3', {}, raw(ch.title)), h('p', {}, `${ch.days}일 · 돈·포인트·경품 없음`), ...board.slice(0, 100).map((x) => h('p', {}, `${(r.members[x.user]?.name ?? x.user).slice(0, 50)} · ${x.done}일 인증`)));
      const now = Date.now(); if (now >= ch.start && Math.floor((now + 32400000) / 86400000) < Math.floor((ch.start + 32400000) / 86400000) + ch.days) box.append(button('오늘 인증하기', async () => { const at = Date.now(); if (Math.floor((at + 32400000) / 86400000) >= Math.floor((ch.start + 32400000) / 86400000) + ch.days) throw new Error('챌린지가 끝났어요.'); await send(checkIn(ch.id), r.id); }));
    } else box.append(h('p', {}, typeof content.body === 'string' ? raw(content.body.slice(0, 2100)) : '모임 기록'));
    return box;
  };
  const extras = (r: Room): Msg[] => {
    if (r.encrypted) return [];
    const states = [ROOM_EVENT, ALBUM].flatMap((type) => sharedOf(r, type).filter((e) => !('meet' in e.content || 'order' in e.content)).map((e) => ({ ...e, content: { [type]: { ...e.content, id: e.state_key }, body: '방 일정·앨범' } })));
    return [...r.extra, ...states].filter(validPlus).map((e) => ({ id: e.event_id, sender: e.sender, ts: e.origin_server_ts, body: typeof e.content.body === 'string' ? e.content.body.slice(0, 2100) : '방 활동', content: e.content }));
  };
  const messageTools = (c: MatrixClient, r: Room, m: Msg) => sheet('내 할 일·책갈피', button('내 할 일에 추가', async () => { await saveMessage(c, r, m, 'todo'); toast('내 할 일에 넣었어요.'); }), button(savedBookmarks(c).some((b) => b.eventId === m.id) ? '책갈피 해제' : '책갈피', async () => { await saveMessage(c, r, m, 'bookmark'); toast('책갈피를 바꿨어요.'); }));
  const manage = async (c: MatrixClient, r: Room) => {
    if (r.encrypted) return; const { shortId } = await import('./session.ts');
    const box = sheet('채널·참여자 관리', powerOf(r, c.session.userId) >= 100 ? button('역할 이름표', async () => world.editRoles(c, r)) : null, powerOf(r, c.session.userId) >= 100 && r.title && isChat(r) ? button('단톡방 찾기에 보이기·내리기', async () => (await import('../pages/club-find.ts')).openListing(c, r)) : null, ...Object.entries(r.members).filter(([, p]) => /^(join|invite)$/.test(p.membership)).map(([u, p]) => h('section', { class: 'room-plus-card' }, h('p', {}, `${p.name.slice(0, 50)} · ${ROLE_NAME[roleOf(powerOf(r, u))] || '참여자'}`), h('small', {}, raw(`${shortId(u, c.session.userId)} `), p.membership === 'invite' ? '초대받음' : null),
      powerOf(r, c.session.userId) >= 100 && p.membership === 'join' && u !== c.session.userId && can('promote', powerOf(r, c.session.userId), powerOf(r, u)) ? button(powerOf(r, u) >= 50 ? '부방장 해제' : '부방장으로', async () => confirm('이 사람의 방 관리 권한을 바꿀까요?', async () => { await changeMember(c, r, u, 'promote'); toast('권한을 바꿨어요.'); })) : null,
      powerOf(r, c.session.userId) >= 100 && u !== c.session.userId && can('kick', powerOf(r, c.session.userId), powerOf(r, u)) ? button('내보내기', async () => confirm('이 사람을 방에서 내보낼까요? 초대 링크로도 다시 들어오지 못해요. 아래 내보낸 사람에서 풀어 줄 수 있어요.', async () => { await changeMember(c, r, u, 'kick'); box.close(); toast('내보냈어요.'); })) : null)),
      ...(powerOf(r, c.session.userId) >= 100 ? Object.entries(r.members).filter(([, p]) => p.membership === 'ban') : []).map(([u, p], i) => h('section', { class: 'room-plus-card' }, i ? null : h('h3', {}, '내보낸 사람'), h('p', {}, raw(p.name.slice(0, 50))), button('다시 들어올 수 있게', async () => confirm('이 사람이 다시 들어올 수 있게 할까요? 초대하거나 링크를 보내야 들어와요.', async () => { await changeMember(c, r, u, 'unban'); box.close(); toast('풀어 줬어요.'); })))),
      button('새 채널 만들기', async () => { const name = input('채널 이름', 'text', 50); const m = sheet('새 채널', name, h('p', {}, '운영자만 글을 쓰는 새 방을 만들어요.'), button('만들기', async () => { current(); const body = channelRoom(safeText(name.value, 50), c.session.userId); const room = await c.create(body); m.close(); location.hash = roomHref(room); })); }));
  };
  const typing = h('p', { class: 'room-plus-typing', role: 'status', 'aria-live': 'polite' });
  const onInput = () => { const value = opts.get(); if (value && !value.r.encrypted) void value.c.typing(value.r.id, !!opts.input.value.trim()).catch(() => {}); };
  const onBlur = () => { const value = opts.get(); if (value && !value.r.encrypted) void value.c.typing(value.r.id, false).catch(() => {}); };
  opts.input.addEventListener('input', onInput); opts.input.addEventListener('blur', onBlur);
  const refresh = () => {
    const value = opts.get(); if (!value || value.r.encrypted) { typing.textContent = ''; return; }
    const { c, r } = value, t = r.mine.get('m.typing'), ids = Array.isArray(t?.user_ids) && num(t?.at) && Date.now() - t.at < 10000 ? t.user_ids.filter(uid) : [];
    typing.textContent = typingText(ids, c.session.userId, (u) => (r.members[u]?.name ?? u).slice(0, 50));
  };
  const timer = setInterval(() => {
    refresh(); const value = opts.get(); if (!value || document.hidden || expiring || ++ticks % 5) return;
    expiring = true; void Promise.all(twins(value.c.rooms, value.r, value.c.session.userId).map(async (r) => { await expireMessages(value.c, r); await wire.deleteOpened(value.c, r); })).catch(() => {}).finally(() => { expiring = false; });
  }, 1000);
  return { pinDialog: world.pinDialog, open, stickers, card, extras, messageTools, manage, typing, refresh, readOnly, isState: (m: Msg) => ROOM_EVENT in obj(m.content) || ALBUM in obj(m.content), dispose: () => { disposed = true; clearInterval(timer); onBlur(); opts.input.removeEventListener('input', onInput); opts.input.removeEventListener('blur', onBlur); cleanups.forEach((f) => f()); mediaCache.clear(); } };
}
