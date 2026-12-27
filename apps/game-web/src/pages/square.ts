/** 공개 게시판: 회원 누구나 보고 쓰는 커뮤니티 '까까바톡 광장'. 주소(#square)로 찾고, 없으면 관리자가 만든다 */
import { h, toast } from '../ui/dom.ts';
import { talkPage } from '../talk/session.ts';
import { kindOf, MatrixError, type MatrixClient } from '../talk/matrix.ts';
import { communitySpace } from '../talk/kit/community.ts';
import { channelMeta, MEMBER_CARD, ONBOARD, SAFE_EVENTS } from '../talk/app/community2.ts';
import { deskInfo } from '../talk/desk.ts';
import { CLUB, readClub } from '../talk/app/club3.ts';
import { addBoard, href } from './club.ts';

const server = (c: MatrixClient) => c.session.userId.split(':').slice(1).join(':');
const alias = (c: MatrixClient) => `#square:${server(c)}`;
const BOARDS: [string, Parameters<typeof channelMeta>[0], string[]?][] = [['자유 게시판', 'text'], ['질문과 답', 'forum', ['질문', '답']], ['정보·후기', 'forum', ['정보', '후기']], ['문의', 'text']];

/** 홈·메뉴의 '벼룩시장': 광장에 들어가 광장의 장터로 바로 간다. 장터가 아직 없으면 알려 준다 */
export async function openFlea(c: MatrixClient) {
  const id = (await deskInfo(true)).square; if (!id) { toast('광장 벼룩시장은 업데이트 중이에요. 지금은 모임 장터를 이용해 주세요.'); location.replace('#/market-talk'); return; } // replace: 뒤로 가기가 이 화면에 다시 걸리지 않게
  if (c.rooms.get(id)?.invite !== false) await c.join(id);
  const kids = [...(c.rooms.get(id)?.state.keys() ?? [])].filter((k) => k.startsWith('m.space.child|')).map((k) => k.slice(14));
  for (const k of kids) { const r = c.rooms.get(k); if (r && kindOf(r) === 'market') { if (r.invite !== false) await c.join(k).catch(() => {}); location.replace(`#/market-talk/${encodeURIComponent(k)}`); return; } }
  for (const k of kids) if (!c.rooms.get(k)) { await c.join(k).catch(() => {}); const r = c.rooms.get(k); if (r && kindOf(r) === 'market') { location.replace(`#/market-talk/${encodeURIComponent(k)}`); return; } }
  toast('광장 벼룩시장은 업데이트 중이에요. 지금은 모임 장터를 이용해 주세요.'); location.replace('#/market-talk');
}
export function fleaPage() {
  let started = false;
  return talkPage('벼룩시장', (c) => { if (!started) { started = true; void openFlea(c).catch(() => { toast('벼룩시장을 열지 못했어요. 다시 시도해 주세요.', 'err'); location.replace('#/market-talk'); }); } return [h('p', { class: 'bd-empty' }, '벼룩시장으로 가는 중이에요…')]; });
}
export async function openSquare(c: MatrixClient) {
  const id = (await deskInfo(true)).square; // 주소(#square)는 누구나 먼저 만들 수 있어 믿지 않는다. 관리자가 서버에 알린 방만 연다
  if (!id) { toast('업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.'); return; }
  if (c.rooms.get(id)?.invite !== false) await c.join(id);
  if (c.rooms.get(id)?.mine.get(ONBOARD)?.agreed !== true) await c.setAccount(ONBOARD, { agreed: true }, id); // 가입 규칙이 없는 공개 게시판: 들어오면 바로 쓴다
  location.hash = href('club', id);
}

/** 관리자 화면에서 한 번만 누른다. 만든 방 id를 돌려주고, 부른 쪽이 서버(my-admin square)에 알린다 */
export async function makeSquare(c: MatrixClient): Promise<string | null> {
  const desk = await deskInfo(true);
  if (!desk.at) { toast('잠시 후 다시 시도해 주세요.'); return null; } // 서버 답이 없으면 광장을 또 만들지 않는다
  if (desk.square) { toast('이미 있어요.'); await openSquare(c); return null; }
  let taken = false;
  try { await c.call('GET', `/directory/room/${encodeURIComponent(alias(c))}`); taken = true; }
  catch (e) { if (!(e instanceof MatrixError) || e.code !== 'M_NOT_FOUND') throw e; }
  const me = c.session.userId, setup = communitySpace('까까바톡 광장', me, server(c)), pl = setup.space.power_level_content_override;
  const state = setup.space.initial_state.map((x) => x.type === 'm.room.join_rules' ? { ...x, content: { join_rule: 'public' } } : x);
  const space = await c.create({ ...setup.space, visibility: 'public', ...(taken ? {} : { room_alias_name: 'square' }), power_level_content_override: { ...pl, events: { ...SAFE_EVENTS, [MEMBER_CARD]: 0 } }, initial_state: [...state, { type: CLUB, state_key: '', content: { ...readClub({}), intro: '회원 누구나 보고 쓰는 공개 게시판이에요.' } }] });
  for (const [name, kind, tags] of BOARDS) await addBoard(c, space, name, 'board', channelMeta(kind, 0, tags), true);
  await addBoard(c, space, '벼룩시장', 'market', channelMeta('market', 0), true);
  return space;
}
