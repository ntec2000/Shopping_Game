import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ load: (u, c, n) => u.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : n(u, c) });
const { cardLink, readCard } = await import('../src/talk/link-card.ts');
const here = 'https://kkakkabatalk.com/#/talk';
test('주소뿐인 글과 글 속 주소를 가른다', () => {
  assert.deepEqual(cardLink(' https://www.youtube.com/live/a?si=b ', here), { href: 'https://www.youtube.com/live/a?si=b', only: true });
  assert.deepEqual(cardLink('이거 봐 https://naver.com/', here), { href: 'https://naver.com/', only: false });
  assert.equal(cardLink('링크 없음', here), null);
});
test('수상한 주소와 앱 안 주소에는 카드를 만들지 않는다', () => { for (const u of ['https://kkakkabatalk.com/#/mall', 'http://192.168.0.1/', 'https://naver-login.xyz/', 'https://a.com/x.apk']) assert.equal(cardLink(u, here), null, u); });
test('카드 값은 정해진 모양만 쓴다', () => {
  assert.equal(readCard({ title: '', host: 'a.com' }), null); assert.equal(readCard(null), null);
  assert.deepEqual(readCard({ title: '가', text: '가', host: 'a.com', image: 'https://evil.com/a.png' }), { title: '가', text: '', host: 'a.com', image: null });
});
test('비밀 대화의 주소는 보내지 않는다', () => assert.match(readFileSync(new URL('../src/pages/talk-room.ts', import.meta.url), 'utf8'), /!room\.encrypted[^\n]*addCard\(/));
