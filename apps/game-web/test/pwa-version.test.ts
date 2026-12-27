import assert from 'node:assert/strict';
import test from 'node:test';
import { newMain } from '../src/ui/pwa.ts';

test('새 버전: 첫 파일 이름이 다를 때만 알리고, 오류 화면은 새 버전으로 보지 않는다', () => {
  const page = '<script type="module" crossorigin src="./assets/main-Bb_2-x.js"></script>';
  assert.equal(newMain(page, 'main-Aa1.js'), 'main-Bb_2-x.js');
  assert.equal(newMain(page, 'main-Bb_2-x.js'), null);
  assert.equal(newMain('<h1>503</h1>', 'main-Aa1.js'), null);
  assert.equal(newMain('', 'main-Aa1.js'), null);
});
