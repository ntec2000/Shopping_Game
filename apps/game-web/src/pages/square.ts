/** 공개 게시판: 회원 누구나 보고 쓰는 커뮤니티 '까까바톡 광장'. 주소(#square)로 찾고, 없으면 관리자가 만든다 */
import { toast } from '../ui/dom.ts';
import { MatrixError, type MatrixClient } from '../talk/matrix.ts';
import { communitySpace } from '../talk/kit/community.ts';
import { channelMeta, ONBOARD } from '../talk/app/community2.ts';
import { CLUB, readClub } from '../talk/app/club3.ts';
import { addBoard, href } from './club.ts';

const server = (c: MatrixClient) => c.session.userId.split(':').slice(1).join(':');
const alias = (c: MatrixClient) => `#square:${server(c)}`;
const BOARDS: [string, Parameters<typeof channelMeta>[0], string[]?][] = [['자유 게시판', 'text'], ['질문과 답', 'forum', ['질문', '답']], ['정보·후기', 'forum', ['정보', '후기']], ['문의', 'text']];

export async function openSquare(c: MatrixClient) {
  let id: string;
  try { id = (await c.call<{ room_id: string }>('GET', `/directory/room/${encodeURIComponent(alias(c))}`)).room_id; }
  catch (e) { if (e instanceof MatrixError && e.code === 'M_NOT_FOUND') { toast('업데이트 중이에요. 조금 뒤에 다시 이용해 주세요.'); return; } throw e; }
  if (c.rooms.get(id)?.invite !== false) await c.join(id);
  if (c.rooms.get(id)?.mine.get(ONBOARD)?.agreed !== true) await c.setAccount(ONBOARD, { agreed: true }, id); // 가입 규칙이 없는 공개 게시판: 들어오면 바로 쓴다
  location.hash = href('club', id);
}

/** 관리자 화면에서 한 번만 누른다. 이미 있으면 그곳을 연다 */
export async function makeSquare(c: MatrixClient) {
  try { await c.call('GET', `/directory/room/${encodeURIComponent(alias(c))}`); toast('이미 있어요.'); return openSquare(c); }
  catch (e) { if (!(e instanceof MatrixError) || e.code !== 'M_NOT_FOUND') throw e; }
  const me = c.session.userId, setup = communitySpace('까까바톡 광장', me, server(c));
  const state = setup.space.initial_state.map((x) => x.type === 'm.room.join_rules' ? { ...x, content: { join_rule: 'public' } } : x);
  const space = await c.create({ ...setup.space, visibility: 'public', room_alias_name: 'square', initial_state: [...state, { type: CLUB, state_key: '', content: { ...readClub({}), intro: '회원 누구나 보고 쓰는 공개 게시판이에요.' } }] });
  for (const [name, kind, tags] of BOARDS) await addBoard(c, space, name, 'board', channelMeta(kind, 0, tags), true);
  toast('공개 게시판을 만들었어요.'); location.hash = href('club', space);
}
