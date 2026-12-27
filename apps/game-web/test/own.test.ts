import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BUDGET, cardOf, cleanCard, cleanLog, cleanMoney, findCards, careOf, lastMet, moneyCsv, monthOf, NAMECARD, parseCard, parseReceipt, petDue, toVcard, type PetLog } from '../src/talk/app/own.ts';
import { pack, seal, unpack, unseal } from '../src/talk/vault.ts';

test('명함 글자에서 칸 나누기', () => {
  assert.deepEqual(parseCard('주식회사 예시상사\n홍 길 동 / 영업팀 과장\nM. 010-0000-1234\nTel 02.000.5678  Fax 02-000-9999\nhong@example.com\nwww.example.com\n서울시 예시구 보기로 12, 3층'),
    { company: '주식회사 예시상사', name: '홍길동', title: '영업팀 과장', phone: '010-0000-1234', tel: '02-000-5678', email: 'hong@example.com', web: 'www.example.com', address: '서울시 예시구 보기로 12, 3층' });
  assert.deepEqual(parseCard('김예시\n대표이사\n010 0000 0001'), { name: '김예시', title: '대표이사', phone: '010-0000-0001' });
  assert.deepEqual(parseCard(''), {});
});
test('QR 명함: 내보낸 것을 그대로 다시 읽고 줄바꿈으로 칸을 끼워 넣지 못함', () => {
  const c = cleanCard({ name: '홍;길,동\nTEL:999', en: 'HONG', company: '예시\\상사', title: '과장', phone: '010-0000-1234', tel: '02-000-5678', email: 'a@example.com', address: '서울, 보기로 1', web: 'https://example.com/a' }), v = toVcard(c);
  assert.equal(v.split('\r\n').filter((x) => x.startsWith('TEL')).length, 2);
  const { id: _i, tags: _t, memo: _m, photo: _p, user: _u, at: _a, mine: _n, sns: _s, birth: _b, every: _e, met: _g, look: _l, tone: _o, logo: _q, ...info } = c; assert.deepEqual(parseCard(v), info);
  assert.equal(parseCard(toVcard({ ...c, sns: 'https://example.com/me' })).sns, 'https://example.com/me');
  assert.deepEqual(parseCard('MECARD:N:김예시;TEL:01000001234;EMAIL:k@example.com;;'), { name: '김예시', phone: '01000001234', email: 'k@example.com' });
  assert.equal(cardOf({ [NAMECARD]: { name: '  ' } }), null); assert.equal(cardOf({ [NAMECARD]: [] }), null); assert.equal(cardOf({ [NAMECARD]: { name: '홍', photo: 'x' } })!.name, '홍');
  assert.equal(cleanCard({ photo: 'javascript:1', user: 'x' }).photo, '');
  const rows = [c, cleanCard({ name: '김예시', tags: ['거래처', '거래처'] }), cleanCard({ name: '나', mine: true })];
  assert.deepEqual([findCards(rows, '01000001234').length, findCards(rows, '', '거래처').length, findCards(rows, '').length], [1, 1, 2]);
});
test('가계부: 달 합계, 예산, 영수증, 표 파일', () => {
  const m = (date: string, amount: unknown, cat: string, memo = '') => cleanMoney({ date, amount, cat, memo });
  const rows = [m('2026-12-01', '12,000원', 'food'), m('2026-12-03', 3000, 'cafe', '=1+1'), m('2026-12-05', 8000, 'food'), m('2026-12-10', 100000, 'pay'), m('2026-11-30', 999, 'etc'), { ...m('2026-12-01', 1, 'etc'), id: BUDGET, budget: 50000 }];
  const s = monthOf(rows, '2026-12'); assert.deepEqual([s.in, s.out, s.left, s.by, s.list.length], [100000, 23000, 27000, [['food', 20000], ['cafe', 3000]], 4]);
  assert.throws(() => m('2026-02-30', 1, 'food')); assert.throws(() => m('2026-12-01', '-5', 'food')); assert.throws(() => m('2026-12-01', 'abc', 'food'));
  assert.match(moneyCsv(rows), /"'=1\+1"/); assert.equal(moneyCsv(rows).split('\r\n').length, 6);
  assert.deepEqual(parseReceipt('예시 분식\n사업자 000-00-00000\n2026-12-20 12:31\n김밥 2 7,000\n합 계 11,500\n받을금액 11,000\n승인번호 12345678'), { memo: '예시 분식', date: '2026-12-20', amount: 11000 });
  assert.deepEqual(parseReceipt('아무 글'), { memo: '아무 글' });
});
test('반려동물: 다시 맞으면 지난 예정은 사라짐', () => {
  const l = (kind: string, date: string, next = ''): PetLog => cleanLog({ pet: 'p1', kind, date, next });
  assert.deepEqual(petDue([l('shot', '2026-01-01', '2026-02-01'), l('shot', '2026-02-02', '2026-03-01'), l('vet', '2026-01-05', '2026-01-20')], 'p1').map((x) => x.next), ['2026-01-20', '2026-03-01']);
  assert.throws(() => l('shot', '2026-01-02', '2026-01-01')); assert.throws(() => l('weight', '2026-01-02'));
});
test('잠금 저장소: 바뀐 내용과 틀린 비밀번호는 열리지 않음', async () => {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']), s = await seal(key, { a: '명함' });
  assert.deepEqual(await unseal(key, s), { a: '명함' }); s[20]! ^= 1; await assert.rejects(unseal(key, s));
  const f = await pack('비밀번호여덟글자', [1, 2]); assert.deepEqual(await unpack('비밀번호여덟글자', f), [1, 2]); await assert.rejects(unpack('다른비밀번호여덟', f), /비밀번호/);
  await assert.rejects(unpack('x', new Blob(['hello'])), /백업 파일/); await assert.rejects(pack('짧음', []), /여덟/);
});

test('인맥: 생일과 안부 챙기기, 만난 기록', () => {
  const c = cleanCard({ name: '김예시', at: Date.parse('2026-01-31T01:00:00Z'), every: 1, birth: '02-29', met: [{ d: '2026-01-10', place: '예시 전시장' }, { d: '엉터리' }, { d: '2026-01-31', place: '카페', note: '견적 이야기' }] });
  assert.deepEqual(c.met.map((x) => x.d), ['2026-01-31', '2026-01-10']); assert.equal(lastMet(c), '2026-01-31');
  assert.deepEqual(careOf([c], '2026-02-20'), []);
  assert.deepEqual(careOf([c], '2026-02-28').map((x) => [x.kind, x.left]), [['birthday', 0], ['hello', 0]]);
  assert.deepEqual(careOf([c], '2028-02-27').map((x) => [x.kind, x.left])[0], ['birthday', 2]);
  assert.deepEqual(careOf([cleanCard({ ...c, mine: true })], '2026-02-28'), []);
  assert.equal(findCards([c], '전시장').length, 1); const bad = cleanCard({ birth: '02-30', every: 5 }); assert.equal(bad.birth, ''); assert.equal(bad.every, 0);
  assert.equal(lastMet(cleanCard({ at: Date.parse('2026-05-01T20:00:00Z') })), '2026-05-02');
});
test('명함 모양은 정해진 값과 작은 그림만 받는다', () => {
  const c = cardOf({ [NAMECARD]: { name: '홍', en: 'HONG', look: 'toString', tone: 'red', logo: 'https://evil.example/a.png' } })!;
  assert.deepEqual([c.en, c.look, c.tone, c.logo], ['HONG', 'light', 'red', '']);
  assert.equal(cardOf({ [NAMECARD]: { name: '홍', logo: `data:image/png;base64,${'A'.repeat(40_001)}` } })!.logo, '');
});
test('말풍선 색은 말풍선 글에만 칠한다(카드 속 글에 걸리면 글자가 잘린다)', () => {
  for (const f of ['talk.css', 'v15.css']) for (const r of readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8').match(/[^{}]*\{[^{}]*\}/g) ?? []) if (/\.talk-log( \.is-me)? p\s*\{/.test(r)) assert.doesNotMatch(r, /padding|background/, r.trim().slice(0, 80));
});
