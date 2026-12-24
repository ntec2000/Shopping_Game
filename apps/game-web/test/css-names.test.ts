// 화면마다 css를 나눠 두고 필요할 때 불러온다. 짧은 이름이 두 화면에서 겹치면 나중에 불러온 모양이 앞 화면을 깨뜨린다(.mk: 이름 옆 계급과 동네 장터)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = /(^|[\\/])(styles|theme|v13|v15|design|system)\.css$/; // 앱 전체 바탕은 일부러 겹쳐 쓴다
test('짧은 클래스 이름은 한 화면에서만 정한다', () => {
  const src = fileURLToPath(new URL('../src/', import.meta.url)), at = new Map<string, string>(), twice: string[] = [];
  for (const f of readdirSync(src, { recursive: true }) as string[]) if (f.endsWith('.css') && !BASE.test(f)) {
    const css = readFileSync(src + f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const n of new Set([...css.matchAll(/(?:^|[{}])\s*\.([a-z][\w-]{0,3})\s*\{/g)].map((m) => m[1]!))) { if (at.has(n)) twice.push(`.${n}: ${at.get(n)}, ${f}`); else at.set(n, f); }
  }
  assert.deepEqual(twice, []);
});
