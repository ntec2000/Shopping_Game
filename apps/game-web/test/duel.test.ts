// 카드 대전: 판 45개를 처음부터 다시 둬서 같은 결과인지(서버 PHP도 같은 파일로 시험한다), 덱·틀린 수·저장 값, 그림과 글이 모두 있는지
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DATA, copy, deckOk, play, start, think, type Move } from '../src/games/duel/engine.ts';
import { KEYWORD, KIND, cardText } from '../src/games/duel/text.ts';
import { gamesEn } from '../src/talk/i18n/games-en.ts';
import { screensEn } from '../src/talk/i18n/screens-en.ts';
import { shopEn } from '../src/talk/i18n/shop-en.ts';

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url)), json = (p: string) => JSON.parse(readFileSync(at(p), 'utf8'));
const D = DATA.decks;
test('카드 대전: 적어 둔 판을 다시 두면 끝 모양과 난수까지 같다', () => {
  for (const [n, c] of (json('./duel-cases.json') as { seed: number; kind: number; foe: number; level: number; rule: string; moves: Move[]; win: number; t: number; end: string; r: number }[]).entries()) {
    const s = start(c.seed, [c.kind, c.foe], [D[c.kind]!, D[c.foe]!], c.rule); let i = 0;
    while (s.win === -1) assert.ok(play(s, s.p ? think(s, c.level) : c.moves[i++]!), `판 ${n}, ${i}번째 수`);
    assert.deepEqual([i, s.win, s.t, s.u.map((u) => [u.c, u.x, u.y, u.a, u.h].join()).join(' '), s.r], [c.moves.length, c.win, c.t, c.end, c.r], `판 ${n}`);
  }
});
test('카드 대전: 틀린 수는 막고 판은 그대로', () => {
  const s = start(5, [1, 2], [D[1]!, D[2]!], 'basic'); s.p = 0;
  for (const mv of [['p', 99, 0, 0], ['p', -1, 2, 3], ['p', 0, 9, 9], ['m', 1, 2, 0], ['m', 2, 2, 1], ['a', 1, 2], ['a', 2, 1], ['r', 50]] as Move[]) { const b = copy(s); assert.equal(play(s, mv), false, JSON.stringify(mv)); assert.deepEqual(s, b); }
});
test('카드 대전: 덱은 20장, 두 장까지, 내 나라와 떠돌이만', () => {
  for (const k of [1, 2, 3]) assert.ok(deckOk(k, D[k]!));
  assert.ok(!deckOk(2, D[1]!) && !deckOk(1, D[1]!.slice(1)) && !deckOk(1, Array<string>(20).fill('a1')) && !deckOk(1, ['g1', ...D[1]!.slice(1)]) && !deckOk(4, D[1]!));
});
test('카드 대전: 카드마다 그림과 설명, 영어 이름이 있고 안 쓰는 그림은 없다', () => {
  const en: Record<string, string> = { ...gamesEn, ...shopEn, ...screensEn }, art = json('../src/games/duel/art.json');
  for (const c of DATA.cards) { assert.ok(existsSync(at(`../public/duel/${c.art}.webp`)), c.art); assert.ok(c.t === 's' || art[c.art], c.art); assert.ok(cardText(c)); assert.ok(en[c.n], c.n); }
  for (const t of [...KIND, ...Object.values(KEYWORD).flat()]) assert.ok(en[t], t);
  assert.deepEqual(readdirSync(at('../public/duel')).filter((f) => f.endsWith('.webp') && !DATA.cards.some((c) => `${c.art}.webp` === f)), []);
});
test('카드 대전: 서버의 카드 목록과 시험 판이 화면과 같다', { skip: !existsSync(at('../../api-php/src/Services/card-duel.json')) }, () => {
  assert.equal(readFileSync(at('../../api-php/src/Services/card-duel.json'), 'utf8'), readFileSync(at('../src/games/duel/cards.json'), 'utf8'));
  assert.equal(readFileSync(at('../../api-php/tests/duel-cases.json'), 'utf8'), readFileSync(at('./duel-cases.json'), 'utf8'));
});
