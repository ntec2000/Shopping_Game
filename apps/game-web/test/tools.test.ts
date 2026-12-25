import assert from 'node:assert/strict';
import { test } from 'node:test';
import { convert, jpegPdf, loan, password, quadMap, streak, wifiText } from '../src/tools/data.ts';

const near = (a: number | null | undefined, b: number, e = 1e-6) => assert.ok(a != null && Math.abs(a - b) < e, `${a} ≠ ${b}`);
test('단위를 서로 바꾼다', () => { near(convert('area', 33, '평', '㎡'), 109.0909, 1e-3); near(convert('temp', 100, '℃', '℉'), 212); near(convert('temp', 32, '℉', 'K'), 273.15); near(convert('weight', 1, '돈', 'g'), 3.75); assert.equal(convert('area', 1, '평', 'kg'), null); });
test('대출 이자를 갚는 방법마다 셈한다', () => {
  near(loan(1e8, 4, 360, 'even')!.first, 477415.3, 1); near(loan(1.2e7, 12, 12, 'principal')!.interest, 780000, 1e-3); near(loan(1.2e7, 12, 12, 'principal')!.last, 1010000, 1e-3); near(loan(1e7, 6, 12, 'end')!.interest, 600000, 1e-3); near(loan(1200, 0, 12, 'even')!.first, 100);
  assert.equal(loan(0, 4, 12, 'even'), null); assert.equal(loan(100, 4, 1.5, 'even'), null);
});
test('비밀번호에 고른 종류가 모두 들어간다', () => { let n = 7; const p = password(12, ['low', 'up', 'num', 'mark'], (m) => (n = (n * 31 + 11) % 9973) % m); assert.equal(p.length, 12); for (const re of [/[a-z]/, /[A-Z]/, /\d/, /[^\w]|_/]) assert.match(p, re); assert.equal(password(8, [], () => 0), ''); });
test('와이파이 글의 특수 글자를 지킨다', () => { assert.equal(wifiText('우리집;1', 'a:b'), 'WIFI:T:WPA;S:우리집\\;1;P:a\\:b;;'); assert.equal(wifiText('카페', ''), 'WIFI:T:nopass;S:카페;;'); });
test('이어서 지킨 날을 센다', () => { assert.equal(streak(['2026-12-23', '2026-12-24'], '2026-12-25'), 2); assert.equal(streak(['2026-12-31', '2027-01-01'], '2027-01-01'), 2); assert.equal(streak(['2026-12-23'], '2026-12-25'), 0); });
test('기울어진 종이의 네 귀퉁이가 제자리로 간다', () => { const q = [[10, 20], [200, 5], [230, 300], [0, 280]] as const, f = quadMap(q as never); [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([u, v], i) => { const p = f(u!, v!); near(p[0], q[i]![0]); near(p[1], q[i]![1]); }); });
test('PDF의 차례표가 실제 자리와 맞는다', () => { const b = Buffer.from(jpegPdf([{ data: new Uint8Array([255, 216, 255, 217]), w: 100, h: 200 }, { data: new Uint8Array([255, 216]), w: 50, h: 50 }])), t = b.toString('latin1'); assert.ok(t.startsWith('%PDF-1.4')); const rows = [...t.matchAll(/^(\d{10}) 00000 n $/gm)]; assert.equal(rows.length, 8); rows.forEach((r, i) => assert.ok(t.slice(Number(r[1])).startsWith(`${i + 1} 0 obj`))); assert.ok(t.slice(Number(/startxref\n(\d+)/.exec(t)![1])).startsWith('xref')); });
