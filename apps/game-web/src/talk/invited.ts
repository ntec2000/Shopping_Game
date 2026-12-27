/** 초대로 이어진 사람: 이 기능을 넣은 날부터 초대로 가입하면 서로 저절로 친구가 된다. 그 전의 초대는 추천 친구 맨 위에 둔다 */
import { takeAdd } from '../ui/access-gate.ts';
import { toast, tr } from '../ui/dom.ts';
import { befriend, blockedOf, friendsOf } from './friends.ts';
import type { MatrixClient } from './matrix.ts';

const AUTO_SINCE = Date.UTC(2026, 11, 22) / 1000;
let at = 0, me = '';
export let invited: { id: string; why: string }[] = [];

/** 앱이 열려 있는 동안 5분마다(화면을 옮길 때) 서버에 묻는다. 새로 친구가 되면 true */
export async function syncInvites(c: MatrixClient, force = false): Promise<boolean> {
  if (!force && me === c.session.userId && Date.now() - at < 300000) return false;
  at = Date.now(); me = c.session.userId;
  const link = takeAdd(), from = link ? await import('./nick.ts').then((x) => x.findId(c, link)).catch(() => null) : null; // 친구가 보낸 링크로 가입했다: 그 친구를 추가한다(링크에는 정한 아이디가 들어 있다)
  if (from && from !== me && !friendsOf(c).friends[from] && !blockedOf(c).includes(from)) await befriend(c, from).then(() => toast('링크를 보낸 친구를 친구로 추가했어요.'), () => {});
  const people = await import('./invite.ts').then((x) => x.joinedPeople(c)).catch(() => []);
  const d = friendsOf(c), no = new Set(blockedOf(c)), added: string[] = [];
  for (const p of people) {
    if (d.friends[p.id] || no.has(p.id) || p.at < AUTO_SINCE || d.gone?.[p.id]) continue;
    try { await befriend(c, p.id, typeof p.name === 'string' ? p.name : undefined); added.push(p.id); } catch { /* 다음에 다시 */ }
  }
  invited = people.filter((p) => p.at < AUTO_SINCE).map((p) => ({ id: p.id, why: p.how === 'mine' ? '내 초대로 가입했어요' : '나를 초대한 분이에요' }));
  if (added.length) toast(tr('초대로 이어진 {0}명과 친구가 됐어요.').replace('{0}', String(added.length)));
  return added.length > 0;
}
