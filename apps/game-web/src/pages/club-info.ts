/** 모임 만들기와 정보 고치기: 주제, 소개, 동네, 나이, 정원, 사진, 가입 방식, 초대 링크·QR */
import { h, raw, toast } from '../ui/dom.ts';
import { openModal } from '../ui/modal.ts';
import { qrImg } from '../ui/qr.ts';
import { shrinkKeep } from '../ui/image.ts';
import { jpegBlob } from '../talk/session.ts';
import { stateOf, MatrixError, type MatrixClient, type Room } from '../talk/matrix.ts';
import { communitySpace } from '../talk/kit/community.ts';
import { KitError } from '../talk/kit/errors.ts';
import { CHANNEL, channelMeta, JOIN_ANSWER, MEMBER_CARD, officialName, ONBOARD, onboardSetup, SAFE_EVENTS, type ChannelKind } from '../talk/app/community2.ts';
import { CLUB, clubInfo, listText, readClub, TOPICS, type ClubInfo } from '../talk/app/club3.ts';
import { action, addBoard, dialog, field, href, myAge, safeText, strings } from './club.ts';

/** 모임 종류마다 처음 만들어 주는 게시판 */
const SHAPES: { name: string; boards: [ChannelKind, string, string[]?][] }[] = [
  { name: '친목 모임', boards: [['text', '자유 게시판'], ['notice', '공지'], ['market', '나눔 장터']] },
  { name: '동네 이웃', boards: [['forum', '동네생활', ['동네 질문', '맛집', '분실·실종', '병원·약국', '동네 사건', '행사', '안전 알림', '일상']], ['notice', '공지'], ['market', '동네 장터']] },
  { name: '운동', boards: [['forum', '운동 기록', ['인증', '질문', '대회']], ['notice', '공지']] },
  { name: '공부', boards: [['forum', '공부 기록', ['인증', '질문', '자료']], ['notice', '공지']] },
  { name: '가족', boards: [['text', '우리 가족 소식']] },
  { name: '팬 모임', boards: [['forum', '팬 게시판', ['소식', '사진', '후기']], ['notice', '공지'], ['market', '교환 장터']] },
  { name: '학교·반', boards: [['text', '반 게시판'], ['notice', '알림장']] },
];
const AGES = [['0,0', '나이 제한 없음'], ['14,18', '14~18세'], ['19,0', '19세 이상'], ['19,39', '19~39세'], ['30,59', '30~59세'], ['50,0', '50세 이상']] as const;
const digits = (s: string) => /^\d{0,4}$/.test(s.trim()) ? Number(s || 0) : NaN;
export const ageLabel = (i: ClubInfo) => !i.ageMin && !i.ageMax ? '' : i.ageMin && i.ageMax ? `${i.ageMin}~${i.ageMax}세` : i.ageMin ? `${i.ageMin}세 이상` : `${i.ageMax}세 이하`;

export function infoFields(old: ClubInfo) {
  const topic = h('select', { 'aria-label': '모임 주제' }, ...TOPICS.map((t) => h('option', { value: t }, t))), intro = field('모임 소개 (무엇을, 언제, 어디서 하나요?)', 300, true), area = field('활동하는 동네 (예: 강남구 역삼동)', 40);
  const age = h('select', { 'aria-label': '가입 나이' }, ...AGES.map(([v, l]) => h('option', { value: v }, l))), cap = field('최대 인원 (비우면 제한 없음)', 4), photo = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', 'aria-label': '대표 사진' });
  const now = `${old.ageMin},${old.ageMax}`; if (!AGES.some(([v]) => v === now)) age.append(h('option', { value: now }, ageLabel(old)));
  topic.value = old.topic || '동네친구'; intro.value = old.intro; intro.rows = 3; area.value = old.area; age.value = now; cap.value = old.cap ? String(old.cap) : ''; cap.inputMode = 'numeric';
  return { list: [h('label', {}, '주제', topic), intro, area, h('label', {}, '나이', age), cap, h('label', {}, '사진', photo)],
    read: () => { const [ageMin = 0, ageMax = 0] = age.value.split(',').map(Number); return clubInfo({ ...old, topic: topic.value, intro: intro.value, area: area.value, ageMin, ageMax, cap: digits(cap.value) }); },
    photo: async () => { const f = photo.files?.[0]; if (!f) return null; try { return jpegBlob(await shrinkKeep(f)); } catch { throw new KitError('invalid', '15MB 이하 JPG·PNG·WEBP 사진을 골라 주세요.'); } } };
}
export async function makeClub(c: MatrixClient) {
  const me = c.session.userId, name = field('모임 이름', 50), shape = h('select', { 'aria-label': '처음 만들 게시판' }, ...SHAPES.map((x, i) => h('option', { value: i }, x.name)));
  const form = infoFields(readClub({})), join = h('select', { 'aria-label': '가입 방식' }, h('option', { value: 'knock' }, '신청을 받고 운영진이 승인'), h('option', { value: 'invite' }, '초대받은 사람만'));
  const rules = field('규칙 (한 줄에 하나)', 2000, true), questions = field('가입 질문 (최대 3줄)', 300, true); rules.rows = 3; questions.rows = 2;
  dialog('모임 만들기', [name, ...form.list, h('label', {}, '게시판', shape), h('label', {}, '가입', join), h('details', { class: 'pc-more' }, h('summary', {}, '규칙과 가입 질문 (선택)'), rules, questions), h('p', { class: 'muted' }, '나이는 프로필에 적은 생년월일로 확인해요. 본인 인증은 아니에요.')], async () => {
    const info = form.read(), age = myAge(c); for (const t of [name.value, rules.value, questions.value]) if (t.trim()) safeText(EMPTY, me, t); if (officialName(name.value)) throw new KitError('invalid', '공식 광장과 헷갈리는 이름은 쓸 수 없어요.');
    if (info.ageMin >= 19 && (age === null || age < 19)) throw new KitError('ownerOnly', '19세 이상 모임은 생년월일을 적은 19세 이상 회원만 만들 수 있어요.');
    const photo = await form.photo(), setup = communitySpace(name.value, me, me.split(':').slice(1).join(':')), onboarding = onboardSetup(rules.value.split('\n'), questions.value.split('\n'), []);
    const avatar = photo ? [{ type: 'm.room.avatar', state_key: '', content: { url: await c.upload(photo, 'club.jpg') } }] : [];
    const request = { ...setup.space, initial_state: [...setup.space.initial_state, ...avatar, { type: ONBOARD, state_key: '', content: onboarding }, { type: CLUB, state_key: '', content: info }], power_level_content_override: { ...setup.space.power_level_content_override, events: { ...SAFE_EVENTS, [MEMBER_CARD]: 0, [JOIN_ANSWER]: 0 } } };
    const invited = { ...request, initial_state: request.initial_state.map((x) => x.type === 'm.room.join_rules' ? { ...x, content: { join_rule: 'invite' } } : x) };
    let space: string;
    try { space = await c.create(join.value === 'invite' ? invited : request); }
    catch (e) {
      if (join.value === 'invite' || !(e instanceof MatrixError) || !['M_UNSUPPORTED_ROOM_VERSION', 'M_INVALID_PARAM'].includes(e.code)) throw e;
      space = await c.create(invited); toast('이 서버에서는 초대로만 가입할 수 있어요.');
    }
    location.hash = href('club', space);
    for (const [kind, label, tags] of (SHAPES[Number(shape.value) || 0] ?? SHAPES[0]!).boards) await addBoard(c, space, label, kind === 'market' ? 'market' : 'board', channelMeta(kind, 0, tags));
  }, '모임 만들기');
}
const EMPTY: Room = { id: '', title: '', members: {}, msgs: [], encrypted: false, invite: false, unread: 0, reads: {}, prev: '', pinned: [], state: new Map(), extra: [], mine: new Map() } as unknown as Room; // 아직 없는 모임의 글자를 검사할 때만 쓴다

export async function editClub(c: MatrixClient, r: Room) {
  const form = infoFields(readClub(stateOf(r, CLUB))), welcome = field('새 회원에게 보일 환영 인사 (선택)', 200), spots = field('자주 모이는 곳 (한 줄에 하나, 10곳까지)', 620, true), old = readClub(stateOf(r, CLUB)); welcome.value = old.welcome; spots.value = old.spots.join('\n'); spots.rows = 3;
  const name = field('모임 이름', 50); name.value = r.title;
  dialog('모임 정보', [name, ...form.list, welcome, spots], async () => {
    const info = clubInfo({ ...form.read(), welcome: welcome.value, spots: spots.value.split('\n') }), title = safeText(r, c.session.userId, name.value).trim(); if (officialName(title) && !officialName(r.title)) throw new KitError('invalid', '공식 광장과 헷갈리는 이름은 쓸 수 없어요.'); if (!title) throw new KitError('required', '이름을 넣어 주세요.');
    const photo = await form.photo(); if (photo) await c.setState(r.id, 'm.room.avatar', { url: await c.upload(photo, 'club.jpg') });
    await c.setState(r.id, CLUB, info); if (stateOf(r, 'm.room.topic').topic) await c.setState(r.id, 'm.room.topic', { topic: listText(info) }); if (title !== r.title) await c.setState(r.id, 'm.room.name', { name: title }); toast('저장했어요.');
  });
}
/** 게시판마다 글을 나누는 대표 태그 */
export async function editTags(c: MatrixClient, boards: readonly Room[]) {
  const list = boards.filter((b) => stateOf(b, CHANNEL).kind !== 'notice'); if (!list.length) throw new KitError('required', '게시판을 먼저 만들어 주세요.');
  const inputs = list.map((b) => { const el = field('태그 (쉼표로 구분, 20개까지)', 300); el.value = strings(stateOf(b, CHANNEL).tags, 20).join(', '); return { b, el }; });
  dialog('대표 태그', inputs.map(({ b, el }) => h('label', { class: 'pt-q' }, raw(b.title), el)), async () => {
    for (const { b, el } of inputs) { const tags = el.value.split(',').map((x) => x.trim()).filter(Boolean), min = stateOf(b, CHANNEL).minRole; await c.setState(b.id, CHANNEL, channelMeta(tags.length ? 'forum' : 'text', typeof min === 'number' ? min : 0, tags)); } toast('저장했어요.');
  });
}
export const clubLink = (id: string) => `${location.origin}${location.pathname}${href('club', id)}`;
/** 링크를 연 사람은 가입 신청 화면을 본다. 링크만으로 글이 보이지는 않는다 */
export const inviteLink = (r: Room) => [qrImg(clubLink(r.id), '모임 초대 QR 코드'),
  action('초대 링크 복사', async () => { await navigator.clipboard.writeText(clubLink(r.id)); toast('링크를 복사했어요.'); }),
  ...(typeof navigator.share === 'function' ? [action('링크 보내기', async () => { try { await navigator.share({ title: r.title, url: clubLink(r.id) }); } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) throw e; } })] : []),
  h('p', {}, stateOf(r, 'm.room.join_rules').join_rule === 'knock' ? '링크를 열고 가입을 신청하면 운영진이 받아 줘요.' : '초대받은 사람만 들어오는 모임이에요. 운영진이 아래에서 초대해 주세요.')];
export const openInvite = (r: Room) => { openModal(h('div', { class: 'club' }, h('h2', {}, '초대'), ...inviteLink(r)), { label: '초대' }); };
