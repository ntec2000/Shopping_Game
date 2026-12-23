/**
 * 매장 톡: 손님이 가게마다 따로 여는 문의 방(개인 1:1 방과 섞이지 않는다).
 * 가게 표시는 상대가 진짜 주인일 때만: 톡 가게는 가게 방을 만든 사람(Synapse가 정한 값), 쇼핑몰 가게는 서버가 확인한 판매자.
 * 확인하지 못한 것(연결 끊김)과 맞지 않는 것(가짜)은 따로 보인다.
 */
import { kindOf, SHOPCHAT, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { api } from '../api/index.ts';
import { tr } from '../ui/dom.ts';

export type Verdict = 'ok' | 'fake' | 'check' | 'off';
interface Seen { v: Verdict; name: string; face: string }
export const isShopChat = (r: Room) => kindOf(r) === 'shopchat';
export const shopIdOf = (r: Room) => { const v = stateOf(r, SHOPCHAT).shop; return typeof v === 'string' ? v : ''; };
const live = (r: Room) => Object.entries(r.members).filter(([, m]) => m.membership === 'join' || m.membership === 'invite').map(([id]) => id);
/** 문의 방은 손님이 만든다. 그러니 만든 사람이 아닌 쪽이 사장님이다 */
export const ownerSide = (r: Room, me: string) => r.state.get('m.room.create|')?.sender !== me;

async function judge(c: MatrixClient, r: Room): Promise<Seen> {
  const maker = r.state.get('m.room.create|')?.sender ?? '', people = live(r), id = shopIdOf(r), no: Seen = { v: 'fake', name: '', face: '' };
  if (people.length !== 2 || !people.includes(maker) || !id) return no; // 셋째 사람이 들어온 방은 가게로 보이지 않는다
  const owner = people.find((u) => u !== maker)!;
  if (id.startsWith('mall:')) {
    // 판매자가 '톡 문의 받기'를 끈 뒤에도 하던 방의 상대가 맞는지는 확인한다(새 문의만 막힌다)
    const x = await api.raw<{ match: boolean; on: boolean; name: string; logo: string }>('POST', `/v1/mall/shops/${encodeURIComponent(id.slice(5))}/talk/check`, { mx: owner });
    return { v: !x.match ? 'fake' : x.on ? 'ok' : 'off', name: x.name, face: x.logo };
  }
  const shop = await (await import('../pages/shops.ts')).loadShop(c, id);
  return shop && shop.view.owner === owner ? { v: 'ok', name: shop.view.name, face: shop.view.face } : no;
}

const known = new Map<string, Seen>(), busy = new Set<string>();
/** 방을 그릴 때 부른다. 아직 모르면 '확인하는 중'을 돌려주고, 알게 되면 again()으로 다시 그린다 */
export function verdict(c: MatrixClient, r: Room, again: () => void): Seen {
  const k = `${r.id}|${live(r).sort().join(',')}`, had = known.get(k);
  if (had && had.v !== 'check') return had;
  if (!busy.has(k)) {
    busy.add(k);
    void judge(c, r).then((x) => { known.set(k, x); if (x.v === 'ok') void wearShop(c, r, x); again(); }, () => { known.set(k, { v: 'check', name: '', face: '' }); })
      .finally(() => busy.delete(k));
  }
  return had ?? { v: 'check', name: '', face: '' };
}

/** 사장님 쪽: 이 방에서만 내 이름과 사진을 가게 것으로 둔다(다른 방의 내 이름은 그대로). 휴대폰 알림도 방 안 이름을 쓴다 */
const worn = new Set<string>();
async function wearShop(c: MatrixClient, r: Room, x: Seen) {
  const me = c.session.userId, m = r.members[me];
  if (!ownerSide(r, me) || m?.membership !== 'join' || !x.name || worn.has(r.id) || (m.name === x.name && (m.avatar ?? '') === x.face)) return;
  worn.add(r.id);
  await c.setState(r.id, 'm.room.member', { membership: 'join', displayname: x.name, ...(x.face && { avatar_url: x.face }) }, me).catch(() => worn.delete(r.id));
}

/** 사장님에게는 '손님 이름 · 가게 이름', 손님에게는 가게 이름 */
export function shopTitle(c: MatrixClient, r: Room): string {
  const maker = r.state.get('m.room.create|')?.sender ?? '';
  return ownerSide(r, c.session.userId) ? `${r.members[maker]?.name ?? maker} · ${r.title}` : r.title;
}

/** 방 위 작은 줄: 손님에게는 가게 확인 상태, 사장님에게는 어느 이름으로 답하는지 */
export function shopLine(c: MatrixClient, r: Room, again: () => void): string {
  const x = verdict(c, r, again), off = tr('지금은 톡 문의를 받지 않아요'), wait = tr('가게 확인하는 중');
  if (ownerSide(r, c.session.userId)) return x.v === 'ok' ? tr('{0}(가게)로 답하고 있어요 · 톡 아이디는 손님이 알 수도 있어요').replace('{0}', x.name) : x.v === 'check' ? wait : x.v === 'off' ? off : tr('가게 확인 안 됨');
  return x.v === 'ok' ? tr('가게 확인됨') : x.v === 'check' ? wait : x.v === 'off' ? off : tr('가게 확인 안 됨: 가게인 척하는 사람일 수 있어요');
}
