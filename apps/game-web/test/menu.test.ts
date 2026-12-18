import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_ITEMS, MENU, choseong, searchMenu } from '../src/menu/catalog.ts';
import { pushRecent } from '../src/menu/recent.ts';
import { ART } from '../src/ui/art.ts';
import { readFileSync } from 'node:fs';

test('메뉴 주소는 겹치지 않고 그림은 모두 있음', () => {
  assert.equal(new Set(ALL_ITEMS.map((i) => i.href)).size, ALL_ITEMS.length);
  for (const i of ALL_ITEMS) assert.ok(i.art in ART, i.name);
  assert.ok(MENU.every((g) => g.items.length > 0));
});
test('메뉴 주소는 모두 실제 화면으로 이어짐', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  for (const i of ALL_ITEMS) {
    const r = i.href.split('?')[0]!;
    assert.ok(main.includes(`case '${r}'`), `${i.name} ${r}`);
  }
});
test('초성 뽑기', () => {
  assert.equal(choseong('로또'), 'ㄹㄸ');
  assert.equal(choseong('경매 A'), 'ㄱㅁ A');
});
test('검색: 이름 앞부분 → 포함 → 초성 → 태그 순서', () => {
  assert.equal(searchMenu('로또')[0]!.href, '#/lotto');
  assert.ok(searchMenu('ㄱㅁ').some((i) => i.href === '#/live'));
  assert.ok(searchMenu('바둑').some((i) => i.href === '#/play?tab=board'));
  assert.equal(searchMenu('경매')[0]!.name.startsWith('경매'), true);
  assert.deepEqual(searchMenu('   '), []);
  assert.deepEqual(searchMenu('없는메뉴zz'), []);
});
test('최근 쓴 메뉴: 맨 앞, 중복 없음, 최대 개수', () => {
  let l: string[] = [];
  l = pushRecent(l, '#/lotto'); l = pushRecent(l, '#/live'); l = pushRecent(l, '#/lotto');
  assert.deepEqual(l, ['#/lotto', '#/live']);
  for (const i of ALL_ITEMS) l = pushRecent(l, i.href, 3);
  assert.equal(l.length, 3);
});
