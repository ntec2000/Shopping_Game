import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { forMe, goodsFor, HOBBIES, HOBBY_GROUPS, NO_LIKES, readLikes, todayPick, whyOf } from '../src/talk/app/likes.ts';
import { CTX_DEFAULT, giveCtxConsent, loadCatalog, muteKey, muteTopic } from '../src/talk/app/context-ads.ts';
import { chatBody } from '../src/talk/ai.ts';

const p = { ...giveCtxConsent(CTX_DEFAULT, 1), ads: false };
test('관심사: 직접 고른 것만 남기고, 옛 판이 대화에서 센 것은 버린다', () => {
  assert.deepEqual(readLikes({ picked: ['cafe', 'cafe', 'bad', 3], seen: { game: 9 }, at: 5 }), { picked: ['cafe'], asked: false });
});
test('맞춤 소식: 광고를 고른 사람에게만 광고, 끝난 것과 성인용은 빼고', () => {
  const e = (id: string, o: object = {}) => ({ id, kind: 'ad', topic: 'cafe', words: ['커피'], title: id, route: '#/perks', ...o });
  const cards = loadCatalog([e('a'), e('b', { kind: 'info' }), e('c', { adultOnly: true }), e('d', { until: 50 }), e('x', { topic: 'game', words: ['낚시'] })], 10), l = { ...NO_LIKES, picked: ['cafe'] }, ids = (ads: boolean) => forMe(cards, l, { ...p, ads }, 'teen', 100).map((x) => x.id);
  assert.deepEqual([ids(false), ids(true), forMe(cards, NO_LIKES, p, 'teen', 100)], [['b'], ['a', 'b'], []]);
  const shop = loadCatalog([{ id: 'c-1', kind: 'ad', topic: 'shop', words: ['수제 돈가스'], title: '골목 돈가스', route: '#/mall?shop=s1' }], 10), who = (id: string) => forMe(shop, { ...NO_LIKES, picked: [id] }, { ...p, ads: true }, 'teen', 100).length;
  assert.deepEqual([who('food'), who('travel')], [1, 0], '광고주 키워드는 직접 고른 관심사와만 맞춘다');
});
test('AI 대화는 최근 것부터 서버가 받는 만큼만', () => {
  const t = (n: number, size = 1) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, text: String(i % 10).repeat(size) }));
  assert.equal(chatBody(t(15)).messages.length, 12); assert.equal(chatBody(t(15)).messages.at(-1)!.role, 'user');
  assert.deepEqual(chatBody(t(5, 2500)).messages.map((x) => x.text.length), [2000, 2000, 2000]);
});
test('좋아하는 것 목록: 분류 8개, 항목 65개, 겹치는 이름과 말이 없다', () => {
  const words = HOBBIES.flatMap((x) => x[3]);
  assert.deepEqual([HOBBY_GROUPS.length, HOBBIES.length, new Set(HOBBIES.map((x) => x[0])).size, new Set(HOBBIES.map((x) => x[2])).size], [8, 65, 65, 65]);
  assert.equal(new Set(words).size, words.length);
});

test('자리가 하나일 때: 광고 먼저, 날마다 하나씩 돌고, 왜 보이는지 말한다', () => {
  const e = (id: string, o: object = {}) => ({ id, kind: 'ad', topic: 'shop', words: ['수제 돈가스'], title: id, route: '#/mall?shop=s1', ...o }), DAY = 86_400_000;
  const cards = loadCatalog([e('i', { kind: 'info', topic: 'food' }), e('a'), e('b')], 10), l = { ...NO_LIKES, picked: ['food'] }, on = { ...p, ads: true };
  const show = (d: number, prefs = on) => todayPick(forMe(cards, l, prefs, 'teen', 100, 50), d * DAY)?.id;
  assert.deepEqual([show(0), show(1), show(2), show(2)], ['a', 'b', 'a', 'a']);
  assert.equal(show(0, { ...on, ads: false }), 'i', '광고를 끄면 정보만'); assert.equal(todayPick([], 0), undefined);
  assert.deepEqual([whyOf(cards[1]!, l), whyOf(cards[1]!, NO_LIKES)], ['맛집·요리', '']);
  assert.equal(show(0, muteTopic(on, muteKey(cards[1]!))), 'b', '가게 광고 하나를 닫아도 다른 가게 광고는 남는다');
});
test('관심사 상품: 낱말이 맞는 것 먼저, 그다음 이어지는 분류, 고른 것이 없으면 없음', () => {
  const g = (name: string, category: string, keywords: string[] = []) => ({ name, category, keywords }), all = [g('딸기잼', '식품'), g('강아지 가방', '생활'), g('사료', '반려동물'), g('머그컵', '주방')];
  assert.deepEqual(goodsFor(all, { ...NO_LIKES, picked: ['pet'] }).map((x) => x.name), ['강아지 가방', '사료']);
  assert.deepEqual([goodsFor(all, { ...NO_LIKES, picked: ['food'] }).length, goodsFor(all, NO_LIKES).length], [1, 0]);
});
test('가입 화면의 광고 동의는 미리 켜 두지 않고, 새 자리는 대화 글을 읽지 않는다', () => {
  const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8'), w = src('pages/welcome.ts');
  assert.match(w, /if \(fit\?\.box\.checked\) agreeCtx\(\)/); assert.doesNotMatch(w, /fit\.box\.checked = true/);
  for (const f of ['talk/pick-ad.ts', 'talk/pick-goods.ts']) assert.doesNotMatch(src(f), /\.body|\.msgs|rooms/, f);
});
