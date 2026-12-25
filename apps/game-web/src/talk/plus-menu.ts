/** 톡 입력창 + 단추: 모든 기능을 작은 칸으로 한 화면에 모은다. 창 안의 기능 단추는 모두 tile()로 만들어 크기와 아이콘이 같다 */
import './plus-menu.css';
import { h, locale, raw, set, toast, tr } from '../ui/dom.ts';
import { lucide, type LucideName } from '../ui/lucide.ts';
import { openModal } from '../ui/modal.ts';
import { SONGS } from '../ui/songs.ts';
import { now, play, stop } from '../ui/music.ts';
import type { MatrixClient, Msg, Room } from './matrix.ts';
import { CONTACT } from './room-more-data.ts';
import { actBtn, txnId } from './session.ts';
import { run, tile, tiles } from './tile.ts';
import { playIcon } from '../ui/alive.ts';
const bytes = (n: number) => n >= 1_048_576 ? `${(n / 1_048_576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`;

export const SONG = 'com.kkakkabatalk.song';
type Go = () => unknown;
interface Row { icon: LucideName; label: string; sub?: string; go: Go }
const row = (x: Row, close: () => void) => { const i = h('span', { class: 'pm-ic' }, lucide(x.icon)); return h('button', { type: 'button', class: 'pm-row', onclick: () => { close(); run(x.go); } }, i, h('span', {}, h('b', {}, x.label), x.sub ? h('small', {}, x.sub) : null)); };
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
    { icon: 'file', label: '파일 고르기', sub: '문서, 음악, 압축 파일까지 모두', go: () => pickFile('', sendFiles) },
    { icon: 'images', label: '앨범에서 고르기', sub: '줄이지 않은 원본으로 보내요', go: () => pickFile('image/*,video/*', sendFiles) },
    { icon: 'scan-text', label: '문서 찍기', sub: '카메라로 찍고 반듯하게 잘라 보내요', go: () => pickFile('image/*', async ([f]) => { const x = await (await import('../ui/photo-edit.ts')).openEdit(f!, '보내기'); if (x) sendFiles([x]); }, 'environment') },
  ], again.length ? h('h3', {}, '최근에 보낸 파일') : null, ...again.map((x) => { const { 'm.relates_to': _, ...content } = x.content as Record<string, unknown>; const b = actBtn('', 'pm-row', async () => { await c.event(r.id, 'm.room.message', content, txnId()); m.close(); });
    const i = h('span', { class: 'pm-ic' }, lucide('file')); b.classList.remove('btn'); set(b, i, h('span', {}, h('b', {}, raw(x.body)), h('small', {}, raw(`${bytes(x.file?.size ?? 0)} · ${new Intl.DateTimeFormat(locale(), { month: 'long', day: 'numeric' }).format(x.ts)}`)))); return b; }));
}
function songs(c: MatrixClient, r: Room) {
  const find = h('input', { class: 'inp', type: 'search', maxlength: 30, placeholder: '노래나 가수 찾기', 'aria-label': '노래나 가수 찾기' }), list = h('ul', { class: 'pm-songs' }), key = (s: string) => s.toLowerCase().replace(/\s/g, '');
  const draw = () => { const q = key(find.value), hit = Object.entries(SONGS).filter(([, x]) => !q || key(x.n + x.by + x.cat + tr(x.cat)).includes(q)).slice(0, 60); set(list, ...hit.map(([id, x]) => h('li', {}, playBtn(id), h('span', {}, h('b', {}, raw(x.n)), h('small', {}, raw(x.by))), actBtn('보내기', 'btn--ghost btn--sm', async () => { await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `🎵 ${x.n} · ${x.by}`, [SONG]: { id } }, txnId()); m.close(); }))), hit.length ? null : h('li', {}, h('p', { class: 'muted' }, '맞는 곡이 없어요.'))); };
  find.oninput = draw; draw();
  const m = openModal(h('section', { class: 'sheet plm' }, h('h2', {}, '음악 보내기'), h('p', { class: 'muted' }, '나눠 들어도 되는 무료 곡이에요. 받은 사람도 대화방에서 바로 들어요.'), find, list), { label: '음악 보내기' });
}
function playBtn(id: string) {
  const b = h('button', { type: 'button', class: 'pm-play', onclick: () => { if (now() === id) stop(); else void play(id).catch(() => toast('이 브라우저에서는 소리를 낼 수 없어요.', 'err')); } });
  const paint = () => { if (b.dataset.on && !b.isConnected) { removeEventListener('kkb-music', paint); return; } b.dataset.on = '1'; const on = now() === id; set(b, playIcon(on, `pm${id}`)); b.setAttribute('aria-label', `${SONGS[id]!.n} ${tr(on ? '멈추기' : '듣기')}`); b.setAttribute('aria-pressed', String(on)); };
  addEventListener('kkb-music', paint); paint(); return b;
}
/** 대화방에 온 노래. 목록에 있는 곡만 튼다 */
export function songCard(m: Msg): HTMLElement | null {
  const id = (m.content?.[SONG] as { id?: unknown } | undefined)?.id; if (m.deleted || typeof id !== 'string' || !Object.hasOwn(SONGS, id)) return null; const x = SONGS[id]!;
  return h('div', { class: 'pm-song' }, playBtn(id), h('span', {}, h('b', {}, raw(x.n)), h('small', {}, raw(x.by))));
}

export interface PlusRun { sendFiles: (f: File[]) => void; attach: () => void; capture: () => void; voice: Go | null; place: Go | null; plan: Go; todo: Go; text: string }
/** more.send: 보내는 방법, more.room: 방에서 함께 하는 것 */
export function openPlusMenu(c: MatrixClient, r: Room, x: PlusRun, more: { send: (HTMLElement | null)[]; room: (HTMLElement | null)[] }) {
  const m = openModal(h('section', { class: 'sheet plm plm--all' }, h('h2', {}, '더하기'), tiles(
    tile('camera', '카메라', () => pickFile('image/*', x.sendFiles, 'environment')), tile('images', '앨범', x.attach), tile('palette', '꾸미기', async () => (await import('../ui/photo-edit.ts')).pickEdit((f) => x.sendFiles([f]), '보내기')),
    tile('file', '파일', () => files(c, r, x.sendFiles)), tile('contact', '연락처', () => choose('연락처', [
      { icon: 'phone', label: '휴대폰 연락처', sub: '주소록에서 여러 명을 골라 보내요', go: async () => (await import('./phone-share.ts')).openPhones(c, r) },
      { icon: 'users', label: '까까바톡 친구', sub: '친구를 여러 명 골라 보내요', go: async () => (await import('./phone-share.ts')).openFriends(c, r) },
      { icon: 'user-round', label: '내 프로필', sub: '받은 사람이 바로 친구로 더할 수 있어요', go: async () => { const name = c.me.name.slice(0, 40) || tr('까까바톡 친구'); await c.event(r.id, 'm.room.message', { msgtype: 'm.text', body: `👤 ${name}`, [CONTACT]: { user_id: c.session.userId, name } }, txnId()); } }])),
    x.place ? tile('map-pin', '위치', x.place) : null, x.voice ? tile('mic', '음성', x.voice) : null, tile('music', '음악', () => songs(c, r)),
    tile('vote', '투표', () => choose('투표', [
      { icon: 'vote', label: '이 방에서 투표', sub: '방 사람만 골라요', go: async () => (await import('./room-tools.ts')).openPoll(c, r.id) },
      { icon: 'list-checks', label: '오픈 투표 만들기', sub: '주소를 받은 회원이 이름 없이 한 표씩', go: async () => (await import('./open-poll.ts')).makePoll(c, r) },
      { icon: 'history', label: '내 오픈 투표', sub: '결과 보기, 끝내기', go: () => { location.hash = '#/poll'; } },
      { icon: 'square-pen', label: '설문 만들기', sub: '여러 질문을 묻고 막대 그래프로 봐요', go: async () => (await import('./open-survey.ts')).makeSurvey(c, r) },
      { icon: 'history', label: '내 설문', sub: '양식 고르기, 결과 보기', go: () => { location.hash = '#/survey'; } }])),
    tile('gift', '선물', async () => (await import('./gift.ts')).openGift(c, r)),
    tile('alarm-clock', '예약', async () => { if (!await c.supportsSchedule()) { toast('예약 메시지는 업데이트 중이에요.'); return; } await (await import('../pages/later.ts')).writeLater(c, { room: r.id, text: x.text }); }),
    tile('calendar-check', '일정·할 일', () => choose('일정과 할 일', [
      { icon: 'calendar-days', label: '일정 더하기', sub: '방 사람 모두의 달력에 보여요', go: x.plan },
      { icon: 'list-checks', label: '할 일 더하기', sub: '나에게만 보여요', go: x.todo }])),
    tile('crop', '대화 캡처', x.capture), ...more.send), h('h3', {}, '함께 하기'), tiles(
    tile('gamepad-2', '미니게임', async () => (await import('./hash.ts')).openHash({ c, r, input: document.querySelector('textarea[aria-label="메시지"]')!, sendFiles: x.sendFiles }, '미니게임')), ...more.room)), { label: '더하기' });
  m.box.addEventListener('click', (e) => { if ((e.target as Element).closest('.pm-tile')) m.close(); }, true); // 고르면 이 창부터 닫는다
  return m;
}
