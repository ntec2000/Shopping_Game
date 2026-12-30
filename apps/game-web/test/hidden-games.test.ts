import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { HIDDEN_GAMES, hiddenHref } from '../src/games/hidden.ts';
import { ALL_ITEMS, MENU, findItem, searchMenu } from '../src/menu/catalog.ts';

const src = new URL('../src/', import.meta.url), text = (p: string) => readFileSync(new URL(p, src), 'utf8');

test('숨긴 게임: 전체 메뉴와 검색, 개수에 나오지 않는다', () => {
  assert.ok(HIDDEN_GAMES.size > 0);
  assert.ok(!ALL_ITEMS.some((i) => hiddenHref(i.href)));
  assert.ok(!MENU.some((g) => g.subs.some((s) => !s.items.length)), '빈 묶음이 남으면 안 된다');
  const names = [...text('menu/catalog.ts').matchAll(/I\(g\('([^']+)'\), '([^']+)'/g)].filter((m) => HIDDEN_GAMES.has(m[1]!));
  assert.ok(names.length > 0);
  for (const [, id, name] of names) { assert.equal(findItem(`#/g/${id}`), undefined); for (const q of [id!, name!]) assert.ok(!searchMenu(q).some((i) => hiddenHref(i.href)), q); }
});
test('숨긴 게임: 추천 칸에 직접 적은 게임이 없다', () => {
  const files = ['pages', 'ui', 'talk', 'market', 'extras', 'shop'].flatMap((d) => { try { return readdirSync(new URL(`${d}/`, src)).filter((f) => f.endsWith('.ts')).map((f) => `${d}/${f}`); } catch { return []; } });
  assert.ok(files.includes('pages/home-top.ts') && files.includes('pages/home-more.ts'));
  for (const f of files) {
    const s = text(f);
    for (const m of s.matchAll(/#\/g\/([a-z0-9-]+)/g)) assert.ok(!HIDDEN_GAMES.has(m[1]!), `${f}: ${m[0]}`);
    const hot = /const HOT\b[^=]*=([\s\S]*?);\n/.exec(s)?.[1] ?? '';
    for (const m of hot.matchAll(/\['([a-z0-9-]+)'/g)) assert.ok(!HIDDEN_GAMES.has(m[1]!), `${f}: ${m[1]}`);
  }
});
