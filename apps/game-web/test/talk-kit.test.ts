import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unreadCounts, myReadPosition, buildRows, listTime, timeLabel, dayLabel, suggest, toContent, mentionsMe, replyContent, replyTo, stripFallback, preview } from '../src/talk/kit/index.ts';

const T = Date.UTC(2026, 11, 18, 13, 30); // KST 12-18 22:30 금

test('안 읽은 사람 수: 보낸 사람 빼고, 마지막 읽음 앞은 읽은 것', () => {
  const ev = [{ id: '$1', sender: '@a' }, { id: '$2', sender: '@b' }, { id: '$3', sender: '@a' }];
  const read = new Map([['@a', '$3'], ['@b', '$2'], ['@c', '$1']]);
  const n = unreadCounts(ev, ['@a', '@b', '@c'], read);
  assert.equal(n.get('$1'), 0);
  assert.equal(n.get('$2'), 1); // c만 안 읽음
  assert.equal(n.get('$3'), 2); // b, c
  assert.equal(unreadCounts(ev, ['@a', '@d'], new Map()).get('$1'), 1); // 읽음 정보 없음
});

test('내가 보낸 메시지까지는 읽은 위치로 본다', () => {
  const ev = [{ id: '$1', sender: '@b' }, { id: '$2', sender: '@me' }, { id: '$3', sender: '@b' }];
  assert.equal(myReadPosition(ev, '@me', '$1'), '$2');
  assert.equal(myReadPosition(ev, '@me', '$3'), '$3');
  assert.equal(myReadPosition([{ id: '$1', sender: '@b' }], '@me', undefined), undefined);
});

test('날짜 구분선과 같은 분 메시지 묶기', () => {
  const m = [
    { id: '1', sender: '@b', ts: T - 86_400_000 },
    { id: '2', sender: '@b', ts: T }, { id: '3', sender: '@b', ts: T + 20_000 },
    { id: '4', sender: '@me', ts: T + 30_000 }, { id: '5', sender: '@b', ts: T + 90_000 },
  ];
  const rows = buildRows(m, '@me');
  assert.deepEqual(rows.map((r) => r.kind === 'day' ? 'D' : r.key), ['D', '1', 'D', '2', '3', '4', '5']);
  const msg = (k: string) => rows.find((r) => r.kind === 'msg' && r.key === k) as Extract<(typeof rows)[number], { kind: 'msg' }>;
  assert.equal(msg('2').showName, true); assert.equal(msg('2').showTime, false);
  assert.equal(msg('3').showName, false); assert.equal(msg('3').showTime, true);
  assert.equal(msg('4').mine, true); assert.equal(msg('4').showName, false);
  assert.equal(msg('5').showName, true);
  assert.equal((rows[2] as { label: string }).label, '2026년 12월 18일 금요일');
});

test('시각 표시 (KST)', () => {
  assert.equal(timeLabel(T), '오후 10:30');
  assert.equal(timeLabel(Date.UTC(2026, 11, 18, 15, 5)), '오전 12:05');
  assert.equal(dayLabel(Date.UTC(2026, 11, 18, 15, 5)), '2026년 12월 19일 토요일');
  assert.equal(listTime(T - 60_000, T), '오후 10:29');
  assert.equal(listTime(T - 86_400_000, T), '어제');
  assert.equal(listTime(Date.UTC(2026, 2, 3, 3), T), '3월 3일');
  assert.equal(listTime(Date.UTC(2025, 11, 3, 3), T), '2025. 12. 3.');
});

const people = [{ userId: '@me:t', name: '나' }, { userId: '@m:t', name: '민수' }, { userId: '@mj:t', name: '민수진' }, { userId: '@j:t', name: '지유' }];

test('멘션 자동 완성', () => {
  assert.deepEqual(suggest('안녕 @민', 5, people, '@me:t')?.list.map((x) => x.name), ['민수', '민수진']);
  assert.equal(suggest('안녕 @민', 5, people, '@me:t')?.start, 3);
  assert.equal(suggest('mail@민', 6, people, '@me:t'), null); // 단어 중간 @
  assert.equal(suggest('@나', 2, people, '@me:t'), null); // 나는 빼기
});

test('멘션 내용: 긴 이름 먼저, HTML 이스케이프, m.mentions', () => {
  const c = toContent('@민수진 <b>와 @민수 @민수', people, '@me:t');
  assert.deepEqual(c['m.mentions'].user_ids, ['@mj:t', '@m:t']);
  assert.equal(c.body, '민수진 <b>와 민수 민수');
  assert.equal(c.formatted_body, '<a href="https://matrix.to/#/%40mj%3At">민수진</a> &lt;b&gt;와 <a href="https://matrix.to/#/%40m%3At">민수</a> <a href="https://matrix.to/#/%40m%3At">민수</a>');
  const p = toContent('a@지유 그냥', people, '@me:t');
  assert.deepEqual(p['m.mentions'].user_ids, []); assert.equal(p.formatted_body, undefined);
  assert.equal(mentionsMe(c, '@m:t'), true);
  assert.equal(mentionsMe({ body: '@m:t' }, '@m:t'), false);
});

test('답장', () => {
  const c = replyContent('좋아요', { eventId: '$abc', sender: '@j:t', body: '내일 볼까?' });
  assert.equal(replyTo(c), '$abc');
  assert.deepEqual(c['m.mentions'].user_ids, ['@j:t']);
  assert.equal(replyTo({ 'm.relates_to': { 'm.in_reply_to': { event_id: 'javascript:x' } } }), null);
  assert.equal(stripFallback('> <@j:t> 내일 볼까?\n> 응\n\n좋아요'), '좋아요');
  assert.equal(stripFallback('> 인용 아님 없이\n본문'), '본문');
  assert.equal(stripFallback('그냥 글'), '그냥 글');
  assert.equal(preview('x'.repeat(50)).length, 40);
});
