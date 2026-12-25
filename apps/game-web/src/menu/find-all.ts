/**
 * 앱 전체 찾기의 자료: 친구, 채팅방, 대화, 모임, 게시판 글, 벼룩시장, 스토리, 가게, 쇼핑몰, 게임.
 * 찾는 말은 서버로 보내지 않는다. 이미 이 기기에 있는 것과 공개 목록을 받아 두고 기기 안에서 맞춰 본다.
 */
import { avatar, client, message, roomHref } from '../talk/session.ts';
import { isChat, isSpace, kindOf, roomTitle, stateOf, type MatrixClient, type Room } from '../talk/matrix.ts';
import { blockedOf, friendsOf } from '../talk/friends.ts';
import { roomHidden } from '../talk/list-settings.ts';
import { events, href, ownerOf, record, str } from '../pages/club.ts';
import { ARTICLE } from '../talk/app/blog.ts';
import { STORY } from '../talk/kit/feed.ts';
import { routeOn } from '../ui/features.ts';
import { emoji3d } from '../ui/emoji3d.ts';
import { fmtNum, toast } from '../ui/dom.ts';
import { blockedSearch } from '../talk/app/safety.ts';
import { around, pickBest, type Finder } from './find.ts';

export interface Hit { title: string; sub: string; pic: () => Node; to: string | (() => void) }
export interface HitGroup { name: string; hits: Hit[] }
interface Pub { id: string; name: string; topic: string; face: string; n: number; space: boolean }
interface Shelf { pubs: Pub[]; shops: { id: string; name: string; face: string; text: string; area: string }[]; items: { id: string; name: string; text: string; price: number; shop: string; photo: string }[]; games: { id: string; name: string; desc: string; thumb?: string; tag: string }[] }

/** 공개 목록은 이 화면을 여는 동안 한 번만 받는다. 한 곳이 안 열려도 나머지는 찾는다 */
export async function loadShelf(): Promise<Shelf> {
  const c = client, none = <T>(p: Promise<T[]>) => p.catch((): T[] => []);
  const list = async (space: boolean): Promise<Pub[]> => {
    if (!c) return []; const out: Pub[] = []; let since = '';
    for (let i = 0; i < 3; i++) { // 300곳까지
      const r = record(await c.call('POST', '/publicRooms', { limit: 100, ...(since && { since }), filter: { room_types: [space ? 'm.space' : null] } }));
      for (const x of (Array.isArray(r.chunk) ? r.chunk : []).map(record)) if (str(x.room_id, 401) && str(x.name, 50)) out.push({ id: str(x.room_id, 401), name: str(x.name, 50), topic: str(x.topic, 500), face: str(x.avatar_url, 300), n: Number(x.num_joined_members) || 0, space });
      since = str(r.next_batch, 500); if (!since) break;
    }
    return out;
  };
  const [clubs, chats, shops, items, games] = await Promise.all([none(list(true)), none(list(false)),
    none((async () => { if (!c || !routeOn('#/shops')) return []; const { findShops } = await import('../pages/shops.ts'), out: Shelf['shops'] = []; let since = '';
      for (let i = 0; i < 5; i++) { const r = await findShops(c, '', since); out.push(...r.list.map((v) => ({ id: v.id, name: v.name, face: v.face, area: v.shop.area, text: [v.name, v.shop.area, ...v.shop.goods.filter((g) => g.st !== 'hidden').map((g) => g.name)].join(' ') }))); since = r.next; if (!since) break; }
      return out; })()),
    none((async () => { if (!routeOn('#/mall')) return []; const [{ mall }, { photoSrc }, { priceOf }] = await Promise.all([import('../mall/api.ts'), import('../mall/view.ts'), import('../mall/product.ts')]), f = await mall.front(), names = new Map(f.shops.map((s) => [s.id, s.name]));
      return f.products.filter((p) => p.status === 'open').map((p) => ({ id: p.id, name: p.name, price: priceOf(p, f.now), shop: names.get(p.shopId) ?? '', photo: p.photos[0] ? photoSrc(p.photos[0]) : '', text: [p.name, p.category, ...(p.categoryPath ?? []), names.get(p.shopId) ?? '', ...p.keywords].join(' ') })); })()),
    none(import('../pages/lounge.ts').then((x) => x.ALL.map((g) => ({ id: g.id, name: g.name, desc: g.desc, thumb: g.thumb, tag: g.tag ?? '' }))))]);
  return { pubs: [...clubs, ...chats], shops, items, games };
}

const face = (name: string, url: string | undefined, id: string) => () => avatar(name, url || undefined, id);
const day = (t: number) => new Date(t).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric' });

/** 이 기기에 있는 대화와 글. 숨긴 방, 차단한 사람, 지운 글은 찾지 않는다 */
function mine(c: MatrixClient, f: Finder, q: string): HitGroup[] {
  const me = c.session.userId, blocked = new Set(blockedOf(c)), rooms = [...c.rooms.values()].filter((r) => !r.invite && !roomHidden(c, r)), cut = (t: string) => around(t, q, f.like);
  const names = new Map<string, { name: string; face?: string }>(); for (const r of rooms) for (const [u, m] of Object.entries(r.members)) if (!names.get(u)?.face) names.set(u, { name: m.name, face: m.avatar });
  const people = Object.entries(friendsOf(c).friends).filter(([id, x]) => !x.hidden && !blocked.has(id)).map(([id, x]) => ({ id, name: x.name || names.get(id)?.name || id.slice(1).split(':')[0]!, own: names.get(id)?.name ?? '', face: names.get(id)?.face }));
  const chats = rooms.filter(isChat), title = (r: Room) => roomTitle(r, me);
  const said = chats.flatMap((r) => r.msgs.filter((m) => !m.deleted && !blocked.has(m.sender) && m.body).map((m) => ({ r, m }))).sort((a, b) => b.m.ts - a.m.ts);
  const posts = rooms.filter((r) => ['board', 'market', 'story'].includes(kindOf(r))).flatMap((r) => { const kind = kindOf(r), owner = kind === 'story' ? ownerOf(r) : '';
    return events(r).filter((e) => e.type === 'm.room.message' && !e.redacted && !blocked.has(e.sender) && !record(e.content['m.relates_to']).rel_type && (kind !== 'story' || (e.sender === owner && e.content[STORY]))).map((e) => { const x = record(e.content['com.kkakkabatalk.listing']), a = record(e.content[ARTICLE]), head = str(x.title, 80) || str(a.title, 80), body = str(e.content.body, 4000);
      return { r, kind, id: e.event_id, ts: e.origin_server_ts, who: r.members[e.sender]?.name ?? '', head, body, text: `${head} ${str(x.body, 2000)} ${body}` }; }); }).sort((a, b) => b.ts - a.ts);
  const post = (kind: string) => pickBest(posts.filter((p) => p.kind === kind), f, (p) => p.text).map((p): Hit => ({ title: p.head || cut(p.body), sub: [p.kind === 'story' ? p.who : p.r.title, day(p.ts), p.head ? cut(p.body.replace(p.head, '')) : ''].filter(Boolean).join(' · '), pic: p.kind === 'story' ? face(p.who, p.r.members[ownerOf(p.r)]?.avatar, ownerOf(p.r)) : () => emoji3d(p.kind === 'market' ? '🧺' : '📝', 32), to: p.kind === 'market' ? `#/market-talk/${encodeURIComponent(p.r.id)}` : href(p.kind as 'board' | 'story', p.r.id, p.id) }));
  return [
    { name: '친구', hits: pickBest(people, f, (p) => `${p.name} ${p.own} ${p.id.slice(1).split(':')[0]}`).map((p) => ({ title: p.name, sub: p.own && p.own !== p.name ? p.own : '', pic: face(p.name, p.face, p.id), to: () => void import('../talk/people.ts').then((x) => x.openPerson(c, p.id, p.name, p.face)).catch((e) => toast(message(e), 'err')) })) },
    { name: '채팅방', hits: pickBest(chats, f, (r) => `${title(r)} ${Object.values(r.members).filter((m) => m.membership === 'join').slice(0, 100).map((m) => m.name).join(' ')}`).map((r) => ({ title: title(r), sub: str(stateOf(r, 'm.room.topic').topic, 80), pic: face(title(r), str(stateOf(r, 'm.room.avatar').url, 300), r.id), to: roomHref(r.id) })) },
    { name: '대화 내용', hits: pickBest(said, f, (x) => x.m.body).map(({ r, m }) => ({ title: cut(m.body), sub: `${title(r)} · ${day(m.ts)}`, pic: face(title(r), str(stateOf(r, 'm.room.avatar').url, 300), r.id), to: roomHref(r.id) })) },
    { name: '게시판 글', hits: post('board') }, { name: '벼룩시장', hits: routeOn('#/flea') ? post('market') : [] }, { name: '스토리', hits: post('story') },
  ];
}
export function findAll(f: Finder, q: string, s: Shelf | null): HitGroup[] {
  if (blockedSearch(q)) return [];
  const c = client, me = c ? mine(c, f, q) : [], joined = c ? [...c.rooms.values()].filter((r) => isSpace(r) && !r.invite) : [], ids = new Set([...(c?.rooms.values() ?? [])].filter((r) => !r.invite).map((r) => r.id));
  const clubs: Hit[] = pickBest(joined, f, (r) => `${r.title} ${str(stateOf(r, 'm.room.topic').topic, 500)}`).map((r) => ({ title: r.title || '모임', sub: '참여 중', pic: face(r.title, str(stateOf(r, 'm.room.avatar').url, 300), r.id), to: href('club', r.id) }));
  const open = (space: boolean) => pickBest((s?.pubs ?? []).filter((p) => p.space === space && !ids.has(p.id)), f, (p) => `${p.name} ${p.topic}`).map((p): Hit => ({ title: p.name, sub: [`${p.n}명`, around(p.topic, q, f.like, 50)].filter(Boolean).join(' · '), pic: face(p.name, p.face, p.id), to: () => { if (c) void import('../pages/club-find.ts').then((x) => x.openFind(c, !space, p.name)).catch((e) => toast(message(e), 'err')); } }));
  const by = (n: string) => me.find((g) => g.name === n) ?? { name: n, hits: [] };
  return [
    { name: '게임', hits: pickBest(s?.games ?? [], f, (g) => `${g.name} ${g.desc} ${g.tag}`).map((g) => ({ title: g.name, sub: g.desc, pic: () => g.thumb ? Object.assign(new Image(40, 40), { src: g.thumb, alt: '', loading: 'lazy' }) : emoji3d('🎮', 32), to: `#/g/${encodeURIComponent(g.id)}` })) },
    by('친구'), by('채팅방'), { name: '들어갈 수 있는 단톡방', hits: open(false) }, { name: '모임', hits: [...clubs, ...open(true)] }, by('게시판 글'), by('스토리'),
    { name: '가게', hits: pickBest(s?.shops ?? [], f, (x) => x.text).map((x) => ({ title: x.name, sub: x.area, pic: face(x.name, x.face, x.id), to: `#/shops/${encodeURIComponent(x.id)}` })) },
    { name: '쇼핑 상품', hits: pickBest(s?.items ?? [], f, (x) => x.text).map((x) => ({ title: x.name, sub: `${fmtNum(x.price)}원 · ${x.shop}`, pic: () => x.photo ? Object.assign(new Image(40, 40), { src: x.photo, alt: '', loading: 'lazy' }) : emoji3d('🛍️', 32), to: `#/mall/i/${encodeURIComponent(x.id)}` })) },
    by('벼룩시장'), by('대화 내용'),
  ].filter((g) => g.hits.length);
}
