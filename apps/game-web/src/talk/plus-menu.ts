/** 톡 입력창 + 단추: 사진 세 칸과 보내기 목록. 자주 쓰지 않는 것은 아래 '더 많은 기능'에 둔다 */
import './plus-menu.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { SONGS } from '../ui/songs.ts';
import { now, play, stop } from '../ui/music.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { CONTACT } from './room-more-data.ts';
import { actBtn, message, txnId } from './session.ts';
const bytes = (n: number) => n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`;

export const SONG = 'com.kkakkabatalk.song';
type Go = () => unknown;
interface Row { icon: LucideName; hue: number; sat?: number; label: string; sub?: string; go: Go }
const run = (go: Go) => void Promise.resolve().then(go).catch((e: unknown) => toast(message(e), 'err'));
const row = (x: Row, close: () => void) => { const i = h('span', { class: 'pm-ic' }, lucide(x.icon)); i.style.setProperty('--h', String(x.hue)); if (x.sat) i.style.setProperty('--sat', `${x.sat}%`); return h('button', { type: 'button', class: 'pm-row', onclick: () => { close(); run(x.go); } }, i, h('span', {}, h('b', {}, x.label), x.sub ? h('small', {}, x.sub) : null)); };
const rows = (list: (Row | null)[], close: () => void) => h('div', { class: 'pm-rows' }, ...list.filter((x) => x !== null).map((x) => row(x, close)));
/** 몇 가지 가운데 하나를 고르는 작은 창 */
export function choose(title: string, list: (Row | null)[], ...rest: (Node | null)[]) { const m = openModal(h('section', { class: 'sheet plm' }, h('h2', {}, title), rows(list, () => m.close()), ...rest), { label: title }); return m; }
const pickFile = (accept: string, use: (f: File[]) => unknown, capture = '') => { const i = h('input', { type: 'file', accept, hidden: true, multiple: !capture }); if (capture) i.setAttribute('capture', capture); i.onchange = () => { const f = [...i.files ?? []]; i.remove(); if (f.length) run(() => use(f)); }; document.body.append(i); i.click(); };

/** 내가 보낸 파일을 새것부터. 비밀 대화의 파일은 넣지 않는다 */
export function sentFiles(rooms: Iterable<Room>, me: string, max = 10): Msg[] {
  const seen = new Set<string>(); return [...rooms].filter((r) => !r.encrypted).flatMap((r) => r.msgs).filter((m) => m.sender === me && !m.deleted && m.content?.msgtype === 'm.file' && typeof m.content.url === 'string').sort((a, b) => b.ts - a.ts).filter((m) => !seen.has(m.body) && seen.add(m.body)).slice(0, max);
}
function files(c: MatrixClient, r: Room, sendFiles: (f: File[]) => void) {
  const again = sentFiles(c.rooms.values(), c.session.userId), m = choose('파일', [
    { icon: 'file', hue: 215, label: '파일 고르기', sat: 12, sub: '문서, 음악, 압축 파일까지 모두', go: () => pickFile('', sendFiles) },
    { icon: 'images', hue: 150, label: '앨범에서 고르기', sub: '줄이지 않은 원본으로 보내요', go: () => pickFile('image/*,video/*', sendFiles) },
    { icon: 'scan-text', hue: 265, label: '문서 찍기', sub: '카메라로 찍고 반듯하게 잘라 보내요', go: () => pickFile('image/*', async ([f]) => { const x = await (await import('../ui/photo-edit.ts')).openEdit(f!, '보내기'); if (x) sendFiles([x]); }, 'environment') },
  ], again.length ? h('h3', {}, '최근에 보낸 파일') : null, ...again.map((x) => { const { 'm.relates_to': _, ...content } = x.content as Record<string, unknown>; const b = actBtn('', 'pm-row', async () => { await c.event(r.id, 'm.room.message', content, txnId()); m.close(); });
    const i = h('span', { class: 'pm-ic' }, lucide('file')); i.style.setProperty('--h', '215'); b.classList.remove('btn'); set(b, i, h('span', {}, h('b', {}, raw(x.body)), h('small', {}, raw(`${bytes(x.file?.size ?? 0)} · ${new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric' }).format(x.ts)}`)))); return b; }));
}
function songs(c: MatrixClient, r: Room) {
  const find = h('input', { class: 'inp', type: 'search', maxlength: 30, placeholder: '노래나 가수 찾기', 'aria-label': '노래나 가수 찾기' }), list = h('ul', { class: 'pm-songs' }), key = (s: string) => s.toLowerCase().replace(/\s/g, '');
  const draw = () => { const q = key(find.value), hit = Object.entries(SONGS).filter(([, x]) => !q || key(x.n + x.by + x.cat + tr(x.cat)).includes(q)).slice(0, 60); set(list, ...hit.map(([id, x]) => h('li', {}, playBtn(id), h('span', {}, h('b', {}, raw(x.n)), h('small', {}, raw(x.by))), actBtn('보내기', 'btn--ghost btn--sm', async () => { await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `🎵 ${x.n} · ${x.by}`, [SONG]: { id } }, txnId()); m.close(); }))), hit.length ? null : h('li', {}, h('p', { class: 'muted' }, '맞는 곡이 없어요.'))); };
  find.oninput = draw; draw();
  const m = openModal(h('section', { class: 'sheet plm' }, h('h2', {}, '음악 보내기'), h('p', { class: 'muted' }, '나눠 들어도 되는 무료 곡이에요. 받은 사람도 대화방에서 바로 들어요.'), find, list), { label: '음악 보내기' });
}
function playBtn(id: string) {
  const b = h('button', { type: 'button', class: 'pm-play', onclick: () => { if (now() === id) stop(); else void play(id).catch(() => toast('이 브라우저에서는 소리를 낼 수 없어요.', 'err')); } });
  const paint = () => { if (b.dataset.on && !b.isConnected) { removeEventListener('kkb-music', paint); return; } b.dataset.on = '1'; const on = now() === id; b.textContent = on ? '■' : '▶'; b.setAttribute('aria-label', `${SONGS[id]!.n} ${tr(on ? '멈추기' : '듣기')}`); b.setAttribute('aria-pressed', String(on)); };
  addEventListener('kkb-music', paint); paint(); return b;
}
/** 대화방에 온 노래. 목록에 있는 곡만 튼다 */
export function songCard(m: Msg): HTMLElement | null {
  const id = (m.content?.[SONG] as { id?: unknown } | undefined)?.id; if (m.deleted || typeof id !== 'string' || !Object.hasOwn(SONGS, id)) return null; const x = SONGS[id]!;
  return h('div', { class: 'pm-song' }, playBtn(id), h('span', {}, h('b', {}, raw(x.n)), h('small', {}, raw(x.by))));
}

export interface PlusRun { sendFiles: (f: File[]) => void; attach: () => void; capture: () => void; voice: Go | null; place: Go | null; plan: Go; todo: Go; text: string }
export function openPlusMenu(c: MatrixClient, r: Room, x: PlusRun, more: HTMLElement[]) {
  const close = () => m.close(), big = (icon: LucideName, label: string, go: Go) => h('button', { type: 'button', onclick: () => { close(); run(go); } }, lucide(icon), h('span', {}, label));
  const rest = h('div', { class: 'room-plus room-plus-menu', hidden: true }, ...more), open = h('button', { type: 'button', class: 'pm-more', 'aria-expanded': 'false', onclick: () => { rest.hidden = !rest.hidden; open.setAttribute('aria-expanded', String(!rest.hidden)); if (!rest.hidden) rest.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }, h('span', {}, h('b', {}, '더 많은 기능'), h('small', {}, '노트, 앨범, 챌린지, 라이브, 나누어 내기')), lucide('chevron-down'));
  const m = openModal(h('section', { class: 'sheet plm' }, h('h2', {}, '보내기'),
    h('div', { class: 'pm-big' }, big('camera', '카메라', () => pickFile('image/*', x.sendFiles, 'environment')), big('images', '앨범', x.attach), big('palette', '꾸며 보내기', async () => (await import('../ui/photo-edit.ts')).pickEdit((f) => x.sendFiles([f]), '보내기'))),
    rows([
      { icon: 'file', hue: 215, label: '파일', sat: 12, go: () => files(c, r, x.sendFiles) },
      { icon: 'gift', hue: 350, label: '선물 보내기', go: async () => (await import('./gift.ts')).openGift(c, r) },
    ], close), rows([
      x.place ? { icon: 'map-pin', hue: 205, label: '위치', go: x.place } : null,
      { icon: 'music', hue: 150, label: '음악', go: () => songs(c, r) },
      { icon: 'gamepad-2', hue: 15, label: '미니게임', go: async () => (await import('./hash.ts')).openHash({ c, r, input: document.querySelector('textarea[aria-label="메시지"]')!, sendFiles: x.sendFiles }, '미니게임') },
      { icon: 'vote', hue: 265, label: '투표', go: () => choose('투표', [
        { icon: 'vote', hue: 265, label: '이 방에서 투표', sub: '방 사람만 골라요', go: async () => (await import('./room-tools.ts')).openPoll(c, r.id) },
        { icon: 'list-checks', hue: 150, label: '오픈 투표 만들기', sub: '주소를 받은 회원이 이름 없이 한 표씩', go: async () => (await import('./open-poll.ts')).makePoll(c, r) },
        { icon: 'history', hue: 215, label: '내 오픈 투표', sub: '결과 보기, 끝내기', go: () => { location.hash = '#/poll'; } }]) },
    ], close), rows([
      { icon: 'contact', hue: 150, label: '연락처', go: () => choose('연락처', [
        { icon: 'user-round', hue: 205, label: '내 프로필 보내기', sub: '받은 사람이 바로 친구로 더할 수 있어요', go: async () => { const name = c.me.name.slice(0, 40) || tr('까까바톡 친구'); await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `👤 ${name} (${c.session.userId})`, [CONTACT]: { user_id: c.session.userId, name } }, txnId()); } },
        { icon: 'contact', hue: 150, label: '친구 연락처 보내기', sub: '고른 친구 한 명만 보내요', go: async () => (await import('./room-more.ts')).openContactShare(c, r.id) }]) },
      x.voice ? { icon: 'mic', hue: 350, label: '음성 메모', go: x.voice } : null,
      { icon: 'alarm-clock', hue: 265, label: '예약 메시지', go: async () => { if (!await c.supportsSchedule()) { toast('예약 메시지는 업데이트 중이에요.'); return; } await (await import('../pages/later.ts')).writeLater(c, { room: r.id, text: x.text }); } },
      { icon: 'crop', hue: 215, label: '대화 캡처', sat: 12, go: x.capture },
      { icon: 'calendar-check', hue: 205, label: '일정과 할 일', go: () => choose('일정과 할 일', [
        { icon: 'calendar-days', hue: 205, label: '일정 더하기', sub: '방 사람 모두의 달력에 보여요', go: x.plan },
        { icon: 'list-checks', hue: 150, label: '할 일 더하기', sub: '나에게만 보여요', go: x.todo }]) },
    ], close), open, rest), { label: '보내기' });
  return m;
}
