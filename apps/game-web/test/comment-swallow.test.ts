// 한 줄 주석 뒤에 붙은 코드는 조용히 사라진다(1859·2157 때 .catch가 주석에 묻힘). 한글 설명 다음에 코드가 이어지면 실패
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CODE = /(\.(catch|then|finally)\(|\)\s*;\s*$|\}\)\s*;?\s*$|=>\s*\{|\bawait\s|\btry\s*\{|\bif\s*\(|\b(const|let)\s+\w+\s*=|\w\s*=\s*[\w.]+\(|\breturn\s+\w)/;
function scan(dir: string, out: string[]) {
  for (const f of readdirSync(dir)) {
    const q = join(dir, f);
    if (statSync(q).isDirectory()) { scan(q, out); continue; }
    if (!q.endsWith('.ts')) continue;
    readFileSync(q, 'utf8').split('\n').forEach((l, i) => {
      const m = /\/\/ ([가-힣].*)$/.exec(l);
      if (m && CODE.test(m[1]!)) out.push(`${q}:${i + 1}`);
    });
  }
}
test('주석이 코드를 삼키지 않는다', () => {
  const out: string[] = [];
  scan(fileURLToPath(new URL('../src', import.meta.url)), out);
  assert.deepEqual(out, []);
});
