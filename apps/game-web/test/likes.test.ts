import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boost, forMe, HOBBIES, HOBBY_GROUPS, learn, liked, NO_LIKES, readLikes } from '../src/talk/app/likes.ts';
import { CTX_DEFAULT, giveCtxConsent, loadCatalog } from '../src/talk/app/context-ads.ts';
import { chatBody } from '../src/talk/ai.ts';

const p = { ...giveCtxConsent(CTX_DEFAULT, 1), ads: false }, say = (texts: string[]) => texts.reduce((l, t, i) => learn(l, t, i + 1, p, 'teen'), NO_LIKES);
test('관심사: 세 번 말한 것만, 민감한 말과 개인 정보는 빼고, 같은 글은 한 번', () => {
  const l = say(['주말에 카페 가자', '커피 마실래', '여행 가서 병원 갔어', '여행 010-1234-5678', '라떼 좋아', '그래']);
  assert.deepEqual([l.seen, liked(l), l.at], [{ cafe: 3 }, ['cafe'], 6]);
  assert.equal(learn(l, '커피', 6, p, 'teen'), l); assert.ok(!JSON.stringify(l).includes('커피'), '글은 남기지 않는다');
  assert.deepEqual(readLikes({ picked: ['cafe', 'cafe', 'bad', 3], seen: { cafe: -1, bad: 9, game: 2 } }), { picked: ['cafe'], seen: { game: 2 }, at: 0, asked: false });
});
test('맞춤 소식: 광고를 고른 사람에게만 광고, 끝난 것과 성인용은 빼고', () => {
  const e = (id: string, o: object = {}) => ({ id, kind: 'ad', topic: 'cafe', words: ['커피'], title: id, route: '#/perks', ...o });
  const cards = loadCatalog([e('a'), e('b', { kind: 'info' }), e('c', { adultOnly: true }), e('d', { until: 50 }), e('x', { topic: 'game' })], 10), l = { ...NO_LIKES, picked: ['cafe'] }, ids = (ads: boolean) => forMe(cards, l, { ...p, ads }, 'teen', 100).map((x) => x.id);
  assert.deepEqual([ids(false), ids(true), forMe(cards, NO_LIKES, p, 'teen', 100)], [['b'], ['a', 'b'], []]);
  assert.deepEqual(boost(cards, l).map((x) => x.weight), [4, 4, 4, 4, 1]);
});
test('AI 대화는 최근 것부터 서버가 받는 만큼만', () => {
  const t = (n: number, size = 1) => Array.from({ length: n }, (_, i) => ({ role: i % 2 ? 'assistant' as const : 'user' as const, text: String(i % 10).repeat(size) }));
  assert.equal(chatBody(t(15)).messages.length, 12); assert.equal(chatBody(t(15)).messages.at(-1)!.role, 'user');
  assert.deepEqual(chatBody(t(5, 2500)).messages.map((x) => x.text.length), [2000, 2000, 2000]);
});
test('좋아하는 것 목록: 분류 9개, 항목 68개, 겹치는 이름과 말이 없고 모든 말이 자기 항목으로 세어진다', () => {
  const words = HOBBIES.flatMap((x) => x[3]);
  assert.deepEqual([HOBBY_GROUPS.length, HOBBIES.length, new Set(HOBBIES.map((x) => x[0])).size, new Set(HOBBIES.map((x) => x[2])).size], [9, 68, 68, 68]);
  assert.deepEqual(HOBBY_GROUPS.at(-1)![1].map((x) => x[0]), ['current', 'arts', 'culture', 'enter']);
  // 예전에 저장한 값과 새 항목을 함께 읽는다
  assert.deepEqual(readLikes({ picked: ['cafe', 'current', 'enter'] }).picked, ['cafe', 'current', 'enter']);
  assert.equal(new Set(words).size, words.length);
  for (const [id, , , list] of HOBBIES) for (const w of list) assert.deepEqual(learn(NO_LIKES, w, 1, p, 'teen').seen, { [id]: 1 }, w);
});
