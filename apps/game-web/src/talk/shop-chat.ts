/**
 * 매장 톡: 손님이 가게마다 따로 여는 문의 방(개인 1:1 방과 섞이지 않는다).
 * 가게 표시는 상대가 진짜 주인일 때만: 톡 가게는 가게 방을 만든 사람(Synapse가 정한 값), 쇼핑몰 가게는 서버가 확인한 판매자.
 * 확인하지 못한 것(연결 끊김)과 맞지 않는 것(가짜)은 따로 보인다.
 */
import { kindOf, SHOPCHAT, stateOf, type MatrixClient, type Room } from './matrix.ts';
import { api, ApiFailure } from '../api/index.ts';
import { tr } from '../ui/dom.ts';

export type Verdict = 'ok' | 'fake' | 'check' | 'off';
/** mall: 운영자가 승인한 쇼핑몰 가게. 톡 가게는 누구나 아무 이름으로 열 수 있어 '연 사람이 맞다'까지만 말한다 */
interface Seen { v: Verdict; name: string; face: string; mall: boolean }
export const isShopChat = (r: Room) => kindOf(r) === 'shopchat';
const str = (v: unknown) => typeof v === 'string' ? v : '';
export const shopIdOf = (r: Room) => str(stateOf(r, SHOPCHAT).shop);
const live = (r: Room) => Object.entries(r.members).filter(([, m]) => m.membership === 'join' || m.membership === 'invite').map(([id]) => id);
/** 문의 방은 손님이 만든다. 그러니 만든 사람이 아닌 쪽이 사장님이다 */
export const ownerSide = (r: Room, me: string) => r.state.get('m.room.create|')?.sender !== me;

async function judge(c: MatrixClient, r: Room): Promise<Seen> {
  const maker = r.state.get('m.room.create|')?.sender ?? '', people = live(r), id = shopIdOf(r), mall = id.startsWith('mall:'), no: Seen = { v: 'fake', name: '', face: '', mall };
  if (people.length !== 2 || !people.includes(maker) || !id) return no; // 셋째 사람이 들어온 방은 가게로 보이지 않는다
  const owner = people.find((u) => u !== maker)!;
  if (mall) {
    // 서버가 방을 열 때 준 서명표가 있어야 확인해 준다. 문의를 끈 뒤에도 하던 방의 상대는 확인된다(새 문의만 막힌다)
    const ticket = str(stateOf(r, SHOPCHAT).ticket); if (!ticket) return no;
    try {
      const x = await api.raw<{ match: boolean; on: boolean; name: string; logo: string }>('POST', `/v1/mall/shops/${encodeURIComponent(id.slice(5))}/talk/check`, { mx: owner, buyer: maker, ticket });
      return { v: !x.match ? 'fake' : x.on ? 'ok' : 'off', name: x.name, face: x.logo, mall };
    } catch (e) { if (e instanceof ApiFailure && e.status === 404) return no; throw e; } // 없는 가게·맞지 않는 표는 가짜로 기억한다
  }
  const shop = await (await import('../pages/shops.ts')).loadShop(c, id);
  return shop && shop.view.owner === owner ? { v: 'ok', name: shop.view.name, face: shop.view.face, mall } : no;
}

const busy = new Set<string>(), RETRY_MS = 5 * 60_000, KEEP_MS = 60 * 60_000;
type Kept = Seen & { until: number };
let kept: Record<string, Kept> | null = null, keptFor = '';
if (typeof window !== 'undefined') window.addEventListener('kkb-talk', () => { kept = null; }); // 로그인·로그아웃 때 다시 읽는다
/** 확인 결과는 기기에 1시간 둔다(승인이 거두어지면 1시간 안에 바뀐다). 로그아웃할 때 지운다 */
const store = (c: MatrixClient) => `kkb-shopchk:${c.session.userId}`;
function keptOf(c: MatrixClient): Record<string, Kept> {
  if (kept && keptFor === c.session.userId) return kept;
  keptFor = c.session.userId;
  try { kept = JSON.parse(localStorage.getItem(store(c)) ?? '{}') as Record<string, Kept>; } catch { kept = {}; }
  const now = Date.now(); for (const [k, v] of Object.entries(kept)) if (!(v.until > now)) delete kept[k];
  return kept;
}
function keep(c: MatrixClient, k: string, v: Kept) { const all = keptOf(c); all[k] = v; try { localStorage.setItem(store(c), JSON.stringify(all)); } catch { /* 저장 못 하면 이번만 */ } }
/** 방·사람·서명표가 같아야 같은 결과(표가 바뀌면 다시 묻는다) */
const keyOf = (r: Room) => `${r.id}|${live(r).sort().join(',')}|${str(stateOf(r, SHOPCHAT).ticket)}`;
const unknown = (): Seen => ({ v: 'check', name: '', face: '', mall: false });

/** 아는 결과만(묻지 않는다) */
export function peek(c: MatrixClient, r: Room): Seen { const x = keptOf(c)[keyOf(r)]; return x && x.until > Date.now() ? x : unknown(); }
/** 방을 그릴 때 부른다. 아직 모르면 '확인하는 중'을 돌려주고, 알게 되면 again()으로 다시 그린다.
 *  연결 끊김·한도 초과는 5분 뒤에만 다시 묻는다(다시 그릴 때마다 묻지 않게) */
export function verdict(c: MatrixClient, r: Room, again: () => void): Seen {
  const k = keyOf(r), had = keptOf(c)[k];
  if (had && had.until > Date.now()) { if (had.v === 'ok') void wearShop(c, r, had); return had; } // 초대를 받기 전에 확인됐어도 들어간 뒤 가게 이름으로
  if (!busy.has(k)) {
    busy.add(k);
    void judge(c, r).then((x) => { keep(c, k, { ...x, until: Date.now() + KEEP_MS }); if (x.v === 'ok') void wearShop(c, r, x); again(); }, () => { keep(c, k, { ...unknown(), until: Date.now() + RETRY_MS }); })
      .finally(() => busy.delete(k));
  }
  return unknown();
}
/** 대화 목록: '매장 톡' 표시는 확인된 방에만(아는 결과로 정한다) */
export const shopVerified = (c: MatrixClient, r: Room) => ['ok', 'off'].includes(peek(c, r).v);
/** 줄이 화면에 보일 때만 묻는다(방이 많아도 한꺼번에 묻지 않게) */
export function watchShop(c: MatrixClient, r: Room, row: Element) {
  if (peek(c, r).v !== 'check' || typeof IntersectionObserver !== 'function') return;
  const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); verdict(c, r, () => c.onChange()); } }); io.observe(row);
}

/** 사장님 쪽: 이 방에서만 내 이름과 사진을 가게 것으로 둔다(다른 방의 내 이름은 그대로). 휴대폰 알림도 방 안 이름을 쓴다.
 *  프로필을 바꾸면 톡 서버가 모든 방에 개인 이름을 다시 적으니, 다를 때마다 다시 맞춘다. 보내는 동안만 막고, 거절되면 5분 쉰다 */
const wearing = new Set<string>(), restUntil = new Map<string, number>();
async function wearShop(c: MatrixClient, r: Room, x: Seen) {
  const me = c.session.userId, m = r.members[me];
  if (!ownerSide(r, me) || m?.membership !== 'join' || !x.name || wearing.has(r.id) || Date.now() < (restUntil.get(r.id) ?? 0) || (m.name === x.name && (m.avatar ?? '') === x.face)) return;
  wearing.add(r.id);
  try { await c.setState(r.id, 'm.room.member', { membership: 'join', displayname: x.name, ...(x.face && { avatar_url: x.face }) }, me); }
  catch { restUntil.set(r.id, Date.now() + 5 * 60_000); }
  finally { wearing.delete(r.id); }
}
/** 프로필을 바꾼 뒤: 확인된 문의 방마다 가게 이름으로 다시 */
export function rewearAll(c: MatrixClient) { for (const r of c.rooms.values()) if (isShopChat(r)) { const x = peek(c, r); if (x.v === 'ok') void wearShop(c, r, x); } }

/** 사장님에게는 '손님 이름 · 가게 이름', 손님에게는 가게 이름 */
export function shopTitle(c: MatrixClient, r: Room): string {
  const maker = r.state.get('m.room.create|')?.sender ?? '';
  return ownerSide(r, c.session.userId) ? `${r.members[maker]?.name ?? maker} · ${r.title}` : r.title;
}

/** 방 위 작은 줄: 손님에게는 가게 확인 상태, 사장님에게는 어느 이름으로 답하는지 */
export function shopLine(c: MatrixClient, r: Room, again: () => void): string {
  const x = verdict(c, r, again), off = tr('지금은 톡 문의를 받지 않아요'), wait = tr('가게 확인하는 중');
  if (ownerSide(r, c.session.userId)) return x.v === 'ok' ? tr('{0}(가게)로 답하고 있어요 · 톡 아이디는 손님이 알 수도 있어요').replace('{0}', x.name) : x.v === 'check' ? wait : x.v === 'off' ? off : tr('가게 확인 안 됨');
  return x.v === 'ok' ? (x.mall ? tr('승인된 가게') : tr('이 가게를 연 사람이 맞아요')) : x.v === 'check' ? wait : x.v === 'off' ? off : tr('가게 확인 안 됨: 가게인 척하는 사람일 수 있어요');
}
