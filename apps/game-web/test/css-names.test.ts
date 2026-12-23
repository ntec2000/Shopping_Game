import assert from 'node:assert/strict'; import fs from 'node:fs'; import { test } from 'node:test';
/** 화면마다 따로 불러오는 CSS는 다른 화면으로 가도 남는다. 가게 화면이 쓰는 .sh를 다른 파일이 다시 정하면 바탕이 바뀐다 */
test('가게 화면의 .sh는 shops.css만 정한다', () => {
  const dir = new URL('../src/', import.meta.url), files = fs.readdirSync(dir).filter((f) => f.endsWith('.css'));
  assert.deepEqual(files.filter((f) => /(^|\})\s*\.sh\s*\{/m.test(fs.readFileSync(new URL(f, dir), 'utf8'))), ['shops.css']);
});
