import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// story-gallery.ts는 화면 부품을 불러와서 node에서 바로 못 연다: 나누는 규칙만 글로 확인한다
const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
test('내 프로필과 프로필 설정은 늘 위에 있다', () => {
  const pals = src('pages/talk.ts'); assert.ok(pals.indexOf('talk-list fd-me') < pals.indexOf(", people, book, more, ad, hello]"), '친구 목록 위');
  const me = src('pages/me-talk.ts'), top = me.slice(me.indexOf('    top: ['), me.indexOf('    groups: ['));
  assert.ok(top.indexOf('프로필 설정') > 0 && top.indexOf('프로필 설정') < top.indexOf('album') && top.indexOf('album') < top.indexOf('d-kpi'), '프로필 → 설정 → 내 스토리 → 숫자');
});
