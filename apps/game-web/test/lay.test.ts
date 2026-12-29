// 화면 기준(docs/화면_기준_1228.md)에서 셈이 들어가는 부분
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({ load: (url, ctx, next) => { // 모양 파일은 비우고, Vite가 넣어 주는 설정은 빈 값으로
  if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
  const r = next(url, ctx); return url.includes('/src/') && r.source ? { ...r, source: `import.meta.env ??= {}; ${r.source}` } : r;
} });
const blank: object = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : blank), set: () => true, apply: () => blank });
for (const k of ['document', 'window', 'location', 'addEventListener', 'matchMedia', 'HTMLElement', 'Element']) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: blank }); // 화면은 그리지 않고 셈만 본다
const { BIZ_CATS, inBiz } = await import('../src/menu/biz-cats.ts'), { WAYS } = await import('../src/pages/perks-talk.ts'), { inTown } = await import('../src/ui/deal-tile.ts');
const { goingOf, pickupOf } = await import('../src/ui/order-block.ts'), { findSpots, shortSido } = await import('../src/ui/region-sheet.ts');
const { inSub } = await import('../src/talk/app/biz-find.ts'), { BIZ } = await import('../src/talk/app/biz.ts');

type Mine = Parameters<typeof goingOf>[0];
const NOW = Date.UTC(2026, 11, 28), order = (mine: object, state: string) => goingOf({ mine: { order: 'book', shopName: '가게', title: '상품', price: 1000, qty: 2, start: NOW + 3 * 86_400_000, ...mine }, state, at: NOW } as unknown as Mine, '#/x', NOW);

test('주문이 어디까지 왔는지: 종류와 단계', () => {
  assert.deepEqual([order({}, 'wait')?.kind, order({}, 'wait')?.step, order({}, 'yes')?.step, order({ start: NOW + 3600_000 }, 'yes')?.step, order({}, 'done')?.step], ['book', 0, 1, 2, 3]);
  assert.deepEqual([order({ dlv: {} }, 'cook')?.kind, order({ dlv: {} }, 'cook')?.step, order({ dlv: {} }, 'out')?.step], ['dlv', 1, 2]);
  assert.equal(order({ dlv: { post: true } }, 'yes')?.kind, 'post'); assert.equal(order({ way: 'pickup' }, 'yes')?.kind, 'pick'); assert.equal(order({}, 'yes')?.price, 1000); // 저장된 값이 이미 총액
  for (const s of ['no', 'gone', 'past']) assert.equal(order({}, s), null);
  assert.equal(order({ order: 'ask', q: true }, 'wait'), null); assert.equal(order({ order: 'ask' }, 'quoted')?.step, 2);
});

test('매장 픽업과 쇼핑몰 배송: 취소된 것은 빠진다', () => {
  const pick = (o: object) => pickupOf({ storeName: '매장', summary: '사과', total: 5000, ...o } as Parameters<typeof pickupOf>[0]);
  assert.deepEqual([pick({ status: 'ready' })?.kind, pick({ status: 'ready' })?.step, pick({ status: 'picked' })?.done], ['pick', 2, true]);
  assert.deepEqual([pick({ status: 'shipped', shipping: {} })?.kind, pick({ status: 'shipped', shipping: {} })?.step], ['post', 2]);
  assert.equal(pick({ status: 'canceled' }), null);
});

test('지역 찾기: 시도, 구, 동과 짧은 이름', () => {
  const R = JSON.parse(readFileSync(new URL('../public/places/regions.json', import.meta.url), 'utf8')) as Parameters<typeof findSpots>[0];
  assert.deepEqual(['서울특별시', '충청북도', '전북특별자치도', '경기도', '세종특별자치시'].map(shortSido), ['서울', '충북', '전북', '경기', '세종']);
  assert.ok(findSpots(R, '금천구').some((s) => s.name === '금천구' && s.wide === '서울'));
  assert.ok(findSpots(R, '서울 독산').every((s) => s.wide === '서울 금천구')); assert.ok(findSpots(R, '서울 독산').length);
  assert.deepEqual(findSpots(R, '  '), []); assert.equal(findSpots(R, '없는동네이름').length, 0);
  assert.equal(inTown('서울 금천구 독산동', '독산1동'), true); assert.equal(inTown('서울 금천구 가산동', '독산1동'), false); assert.equal(inTown('서울', ''), false);
});

test('업종: 이름과 주소가 겹치지 않고, 상세 업종이 있으면 그것으로 나눈다', () => {
  assert.equal(new Set(BIZ_CATS.map((b) => b.id)).size, BIZ_CATS.length);
  const [food, cafe] = ['food', 'cafe'].map((id) => BIZ_CATS.find((b) => b.id === id)!);
  assert.equal(inBiz(cafe!, { cat: 'food', biz: 'K02.01' }), true); assert.equal(inBiz(food!, { cat: 'food', biz: 'K02.01' }), false); assert.equal(inBiz(food!, { cat: 'food' }), true);
});

test('세부 업종: 등록한 업종 코드로 찾고, 다른 업종은 빠진다', () => {
  const s = (biz: string, name = '달빛식당', about = '정성껏 차려요', goods: { name: string }[] = []) => ({ biz, name, about, goods });
  assert.equal(inSub(BIZ, '한식', s('K01.0.0')), true); assert.equal(inSub(BIZ, '한식', s('K01.0')), true); assert.equal(inSub(BIZ, '한식', s('K01.2.0')), false);
  assert.equal(inSub(BIZ, '한정식', s('K01.0.1')), true); assert.equal(inSub(BIZ, '한정식', s('K01.0.5')), false);
  assert.equal(inSub(BIZ, '탕', s('K01.0.2')), true); assert.equal(inSub(BIZ, '탕', s('K01.2.1')), false); // 탕수육은 탕이 아니다
  assert.equal(inSub(BIZ, '치킨', s('', '달빛', '옛날 치킨 전문')), true); assert.equal(inSub(BIZ, '닭꼬치', s('', '달빛', '', [{ name: '숯불 닭꼬치' }])), true); assert.equal(inSub(BIZ, '한식', s('')), false);
});

test('적립 방법: 주소는 앱 안, 화면이 포인트 값을 적지 않는다', () => {
  const to = (n: string) => WAYS.flatMap((g) => g[2]).find((w) => w[1] === n)?.[4]; assert.deepEqual([to('상식 퀴즈 한 문제'), to('텃밭 수확')], ['#/trivia', '#/farm']);
  for (const [, , list] of WAYS) for (const w of list) { assert.match(w[4], /^#\//); assert.doesNotMatch(w[1] + w[2], /\d+\s*P\b/); }
});

test('현재 위치: 가까운 동, 가게가 적은 동네, 거리', async () => {
  const { readDongs, nearest, spotsIn, howFar, meters, farText } = await import('../src/ui/here.ts'), json = (f: string) => JSON.parse(readFileSync(new URL(`../public/places/${f}.json`, import.meta.url), 'utf8'));
  const R = json('regions'), S = json('spots') as string[]; assert.equal(S.length, R.g.length); R.g.forEach((g: [number, string, string[]], i: number) => assert.equal(S[i]!.split(';').length, g[2].length, g[1]));
  const D = readDongs(R, S), hall = [37.5663, 126.9779] as const; assert.ok(D.length > 3500); assert.equal(nearest(D, hall)?.wide, '서울 중구'); assert.equal(nearest(D, [35.68, 139.76]), null);
  for (const d of D) assert.ok(d.at[0] > 33 && d.at[0] < 39 && d.at[1] > 124 && d.at[1] < 132, d.name);
  const wide = (t: string) => [...new Set(spotsIn(D, t).map((d) => d.wide))]; assert.deepEqual(wide('독산동'), ['서울 금천구']); assert.deepEqual(wide('서울 금천구 독산1동'), ['서울 금천구']);
  assert.deepEqual(wide('중앙동'), []); assert.deepEqual(wide('가산'), []); assert.equal(howFar(D, hall, '우리 동네'), null); // 어느 시의 중앙동인지 모른다
  const me = D.find((d) => d.name === '독산제1동')!; assert.equal(howFar(D, me.at, '독산동')?.same, true); const far = howFar(D, me.at, '부산 해운대구 우1동')!; assert.ok(!far.same && far.m > 280_000 && far.m < 360_000);
  assert.ok(Math.abs(meters([37, 127], [38, 127]) - 111_195) < 200); assert.deepEqual([farText(20), farText(430), farText(1240), farText(12_400)], ['100m', '400m', '1.2km', '12km']);
});

test('업종별 견적 질문: 세부 업종마다 맞는 질문이 나오고, 값은 적지 않는다', async () => {
  const { kitOf, ALL_KITS, many } = await import('../src/talk/ask-kits.ts'), { SUBS } = await import('../src/menu/biz-subs.ts');
  const id = (t: string) => kitOf(t)?.id; assert.deepEqual(['세탁기·건조기 수리', '에어컨 설치·청소·수리', '입주·이사 청소', '거주·정기 청소', '포장이사', '반려동물 호텔·훈련', '애견 산책·펫시터', '줄서기·구매대행', '정리수납', '커튼·블라인드·중문', '놀이공원·테마파크', '비빔밥'].map(id), ['washer', 'aircon', 'movein', 'home', 'move', 'pethotel', 'sitter', 'errand', 'tidy', 'interior', 'ticket', undefined]);
  const none = SUBS.life!.filter((s) => !kitOf(s)); assert.deepEqual(none, ['반려동물 미용·목욕', '세탁·수선·드라이', '출장 세차·광택', '차량 정비·타이어·배터리', '대리운전·운전 연수']);
  assert.equal(new Set(ALL_KITS.map((k) => k.id)).size, ALL_KITS.length); assert.doesNotMatch(JSON.stringify(ALL_KITS.map(({ asks, ...k }) => k)), /만원|\d원/); assert.equal(many('더 필요한 것 (여러 개)'), true); assert.equal(many('작업'), false);
});

test('세부 업종 이름과 전통시장 누리집', async () => {
  const { SUBS } = await import('../src/menu/biz-subs.ts'), { subsEn } = await import('../src/talk/i18n/subs-en.ts'), all = readdirSync(new URL('../src/talk/i18n/', import.meta.url)).filter((f) => /en\.ts$/.test(f)).map((f) => readFileSync(new URL(`../src/talk/i18n/${f}`, import.meta.url), 'utf8')).join('');
  for (const s of Object.values(SUBS).flat()) if (/[가-힣]/.test(s)) assert.ok(subsEn[s] || all.includes(`${JSON.stringify(s)}:`), s);
  const f = JSON.parse(readFileSync(new URL('../public/places/market.json', import.meta.url), 'utf8')) as { hp: string[]; d: { r: number[][] }[] }, web = f.d.flatMap((x) => x.r).map((r) => r[9] ?? 0).filter(Boolean);
  assert.ok(web.length > 40); for (const n of web) assert.match(f.hp[n - 1] ?? '', /\./); // 누리집 번호는 1부터
});

test('12-28 재배치에서 빠졌던 바로가기가 홈과 마이에 있다', () => {
  const read = (f: string) => readFileSync(new URL(`../src/pages/${f}`, import.meta.url), 'utf8'), more = read('home-more.ts'), me = read('me-talk.ts');
  for (const x of ['gifts', 'parcels', 'mall', 'live', 'auction2', 'haggle', 'wallet', 'prize', 'story', 'ai', 'arcade', 'trivia', 'club']) assert.ok(more.includes(`'#/${x}'`), x);
  for (const x of ['storeGallery()', 'mallGallery()', 'fortuneCard()', 'lastDrawCard()', 'favCard()', 'todayHero()', 'hotGames()']) assert.ok(more.includes(x), x);
  for (const [f, xs] of [['home-more.ts', ['memCard()']], ['home-talk.ts', ['MORE_CATS', 'slice(0, 8)']], ['club.ts', ['squareNews(']], ['story.ts', ['postStats(']], ['me.ts', ['ownerFlip(', 'couponBox']], ['shop-center.ts', ['qrOf(v)', 'facts.el']]] as const) for (const x of xs) assert.ok(read(f).includes(x), `${f} ${x}`);
  const ways = WAYS.flatMap((g) => g[2]).map((w) => w[4]); assert.ok(ways.includes('#/goals') && ways.includes('#/game'));
  assert.match(me, /#\/fraud/); assert.match(me, /#\/gifts/); assert.match(read('me.ts'), /\[\.\.\.m\.top, owner,/);
});

test('옆으로 넘기는 줄: 아랍어(오른쪽에서 시작)에서도 화살표가 맞는 쪽에 나온다', () => {
  assert.match(readFileSync(new URL('../src/ui/hscroll.ts', import.meta.url), 'utf8'), /direction === 'rtl' \? max \+ row\.scrollLeft/);
});

test('톡 입력창: 글 칸이 가로 전체, 단추는 그 아래 한 줄 (사용자 12-29, 둥근 칸 하나로 줄이지 않기)', async () => {
  const { readFile } = await import('node:fs/promises');
  const room = await readFile(new URL('../src/pages/talk-room.ts', import.meta.url), 'utf8'), css = await readFile(new URL('../src/talk.css', import.meta.url), 'utf8');
  assert.match(room, /class: 'talk-send' \}, pick, input, tools\)/);
  assert.match(css, /html\.kd \.talk-send \.inp \{[^}]*width: 100%[^}]*--room-h/);
  assert.doesNotMatch(room + css, /talk-field/);
});
