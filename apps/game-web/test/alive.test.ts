import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { saidDone } from '../src/ui/dom.ts';

test('끝났다는 말일 때만 단추에 체크를 띄운다', () => {
  for (const s of ['저장했어요', '주문했어요. 매장이 확인하면 상태가 바뀌어요', '보냈어요', '장바구니에 담았습니다. 완료']) assert.equal(saidDone(s), true, s);
  for (const s of ['이미 받았어요', '저장하지 못했어요', '먼저 로그인했어요', '준비 중이에요', '받을 것이 없었어요']) assert.equal(saidDone(s), false, s);
});

test('되돌릴 수 없는 일만 1초 꾹 누르게 한다', () => {
  // sure.ts는 화면 파일이라 규칙만 꺼내 본다
  const src = /FINAL = \/(.+)\/;/.exec(readFileSync(new URL('../src/ui/sure.ts', import.meta.url), 'utf8'))![1]!, FINAL = new RegExp(src);
  for (const s of ['지우면 되돌릴 수 없어요.', '이 사람을 내보낼까요?', '기록을 모두 지울까요?']) assert.ok(FINAL.test(s), s);
  for (const s of ['같은 시간에 일정이 있어요. 그래도 저장할까요?', '설문을 끝낼까요?']) assert.ok(!FINAL.test(s), s);
});
