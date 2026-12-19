import { test } from 'node:test';
import assert from 'node:assert/strict';
import { membershipTransition as change } from '../src/community/policy.ts';

test('모임: 공개 신청과 공개·비공개 초대 모두 관리자 승인 전에는 대기한다', () => {
  assert.equal(change('none', 'request', { visibility: 'public' }), 'pending');
  for (const visibility of ['public', 'private'] as const) {
    assert.equal(change('none', 'accept-invite', { visibility }), 'pending');
    assert.throws(() => change('pending', 'approve', { visibility }), /ADMIN_REQUIRED/);
    assert.equal(change('pending', 'approve', { visibility, isAdmin: true }), 'member');
  }
  assert.throws(() => change('none', 'request', { visibility: 'private' }), /INVITE_REQUIRED/);
});

test('모임: 승인·거절은 대기자에게만 적용하며 중복 가입을 막는다', () => {
  assert.equal(change('pending', 'reject', { visibility: 'public', isAdmin: true }), 'rejected');
  assert.equal(change('rejected', 'request', { visibility: 'public' }), 'pending');
  assert.equal(change('member', 'leave', { visibility: 'private' }), 'left');
  assert.throws(() => change('member', 'accept-invite', { visibility: 'public' }), /ALREADY_MEMBER/);
  assert.throws(() => change('member', 'approve', { visibility: 'public', isAdmin: true }), /NOT_PENDING/);
});
