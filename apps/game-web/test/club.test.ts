import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes, registerHooks } from 'node:module';
import { MatrixClient, stateOf, isChat, applySync, type Room, type SyncRes } from '../src/talk/matrix.ts';
import { fakeMatrix, listen } from './fake-matrix.ts';
import { communitySpace, postContent, commentContent, board } from '../src/talk/kit/community.ts';
import { storyRoom, guestbookRoom, storyPost, shortPost, feed } from '../src/talk/kit/feed.ts';
import { ONBOARD, onboardSetup, joinAnswer, MEMBER_CARD, memberCard, findMembers, votes, sortHot, withTags, activityScore, autoBadges, autoMod } from '../src/talk/app/community2.ts';
import { article, boardRule, levelOf, canDo, claps, clapContent, CLAP, SUBSCRIBE, subscribeRecord, canRepost, quoteNote, reviewLink } from '../src/talk/app/blog.ts';
import { newListing, priceLabel, setStatus, offerContent, offerReply, OFFER } from '../src/talk/app/market.ts';
import { allowed, maskPii, bannedWord } from '../src/talk/app/safety.ts';
import type { TEvent } from '../src/talk/kit/event.ts';

const ME = '@minsu:kkakkabatalk.test', YOU = '@jiyu:kkakkabatalk.test', KIND = 'com.kkakkabatalk.kind';
const kind = (value: string) => ({ type: KIND, state_key: '', content: { kind: value } });
const evs = (r: Room): TEvent[] => [...r.msgs.map((m) => ({ event_id: m.id, sender: m.sender, origin_server_ts: m.ts, type: 'm.room.message', content: m.content ?? {}, redacted: m.deleted })), ...r.extra];
const until = async (ok: () => boolean) => { for (let i = 0; i < 200; i++) { if (ok()) return; await new Promise((r) => setTimeout(r, 20)); } assert.fail('왕복 응답 시간 초과'); };
async function pair(run: (a: MatrixClient, b: MatrixClient, base: string) => Promise<void>) {
  const server = fakeMatrix(), base = await listen(server), clients: MatrixClient[] = [];
  try {
    for (const name of ['minsu', 'jiyu']) { const c = new MatrixClient(await MatrixClient.login(name, 'test', base), base); clients.push(c); void c.start(); await until(() => c.ready); }
    await run(clients[0]!, clients[1]!, base);
  } finally { clients.forEach((c) => c.stop()); server.closeAllConnections(); server.close(); }
}
async function accept(a: MatrixClient, b: MatrixClient, id: string) {
  await until(() => b.rooms.get(id)?.invite === true); await b.join(id);
  await until(() => b.rooms.get(id)?.invite === false && a.rooms.get(id)?.members[YOU]?.membership === 'join');
}

test('커뮤니티 왕복: 공간·게시판 연결, 초대·규칙 동의·회원 소개', async () => pair(async (a, b) => {
  const setup = communitySpace('동네 카페', ME, 'kkakkabatalk.test'), onboarding = onboardSetup(['서로 존중해요'], ['관심사는?'], ['책']);
  const space = await a.create({ ...setup.space, initial_state: [...setup.space.initial_state, { type: ONBOARD, state_key: '', content: onboarding }], power_level_content_override: { ...setup.space.power_level_content_override, events: { [ONBOARD]: 0, [MEMBER_CARD]: 0 } } });
  const boardId = await a.create({ name: '게시판', preset: 'private_chat', initial_state: [kind('board')] });
  await a.setState(space, 'm.space.child', setup.child(boardId, 'board').content, boardId);
  await assert.rejects(b.join(space), /./, '초대 없는 가입은 거절');
  await a.invite(space, YOU); await a.invite(boardId, YOU);
  await until(() => b.rooms.get(space)?.invite === true);
  assert.throws(() => joinAnswer(onboarding, false, ['책'], []));
  const answer = joinAnswer(onboarding, true, ['010-1234-5678 책'], ['책']);
  assert.ok(!answer.reason.includes('1234'));
  await accept(a, b, space); await accept(a, b, boardId);
  await b.event(space, ONBOARD, answer, 'onboard');
  await b.event(space, MEMBER_CARD, memberCard('책을 좋아해요', ['책'], true), 'member');
  await until(() => a.rooms.get(space)!.extra.length === 2);
  assert.equal(stateOf(b.rooms.get(space)!, 'm.space.child', boardId).order, 'board');
  assert.equal(isChat(b.rooms.get(boardId)!), false);
  const card = a.rooms.get(space)!.extra.find((e) => e.type === MEMBER_CARD)!;
  assert.equal(findMembers([{ ...memberCard(String(card.content.intro), ['책'], true), user: card.sender }], { text: '책' }).length, 1);
  await assert.rejects(b.setState(space, 'm.space.child', { via: ['x'] }, '!bad:x'));
}));

test('게시판 왕복: 사진·긴 글·댓글·추천·박수·공지·권한·삭제·과거 글', async () => pair(async (a, b) => {
  const id = await a.create({ name: '게시판', invite: [YOU], initial_state: [kind('board')], power_level_content_override: { users: { [ME]: 100 }, state_default: 50, redact: 50 } });
  await accept(a, b, id);
  const url = await a.upload(new Blob(['test image'], { type: 'image/jpeg' }), 'photo.jpg');
  const content = withTags({ ...postContent('사진 소식', '본문'), ...article(boardRule(['free'], [], 0), { kind: 'free', title: '사진 소식', body: '가'.repeat(6000), photos: [url] }, 3, 100) }, ['동네'], ['동네']);
  await a.event(id, 'm.room.message', content, 'post'); await until(() => b.rooms.get(id)!.msgs.length === 1);
  const post = b.rooms.get(id)!.msgs[0]!.id;
  assert.equal((await b.image(url)).size, 10);
  await b.event(id, 'm.room.message', commentContent(post, '반가워요'), 'comment');
  await b.event(id, 'm.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: post, key: '▲' } }, 'vote');
  await b.event(id, CLAP, clapContent(post, 0, 1), 'clap');
  await until(() => a.rooms.get(id)!.extra.length === 2 && a.rooms.get(id)!.msgs.length === 2);
  assert.equal(board(evs(a.rooms.get(id)!))[0]!.comments, 1);
  assert.equal(sortHot(board(evs(a.rooms.get(id)!)), votes(evs(a.rooms.get(id)!)))[0]!.id, post);
  assert.equal(activityScore(evs(a.rooms.get(id)!), ME), 1);
  assert.equal(claps(evs(a.rooms.get(id)!), post).total, 1);
  await assert.rejects(b.setPinned(id, { pinned: [post] })); await assert.rejects(b.remove(id, post, 'bad-delete'));
  await a.setPinned(id, { pinned: [post] }); await until(() => b.rooms.get(id)!.pinned.includes(post));
  const comment = a.rooms.get(id)!.msgs.find((m) => m.sender === YOU)!;
  await a.remove(id, comment.id, 'admin-delete'); await until(() => b.rooms.get(id)!.msgs.find((m) => m.id === comment.id)?.deleted === true);
  await a.remove(id, post, 'owner-delete'); await until(() => b.rooms.get(id)!.msgs[0]!.deleted === true);
  assert.equal(board(evs(b.rooms.get(id)!)).length, 0);
  for (let i = 0; i < 55; i++) await a.event(id, 'm.room.message', postContent(`글 ${i}`, '본문'), `older-${i}`);
  await until(() => b.rooms.get(id)!.msgs.length === 57);
  const fresh = new MatrixClient(a.session, (a as unknown as { base: string }).base);
  try { void fresh.start(); await until(() => fresh.ready); const r = fresh.rooms.get(id)!; assert.ok(r.prev); await fresh.older(r); assert.ok(r.msgs.length > 50); } finally { fresh.stop(); }
}));

test('스토리·방명록 왕복: 초대, 글 종류, 읽기 권한, 구독, 인용', async () => pair(async (a, b) => {
  const req = storyRoom(ME, [YOU]);
  const id = await a.create({ ...req, initial_state: [...req.initial_state, kind('story')], power_level_content_override: { ...req.power_level_content_override, events: { 'm.reaction': 0, [CLAP]: 0 } } });
  const guest = await a.create({ ...guestbookRoom(ME, [YOU]), initial_state: [kind('guestbook')] });
  await a.setState(id, 'com.kkakkabatalk.guestbook', { roomId: guest });
  await accept(a, b, id); await accept(a, b, guest);
  await a.event(id, 'm.room.message', storyPost('오늘 동네 이야기'), 'story');
  await a.event(id, 'm.room.message', shortPost('짧은 글'), 'short');
  await b.event(guest, 'm.room.message', postContent('안부', '잘 지내요?'), 'guest');
  await until(() => b.rooms.get(id)!.msgs.length === 2 && a.rooms.get(guest)!.msgs.length === 1);
  assert.equal(feed([{ roomId: id, owner: ME, events: evs(b.rooms.get(id)!) }]).length, 2);
  await assert.rejects(b.event(id, 'm.room.message', storyPost('남의 스토리 변조'), 'bad-story'));
  await b.setAccount(SUBSCRIBE, { blogs: { [id]: subscribeRecord(id, null) } });
  assert.ok(b.account.get(SUBSCRIBE)?.blogs); assert.equal(a.account.has(SUBSCRIBE), false);
  const original = evs(b.rooms.get(id)!)[0]!;
  assert.equal(canRepost({ ...original, content: { ...original.content, 'com.kkakkabatalk.article': { membersOnly: true } } }), false);
  const note = quoteNote('함께 읽어요', { roomId: id, eventId: original.event_id, title: '동네' });
  await b.event(guest, 'm.room.message', note, 'quote'); await until(() => a.rooms.get(guest)!.msgs.length === 2);
  assert.ok(a.rooms.get(guest)!.msgs[1]!.body.includes('함께 읽어요'));
}));

test('장터 왕복: 판매 글·1:1 가격 제안·답변·판매자 상태 변경', async () => pair(async (a, b) => {
  const id = await a.create({ name: '장터', invite: [YOU], initial_state: [kind('market')] }); await accept(a, b, id);
  const photo = await a.upload(new Blob(['photo'], { type: 'image/jpeg' }), 'book.jpg');
  const listing = newListing({ id: 'sale1', seller: ME, title: '책', body: '깨끗한 책', price: 3000, category: 'books', photos: [photo], dong: '우리 동네' }, Date.now());
  await a.event(id, 'm.room.message', { msgtype: 'm.text', body: listing.title, 'com.kkakkabatalk.listing': listing }, 'listing');
  await until(() => b.rooms.get(id)!.msgs.length === 1);
  const dm = await b.openDm(ME); await until(() => a.rooms.get(dm)?.invite === true); await a.join(dm);
  await until(() => b.rooms.get(dm)?.members[ME]?.membership === 'join');
  await b.event(dm, 'm.room.message', offerContent(listing, 2000, 0), 'offer'); await until(() => a.rooms.get(dm)!.msgs.length === 1);
  assert.equal((a.rooms.get(dm)!.msgs[0]!.content?.[OFFER] as { price: number }).price, 2000);
  await a.event(dm, 'm.room.message', offerReply(listing.id, 2000, true), 'accept'); await until(() => b.rooms.get(dm)!.msgs.length === 2);
  assert.equal(a.rooms.get(id)!.msgs.length, 1, '가격 제안은 장터에 보내지 않는다');
  assert.equal(priceLabel(listing.price), '3,000원'); assert.throws(() => setStatus(listing, 'sold', YOU));
  const sold = setStatus(listing, 'sold', ME); assert.throws(() => setStatus(sold, 'selling', ME));
  await a.event(id, 'com.kkakkabatalk.listing_status', { event: b.rooms.get(id)!.msgs[0]!.id, status: sold.status }, 'sold');
  await until(() => b.rooms.get(id)!.extra.length === 1); assert.equal(b.rooms.get(id)!.extra[0]!.content.status, 'sold');
  assert.throws(() => offerContent(listing, 2000, 5));
}));

test('커뮤니티 안전 제한: 나이·개인정보·금지 품목·등급·후기 도장', () => {
  assert.equal(allowed('teen', 'marketPost'), false); assert.equal(allowed('child', 'marketPost'), false);
  assert.equal(maskPii('전화 010-1234-5678').found, true); assert.ok(bannedWord('토 토'));
  assert.equal(autoMod({ minAccountDays: 0, minScore: -5, blockLinks: true, words: [] }, 'https://example.com', 0, 0, 0).action, 'review');
  assert.equal(canDo(levelOf({ days: 0, read: 0, posts: 0, likes: 0, sanctioned: false }).lv, 'photo'), false);
  assert.ok(autoBadges(Date.now(), 0, 0, Date.now()).length);
  assert.throws(() => reviewLink('store1', undefined, [], []));
  assert.ok(reviewLink('store1', undefined, ['store1'], []).card.includes('store1'));
});

test('새 화면 구문과 TALK 지연 경로·안전 DOM', () => {
  for (const name of ['club', 'board', 'story', 'market-talk']) {
    const source = readFileSync(new URL(`../src/pages/${name}.ts`, import.meta.url), 'utf8');
    assert.doesNotThrow(() => stripTypeScriptTypes(source));
    assert.doesNotMatch(source, /innerHTML|outerHTML|insertAdjacentHTML|console\.(log|debug)/);
  }
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.ok(main.indexOf("import('./pages/club.ts')") > main.indexOf('if (TALK)'));
});

test('실제 화면 렌더링: 잘못된 이벤트·암호화 방·미상 나이·입력 이름', async () => {
  class Element { querySelectorAll() { return []; }
    tagName: string; attributes = new Map<string, string>(); children: (Element | string)[] = []; value = ''; checked = false;
    run?: () => Promise<unknown>;
    classList = { add() {}, toggle() {} }; style: Record<string, string> = {}; childNodes: never[] = [];
    constructor(tag: string) { this.tagName = tag; }
    setAttribute(key: string, value: string) { this.attributes.set(key, value); }
    append(...nodes: (Element | string)[]) { this.children.push(...nodes); }
    prepend(...nodes: (Element | string)[]) { this.children.unshift(...nodes); }
    replaceChildren(...nodes: (Element | string)[]) { this.children = nodes; }
    addEventListener() {}
    focus() {}
    remove() {}
    get textContent(): string { return this.children.map((x) => typeof x === 'string' ? x : x.textContent).join(''); }
    set textContent(value: string) { this.children = [value]; }
  }
  const globals = globalThis as unknown as Record<string, unknown>;
  const previous = new Map(['document', 'window', 'requestAnimationFrame', '__clubUiClient', '__clubShopReads'].map((key) => [key, globals[key]]));
  const body = new Element('body');
  globals.document = { body, documentElement: { lang: '', classList: { toggle() {} } }, createElement: (name: string) => new Element(name), createElementNS: (_ns: string, name: string) => new Element(name), createTextNode: (s: string) => s, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, getElementById: () => null };
  globals.innerHeight = 800;
  globals.getComputedStyle = () => ({ color: 'rgb(0, 0, 0)', fontSize: '16px', backgroundColor: '', textAlign: 'start', fontWeight: '400', fontStyle: 'normal', textDecorationLine: 'none' }); // 글쓰기 창의 꾸민 글 읽기용
  globals.IntersectionObserver = class { observe() {} disconnect() {} };
  globals.addEventListener = () => {};
  globals.window = { addEventListener() {}, removeEventListener() {}, setTimeout: () => 0 };
  globals.requestAnimationFrame = (fn: () => void) => { fn(); return 0; };
  globals.__clubShopReads = 0;
  const hook = registerHooks({ load(url, context, next) {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    if (url.endsWith('/talk/room-tools.ts')) return { format: 'module', source: 'export function openReport() {} export const membersOf = () => [], mentionBar = () => null;', shortCircuit: true };
    if (url.endsWith('/api/index.ts')) return { format: 'module', shortCircuit: true, source: `export const api = { mode: 'http', ads: async () => [], stamps: async (...args) => { if (args.length) throw new Error('글 내용 전송 금지'); globalThis.__clubShopReads++; return { stores: [{storeId:'s1',stamps:1,rewards:0}] }; } };` };
    if (url.endsWith('/talk/session.ts')) return { format: 'module', shortCircuit: true, source: `
      import { h } from '../ui/dom.ts';
      export const talkPage = (title, draw) => ({ title, el: h('div', {}, ...draw(globalThis.__clubUiClient)) });
      export const actBtn = (label, cls, fn) => { const b = h('button', {class: cls, type:'button'}, label); b.run = fn; return b; };
      export const txnId = () => 'ui-test';
      export const paint = () => {};
      export const jpegBlob = () => new Blob();
      export const dataUrl = async () => ''; export const message = (e) => String(e);
      export const roomHref = id => '#/talk/r/' + encodeURIComponent(id);
      export const avatar = () => h('span', {});
      export const client = null, shortId = (x) => x;
      export const time = (ts) => String(ts);
    ` };
    return next(url, context);
  } });
  const disposers: (() => void)[] = [];
  try {
    const club = await import('../src/pages/club.ts'), boardUi = await import('../src/pages/board.ts'), storyUi = await import('../src/pages/story.ts'), marketUi = await import('../src/pages/market-talk.ts');
    const c = new MatrixClient({ userId: ME, token: 'test' }); globals.__clubUiClient = c;
    const add = (id: string, value: string, extra: unknown[] = []) => applySync(c.rooms, { next_batch: '1', rooms: { join: { [id]: { timeline: { events: [
      { type: 'm.room.create', state_key: '', event_id: '$create', sender: ME, origin_server_ts: 1, content: { creator: ME, ...(value === 'space' ? { type: 'm.space' } : {}) } },
      { type: KIND, state_key: '', event_id: '$kind', sender: ME, origin_server_ts: 1, content: { kind: value } },
      { type: 'm.room.member', state_key: ME, event_id: '$member', sender: ME, origin_server_ts: 1, content: { membership: 'join' } },
      ...extra,
    ] } } } } } as SyncRes);
    add('!club:test', 'space'); add('!board:test', 'board', [{ type: 'm.room.message', event_id: '$bad', sender: YOU, origin_server_ts: 1, content: { msgtype: 'm.text', body: '<img onerror=alert(1)>', 'com.kkakkabatalk.post': { title: ['wrong'] } } }]);
    add('!story:test', 'story'); add('!market:test', 'market');
    const sale = { id: 's1', seller: YOU, title: '책', body: '깨끗해요', price: 3000, category: 'books', photos: ['mxc://kkakkabatalk.test/a'], dong: '' }, at = Date.now() - 5000;
    const say = (n: number, sender: string, type: string, content: object) => ({ type, event_id: `$m${n}`, sender, origin_server_ts: at + n, content });
    add('!forged:test', 'market', [say(1, YOU, 'm.room.message', { msgtype: 'm.text', body: '책', 'com.kkakkabatalk.listing': sale }), say(2, ME, 'm.room.message', { msgtype: 'm.text', body: '책', 'com.kkakkabatalk.listing': { ...sale, id: 's2' } }),
      say(3, ME, 'com.kkakkabatalk.listing_status', { event: '$m1', status: 'sold', buyer: ME }), say(4, ME, 'com.kkakkabatalk.bump', { event: '$m1' })]);
    const got = marketUi.itemsOf(c.rooms.get('!forged:test')!);
    assert.deepEqual(got.map((x) => [x.event, x.listing.status, x.buyer, x.at]), [['$m1', 'selling', '', at + 1]], '남의 이름으로 쓴 글, 남이 바꾼 상태와 끌어올리기는 세지 않는다');
    const screens = [club.clubPage(), club.clubPage('!club:test'), boardUi.boardPage('!board:test'), storyUi.storyPage(), marketUi.marketTalkPage('!market:test')];
    for (const screen of screens) if (screen.dispose) disposers.push(screen.dispose);
    const momentUi = await import('../src/talk/moment-ui.ts');
    screens[3]!.el.append(momentUi.momentPanel(c));
    const walk = (node: Element): Element[] => [node, ...node.children.flatMap((x) => typeof x === 'string' ? [] : walk(x))];
    for (const screen of screens) for (const el of walk(screen.el as unknown as Element)) {
      if (['input', 'textarea', 'select'].includes(el.tagName)) assert.ok(el.attributes.get('aria-label'));
      if (el.tagName === 'button') assert.ok(el.textContent || el.attributes.get('aria-label'));
      if (el.tagName === 'a') assert.ok(el.attributes.get('href')?.startsWith('#/'));
    }
    assert.doesNotMatch((screens[2]!.el as unknown as Element).textContent, /onerror/);
    assert.doesNotMatch((screens[4]!.el as unknown as Element).textContent, /판매 글 쓰기|1:1로 가격 제안/);
    c.rooms.get('!board:test')!.encrypted = true;
    assert.doesNotMatch((boardUi.boardPage('!board:test').el as unknown as Element).textContent, /글 쓰기|댓글 쓰기/);
    c.rooms.get('!story:test')!.encrypted = true;
    const lockedStory = storyUi.storyPage('!story:test'); disposers.push(lockedStory.dispose);
    assert.doesNotMatch((lockedStory.el as unknown as Element).textContent, /박수|내 글 쓰기/);
    await pair(async (a, b, base) => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (input, init) => originalFetch(typeof input === 'string' && input.startsWith('/') ? base + input : input, init);
      try {
        const setup = communitySpace('신청 받는 모임', ME, 'kkakkabatalk.test'), id = await a.create(setup.space);
        await club.knock(b, id, '책을 좋아해요 010-1234-5678');
        await until(() => a.rooms.get(id)?.members[YOU]?.membership === 'knock');
        assert.doesNotMatch(String(stateOf(a.rooms.get(id)!, 'm.room.member', YOU).reason), /1234/);
        await a.invite(id, YOU); await accept(a, b, id);
        const inviteOnly = await a.create({ name: '초대만', initial_state: [{ type: 'm.room.join_rules', state_key: '', content: { join_rule: 'invite' } }] });
        await assert.rejects(club.knock(b, inviteOnly, '안녕하세요'), /초대를 요청/);
        const boardId = await a.create({ name: '후기 게시판', invite: [YOU], initial_state: [kind('board')] }); await accept(a, b, boardId);
        globals.__clubUiClient = a;
        const page = boardUi.boardPage(boardId).el as unknown as Element;
        await walk(page).find((x) => x.tagName === 'button' && x.textContent === '글 쓰기')!.run!();
        const modal = body.children.at(-1) as Element;
        const input = (label: string) => walk(modal).find((x) => x.attributes.get('aria-label') === label)!;
        input('글 종류').value = 'review'; input('제목').value = '방문 후기'; Object.assign(input('내용'), { innerText: '맛있는 점심' }); // 꾸민 글 칸(글쓰기 창)
        input('후기에 연결할 매장 아이디 (선택)').value = 's1'; input('후기 별점').value = '5';
        await walk(modal).find((x) => x.tagName === 'button' && x.textContent === '올리기')!.run!();
        await until(() => b.rooms.get(boardId)!.msgs.length === 1);
        const received = b.rooms.get(boardId)!.msgs[0]!;
        assert.equal((received.content?.['com.kkakkabatalk.article'] as { review: { storeId: string } }).review.storeId, 's1');
        assert.equal(globals.__clubShopReads, 1, '도장 읽기만 한 번 호출');
      } finally { globalThis.fetch = originalFetch; }
    });
  } finally { disposers.forEach((dispose) => dispose()); hook.deregister(); for (const [key, value] of previous) { if (value === undefined) delete globals[key]; else globals[key] = value; } }
});

test('글 카드: 공감은 한 사람에 하나, 투표는 마지막 표만', async () => {
  const card = readFileSync(new URL('../src/pages/post-card.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML/);
  const { feels, pollCount, pollOptions } = await import('../src/pages/post-count.ts');
  const ev = (id: string, sender: string, ts: number, type: string, content: Record<string, unknown>) => ({ event_id: id, sender, origin_server_ts: ts, type, content });
  const like = (id: string, sender: string, ts: number, key: string) => ev(id, sender, ts, 'm.reaction', { 'm.relates_to': { rel_type: 'm.annotation', event_id: '$p', key } });
  const f = feels([like('$1', ME, 1, '👍'), like('$2', ME, 2, '💪'), like('$3', YOU, 1, '💪'), like('$4', YOU, 3, '<b>')], '$p', ME);
  assert.equal(f.total, 2); assert.deepEqual(f.top, ['💪']); assert.equal(f.mine?.event_id, '$2');
  const vote = (id: string, sender: string, ts: number, pick: unknown) => ev(id, sender, ts, 'com.kkakkabatalk.quickvote', { 'com.kkakkabatalk.quickvote': { post: '$p', pick } });
  assert.deepEqual(pollCount([vote('$a', ME, 1, 0), vote('$b', ME, 2, 1), vote('$c', YOU, 1, 9), vote('$d', YOU, 2, -1)], '$p', 2, ME), { count: [0, 1], total: 1, mine: 1 });
  assert.deepEqual(pollOptions(''), []); assert.throws(() => pollOptions('하나')); assert.deepEqual(pollOptions('가\n나\n가'), ['가', '나']);
});

test('게임 대결: 하루보다 긴 기한, 모르는 게임, 잘못된 상대는 그리지 않음', async () => {
  const { SCORE, duelContent, duelResult, scoreContent } = await import('../src/talk/kit/together.ts');
  const ev = (sender: string, ts: number, content: Record<string, unknown>) => ({ event_id: `$${sender}${ts}`, sender, origin_server_ts: ts, type: 'm.room.message', content });
  const evs = [ev(ME, 5, scoreContent('mole', 99, '두더지')), ev(ME, 20, scoreContent('mole', 7, '두더지')), ev(YOU, 30, scoreContent('mole', 9, '두더지')), ev(ME, 200, scoreContent('mole', 50, '두더지'))];
  assert.deepEqual(duelResult(evs, 'mole', ME, YOU, 10, 100), { a: 7, b: 9, winner: YOU }, '신청 전과 마감 뒤 점수는 빼고');
  const src = readFileSync(new URL('../src/talk/duel.ts', import.meta.url), 'utf8'), arcade = readFileSync(new URL('../src/pages/arcade.ts', import.meta.url), 'utf8');
  for (const id of [...src.matchAll(/\['([a-z0-9]+)', '/g)].map((m) => m[1]!)) assert.match(arcade, new RegExp(`id: '${id}'[^\\n]*better: 'high'`), id);
  assert.ok(SCORE in duelContent('mole', '두더지', YOU, 1));
});
test('전체 공개 스토리: 별칭으로 찾고 누구나 들어오며, 친구는 초대하지 않는다', async () => {
  const { publicStoryRoom, storyAlias } = await import('../src/talk/kit/feed.ts');
  assert.equal(storyAlias('@Minsu_1:talk.example'), '#kkbstory.minsu_1:talk.example');
  const r = publicStoryRoom('@minsu:talk.example');
  assert.equal(r.room_alias_name, 'kkbstory.minsu'); assert.equal(r.preset, 'public_chat'); assert.deepEqual(r.invite, []);
  assert.equal(r.initial_state.find((x) => x.type === 'm.room.join_rules')?.content.join_rule, 'public');
  assert.equal(r.power_level_content_override.events_default, 100); // 남은 글을 올릴 수 없고 공감만
});

test('글 고치기: 꾸밈을 지키고, 뺀 사진은 사진 목록에서도 뺀다', async () => {
  const { editedContent } = await import('../src/pages/post-edit.ts'), { RICH, readRich } = await import('../src/ui/rich.ts'), S = 'com.kkakkabatalk.story', A = 'com.kkakkabatalk.article';
  const pic = (u: string) => ({ align: 'center', kind: 'photo', photo: u, runs: [{ text: '[사진]' }] }), old = [pic('mxc://a/one'), pic('mxc://a/two')];
  const e = { event_id: '$1', sender: '@a:b', type: 'm.room.message', origin_server_ts: 1, content: { body: '글', [RICH]: old, [S]: { photos: [{ url: 'mxc://a/one' }, { url: 'mxc://a/two' }, { url: 'mxc://a/three' }] }, [A]: { title: '', photos: ['mxc://a/one', 'mxc://a/three'] } } };
  const n = editedContent(e as never, '', '새 글', readRich([old[1]])) as Record<string, { photos: unknown[] }>;
  assert.deepEqual(n[S]!.photos, [{ url: 'mxc://a/two' }, { url: 'mxc://a/three' }]); assert.deepEqual(n[A]!.photos, ['mxc://a/three']); assert.equal((n[RICH] as unknown as unknown[]).length, 1);
  assert.equal((editedContent(e as never, '', '새 글') as Record<string, unknown>)[RICH], null);
});
