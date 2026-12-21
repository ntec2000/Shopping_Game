import assert from 'node:assert/strict';
import test from 'node:test';
import { entries, readCards, smsLink } from '../src/talk/kit/phonebook.ts';

test('연락처 파일: 아이폰과 안드로이드 모양, 접힌 줄, 한글 부호를 읽고 번호 없는 카드는 뺀다', () => {
  const v3 = 'BEGIN:VCARD\r\nVERSION:3.0\r\nN:김;민수;;;\r\nFN:김민수\\, 과장\r\nitem1.TEL;type=pref:010-1234-\r\n 5678\r\nTEL;TYPE=WORK:02-123-4567\r\nEND:VCARD\r\n';
  const v21 = 'BEGIN:VCARD\nVERSION:2.1\nN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=ED=99=8D;=EA=B8=B8=\n=EB=8F=99;;;\nTEL;CELL:+82 10 9999 8888\nEND:VCARD\n';
  const v4 = 'BEGIN:VCARD\nVERSION:4.0\nFN:Ana\nTEL;VALUE=uri:tel:+1-202-555-0100\nEND:VCARD\nBEGIN:VCARD\nFN:번호 없음\nEND:VCARD\n';
  assert.deepEqual(readCards(v3 + v21 + v4), [{ name: '김민수, 과장', phones: ['010-1234-5678', '02-123-4567'] }, { name: '홍길동', phones: ['+82 10 9999 8888'] }, { name: 'Ana', phones: ['+1-202-555-0100'] }]);
  assert.deepEqual(readCards('엉뚱한 파일'), []);
});
test('보낼 값: 서버(Phonebook.php)와 같은 해시, 같은 번호는 한 번, 집 전화는 빼기', async () => {
  const r = await entries([{ name: ' 길동 ', phones: ['010-1234-5678', '+82 10-1234-5678', '02-123-4567', '없음'] }, { phones: ['01012345678'] }]);
  assert.deepEqual(r, [{ hash: 'a5nRxdETG2B4S1g5sv3tORBxRuGS1SBLmvUAN196zPc', name: '길동', phone: '821012345678' }]);
});
test('문자 초대: 글의 특수 글자가 주소를 깨지 않는다', () => {
  assert.equal(smsLink('821012345678', '친구해요! a&b#c'), `sms:+821012345678?&body=${encodeURIComponent('친구해요! a&b#c')}`);
});
import { due, readSync, toAdd } from '../src/talk/kit/phone-sync.ts';
test('자동 동기화: 나, 친구, 차단, 전에 더한 사람은 다시 넣지 않고 하루 한 번만', () => {
  const hits = ['@me:x', '@old:x', '@bad:x', '@gone:x', '@new:x', '@new:x'].map((id) => ({ id }));
  assert.deepEqual(toAdd(hits, '@me:x', { '@old:x': {} }, ['@bad:x'], ['@gone:x']), [{ id: '@new:x' }]);
  const s = readSync(JSON.stringify({ on: true, at: 1000, seen: ['@a:x', 3] }))!; assert.deepEqual(s.seen, ['@a:x']);
  assert.ok(!due(s, 1000 + 3600_000) && due(s, 1000 + 21 * 3600_000) && due(s, 0) && !due({ ...s, on: false }, 1e12) && !due(null, 1));
  assert.equal(readSync('{엉뚱'), null);
});
