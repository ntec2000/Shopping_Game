import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { fileOf, SONGS } from '../src/ui/songs.ts';
import { readLook } from '../src/talk/look-data.ts';

const pub = new URL('../public/', import.meta.url);
test('음악 목록: 다시 나눠 줘도 되는 라이선스만, 만든 사람과 원본 주소가 있고 파일도 있음', () => {
  for (const [id, s] of Object.entries(SONGS)) {
    assert.ok(['pd', 'cc0', 'by'].includes(s.lic), `${id} 라이선스`); assert.ok(s.n && s.by && s.cat, id); assert.match(s.src, /^https:\/\//, id);
    const f = new URL(fileOf(id), pub); assert.ok(existsSync(f), `${id} 파일 없음`); assert.ok(statSync(f).size < 2_000_000, `${id} 너무 큼`);
  }
});
test('음악 폴더: 목록에 없는 파일은 두지 않음', () => {
  const want = new Set(Object.keys(SONGS).map((id) => new URL(fileOf(id), pub).pathname));
  for (const f of readdirSync(new URL('music/', pub), { recursive: true }) as string[]) if (f.includes('.')) assert.ok(want.has(new URL(`music/${f}`, pub).pathname), f);
});
test('예전에 앱이 만든 소리를 고른 프로필은 음악 없음으로 읽음', () => {
  for (const old of ['morning', 'cafe', 'focus', 'night', 'market', 'rain', 'game', 'sleep']) assert.equal(readLook({ music: old, fx: 'snow' }).music, undefined);
  assert.equal(readLook({ music: 'c00' }).music, 'c00');
});
