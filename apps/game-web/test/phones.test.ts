import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PHONES, PHONES_MAX, phoneRows, phonesContent, readPhones, smsMany } from '../src/talk/kit/phones.ts';
test('연락처: 번호마다 한 줄, 같은 번호는 한 번, 번호가 아닌 것은 뺀다', () => {
  assert.deepEqual(phoneRows([{ name: '홍길동', phones: ['010-0000-0001', '01000000001', '02 000 0002'] }, { name: '김아무', phones: ['+82 10 0000 0003', '전화'] }, { phones: ['01000000004'] }]),
    [{ name: '01000000004', phone: '01000000004' }, { name: '김아무', phone: '+821000000003' }, { name: '홍길동', phone: '01000000001' }, { name: '홍길동', phone: '020000002' }]);
});
test('연락처 메시지: 보낸 것만 읽고, 남이 만든 이상한 값은 버린다', () => {
  const list = [{ name: '홍길동', phone: '01000000001' }]; assert.deepEqual(readPhones(phonesContent(list)), list);
  assert.deepEqual(readPhones({ [PHONES]: { items: [{ name: 'x', phone: 'javascript:alert(1)' }, null, 3, { name: 'a\u0000b', phone: '01000000001' }] } }), [{ name: 'a b', phone: '01000000001' }]);
  assert.equal(readPhones({ [PHONES]: { items: Array.from({ length: 99 }, () => list[0]) } }).length, PHONES_MAX); assert.deepEqual(readPhones({}), []);
});
test('여러 명 문자: 번호만 주소에 넣고 글은 인코딩', () => {
  const two = [{ name: '가', phone: '01000000001' }, { name: '나', phone: '01000000002' }]; assert.equal(smsMany(two, '안녕 &', false), 'sms:01000000001,01000000002?body=%EC%95%88%EB%85%95%20%26');
  assert.match(smsMany(two, 'a', true), /^sms:\/open\?addresses=01000000001,01000000002&body=a$/);
});
