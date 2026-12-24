import test from 'node:test';
import assert from 'node:assert/strict';
import { readRich, richText, plainRich } from '../src/ui/rich.ts';

test('꾸민 글: 계약 밖의 값은 버리고, https 링크만, 크기 10~48, 색은 #RRGGBB', () => {
  const ps = readRich([{ align: 'center', kind: 'quote', runs: [{ text: '안녕', bold: true, size: 60, color: 'red', link: 'javascript:alert(1)', onclick: 'x' }, { text: '링크', link: 'https://example.com/a', highlight: '#fef08a', size: 22 }] }, { kind: 'script', runs: [{ text: '' }] }, 'x']);
  assert.deepEqual(ps, [{ align: 'center', kind: 'quote', runs: [{ text: '안녕', bold: true }, { text: '링크', size: 22, highlight: '#fef08a', link: 'https://example.com/a' }] }]);
  assert.equal(readRich(Array.from({ length: 150 }, () => ({ runs: [{ text: 'a' }] }))).length, 100);
  assert.equal(richText(plainRich('가\n나')), '가\n나');
});

test('꾸민 글의 전화번호도 가린다: 한 조각, 여러 조각에 나뉜 번호, 모양은 그대로', async () => {
  const { maskRich } = await import('../src/talk/app/safety.ts');
  const one = maskRich(readRich([{ runs: [{ text: '연락 010-1234-5678 주세요', bold: true }] }]));
  assert.equal(richText(one), '연락 ***-****-**** 주세요'); assert.equal(one[0]!.runs[0]!.bold, true);
  const split = maskRich(readRich([{ runs: [{ text: '번호 010' }, { text: '1234', color: '#e11d48' }, { text: '5678 끝' }] }]));
  assert.equal(richText(split), '번호 *********** 끝'); assert.equal(split[0]!.runs[1]!.color, '#e11d48'); assert.ok(!/\d{4}/.test(richText(split)));
  const mail = maskRich(readRich([{ runs: [{ text: 'a.b@ex' }, { text: 'ample.com' }] }]));
  assert.ok(!richText(mail).includes('ample')); const plain = readRich([{ runs: [{ text: '그냥 글' }] }]); assert.deepEqual(maskRich(plain)[0], plain[0]);
});
test('옛 글의 흰 형광펜은 버린다', () => {
  assert.equal(readRich([{ runs: [{ text: 'a', highlight: '#FFFFFF' }] }])[0]!.runs[0]!.highlight, undefined);
  assert.equal(readRich([{ runs: [{ text: 'a', highlight: '#fef08a' }] }])[0]!.runs[0]!.highlight, '#fef08a');
});

/** 쓰는 칸을 흉내 낸 아주 작은 DOM: 글자 노드, span/b, div. 굵게(b)만 모양으로 읽는다 */
type FNode = { nodeType: number; nodeName: string; tagName?: string; textContent?: string; parentElement?: FNode; childNodes: FNode[]; children?: FNode[]; closest: () => null; getAttribute: () => null };
const txt = (t: string): FNode => ({ nodeType: 3, nodeName: '#text', textContent: t, childNodes: [], closest: () => null, getAttribute: () => null });
const el = (tag: string, ...kids: FNode[]): FNode => { const e: FNode = { nodeType: 1, nodeName: tag, tagName: tag, childNodes: kids, children: kids.filter((k) => k.nodeType === 1), closest: () => null, getAttribute: () => null }; kids.forEach((k) => { k.parentElement = e; }); return e; };
const fakeStyle = (e: FNode) => ({ color: 'rgb(0, 0, 0)', fontSize: '16px', backgroundColor: 'rgb(255, 255, 255)', textAlign: 'start', fontWeight: e.tagName === 'B' ? '700' : '400', fontStyle: 'normal', textDecorationLine: 'none' });
const readFake = async (root: FNode) => { const g = globalThis as Record<string, unknown>; g.getComputedStyle = fakeStyle; try { const { readEditor } = await import('../src/ui/rich.ts'); return readEditor(root as unknown as HTMLElement); } finally { delete g.getComputedStyle; } };

test('첫 줄에서 낱말 하나만 굵게 해도 한 문단으로, 보이지 않는 글자는 지운다', async () => {
  const ps = await readFake(el('DIV', txt('오늘 '), el('B', txt('정말\u200b')), txt(' 맑은 날'), el('DIV', txt('둘째 줄'))));
  assert.equal(ps.length, 2); assert.equal(richText(ps), '오늘 정말 맑은 날\n둘째 줄'); assert.equal(ps[0]!.runs[1]!.bold, true); assert.equal(ps[0]!.runs[0]!.highlight, undefined);
});
test('번호 일부만 굵게 해도 가린다(보낼 때, 예전처럼 문단이 나뉜 글을 보여 줄 때)', async () => {
  const { maskRich, maskPii } = await import('../src/talk/app/safety.ts');
  const ps = maskRich(await readFake(el('DIV', txt('연락 010-'), el('B', txt('1234')), txt('\u200b-5678'))));
  assert.ok(!/\d{4}/.test(richText(ps)), richText(ps));
  const old = maskRich(readRich([{ runs: [{ text: '연락 010-' }] }, { runs: [{ text: '1234', bold: true }] }, { runs: [{ text: '-5678' }] }]));
  assert.ok(!/1234|5678/.test(richText(old)), richText(old));
  assert.equal(maskPii('010-\u200b1234-5678').text, '010-****-****');
});
test('2026-12-23 같은 진짜 날짜는 그대로, 계좌·전화는 계속 가린다', async () => {
  const { maskRich, maskPii } = await import('../src/talk/app/safety.ts');
  assert.equal(maskPii('2026-12-23에 만나요').text, '2026-12-23에 만나요'); assert.equal(maskPii('1999-02-28').found, false);
  assert.equal(maskPii('2026-02-30').found, true); assert.equal(maskPii('2026-13-01').found, true);
  assert.equal(maskPii('110-123-456789').found, true); assert.equal(maskPii('3333-01-1234567').found, true); assert.equal(maskPii('010-1234-5678').found, true);
  assert.equal(richText(maskRich(readRich([{ runs: [{ text: '날짜 2026-12-23 계좌 110-123-456789' }] }]))), '날짜 2026-12-23 계좌 ***-***-******');
});

test('앞 문단이 숫자·영문으로 끝나도 다음 문단의 번호를 가리고, 날짜·가격은 그대로', async () => {
  const { maskRich } = await import('../src/talk/app/safety.ts');
  const go = (lines: string[]) => maskRich(readRich(lines.map((t) => ({ runs: [{ text: t, bold: true }] })))).map((p) => p.runs.map((r) => r.text).join(''));
  assert.deepEqual(go(['가격 35000', '010-1234-5678', '3시 이후']), ['가격 35000', '***-****-****', '3시 이후']);
  assert.deepEqual(go(['사이즈 L', '01012345678']), ['사이즈 L', '***********']);
  assert.deepEqual(go(['2026-12-23', '3333-01-1234567', '2026-12-24']), ['2026-12-23', '****-**-*******', '2026-12-24']);
  assert.ok(!/1234|5678/.test(go(['연락 010-', '1234', '-5678']).join('')));
  assert.deepEqual(go(['가격 35000', '2026-12-23', '수량 12', '3개']), ['가격 35000', '2026-12-23', '수량 12', '3개']);
});

test('목록만 쓴 글: DIV 안의 점·번호 목록도 목록으로 읽는다', async () => {
  const ps = await readFake(el('DIV', el('DIV', el('UL', el('LI', txt('사과')), el('LI', txt('배')))), el('DIV', el('OL', el('LI', txt('하나'))))));
  assert.deepEqual(ps.map((p) => [p.kind, richText([p])]), [['ul', '사과'], ['ul', '배'], ['ol', '하나']]);
});

test('줄 넘는 날짜·시각·큰 수는 그대로, 잘게 나뉜 옛 번호는 가린다', async () => {
  const { maskRich } = await import('../src/talk/app/safety.ts');
  const go = (lines: string[]) => maskRich(readRich(lines.map((t) => ({ runs: [{ text: t }] })))).map((p) => p.runs.map((r) => r.text).join(''));
  for (const keep of [['2026-12-23', '12:30'], ['2026-12-23', '2026-12-24'], ['수량 12', '2026-12-23'], ['350000', '1200000']]) assert.deepEqual(go(keep), keep);
  assert.ok(!/1234|5678/.test(go(['가격 35000', '010-', '1234', '-5678']).join('')));
  assert.deepEqual(go(['가격 35000', '010-', '1234', '-5678'])[0], '가격 35000');
  assert.ok(!/1234|5678/.test(go(['010', '1234', '5678']).join('')));
  assert.ok(!/1234567/.test(go(['계좌', '3333-01-', '1234567']).join('')));
});

test('새 꾸밈: 취소선·첨자·제목·줄 간격·첫 글자·모양·코드·표·수식은 받고, 틀린 값은 버린다', () => {
  const got = readRich([
    { kind: 'h', align: 'left', lh: 2, drop: true, runs: [{ text: '제목', strike: true, script: 'sup' }] },
    { kind: 'quote', deco: 3, runs: [{ text: '인용' }] }, { kind: 'hr', deco: 2, runs: [{ text: '⸻' }] },
    { kind: 'code', runs: [{ text: '<script>alert(1)</script>' }] },
    { kind: 'table', rows: [['가', '나'], ['1', 2]], runs: [{ text: '가 | 나' }] },
    { kind: 'p', lh: 9, deco: 0, drop: 'yes', rows: [['x']], runs: [{ text: 'x', script: 'mid', strike: 'yes', font: 'comic' }] },
  ]);
  assert.deepEqual(got[0], { align: 'left', kind: 'h', lh: 2, drop: true, runs: [{ text: '제목', strike: true, script: 'sup' }] });
  assert.equal(got[1]!.deco, 3); assert.equal(got[2]!.kind, 'hr');
  assert.equal(got[3]!.runs[0]!.text, '<script>alert(1)</script>'); // 글자로만 보관(그릴 때 textContent)
  assert.deepEqual(got[4]!.rows, [['가', '나'], ['1', '']]);
  assert.deepEqual(got[5], { align: 'left', kind: 'p', runs: [{ text: 'x' }] });
});

test('카드: 정해진 종류·아이디·이름만, 주소는 정해진 화면으로만', async () => {
  const { cardHref } = await import('../src/ui/rich.ts');
  const ok = readRich([{ kind: 'card', card: { t: 'shop', id: 'cafe-1', name: '골목 카페' }, runs: [{ text: '매장: 골목 카페' }] }]);
  assert.deepEqual(ok[0]!.card, { t: 'shop', id: 'cafe-1', name: '골목 카페' });
  assert.equal(cardHref(ok[0]!.card!), '#/store/cafe-1');
  assert.equal(readRich([{ kind: 'card', card: { t: 'url', id: 'x', name: 'x' }, runs: [{ text: 'x' }] }]).length, 0);
  assert.equal(readRich([{ kind: 'card', card: { t: 'item', id: '../../x', name: 'x' }, runs: [{ text: 'x' }] }]).length, 0);
  assert.equal(readRich([{ kind: 'p', card: { t: 'shop', id: 'a', name: 'a' }, runs: [{ text: 'x' }] }])[0]!.card, undefined);
});

test('글 사이 사진: 올린 주소만 남기고, 설명도 개인정보를 가리고, 올리지 못한 자리는 뺀다', async () => {
  const { maskRich } = await import('../src/talk/app/safety.ts'), { swapPhotos, photoUrls, NO_CAP, styled } = await import('../src/ui/rich.ts');
  const ps = readRich([{ kind: 'p', runs: [{ text: '앞' }] }, { kind: 'photo', photo: 'local:1', runs: [{ text: '바다 010-1234-5678' }] }, { kind: 'photo', photo: 'local:2', runs: [{ text: NO_CAP }] }, { kind: 'photo', photo: 'https://evil.example/x.png', runs: [{ text: 'x' }] }, { kind: 'photo', photo: 'mxc://a.b/c1', runs: [{ text: NO_CAP }] }]);
  assert.deepEqual(photoUrls(ps), ['local:1', 'local:2', 'mxc://a.b/c1']); assert.ok(styled(ps));
  const out = maskRich(swapPhotos(ps, new Map([['local:1', 'mxc://a.b/new']])));
  assert.deepEqual(photoUrls(out), ['mxc://a.b/new', 'mxc://a.b/c1']); assert.ok(!richText(out).includes('1234'));
});
