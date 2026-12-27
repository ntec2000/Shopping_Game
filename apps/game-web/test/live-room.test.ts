import test from 'node:test';
import assert from 'node:assert/strict';
import { firstRule, may, readInk, readLive, readPage, readRule } from '../src/talk/p2p/live.ts';

test('라이브 안내: 번호와 종류를 확인하고 제목을 다듬는다', () => {
  assert.deepEqual(readLive({ id: 'abcdefgh12', kind: 'meeting', title: ' 주간\u202E 회의 ' }), { id: 'abcdefgh12', kind: 'meeting', title: '주간 회의' });
  for (const bad of [null, {}, { id: 'x', kind: 'meeting' }, { id: 'abcdefgh12', kind: 'toString' }, { id: '../../etc1', kind: 'seminar' }]) assert.equal(readLive(bad), null);
});
test('권한: 세미나와 방송은 진행자와 발표자만 말하고, 내보낸 사람은 다시 못 들어온다', () => {
  const r = firstRule('seminar'), all = { host: false, talk: false, share: false, draw: false, enter: true };
  assert.deepEqual(may('@a:t', false, r), all); assert.deepEqual(may('@h:t', true, r), { host: true, talk: true, share: true, draw: true, enter: true });
  assert.equal(may('@a:t', false, { ...r, speakers: ['@a:t'] }).share, true); assert.equal(may('@a:t', false, firstRule('meeting')).talk, true);
  const out = { ...firstRule('meeting'), out: ['@a:t'], ok: ['@a:t'], speakers: ['@a:t'] }; assert.deepEqual(may('@a:t', false, out, true), { ...all, enter: false });
  assert.equal(may('@h:t', true, { ...out, out: ['@h:t'] }).talk, true, '진행자끼리는 내보낼 수 없다');
});
test('잠그거나 대기실을 켜면 새 사람만 막고, 허락한 사람은 들어온다', () => {
  for (const part of [{ lock: true }, { wait: true }]) { const r = { ...firstRule('meeting'), ...part }; assert.equal(may('@a:t', false, r).enter, false); assert.equal(may('@a:t', false, r, true).enter, true); assert.equal(may('@a:t', false, { ...r, ok: ['@a:t'] }).enter, true); assert.equal(may('@h:t', true, r).enter, true); }
});
test('받은 규칙, 판서, 자료는 모양과 크기를 확인한다', () => {
  assert.deepEqual(readRule({ talk: 'yes', lock: true, speakers: ['@a:t', '@a:t', 3, 'x'] }), { ...firstRule('seminar'), lock: true, speakers: ['@a:t'] }); assert.equal(readRule(3), null);
  assert.ok(readInk({ c: 0, w: 1, p: [0, 1, .5, .5] })); for (const p of [[0], [0, 2], [0, NaN], Array(402).fill(0)]) assert.equal(readInk({ c: 0, w: 1, p }), null);
  assert.ok(readPage({ img: 'data:image/jpeg;base64,AAAA', n: 1, of: 2 })); for (const x of [{ img: 'https://a/b.jpg', n: 1, of: 1 }, { img: 'data:image/svg+xml;base64,AAAA', n: 1, of: 1 }, { img: 'data:image/jpeg;base64,AAAA', n: 3, of: 2 }]) assert.equal(readPage(x), null);
});
