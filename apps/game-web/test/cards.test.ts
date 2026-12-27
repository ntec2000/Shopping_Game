import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { DECKS, turnOf } from '../src/market/card-news.ts';
import { savedDay, shuffle, yesNo } from '../src/fortune/cards.ts';
import { emojiKey } from '../src/ui/emoji3d.ts';

test('카드 뉴스와 타로: 그림 파일, 날마다 순서, 섞기, 하루 한 장', () => {
  for (const d of DECKS) { assert.ok(existsSync(new URL(`../public/3d/${emojiKey(d.em)}.webp`, import.meta.url)), d.em); assert.ok(d.cards.length >= 4 && /^[a-z]+$/.test(d.id)); }
  assert.equal(new Set(DECKS.map((d) => d.id)).size, DECKS.length); assert.notEqual(turnOf(0)[0], turnOf(1)[0]); assert.equal(new Set(turnOf(20_442)).size, DECKS.length);
  let n = 7; const deck = shuffle((m) => (n = (n * 1103515245 + 12345) % 2147483648) % m); assert.deepEqual(deck.map((x) => x.i).sort((a, b) => a - b), Array.from({ length: 22 }, (_, i) => i));
  assert.deepEqual(savedDay('{"day":"2026-12-20","i":3,"rev":true}', '2026-12-20'), { i: 3, rev: true });
  for (const bad of [null, '{', '{"day":"2026-12-19","i":3}', '{"day":"2026-12-20","i":22}', '{"day":"2026-12-20","i":"3"}']) assert.equal(savedDay(bad, '2026-12-20'), null);
  assert.deepEqual([yesNo({ i: 19, rev: false }), yesNo({ i: 16, rev: false }), yesNo({ i: 19, rev: true })], ['예에 가까워요', '조금 더 기다려 보세요', '아니요에 가까워요']);
});
