import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { ALL_ITEMS, MENU, choseong, pathOf, searchMenu } from '../src/menu/catalog.ts';
import { pushRecent } from '../src/menu/recent.ts';
import { emojiKey } from '../src/ui/emoji3d.ts';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('대분류 → 중분류 → 소분류 3단계, 빈 칸 없음', () => {
  assert.ok(MENU.length >= 6);
  for (const g of MENU) { assert.ok(g.subs.length > 0, g.name); for (const s of g.subs) assert.ok(s.items.length > 0, `${g.name}/${s.name}`); }
  assert.equal(new Set(MENU.map((g) => g.id)).size, MENU.length);
});
test('메뉴 주소는 모두 실제 화면으로 이어짐', () => {
  const main = src('main.ts');
  const games = ['games/adv.ts', 'games/casino.ts', 'games/board.ts', 'games/g3d.ts', 'games/world.ts', 'games/gostop.ts', 'games/strategy.ts', 'games/mini.ts', 'games/arc.ts'].map(src).join('\n');
  const arcade = src('pages/arcade.ts');
  const quiz = JSON.parse(readFileSync(new URL('../../../data/quiz.json', import.meta.url), 'utf8')) as { categories: { id: string }[] };
  for (const i of ALL_ITEMS) {
    const [r] = i.href.split('?') as [string];
    let m: RegExpExecArray | null;
    if ((m = /^#\/g\/(.+)$/.exec(r))) assert.ok(games.includes(`G('${m[1]}'`) || games.includes(`{ id: '${m[1]}'`), `게임 ${m[1]}`);
    else if ((m = /^#\/trivia\/(.+)$/.exec(r))) { assert.ok(quiz.categories.some((c) => c.id === m![1]), `퀴즈 ${m[1]}`); assert.match(r, /^#\/trivia\/([a-z0-9]{2,20})$/); }
    else if ((m = /^#\/arcade\/(.+)$/.exec(r))) assert.ok(arcade.includes(`id: '${m[1]}'`), `무료 게임 ${m[1]}`);
    else if ((m = /^#\/easy\/(.+)$/.exec(r))) assert.ok(main.includes(m[1]!), r);
    else if ((m = /^#\/fortune\/(.+)$/.exec(r))) assert.ok(main.includes(m[1]!), r);
    else assert.ok(main.includes(`case '${r}'`), `${i.name} ${r}`);
  }
});
test('상식 퀴즈 분야는 빠짐없이 메뉴에', () => {
  const quiz = JSON.parse(readFileSync(new URL('../../../data/quiz.json', import.meta.url), 'utf8')) as { categories: { id: string }[] };
  for (const c of quiz.categories) assert.ok(ALL_ITEMS.some((i) => i.href === `#/trivia/${c.id}`), c.id);
});
test('메뉴 그림은 모두 3D 그림 파일이 있음', () => {
  for (const g of MENU) for (const e of [g.em, ...g.subs.flatMap((s) => s.items.map((i) => i.em))])
    assert.ok(existsSync(new URL(`../public/3d/${emojiKey(e)}.webp`, import.meta.url)), `${e} ${emojiKey(e)}`);
  assert.equal(emojiKey('🎟️'), '1f39f');
  assert.equal(emojiKey('🧑‍🚀'), '1f9d1-200d-1f680');
});
test('초성 뽑기', () => { assert.equal(choseong('로또'), 'ㄹㄸ'); assert.equal(choseong('경매 A'), 'ㄱㅁ A'); });
test('검색: 이름 → 초성 → 태그 → 분류 이름', () => {
  assert.equal(searchMenu('로또')[0]!.href, '#/lotto');
  assert.ok(searchMenu('ㄱㅁ').some((i) => i.href === '#/live'));
  assert.ok(searchMenu('테트리스').some((i) => i.href === '#/g/blocks'));
  assert.ok(searchMenu('3D 게임').some((i) => i.href === '#/g/bowling3d'));
  assert.deepEqual(searchMenu('   '), []);
  assert.deepEqual(searchMenu('없는메뉴zz'), []);
  assert.deepEqual(pathOf('#/g/race3d'), ['게임', '3D 게임']);
});
test('최근 쓴 메뉴: 맨 앞, 중복 없음, 최대 개수', () => {
  let l: string[] = [];
  l = pushRecent(l, '#/lotto'); l = pushRecent(l, '#/live'); l = pushRecent(l, '#/lotto');
  assert.deepEqual(l, ['#/lotto', '#/live']);
  for (const i of ALL_ITEMS) l = pushRecent(l, i.href, 3);
  assert.equal(l.length, 3);
});
