import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { publicPages } from '../src/talk/public-pages.ts';

test('스토어용 공개 글: 로그인 없이 읽는 방침과 계정 지우는 법', () => {
  const p = publicPages(), out = p['delete-account.html']!, priv = p['privacy.html']!;
  for (const s of ['탈퇴하기', 'info@', '남는 것과 기간', '같은 아이디는 다시 쓸 수 없습니다']) assert.ok(out.includes(s), s);
  assert.ok(priv.includes('개인정보 보호책임자') && !priv.includes('[f:'), '꺼진 기능의 줄은 뺀다');
  for (const h of [out, priv]) { assert.equal(h.split('<ul>').length, h.split('</ul>').length); assert.ok(!/<script|undefined/.test(h)); }
});

test('설치 화면 그림: 적은 크기와 파일이 같다', () => {
  const pub = new URL('../public/', import.meta.url), m = JSON.parse(readFileSync(new URL('manifest.webmanifest', pub), 'utf8')) as { screenshots: { src: string; sizes: string; form_factor: string }[] };
  assert.deepEqual([...new Set(m.screenshots.map((x) => x.form_factor))], ['wide', 'narrow']);
  for (const x of m.screenshots) {
    const b = readFileSync(new URL(x.src, pub)); let i = 2;
    while (!(b[i + 1]! >= 0xc0 && b[i + 1]! <= 0xc3)) i += 2 + b.readUInt16BE(i + 2);
    assert.equal(`${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`, x.sizes, x.src);
  }
});
