import test from 'node:test';
import assert from 'node:assert/strict';
import { inviteIn, refIn } from '../src/ui/access-gate.ts';

test('초대 링크: 톡 초대 코드와 추천 코드를 함께 읽는다', () => {
  assert.equal(inviteIn('#/join?c=ABCD2345'), 'ABCD2345');
  assert.equal(inviteIn('#/join?c=ABCD2345&r=MJSVSSZ6'), 'ABCD2345');
  assert.equal(refIn('#/join?c=ABCD2345&r=MJSVSSZ6'), 'MJSVSSZ6');
  assert.equal(refIn('?kkb_inv=ABCD2345&kkb_ref=MJSVSSZ6'), 'MJSVSSZ6');
  assert.equal(refIn('#/join?c=ABCD2345&r=bad'), '');
  assert.equal(inviteIn('#/join?c=ABCD2345&x=1'), '');
});
