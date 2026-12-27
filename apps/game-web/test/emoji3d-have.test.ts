import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

test('3D 그림 목록이 public/3d 폴더와 같다', () => {
  const have = readdirSync(new URL('../public/3d/', import.meta.url)).filter((n) => n.endsWith('.webp')).map((n) => n.slice(0, -5)).sort().join(' ');
  const src = readFileSync(new URL('../src/ui/emoji3d.ts', import.meta.url), 'utf8');
  assert.equal(/new Set\('([^']*)'/.exec(src)?.[1], have);
});
