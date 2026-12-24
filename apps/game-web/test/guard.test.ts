import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { readAsks, runsByName, scanFile, sniff } from '../src/talk/guard/scan.ts';
import { checkLink, impostor, scamWords } from '../src/talk/guard/link.ts';

const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
/** 시험용 압축: [이름, 내용, 적어 둘 크기, 잠금] */
function zip(items: [string, string, number?, boolean?][], before = '') {
  const parts: Uint8Array[] = [], dir: Uint8Array[] = []; let at = 0; const put = (a: Uint8Array[], b: Uint8Array) => { a.push(b); return b.length; };
  for (const [name, body, size, locked] of items) {
    const n = enc(name), d = new Uint8Array(deflateRawSync(enc(body))), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
    h.setUint32(0, 0x04034b50, true); h.setUint16(8, 8, true); h.setUint16(26, n.length, true);
    c.setUint32(0, 0x02014b50, true); c.setUint16(8, locked ? 1 : 0, true); c.setUint16(10, 8, true); c.setUint32(20, d.length, true); c.setUint32(24, size ?? body.length, true); c.setUint16(28, n.length, true); c.setUint32(42, at, true);
    at += put(parts, new Uint8Array(h.buffer)) + put(parts, n) + put(parts, d); put(dir, new Uint8Array(c.buffer)); put(dir, n);
  }
  at += put(parts, enc(before)); const size = dir.reduce((x, y) => x + y.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(10, items.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)] as BlobPart[]);
}
const b = (s: string) => new Blob([enc(s)]), SIG = `${'\0'.repeat(8)}APK Sig Block 42`;

test('깨끗한 파일은 그대로, 실행 파일은 알리고 위장은 막는다', async () => {
  const ok = await scanFile(b('\x89PNG\r\n\x1a\n....'), '사진.png'); assert.deepEqual([ok.level, ok.runs, ok.sha.length], ['ok', false, 64]);
  assert.equal((await scanFile(b('그냥 글'), '메모.txt')).level, 'ok');
  const exe = await scanFile(b('MZ......'), 'setup.exe'); assert.deepEqual([exe.level, exe.runs], ['warn', true]);
  assert.equal((await scanFile(b('MZ......'), '사진.jpg')).level, 'block'); assert.equal((await scanFile(b('MZ'), '영수증.pdf.exe')).level, 'block');
  assert.equal((await scanFile(b('MZ'), '사진\u202egpj.exe')).level, 'block'); assert.equal((await scanFile(b('\x89PNG....'), '휴가\u200f.png')).level, 'block');
  assert.equal((await scanFile(b('%PDF-1.7'), '사진.jpg')).level, 'warn'); assert.ok(runsByName('a.APK ')); assert.ok(!runsByName('apk 목록.txt')); assert.equal(sniff(enc('GIF89a')), 'gif');
});
test('시험용 바이러스 표본, PDF·SVG·웹 문서 속 코드', async () => {
  assert.equal((await scanFile(b('X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'), 'a.txt')).level, 'block');
  assert.equal((await scanFile(b('%PDF-1.4 /OpenAction /JavaScript (x)'), 'a.pdf')).level, 'warn'); assert.equal((await scanFile(b('%PDF-1.4 /Launch'), 'a.pdf')).level, 'block');
  assert.equal((await scanFile(b('<svg onload="x()">'), 'a.svg')).level, 'warn'); assert.equal((await scanFile(b('<svg viewBox="0 0 1 1">'), 'a.svg')).level, 'ok'); assert.equal((await scanFile(b('<html>'), 'a.html')).level, 'warn');
});
test('압축: 속 실행 파일, 매크로, 잠금, 폴더 탈출, 폭탄', async () => {
  assert.equal((await scanFile(zip([['a.txt', 'x']]), 'a.zip')).level, 'ok');
  assert.match((await scanFile(zip([['a.txt', 'x'], ['b/run.exe', 'x']]), 'a.zip')).found.join(), /실행 파일이 1개/);
  assert.equal((await scanFile(zip([['[Content_Types].xml', 'x'], ['word/vbaProject.bin', 'x']]), 'a.docx')).level, 'block'); assert.equal((await scanFile(zip([['[Content_Types].xml', 'x'], ['word/vbaProject.bin', 'x']]), 'a.docm')).level, 'warn');
  assert.match((await scanFile(zip([['a.txt', 'x', 1, true]]), 'a.zip')).found.join(), /비밀번호/); assert.equal((await scanFile(zip([['../../a.txt', 'x']]), 'a.zip')).level, 'block'); assert.equal((await scanFile(zip([['a', 'x', 4e9]]), 'a.zip')).level, 'block');
  assert.equal((await scanFile(b('PK\x03\x04 깨진'), 'a.zip')).level, 'warn');
  assert.equal((await scanFile(zip([['휴가/사진.jpg'.replace('휴가', 'trip').replace('사진', 'p'), 'MZ......']]), 'a.zip')).level, 'block', '압축 속 위장 실행 파일');
  assert.equal((await scanFile(zip([['a.txt', 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*']]), 'a.zip')).level, 'block', '압축 속 시험 표본'); assert.equal((await scanFile(zip([['a.jpg', '\xff\xd8\xff..']]), 'a.zip')).level, 'ok');
});
test('안드로이드 앱: 서명과 권한 (이진 매니페스트는 UTF-16)', async () => {
  const wide = (s: string) => [...s].map((c) => `${c}\0`).join(''), man = `${wide('android.permission.READ_SMS')}\0\0${wide('android.permission.BIND_ACCESSIBILITY_SERVICE')}\0\0${wide('android.permission.INTERNET')}`;
  const bad = await scanFile(zip([['AndroidManifest.xml', man], ['classes.dex', 'x']], SIG), '택배.apk'); assert.deepEqual([bad.level, bad.kind, bad.runs, bad.asks.length], ['warn', '안드로이드 앱', true, 2]); assert.match(bad.found.join(), /보이스피싱/);
  assert.equal((await scanFile(zip([['AndroidManifest.xml', man], ['classes.dex', 'x']]), 'a.apk')).level, 'block'); assert.equal((await scanFile(zip([['AndroidManifest.xml', man], ['classes.dex', 'x']], SIG), 'a.zip')).level, 'block');
  assert.deepEqual(readAsks(enc('android.permission.READ_CONTACTS_X')), []);
});
test('링크: 진짜는 두고 흉내는 막는다', () => {
  for (const u of ['https://www.naver.com/a', 'https://pay.kakao.com/', 'https://kkakkabatalk.com/x', 'https://example.com/a.pdf', 'https://pineapple.example.org/', 'https://namu.wiki/w/x']) assert.equal(checkLink(u).level, 'ok', u);
  for (const u of ['https://naver.com.login-check.xyz/', 'https://nav3r-login.top/', 'https://kakao-event.shop/', 'https://naver.com@evil.example/', 'https://example.com/a.apk', 'javascript:alert(1)', 'x']) assert.equal(checkLink(u).level, 'block', u);
  for (const u of ['http://example.com/', 'https://bit.ly/abc', 'https://1.2.3.4/', 'https://xn--80ak6aa92e.com/', 'https://example.com:8443/']) assert.equal(checkLink(u).level, 'warn', u);
  assert.equal(checkLink('https://evil.example/', 'https://www.naver.com').level, 'block');
});
test('사칭 이름과 사기 부탁', () => {
  assert.ok(impostor('까까바톡 고객센터', false, [])); assert.ok(impostor('김 민수', false, ['김민수'])); assert.equal(impostor('김민수', true, ['김민수']), ''); assert.equal(impostor('지유', false, ['민수']), '');
  assert.ok(scamWords('엄마 나 폰 액정 깨져서 그런데')); assert.ok(scamWords('인증번호 온 거 알려줘')); assert.ok(!scamWords('오늘 저녁 뭐 먹지'));
});
test('파일 기록: 모양이 맞는 것만 100개까지', async () => {
  const { cleanFiles } = await import('../src/talk/guard/log.ts'), x = { at: 1, way: 'in', name: 'a', size: 1, level: 'ok', kind: '', sha: '', done: true };
  assert.equal(cleanFiles(Array(130).fill(x)).length, 100); assert.equal(cleanFiles([x, null, { ...x, way: 'up' }, { ...x, level: 'bad' }]).length, 1); assert.deepEqual(cleanFiles('x'), []);
});
