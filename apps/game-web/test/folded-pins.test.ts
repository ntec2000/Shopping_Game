import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldedPins } from '../src/talk/folded-pins.ts';
import { globals } from './fake-dom.ts';
test('공지 접기는 잘못된 저장값과 접근 차단에도 배열을 돌려준다', (t) => {
  let value = '', blocked = false;
  globals(t, { localStorage: { getItem: () => { if (blocked) throw new Error('blocked'); return value; } } });
  for (value of ['null', '{}', '123', '"text"', 'bad']) assert.deepEqual(foldedPins(), []);
  value = '["a",null,1,"b"]'; assert.deepEqual(foldedPins(), ['a', 'b']);
  blocked = true;
  assert.deepEqual(foldedPins(), []);
});
