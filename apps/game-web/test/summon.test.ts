import { test } from 'node:test'; import assert from 'node:assert/strict';
import { readSummon, SUMMON, summonContent, summonUsed, summonWrong, type Summon } from '../src/talk/summon-data.ts';
const now = Date.UTC(2026, 11, 20, 3), s: Summon = { route: '#/live', title: '에어프라이어', at: now + 600_000 };
test('긴급 호출 카드: 경매 화면 주소와 시각이 맞을 때만 읽는다', () => {
  const c = summonContent(s); assert.equal(readSummon(c)?.route, '#/live'); assert.equal(readSummon(c)?.at, s.at); assert.match(c.body, /긴급 호출/);
  assert.equal(readSummon(undefined), null); assert.equal(readSummon({ msgtype: 'm.text', body: 'x', [SUMMON]: { at: 1 } }), null);
  for (const at of [NaN, -1, 9e15, '1']) assert.equal(readSummon({ ...c, [SUMMON]: { at } }), null);
});
test('긴급 호출: 같은 경매 한 번, 하루 3번, 다음 날 다시, 알림 끔 설정은 그대로', () => {
  let v: Record<string, unknown> | undefined = { off: true };
  for (let i = 0; i < 3; i++) { const x = { ...s, at: s.at + i }; assert.equal(summonWrong(v, x, now), ''); v = summonUsed(v, x, now); assert.match(summonWrong(v, x, now), /이미 불렀어요/); }
  assert.match(summonWrong(v, { ...s, at: s.at + 9 }, now), /하루 3번/); assert.equal(v?.off, true);
  const next = now + 86_400_000; assert.equal(summonWrong(v, { ...s, at: next + 1 }, next), ''); assert.match(summonWrong(undefined, s, s.at), /지난/);
});
