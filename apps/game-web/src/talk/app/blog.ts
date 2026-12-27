/**
 * 카페·블로그 기능 (우리 디자인·이름으로). kit/community.ts 게시판·kit/feed.ts 스토리 위에 얹는다.
 * 카페: Discourse식 활동량 자동 등업(등급마다 할 수 있는 일), Reddit식 글 종류 게시판, Facebook식 익명 글, Mighty식 강의·행사 묶음
 * 블로그: Medium 읽는 시간·형광펜·박수(50번)·출판물(여러 작가), Substack 구독 메일·짧은 글, Tumblr 퍼 오기·태그 따라가기,
 *        WordPress/Ghost 예약 발행·회원 전용 글, Telegraph 링크 공개 글, 샤오훙수 후기에 매장·상품 연결, Pinterest 사진 보드
 * 돈을 받는 기능은 넣지 않는다: 유료 회원 등급·유료 글·후원은 없음(법적 제외 12-12). "회원 전용"은 가입한 회원에게만 보이는 것뿐.
 */
import { noVideoLines } from './clip-link.ts';
import { kitError } from '../kit/errors.ts';
import { relOf, type TEvent } from '../kit/event.ts';
import { bannedWord, maskPii } from './safety.ts';

const DAY = 86_400_000;
const clean = (s: unknown, max: number) => (typeof s === 'string' ? s.normalize('NFKC').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim() : '').slice(0, max);
const MXC = /^mxc:\/\/[\w.-]+\/[\w-]+$/;

/* ── 활동량 자동 등업 (Discourse 신뢰 등급 · 다음 카페 등업) ── 운영진은 등급 기준을 바꿀 수 있다 */
export const LEVELS = [
  { lv: 0, name: '새내기', need: { days: 0, read: 0, posts: 0, likes: 0 }, can: ['read', 'comment'] },
  { lv: 1, name: '일반', need: { days: 1, read: 20, posts: 1, likes: 0 }, can: ['read', 'comment', 'post', 'photo', 'link'] },
  { lv: 2, name: '정회원', need: { days: 15, read: 100, posts: 10, likes: 10 }, can: ['read', 'comment', 'post', 'photo', 'link', 'poll', 'invite'] },
  { lv: 3, name: '우수회원', need: { days: 50, read: 500, posts: 50, likes: 50 }, can: ['read', 'comment', 'post', 'photo', 'link', 'poll', 'invite', 'tagEdit', 'flagHide'] },
] as const;
export type Ability = (typeof LEVELS)[number]['can'][number];
export interface Activity { days: number; read: number; posts: number; likes: number; sanctioned: boolean }
/** 자동 등업: 기준을 모두 채운 가장 높은 등급. 제재를 받으면 1등급 위로 오르지 않는다. 운영진(50+)이 직접 준 등급이 더 높으면 그것. */
export function levelOf(a: Activity, manual = 0) {
  let lv = 0;
  for (const L of LEVELS) if (a.days >= L.need.days && a.read >= L.need.read && a.posts >= L.need.posts && a.likes >= L.need.likes) lv = L.lv;
  if (a.sanctioned) lv = Math.min(lv, 1);
  const L = LEVELS[Math.max(lv, Math.min(manual, 3))]!;
  const next = LEVELS[L.lv + 1];
  return { lv: L.lv, name: L.name, can: L.can as readonly Ability[], next: next ? { name: next.name, need: next.need } : null };
}
export const canDo = (lv: number, a: Ability) => (LEVELS[Math.max(0, Math.min(lv, 3))]!.can as readonly string[]).includes(a);

/* ── 글 종류 게시판 (Reddit 글 종류·게시판 규칙) ── */
export const POST_KINDS = ['free', 'question', 'review', 'photo', 'notice', 'info'] as const;
export type PostKind = (typeof POST_KINDS)[number];
export interface BoardRule { kinds: PostKind[]; needPhoto: PostKind[]; minLevel: number; rules: string[] }
export const BOARD = 'com.kkakkabatalk.board'; // 게시판 방 상태
export function boardRule(kinds: readonly PostKind[], needPhoto: readonly PostKind[] = ['photo', 'review'], minLevel = 1, rules: readonly string[] = []): BoardRule {
  const k = kinds.filter((x) => POST_KINDS.includes(x));
  if (!k.length) throw kitError('required', '글 종류를 하나 이상 골라 주세요');
  return { kinds: [...new Set(k)], needPhoto: needPhoto.filter((x) => k.includes(x)), minLevel: Math.max(0, Math.min(minLevel, 3)), rules: rules.map((r) => clean(r, 200)).filter(Boolean).slice(0, 10) };
}

/* ── 글쓰기: 종류·제목·본문·사진·태그·익명·회원 전용·예약 발행·후기 연결 ── */
export const ARTICLE = 'com.kkakkabatalk.article';
export interface ArticleIn {
  kind: PostKind; title: string; body: string; photos?: string[]; tags?: string[];
  anonymous?: boolean; membersOnly?: boolean; publishAt?: number;
  review?: { storeId: string; productId?: string; rating: number };
  repost?: { roomId: string; eventId: string; note?: string };
}
export function article(rule: BoardRule, x: ArticleIn, myLevel: number, myPower: number, now = Date.now()) {
  if (!rule.kinds.includes(x.kind)) throw kitError('invalid', '이 게시판에 쓸 수 없는 글 종류예요');
  if (x.kind === 'notice' && myPower < 50) throw kitError('ownerOnly', '공지는 운영진만 쓸 수 있어요');
  if (myLevel < rule.minLevel && myPower < 50) throw kitError('ownerOnly', '등급이 올라가면 글을 쓸 수 있어요');
  const title = clean(x.title, 100), body = clean(x.body, 20_000);
  if (!title || (!body && !x.repost)) throw kitError('required', '제목과 내용을 넣어 주세요');
  const photos = (x.photos ?? []).slice(0, 30);
  if (photos.some((u) => !MXC.test(u))) throw kitError('uploadOnly', '앱에 올린 사진만 넣을 수 있어요');
  if (rule.needPhoto.includes(x.kind) && !photos.length) throw kitError('required', '사진을 한 장 이상 넣어 주세요');
  if (photos.length && !canDo(myLevel, 'photo') && myPower < 50) throw kitError('ownerOnly', '등급이 올라가면 사진을 올릴 수 있어요');
  if (/https?:\/\//i.test(noVideoLines(body)) && !canDo(myLevel, 'link') && myPower < 50) throw kitError('ownerOnly', '등급이 올라가면 링크를 넣을 수 있어요');
  const bad = bannedWord(`${title} ${body}`);
  if (bad) throw kitError('invalid', '쓸 수 없는 말이 있어요');
  if (x.publishAt !== undefined && (x.publishAt < now + 5 * 60_000 || x.publishAt > now + 30 * DAY)) throw kitError('invalid', '예약은 5분 뒤부터 30일 안으로 정해 주세요');
  if (x.review && (!Number.isInteger(x.review.rating) || x.review.rating < 1 || x.review.rating > 5)) throw kitError('invalid', '별점은 1~5예요');
  if (x.review && x.kind !== 'review') throw kitError('invalid', '후기 글에만 매장을 연결할 수 있어요');
  const masked = maskPii(body);
  return {
    msgtype: 'm.text', body: `${title}\n\n${masked.text}`,
    [ARTICLE]: {
      kind: x.kind, title, photos, tags: [...new Set((x.tags ?? []).map((t) => clean(t, 16)).filter(Boolean))].slice(0, 10),
      // 익명: 화면에는 "익명"만. 실제 글쓴이는 서버가 따로 보관해 신고 처리에만 쓴다(Codex). 공지·후기는 익명 불가.
      anonymous: !!x.anonymous && x.kind !== 'notice' && x.kind !== 'review',
      membersOnly: !!x.membersOnly, publishAt: x.publishAt, review: x.review, repost: x.repost ? { ...x.repost, note: clean(x.repost.note, 200) } : undefined,
      readMin: readingMinutes(masked.text), masked: masked.found,
    },
  };
}
/** 예약 글은 publishAt 전에는 글쓴이·운영진에게만 보인다(실제 보내기는 예약 메시지 schedule.ts / 서버 지연 이벤트) */
export const isVisible = (e: TEvent, me: string, myPower: number, isMember: boolean, now: number) => {
  const a = e.content[ARTICLE] as { publishAt?: number; membersOnly?: boolean } | undefined;
  if (!a) return true;
  if (e.sender === me || myPower >= 50) return true;
  if (a.publishAt && now < a.publishAt) return false;
  return !a.membersOnly || isMember;
};
export const shownAuthor = (e: TEvent, names: ReadonlyMap<string, string>) =>
  (e.content[ARTICLE] as { anonymous?: boolean } | undefined)?.anonymous ? '익명' : names.get(e.sender) ?? e.sender;

/* ── 읽는 시간 (Medium): 한국어 분당 500자, 영어 분당 230단어, 사진 1장 10초 ── */
export function readingMinutes(text: string, photos = 0) {
  const han = (text.match(/[\u3131-\u318e\uac00-\ud7a3\u4e00-\u9fff\u3040-\u30ff]/g) ?? []).length;
  const words = text.replace(/[\u3131-\u318e\uac00-\ud7a3\u4e00-\u9fff\u3040-\u30ff]/g, ' ').split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(han / 500 + words / 230 + photos / 6));
}

/* ── 형광펜 (Medium): 글 안 문장 범위에 형광펜. 내 계정 데이터 또는 공개 형광펜(글쓴이가 허용할 때) ── */
export const HIGHLIGHT = 'com.kkakkabatalk.highlight';
export function highlight(postId: string, text: string, start: number, end: number, isPublic = false) {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > text.length || end - start > 500) throw kitError('invalid', '형광펜 범위가 맞지 않아요');
  return { [HIGHLIGHT]: { post: postId, start, end, quote: text.slice(start, end), public: isPublic } };
}
/** 여러 사람이 그은 곳 중 가장 많이 겹친 문장 (Medium "인기 형광펜") */
export function topHighlight(list: readonly { start: number; end: number; quote: string }[]) {
  const c = new Map<string, number>();
  for (const h of list) c.set(`${h.start}:${h.end}`, (c.get(`${h.start}:${h.end}`) ?? 0) + 1);
  let best: { quote: string; count: number } | null = null;
  for (const h of list) { const n = c.get(`${h.start}:${h.end}`)!; if (!best || n > best.count) best = { quote: h.quote, count: n }; }
  return best && best.count >= 2 ? best : null;
}

/* ── 박수 (Medium): 한 사람이 글 하나에 최대 50번. 포인트와 상관없음 ── */
export const CLAP = 'com.kkakkabatalk.clap';
export const CLAP_MAX = 50;
export function clapContent(postId: string, myClapsSoFar: number, add: number) {
  const n = Math.max(0, Math.min(CLAP_MAX - myClapsSoFar, Math.floor(add)));
  if (!n) throw kitError('limit', `한 글에 ${CLAP_MAX}번까지 칠 수 있어요`, { n: CLAP_MAX });
  return { [CLAP]: { post: postId, n } };
}
export function claps(events: readonly TEvent[], postId: string) {
  const per = new Map<string, number>();
  for (const e of events) {
    const c = e.content[CLAP] as { post?: string; n?: number } | undefined;
    if (!c || c.post !== postId || e.redacted || !Number.isInteger(c.n) || c.n! <= 0) continue;
    per.set(e.sender, Math.min(CLAP_MAX, (per.get(e.sender) ?? 0) + c.n!));
  }
  return { total: [...per.values()].reduce((s, n) => s + n, 0), people: per.size, mine: (me: string) => per.get(me) ?? 0 };
}

/* ── 출판물 (Medium): 여러 작가가 함께 쓰는 블로그 묶음. 편집자(50)만 글을 실어 준다 ── */
export const PUBLICATION = 'com.kkakkabatalk.publication';
export function publication(name: string, me: string, writers: readonly string[] = []) {
  const n = clean(name, 40);
  if (!n) throw kitError('required', '이름을 넣어 주세요');
  const w = [...new Set(writers)].filter((x) => x !== me).slice(0, 50);
  return { name: n, power: { users: { [me]: 100, ...Object.fromEntries(w.map((x) => [x, 10])) }, events_default: 50, state_default: 50 }, writers: w };
}
export const submitToPublication = (eventId: string, roomId: string) => ({ msgtype: 'm.notice', body: '📮 출판물에 글을 보냈어요', [PUBLICATION]: { submit: { roomId, eventId } } });

/* ── 구독 메일 (Substack): 블로그 구독자에게 새 글을 메일로. 구독은 동의한 회원만, 메일 끝에 구독 끊기 링크. 실제 발송은 서버(Codex) ── */
export const SUBSCRIBE = 'com.kkakkabatalk.subscribe';
export function subscribeRecord(blogId: string, email: string | null, now = Date.now()) {
  return { blogId, email: email ? email.trim().toLowerCase() : null, consentAt: now, push: true, mail: !!email };
}
export function digestMail(blogName: string, title: string, url: string, unsubscribeUrl: string) {
  if (!/^https:\/\/kkakkaba\.com\//.test(url) || !/^https:\/\/kkakkaba\.com\//.test(unsubscribeUrl)) throw kitError('address', '우리 주소만 쓸 수 있어요');
  return { subject: `[${clean(blogName, 30)}] ${clean(title, 80)}`, text: `${clean(title, 80)}\n${url}\n\n구독 끊기: ${unsubscribeUrl}` };
}

/* ── 짧은 글 피드 (Substack Notes) ── kit/feed.ts shortPost(500자)를 쓴다. 여기서는 블로그 글을 인용하는 짧은 글만 */
export const quoteNote = (text: string, post: { roomId: string; eventId: string; title: string }) => {
  const b = clean(text, 500);
  if (!b) throw kitError('required', '내용을 넣어 주세요');
  return { msgtype: 'm.text', body: `${b}\n\n↪ ${clean(post.title, 60)}`, [ARTICLE]: { kind: 'free', title: '', repost: { roomId: post.roomId, eventId: post.eventId } } };
};

/* ── 퍼 오기 (Tumblr 리블로그): 원글 링크 + 한 줄. 원글이 지워지면 "원글이 지워졌어요". 비밀·회원 전용 글은 못 퍼 옴 ── */
/** 리포스트 표시(공감 이벤트의 키). 반응 수에는 세지 않는다 */
export const REPOST = 'repost';
export interface RepostRef { roomId: string; eventId: string }
/** 이 글이 리포스트면 원글의 자리 */
export function repostOf(e: TEvent): RepostRef | undefined {
  const r = (e.content[ARTICLE] as { repost?: { roomId?: unknown; eventId?: unknown } } | undefined)?.repost;
  return typeof r?.roomId === 'string' && /^![^\s/#?]{1,400}$/.test(r.roomId) && typeof r.eventId === 'string' && /^\$[^\s/#?]{1,511}$/.test(r.eventId) ? { roomId: r.roomId, eventId: r.eventId } : undefined;
}
/** 원글의 자리와 내 한마디만 담는다. 원글 내용은 넣지 않는다(본문의 ↪ 줄은 옛 앱에서 보이는 안내) */
export const repostPost = (note: string, ref: RepostRef, title: string) => { const b = clean(note, 500); return { msgtype: 'm.text', body: `${b ? `${b}\n\n` : ''}↪ ${clean(title, 60) || '리포스트'}`, [ARTICLE]: { kind: 'free', title: '', repost: { roomId: ref.roomId, eventId: ref.eventId, note: b } } }; };
/** 리포스트에 붙인 내 한마디 */
export const repostNote = (body: string) => body.replace(/(?:^|\n\n)↪ [^\n]*$/, '').trim();
/** 옮겨 보여도 되는 글인지. 스토리의 membersOnly는 '까까바톡 회원에게'라는 뜻이라 회원끼리의 리포스트는 막지 않는다 */
export function canShare(e: TEvent, story: boolean) {
  const a = e.content[ARTICLE] as { membersOnly?: boolean; anonymous?: boolean } | undefined;
  return !e.redacted && !a?.anonymous && (story || !a?.membersOnly) && e.content['com.kkakkabatalk.no_forward'] !== true;
}
export function canRepost(e: TEvent) {
  const a = e.content[ARTICLE] as { membersOnly?: boolean; anonymous?: boolean } | undefined;
  return !e.redacted && !a?.membersOnly && !a?.anonymous && e.content['com.kkakkabatalk.no_forward'] !== true;
}
export function repostChain(start: TEvent, lookup: (roomId: string, eventId: string) => TEvent | undefined, maxDepth = 10) {
  const chain: { event?: TEvent; gone: boolean }[] = [];
  let cur: TEvent | undefined = start;
  const seen = new Set<string>();
  while (cur && chain.length < maxDepth) {
    const r = (cur.content[ARTICLE] as { repost?: { roomId: string; eventId: string } } | undefined)?.repost;
    if (!r || seen.has(r.eventId)) break;
    seen.add(r.eventId);
    const next = lookup(r.roomId, r.eventId);
    chain.push({ event: next, gone: !next || !!next.redacted });
    cur = next && !next.redacted ? next : undefined;
  }
  return chain;
}

/* ── 태그 따라가기 (Tumblr): 내 계정 데이터에 따라가는 태그 30개. 피드에서 그 태그 글을 모은다 ── */
export const FOLLOW_TAGS = 'com.kkakkabatalk.follow_tags';
export function followTag(list: readonly string[] | undefined, tag: string) {
  const t = clean(tag, 16).replace(/^#/, '');
  if (!t) throw kitError('required', '태그를 넣어 주세요');
  const s = new Set(list ?? []);
  if (s.has(t)) s.delete(t); else { if (s.size >= 30) throw kitError('limit', '태그는 30개까지 따라갈 수 있어요', { n: 30 }); s.add(t); }
  return [...s];
}
export const taggedFeed = (events: readonly TEvent[], follow: readonly string[]) => {
  const f = new Set(follow);
  return events.filter((e) => !e.redacted && [(e.content[ARTICLE] as { tags?: unknown } | undefined)?.tags].flat().some((t) => f.has(t as string)))
    .sort((a, b) => b.origin_server_ts - a.origin_server_ts);
};

/* ── 링크 공개 글 (Telegraph·Notion): 로그인 없이 링크로 읽는 글. 주소는 추측 못하게 무작위 22자, 언제든 끄기 ── */
export function publicLink(id: string, on: boolean) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(id)) throw kitError('invalid', '주소가 맞지 않아요');
  return on ? `https://kkakkaba.com/talk/p/${id}` : null;
}
export const newPublicId = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/* ── 후기에 매장·상품 연결 (샤오훙수): 매장 도장이 있는 사람만, 상품은 그 매장 상품만. 포인트 없음 ── */
export function reviewLink(storeId: string, productId: string | undefined, myStampStores: readonly string[], storeProducts: readonly string[]) {
  if (!myStampStores.includes(storeId)) throw kitError('ownerOnly', '방문 도장을 받은 매장만 후기를 쓸 수 있어요');
  if (productId && !storeProducts.includes(productId)) throw kitError('invalid', '그 매장 상품이 아니에요');
  return { storeId, productId, card: `https://kkakkaba.com/reward/#/stores?store=${encodeURIComponent(storeId)}` };
}
export function storeReviews(events: readonly TEvent[], storeId: string) {
  const list = events.filter((e) => !e.redacted && (e.content[ARTICLE] as { review?: { storeId: string } } | undefined)?.review?.storeId === storeId);
  const rates = list.map((e) => (e.content[ARTICLE] as { review: { rating: number } }).review.rating);
  return { count: list.length, avg: rates.length ? Math.round((rates.reduce((s, n) => s + n, 0) / rates.length) * 10) / 10 : 0, latest: list.slice(-10).reverse() };
}

/* ── 사진 보드 (Pinterest): 사진을 보드로 모으고 함께 꾸밀 사람을 부른다. 보드당 500장, 함께 꾸미기 20명 ── */
export const PIN_BOARD = 'com.kkakkabatalk.pinboard';
export interface PinBoard { name: string; pins: { url: string; from?: string; note?: string }[]; editors: string[]; secret: boolean }
export function pinTo(b: PinBoard, me: string, owner: string, url: string, from?: string, note = ''): PinBoard {
  if (me !== owner && !b.editors.includes(me)) throw kitError('ownerOnly', '함께 꾸미는 사람만 넣을 수 있어요');
  if (!MXC.test(url)) throw kitError('uploadOnly', '앱에 올린 사진만 넣을 수 있어요');
  if (b.pins.length >= 500) throw kitError('limit', '보드에 500장까지예요', { n: 500 });
  if (b.pins.some((p) => p.url === url)) return b;
  return { ...b, pins: [...b.pins, { url, from, note: clean(note, 100) }] };
}
export function inviteEditors(b: PinBoard, ids: readonly string[], me: string, owner: string): PinBoard {
  if (me !== owner) throw kitError('ownerOnly', '보드 주인만 부를 수 있어요');
  const e = [...new Set([...b.editors, ...ids])].filter((x) => x !== owner);
  if (e.length > 20) throw kitError('limit', '함께 꾸미기는 20명까지예요', { n: 20 });
  return { ...b, editors: e };
}

/* ── 강의·행사 묶음 (Mighty·Circle): 커뮤니티 안 강의(차례가 있는 글 묶음)와 진도. 유료 강의는 없음 ── */
export interface Course { id: string; title: string; lessons: string[] } // lessons = 글 eventId 순서
export function courseProgress(c: Course, done: readonly string[]) {
  const d = new Set(done), n = c.lessons.filter((l) => d.has(l)).length;
  return { done: n, total: c.lessons.length, pct: c.lessons.length ? Math.round((n / c.lessons.length) * 100) : 0, next: c.lessons.find((l) => !d.has(l)) ?? null };
}

/* 글 목록에서 댓글 수 (블로그 글마다 댓글 방 = m.thread) */
export const commentCount = (events: readonly TEvent[], postId: string) =>
  events.filter((e) => !e.redacted && relOf(e).rel_type === 'm.thread' && relOf(e).event_id === postId).length;
