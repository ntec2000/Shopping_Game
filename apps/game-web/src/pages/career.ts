/** 직함·경력·기술 적기와 보기, 직함과 기술로 사람 찾기(찾기에 나오기를 직접 켠 회원만) */
import { h, raw, set, toast, tr } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { avatar } from '../talk/session.ts';
import { kindOf, KIND, MatrixError, others, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { blockedOf, friendsOf } from '../talk/friends.ts';
import { CHON_PEOPLE } from '../talk/chon.ts';
import { SUBSCRIBE } from '../talk/app/blog.ts';
import { COVER, readCover } from '../talk/app/cover.ts';
import { CAREER, HEAD_MAX, ITEMS_MAX, mutual, PARTS, PERSON, personTopic, readCareer, skillsOf, month, type Career, type Item, type Part } from '../talk/app/career.ts';
import { KitError } from '../talk/kit/errors.ts';
import { action, dialog, field, isAdult, myAge, ownerOf, record, roomId, str } from './club.ts';
import './career.css';

/** 바꾼 뒤 옛 글을 지운다: 방 상태는 바꿔도 옛것이 서버에 남는다 */
export async function put(c: MatrixClient, room: string, type: string, content: object) {
  const old = c.rooms.get(room)?.state.get(`${type}|`)?.event_id; const now = await c.setState(room, type, content) as { event_id?: string } | undefined;
  if (old && now?.event_id && now.event_id !== old) await c.remove(room, old, `cr${Date.now()}${type.length}`).catch(() => {});
}
/* ── 사람 찾기 명함: 나만 있는 공개 방 하나. 있으면 찾기에 나온다 ── */
const cardOf = (c: MatrixClient) => [...c.rooms.values()].find((r) => !r.invite && kindOf(r) === 'person' && ownerOf(r) === c.session.userId);
const list = (c: MatrixClient, id: string, visibility: 'public' | 'private') => c.call('PUT', `/directory/list/room/${encodeURIComponent(id)}`, { visibility });
async function card(c: MatrixClient, on: boolean, v: Career, area: string) {
  const old = cardOf(c), topic = personTopic(v.head, area, v.skills), body = { head: v.head, field: area, skills: v.skills };
  if (!on) { if (!old) return; await list(c, old.id, 'private'); await put(c, old.id, PERSON, {}); await put(c, old.id, 'm.room.topic', { topic: '' }); await c.leave(old.id); return; }
  if (old) {
    if (old.title !== c.me.name) await c.setState(old.id, 'm.room.name', { name: c.me.name });
    if (str(stateOf(old, 'm.room.avatar').url, 300) !== (c.me.avatar ?? '')) await c.setState(old.id, 'm.room.avatar', c.me.avatar ? { url: c.me.avatar } : {});
    await put(c, old.id, PERSON, body); await put(c, old.id, 'm.room.topic', { topic }); return;
  }
  const id = await c.create({ name: c.me.name, topic, preset: 'private_chat', creation_content: { type: PERSON }, initial_state: [{ type: KIND, state_key: '', content: { kind: 'person' } }, { type: PERSON, state_key: '', content: body }, { type: 'm.room.history_visibility', state_key: '', content: { history_visibility: 'world_readable' } }, ...(c.me.avatar ? [{ type: 'm.room.avatar', state_key: '', content: { url: c.me.avatar } }] : [])] });
  try { await list(c, id, 'public'); } catch (e) { await c.leave(id).catch(() => {}); if (e instanceof MatrixError && e.status === 403) throw new KitError('invalid', '톡 서버에서 찾기 목록을 아직 열지 않았어요.'); throw e; }
}
/** 이름·사진·분야를 바꾼 뒤 명함도 맞춘다(찾기를 켠 사람만) */
export const syncCard = async (c: MatrixClient, r: Room, area: string) => { if (cardOf(c)) await card(c, true, readCareer(stateOf(r, CAREER)), area); };

const span = (x: Item) => { const d = (v: string) => v.replace('-', '. '); return !x.from ? d(x.to) : x.k === 'cert' ? d(x.from) : [d(x.from), x.to ? d(x.to) : x.k === 'job' ? tr('지금') : ''].join(' ~ '); };
/** 내 계정 화면에 보이는 경력과 기술. 적은 것이 없으면 내 화면에만 적기 단추가 나온다 */
export function careerView(c: MatrixClient, r: Room, own: boolean): HTMLElement | null {
  const v = readCareer(stateOf(r, CAREER)), parts = (Object.keys(PARTS) as Part[]).filter((k) => v.items.some((x) => x.k === k));
  if (!parts.length && !v.skills.length) return own ? h('button', { type: 'button', class: 'ac-add ac-add--l', onclick: () => editCareer(c, r) }, '경력과 기술 적기') : null;
  return h('details', { class: 'cr' }, h('summary', {}, '경력과 기술', h('small', { class: 'num' }, String(v.items.length + v.skills.length))),
    ...parts.map((k) => h('section', {}, h('h3', {}, PARTS[k]), h('ul', {}, ...v.items.filter((x) => x.k === k).map((x) => h('li', {}, h('b', {}, raw(x.title || x.org)), x.title && x.org ? h('span', {}, raw(x.org)) : null, x.from || x.to ? h('small', { class: 'num' }, raw(span(x))) : null))))),
    v.skills.length ? h('section', {}, h('h3', {}, '보유 기술'), h('div', { class: 'cr-skills' }, ...v.skills.map((s) => h('button', { type: 'button', 'aria-label': tr('{0} 기술이 있는 사람 찾기').replace('{0}', () => s), onclick: () => findPeople(c, s) }, raw(s))))) : null,
    own ? action('경력과 기술 고치기', async () => { editCareer(c, r); }) : null);
}
const ASKS: Record<Part, [title: string, org: string, from: string, to: string]> = { job: ['하는 일', '회사나 가게', '시작한 달', '끝난 달 (비우면 지금까지)'], school: ['전공', '학교', '입학한 달', '졸업한 달'], cert: ['자격증 이름', '발급한 곳', '받은 달', ''] };
export function editCareer(c: MatrixClient, r: Room) {
  const v = readCareer(stateOf(r, CAREER)), head = field('직함', HEAD_MAX), skills = field('보유 기술 (쉼표로 나눠요)', 440, true), rows: { k: Part; el: HTMLElement; get: () => Item }[] = [];
  head.value = v.head; head.placeholder = tr('예: 동네 빵집 사장, 10년 차 제빵사'); skills.value = v.skills.join(', '); skills.rows = 3;
  const boxes = (Object.keys(PARTS) as Part[]).map((k) => {
    const box = h('div', { class: 'cr-rows' }), add = (x?: Item) => {
      if (rows.length >= ITEMS_MAX) { toast('경력, 학력, 자격증은 모두 더해 30개까지 적을 수 있어요.', 'err'); return; }
      const ask = ASKS[k], [title, org, from, to] = ask.map((label, i) => { const el = field(label || '끝', i < 2 ? 60 : 10); if (i > 1) { el.type = 'month'; el.placeholder = '2024-03'; } el.value = x ? [x.title, x.org, x.from, x.to][i]! : ''; return el; }) as [HTMLInputElement, HTMLInputElement, HTMLInputElement, HTMLInputElement];
      const lab = (i: number, el: HTMLElement) => h('label', {}, ask[i]!, el), el = h('div', { class: 'cr-row' }, lab(0, title), lab(1, org), h('div', { class: 'cr-when' }, lab(2, from), ask[3] ? lab(3, to) : null), h('button', { type: 'button', class: 'btn btn--ghost btn--sm', onclick: () => { rows.splice(rows.indexOf(row), 1); el.remove(); } }, '이 칸 빼기'));
      const row = { k, el, get: () => {
        for (const d of [from, to]) if (d.value.trim() && !month(d.value)) throw new KitError('invalid', '날짜는 2024-03처럼 적어 주세요.');
        if (from.value && to.value && month(to.value) < month(from.value)) throw new KitError('invalid', '끝난 달이 시작한 달보다 빨라요.');
        return { k, title: title.value, org: org.value, from: month(from.value), to: month(to.value) }; } };
      rows.push(row); box.append(el); if (!x) title.focus();
    };
    v.items.filter((x) => x.k === k).forEach(add);
    return h('section', { class: 'cr-part' }, h('h3', {}, PARTS[k]), box, h('button', { type: 'button', class: 'btn btn--ghost', onclick: () => add() }, `+ ${tr(PARTS[k])}`));
  });
  const find = h('input', { type: 'checkbox', role: 'switch', checked: !!cardOf(c) }) as HTMLInputElement;
  dialog('경력과 기술', [head, h('p', { class: 'muted' }, '내 스토리를 볼 수 있는 회원에게 보여요. 적고 싶은 것만 적으세요.'), ...boxes, skills,
    h('label', { class: 'ac-flip' }, h('span', {}, h('b', {}, '사람 찾기에 나오기'), h('small', {}, '켜면 모든 회원이 직함, 분야, 기술로 나를 찾을 수 있고 이름과 사진도 보여요. 19세 이상만 켤 수 있어요.')), find)], async () => {
    const next = readCareer({ head: head.value, items: rows.map((x) => x.get()), skills: skillsOf(skills.value) });
    if (find.checked && !cardOf(c)) {
      if (!isAdult(c)) throw new KitError('invalid', myAge(c) === null ? '사람 찾기에 나오려면 내 정보에 생년월일을 먼저 적어 주세요.' : '사람 찾기는 19세 이상만 켤 수 있어요.');
      if (!next.head && !next.skills.length) throw new KitError('required', '직함이나 기술을 하나 이상 적어 주세요.');
    }
    await put(c, r.id, CAREER, next); await card(c, find.checked, next, readCover(stateOf(r, COVER)).field); toast('저장했어요');
  }, '저장');
}

/** 직함·분야·기술로 회원 찾기 */
export function findPeople(c: MatrixClient, first = '') {
  const input = field('직함이나 기술 (예: 제빵, 디자인)', 50), out = h('div', { class: 'cr-found', role: 'status' }), blocked = new Set(blockedOf(c)); input.value = first; let turn = 0;
  const near = new Set([...Object.keys(friendsOf(c).friends), ...Object.keys(record(c.account.get(CHON_PEOPLE)?.people)), ...Object.keys(record(c.account.get(SUBSCRIBE)?.blogs)).flatMap((id) => { const r = c.rooms.get(id); return r ? [ownerOf(r)] : []; })]);
  const rooms = [...c.rooms.values()].filter((r) => !r.invite).map((r) => others(r, c.session.userId));
  const load = async (since = '') => {
    const mine = ++turn, q = input.value.trim(), r = record(await c.call('POST', '/publicRooms', { limit: 20, ...(since && { since }), filter: { room_types: [PERSON], ...(q && { generic_search_term: q }) } }));
    const got = await Promise.all((Array.isArray(r.chunk) ? r.chunk : []).map(record).filter((x) => roomId(str(x.room_id, 401))).map(async (x) => {
      const id = str(x.room_id, 401), e = record(await c.call('GET', `/rooms/${encodeURIComponent(id)}/state/${PERSON}/?format=event`).catch(() => null)), who = str(e.sender, 401), v = readCareer(e.content); // 명함은 주인만 쓸 수 있으므로 쓴 사람이 주인
      return { id, who, v, field: str(record(e.content).field, 20), name: str(x.name, 50) || tr('까까바톡 회원'), face: str(x.avatar_url, 300) || undefined };
    }));
    if (mine !== turn) return; // 그 사이 다시 찾았다
    const people = got.filter((x) => x.who && x.who !== c.session.userId && !blocked.has(x.who)), next = str(r.next_batch, 500);
    if (!since) set(out, people.length || next ? '' : h('p', {}, '찾은 사람이 없어요. 짧은 말로 다시 찾아 보세요.'));
    out.append(...people.map((x) => {
      const is1 = near.has(x.who), n = is1 ? 0 : mutual(x.who, near, rooms);
      return h('article', {}, h('button', { type: 'button', class: 'cr-who', onclick: async () => { m.close(); (await import('../talk/people.ts')).openPerson(c, x.who, x.name, x.face); } }, avatar(x.name, x.face, x.who), h('span', {}, h('b', {}, raw(x.name), is1 || n ? h('i', {}, is1 ? '1촌' : '2촌') : null), x.v.head ? h('span', {}, raw(x.v.head)) : null, n ? h('small', {}, tr('함께 아는 친구 {0}명').replace('{0}', String(n))) : null)),
        x.field || x.v.skills.length ? h('p', { class: 'cr-tags' }, ...[x.field, ...x.v.skills.slice(0, 6)].filter(Boolean).map((s) => h('span', {}, raw(s)))) : null,
        h('div', { class: 'cr-do' }, is1 ? null : action('1촌 신청', async () => { (await import('./story.ts')).askSheet(c, x.who, x.name); }, 'btn--sm'), action('신고', async () => (await import('./club-find.ts')).reportClub(c, x.id, x.name, 'person'), 'btn--ghost btn--sm')));
    }));
    if (next) { const more = action('더 보기', async () => { more.remove(); await load(next); }); out.append(more); }
  };
  const go = action('찾기', () => load(), 'btn--primary'); input.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) go.click(); };
  const m = openModal(h('div', { class: 'club' }, h('h2', {}, '사람 찾기'), h('p', { class: 'muted' }, '찾기에 나오기를 직접 켠 회원만 보여요.'), input, go, out), { label: '사람 찾기' }); go.click();
}
